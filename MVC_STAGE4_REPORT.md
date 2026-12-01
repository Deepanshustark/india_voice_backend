# India Voice MVC Refactor — Stage 4

## Changes
- Extracted authentication endpoints (`/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`) into `routes/authUserRoutes.js`.
- Extracted user management endpoints (`/api/users`, `/api/users/:id`, permissions, designation) into the same route module.
- Route module is created through a dependency-injected router factory. Existing session map, database functions, permission helpers, password hashing, user cleaning and ID helpers are supplied by `app.js`.
- Original route path strings, HTTP methods, inline checks, validation, and response payloads were preserved during extraction.
- Public router remains in `routes/publicRoutes.js`; dashboard and other endpoint handlers remain in `app.js` for subsequent stages.
- Frontend was not intentionally changed.

## Verification
- `node --check app.js`: passed.
- `node --check routes/authUserRoutes.js`: passed.
- Runtime API testing: not verified in this environment.

## Endpoints extracted
- POST `/api/auth/signup`
- POST `/api/auth/login`
- POST `/api/auth/logout`
- GET `/api/auth/me`
- GET `/api/users`
- POST `/api/users`
- PATCH `/api/users/:id`
- PATCH `/api/users/:id/permissions`
- PATCH `/api/users/:id/designation`

## Notes
This stage is a focused route extraction, not the complete backend MVC conversion. Dashboard, analytics, editorial, media, posts, grievance and service endpoints are still in `app.js` and are planned for later stages. Runtime compatibility requires local testing with the project's dependencies and existing database.
