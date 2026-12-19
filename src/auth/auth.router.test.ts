import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";

const credentials = { email: "user@example.com", password: "password123" };

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();
});

describe("POST /auth/register", () => {
  it("registers a user and returns the id and email", async () => {
    const res = await request(app).post("/auth/register").send(credentials);

    const user = await prisma.user.findFirstOrThrow();
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: user.id, email: "user@example.com" });
  });

  it("logs the user in after registration", async () => {
    // An agent keeps cookies between requests, like a browser.
    const agent = request.agent(app);
    await agent.post("/auth/register").send(credentials);

    const res = await agent.get("/auth/me");

    expect(res.status).toBe(200);
  });

  it("rejects registration with a taken email", async () => {
    await request(app).post("/auth/register").send(credentials);

    const res = await request(app).post("/auth/register").send(credentials);

    expect(res.status).toBe(409);
  });

  it("rejects registration with a short password", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "user@example.com", password: "1234567" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.password");
  });
});

describe("POST /auth/login", () => {
  it("logs in with the correct password", async () => {
    await request(app).post("/auth/register").send(credentials);

    const agent = request.agent(app);
    const loginRes = await agent.post("/auth/login").send(credentials);
    const meRes = await agent.get("/auth/me");

    expect(loginRes.status).toBe(200);
    expect(meRes.status).toBe(200);
  });

  it("rejects login with a wrong password", async () => {
    await request(app).post("/auth/register").send(credentials);

    const res = await request(app)
      .post("/auth/login")
      .send({ email: "user@example.com", password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "Invalid email or password" });
  });

  it("rejects login with an unknown email", async () => {
    const res = await request(app).post("/auth/login").send(credentials);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "Invalid email or password" });
  });
});

describe("GET /auth/me", () => {
  it("returns the current user", async () => {
    const agent = request.agent(app);
    await agent.post("/auth/register").send(credentials);

    const res = await agent.get("/auth/me");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "user@example.com" });
  });

  it("returns 401 without a session", async () => {
    const res = await request(app).get("/auth/me");

    expect(res.status).toBe(401);
  });
});

describe("POST /auth/logout", () => {
  it("deletes the session", async () => {
    const agent = request.agent(app);
    await agent.post("/auth/register").send(credentials);

    const res = await agent.post("/auth/logout");

    expect(res.status).toBe(204);
    expect(await prisma.session.count()).toBe(0);
  });
});
