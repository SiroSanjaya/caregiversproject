import { loadEnvironment } from './env';
import mongoose from 'mongoose';
import { app } from './app';

loadEnvironment();

const port = Number(process.env.PORT ?? 4000);

async function start(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGODB_URI is required. Copy .env.example to .env and configure it.');
  await mongoose.connect(mongoUri);
  app.listen(port, () => console.log(`CareMatch API listening on http://localhost:${port}`));
}

void start().catch((error: unknown) => {
  console.error('Unable to start CareMatch API:', error);
  process.exitCode = 1;
});
