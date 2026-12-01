# India Voice — Stage 6 Refactor Report

## Extracted

- Post listing and category APIs (authenticated dashboard)
- Post detail and create/edit APIs
- Community news submission, tracking and feedback
- Approval, rejection, deletion and editorial status workflows
- Image and video upload APIs
- Media library listing and deletion

These routes were moved into `routes/postsMediaRoutes.js` using a dependency-injected router factory. The original endpoint paths, HTTP methods, handler logic, and dependency behavior were retained. `app.js` registers the extracted router.

## Validation

Syntax validation is performed on `app.js` and `routes/postsMediaRoutes.js`. Runtime integration, browser behavior, upload behavior and API response compatibility require execution with project dependencies and testing against the local backend; they are not asserted as verified here.
