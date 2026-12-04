import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  passwordResetTokens: [] as Array<{ id: number; expiry: Date }>,
  verificationTokens: [] as Array<{ id: number; identifier: string; expires: Date }>,
}));

vi.mock('@documenso/prisma', () => ({
  prisma: {
    passwordResetToken: {
      // Mirrors the handler's `expiry < cutoff` filter over the in-memory rows.
      deleteMany: vi.fn(({ where }: { where: { expiry: { lt: Date } } }) => {
        const before = state.passwordResetTokens.length;
        state.passwordResetTokens = state.passwordResetTokens.filter((t) => t.expiry >= where.expiry.lt);
        return { count: before - state.passwordResetTokens.length };
      }),
    },
    verificationToken: {
      // Mirrors the handler's `expires < cutoff` filter over the in-memory rows.
      deleteMany: vi.fn(({ where }: { where: { expires: { lt: Date } } }) => {
        const before = state.verificationTokens.length;
        state.verificationTokens = state.verificationTokens.filter((t) => t.expires >= where.expires.lt);
        return { count: before - state.verificationTokens.length };
      }),
    },
  },
}));

import { run } from './cleanup-auth-tokens.handler';

// Fixed clock so the 7-day boundary is exact: cutoff is NOW minus 7 days.
const NOW = new Date('2026-01-15T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

const io = { logger: { info: vi.fn() } } as never;

describe('cleanup auth tokens job', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    state.passwordResetTokens = [
      { id: 1, expiry: daysAgo(8) },
      { id: 2, expiry: daysAgo(3) },
      { id: 3, expiry: daysFromNow(1) },
      { id: 4, expiry: daysAgo(7) },
    ];
    state.verificationTokens = [
      { id: 10, identifier: 'confirmation-email', expires: daysAgo(8) },
      { id: 11, identifier: 'confirmation-email', expires: daysAgo(3) },
      { id: 12, identifier: 'confirmation-email', expires: daysFromNow(1) },
      { id: 13, identifier: 'PASSKEY_CHALLENGE', expires: daysAgo(8) },
      { id: 14, identifier: 'confirmation-email', expires: daysAgo(7) },
    ];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('deletes password reset tokens expired more than 7 days ago and keeps the rest', async () => {
    await run({ payload: {}, io });

    expect(state.passwordResetTokens.map((t) => t.id)).toEqual([2, 3, 4]);
  });

  it('deletes email verification tokens expired more than 7 days ago and keeps the rest', async () => {
    await run({ payload: {}, io });

    expect(state.verificationTokens.map((t) => t.id)).toEqual([11, 12, 14]);
  });

  it('deletes a PASSKEY_CHALLENGE verification token expired 8 days ago', async () => {
    await run({ payload: {}, io });

    expect(state.verificationTokens.find((t) => t.id === 13)).toBeUndefined();
  });

  it('keeps a token expiring exactly 7 days before now (strict lt)', async () => {
    await run({ payload: {}, io });

    expect(state.passwordResetTokens.find((t) => t.id === 4)).toBeDefined();
    expect(state.verificationTokens.find((t) => t.id === 14)).toBeDefined();
  });

  it('is harmless to run twice in a row', async () => {
    await run({ payload: {}, io });
    await run({ payload: {}, io });

    expect(state.passwordResetTokens.map((t) => t.id)).toEqual([2, 3, 4]);
    expect(state.verificationTokens.map((t) => t.id)).toEqual([11, 12, 14]);
  });
});
