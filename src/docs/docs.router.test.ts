import express from "express";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import type { Test } from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";
import { OPENAPI_FILE, sendFileFrom } from "./docs.router.ts";

type TestAgent = ReturnType<typeof request.agent>;
type Ref = { $ref: string };
type Example = { value: unknown };
type MediaContent = {
  schema?: Ref;
  examples?: Record<string, Example>;
};
type ApiResponse = {
  description: string;
  content?: Record<string, MediaContent>;
};
type Operation = {
  description?: string;
  requestBody?: { content: Record<string, MediaContent> };
  responses: Record<string, ApiResponse | Ref>;
};
type OpenApi = {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
  components: { responses: Record<string, ApiResponse> };
};

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

const description = parse(readFileSync(OPENAPI_FILE, "utf8")) as OpenApi;

// "POST /media/{id}" for every operation in the description.
function describedOperations(): Map<string, Operation> {
  const operations = new Map<string, Operation>();
  for (const [path, item] of Object.entries(description.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (HTTP_METHODS.has(method)) {
        operations.set(`${method.toUpperCase()} ${path}`, operation);
      }
    }
  }
  return operations;
}

function operation(key: string): Operation {
  const found = describedOperations().get(key);
  if (found === undefined) {
    throw new Error(`${key} is not in the description`);
  }
  return found;
}

function resolveResponse(response: ApiResponse | Ref): ApiResponse {
  if (!("$ref" in response)) {
    return response;
  }
  const name = response.$ref.replace("#/components/responses/", "");
  const resolved = description.components.responses[name];
  if (resolved === undefined) {
    throw new Error(`Unknown response ${response.$ref}`);
  }
  return resolved;
}

function example(
  content: Record<string, MediaContent> | undefined,
  name: string,
): unknown {
  const value = content?.["application/json"]?.examples?.[name]?.value;
  if (value === undefined) {
    throw new Error(`Example ${name} is missing`);
  }
  return value;
}

function responseExample(key: string, status: string, name: string): unknown {
  const response = operation(key).responses[status];
  if (response === undefined) {
    throw new Error(`${key} has no ${status} response`);
  }
  return example(resolveResponse(response).content, name);
}

function requestExample(key: string, name: string): object {
  const value = example(operation(key).requestBody?.content, name);
  if (typeof value !== "object" || value === null) {
    throw new Error(`Example ${name} of ${key} is not an object`);
  }
  return value;
}

// Express keeps routes in nested layers: a router mounted with `app.use`
// holds its own stack.
type Layer = {
  rawPath?: unknown;
  route?: { path: string; methods: Record<string, boolean> };
  handle: unknown;
};

function stackOf(handle: unknown): Layer[] | undefined {
  if (
    (typeof handle === "function" || typeof handle === "object") &&
    handle !== null &&
    "stack" in handle &&
    Array.isArray(handle.stack)
  ) {
    return handle.stack as Layer[];
  }
  return undefined;
}

function toOpenApiPath(expressPath: string): string {
  const path = expressPath.replace(/:(\w+)/g, "{$1}");
  return path.length > 1 ? path.replace(/\/$/, "") : path;
}

function listRoutes(stack: Layer[], prefix: string): string[] {
  return stack.flatMap((layer) => {
    if (layer.route !== undefined) {
      const path = toOpenApiPath(prefix + layer.route.path);
      return Object.keys(layer.route.methods).map(
        (method) => `${method.toUpperCase()} ${path}`,
      );
    }
    const nested = stackOf(layer.handle);
    if (nested !== undefined && typeof layer.rawPath === "string") {
      return listRoutes(nested, prefix + layer.rawPath);
    }
    return [];
  });
}

// The documentation's own routes are not part of the description.
const isDocsRoute = (route: string) => / \/docs(\/|$)/.test(route);

function appRoutes(): string[] {
  const stack = stackOf((app as unknown as { router: unknown }).router);
  if (stack === undefined) {
    throw new Error("The app has no router stack");
  }
  return listRoutes(stack, "").filter((route) => !isDocsRoute(route));
}

