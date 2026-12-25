import { it, vi, expect, beforeAll, beforeEach } from 'vitest';
import axios from 'axios';
import db from '../lib/prisma';
import { hashPassword, comparePassword } from '../utils/hash';
import { generateTokens, verifyAccessToken } from '../utils/jwt';
import {
  signup,
  login,
  refreshToken,
  logout,
  getMe,
  googleOAuth,
  githubOAuth,
} from './auth.service';
const org = { id: 'org', name: 'Example', slug: 'example' };
const input = {
  name: 'Tester',
  email: 'test@example.invalid',
  password: 'TestPassword1!',
};
const user = {
  id: 'u',
  orgId: org.id,
  name: input.name,
  email: input.email,
  role: 'owner' as const,
  isActive: true,
  tokenVersion: 1,
  organization: org,
  passwordHash: '',
};
const find = vi.mocked(db.user.findUnique, { partial: true });
const stored = vi.mocked(db.refreshToken.findUnique, { partial: true });
const valid = {
  userId: 'u',
  expiresAt: new Date(Date.now() + 600000),
  revokedAt: null,
};
const token = () =>
  generateTokens({ userId: 'u', orgId: 'org', role: 'owner', tokenVersion: 1 })
    .refreshToken;
beforeAll(async () => {
  user.passwordHash = await hashPassword(input.password);
});
beforeEach(() => {
  find.mockResolvedValue(user);
  vi.mocked(db.organization.create, { partial: true }).mockResolvedValue(org);
  vi.mocked(db.user.create, { partial: true }).mockResolvedValue(user);
  stored.mockResolvedValue(valid);
});
it('creates an owner, hashes the password and stores only the refresh hash', async () => {
  find.mockResolvedValueOnce(null);
  const result = await signup(input);
  expect(result.user.role).toBe('owner');
  expect(result.user).not.toHaveProperty('passwordHash');
  const data = vi.mocked(db.user.create).mock.calls[0][0].data;
  expect(await comparePassword(input.password, data.passwordHash)).toBe(true);
  const saved = vi.mocked(db.refreshToken.create).mock.calls[0][0].data;
  expect(saved.tokenHash).not.toEqual(result.tokens.refreshToken);
  expect(saved.tokenHash).toHaveLength(64);
});
it('rejects duplicate signup', async () => {
  await expect(signup(input)).rejects.toMatchObject({ statusCode: 409 });
  expect(db.user.create).not.toHaveBeenCalled();
});
it('uses a custom organization name', async () => {
  find.mockResolvedValueOnce(null);
  await signup({ ...input, organizationName: 'Custom' });
  expect(db.organization.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ name: 'Custom' }),
  });
});
it('signs in, records login and rotates sessions', async () => {
  const r = await login(input);
  expect(verifyAccessToken(r.tokens.accessToken)).toMatchObject({
    userId: 'u',
    tokenVersion: 1,
  });
  expect(db.refreshToken.updateMany).toHaveBeenCalled();
  expect(db.user.update).toHaveBeenCalledWith({
    where: { id: 'u' },
    data: expect.objectContaining({ lastLoginAt: expect.any(Date) }),
  });
});
it('rejects unknown accounts', async () => {
  find.mockResolvedValueOnce(null);
  await expect(login(input)).rejects.toMatchObject({ statusCode: 401 });
});
it('rejects inactive accounts', async () => {
  find.mockResolvedValueOnce({ ...user, isActive: false });
  await expect(login(input)).rejects.toMatchObject({ statusCode: 403 });
});
it('rejects incorrect passwords', async () => {
  await expect(login({ ...input, password: 'wrong' })).rejects.toMatchObject({
    statusCode: 401,
  });
});
it('revokes and replaces a valid refresh token', async () => {
  const t = token();
  expect((await refreshToken(t)).refreshToken).not.toBe(t);
  expect(db.refreshToken.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ revokedAt: null, userId: 'u' }),
    }),
  );
});
it('rejects invalid tokens', async () => {
  await expect(refreshToken('bad')).rejects.toMatchObject({ statusCode: 401 });
  expect(stored).not.toHaveBeenCalled();
});
it.each([null, { ...user, isActive: false }, { ...user, tokenVersion: 2 }])(
  'rejects an unavailable or revoked user %#!',
  async (value) => {
    find.mockResolvedValueOnce(value);
    await expect(refreshToken(token())).rejects.toMatchObject({
      statusCode: 401,
    });
  },
);
it.each([
  null,
  { ...valid, revokedAt: new Date() },
  { ...valid, expiresAt: new Date(0) },
])('rejects unusable sessions %#', async (value) => {
  stored.mockResolvedValueOnce(value);
  await expect(refreshToken(token())).rejects.toMatchObject({
    statusCode: 401,
  });
});
it('stops when a concurrent request consumed the token', async () => {
  vi.mocked(db.refreshToken.updateMany).mockResolvedValueOnce({ count: 0 });
  await expect(refreshToken(token())).rejects.toMatchObject({
    statusCode: 401,
  });
  expect(db.refreshToken.create).not.toHaveBeenCalled();
});
it('logs out and revokes sessions', async () => {
  await logout('u', 'org');
  expect(db.user.update).toHaveBeenCalledWith({
    where: { id: 'u' },
    data: { tokenVersion: { increment: 1 } },
  });
  expect(db.activityLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ action: 'user.logout' }),
  });
});
it('selects profile data without passwords', async () => {
  expect(await getMe('u')).toMatchObject({ email: user.email });
  expect(find.mock.calls[0][0].select).not.toHaveProperty('passwordHash');
});
it.each([true, false])(
  'handles Google login for existing account %s',
  async (exists) => {
    if (!exists) find.mockResolvedValueOnce(null);
    vi.mocked(axios.get).mockResolvedValueOnce({
      data: { email: user.email, email_verified: true, name: user.name },
    });
    expect((await googleOAuth({ accessToken: 'test' })).user.email).toBe(
      user.email,
    );
    expect(db.user.create).toHaveBeenCalledTimes(exists ? 0 : 1);
  },
);
it('rejects invalid Google tokens', async () => {
  vi.mocked(axios.get).mockRejectedValueOnce({ response: { status: 401 } });
  await expect(googleOAuth({ accessToken: 'invalid' })).rejects.toMatchObject({
    statusCode: 401,
  });
});
function github(verified = true) {
  vi.mocked(axios.post).mockResolvedValueOnce({
    data: { access_token: 'fake' },
  });
  vi.mocked(axios.get)
    .mockResolvedValueOnce({ data: { login: 'tester' } })
    .mockResolvedValueOnce({
      data: [{ email: user.email, primary: true, verified }],
    });
  return githubOAuth('code');
}
it('creates a GitHub account for verified primary email', async () => {
  find.mockResolvedValueOnce(null);
  expect((await github()).user.email).toBe(user.email);
  expect(db.user.create).toHaveBeenCalled();
});
it('rejects GitHub accounts without verified primary email', async () => {
  await expect(github(false)).rejects.toMatchObject({ statusCode: 400 });
});
it('blocks inactive GitHub users', async () => {
  find.mockResolvedValueOnce({ ...user, isActive: false });
  await expect(github()).rejects.toMatchObject({ statusCode: 403 });
});
