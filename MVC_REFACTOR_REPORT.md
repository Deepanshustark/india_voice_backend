# India Voice MVC Refactor — Stage 2

## Extracted modules
- `models/dbStore.js`: JSON database read/write and legacy classification migration routines. Database location remains `server/data/db.json`.
- `utils/permissions.js`: shared permission-group definitions and legacy permission resolver.
- `app.js`: remains the Express application and route implementation. This stage does not yet extract endpoint handlers into domain controllers/routes, to avoid an unverified API behavior change.
- `index.js`: server entry point.

## Compatibility goals
- Keep the JSON database and its existing record structure.
- Preserve API endpoints, request/response shape, authorization logic and upload behavior.
- No frontend changes intended.

## Verification
- `node --check app.js`: passed.
- `node --check models/dbStore.js`: passed.
- `node --check utils/permissions.js`: passed.
- Runtime startup/health test: not verified because dependencies were not installed in this environment (installation timed out; Express was not available).

## Remaining work
The next stage should extract endpoint registration into domain routers and controller functions (auth, public, users, editorial/posts, media, services, grievances, dashboard/analytics) with regression checks against the original API.
