# API documentation

## Goal

Clients call the API directly, for example with curl, and have no other reference for it. The API serves an OpenAPI description of every endpoint and a Swagger UI page to read it and try requests. The description stays in step with the code.

## Done when

### Serving

- `GET /docs` returns a Swagger UI page that shows the description.
- `GET /docs/openapi.yaml` returns the description. Its source file is `docs/openapi.yaml`.
- Both answer without a session, in every `NODE_ENV`, `production` included.
- The page loads every asset from this server: it renders with no internet access, and the browser contacts no third-party host.

### Content

- Every endpoint under `/auth` and `/media` is described: method, path, path parameters, query parameters, request body, success response.
- The description matches the behavior the code has today. Constraints follow the code: a limit the code does not enforce is absent (for example, no maximum password length).
- Each endpoint lists exactly the 4xx statuses that the endpoint, its validation and its session check can return. A malformed JSON body (400) is listed only on endpoints that accept a body.
- Body parsing errors that any endpoint can return, 413 (body too large) and 415 (unsupported encoding or charset), are described once, as shared responses.
- All 400 responses share one schema: `{ message, errors? }`, where `errors` maps a field name to its messages, and the key `body` holds problems with the body as a whole.
- 500 is described once, as a shared response.
- Examples show these PRD rules:
  - `rating` with a status other than `completed` → 400.
  - `rating: null` → 400.
  - Another user's item → 404.
- Description text states the rules a schema cannot show:
  - How `status` changes affect `completedAt` and `rating` (PRD, "Status and rating").
  - The client never sets `completedAt`.
  - The list is sorted newest first.
  - Unknown query parameters are ignored; unknown body fields answer 400.
  - Media endpoints and `GET /auth/me` need a session cookie. On the page, the user calls `POST /auth/login` (or `/auth/register`) first; later requests from the page carry the session.

### Staying in sync

- A test fails when the app has a route (method + path) that the description lacks, and when the description has a route that the app lacks.
- `GET /docs` and `GET /docs/openapi.yaml` are absent from the description, and the test leaves them out.
- The "Traps" section of `CLAUDE.md` holds the rule: a change to an endpoint updates `docs/openapi.yaml` in the same change.

## Edge cases

- Another user's item is documented as 404, never 403.
- A protected endpoint tried from the page without logging in answers 401, as documented.
- In `production` over plain HTTP, the session cookie is `secure`, so the browser does not keep it and protected endpoints tried from the page answer 401. The description states this in a note; the page itself does nothing more about it.
- The project or `node_modules` sits below a folder whose name starts with a dot (for example `~/.local/`): the page, its assets and the description still answer 200.
- Any other path under `/docs/` (for example `/docs/foo`), other than the assets the page loads, answers the usual JSON 404, like any unknown path.
- Where the code and `PRD.md` disagree, the description follows the code, and the mismatch is reported to the user.

## Out of scope

- Checking request and response fields against the Zod schemas. Field changes are caught in review.
- Any change to API behavior, including fixes for mismatches between the code and `PRD.md`.
- New limits from the open questions in `PRD.md`: maximum password length, rate limits.
- Sorting by rating and filtering by type: separate roadmap tasks.

## Open questions

None.
