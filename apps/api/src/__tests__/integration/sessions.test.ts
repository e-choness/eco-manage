/**
 * Sign-in sessions: one per device, each with its own rotating refresh token. Signing in on a
 * second device keeps the first signed in; a token replaced a moment ago still works (tabs that
 * refresh together), and an older one coming back ends that session.
 */
import request from 'supertest';
import mongoose from 'mongoose';
import { connectTestDb, disconnectTestDb } from './db';
import { createApp } from '../../app';
import User from '../../modules/auth/model';
import { AuthSession, MAX_SESSIONS, createSession, endUserSessions, rotateSession } from '../../modules/auth/sessions';
import { verifyRefreshToken } from '../../utils/auth';
import { generatePasswordHash } from '../../utils/password';

const env = { CORS_ORIGINS: [], RATE_LIMIT_WINDOW_MS: 60_000, RATE_LIMIT_MAX: 1e6, AUTH_RATE_LIMIT_MAX: 1e6 };
let app: ReturnType<typeof createApp>;
let userId: string;

const sidOf = (token: string) => verifyRefreshToken(token).sid as string;
const cookieToken = (res: request.Response) => /em_rt=([^;]+)/.exec(String(res.headers['set-cookie']))?.[1] ?? '';
const refresh = (token: string) => request(app).post('/api/auth/refresh').set('Cookie', `em_rt=${token}`);
const login = () => request(app).post('/api/auth/login').send({ email: 'sam@example.com', password: 'Password1!' });

beforeAll(async () => {
  process.env.JWT_SECRET = 'sessions-jwt';
  process.env.REFRESH_TOKEN_SECRET = 'sessions-refresh';
  await connectTestDb('sessions');
  app = createApp({ env });
  const user = await User.create({ email: 'sam@example.com', password: await generatePasswordHash('Password1!') });
  userId = String(user._id);
});
afterAll(disconnectTestDb);
beforeEach(() => AuthSession.deleteMany({}));

describe('sign-in sessions', () => {
  it('keeps the first device signed in when a second one signs in', async () => {
    const laptop = cookieToken(await login());
    const phone = cookieToken(await login());
    expect(sidOf(laptop)).not.toBe(sidOf(phone));

    const again = await refresh(laptop);
    expect(again.status).toBe(200);
    expect((await refresh(phone)).status).toBe(200);
    expect((await refresh(cookieToken(again))).status).toBe(200);
    expect(await AuthSession.countDocuments({ userId })).toBe(2);
  });

  it('stores only a hash of the refresh token', async () => {
    const token = await createSession(userId);
    const stored = await AuthSession.findById(sidOf(token)).lean();
    expect(stored?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('accepts a token replaced in the last minute, so tabs refreshing together stay signed in', async () => {
    const first = await createSession(userId);
    const [a, b] = await Promise.all([refresh(first), refresh(first)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await refresh(cookieToken(a))).status).toBe(200);
    expect(await AuthSession.countDocuments({ userId })).toBe(1);
  });

  it('ends the session when a token replaced longer ago comes back', async () => {
    const stolen = await createSession(userId);
    const sid = sidOf(stolen);
    const current = await rotateSession(userId, sid, stolen);
    expect(current).toEqual(expect.any(String));
    await AuthSession.collection.updateOne({ _id: sid as never }, { $set: { 'recent.$[].until': new Date(Date.now() - 1000) } });

    expect((await refresh(stolen)).status).toBe(401);
    expect(await AuthSession.exists({ _id: sid })).toBeNull();
    // The owner's current token went with it.
    expect((await refresh(current!)).status).toBe(401);
  });

  it(`keeps at most ${MAX_SESSIONS} sessions, ending the least recently used`, async () => {
    const tokens: string[] = [];
    for (let i = 0; i < MAX_SESSIONS; i++) {
      tokens.push(await createSession(userId));
      // Oldest first, a minute apart.
      await AuthSession.updateOne({ _id: sidOf(tokens[i]) }, { $set: { lastUsedAt: new Date(Date.now() - (MAX_SESSIONS - i) * 60_000) } });
    }
    // The first one is used now, so the next two oldest make way for two new ones.
    await rotateSession(userId, sidOf(tokens[0]), tokens[0]);
    await createSession(userId);
    await createSession(userId);

    const left = (await AuthSession.find({ userId }).select('_id').lean()).map((s) => s._id);
    expect(left).toHaveLength(MAX_SESSIONS);
    expect(left).toContain(sidOf(tokens[0]));
    expect(left).not.toContain(sidOf(tokens[1]));
    expect(left).not.toContain(sidOf(tokens[2]));
    expect(left).toContain(sidOf(tokens[3]));
  });

  it('refuses a session that has expired, and a token for another user', async () => {
    const token = await createSession(userId);
    expect(await rotateSession(String(new mongoose.Types.ObjectId()), sidOf(token), token)).toBeNull();
    await AuthSession.updateOne({ _id: sidOf(token) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await rotateSession(userId, sidOf(token), token)).toBeNull();
  });

  it('signs every device out when the password changes, except the one that changed it', async () => {
    const laptop = await login();
    const phone = cookieToken(await login());
    const changed = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${laptop.body.accessToken}`)
      .send({ currentPassword: 'Password1!', newPassword: 'Password2!' });
    expect(changed.status).toBe(200);

    expect((await refresh(phone)).status).toBe(401);
    expect((await refresh(cookieToken(laptop))).status).toBe(401);
    expect((await refresh(cookieToken(changed))).status).toBe(200);
    expect(await AuthSession.countDocuments({ userId })).toBe(1);

    await User.updateOne({ _id: userId }, { $set: { password: await generatePasswordHash('Password1!') } });
  });

  it('signs out only this device', async () => {
    const laptop = cookieToken(await login());
    const phone = cookieToken(await login());
    expect((await request(app).post('/api/auth/logout').set('Cookie', `em_rt=${laptop}`)).status).toBe(200);
    expect((await refresh(laptop)).status).toBe(401);
    expect((await refresh(phone)).status).toBe(200);
    await endUserSessions(userId);
    expect(await AuthSession.countDocuments({ userId })).toBe(0);
  });
});
