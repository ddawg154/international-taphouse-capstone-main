## Description

This document plans build phase 5 from [02-backend-structure.md](./02-backend-structure.md) §6: the staff CMS endpoints, tap assignment, and audit-log writes described in [01-backend-database-spec.md](./01-backend-database-spec.md) §4.2. The spec names the endpoints; this settles the rules the spec leaves open. Decisions came from a design interview on October 5, 2026.

## 1. Decisions

| Question | Decision |
|---|---|
| When a beer is `details_complete` | It has a style, at least one ingredient, and a non-empty history. The server recomputes it on every create and edit. |
| What `PATCH /admin/beers/:id` may change | Name, brewery, style, ABV, history, ingredients, and serving type. Serving type cannot change while the beer is on a tap. `status` and `tap_number` change only through the tap and archive endpoints. |
| Adding a beer from a new brewery | Two calls: `POST /admin/breweries`, then `POST /admin/beers`. No inline brewery creation. |
| Two staff editing the same beer | Last write wins. Both edits appear in the audit log. |
| Putting a beer on a tap when it is already on another tap | Rejected with `422`. Staff empty the other tap first. |
| Emptying a tap with `DELETE /admin/taps/:n` | The beer that was on it is archived. |
| Archiving a beer that is on a tap | Rejected with `422`. Staff empty the tap instead, which archives it. |
| Deleting breweries, styles, ingredients | No deletes. Ingredients are retired with `is_active = false`. |

## 2. Endpoints

All under `/api/v1/admin`, all behind staff authentication, either role.

| Method and path | Success | Notes |
|---|---|---|
| `GET /beers` | `200` list | Public list filters plus `details_complete=true\|false`. Rows also carry `status` and `details_complete`. |
| `GET /beers/:id` | `200` beer | Full beer object, for the edit form. Not in the spec; see §6. |
| `POST /beers` | `201` beer | New beers start `available` with no tap. |
| `PATCH /beers/:id` | `200` beer | Partial update. `ingredient_ids` replaces the whole set. A request that changes nothing writes no audit row. |
| `POST /beers/:id/archive` | `200` beer | |
| `POST /beers/:id/restore` | `200` beer | |
| `PUT /taps/:tap_number` | `200` `{ incoming, outgoing }` | `outgoing` is `null` when the tap was empty. |
| `DELETE /taps/:tap_number` | `200` `{ outgoing }` | `outgoing` is `null` when the tap was already empty. |
| `GET /breweries`, `/styles`, `/ingredients` | `200` list | Whole list, sorted by name: `{ "<plural>": [...], "total": n }`. `/ingredients` accepts `is_active=true\|false`. |
| `POST /breweries`, `/styles`, `/ingredients` | `201` row | |
| `PATCH /breweries/:id`, `/styles/:id`, `/ingredients/:id` | `200` row | Retiring an ingredient is `{ "is_active": false }`. |

The beer object is the shape in spec §4.1 (`GET /beers/:id`).

## 3. Rules

**Create and edit**

| Situation | Response |
|---|---|
| Same brewery, name, and serving type as an existing beer | `409`, with `existing_id` in the error body. |
| Same name as an existing brewery, style, or ingredient | `409`, with `existing_id`. |
| `brewery_id`, `style_id`, or an ingredient id that does not exist | `422`, naming the field. |
| Adding a retired ingredient to a beer | `422`. A retired ingredient already on the beer may stay. |
| Changing `serving_type` while the beer is on a tap | `422`. |
| Sending `status`, `tap_number`, or any unknown field | `400`. |

**Taps and the archive**

