# India Voice MVC Stage 8 Report

## Changes
- Extracted upload configuration (image, service attachment, video) to `config/uploadConfig.js`.
- Extracted shared helpers (image-list normalization, area-name matching, reporter ID generation, ownership checks, IDs, slugs) to `utils/shared.js`.
- Rewired `app.js` to import shared upload and helper modules and pass the dependencies needed by the service router and its nested Posts/Media router.
- Kept the existing API route paths, JSON data file, and frontend code unchanged.
- `index.js` remains the startup entry point.

## Verification
- Node syntax checks passed for all server `.js` files.
- Runtime startup and API/browser integration tests were not executed because server dependencies are not installed in this working environment.
- No claim is made that live login, uploads, API behavior or website/dashboard integration was verified.

## Important audit observation
This refactor is staged and does not constitute a comprehensive security audit or prove every route's behavior. Test the public website and dashboard against a copy of the data before production deployment.
