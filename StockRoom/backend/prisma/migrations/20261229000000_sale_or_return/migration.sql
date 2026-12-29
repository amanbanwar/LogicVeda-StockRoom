CREATE TYPE "StockOwnership" AS ENUM ('OWNED', 'SALE_OR_RETURN');

ALTER TABLE "Movement"
ADD COLUMN "stockOwnership" "StockOwnership" NOT NULL DEFAULT 'OWNED',
ADD COLUMN "supplierName" TEXT,
ADD COLUMN "dueBackDate" TIMESTAMP(3);

ALTER TABLE "Transfer"
ADD COLUMN "stockOwnership" "StockOwnership" NOT NULL DEFAULT 'OWNED',
ADD COLUMN "supplierName" TEXT,
ADD COLUMN "dueBackDate" TIMESTAMP(3);

ALTER TABLE "StockCount"
ADD COLUMN "stockOwnership" "StockOwnership" NOT NULL DEFAULT 'OWNED',
ADD COLUMN "supplierName" TEXT,
ADD COLUMN "dueBackDate" TIMESTAMP(3);

CREATE INDEX "Movement_companyId_stockOwnership_supplierName_dueBackDate_idx"
ON "Movement"("companyId", "stockOwnership", "supplierName", "dueBackDate");
