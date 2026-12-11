import mongoose from 'mongoose';
import { processSqsMessage } from './jobs';
import { Booking } from './models';

interface SqsRecord {
  body: string;
  messageId: string;
}

interface SqsEvent {
  Records: SqsRecord[];
}

export async function processQueue(event: SqsEvent) {
  await connectDatabase();
  const failures: { itemIdentifier: string }[] = [];
  for (const record of event.Records) {
    try {
      await processSqsMessage(record.body);
    } catch (error) {
      console.error(`Failed to process queue record ${record.messageId}:`, error);
      failures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures: failures };
}

export async function expireStaleBookings() {
  await connectDatabase();
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const result = await Booking.updateMany(
    { status: 'pending', createdAt: { $lt: cutoff } },
    { status: 'cancelled' },
  );
  return { expiredCount: result.modifiedCount };
}

async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
}
