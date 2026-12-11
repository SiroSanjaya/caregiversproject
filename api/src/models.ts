import mongoose, { Schema } from 'mongoose';
import type { AvailabilitySlot, Role } from './domain';

const availabilitySchema = new Schema<AvailabilitySlot>(
  {
    dayOfWeek: { type: Number, min: 0, max: 6, required: true },
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['patient', 'caregiver', 'admin'] satisfies Role[], required: true },
    phone: { type: String, default: '' },
    city: { type: String, default: '' },
    caregiverProfile: {
      bio: { type: String, default: '' },
      experienceYears: { type: Number, default: 0, min: 0 },
      skills: { type: [String], default: [] },
      hourlyRate: { type: Number, default: 0, min: 0 },
      timezone: { type: String, default: 'Asia/Singapore' },
      availability: { type: [availabilitySchema], default: [] },
      status: { type: String, enum: ['pending', 'active', 'inactive'], default: 'pending' },
    },
  },
  { timestamps: true },
);
userSchema.index({ role: 1, city: 1, 'caregiverProfile.status': 1 });
export const User = mongoose.model('User', userSchema);

const bookingSchema = new Schema(
  {
    patient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    caregiver: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    careNeeds: { type: [String], default: [] },
    scheduledAt: { type: Date, required: true },
    durationHours: { type: Number, required: true, min: 1, max: 12 },
    address: { type: String, required: true },
    city: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled', 'completed'],
      default: 'pending',
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);
export const Booking = mongoose.model('Booking', bookingSchema);

const transactionSchema = new Schema(
  {
    booking: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
    patient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    caregiver: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true },
    platformFee: { type: Number, required: true },
    caregiverPayout: { type: Number, required: true },
    status: { type: String, enum: ['processed', 'failed'], default: 'processed' },
  },
  { timestamps: true },
);
export const Transaction = mongoose.model('Transaction', transactionSchema);

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    booking: { type: Schema.Types.ObjectId, ref: 'Booking' },
    job: { type: Schema.Types.ObjectId, ref: 'Job', unique: true },
    type: { type: String, required: true },
    message: { type: String, required: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const Notification = mongoose.model('Notification', notificationSchema);

const jobSchema = new Schema(
  {
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['queued', 'processing', 'completed', 'failed'], default: 'queued', index: true },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: '' },
    processedAt: { type: Date },
  },
  { timestamps: true },
);
export const Job = mongoose.model('Job', jobSchema);
