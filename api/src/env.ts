import path from 'node:path';
import dotenv from 'dotenv';

export function loadEnvironment(): void {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
}
