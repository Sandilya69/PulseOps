import { expect, it } from 'vitest';
import { generateTokens, verifyAccessToken, verifyRefreshToken } from './jwt';
const user = { userId: 'user', orgId: 'org', role: 'owner', tokenVersion: 3 };
it('creates distinct access and refresh tokens', () => {
  const pair = generateTokens(user);
  expect(pair.accessToken).not.toBe(pair.refreshToken);
});
it('does not reuse refresh tokens within one second', () => {
  expect(generateTokens(user).refreshToken).not.toBe(
    generateTokens(user).refreshToken,
  );
});
it('round trips identity and session version', () =>
  expect(verifyAccessToken(generateTokens(user).accessToken)).toEqual(user));
it('round trips the refresh payload', () =>
  expect(verifyRefreshToken(generateTokens(user).refreshToken)).toEqual(user));
it('rejects invalid access tokens', () =>
  expect(verifyAccessToken('bad')).toBeNull());
it('rejects invalid refresh tokens', () =>
  expect(verifyRefreshToken('bad')).toBeNull());
it('does not interchange token types', () => {
  const pair = generateTokens(user);
  expect(verifyAccessToken(pair.refreshToken)).toBeNull();
  expect(verifyRefreshToken(pair.accessToken)).toBeNull();
});
