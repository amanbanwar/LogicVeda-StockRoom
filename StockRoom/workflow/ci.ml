name: StockRoom CI

on:
  pull_request:
    branches: [ main ]
  push:
    branches: [ main ]

jobs:
  build-and-test:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
curl -i -X POST \
  -H "Content-Type: application/json" \
  -d '{"email":"admin2@kashvi.in","password":"KashviAdmin!2026#A7"}' \
  https://logicveda-stockroom-t3hh.onrender.com/api/v1/auth/login
      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install and Build Backend
        working-directory: ./backend
        run: |
          npm ci
          npx prisma generate
          npm run build

      - name: Install and Build Frontend
        working-directory: ./frontend
        run: |
          npm ci
          npm run build