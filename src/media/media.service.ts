import createError from "http-errors";
import { Prisma } from "../../generated/prisma/client.ts";
import { prisma } from "../db/prisma.ts";
import { applyCompletionRule } from "./completion-rule.ts";
import type {
  CreateMediaInput,
  ListMediaQuery,
  MediaStatusValue,
  MediaTypeValue,
  UpdateMediaInput,
} from "./media.schema.ts";

const MEDIA_NOT_FOUND = "Media item not found";

const mediaSelect = {
  id: true,
  title: true,
  type: true,
  status: true,
  rating: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MediaItemSelect;

export type MediaItem = Prisma.MediaItemGetPayload<{
  select: typeof mediaSelect;
}>;

type ListParams = {
  status?: MediaStatusValue;
  type?: MediaTypeValue;
  page: number;
  perPage: number;
  sort?: ListMediaQuery["sort"];
  order: ListMediaQuery["order"];
};

type MediaPage = {
  items: MediaItem[];
  page: number;
  perPage: number;
  totalItems: number;
  totalPages: number;
};

export async function list(
  userId: number,
  { status, type, page, perPage, sort, order }: ListParams,
): Promise<MediaPage> {
  const where = { userId, status, type };
  const skip = (page - 1) * perPage;
  const [items, totalItems] = await Promise.all([
    sort === "rating"
      ? listByRating(userId, status, type, order, skip, perPage)
      : prisma.mediaItem.findMany({
          where,
          select: mediaSelect,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip,
          take: perPage,
        }),
    prisma.mediaItem.count({ where }),
  ]);
  return {
    items,
    page,
    perPage,
    totalItems,
    totalPages: Math.ceil(totalItems / perPage),
  };
}

// Prisma's orderBy cannot compare titles ignoring letter case, so the page's
// ids come from raw SQL. COLLATE NOCASE folds ASCII letters only.
async function listByRating(
  userId: number,
  status: MediaStatusValue | undefined,
  type: MediaTypeValue | undefined,
  order: ListMediaQuery["order"],
  skip: number,
  take: number,
): Promise<MediaItem[]> {
  const statusFilter =
    status === undefined ? Prisma.empty : Prisma.sql`AND "status" = ${status}`;
  const typeFilter =
    type === undefined ? Prisma.empty : Prisma.sql`AND "type" = ${type}`;
  const direction = Prisma.raw(order === "asc" ? "ASC" : "DESC");
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT "id" FROM "MediaItem"
    WHERE "userId" = ${userId} ${statusFilter} ${typeFilter}
    ORDER BY "rating" IS NULL, "rating" ${direction},
      "title" COLLATE NOCASE ASC, "createdAt" DESC, "id" DESC
    LIMIT ${take} OFFSET ${skip}`;
  const ids = rows.map((row) => Number(row.id));
  const items = await prisma.mediaItem.findMany({
    where: { userId, id: { in: ids } },
    select: mediaSelect,
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function getById(userId: number, id: number): Promise<MediaItem> {
  const item = await prisma.mediaItem.findFirst({
    where: { id, userId },
    select: mediaSelect,
  });
  if (item === null) {
    throw createError(404, MEDIA_NOT_FOUND);
  }
  return item;
}

export async function create(
  userId: number,
  input: CreateMediaInput,
): Promise<MediaItem> {
  const now = new Date();
  const state = applyCompletionRule(null, input, now);
  return prisma.mediaItem.create({
    data: {
      title: input.title,
      type: input.type,
      ...state,
      userId,
      createdAt: now,
    },
    select: mediaSelect,
  });
}

export async function update(
  userId: number,
  id: number,
  input: UpdateMediaInput,
): Promise<MediaItem> {
  const current = await getById(userId, id);
  const state = applyCompletionRule(current, input, new Date());
  try {
    return await prisma.mediaItem.update({
      where: { id, userId },
      data: { title: input.title, type: input.type, ...state },
      select: mediaSelect,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw createError(404, MEDIA_NOT_FOUND);
    }
    throw error;
  }
}

export async function remove(userId: number, id: number): Promise<void> {
  const { count } = await prisma.mediaItem.deleteMany({
    where: { id, userId },
  });
  if (count === 0) {
    throw createError(404, MEDIA_NOT_FOUND);
  }
}