let agent = request.agent(app);
let itemId = 0;

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();

  agent = request.agent(app);
  await agent
    .post("/auth/register")
    .send({ email: "user@example.com", password: "password123" });
  const res = await agent.post("/media").send({ title: "Dune", type: "book" });
  itemId = (res.body as { id: number }).id;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("serving", () => {
  it("serves the Swagger UI page at /docs", async () => {
    const res = await request(app).get("/docs");

    expect(res.status).toBe(200);
    expect(res.type).toBe("text/html");
    expect(res.text).toContain('id="swagger-ui"');
    expect(res.text).toContain('"/docs/openapi.yaml"');
  });

  it("serves the description file at /docs/openapi.yaml", async () => {
    const res = await request(app)
      .get("/docs/openapi.yaml")
      .buffer(true)
      .parse((response, callback) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (text += chunk));
        response.on("end", () => callback(null, text));
      });

    expect(res.status).toBe(200);
    expect(res.body).toBe(readFileSync(OPENAPI_FILE, "utf8"));
    expect(description.openapi).toMatch(/^3\./);
  });

  it("serves the page and the description in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const { app: productionApp } = await import("../app.ts");

    const page = await request(productionApp).get("/docs");
    const file = await request(productionApp).get("/docs/openapi.yaml");

    expect(page.status).toBe(200);
    expect(file.status).toBe(200);
  });

  it("loads every asset of the page from this server", async () => {
    const page = await request(app).get("/docs");
    const urls = [...page.text.matchAll(/(?:src|href)="([^"]+)"/g)].map(
      (match) => match[1] ?? "",
    );

    expect(page.text).not.toMatch(/https?:\/\//);
    expect(page.text).toContain("validatorUrl: null");
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^\/docs\//);
      const asset = await request(app).get(url);
      expect(asset.status, url).toBe(200);
    }
  });

  it("serves a file from a folder below a dot folder", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "docs-"));
    const dir = path.join(base, ".hidden", "project");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "file.txt"), "content");
    const server = express().get("/file", sendFileFrom(dir, "file.txt"));

    try {
      const res = await request(server).get("/file");

      expect(res.status).toBe(200);
      expect(res.text).toBe("content");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("answers the usual JSON 404 for another path under /docs", async () => {
    const res = await request(app).get("/docs/foo");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Route not found" });
  });
});

describe("sync between the app and the description", () => {
  it("describes exactly the routes of the app", () => {
    const described = [...describedOperations().keys()];

    expect(described.sort()).toEqual(appRoutes().sort());
  });

  it("leaves the documentation routes out of the description", () => {
    expect(
      Object.keys(description.paths).some((path) => path.startsWith("/docs")),
    ).toBe(false);
  });
});

