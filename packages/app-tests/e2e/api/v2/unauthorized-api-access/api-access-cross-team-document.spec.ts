import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { createEmbeddingPresignToken } from '@documenso/lib/server-only/embedding-presign/create-embedding-presign-token';
import { createApiToken } from '@documenso/lib/server-only/public-api/create-api-token';
import { mapSecondaryIdToDocumentId } from '@documenso/lib/utils/envelope';
import { prisma } from '@documenso/prisma';
import { seedPendingDocument } from '@documenso/prisma/seed/documents';
import { seedTeamMember } from '@documenso/prisma/seed/teams';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, test } from '@playwright/test';
import { DocumentVisibility, TeamMemberRole } from '@prisma/client';

import { apiSignin } from '../../../fixtures/authentication';

const WEBAPP_BASE_URL = NEXT_PUBLIC_WEBAPP_URL();
const apiV2 = `${WEBAPP_BASE_URL}/api/v2-beta`;
const apiV1 = `${WEBAPP_BASE_URL}/api/v1`;
const filesBase = `${WEBAPP_BASE_URL}/api/files`;

test.describe.configure({
  mode: 'parallel',
});

const createTokenForUser = async (userId: number, teamId: number, tokenName: string) => {
  const { token } = await createApiToken({ userId, teamId, tokenName, expiresIn: null });

  return token;
};

const fileUrl = (envelopeId: string, envelopeItemId: string) =>
  `${filesBase}/envelope/${envelopeId}/envelopeItem/${envelopeItemId}`;

const downloadUrl = (envelopeId: string, envelopeItemId: string) =>
  `${filesBase}/envelope/${envelopeId}/envelopeItem/${envelopeItemId}/download/original`;

const snapshot = (envelopeId: string) =>
  prisma.envelope.findFirstOrThrow({
    where: { id: envelopeId },
    select: { status: true, title: true, visibility: true, deletedAt: true, updatedAt: true },
  });

const seedTeamBDocument = async () => {
  const { user: ownerB, team: teamB } = await seedUser();
  const { user: recipient } = await seedUser();
  const docB = await seedPendingDocument(ownerB, teamB.id, [recipient]);

  return { ownerB, teamB, docB, itemB: docB.envelopeItems[0] };
};

