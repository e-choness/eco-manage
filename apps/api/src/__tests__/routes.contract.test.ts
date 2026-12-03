/**
 * Route-level contract tests for the v1 API: status codes and response bodies through the full
 * middleware stack. Models are stubbed via mongoose.model(name), so these tests don't depend on
 * where the model files live.
 */
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { createApp } from '../app';

const env = { CORS_ORIGINS: [], RATE_LIMIT_WINDOW_MS: 60_000, RATE_LIMIT_MAX: 10_000, AUTH_RATE_LIMIT_MAX: 10_000 };
const app = createApp({ env });

const model = (name: string) => mongoose.model(name);
const userId = new mongoose.Types.ObjectId();
const userDoc = {
  _id: userId,
  email: 'demo@ecomanage.io',
  name: 'Demo',
  refreshToken: 'stored',
  save: vi.fn().mockResolvedValue(undefined),
  toJSON: () => ({ _id: String(userId), email: 'demo@ecomanage.io', name: 'Demo' }),
};

const query = <T>(result: T) => {
  const q: Record<string, unknown> = {};
  for (const m of ['sort', 'populate', 'limit', 'lean', 'select']) q[m] = vi.fn(() => q);
  q.exec = vi.fn().mockResolvedValue(result);
  q.then = (resolve: (v: T) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
  return q;
};

let token: string;

beforeAll(() => {
  process.env.JWT_SECRET = 'contract-jwt';
  process.env.REFRESH_TOKEN_SECRET = 'contract-refresh';
  token = jwt.sign({ sub: String(userId) }, 'contract-jwt');
  // Loaded by createApp's imports; referenced here so the names are registered.
  ['User'].forEach(model);
});

// Site access (P1-04): the caller is a member of one site with this role.
const siteId = new mongoose.Types.ObjectId();
let role = 'owner';

beforeEach(() => {
  role = 'owner';
  vi.spyOn(model('User'), 'findOne').mockImplementation(() => query(userDoc) as never);
  vi
    .spyOn(model('Membership'), 'findOne')
    .mockImplementation(() => query({ _id: new mongoose.Types.ObjectId(), userId, siteId, role, until: null }) as never);
  vi.spyOn(model('Membership'), 'find').mockImplementation(() => query([{ userId, siteId, role, until: null }]) as never);
  vi.spyOn(model('Site'), 'findById').mockImplementation(() => query({ _id: siteId, name: 'Site' }) as never);
  vi.spyOn(model('Site'), 'find').mockImplementation(() => query([{ _id: siteId, name: 'Site' }]) as never);
});

const authed = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);

describe('health', () => {
  it('GET / and /ping', async () => {
    expect((await request(app).get('/')).body).toEqual({ message: 'Welcome to EcoManage API!' });
    expect((await request(app).get('/ping')).body).toEqual({ message: 'pong' });
  });

  it('unknown routes are 404', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
  });
});

describe('authentication guard', () => {
  it.each([
    ['get', '/api/auth/me'],
    ['put', '/api/auth/password'],
    ['put', '/api/auth/profile'],
    ['get', '/api/alerts'],
    ['post', '/api/alerts/650000000000000000000999/ack'],
    ['get', '/api/recommendations'],
    ['post', '/api/recommendations/650000000000000000000999/approve'],
  ] as const)('%s %s needs a token', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: 'Unauthorized' });
  });

  it('rejects an invalid token with 401', async () => {
    const res = await request(app).get('/api/alerts').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });
});

describe('auth', () => {
  it('login validates input', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.c' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Email and password are required' });
  });

  it('login with unknown email is 400', async () => {
    vi.spyOn(model('User'), 'findOne').mockImplementation(() => query(null) as never);
    const res = await request(app).post('/api/auth/login').send({ email: 'x@y.z', password: 'pw' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Email or password is incorrect' });
  });

  it('has no open registration: accounts come from invites (P4-02)', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'someone@example.com', password: 'password1' });
    expect(res.status).toBe(404);
  });

  it('me returns the user without secrets', async () => {
    const res = await authed(request(app).get('/api/auth/me'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      _id: String(userId),
      email: 'demo@ecomanage.io',
      name: 'Demo',
      memberships: [{ siteId: String(siteId), siteName: 'Site', role: 'owner', until: null }],
    });
  });

  it('password change validates input', async () => {
    const missing = await authed(request(app).put('/api/auth/password')).send({ currentPassword: 'x' });
    expect(missing.status).toBe(400);
    expect(missing.body).toEqual({ message: 'Current password and new password are required' });

    const short = await authed(request(app).put('/api/auth/password')).send({ currentPassword: 'x', newPassword: '1234567' });
    expect(short.status).toBe(400);
    expect(short.body).toEqual({ message: 'New password must be at least 8 characters' });
  });

  it('profile rejects a blank name', async () => {
    const res = await authed(request(app).put('/api/auth/profile')).send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Name must be a non-empty string' });
  });

  it('profile updates the trimmed name', async () => {
    const update = vi
      .spyOn(model('User'), 'findOneAndUpdate')
      .mockResolvedValue({ toJSON: () => ({ name: 'New' }) } as never);
    const res = await authed(request(app).put('/api/auth/profile')).send({ name: '  New ' });
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ _id: String(userId) }, { name: 'New' }, { returnDocument: 'after', upsert: false });
  });

  it('profile saves the theme on its own, and null to follow the system (P4-01)', async () => {
    const update = vi
      .spyOn(model('User'), 'findOneAndUpdate')
      .mockResolvedValue({ toJSON: () => ({ theme: 'light' }) } as never);
    expect((await authed(request(app).put('/api/auth/profile')).send({ theme: 'light' })).body).toEqual({ theme: 'light' });
    expect(update).toHaveBeenLastCalledWith({ _id: String(userId) }, { theme: 'light' }, { returnDocument: 'after', upsert: false });
    await authed(request(app).put('/api/auth/profile')).send({ theme: null });
    expect(update).toHaveBeenLastCalledWith({ _id: String(userId) }, { theme: null }, { returnDocument: 'after', upsert: false });
    const bad = await authed(request(app).put('/api/auth/profile')).send({ theme: 'blue' });
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ message: 'Theme must be dark, light or null' });
  });
});

// v2 devices (P1-09), alerts (P2-08) and recommendations (P3-03) are covered in integration/.

// Financial, analytics and dashboard left with the v1 data model (P1-10).
