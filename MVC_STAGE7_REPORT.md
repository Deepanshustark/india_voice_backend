# India Voice MVC Refactor — Stage 7

## Extracted

The remaining public-user administration, service-submission workflows, grievance endpoints, grievance-feedback endpoints, and grievance reporter-assignment endpoint have been moved out of `app.js` into `routes/serviceGrievanceRoutes.js`.

The route module is an Express Router factory with explicit dependency injection. Existing paths, HTTP methods, inline validation, permission checks, JSON response shapes, and JSON-store operations were retained in the extracted route handlers.

## Router dependencies

The factory receives existing DB read/write functions, sessions, authentication/permission middleware, helpers, upload middleware, backend URL helper, and `path` through the app composition layer.

## Validation

- `node --check app.js`: passed.
- `node --check routes/serviceGrievanceRoutes.js`: passed.
- Runtime API/integration tests: not executed in this environment; do not treat syntax validation as runtime verification.

## Routes moved

- Grievance reporter assignment.
- Public-user list, detail, and delete.
- Job applications submission, list-own, approval/rejection/status workflow.
- Branding requests submission, list-own, status workflow.
- Grievance submission, list-own, published listing, admin listing, publish/delete.
- Grievance feedback submission, listing, deletion.

## Data compatibility

The JSON database structure and existing record storage operations were not intentionally changed. No database migration or reset was introduced.