test.describe('Cross-team document access', () => {
  test('team A API token is refused read, download and write on a team B document', async ({ request }) => {
    const { docB, itemB } = await seedTeamBDocument();
    const { user: userA, team: teamA } = await seedUser();
    const tokenA = await createTokenForUser(userA.id, teamA.id, 'team-a');
    const headers = { Authorization: `Bearer ${tokenA}` };
    const legacyId = mapSecondaryIdToDocumentId(docB.secondaryId);

    const before = await snapshot(docB.id);

    const read = await request.get(`${apiV1}/documents/${legacyId}`, { headers });
    expect(read.status()).toBe(404);

    const download = await request.get(`${apiV2}/envelope/item/${itemB.id}/download`, { headers });
    expect(download.status()).toBe(404);
    expect(download.headers()['content-type'] ?? '').not.toContain('application/pdf');

    const write = await request.post(`${apiV2}/envelope/cancel`, { headers, data: { envelopeId: docB.id } });
    expect(write.status()).toBe(404);

    expect(await snapshot(docB.id)).toEqual(before);
  });

  test('team A unscoped presign token is refused the file of a team B document', async ({ request }) => {
    const { docB, itemB } = await seedTeamBDocument();
    const { user: userA, team: teamA } = await seedUser();
    const apiTokenA = await createTokenForUser(userA.id, teamA.id, 'team-a-presign');

    // An unscoped token from team A must not bind to team B's file.
    const { token: unscoped } = await createEmbeddingPresignToken({ apiToken: apiTokenA });

    const res = await request.get(`${fileUrl(docB.id, itemB.id)}?token=${unscoped}`);
    expect(res.status()).toBe(404);
    expect(res.headers()['content-type'] ?? '').not.toContain('application/pdf');
  });

  test('a presign token scoped to team B document returns its bytes', async ({ request }) => {
    const { ownerB, teamB, docB, itemB } = await seedTeamBDocument();
    const apiTokenB = await createTokenForUser(ownerB.id, teamB.id, 'owner-scoped');
    const { token: scoped } = await createEmbeddingPresignToken({
      apiToken: apiTokenB,
      scope: `envelopeId:${docB.id}`,
    });

    const res = await request.get(`${fileUrl(docB.id, itemB.id)}?token=${scoped}`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/pdf');
  });

  test('team A session is refused the file and download of a team B document', async ({ page }) => {
    const { docB, itemB } = await seedTeamBDocument();
    const { user: userA } = await seedUser();

    await apiSignin({ page, email: userA.email });

    const file = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(file.status()).toBe(404);
    expect(file.headers()['content-type'] ?? '').not.toContain('application/pdf');

    const download = await page.request.get(downloadUrl(docB.id, itemB.id));
    expect(download.status()).toBe(404);
  });

  test('a plain member of team B is refused the file of team B ADMIN-visibility document', async ({ page }) => {
    const { ownerB, teamB, docB, itemB } = await seedTeamBDocument();

    await prisma.envelope.update({
      where: { id: docB.id },
      data: { visibility: DocumentVisibility.ADMIN },
    });

    const member = await seedTeamMember({ teamId: teamB.id, role: TeamMemberRole.MEMBER });
    await apiSignin({ page, email: member.email });

    const file = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(file.status()).toBe(404);
    expect(file.headers()['content-type'] ?? '').not.toContain('application/pdf');

    const download = await page.request.get(`${apiV2}/envelope/item/${itemB.id}/download`, {
      headers: { Authorization: `Bearer ${await createTokenForUser(member.id, teamB.id, 'member-b')}` },
    });
    expect(download.status()).toBe(404);

    // Owner keeps access to the same document.
    await apiSignin({ page, email: ownerB.email });
    const ownerFile = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(ownerFile.status()).toBe(200);
  });

  test('a plain member of team B is refused a MANAGER_AND_ABOVE document of team B', async ({ page }) => {
    const { teamB, docB, itemB } = await seedTeamBDocument();

    await prisma.envelope.update({
      where: { id: docB.id },
      data: { visibility: DocumentVisibility.MANAGER_AND_ABOVE },
    });

    const member = await seedTeamMember({ teamId: teamB.id, role: TeamMemberRole.MEMBER });
    await apiSignin({ page, email: member.email });

    const file = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(file.status()).toBe(404);
  });

  test('owner and a normal member of team B still get the document and its file', async ({ page }) => {
    const { ownerB, teamB, docB, itemB } = await seedTeamBDocument();
    const member = await seedTeamMember({ teamId: teamB.id, role: TeamMemberRole.MEMBER });

    await apiSignin({ page, email: ownerB.email });
    const ownerRes = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(ownerRes.status()).toBe(200);
    expect(ownerRes.headers()['content-type']).toContain('application/pdf');

    await apiSignin({ page, email: member.email });
    const memberRes = await page.request.get(fileUrl(docB.id, itemB.id));
    expect(memberRes.status()).toBe(200);
    expect(memberRes.headers()['content-type']).toContain('application/pdf');
  });

  test('a presign token scoped to document A is refused on document B of the same team', async ({ request }) => {
    const { ownerB, teamB } = await seedTeamBDocument();
    const { recipient } = { recipient: (await seedUser()).user };
    const docA = await seedPendingDocument(ownerB, teamB.id, [recipient]);
    const docB = await seedPendingDocument(ownerB, teamB.id, [recipient]);

    const apiTokenB = await createTokenForUser(ownerB.id, teamB.id, 'owner-presign');
    const { token: presignA } = await createEmbeddingPresignToken({
      apiToken: apiTokenB,
      scope: `envelopeId:${docA.id}`,
    });

    const onB = await request.get(`${fileUrl(docB.id, docB.envelopeItems[0].id)}?token=${presignA}`);
    expect(onB.status()).toBe(404);

    const onA = await request.get(`${fileUrl(docA.id, docA.envelopeItems[0].id)}?token=${presignA}`);
    expect(onA.status()).toBe(200);
  });
});
