# StockRoom

StockRoom is a multi-company inventory management system for stock imports, item and site records, purchase-order receipts, transfers, movement ledgers, and stock counts. It isolates company data, derives stock on hand from append-only movements, and reports background import progress in real time.

## Stack

- Node.js and TypeScript
- Express 5
- Prisma and PostgreSQL
- BullMQ and Redis
- Socket.io
- React 19 and TypeScript with Vite

## Project layout

- `StockRoom/backend`: Express API, Prisma schema/migrations, tests, and BullMQ worker
- `StockRoom/frontend`: React/TypeScript client
- `StockRoom/docker-compose.yml`: local PostgreSQL and Redis services
- `StockRoom/KASHVI_STOCK_DUMP_18NOV.xlsx`: sample stock import workbook

## Environment setup

From the repository root:

```bash
cp StockRoom/.env.example StockRoom/.env
cp StockRoom/backend/.env.example StockRoom/backend/.env
```

Edit both files. `StockRoom/.env` supplies Docker Compose PostgreSQL variables. `StockRoom/backend/.env` supplies the API, Prisma, worker, and tests:

- `DATABASE_URL`: PostgreSQL connection string
- `REDIS_URL`: Redis connection string
- `JWT_SECRET`: a long random value used to sign and verify API tokens; no fallback is provided
- `PORT`: API port, default `4000`
- `API_URL`: test API URL, default `http://localhost:4000`

Never commit `.env` files. Commit only `.env.example` templates.

## Start PostgreSQL and Redis

```bash
cd StockRoom
docker compose up -d postgres redis
```

The Compose services bind to localhost only. Change `POSTGRES_PASSWORD` in `StockRoom/.env` before starting them.

## Install and migrate

```bash
cd StockRoom/backend
npm install
npx prisma migrate deploy
npm run seed
```

For a development database, `npx prisma migrate dev` may be used instead of `migrate deploy`. The seed command is optional and creates development data.

## Run the app

From `StockRoom`:

```bash
npm install
npm run dev:backend
npm run dev
```

`npm run dev:backend` starts the API on `http://localhost:4000` and watches TypeScript. `npm run dev` starts the Vite frontend. The frontend development server is configured to use the API as needed by its current Vite configuration.

To build:

```bash
cd StockRoom/backend && npm run build
cd ../frontend && npm run build
```

## Tests

Run the backend test commands from `StockRoom/backend`:

```bash
npm run test:isolation
npm run test:receipts
npm run test:transfers
npm run test:counts
```

- `test:isolation`: company/tenant isolation checks
- `test:receipts`: purchase-order receipt and over-receipt checks
- `test:transfers`: transfer dispatch/receive and status checks
- `test:counts`: stock count and approval-adjustment checks

The API and database must be running for the integration tests. Set `JWT_SECRET` in `StockRoom/backend/.env` to the same value used by the API.
