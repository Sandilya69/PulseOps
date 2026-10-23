const STORAGE_KEY = 'pulseops:github-oauth-state';
const STATE_TTL_MS = 10 * 60 * 1000;

export function createGithubOAuthState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const state = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state, createdAt: Date.now() }));
  return state;
}

export function consumeGithubOAuthState(returnedState: string | null): boolean {
  const saved = sessionStorage.getItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  if (!saved || !returnedState) return false;

  try {
    const parsed = JSON.parse(saved) as { state?: unknown; createdAt?: unknown };
    return typeof parsed.state === 'string' &&
      typeof parsed.createdAt === 'number' &&
      Date.now() - parsed.createdAt <= STATE_TTL_MS &&
      parsed.state === returnedState;
  } catch {
    return false;
  }
}
