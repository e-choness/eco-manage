/**
 * Database Configuration Tests
 *
 * Tests for MongoDB connection configuration
 */

import mongoose from 'mongoose';
import { featureCompatibility, initModels } from '@ecomanage/db';
import { connectDB } from '../../config/database';
import { logger } from '../../config/logger';

// A plain stand-in for mongoose: its `connection` is replaced per test.
vi.mock('mongoose', () => ({ default: { connect: vi.fn(), connection: {} } }));
// Collections and indexes are made after connecting (Mongoose's automatic creation is off).
vi.mock('@ecomanage/db', () => ({
  initModels: vi.fn(async () => undefined),
  featureCompatibility: vi.fn(async () => ({ server: '9.0.8', fcv: '9.0', behind: false })),
}));

const mockMongoose = vi.mocked(mongoose) as unknown as { connect: ReturnType<typeof vi.fn>; connection: unknown };
const connectionWith = (on = vi.fn()) => ({ on, close: vi.fn(async () => undefined) });

describe('Database Configuration', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.DATABASE_URL = 'mongodb://test:27017/testdb';
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  describe('connectDB', () => {
    it('should attempt to connect to MongoDB with DATABASE_URL, then make the collections', async () => {
      mockMongoose.connect.mockResolvedValue({ connection: { host: 'localhost' } });
      mockMongoose.connection = connectionWith();

      await connectDB();

      expect(mockMongoose.connect).toHaveBeenCalledWith('mongodb://test:27017/testdb');
      expect(initModels).toHaveBeenCalledTimes(1);
    });

    it('should log successful connection', async () => {
      const info = vi.spyOn(logger, 'info');
      mockMongoose.connect.mockResolvedValue({ connection: { host: 'mongodb-server' } });
      mockMongoose.connection = connectionWith();

      await connectDB();

      expect(info).toHaveBeenCalledWith({ host: 'mongodb-server' }, 'MongoDB connected');
    });

    it('warns when the database still runs with an older version’s features', async () => {
      const warn = vi.spyOn(logger, 'warn');
      vi.mocked(featureCompatibility).mockResolvedValueOnce({ server: '9.0.8', fcv: '8.3', behind: true });
      mockMongoose.connect.mockResolvedValue({ connection: { host: 'localhost' } });
      mockMongoose.connection = connectionWith();

      await connectDB();

      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ fcv: '8.3' }), expect.stringContaining('feature compatibility 8.3'));
    });

    it('should handle connection errors and exit', async () => {
      const fatal = vi.spyOn(logger, 'fatal');
      const processExitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
      mockMongoose.connect.mockRejectedValue(new Error('Connection failed'));

      await connectDB();

      expect(fatal).toHaveBeenCalledWith({ err: 'Connection failed' }, 'MongoDB connection failed');
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });

    it('should set up event listeners for connection', async () => {
      const onMock = vi.fn();
      mockMongoose.connect.mockResolvedValue({ connection: { host: 'localhost' } });
      mockMongoose.connection = connectionWith(onMock);

      await connectDB();

      // Verify that event listeners were attached
      expect(onMock).toHaveBeenCalledWith('error', expect.any(Function));
      expect(onMock).toHaveBeenCalledWith('disconnected', expect.any(Function));
      expect(onMock).toHaveBeenCalledWith('reconnected', expect.any(Function));
    });
  });
});
