# Filter the list by type

## Goal

A user wants to see only one kind of media, for example only their books. The list endpoint (`GET /media`) gets an opt-in filter by type. Clients that do not send it get the same list as today.

## Done when

### Filter

- `type=<value>` returns only the user's items of that type. The allowed values are `book`, `movie`, `series` and `game`.
- A request without `type` returns items of all types, exactly as today.
- One request filters by one type only.

### Invalid values

Each of these answers 400 with a field-level error for `type`:

- An unknown value, for example `type=podcast`.
- A value with uppercase letters, for example `type=Book`. Only the lowercase values are allowed.
- An empty value: `type=`.
- `type` sent more than once, for example `type=book&type=movie`.

### With the rest of the list

- `type` works together with `status`. For example, `type=book&status=completed` returns only the completed books.
- `type` works together with the rating order (`sort=rating`, `order`) and with `page` and `perPage`. The order rules stay as `PRD.md` ("List") states them.
- `totalItems` and `totalPages` count only the items that match the filter.
- No matching items: 200 with an empty `items`, `totalItems: 0` and `totalPages: 0`.
- Unknown query parameter names are still ignored (`PRD.md`, "List").

### Docs

- `docs/openapi.yaml` describes the `type` query parameter, its allowed values, and the 400 cases above.
- The "List" section of `PRD.md` allows the filter by type together with the filter by status. It keeps "search and other sorting are not needed now".

## Edge cases

- The user has no items of the requested type: 200 with an empty page, not 404.
- Another user has items of the requested type: they never appear in the list (`PRD.md`, "Access").
- An item changes its type through an update: it appears under the new type only.
- `type` and `status` together match nothing, for example `type=game&status=completed` when no game is completed: 200 with an empty page.
- A `page` past the last page of the filtered list: the same answer as a `page` past the last page of the unfiltered list today.

## Out of scope

- Several types in one request, for example `type=book,movie`.
- Search by title.
- New sort orders, for example by type.
- Counts of items per type, for example "12 books, 5 movies".
- Changes to any endpoint other than `GET /media`.

## Open questions

None.

## Decisions

- Repeated `status`, `sort`, `order`, `page` and `perPage`: out of scope, behaviour unchanged. Checked against the running server: each already answers 400 with a field-level error for that parameter, like a repeated `type`.
