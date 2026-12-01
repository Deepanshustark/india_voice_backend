# India Voice Stage 3 MVC Refactor Report

## Extracted module
- `routes/publicRoutes.js`: public-facing route registrations, ECI state/district/assembly dropdown API logic, public post listing/detail/category, reporter lookup and health route.
- Public router receives dependencies (`readDb`, `publicPost`, `areaNameMatches`) via injection from `app.js`.

## Preserved
- Endpoint URLs and HTTP methods for the extracted public endpoints.
- Response shapes and status handling in the moved handlers.
- ECI upstream API behavior and six-hour cache.
- JSON database access and public post transformation.
- The rest of the API remains registered in `app.js` for incremental migration.

## Syntax checks
- `node --check app.js`: passed
- `node --check routes/publicRoutes.js`: passed

## Not verified
- Runtime startup/health endpoint, because dependencies and runtime integration were not verified in this environment.
- Live ECI requests and frontend/dashboard end-to-end compatibility.

## Stage 3 scope
This is an incremental extraction. It is not yet a complete MVC migration; protected dashboard, authentication, editorial, media, service and grievance routes remain in `app.js` for subsequent extraction.
