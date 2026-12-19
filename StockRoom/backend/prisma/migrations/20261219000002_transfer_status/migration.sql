DROP TABLE IF EXISTS "TransferLine";
DROP TABLE IF EXISTS "Transfer";
DROP TYPE IF EXISTS "TransferStatus";

CREATE TYPE "TransferStatus" AS ENUM (
    'DRAFT',
    'DISPATCHED',
    'RECEIVED'
);

CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fromSiteId" TEXT NOT NULL,
    "toSiteId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "variantId" TEXT,
    "quantity" INTEGER NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "dispatchedBy" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "receivedBy" TEXT,
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Transfer_companyId_status_idx"
    ON "Transfer"("companyId", "status");
CREATE INDEX "Transfer_companyId_fromSiteId_idx"
    ON "Transfer"("companyId", "fromSiteId");
CREATE INDEX "Transfer_companyId_toSiteId_idx"
    ON "Transfer"("companyId", "toSiteId");

ALTER TABLE "Transfer"
    ADD CONSTRAINT "Transfer_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transfer"
    ADD CONSTRAINT "Transfer_fromSiteId_fkey"
    FOREIGN KEY ("fromSiteId") REFERENCES "Site"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transfer"
    ADD CONSTRAINT "Transfer_toSiteId_fkey"
    FOREIGN KEY ("toSiteId") REFERENCES "Site"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transfer"
    ADD CONSTRAINT "Transfer_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "Item"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transfer"
    ADD CONSTRAINT "Transfer_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "ItemVariant"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
