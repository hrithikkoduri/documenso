import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  passwordResetTokens: [] as Array<{ id: number; expiry: Date }>,
  verificationTokens: [] as Array<{ id: number; expires: Date }>,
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

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

const io = { logger: { info: vi.fn() } } as never;

describe('cleanup auth tokens job', () => {
  beforeEach(() => {
    state.passwordResetTokens = [
      { id: 1, expiry: daysAgo(8) },
      { id: 2, expiry: daysAgo(3) },
      { id: 3, expiry: daysFromNow(1) },
    ];
    state.verificationTokens = [
      { id: 10, expires: daysAgo(8) },
      { id: 11, expires: daysAgo(3) },
      { id: 12, expires: daysFromNow(1) },
    ];
  });

  it('deletes password reset tokens expired more than 7 days ago and keeps the rest', async () => {
    await run({ payload: {}, io });

    expect(state.passwordResetTokens.map((t) => t.id)).toEqual([2, 3]);
  });

  it('deletes email verification tokens expired more than 7 days ago and keeps the rest', async () => {
    await run({ payload: {}, io });

    expect(state.verificationTokens.map((t) => t.id)).toEqual([11, 12]);
  });

  it('is harmless to run twice in a row', async () => {
    await run({ payload: {}, io });
    await run({ payload: {}, io });

    expect(state.passwordResetTokens.map((t) => t.id)).toEqual([2, 3]);
    expect(state.verificationTokens.map((t) => t.id)).toEqual([11, 12]);
  });
});
