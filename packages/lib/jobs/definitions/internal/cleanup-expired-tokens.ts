import { z } from 'zod';

import type { JobDefinition } from '../../client/_internal/job';

const CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_ID = 'internal.cleanup-expired-tokens';

const CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_SCHEMA = z.object({});

export type TCleanupExpiredTokensJobDefinition = z.infer<typeof CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_SCHEMA>;

export const CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION = {
  id: CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_ID,
  name: 'Cleanup Expired Tokens',
  version: '1.0.0',
  trigger: {
    name: CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_ID,
    schema: CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_SCHEMA,
    cron: '0 3 * * *', // Daily at 03:00.
  },
  handler: async ({ payload, io }) => {
    const handler = await import('./cleanup-expired-tokens.handler');

    await handler.run({ payload, io });
  },
} as const satisfies JobDefinition<typeof CLEANUP_EXPIRED_TOKENS_JOB_DEFINITION_ID, TCleanupExpiredTokensJobDefinition>;
