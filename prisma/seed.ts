import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { hash } from "bcryptjs";
import { PrismaClient } from "../generated/prisma/client.ts";
import type { MediaStatus, MediaType } from "../generated/prisma/enums.ts";

type SeedItem = {
  title: string;
  type: MediaType;
  status: MediaStatus;
  rating?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const COMPLETION_OFFSET_MS = 12 * 60 * 60 * 1000;

const items: SeedItem[] = [
  { title: "The Hobbit", type: "book", status: "completed", rating: 3 },
  { title: "1984", type: "book", status: "planned" },
  { title: "Breaking Bad", type: "series", status: "completed", rating: 4 },
  { title: "Portal 2", type: "game", status: "completed", rating: 4 },
  { title: "The Matrix", type: "movie", status: "completed", rating: 4 },
  { title: "Stardew Valley", type: "game", status: "planned" },
  { title: "The Office", type: "series", status: "completed", rating: 1 },
  { title: "Clean Code", type: "book", status: "in_progress" },
  { title: "Neuromancer", type: "book", status: "completed", rating: 3 },
  { title: "Arrival", type: "movie", status: "planned" },
  { title: "Interstellar", type: "movie", status: "completed", rating: 2 },
  { title: "The Witcher", type: "series", status: "planned" },
  { title: "Fargo", type: "series", status: "completed", rating: 2 },
  { title: "Factorio", type: "game", status: "planned" },
  { title: "Blade Runner 2049", type: "movie", status: "completed", rating: 3 },
  { title: "Snow Crash", type: "book", status: "planned" },
  { title: "Celeste", type: "game", status: "completed", rating: 3 },
  { title: "Her", type: "movie", status: "planned" },
  {
    title: "The Name of the Wind",
    type: "book",
    status: "completed",
    rating: 4,
  },
  { title: "Mr. Robot", type: "series", status: "planned" },
  { title: "Parasite", type: "movie", status: "completed", rating: 4 },
  { title: "The Pragmatic Programmer", type: "book", status: "in_progress" },
  { title: "Arcane", type: "series", status: "completed", rating: 4 },
  { title: "Disco Elysium", type: "game", status: "planned" },
  { title: "Whiplash", type: "movie", status: "planned" },
  { title: "The Expanse", type: "series", status: "in_progress" },
  { title: "Spirited Away", type: "movie", status: "completed", rating: 5 },
  { title: "Hollow Knight", type: "game", status: "in_progress" },
  { title: "Foundation", type: "book", status: "planned" },
  { title: "Chernobyl", type: "series", status: "completed", rating: 5 },
  { title: "Elden Ring", type: "game", status: "in_progress" },
  { title: "Oppenheimer", type: "movie", status: "planned" },
  { title: "The Martian", type: "book", status: "completed", rating: 5 },
  { title: "Dark", type: "series", status: "in_progress" },
  { title: "Black Mirror", type: "series", status: "planned" },
  { title: "Inception", type: "movie", status: "completed", rating: 5 },
  { title: "Hades", type: "game", status: "in_progress" },
  { title: "Outer Wilds", type: "game", status: "planned" },
  { title: "The Witcher", type: "game", status: "planned" },
  { title: "Severance", type: "series", status: "in_progress" },
  { title: "Project Hail Mary", type: "book", status: "in_progress" },
  { title: "Dune", type: "movie", status: "planned" },
  { title: "Baldur's Gate 3", type: "game", status: "in_progress" },
  { title: "Dune", type: "book", status: "completed", rating: 5 },
];

const url = process.env["DATABASE_URL"];
if (url === undefined) {
  throw new Error(
    "DATABASE_URL is not set. Run the seed with: npx prisma db seed",
  );
}

const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

async function main(): Promise<void> {
  const user = await prisma.user.create({
    data: {
      email: "demo@example.com",
      passwordHash: await hash("password123", 10),
    },
  });

  const now = Date.now();
  await prisma.mediaItem.createMany({
    data: items.map((item, index) => {
      const createdAt = new Date(now - (items.length - index) * DAY_MS);
      const completed = item.status === "completed";
      return {
        title: item.title,
        type: item.type,
        status: item.status,
        rating: completed ? (item.rating ?? null) : null,
        completedAt: completed
          ? new Date(createdAt.getTime() + COMPLETION_OFFSET_MS)
          : null,
        userId: user.id,
        createdAt,
        updatedAt: createdAt,
      };
    }),
  });

  console.log(`Seeded user ${user.email} with ${items.length} media items`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