describe("content", () => {
  type Clients = { agent: TestAgent; anonymous: TestAgent };
  type Probe = { status: number; send: (clients: Clients) => Test };

  // A request that triggers each 4xx status of each endpoint.
  const probes: Record<string, Probe[]> = {
    "POST /auth/register": [
      {
        status: 400,
        send: ({ anonymous }) => anonymous.post("/auth/register").send({}),
      },
      {
        status: 409,
        send: ({ anonymous }) =>
          anonymous
            .post("/auth/register")
            .send({ email: "USER@example.com", password: "password123" }),
      },
    ],
    "POST /auth/login": [
      {
        status: 400,
        send: ({ anonymous }) => anonymous.post("/auth/login").send({}),
      },
      {
        status: 401,
        send: ({ anonymous }) =>
          anonymous
            .post("/auth/login")
            .send({ email: "user@example.com", password: "wrong-password" }),
      },
    ],
    "POST /auth/logout": [],
    "GET /auth/me": [
      { status: 401, send: ({ anonymous }) => anonymous.get("/auth/me") },
    ],
    "GET /media": [
      { status: 400, send: ({ agent }) => agent.get("/media?page=0") },
      { status: 401, send: ({ anonymous }) => anonymous.get("/media") },
    ],
    "POST /media": [
      { status: 400, send: ({ agent }) => agent.post("/media").send({}) },
      {
        status: 401,
        send: ({ anonymous }) =>
          anonymous.post("/media").send({ title: "Dune", type: "book" }),
      },
    ],
    "GET /media/{id}": [
      { status: 400, send: ({ agent }) => agent.get("/media/abc") },
      {
        status: 401,
        send: ({ anonymous }) => anonymous.get(`/media/${itemId}`),
      },
      { status: 404, send: ({ agent }) => agent.get("/media/999999") },
    ],
    "PATCH /media/{id}": [
      {
        status: 400,
        send: ({ agent }) => agent.patch(`/media/${itemId}`).send({}),
      },
      {
        status: 401,
        send: ({ anonymous }) =>
          anonymous.patch(`/media/${itemId}`).send({ title: "Mine" }),
      },
      {
        status: 404,
        send: ({ agent }) =>
          agent.patch("/media/999999").send({ title: "Mine" }),
      },
    ],
    "DELETE /media/{id}": [
      { status: 400, send: ({ agent }) => agent.delete("/media/abc") },
      {
        status: 401,
        send: ({ anonymous }) => anonymous.delete(`/media/${itemId}`),
      },
      { status: 404, send: ({ agent }) => agent.delete("/media/999999") },
    ],
  };

  it("lists exactly the 4xx statuses each endpoint returns", async () => {
    const operations = describedOperations();
    expect([...operations.keys()].sort()).toEqual(Object.keys(probes).sort());

    for (const [key, operationProbes] of Object.entries(probes)) {
      const documented = Object.keys(operations.get(key)?.responses ?? {})
        .filter((status) => status.startsWith("4"))
        .map(Number)
        .sort();
      expect(documented, key).toEqual(
        operationProbes.map(({ status }) => status).sort(),
      );

      for (const probe of operationProbes) {
        const res = await probe.send({ agent, anonymous: request.agent(app) });
        expect(res.status, `${key} ${probe.status}`).toBe(probe.status);
        expect(res.body, `${key} ${probe.status}`).toHaveProperty("message");
        if (probe.status === 400) {
          expect(res.body, key).toHaveProperty("errors");
        }
      }
    }
  });

  it("describes every 400 with the shared error schema", () => {
    for (const [key, op] of describedOperations()) {
      const badRequest = op.responses["400"];
      if (badRequest === undefined) {
        continue;
      }
      const schema =
        resolveResponse(badRequest).content?.["application/json"]?.schema;
      expect(schema, key).toEqual({ $ref: "#/components/schemas/Error" });
    }
  });

  it("describes 413, 415 and 500 once, as shared responses", async () => {
    const { responses } = description.components;
    expect(responses).toHaveProperty("PayloadTooLarge");
    expect(responses).toHaveProperty("UnsupportedMediaType");
    expect(responses).toHaveProperty("InternalServerError");
    for (const [key, op] of describedOperations()) {
      for (const status of ["413", "415", "500"]) {
        expect(op.responses, key).not.toHaveProperty(status);
      }
    }

    const tooLarge = await agent
      .post("/media")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ title: "a".repeat(110_000), type: "book" }));
    const badCharset = await agent
      .post("/media")
      .set("Content-Type", "application/json; charset=koi8-r")
      .send("{}");

    expect(tooLarge.status).toBe(413);
    expect(badCharset.status).toBe(415);
  });

  it("shows a rating on an item that is not completed answering 400", async () => {
    const body = requestExample("POST /media", "ratingWithoutCompleted");

    const res = await agent.post("/media").send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual(
      responseExample("POST /media", "400", "ratingWithoutCompleted"),
    );
  });

  it("shows rating: null answering 400", async () => {
    const body = requestExample("PATCH /media/{id}", "ratingNull");

    const res = await agent.patch(`/media/${itemId}`).send(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual(
      responseExample("PATCH /media/{id}", "400", "ratingNull"),
    );
  });

  it("shows another user's item answering 404", async () => {
    const other = request.agent(app);
    await other
      .post("/auth/register")
      .send({ email: "other@example.com", password: "password123" });
    const created = await other
      .post("/media")
      .send({ title: "Hades", type: "game" });

    const res = await agent.get(
      `/media/${(created.body as { id: number }).id}`,
    );

    expect(res.status).toBe(404);
    expect(res.body).toEqual(
      responseExample("GET /media/{id}", "404", "otherUsersItem"),
    );
  });

  it("gives every operation a description", () => {
    for (const [key, op] of describedOperations()) {
      expect(op.description?.trim(), key).toBeTruthy();
    }
  });
});
