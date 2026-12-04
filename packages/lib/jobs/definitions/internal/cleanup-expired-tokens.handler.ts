import { USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER } from '@documenso/lib/constants/email';
import { prisma } from '@documenso/prisma';
import { DateTime } from 'luxon';

import type { JobRunIO } from '../../client/_internal/job';
import type { TCleanupExpiredTokensJobDefinition } from './cleanup-expired-tokens';

const EXPIRED_TOKEN_RETENTION_DAYS = 7;

export const run = async ({ io }: { payload: TCleanupExpiredTokensJobDefinition; io: JobRunIO }) => {
  const cutoff = DateTime.now().minus({ days: EXPIRED_TOKEN_RETENTION_DAYS }).toJSDate();

  const { count: passwordResetCount } = await prisma.passwordResetToken.deleteMany({
    where: {
      expiry: {
        lt: cutoff,
      },
    },
  });

  const { count: verificationCount } = await prisma.verificationToken.deleteMany({
    where: {
      identifier: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER,
      expires: {
        lt: cutoff,
      },
    },
  });

  io.logger.info(
    `Cleaned up ${passwordResetCount} password reset tokens and ${verificationCount} verification tokens expired before ${cutoff.toISOString()}`,
  );
};
