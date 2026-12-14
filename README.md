# BOOKKARO

BOOKKARO accepts tentative hotel stays, restaurant table requests and salon/spa appointments. The provider confirms a booking through the API after PostgreSQL secures the required inventory. Customers pay the provider directly.

## Run locally

Use Node 22.17 or later in the 22.x line and npm 10 or newer. Run these commands at the repository root.

```sh
npm ci
npm run build
npm run typecheck
npm run lint
npm run test:smoke
```

Set the variables for each environment using [.env.example](.env.example). Next.js reads local web settings from `apps/web/.env.local`. The API, migration runner and worker read their process environment. Start the unified app using `npm run dev:web`. Visit `http://localhost:3000/login` and `http://localhost:3000/v1/health`. For local background processing, run `npm run dev:worker` in a second terminal with the same database. Production uses a scheduled endpoint in the web deployment.

## Deployment and acceptance

Follow the [Vercel deployment guide](docs/VERCEL_DEPLOYMENT.md) for one Vercel project, Google/email authentication, PostgreSQL migrations and scheduled worker. The [release review](docs/PRODUCTION_REVIEW.md) records what ran locally and what remains before public launch. The [SRS v1.1 requirement register](docs/SRS_COMPLIANCE_MATRIX.csv) lists all 104 requirement IDs, their original milestone evidence and the current review notes.
