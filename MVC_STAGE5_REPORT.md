# India Voice MVC Refactor — Stage 5

## Extracted in this stage
Dashboard and editorial administration routes were extracted from `app.js` into `routes/dashboardEditorialRoutes.js` and registered using a router factory with injected dependencies.

Routes extracted:
- `GET /api/admin/dashboard/stats`
- `GET /api/admin/dashboard/activity`
- `GET /api/admin/analytics`
- `GET /api/editorial/taxonomy`
- `PATCH /api/admin/editorial/categories`
- `PATCH /api/admin/editorial/tags`
- `PATCH /api/posts/:id/editorial`
- `PATCH /api/admin/settings`

The handlers and their response structures, validation, and permission checks were moved as-is. Dependencies are injected into the router (`readDb`, `writeDb`, `auth`, permission middleware and `hasPermission`).

## Checks performed
- Node syntax check: `app.js` passed.
- Node syntax check: `routes/dashboardEditorialRoutes.js` passed.
- Endpoint path/methods retained in extracted block.

## Not verified
- Live server startup and HTTP integration tests (dependencies/runtime not validated in this execution).
- Dashboard/browser integration, authorization behavior against live data.

This is an incremental structural refactor; Stage 5 does not claim full MVC conversion.
