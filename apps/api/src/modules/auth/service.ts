import jwt from 'jsonwebtoken';
import UserService from './userService';
import { IUser } from './model';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../utils/auth';
import { listMemberships } from '../site/service';

export interface Session {
  user: IUser;
  accessToken: string;
  refreshToken: string;
}

export type RefreshResult = { ok: true; session: Session } | { ok: false; reason: 'invalid' | 'expired' };

// Issues a token pair and stores the refresh token so it can be rotated and revoked.
export const startSession = async (user: IUser): Promise<Session> => {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  user.refreshToken = refreshToken;
  await user.save();
  return { user, accessToken, refreshToken };
};

const subjectOf = (token: string): string | null => {
  try {
    return verifyRefreshToken(token).sub;
  } catch {
    return null;
  }
};

export const login = async (email: string, password: string): Promise<Session | null> => {
  const user = await UserService.authenticateWithPassword(email, password);
  return user ? startSession(user) : null;
};


export const refresh = async (token: string): Promise<RefreshResult> => {
  let sub: string;
  try {
    sub = verifyRefreshToken(token).sub;
  } catch (err) {
    return { ok: false, reason: err instanceof jwt.TokenExpiredError ? 'expired' : 'invalid' };
  }
  const user = await UserService.get(sub);
  if (!user || user.isActive === false || user.refreshToken !== token) return { ok: false, reason: 'invalid' };
  return { ok: true, session: await startSession(user) };
};

// Revokes the session that owns this refresh token. Unknown or expired tokens are ignored.
export const logout = async (token: string | undefined): Promise<void> => {
  const sub = token ? subjectOf(token) : null;
  if (!sub) return;
  const user = await UserService.get(sub);
  if (user && user.refreshToken === token) {
    user.refreshToken = undefined;
    await user.save();
  }
};

/** Sets a new password and starts a new session, which revokes every other refresh token. */
export const changePassword = async (user: IUser, currentPassword: string, newPassword: string): Promise<Session | null> => {
  const verified = await UserService.authenticateWithPassword(user.email, currentPassword);
  if (!verified) return null;
  await UserService.setPassword(verified, newPassword);
  return startSession(verified);
};

export const updateProfile = (userId: string, patch: { name?: string; theme?: 'dark' | 'light' | null }): Promise<IUser | null> =>
  UserService.update(userId, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));

/** The signed-in user with the sites they can access and their role on each (GET /auth/me). */
export const profile = async (user: IUser) => ({
  ...user.toJSON(),
  memberships: await listMemberships(String(user._id)),
});
