CREATE TYPE "CountStatus" AS ENUM (
    'PENDING',
    'RECONCILED',
    'APPROVED',
    'REJECTED'
);

DROP TABLE IF EXISTS "StockCountLine";
DROP TABLE IF EXISTS "StockCount";

CREATE TABLE "StockCount" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "variantId" TEXT,
    "countedQty" INTEGER NOT NULL,
    "systemQty" INTEGER NOT NULL,
    "difference" INTEGER NOT NULL,
    "status" "CountStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "countedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockCount_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StockCount_companyId_status_idx"
    ON "StockCount"("companyId", "status");
CREATE INDEX "StockCount_companyId_siteId_itemId_idx"
    ON "StockCount"("companyId", "siteId", "itemId");

ALTER TABLE "StockCount"
    ADD CONSTRAINT "StockCount_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockCount"
    ADD CONSTRAINT "StockCount_siteId_fkey"
    FOREIGN KEY ("siteId") REFERENCES "Site"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockCount"
    ADD CONSTRAINT "StockCount_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "Item"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockCount"
    ADD CONSTRAINT "StockCount_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "ItemVariant"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
