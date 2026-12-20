# How a media item becomes `completed`

Scenario: `PATCH /media/:id` with body `{ "status": "completed", "rating": 5 }` for an item that is `planned` now.

```mermaid
sequenceDiagram
    autonumber
    actor Client as HTTP client
    participant App as Express app<br/>src/app.ts
    participant Auth as authenticate<br/>src/middleware/authenticate.ts
    participant AuthSvc as auth.service<br/>src/auth/auth.service.ts
    participant Val as validate + updateMediaSchema<br/>src/middleware/validate.ts
    participant Ctrl as media.controller.update<br/>src/media/media.controller.ts
    participant Svc as media.service.update<br/>src/media/media.service.ts
    participant Rule as applyCompletionRule<br/>src/media/completion-rule.ts
    participant Prisma as PrismaClient<br/>src/db/prisma.ts
    participant DB as SQLite (dev.db)
    participant Err as errorHandler<br/>src/middleware/error-handler.ts

    Client->>App: PATCH /media/42 + cookie session<br/>{"status":"completed","rating":5}
    App->>App: express.json() and cookieParser()
    App->>Auth: mediaRouter.use(authenticate)
    Auth->>AuthSvc: findUserBySessionToken(token)
    AuthSvc->>Prisma: session.findUnique(tokenHash = hashToken(token))
    Prisma->>DB: SELECT Session JOIN User
    DB-->>Prisma: session row
    Prisma-->>AuthSvc: session + user
    AuthSvc-->>Auth: AuthUser (or null)
    alt no session or expired
        Auth-->>Err: throw createError(401)
        Err-->>Client: 401 {"message":"Unauthorized"}
    end
    Auth->>Val: res.locals.user = user, next()
    Val->>Val: params to res.locals.params {id: 42}<br/>body: strictObject parse, result to req.body
    alt invalid id, unknown field, rating outside 1-5
        Val-->>Err: throw ZodError
        Err-->>Client: 400 {message, errors}
    end
    Val->>Ctrl: next()
    Ctrl->>Ctrl: getAuthUser(res), res.locals.params.id
    Ctrl->>Svc: update(user.id, 42, req.body)
    Svc->>Prisma: findFirst({ id: 42, userId })
    Prisma->>DB: SELECT MediaItem WHERE id AND userId
    DB-->>Prisma: row or nothing
    alt item of another user or missing
        Svc-->>Err: throw createError(404)
        Err-->>Client: 404 {"message":"Media item not found"}
    end
    Prisma-->>Svc: current {status: planned, rating: null, completedAt: null}
    Svc->>Rule: applyCompletionRule(current, input, new Date())
    Rule->>Rule: status = changes.status = completed
    Rule->>Rule: current.status is not completed
    Rule-->>Svc: {status: completed, rating: 5, completedAt: now}
    Svc->>Prisma: mediaItem.update(where {id, userId}, data {...state})
    Prisma->>DB: UPDATE MediaItem SET status, rating, completedAt
    DB-->>Prisma: updated row
    alt row deleted meanwhile (P2025)
        Svc-->>Err: throw createError(404)
        Err-->>Client: 404 {"message":"Media item not found"}
    end
    Prisma-->>Svc: MediaItem (mediaSelect)
    Svc-->>Ctrl: MediaItem
    Ctrl-->>Client: 200 JSON {id, title, type, status: completed, rating: 5, completedAt, ...}
```
