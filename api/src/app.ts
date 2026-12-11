import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { z } from 'zod';
import { allowRoles, authenticate, type AuthenticatedRequest, signToken } from './auth';
import { isAvailable, rankCaregiver, type AvailabilitySlot, type CaregiverCandidate } from './domain';
import { enqueueJob } from './jobs';
import { Booking, Job, Notification, Transaction, User } from './models';
import { openApiSpec } from './openapi';

export const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

const registerSchema = z.object({
  name: z.string().trim().min(2),
  email: z.email(),
  password: z.string().min(8),
  role: z.enum(['patient', 'caregiver']),
  phone: z.string().optional(),
  city: z.string().trim().min(2),
});

const availabilitySchema = z.array(z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
}));

function asyncRoute(
  handler: (req: AuthenticatedRequest, res: express.Response) => Promise<unknown>,
) {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    void handler(req, res).catch(next);
  };
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      phone: input.phone ?? '',
      city: input.city,
      caregiverProfile: input.role === 'caregiver' ? { status: 'pending' } : undefined,
    });
    res.status(201).json({ token: signToken(user.id, user.role), user: publicUser(user) });
  } catch (error) {
    if (isDuplicateKey(error)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    throw error;
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const input = z.object({ email: z.email(), password: z.string().min(1) }).parse(req.body);
  const user = await User.findOne({ email: input.email.toLowerCase() }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    res.status(401).json({ error: 'Email or password is incorrect' });
    return;
  }
  res.json({ token: signToken(user.id, user.role), user: publicUser(user) });
}));

app.get('/api/auth/me', authenticate, asyncRoute(async (req, res) => {
  const user = await User.findById(req.auth!.userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: publicUser(user) });
}));

app.put('/api/caregivers/profile', authenticate, allowRoles('caregiver'), asyncRoute(async (req, res) => {
  const input = z.object({
    bio: z.string().trim().max(800).default(''),
    experienceYears: z.number().int().min(0).max(60),
    skills: z.array(z.string().trim().min(1)).max(30),
    hourlyRate: z.number().positive(),
    timezone: z.string().default('Asia/Singapore').refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'Timezone must be a valid IANA timezone'),
    availability: availabilitySchema,
  }).parse(req.body);
  for (const slot of input.availability) {
    if (slot.startTime >= slot.endTime) {
      res.status(400).json({ error: 'Availability end time must be after start time' });
      return;
    }
  }
  const user = await User.findByIdAndUpdate(
    req.auth!.userId,
    { $set: { caregiverProfile: { ...input, status: 'active' } } },
    { new: true, runValidators: true },
  );
  if (!user) {
    res.status(404).json({ error: 'Caregiver not found' });
    return;
  }
  res.json({ user: publicUser(user) });
}));

app.get('/api/caregivers', asyncRoute(async (req, res) => {
  const query = z.object({
    city: z.string().trim().min(2),
    date: z.iso.datetime({ offset: true }),
    durationHours: z.coerce.number().int().min(1).max(12).default(2),
    skills: z.string().optional(),
  }).parse(req.query);
  const scheduledAt = new Date(query.date);
  if (scheduledAt <= new Date()) {
    res.status(400).json({ error: 'Appointment must be in the future' });
    return;
  }
  const needs = query.skills?.split(',').map((skill) => skill.trim()).filter(Boolean) ?? [];
  const candidates = await User.find({
    role: 'caregiver',
    city: { $regex: `^${escapeRegex(query.city)}$`, $options: 'i' },
    'caregiverProfile.status': 'active',
  }).select('-passwordHash');

  const request = { city: query.city, skills: needs, scheduledAt, durationHours: query.durationHours };
  const matches = candidates.flatMap((user) => {
    const candidate = asCaregiverCandidate(user.city, user.caregiverProfile);
    if (!candidate || !isAvailable(candidate, request)) return [];
    return [{ ...publicUser(user), matchScore: rankCaregiver(candidate, request) }];
  }).sort((a, b) => b.matchScore - a.matchScore);
  res.json({ caregivers: matches });
}));

