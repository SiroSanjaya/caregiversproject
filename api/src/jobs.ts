import {
  SendMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import mongoose from 'mongoose';
import { Booking, Job, Notification, Transaction } from './models';

const sqs = new SQSClient({ region: process.env.AWS_REGION || 'ap-southeast-1' });
const MAX_ATTEMPTS = 3;

export type AppJob =
  | {
      type: 'notification';
      payload: { userId: string; bookingId?: string; type: string; message: string };
    }
  | {
      type: 'payout';
      payload: { bookingId: string };
    };

export async function enqueueJob(job: AppJob): Promise<void> {
  const record = await Job.create({ ...job, status: 'queued' });
  const queueUrl = process.env.SQS_QUEUE_URL;
  if (queueUrl) {
    try {
      await sqs.send(new SendMessageCommand({
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify({ jobId: record.id }),
      }));
      return;
    } catch (error) {
      await Job.updateOne({ _id: record._id }, {
        status: 'failed',
        lastError: error instanceof Error ? error.message : 'Unable to send SQS message',
      });
      throw error;
    }
  }
  void processJob(record.id).catch((error: unknown) => {
    console.error('Local background job failed:', error);
  });
}

export async function processJob(jobId: string, retryLocally = true): Promise<void> {
  const record = await Job.findById(jobId);
  if (!record || record.status === 'completed') return;

  record.status = 'processing';
  record.attempts += 1;
  await record.save();
  try {
    if (record.type === 'notification') {
      const payload = record.payload as Extract<AppJob, { type: 'notification' }>['payload'];
      await Notification.updateOne(
        { job: record._id },
        { $setOnInsert: {
          user: new mongoose.Types.ObjectId(payload.userId),
          booking: payload.bookingId ? new mongoose.Types.ObjectId(payload.bookingId) : undefined,
          job: record._id,
          type: payload.type,
          message: payload.message,
        } },
        { upsert: true },
      );
    } else if (record.type === 'payout') {
      const payload = record.payload as Extract<AppJob, { type: 'payout' }>['payload'];
      const booking = await Booking.findById(payload.bookingId);
      if (!booking || booking.status !== 'completed') throw new Error('Completed booking not found for payout');
      const platformFee = Math.round(booking.amount * 0.15 * 100) / 100;
      await Transaction.updateOne(
        { booking: booking._id },
        { $setOnInsert: {
          booking: booking._id,
          patient: booking.patient,
          caregiver: booking.caregiver,
          amount: booking.amount,
          platformFee,
          caregiverPayout: booking.amount - platformFee,
          status: 'processed',
        } },
        { upsert: true },
      );
    } else {
      throw new Error(`Unsupported job type: ${record.type}`);
    }
    record.status = 'completed';
    record.processedAt = new Date();
    record.lastError = '';
    await record.save();
  } catch (error) {
    record.lastError = error instanceof Error ? error.message : 'Unknown job error';
    record.status = record.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued';
    await record.save();
    if (record.status === 'queued' && retryLocally) {
      const delay = 1000 * 2 ** (record.attempts - 1);
      setTimeout(() => {
        void processJob(jobId).catch((retryError: unknown) => console.error('Job retry failed:', retryError));
      }, delay);
    } else if (record.status === 'failed' || !retryLocally) {
      throw error;
    }
  }
}

export async function processSqsMessage(body: string): Promise<void> {
  const parsed = JSON.parse(body) as { jobId?: string };
  if (!parsed.jobId) throw new Error('SQS message is missing jobId');
  await processJob(parsed.jobId, false);
}
