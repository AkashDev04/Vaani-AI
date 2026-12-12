import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Repo-root .env for local runs; Docker/CI pass real env vars.
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/vaani'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  STORAGE_DIR: z.string().default('./storage'),
  MAX_AUDIO_MB: z.coerce.number().min(1).default(200),
  BCRYPT_COST: z.coerce.number().min(4).max(15).default(12),
  LOG_LEVEL: z.string().default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
// Relative storage paths resolve from the repo root so the API and the Python worker share one folder.
const repoRoot = path.resolve(__dirname, '../../..');
export const config = { ...parsed.data, STORAGE_DIR: path.resolve(repoRoot, parsed.data.STORAGE_DIR) };