app.post('/api/bookings', authenticate, allowRoles('patient'), asyncRoute(async (req, res) => {
  const input = z.object({
    caregiverId: z.string().min(1),
    city: z.string().trim().min(2),
    careNeeds: z.array(z.string().trim().min(1)).min(1).max(20),
    scheduledAt: z.iso.datetime({ offset: true }),
    durationHours: z.number().int().min(1).max(12),
    address: z.string().trim().min(5).max(300),
  }).parse(req.body);
  const scheduledAt = new Date(input.scheduledAt);
  if (scheduledAt <= new Date()) {
    res.status(400).json({ error: 'Appointment must be in the future' });
    return;
  }
  const [patient, caregiver] = await Promise.all([
    User.findById(req.auth!.userId),
    User.findOne({ _id: input.caregiverId, role: 'caregiver', 'caregiverProfile.status': 'active' }),
  ]);
  if (!patient || !caregiver) {
    res.status(404).json({ error: 'Patient or available caregiver not found' });
    return;
  }
  const candidate = asCaregiverCandidate(caregiver.city, caregiver.caregiverProfile);
  if (!candidate || !isAvailable(
    candidate,
    { city: input.city, skills: input.careNeeds, scheduledAt, durationHours: input.durationHours },
  )) {
    res.status(409).json({ error: 'Caregiver does not match the requested city, skills, or schedule' });
    return;
  }
  const booking = await Booking.create({
    patient: patient._id,
    caregiver: caregiver._id,
    careNeeds: input.careNeeds,
    scheduledAt,
    durationHours: input.durationHours,
    address: input.address,
    city: input.city,
    amount: candidate.hourlyRate * input.durationHours,
  });
  await enqueueJob({
    type: 'notification',
    payload: {
      userId: caregiver.id,
      bookingId: booking.id,
      type: 'booking_created',
      message: `New care request from ${patient.name}`,
    },
  });
  res.status(201).json({ booking });
}));

app.get('/api/bookings', authenticate, asyncRoute(async (req, res) => {
  const filter = req.auth!.role === 'admin'
    ? {}
    : req.auth!.role === 'patient'
      ? { patient: req.auth!.userId }
      : { caregiver: req.auth!.userId };
  const bookings = await Booking.find(filter)
    .populate('patient', 'name email phone city')
    .populate('caregiver', 'name email phone city caregiverProfile');
  res.json({ bookings });
}));

app.patch('/api/bookings/:id/status', authenticate, asyncRoute(async (req, res) => {
  const input = z.object({
    status: z.enum(['accepted', 'rejected', 'cancelled', 'completed']),
  }).parse(req.body);
  const booking = await Booking.findById(req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found' });
    return;
  }
  const actorId = req.auth!.userId;
  const actorRole = req.auth!.role;
  const validAction =
    (actorRole === 'caregiver' && booking.caregiver.toString() === actorId &&
      ((booking.status === 'pending' && ['accepted', 'rejected'].includes(input.status)) ||
        (booking.status === 'accepted' && input.status === 'completed'))) ||
    (actorRole === 'patient' && booking.patient.toString() === actorId &&
      booking.status === 'pending' && input.status === 'cancelled') ||
    (actorRole === 'admin' &&
      ((['pending', 'accepted'].includes(booking.status) && input.status === 'cancelled') ||
        (booking.status === 'accepted' && input.status === 'completed')));
  if (!validAction) {
    res.status(403).json({ error: 'This status change is not allowed' });
    return;
  }
  booking.status = input.status;
  await booking.save();
  if (input.status === 'completed') {
    await enqueueJob({ type: 'payout', payload: { bookingId: booking.id } });
  }
  const recipient = input.status === 'accepted' || input.status === 'rejected'
    ? booking.patient.toString()
    : booking.caregiver.toString();
  await enqueueJob({
    type: 'notification',
    payload: {
      userId: recipient,
      bookingId: booking.id,
      type: `booking_${input.status}`,
      message: `Your booking was ${input.status}`,
    },
  });
  res.json({ booking });
}));

