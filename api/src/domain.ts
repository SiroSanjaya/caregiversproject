export type Role = 'patient' | 'caregiver' | 'admin';
export type BookingStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'completed';

export interface AvailabilitySlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface CaregiverCandidate {
  city: string;
  skills: string[];
  experienceYears: number;
  availability: AvailabilitySlot[];
  status: 'active' | 'inactive' | 'pending';
  hourlyRate: number;
  timezone: string;
}

export interface CareRequest {
  city: string;
  skills: string[];
  scheduledAt: Date;
  durationHours: number;
}

export function isAvailable(
  candidate: CaregiverCandidate,
  request: CareRequest,
): boolean {
  if (candidate.status !== 'active' || candidate.city.toLowerCase() !== request.city.toLowerCase()) {
    return false;
  }

  const requestedSkills = request.skills.map((skill) => skill.toLowerCase());
  if (!requestedSkills.every((skill) => candidate.skills.some((item) => item.toLowerCase() === skill))) {
    return false;
  }

  const end = new Date(request.scheduledAt.getTime() + request.durationHours * 60 * 60 * 1000);
  const start = localDateTime(request.scheduledAt, candidate.timezone);
  const finish = localDateTime(end, candidate.timezone);
  if (start.date !== finish.date) return false;

  return candidate.availability.some((slot) => {
    const slotStart = minutesOfDay(slot.startTime);
    const slotEnd = minutesOfDay(slot.endTime);
    return slot.dayOfWeek === start.dayOfWeek && slotStart <= start.minute && slotEnd >= finish.minute;
  });
}

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function rankCaregiver(
  candidate: CaregiverCandidate,
  request: CareRequest,
): number {
  const requested = new Set(request.skills.map((skill) => skill.toLowerCase()));
  const matched = candidate.skills.filter((skill) => requested.has(skill.toLowerCase())).length;
  const skillScore = requested.size === 0 ? 1 : matched / requested.size;
  const experienceScore = Math.min(candidate.experienceYears / 10, 1);
  return Math.round((skillScore * 0.7 + experienceScore * 0.3) * 100);
}

function localDateTime(date: Date, timezone: string): { date: string; dayOfWeek: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    dayOfWeek: days.indexOf(value('weekday')),
    minute: Number(value('hour')) * 60 + Number(value('minute')),
  };
}
