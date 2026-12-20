# Sort the list by rating

## Goal

A user wants to see their best (or worst) rated items first. The list endpoint gets an opt-in order by rating. Clients that do not ask for it keep today's order: newest first.

## Done when

### Default order

- A list request that does not ask for the rating order returns items newest first, exactly as today.

### Rating order

- The client can ask for the rating order in either direction: highest first (5 → 1) or lowest first (1 → 5).
- The rating order without a direction is highest first.
- Items without a rating come last, in both directions.
- Items with the same rating, and the items without a rating, are ordered by title A → Z, ignoring letter case ("dune" and "Dune" sit together; "abc" comes before "Zelda"). The title order is A → Z in both rating directions.
- Items with the same rating and the same title are ordered newest first.
- Items with the same rating, title and creation time are ordered by id, highest first.
- The order is total: every item has one fixed position, so paging through the list shows each item exactly once.

### With the rest of the list

- The rating order works together with the `status` filter and with `page` and `perPage`.
- The order changes only the sequence of items. The set of items, `totalItems` and `totalPages` are the same as without it.
- An invalid value for the sort field or the direction answers 400 with a field-level error, like an invalid `status`.
- Unknown query parameter names are still ignored (`PRD.md`, "List").

### Docs

- `docs/openapi.yaml` describes the new query parameters, their allowed values, the default, and the order rules above.
- The "List" section of `PRD.md` states the default order and the rating order. It keeps "filter by type, search and other sorting are not needed now".

## Edge cases

- `status=planned` or `status=in_progress` with the rating order: no item has a rating, so the whole list is ordered by title A → Z, then newest first.
- A `completed` item without a rating comes last, together with the items that are not `completed`.
- Two items with the same title and rating but different types (for example "Dune" the book and "Dune" the movie, both rated 5): the newer one comes first.
- An item leaves `completed`: its rating is erased (`PRD.md`, "Status and rating"), so it moves to the unrated part of the list.

## Out of scope

- Sorting by any other field: title, type, status, `completedAt`, `createdAt`, `updatedAt`.
- Sorting by several fields that the client picks.
- Filtering by type: a separate roadmap task.
- Filtering by rating: "rated only" or a rating range.

## Decisions

- Query parameters: `sort=rating` asks for the rating order; `order=desc` (highest first, the default) or `order=asc` (lowest first) sets the direction.
- A valid `order` sent without `sort=rating` is ignored, and the default order applies. An invalid `order` answers 400 even without `sort`.
- Titles are compared with SQLite `COLLATE NOCASE`, which ignores letter case for ASCII letters only. Titles in other scripts, for example Cyrillic, are ordered case-sensitively; this is accepted.