app.get('/api/notifications', authenticate, asyncRoute(async (req, res) => {
  const notifications = await Notification.find({ user: req.auth!.userId }).sort({ createdAt: -1 }).limit(50);
  res.json({ notifications });
}));

app.get('/api/admin/summary', authenticate, allowRoles('admin'), asyncRoute(async (_req, res) => {
  const [patients, caregivers, bookings, transactions, failedJobs, revenue] = await Promise.all([
    User.countDocuments({ role: 'patient' }),
    User.countDocuments({ role: 'caregiver' }),
    Booking.countDocuments(),
    Transaction.countDocuments(),
    Job.countDocuments({ status: 'failed' }),
    Transaction.aggregate([{ $match: { status: 'processed' } }, { $group: { _id: null, total: { $sum: '$platformFee' } } }]),
  ]);
  const recentTransactions = await Transaction.find().sort({ createdAt: -1 }).limit(10)
    .populate('patient', 'name')
    .populate('caregiver', 'name');
  const failed = await Job.find({ status: 'failed' }).sort({ updatedAt: -1 }).limit(20);
  res.json({
    patients,
    caregivers,
    bookings,
    transactions,
    failedJobs,
    revenue: revenue[0]?.total ?? 0,
    recentTransactions,
    failed,
  });
}));

app.get('/api/admin/users', authenticate, allowRoles('admin'), asyncRoute(async (req, res) => {
  const query = z.object({
    role: z.enum(['patient', 'caregiver']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }).parse(req.query);
  const filter = query.role
    ? { role: query.role }
    : { role: { $in: ['patient', 'caregiver'] as const } };
  const users = await User.find(filter).select('-passwordHash').sort({ createdAt: -1 }).limit(query.limit);
  res.json({ users: users.map(publicUser) });
}));

app.patch('/api/admin/caregivers/:id/status', authenticate, allowRoles('admin'), asyncRoute(async (req, res) => {
  const id = z.string().regex(/^[0-9a-f]{24}$/i).parse(req.params.id);
  const input = z.object({ status: z.enum(['pending', 'active', 'inactive']) }).parse(req.body);
  const caregiver = await User.findOneAndUpdate(
    { _id: id, role: 'caregiver' },
    { $set: { 'caregiverProfile.status': input.status } },
    { new: true, runValidators: true },
  );
  if (!caregiver) {
    res.status(404).json({ error: 'Caregiver not found' });
    return;
  }
  res.json({ user: publicUser(caregiver) });
}));

app.get('/api/admin/transactions', authenticate, allowRoles('admin'), asyncRoute(async (req, res) => {
  const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
  const transactions = await Transaction.find()
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .populate('patient', 'name')
    .populate('caregiver', 'name')
    .populate('booking', 'scheduledAt status');
  res.json({ transactions });
}));

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: 'Invalid request', details: error.issues });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});

function publicUser(user: {
  id: string;
  name: string;
  email: string;
  role: 'patient' | 'caregiver' | 'admin';
  phone: string;
  city: string;
  caregiverProfile?: unknown;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    city: user.city,
    caregiverProfile: user.caregiverProfile,
  };
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function asCaregiverCandidate(
  city: string,
  profile: {
    skills: string[];
    experienceYears: number;
    availability: AvailabilitySlot[];
    status: 'pending' | 'active' | 'inactive';
    hourlyRate: number;
    timezone: string;
  } | null | undefined,
): CaregiverCandidate | null {
  if (!profile) return null;
  return {
    city,
    skills: profile.skills,
    experienceYears: profile.experienceYears,
    availability: profile.availability.map((slot) => ({
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
    })),
    status: profile.status,
    hourlyRate: profile.hourlyRate,
    timezone: profile.timezone,
  };
}