| Action | Beer is… | Result |
|---|---|---|
| `PUT /taps/:n` | a bottle | `422` |
| | already on tap `n` | `200`, nothing changes |
| | on a different tap | `422` |
| | an untapped or archived draft | Goes on tap `n` and becomes `available`. The beer that was on `n`, if any, is archived. One transaction. |
| `DELETE /taps/:n` | on tap `n` | Archived; tap is empty. |
| `POST /beers/:id/archive` | on a tap | `422` |
| | already archived | `422` |
| | available, not on a tap | Archived. |
| `POST /beers/:id/restore` | archived | Becomes `available`, no tap. |
| | not archived | `422` |
| Any tap call | tap number outside 1–59 | `404` |

Consequence of two of these rules together: moving a beer from one tap to another takes two calls. `DELETE` the old tap, which archives the beer, then `PUT` it on the new tap, which makes it available again. The audit log shows both steps.

## 4. Audit Log

Every write in this phase inserts into `audit_log` inside the same transaction as the change, so a change cannot exist without its audit row.

| Action | `entity_type` | `changes` |
|---|---|---|
| `beer.create` | `beer` | Every field, `before: null`. |
| `beer.update` | `beer` | Only the fields that changed, each as `{ before, after }`. Ingredients appear as `ingredient_ids`. |
| `beer.archive`, `beer.restore` | `beer` | `status`. |
| `tap.assign` | `beer` (the incoming beer) | `tap_number`, and `status` if it was archived. |
| `tap.remove` | `beer` (the outgoing beer) | `tap_number`, `status`. |
| `brewery.create` / `.update`, `style.create` / `.update`, `ingredient.create` / `.update` | `brewery`, `style`, `ingredient` | As for beers. |

## 5. Code Layout

```
backend/src/
├─ db/tx.js                         withTransaction(pool, fn)
├─ lib/audit.js                     recordAudit(), diff()
└─ modules/
    ├─ admin/admin.routes.js        mounts everything below behind auth
    ├─ beers/
    │   ├─ beers.admin.routes.js    staff routes
    │   ├─ beers.service.js         rules, transactions, audit
    │   ├─ beers.queries.js         SQL (extended)
    │   └─ beers.schemas.js         Zod (extended)
    ├─ taps/
    │   ├─ taps.routes.js
    │   ├─ taps.service.js
    │   └─ taps.schemas.js
    └─ lookups/                     breweries, styles, ingredients
        ├─ lookups.routes.js
        ├─ lookups.service.js
        ├─ lookups.queries.js
        └─ lookups.schemas.js
```

Modules that do multi-step writes get a fourth file, `<name>.service.js`. It owns the transaction, the business rules, and the audit write; routes stay thin and SQL stays in `queries.js`.

## 6. Changes Applied to Earlier Docs

All seven are applied, in the repository files and in the shared copy of the spec:

1. **Spec §4.2, tap assignment.** A beer already on another tap is rejected with `422`.
2. **Spec §4.2, emptying and archiving.** `DELETE /admin/taps/:n` archives the beer; archiving a beer that is on a tap is rejected with `422`.
3. **Spec §4.2, PATCH.** PATCH is narrowed from "any beer field" to details and serving type only, and serving type not while on a tap.
4. **Spec §4.2.** `GET /admin/beers/:id` is added for the edit form.
5. **Spec §4.3.** A `409` carries `existing_id` in the error body.
6. **Spec §4.1.** Lookup lists are unpaged and return `{ "<plural>": [...], "total": n }`, without `limit` and `offset`.
7. **Structure doc §4.** The optional `<name>.service.js` file is part of the module convention.

## 7. Open Items

- **Untapped available drafts.** A new draft beer is `available` with no tap until staff assign one, and a restored draft is the same. The public menu will list it as a draft with no tap number. If that should not happen, new and restored drafts need a different starting state.
- **No tap board endpoint.** Nothing returns all 59 taps with their beers or gaps. `GET /beers?serving_type=draft` gives the tapped beers; the portal has to infer the empty taps. Worth adding if Carter wants a tap board screen.
- **No way to fix a wrong brewery country except `PATCH /breweries/:id`**, which changes it for every beer from that brewery. That follows from country living on the brewery.
