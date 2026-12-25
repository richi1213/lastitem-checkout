# 0001: One Next.js app with Postgres and Drizzle

Status: accepted

## Context

The shop has three screens, one write operation and one hard problem: stock must stay correct when orders arrive at the same time. It must run from a clean clone.

## Choice

One Next.js App Router app in TypeScript, talking to Postgres through Drizzle, with SQL migrations. Domain logic lives in plain modules that do not import Next.js. Pages and route handlers only validate input, call a module and shape the result.

## Alternative

A separate API service (for example Express) and a frontend. SQLite instead of Postgres.

## Reason

- A second service adds a second build, deployment and set of types, and nothing here needs it. Plain modules keep the logic testable without Next.js.
- Postgres has row locks, so orders for different products do not block each other. SQLite allows one writer at a time, which would hide the concurrency problem instead of solving it.
- Drizzle stays close to SQL, so the checkout queries can be read as SQL.

Cost: reviewers need Docker, and the app is tied to Next.js conventions that change between versions.
