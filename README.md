# StockRoom — Phase 1: Inventory Core

Multi-tenant retail inventory management platform built for Kashvi Apparel. All stock balances are derived from an immutable, append-only movement ledger scoped by `companyId` across 7 sites (`S1`–`S5`, `OUT`, `GDN`).

## Tech Stack

- **Backend:** Node.js, Express, TypeScript, Prisma ORM with PostgreSQL, BullMQ with Redis, Socket.io
- **Frontend:** React, TypeScript, Vite, Tailwind CSS

## Core Features

- **Append-Only Movement Ledger:** Tracks `OPENING`, `RECEIPT`, `SALE`, `TRANSFER_IN`, `TRANSFER_OUT`, and `ADJUSTMENT` movements with no update or delete routes. Current stock is derived as `SUM(quantity)` per company, site, and item.
- **Strict Tenant Isolation:** Every query and API route is scoped to `companyId`, preventing cross-company visibility of stock, catalog items, or import reports.
- **Idempotent Data Load:** BullMQ background worker imports the client stock dump (`KASHVI_STOCK_DUMP_18NOV.xlsx`, 4,806 rows) using deterministic `idempotencyKey` constraints and produces a row-by-row report (`loaded`, `corrected`, `skipped`).
- **Purchase Order Receiving:** Transactional partial receipts via `POST /api/v1/purchase-orders/:poId/receive`; over-receipts above `orderedQty` are rejected.
- **Two-Step Transfers:** Strict `DRAFT` → `DISPATCHED` → `RECEIVED` workflow with live `stockInTransit` tracking. Illegal transitions return `409 Conflict`.
- **Approval-Gated Stock Counts:** Zero-variance counts save as `RECONCILED`. Non-zero counts stay `PENDING` with no ledger entry until approved, which writes a single idempotent `ADJUSTMENT` movement.
- **Real-Time Updates:** Socket.io `stock:updated` events fire only after database transactions commit.

## Environment Setup

From the repository root:

```bash
cp StockRoom/.env.example StockRoom/.env
cp StockRoom/backend/.env.example StockRoom/backend/.env
```

Edit both files:

- `StockRoom/.env` supplies Docker Compose variables:
  - `POSTGRES_USER`
  - `POSTGRES_PASSWORD`
  - `POSTGRES_DB`
- `StockRoom/backend/.env` supplies the API, Prisma, worker, and tests:
  - `DATABASE_URL`
  - `REDIS_URL`
  - `JWT_SECRET`
  - `PORT`
  - `API_URL`

`JWT_SECRET` must be a long random value. No fallback JWT secret is provided. Never commit `.env` files; commit only `.env.example` templates.

## Start PostgreSQL and Redis

```bash
cd StockRoom
docker compose up -d postgres redis
```

The Compose services bind to localhost only. Set a strong `POSTGRES_PASSWORD` in `StockRoom/.env` before starting them.

## Install and Run Migrations

```bash
cd StockRoom/backend
npm install
npx prisma migrate deploy
npx prisma generate
npm run seed
```

`migrate deploy` applies committed migrations. For development database changes, use `npx prisma migrate dev` instead. `npm run seed` is optional and creates development data.

## Run the Application

From `StockRoom`:

```bash
npm install
npm run dev:backend
npm run dev
```

- Terminal 1: `npm run dev:backend` starts the Express API on `http://localhost:4000` and watches TypeScript.
- Terminal 2: `npm run dev` starts the Vite frontend.

For production-style builds:

```bash
cd StockRoom/backend && npm run build
cd ../frontend && npm run build
```

## Verification & Tests

Run these commands from `StockRoom/backend` with PostgreSQL/API services running:

```bash
npm run test:isolation
npm run test:receipts
npm run test:transfers
npm run test:counts
```

- `test:isolation`: verifies Company A cannot read Company B stock or import reports.
- `test:receipts`: verifies partial PO receipts and over-receipt rejection.
- `test:transfers`: verifies DRAFT → DISPATCHED → RECEIVED transitions and illegal transition rejection.
- `test:counts`: verifies PENDING count approval writes a single idempotent adjustment.

Set `JWT_SECRET` in `StockRoom/backend/.env` to the same value used by the running API.

## Release

- **Current Version:** `v1.0.0` (Phase 1: Inventory Core)
