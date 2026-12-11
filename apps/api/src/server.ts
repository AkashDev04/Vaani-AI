import mongoose from 'mongoose';
import { createApp } from './app';
import { config } from './config';
import { logger } from './logger';

async function main() {
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  logger.info('MongoDB connected');
  const server = createApp().listen(config.PORT, () => logger.info(`API listening on :${config.PORT}`));
  const shutdown = () => server.close(() => mongoose.disconnect().then(() => process.exit(0)));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
main().catch((err) => { logger.error({ err }, 'Failed to start'); process.exit(1); });
