# OpenHour

Booking and payments for people who work by the hour. Customers book and pay a deposit from a link; owners run their day from a live calendar.

Built with Next.js, TypeScript and PostgreSQL. The full plan is in [docs/plan.md](docs/plan.md).

> Work in progress: milestone M0 (foundations). A proper README with a live demo comes in M7.

## Running it locally

Needs Node 22+, pnpm, and a Postgres database (a free [Neon](https://neon.tech) branch works).

```bash
pnpm install
cp .env.example .env      # fill in DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000. The design system is at `/styleguide`.

## Scripts

| Command                                              | What it does                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Development server                                                                                        |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Static checks, as run in CI                                                                               |
| `pnpm test`                                          | Unit tests (Vitest)                                                                                       |
| `pnpm test:e2e`                                      | End-to-end and accessibility tests (Playwright + axe) against a production build. Run `pnpm build` first. |
| `pnpm db:generate`                                   | Create a SQL migration from schema changes in `src/server/db/schema`                                      |
| `pnpm db:migrate`                                    | Apply committed migrations. Production deploys run this before building.                                  |

## Layout

```
src/
  app/        routes only
  features/   feature code: actions, schemas, components
  core/       pure business logic, no I/O (where most unit tests live)
  server/     database, auth, sessions
  ui/         design-system components and tokens
drizzle/      committed SQL migrations
e2e/          Playwright tests
```
