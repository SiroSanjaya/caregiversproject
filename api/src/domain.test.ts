import { isAvailable, rankCaregiver, type CaregiverCandidate } from './domain';

const caregiver: CaregiverCandidate = {
  city: 'Singapore',
  skills: ['Dementia care', 'Mobility support'],
  experienceYears: 5,
  availability: [{ dayOfWeek: 3, startTime: '09:00', endTime: '17:00' }],
  status: 'active',
  hourlyRate: 30,
  timezone: 'Asia/Singapore',
};

describe('caregiver matching', () => {
  it('matches city, requested skills, and a fully covered time slot', () => {
    expect(isAvailable(caregiver, {
      city: 'singapore',
      skills: ['Dementia care'],
      scheduledAt: new Date('2026-12-09T02:00:00Z'),
      durationHours: 2,
    })).toBe(true);
  });

  it('rejects a request outside the availability window', () => {
    expect(isAvailable(caregiver, {
      city: 'Singapore',
      skills: [],
      scheduledAt: new Date('2026-12-09T08:00:00Z'),
      durationHours: 2,
    })).toBe(false);
  });

  it('ranks matches by requested skill coverage', () => {
    expect(rankCaregiver(caregiver, {
      city: 'Singapore',
      skills: ['Dementia care'],
      scheduledAt: new Date('2026-12-09T02:00:00Z'),
      durationHours: 2,
    })).toBeGreaterThan(rankCaregiver(caregiver, {
      city: 'Singapore',
      skills: ['Dementia care', 'Mobility support', 'First aid'],
      scheduledAt: new Date('2026-12-09T02:00:00Z'),
      durationHours: 2,
    }));
  });
});
