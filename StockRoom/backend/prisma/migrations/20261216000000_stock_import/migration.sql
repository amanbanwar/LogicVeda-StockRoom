CREATE TYPE "ImportBatchStatus" AS ENUM (
    'QUEUED',
    'PROCESSING',
    'COMPLETED',
    'COMPLETED_WITH_ERRORS',
    'FAILED'
);

CREATE TYPE "ImportRowStatus" AS ENUM (
    'LOADED_AS_IS',
    'LOADED_WITH_CORRECTION',
    'SKIPPED',
    'FAILED'
);

ALTER TABLE "Movement" ADD COLUMN "importKey" TEXT;
CREATE UNIQUE INDEX "Movement_importKey_key" ON "Movement"("importKey");

CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'QUEUED',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "loadedRows" INTEGER NOT NULL DEFAULT 0,
    "skippedRows" INTEGER NOT NULL DEFAULT 0,
    "failedRows" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ImportRowLog" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "itemCode" TEXT,
    "colour" TEXT,
    "size" TEXT,
    "status" "ImportRowStatus" NOT NULL,
    "notes" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportRowLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ImportBatch_companyId_fileHash_key"
    ON "ImportBatch"("companyId", "fileHash");
CREATE INDEX "ImportBatch_companyId_createdAt_idx"
    ON "ImportBatch"("companyId", "createdAt");
CREATE UNIQUE INDEX "ImportRowLog_batchId_rowNumber_key"
    ON "ImportRowLog"("batchId", "rowNumber");
CREATE INDEX "ImportRowLog_batchId_status_idx"
    ON "ImportRowLog"("batchId", "status");

ALTER TABLE "ImportBatch"
    ADD CONSTRAINT "ImportBatch_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportBatch"
    ADD CONSTRAINT "ImportBatch_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "StaffUser"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ImportRowLog"
    ADD CONSTRAINT "ImportRowLog_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
