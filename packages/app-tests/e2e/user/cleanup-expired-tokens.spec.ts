import { prisma } from '@documenso/prisma';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

test('[USER] cleanup-expired-tokens job deletes tokens expired over 7 days and keeps the rest', async () => {
  const { user } = await seedUser();

  const rows = {
    passwordExpired8d: `pwd-expired-8d-${randomUUID()}`,
    passwordExpired6d: `pwd-expired-6d-${randomUUID()}`,
    passwordFuture: `pwd-future-${randomUUID()}`,
    verifyExpired8d: `verify-expired-8d-${randomUUID()}`,
    verifyExpired6d: `verify-expired-6d-${randomUUID()}`,
    verifyFuture: `verify-future-${randomUUID()}`,
  };

  try {
    await prisma.passwordResetToken.createMany({
      data: [
        { token: rows.passwordExpired8d, userId: user.id, expiry: new Date(Date.now() - 8 * DAY_MS) },
        { token: rows.passwordExpired6d, userId: user.id, expiry: new Date(Date.now() - 6 * DAY_MS) },
        { token: rows.passwordFuture, userId: user.id, expiry: new Date(Date.now() + DAY_MS) },
      ],
    });

    await prisma.verificationToken.createMany({
      data: [
        {
          identifier: 'confirmation-email',
          token: rows.verifyExpired8d,
          userId: user.id,
          expires: new Date(Date.now() - 8 * DAY_MS),
        },
        {
          identifier: 'confirmation-email',
          token: rows.verifyExpired6d,
          userId: user.id,
          expires: new Date(Date.now() - 6 * DAY_MS),
        },
        {
          identifier: 'confirmation-email',
          token: rows.verifyFuture,
          userId: user.id,
          expires: new Date(Date.now() + DAY_MS),
        },
      ],
    });

    const { run } = await import('@documenso/lib/jobs/definitions/internal/cleanup-expired-tokens.handler');

    await run({
      payload: {},
      io: {
        runTask: async (_key, callback) => callback(),
        triggerJob: async () => undefined,
        wait: async () => undefined,
        logger: {
          info: (...args: unknown[]) => console.info(...args),
          error: (...args: unknown[]) => console.error(...args),
          debug: () => undefined,
          warn: (...args: unknown[]) => console.warn(...args),
        },
      } as Parameters<typeof run>[0]['io'],
    });

    const passwordTokens = await prisma.passwordResetToken.findMany({
      where: { userId: user.id },
      select: { token: true },
    });
    const verificationTokens = await prisma.verificationToken.findMany({
      where: { userId: user.id },
      select: { token: true },
    });

    const passwordLeft = passwordTokens.map((t) => t.token);
    const verificationLeft = verificationTokens.map((t) => t.token);

    expect(passwordLeft).not.toContain(rows.passwordExpired8d);
    expect(passwordLeft).toContain(rows.passwordExpired6d);
    expect(passwordLeft).toContain(rows.passwordFuture);

    expect(verificationLeft).not.toContain(rows.verifyExpired8d);
    expect(verificationLeft).toContain(rows.verifyExpired6d);
    expect(verificationLeft).toContain(rows.verifyFuture);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});
