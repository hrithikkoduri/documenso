import { prisma } from '@documenso/prisma';
import { DateTime } from 'luxon';

import type { JobRunIO } from '../../client/_internal/job';
import type { TCleanupAuthTokensJobDefinition } from './cleanup-auth-tokens';

const AUTH_TOKEN_RETENTION_DAYS = 7;

export const run = async ({ io }: { payload: TCleanupAuthTokensJobDefinition; io: JobRunIO }) => {
  const cutoff = DateTime.now().minus({ days: AUTH_TOKEN_RETENTION_DAYS }).toJSDate();

  const [passwordResetTokens, verificationTokens] = await Promise.all([
    prisma.passwordResetToken.deleteMany({
      where: {
        expiry: {
          lt: cutoff,
        },
      },
    }),
    // The sweep is deliberately by expiry across all identifiers in this table, not just
    // email verification: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER (packages/lib/constants/email.ts),
    // 'PASSKEY_CHALLENGE' and ORGANISATION_ACCOUNT_LINK_VERIFICATION_TOKEN_IDENTIFIER
    // (packages/lib/constants/organisations.ts) are single-use and short-lived, so an expired row
    // is dead for every reader once it is 7 days past expiry.
    prisma.verificationToken.deleteMany({
      where: {
        expires: {
          lt: cutoff,
        },
      },
    }),
  ]);

  const total = passwordResetTokens.count + verificationTokens.count;

  if (total > 0) {
    io.logger.info(
      `Cleaned up ${total} expired auth tokens (${passwordResetTokens.count} password reset, ${verificationTokens.count} verification)`,
    );
  } else {
    io.logger.info('No expired auth tokens to clean up');
  }
};
