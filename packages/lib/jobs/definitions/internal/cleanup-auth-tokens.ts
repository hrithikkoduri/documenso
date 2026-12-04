import { z } from 'zod';

import type { JobDefinition } from '../../client/_internal/job';

const CLEANUP_AUTH_TOKENS_JOB_DEFINITION_ID = 'internal.cleanup-auth-tokens';

const CLEANUP_AUTH_TOKENS_JOB_DEFINITION_SCHEMA = z.object({});

export type TCleanupAuthTokensJobDefinition = z.infer<typeof CLEANUP_AUTH_TOKENS_JOB_DEFINITION_SCHEMA>;

export const CLEANUP_AUTH_TOKENS_JOB_DEFINITION = {
  id: CLEANUP_AUTH_TOKENS_JOB_DEFINITION_ID,
  name: 'Cleanup Auth Tokens',
  version: '1.0.0',
  trigger: {
    name: CLEANUP_AUTH_TOKENS_JOB_DEFINITION_ID,
    schema: CLEANUP_AUTH_TOKENS_JOB_DEFINITION_SCHEMA,
    cron: '0 4 * * *', // Daily at 04:00.
  },
  handler: async ({ payload, io }) => {
    const handler = await import('./cleanup-auth-tokens.handler');

    await handler.run({ payload, io });
  },
} as const satisfies JobDefinition<typeof CLEANUP_AUTH_TOKENS_JOB_DEFINITION_ID, TCleanupAuthTokensJobDefinition>;
