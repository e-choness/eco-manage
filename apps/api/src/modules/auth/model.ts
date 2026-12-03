import mongoose, { Schema, Document } from 'mongoose';
import { isPasswordHash } from '../../utils/password';

export interface IUser extends Document {
  email: string;
  password: string;
  name?: string;
  theme?: 'dark' | 'light' | null; // App v2 theme, saved per user (P4-01); null follows the system
  createdAt: Date;
  lastLoginAt: Date;
  isActive: boolean;
}

const schema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      index: true,
      unique: true,
      lowercase: true,
      trim: true, // also applied to queries, so " Jamie@Example.com" finds jamie@example.com
    },
    name: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    theme: {
      type: String,
      enum: ['dark', 'light', null],
      default: null,
    },
    password: {
      type: String,
      required: true,
      validate: { validator: isPasswordHash, message: 'Invalid password hash' },
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    lastLoginAt: {
      type: Date,
      default: Date.now,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    versionKey: false,
  }
);

schema.set('toJSON', {
  // refreshToken: users from before sign-in sessions (sessions.ts) may still have one stored.
  transform: (_doc, ret) => {
    const { password: _password, refreshToken: _refreshToken, ...rest } = ret as typeof ret & { refreshToken?: unknown };
    return rest;
  },
});

const User = mongoose.model<IUser>('User', schema);

export default User;
