import mongoose from 'mongoose';
import { featureCompatibility, initModels } from '@ecomanage/db';
import { logger } from './logger';

export const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(process.env.DATABASE_URL as string);
    logger.info({ host: conn.connection.host }, 'MongoDB connected');
    // Collections and indexes (autoIndex is off; see @ecomanage/db).
    await initModels();

    // A database carried over from an older MongoDB keeps that version's features until it is
    // raised (docs/deploy/operations.md, "MongoDB 9").
    const fcv = await featureCompatibility();
    if (fcv?.behind) {
      logger.warn(fcv, `MongoDB ${fcv.server} runs at feature compatibility ${fcv.fcv}; raise it once the upgrade has settled`);
    }

    mongoose.connection.on('error', (err: Error) => logger.error({ err: err.message }, 'MongoDB connection error'));
    mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
    mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  } catch (error) {
    logger.fatal({ err: (error as Error).message }, 'MongoDB connection failed');
    process.exit(1);
  }
};
