import { prisma } from '@documenso/prisma';
import { EnvelopeType } from '@prisma/client';

import { TEAM_DOCUMENT_VISIBILITY_MAP } from '../../constants/teams';
import type { TFolderType } from '../../types/folder-type';
import { getTeamById } from '../team/get-team';

export interface FindFoldersInternalOptions {
  userId: number;
  teamId: number;
  parentId?: string | null;
  type?: TFolderType;
}

export const findFoldersInternal = async ({ userId, teamId, parentId, type }: FindFoldersInternalOptions) => {
  const team = await getTeamById({ userId, teamId });

  const visibilityFilters = {
    visibility: {
      in: TEAM_DOCUMENT_VISIBILITY_MAP[team.currentTeamRole],
    },
  };

  const whereClause = {
    AND: [
      { parentId },
      {
        OR: [
          { teamId, ...visibilityFilters },
          { userId, teamId },
        ],
      },
    ],
  };

  const folders = await prisma.folder.findMany({
    where: {
      ...whereClause,
      ...(type ? { type } : {}),
    },
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
  });

  if (folders.length === 0) {
    return [];
  }

  const folderIds = folders.map((folder) => folder.id);

  const [subfolders, envelopeCounts, subfolderCounts] = await Promise.all([
    prisma.folder.findMany({
      where: {
        parentId: {
          in: folderIds,
        },
        teamId,
        ...visibilityFilters,
      },
      orderBy: {
        createdAt: 'desc',
      },
    }),
    prisma.envelope.groupBy({
      by: ['folderId', 'type'],
      where: {
        folderId: {
          in: folderIds,
        },
        deletedAt: null,
      },
      _count: {
        _all: true,
      },
    }),
    prisma.folder.groupBy({
      by: ['parentId'],
      where: {
        parentId: {
          in: folderIds,
        },
        teamId,
        ...visibilityFilters,
      },
      _count: {
        _all: true,
      },
    }),
  ]);

  const subfoldersByParentId = new Map<string, typeof subfolders>();

  for (const subfolder of subfolders) {
    if (!subfolder.parentId) {
      continue;
    }

    const siblings = subfoldersByParentId.get(subfolder.parentId) ?? [];

    siblings.push(subfolder);
    subfoldersByParentId.set(subfolder.parentId, siblings);
  }

  const envelopeCountByFolderId = new Map<string, { documents: number; templates: number }>();

  for (const envelopeCount of envelopeCounts) {
    if (!envelopeCount.folderId) {
      continue;
    }

    const counts = envelopeCountByFolderId.get(envelopeCount.folderId) ?? {
      documents: 0,
      templates: 0,
    };

    if (envelopeCount.type === EnvelopeType.DOCUMENT) {
      counts.documents = envelopeCount._count._all;
    }

    if (envelopeCount.type === EnvelopeType.TEMPLATE) {
      counts.templates = envelopeCount._count._all;
    }

    envelopeCountByFolderId.set(envelopeCount.folderId, counts);
  }

  const subfolderCountByFolderId = new Map<string, number>();

  for (const subfolderCount of subfolderCounts) {
    if (!subfolderCount.parentId) {
      continue;
    }

    subfolderCountByFolderId.set(subfolderCount.parentId, subfolderCount._count._all);
  }

  return folders.map((folder) => {
    const folderSubfolders = subfoldersByParentId.get(folder.id) ?? [];

    const envelopeCount = envelopeCountByFolderId.get(folder.id) ?? {
      documents: 0,
      templates: 0,
    };

    return {
      ...folder,
      subfolders: folderSubfolders.map((subfolder) => ({
        ...subfolder,
        subfolders: [],
        _count: {
          documents: 0,
          templates: 0,
          subfolders: 0,
        },
      })),
      _count: {
        documents: envelopeCount.documents,
        templates: envelopeCount.templates,
        subfolders: subfolderCountByFolderId.get(folder.id) ?? 0,
      },
    };
  });
};
