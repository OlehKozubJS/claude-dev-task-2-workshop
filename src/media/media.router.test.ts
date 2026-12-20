import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";

// An agent keeps the session cookie between requests, like a browser.
let agent = request.agent(app);

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();

  agent = request.agent(app);
  await agent
    .post("/auth/register")
    .send({ email: "user@example.com", password: "password123" });
});

describe("POST /media", () => {
  it("creates an item with the planned status by default", async () => {
    const res = await agent
      .post("/media")
      .send({ title: "Dune", type: "book" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: "Dune",
      type: "book",
      status: "planned",
      rating: null,
      completedAt: null,
    });
  });

  it("sets the completion date when creating a completed item", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed", rating: 5 });

    const item = await prisma.mediaItem.findFirstOrThrow();
    expect(item.completedAt).toBeInstanceOf(Date);
  });

  it("rejects an item without a title", async () => {
    const res = await agent.post("/media").send({ type: "book" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.title");
  });
});

describe("GET /media/:id", () => {
  it("returns an item by id", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: item.id, title: "Dune" });
  });

  it("returns 404 for an item that does not exist", async () => {
    const res = await agent.get("/media/999999");

    expect(res.status).toBe(404);
  });
});

describe("PATCH /media/:id", () => {
  it("updates the title of an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent
      .patch(`/media/${item.id}`)
      .send({ title: "Dune Messiah" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Dune Messiah", type: "book" });
  });

  it("rejects an empty update", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({});

    expect(res.status).toBe(400);
  });
});

describe("DELETE /media/:id", () => {
  it("deletes an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(204);
    expect(await prisma.mediaItem.count()).toBe(0);
  });
});

describe("GET /media", () => {
  it("returns 401 without a session", async () => {
    const res = await request(app).get("/media");

    expect(res.status).toBe(401);
  });

  it("lists the newest items first by default", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Third" }, { title: "Second" }, { title: "First" }],
    });
  });

  it("filters items by status", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed" });
    await agent
      .post("/media")
      .send({ title: "Hades", type: "game", status: "planned" });

    const res = await agent.get("/media?status=completed");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });

  it("returns the requested page with the totals", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media?page=2&perPage=2");

    expect(res.body).toMatchObject({
      items: [{ title: "First" }],
      page: 2,
      perPage: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });

  it("rejects an invalid page number", async () => {
    const res = await agent.get("/media?page=0");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.page");
  });
});

describe("GET /media sorted by rating", () => {
  type Page = {
    items: { id: number; title: string }[];
    totalItems: number;
    totalPages: number;
  };

  async function addItem(
    title: string,
    rating?: number,
    status = rating === undefined ? "planned" : "completed",
    type = "book",
  ): Promise<number> {
    const res = await agent
      .post("/media")
      .send({ title, type, status, rating });
    return (res.body as { id: number }).id;
  }

  async function getPage(query: string): Promise<Page> {
    const res = await agent.get(`/media?${query}`);
    expect(res.status).toBe(200);
    return res.body as Page;
  }

  async function getTitles(query: string): Promise<string[]> {
    const page = await getPage(query);
    return page.items.map((item) => item.title);
  }

  beforeEach(async () => {
    await addItem("Low", 1);
    await addItem("Unrated");
    await addItem("High", 5);
    await addItem("Middle", 3);
  });

  it("orders the highest rating first by default, unrated last", async () => {
    expect(await getTitles("sort=rating")).toEqual([
      "High",
      "Middle",
      "Low",
      "Unrated",
    ]);
  });

  it("orders the highest rating first with order=desc", async () => {
    expect(await getTitles("sort=rating&order=desc")).toEqual([
      "High",
      "Middle",
      "Low",
      "Unrated",
    ]);
  });

  it("orders the lowest rating first with order=asc, unrated last", async () => {
    expect(await getTitles("sort=rating&order=asc")).toEqual([
      "Low",
      "Middle",
      "High",
      "Unrated",
    ]);
  });

  it("orders equal ratings by title ignoring case, then newest first", async () => {
    await prisma.mediaItem.deleteMany();
    await addItem("Zelda", 4);
    const olderDune = await addItem("dune", 4);
    await addItem("abc", 4);
    const newerDune = await addItem("Dune", 4);

    for (const order of ["asc", "desc"]) {
      const page = await getPage(`sort=rating&order=${order}`);

      expect(page.items).toMatchObject([
        { title: "abc" },
        { id: newerDune, title: "Dune" },
        { id: olderDune, title: "dune" },
        { title: "Zelda" },
      ]);
    }
  });

  it("orders the same title and rating newest first across types", async () => {
    await prisma.mediaItem.deleteMany();
    const book = await addItem("Dune", 5, "completed", "book");
    const movie = await addItem("Dune", 5, "completed", "movie");

    const page = await getPage("sort=rating");

    expect(page.items.map((item) => item.id)).toEqual([movie, book]);
  });

  it("orders unrated items by title", async () => {
    await addItem("Arrival", undefined, "in_progress");
    await addItem("Completed without rating", undefined, "completed");

    expect(await getTitles("sort=rating&order=asc")).toEqual([
      "Low",
      "Middle",
      "High",
      "Arrival",
      "Completed without rating",
      "Unrated",
    ]);
  });

  it("orders by title when the status filter leaves no ratings", async () => {
    await addItem("Arrival");

    const page = await getPage("status=planned&sort=rating");

    expect(page).toMatchObject({
      items: [{ title: "Arrival" }, { title: "Unrated" }],
      totalItems: 2,
    });
  });

  it("moves an item to the unrated part when it leaves completed", async () => {
    const before = await getPage("sort=rating");
    await agent
      .patch(`/media/${before.items[0]?.id}`)
      .send({ status: "planned" });

    expect(await getTitles("sort=rating")).toEqual([
      "Middle",
      "Low",
      "High",
      "Unrated",
    ]);
  });

  it("shows each item exactly once across pages, with the same totals", async () => {
    const unsorted = await getPage("perPage=3");
    const first = await getPage("sort=rating&perPage=3&page=1");
    const second = await getPage("sort=rating&perPage=3&page=2");

    expect([...first.items, ...second.items].map((item) => item.title)).toEqual(
      ["High", "Middle", "Low", "Unrated"],
    );
    expect(first).toMatchObject({
      totalItems: unsorted.totalItems,
      totalPages: unsorted.totalPages,
    });
  });

  it("ignores the direction without the rating order", async () => {
    expect(await getTitles("order=asc")).toEqual([
      "Middle",
      "High",
      "Unrated",
      "Low",
    ]);
  });

  it("ignores unknown query parameters", async () => {
    expect(await getTitles("sort=rating&foo=bar")).toEqual([
      "High",
      "Middle",
      "Low",
      "Unrated",
    ]);
  });

  it("rejects an invalid sort field", async () => {
    const res = await agent.get("/media?sort=title");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.sort");
  });

  it("rejects an invalid direction", async () => {
    const res = await agent.get("/media?sort=rating&order=up");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.order");
  });
});

