# mediateka-api

REST API for a personal list of books, movies, series and games. Express 5, Zod 4, Prisma 7 on SQLite. Node runs the TypeScript directly; there is no build step.

## Docs

- `PRD.md`: product scope and business rules. Read it before you change what an endpoint accepts or returns, or when a requirement is unclear.
- `ROADMAP.md`: planned tasks in priority order. Read it when you pick the next task or plan new work.
- `specs/`: one spec per feature. Read the feature's spec before you plan, build or review that feature.

## Reuse before you write

- Request validation: `validate({ body, query, params })` in `src/middleware/validate.ts`. The parsed body replaces `req.body`. Parsed query and params go to `res.locals.query` and `res.locals.params`; read them there, never from `req.query` or `req.params`.
- Current user: `authenticate` guards a route, `getAuthUser(res)` reads the user (`src/middleware/authenticate.ts`).
- Errors: throw `createError(status, message)` from `http-errors`, or a `ZodError` for a field-level 400. `errorHandler` (`src/middleware/error-handler.ts`) turns both into `{ message, errors? }`. Do not build error responses by hand.
- Media schemas (`src/media/media.schema.ts`): `mediaTypeSchema`, `mediaStatusSchema`, `ratingSchema`, `createMediaSchema`, `updateMediaSchema`, `listMediaQuerySchema`, `mediaIdParamsSchema`. Extend these; keep the title rule in `titleSchema`.
- Auth schemas (`src/auth/auth.schema.ts`): `registerSchema`, `loginSchema`.
- Rating and completion date: `applyCompletionRule` (`src/media/completion-rule.ts`) is the single source of truth. Every write of `status`, `rating` or `completedAt` goes through it.
- Media response shape: `mediaSelect` in `src/media/media.service.ts`.
- Session token hashing: `hashToken` (`src/helpers/hash-token.ts`).
- Logging: `logger` (`src/logger.ts`); silent when `NODE_ENV=test`.

## Checks

Run these after every code change:

- `npm run typecheck`
- `npm run lint`
- `npm run format:check`

## Traps

- A change to what an endpoint accepts or returns updates `docs/openapi.yaml` in the same change. `src/docs/docs.router.test.ts` catches added or removed routes and changed 4xx statuses, not changed fields.
- Every media query filters by `userId`. Another user's item answers 404, never 403.
- Request bodies use `z.strictObject` (unknown field = 400). The list query uses `z.object` (unknown parameter ignored). Keep this split.
- Relative imports end in `.ts`. Only erasable TypeScript syntax is allowed (`erasableSyntaxOnly`): no `enum`, no parameter properties.
- Prisma enums and types come from `generated/prisma/` (gitignored). After a change to `prisma/schema.prisma`, run `npx prisma generate`.
- The database has no CHECK constraints. Enum values, the rating range and the completion rule live only in Zod and `applyCompletionRule`.
- `npm run db:reset` wipes `dev.db`. The seed is not idempotent: it runs only after a reset.
- `.env` holds secrets. Read `.env.example` to learn the variables.
