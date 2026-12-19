ALTER TABLE "Movement" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "Movement_idempotencyKey_key" ON "Movement"("idempotencyKey");
