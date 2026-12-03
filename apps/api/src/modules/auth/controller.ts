import { z } from 'zod';
import { MIN_PASSWORD } from '@ecomanage/shared';
import * as authService from './service';
import { currentUser, handle, HttpError, parse, userIdOf } from '../../lib/http';
import { clearRefreshCookie, readCookie, REFRESH_COOKIE, setRefreshCookie } from '../../utils/cookies';

const credentials = z.object({ email: z.string().min(1), password: z.string().min(1) });
const passwordChange = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1) });
const profile = z.object({ name: z.string().trim().min(1).optional() });
const themeChoice = z.object({ theme: z.enum(['dark', 'light']).nullable().optional() });

const REQUIRED = { message: 'Email and password are required' };

// The refresh token travels only in an httpOnly cookie; the access token is returned in the
// body and kept in memory by the client.
export const login = handle({ status: 400, body: { message: 'Login failed' } }, async (req, res) => {
  const { email, password } = parse(credentials, req.body, 400, REQUIRED);
  const session = await authService.login(email, password);
  if (!session) throw new HttpError(400, { message: 'Email or password is incorrect' });
  setRefreshCookie(res, session.refreshToken);
  res.json({ ...session.user.toJSON(), accessToken: session.accessToken });
});

export const logout = handle({ status: 500, body: { message: 'Logout failed' } }, async (req, res) => {
  try {
    await authService.logout(readCookie(req, REFRESH_COOKIE));
  } finally {
    clearRefreshCookie(res);
  }
  res.status(200).json({ message: 'User logged out successfully.' });
});

export const refresh = handle({ status: 500, body: { message: 'Refresh failed' } }, async (req, res) => {
  const token = readCookie(req, REFRESH_COOKIE);
  if (!token) throw new HttpError(401, { message: 'Refresh token is required' });
  const result = await authService.refresh(token);
  if (!result.ok) {
    clearRefreshCookie(res);
    const message = result.reason === 'expired' ? 'Refresh token has expired' : 'Invalid refresh token';
    throw new HttpError(401, { message });
  }
  setRefreshCookie(res, result.session.refreshToken);
  res.json({ accessToken: result.session.accessToken, user: result.session.user.toJSON() });
});

export const me = handle({ status: 500, body: { message: 'Failed to get user' } }, async (req, res) => {
  res.status(200).json(await authService.profile(currentUser(req)));
});

// The same minimum as a new account. The change ends every other session: this one gets a new
// refresh token (and access token), so other devices sign in again once their access expires.
export const changePassword = handle({ status: 500, body: { message: 'Failed to change password' } }, async (req, res) => {
  const body = parse(passwordChange, req.body, 400, { message: 'Current password and new password are required' });
  if (body.newPassword.length < MIN_PASSWORD) throw new HttpError(400, { message: `New password must be at least ${MIN_PASSWORD} characters` });
  const session = await authService.changePassword(currentUser(req), body.currentPassword, body.newPassword);
  if (!session) throw new HttpError(400, { message: 'Current password is incorrect' });
  setRefreshCookie(res, session.refreshToken);
  res.status(200).json({ message: 'Password updated successfully', accessToken: session.accessToken });
});

export const updateProfile = handle({ status: 500, body: { message: 'Failed to update profile' } }, async (req, res) => {
  const { name } = parse(profile, req.body, 400, { message: 'Name must be a non-empty string' });
  const { theme } = parse(themeChoice, req.body, 400, { message: 'Theme must be dark, light or null' });
  const updated = await authService.updateProfile(userIdOf(req), { name, theme });
  if (!updated) throw new HttpError(404, { message: 'User not found' });
  res.status(200).json(updated.toJSON());
});
