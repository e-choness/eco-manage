import { createHash, randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import { generateRefreshToken, REFRESH_TOKEN_DAYS } from '../../utils/auth';

// Sign-in sessions: one per device or browser that signed in, so several can stay signed in at
// once. Each holds the SHA-256 of its current refresh token, never the token itself. A refresh
// replaces the token; the one it replaced keeps working for a short grace period, so tabs that
// refresh at the same moment don't sign each other out. An older token coming back after that
// means it was copied, so the session ends (the thief's copy and the owner's alike).

export const MAX_SESSIONS = 10;
const GRACE_MS = 60_000;
const DAY_MS = 86_400_000;

interface SessionDoc {
  _id: string;
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  recent: { hash: string; until: Date }[];
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
}

const schema = new Schema<SessionDoc>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    recent: { type: [{ _id: false, hash: String, until: Date }], default: [] },
    createdAt: { type: Date, default: Date.now, immutable: true },
    lastUsedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);
schema.index({ userId: 1, lastUsedAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = mongoose.model<SessionDoc>('AuthSession', schema, 'authSessions');

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const expiryFrom = (now: Date) => new Date(now.getTime() + REFRESH_TOKEN_DAYS * DAY_MS);

/** Starts a session for the user and returns its first refresh token. */
export const createSession = async (userId: string): Promise<string> => {
  const sid = randomUUID();
  const token = generateRefreshToken(userId, sid);
  const now = new Date();
  await AuthSession.create({ _id: sid, userId, tokenHash: hashOf(token), createdAt: now, lastUsedAt: now, expiresAt: expiryFrom(now) });
  // The least recently used sessions beyond the limit end.
  const extra = await AuthSession.find({ userId }).sort({ lastUsedAt: -1 }).skip(MAX_SESSIONS).select('_id').lean();
  if (extra.length) await AuthSession.deleteMany({ _id: { $in: extra.map((s) => s._id) } });
  return token;
};

/**
 * Replaces the session's refresh token. Returns the new token, or null when the session is gone
 * or the token isn't its current one (nor one replaced in the last minute); a reused old token
 * ends the session.
 */
export const rotateSession = async (userId: string, sid: string, token: string): Promise<string | null> => {
  const hash = hashOf(token);
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = new Date();
    const session = await AuthSession.findOne({ _id: sid, userId }).lean();
    if (!session || session.expiresAt <= now) return null;
    const current = session.tokenHash === hash;
    const replacedJustNow = session.recent.some((r) => r.hash === hash && r.until > now);
    if (!current && !replacedJustNow) {
      await AuthSession.deleteOne({ _id: sid });
      return null;
    }
    const next = generateRefreshToken(userId, sid);
    // Only if no other refresh got in first; otherwise read the session again.
    const updated = await AuthSession.findOneAndUpdate(
      { _id: sid, tokenHash: session.tokenHash },
      {
        $set: { tokenHash: hashOf(next), lastUsedAt: now, expiresAt: expiryFrom(now) },
        $push: { recent: { $each: [{ hash: session.tokenHash, until: new Date(now.getTime() + GRACE_MS) }], $slice: -5 } },
      }
    );
    if (updated) return next;
  }
  return null;
};

/** Ends one session (signing out on this device). */
export const endSession = async (userId: string, sid: string): Promise<void> => {
  await AuthSession.deleteOne({ _id: sid, userId });
};

/** Ends every session of the user. */
export const endUserSessions = async (userId: string): Promise<void> => {
  await AuthSession.deleteMany({ userId });
};
