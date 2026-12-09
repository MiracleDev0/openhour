# 005. Server Actions for the app's own writes; route handlers for other services

**Status:** accepted

## Context

The app writes in two kinds of place:

- its own screens: booking, the dashboard, settings, the team
- other services calling in: Paystack's webhook, Inngest running functions, Pusher authorising a channel, Better Auth's endpoints

A separate REST API for the screens would mean a second set of types, validation and error handling for code that only the app itself calls.

## Decision

- **The app's own writes are Server Actions.** Each validates its input with Zod, checks permissions through `requirePermission` (one table in [`src/core/permissions.ts`](../../src/core/permissions.ts)), calls pure logic in `src/core`, and writes in a transaction. It returns a typed result, such as field errors or "that time was just taken", rather than throwing, so the form can show what to fix.
- **Anything another service calls is a route handler** under `src/app/api`: `webhooks/paystack`, `inngest`, `pusher/auth`, `auth`, and `version` for the deploy workflow. Each authenticates its caller in its own way: a signature for Paystack and Inngest, the session for Pusher.
- **Reads happen in Server Components**, through `features/*/queries.ts`.

## Alternatives considered

- **A REST or tRPC API for everything.** More code and a second contract to keep in step, for no caller other than the app.
- **Server Actions for webhooks too.** Not possible: external services need a stable URL and the raw request body to check a signature.

## Consequences

- Types flow from the Server Action to the form with no extra layer, and the form posts straight to it.
- Permission checks sit in one place for every write, and a table-driven test pins them.
- Server Actions are public endpoints like any other. Each one checks the session and permission itself, never trusting a business ID from the form.
- A `"use server"` file may export only async functions, so helpers they share live in `queries.ts` or `src/core`.
