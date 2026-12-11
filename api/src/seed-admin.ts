import { loadEnvironment } from './env';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User } from './models';

loadEnvironment();

async function seedAdmin(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!uri || !email || !password) {
    throw new Error('MONGODB_URI, ADMIN_EMAIL, and ADMIN_PASSWORD must be configured');
  }
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters');

  await mongoose.connect(uri);
  const passwordHash = await bcrypt.hash(password, 12);
  await User.updateOne(
    { email: email.toLowerCase(), role: 'admin' },
    { $set: { name: process.env.ADMIN_NAME || 'CareMatch Admin', email: email.toLowerCase(), passwordHash, role: 'admin' } },
    { upsert: true },
  );
  console.log(`Admin account ready: ${email}`);
  await mongoose.disconnect();
}

void seedAdmin().catch(async (error: unknown) => {
  console.error('Unable to seed admin account:', error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
