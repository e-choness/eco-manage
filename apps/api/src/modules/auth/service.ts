import jwt from 'jsonwebtoken';
import UserService from './userService';
import { IUser } from './model';
import { createSession, endSession, endUserSessions, rotateSession } from './sessions';
import { generateAccessToken, verifyRefreshToken, type TokenPayload } from '../../utils/auth';
import { listMemberships } from '../site/service';

export interface Session {
  user: IUser;
  accessToken: string;
  refreshToken: string;
}

export type RefreshResult = { ok: true; session: Session } | { ok: false; reason: 'invalid' | 'expired' };

// Signing in starts a session of its own (see sessions.ts), so each device stays signed in
// until it signs out, its session goes unused for 30 days, or the password changes.
export const startSession = async (user: IUser): Promise<Session> => ({
  user,
  accessToken: generateAccessToken(user),
  refreshToken: await createSession(String(user._id)),
});

const payloadOf = (token: string): TokenPayload | null => {
  try {
    return verifyRefreshToken(token);
  } catch {
    return null;
  }
};

export const login = async (email: string, password: string): Promise<Session | null> => {
  const user = await UserService.authenticateWithPassword(email, password);
  return user ? startSession(user) : null;
};

export const refresh = async (token: string): Promise<RefreshResult> => {
  let payload: TokenPayload;
  try {
    payload = verifyRefreshToken(token);
  } catch (err) {
    return { ok: false, reason: err instanceof jwt.TokenExpiredError ? 'expired' : 'invalid' };
  }
  const { sub, sid } = payload;
  if (!sid) return { ok: false, reason: 'invalid' };
  const user = await UserService.get(sub);
  if (!user || user.isActive === false) return { ok: false, reason: 'invalid' };
  const refreshToken = await rotateSession(sub, sid, token);
  if (!refreshToken) return { ok: false, reason: 'invalid' };
  return { ok: true, session: { user, accessToken: generateAccessToken(user), refreshToken } };
};

// Ends the session this refresh token belongs to. Unknown or expired tokens are ignored.
export const logout = async (token: string | undefined): Promise<void> => {
  const payload = token ? payloadOf(token) : null;
  if (payload?.sid) await endSession(payload.sub, payload.sid);
};

/** Sets a new password, ends every session of the user and starts a new one for this device. */
export const changePassword = async (user: IUser, currentPassword: string, newPassword: string): Promise<Session | null> => {
  const verified = await UserService.authenticateWithPassword(user.email, currentPassword);
  if (!verified) return null;
  await UserService.setPassword(verified, newPassword);
  await endUserSessions(String(verified._id));
  return startSession(verified);
};

export const updateProfile = (userId: string, patch: { name?: string; theme?: 'dark' | 'light' | null }): Promise<IUser | null> =>
  UserService.update(userId, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));

/** The signed-in user with the sites they can access and their role on each (GET /auth/me). */
export const profile = async (user: IUser) => ({
  ...user.toJSON(),
  memberships: await listMemberships(String(user._id)),
});
