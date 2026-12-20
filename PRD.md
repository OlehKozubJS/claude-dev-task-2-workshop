# mediateka-api: Product Requirements

## Product

A personal media list. A user keeps track of books, movies, series and games they plan to consume, are consuming, or have finished, and rates finished ones. The product is a REST API only; clients call it directly (for example with curl). There is no frontend.

## Users

- Individual users with an email and password account.
- Each user sees and changes only their own list.

## Features

- Account: register (logs the user in), log in, log out, get the current user.
- Media items: create, read one, update, delete.
- List: the user's items, newest first, filtered by status and type, paginated.

## Business rules

### Items

- An item has a title, a type (book, movie, series, game) and a status (planned, in_progress, completed).
- The title is trimmed and has 1 to 100 characters.
- Duplicate titles are allowed, with the same or a different type.
- A user can have any number of items.
- A new item without a status is `planned`.

### Status and rating

- Any status can change to any other status, including `planned` → `completed`.
- A rating is an integer from 1 to 5.
- Only a `completed` item can have a rating. A rating sent for any other status is rejected with 400.
- A rating is optional on a `completed` item.
- A rating cannot be removed on its own: `rating: null` is rejected. It can only be changed to another value from 1 to 5.
- When an item becomes `completed`, `completedAt` is set to the current time.
- When an item stays `completed`, `completedAt` does not change.
- When an item leaves `completed`, its rating and `completedAt` are erased. If it becomes `completed` again, it gets a new `completedAt`.
- The client never sets `completedAt` directly.

### Access

- Every item belongs to one user. Another user's item is treated as not found (404).
- All media endpoints require a session.

### List

- Default order: by creation time, newest first.
- Rating order, on request: by rating, highest first or lowest first (highest first by default). Items without a rating come last in both directions. Ties are ordered by title A → Z ignoring letter case (ASCII letters only), then newest first.
- Filter by status and by type, one value of each per request; both filters can be used together. Search and other sorting are not needed now.
- `page` starts at 1. `perPage` is 1 to 100, default 20.
- Unknown query parameters are ignored. Unknown fields in a request body are rejected with 400.

### Accounts and sessions

- Emails are case-insensitive (stored in lowercase) and unique.
- A password has at least 8 characters.
- A session lasts 7 days. Each login creates a new session.
- A failed login gives the same answer whether or not the email exists.

## Open questions

These were found in the code but not yet discussed with the product owner:

- Maximum password length. bcrypt uses only the first 72 bytes.
- Rate limits for login and registration.
- Cleanup of expired sessions, and a limit on sessions per user.
- Production deployment: `NODE_ENV=production`, start script, CI.
