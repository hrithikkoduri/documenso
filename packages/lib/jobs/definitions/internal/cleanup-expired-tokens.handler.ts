import { prisma } from '@documenso/prisma';
import { DateTime } from 'luxon';

import { USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER } from '../../../constants/email';
import type { JobRunIO } from '../../client/_internal/job';
import type { TCleanupExpiredTokensJobDefinition } from './cleanup-expired-tokens';

const RETENTION_DAYS = 7;

export const run = async ({ io }: { payload: TCleanupExpiredTokensJobDefinition; io: JobRunIO }) => {
  const cutoff = DateTime.now().minus({ days: RETENTION_DAYS }).toJSDate();

  const { count: passwordResetCount } = await prisma.passwordResetToken.deleteMany({
    where: {
      expiry: {
        lt: cutoff,
      },
    },
  });

  // The VerificationToken table also holds passkey challenges and organisation link tokens,
  // so only the signup confirmation identifier is swept here.
  const { count: verificationCount } = await prisma.verificationToken.deleteMany({
    where: {
      identifier: USER_SIGNUP_VERIFICATION_TOKEN_IDENTIFIER,
      expires: {
        lt: cutoff,
      },
    },
  });

  io.logger.info(
    `Cleaned up ${passwordResetCount} password reset tokens and ${verificationCount} email verification tokens expired more than ${RETENTION_DAYS} days ago`,
  );
};
