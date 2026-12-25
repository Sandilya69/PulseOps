import { beforeEach, vi } from 'vitest';

// Only persistence and external delivery are mocked. Use real service logic,
// errors, password hashing, signed tokens, permissions and slug generation.
vi.mock('../lib/prisma', () => {
  const model = () => ({
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(async () => []),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(async () => 0),
    updateMany: vi.fn(async () => ({ count: 1 })),
  });
  const db = {
    user: model(),
    organization: model(),
    invitation: model(),
    notificationPreference: model(),
    refreshToken: model(),
    verificationToken: model(),
    activityLog: model(),
    incident: model(),
    incidentTimelineEvent: model(),
    integration: model(),
    monitoredApi: model(),
    apiCheck: model(),
    onCallSchedule: model(),
    supportTicket: model(),
    ticketMessage: model(),
    $transaction: vi.fn((work) =>
      typeof work === 'function' ? work(db) : Promise.all(work),
    ),
  };
  return { default: db, prisma: db };
});
vi.mock('../services/resend.service', () => ({
  sendEmail: vi.fn(async () => true),
}));
vi.mock('../services/integration.service', () => ({
  dispatchDiscordAlert: vi.fn(),
  dispatchEmailAlert: vi.fn(),
  dispatchSmsAlert: vi.fn(),
  dispatchWhatsAppAlert: vi.fn(),
  dispatchVoiceCallAlert: vi.fn(),
}));
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
Object.assign(process.env, {
  JWT_ACCESS_SECRET: 'test-only-access-secret',
  JWT_REFRESH_SECRET: 'test-only-refresh-secret',
  JWT_ACCESS_EXPIRY: '15m',
  JWT_REFRESH_EXPIRY: '7d',
  GOOGLE_CLIENT_ID: 'test-google',
  GITHUB_CLIENT_ID: 'test-github',
  GITHUB_CLIENT_SECRET: 'test-secret',
  FRONTEND_URL: 'http://localhost:3000',
  GITHUB_CALLBACK_URL: 'http://localhost:3000/auth/github/callback',
});
beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
