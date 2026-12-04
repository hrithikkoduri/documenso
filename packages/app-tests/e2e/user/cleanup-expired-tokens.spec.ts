import { randomUUID } from 'node:crypto';
import { USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER } from '@documenso/lib/constants/email';
import { ORGANISATION_ACCOUNT_LINK_VERIFICATION_TOKEN_IDENTIFIER } from '@documenso/lib/constants/organisations';
import { prisma } from '@documenso/prisma';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, test } from '@playwright/test';

const DAY_MS = 24 * 60 * 60 * 1000;

const PASSKEY_CHALLENGE_IDENTIFIER = 'PASSKEY_CHALLENGE';

test('[USER] cleanup-expired-tokens job deletes signup tokens expired over 7 days and keeps the rest', async () => {
  const { user } = await seedUser();

  const rows = {
    passwordExpired8d: `pwd-expired-8d-${randomUUID()}`,
    passwordExpired6d: `pwd-expired-6d-${randomUUID()}`,
    passwordFuture: `pwd-future-${randomUUID()}`,
    signupExpired8d: `signup-expired-8d-${randomUUID()}`,
    signupExpired6d: `signup-expired-6d-${randomUUID()}`,
    signupFuture: `signup-future-${randomUUID()}`,
    orgLinkExpired8d: `orglink-expired-8d-${randomUUID()}`,
    passkeyExpired8d: `passkey-expired-8d-${randomUUID()}`,
  };

  try {
    await prisma.passwordResetToken.createMany({
      data: [
        {
          token: rows.passwordExpired8d,
          userId: user.id,
          expiry: new Date(Date.now() - 8 * DAY_MS),
        },
        {
          token: rows.passwordExpired6d,
          userId: user.id,
          expiry: new Date(Date.now() - 6 * DAY_MS),
        },
        {
          token: rows.passwordFuture,
          userId: user.id,
          expiry: new Date(Date.now() + DAY_MS),
        },
      ],
    });

    await prisma.verificationToken.createMany({
      data: [
        {
          identifier: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER,
          token: rows.signupExpired8d,
          userId: user.id,
          expires: new Date(Date.now() - 8 * DAY_MS),
        },
        {
          identifier: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER,
          token: rows.signupExpired6d,
          userId: user.id,
          expires: new Date(Date.now() - 6 * DAY_MS),
        },
        {
          identifier: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER,
          token: rows.signupFuture,
          userId: user.id,
          expires: new Date(Date.now() + DAY_MS),
        },
        {
          identifier: ORGANISATION_ACCOUNT_LINK_VERIFICATION_TOKEN_IDENTIFIER,
          token: rows.orgLinkExpired8d,
          userId: user.id,
          expires: new Date(Date.now() - 8 * DAY_MS),
        },
        {
          identifier: PASSKEY_CHALLENGE_IDENTIFIER,
          token: rows.passkeyExpired8d,
          userId: user.id,
          expires: new Date(Date.now() - 8 * DAY_MS),
        },
      ],
    });

    const { run } = await import('@documenso/lib/jobs/definitions/internal/cleanup-expired-tokens.handler');

    // The handler only calls io.logger.info, so the stub implements just that surface.
    await run({
      payload: {},
      io: {
        logger: {
          info: (...args: unknown[]) => console.info(...args),
        },
      } as Parameters<typeof run>[0]['io'],
    });

    const passwordTokens = await prisma.passwordResetToken.findMany({
      where: {
        userId: user.id,
      },
      select: {
        token: true,
      },
    });

    const verificationTokens = await prisma.verificationToken.findMany({
      where: {
        userId: user.id,
      },
      select: {
        token: true,
      },
    });

    const passwordLeft = passwordTokens.map((t) => t.token);
    const verificationLeft = verificationTokens.map((t) => t.token);

    expect(passwordLeft).not.toContain(rows.passwordExpired8d);
    expect(passwordLeft).toContain(rows.passwordExpired6d);
    expect(passwordLeft).toContain(rows.passwordFuture);

    expect(verificationLeft).not.toContain(rows.signupExpired8d);
    expect(verificationLeft).toContain(rows.signupExpired6d);
    expect(verificationLeft).toContain(rows.signupFuture);

    expect(verificationLeft).toContain(rows.orgLinkExpired8d);
    expect(verificationLeft).toContain(rows.passkeyExpired8d);
  } finally {
    await prisma.user.delete({
      where: {
        id: user.id,
      },
    });
  }
});