describe("GET /media filtered by type", () => {
  type Page = {
    items: { title: string; type: string }[];
    page: number;
    perPage: number;
    totalItems: number;
    totalPages: number;
  };

  async function addItem(
    title: string,
    type: string,
    status = "planned",
    rating?: number,
  ): Promise<void> {
    const res = await agent
      .post("/media")
      .send({ title, type, status, rating });
    expect(res.status).toBe(201);
  }

  async function getPage(query: string): Promise<Page> {
    const res = await agent.get(`/media?${query}`);
    expect(res.status).toBe(200);
    return res.body as Page;
  }

  async function getTitles(query: string): Promise<string[]> {
    const page = await getPage(query);
    return page.items.map((item) => item.title);
  }

  beforeEach(async () => {
    await addItem("Dune", "book", "completed", 4);
    await addItem("Arrival", "movie");
    await addItem("Foundation", "book");
    await addItem("Dark", "series", "in_progress");
    await addItem("Hades", "game", "completed", 5);
    await addItem("The Martian", "book", "completed", 5);
  });

  it("returns only the items of each requested type", async () => {
    expect(await getTitles("type=book")).toEqual([
      "The Martian",
      "Foundation",
      "Dune",
    ]);
    expect(await getTitles("type=movie")).toEqual(["Arrival"]);
    expect(await getTitles("type=series")).toEqual(["Dark"]);
    expect(await getTitles("type=game")).toEqual(["Hades"]);
  });

  it("returns items of all types without the filter", async () => {
    const page = await getPage("");

    expect(page.totalItems).toBe(6);
    expect(new Set(page.items.map((item) => item.type))).toEqual(
      new Set(["book", "movie", "series", "game"]),
    );
  });

  it("combines the type filter with the status filter", async () => {
    expect(await getTitles("type=book&status=completed")).toEqual([
      "The Martian",
      "Dune",
    ]);
  });

  it("combines the type filter with the rating order", async () => {
    await addItem("Neuromancer", "book", "completed", 3);

    expect(await getTitles("type=book&sort=rating")).toEqual([
      "The Martian",
      "Dune",
      "Neuromancer",
      "Foundation",
    ]);
    expect(await getTitles("type=book&sort=rating&order=asc")).toEqual([
      "Neuromancer",
      "Dune",
      "The Martian",
      "Foundation",
    ]);
  });

  it("pages through the filtered items and counts only them", async () => {
    const page = await getPage("type=book&page=2&perPage=2");

    expect(page).toMatchObject({
      items: [{ title: "Dune" }],
      page: 2,
      perPage: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });

  it("returns an empty page when no item matches", async () => {
    const page = await getPage("type=game&status=planned");

    expect(page).toMatchObject({ items: [], totalItems: 0, totalPages: 0 });
  });

  it("leaves out another user's items of the same type", async () => {
    const otherAgent = request.agent(app);
    await otherAgent
      .post("/auth/register")
      .send({ email: "other@example.com", password: "password123" });
    await otherAgent.post("/media").send({ title: "Celeste", type: "game" });

    expect(await getTitles("type=game")).toEqual(["Hades"]);
  });

  it.each([
    ["an unknown type", "type=podcast"],
    ["a type with uppercase letters", "type=Book"],
    ["an empty type", "type="],
    ["a repeated type", "type=book&type=movie"],
  ])("rejects %s", async (_case, query) => {
    const res = await agent.get(`/media?${query}`);

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.type");
  });
});

describe("another user's items", () => {
  beforeEach(async () => {
    const otherAgent = request.agent(app);
    await otherAgent
      .post("/auth/register")
      .send({ email: "other@example.com", password: "password123" });
    await otherAgent.post("/media").send({ title: "Hades", type: "game" });
  });

  it("returns 404 when reading another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(404);
  });

  it("returns 404 and changes nothing when updating another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({ title: "Mine" });

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.findFirstOrThrow()).toEqual(item);
  });

  it("returns 404 and keeps the item when deleting another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.count()).toBe(1);
  });

  it("lists only the user's own items", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });
});
