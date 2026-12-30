import assert from 'node:assert/strict';
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL must be set before running purchase-order receipt tests');
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter }) as any;
const API_BASE = process.env.API_URL || 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');

async function runPurchaseOrderReceiptTests() {
  console.log('Starting Purchase Order partial/over-receipt tests...');

  const testCode = 'TEST_PO_RECEIPT_CO';
  const testEmail = 'po.receipt.actor@kashvi.test';

  await prisma.company.deleteMany({ where: { code: testCode } });

  const company = await prisma.company.create({
    data: { code: testCode, name: 'PO Receipt Test Co' },
  });
  const site = await prisma.site.create({
    data: { companyId: company.id, code: 'S1', name: 'PO Test Store', type: 'STORE' },
  });
  const role = await prisma.staffRole.create({
    data: { companyId: company.id, code: 'STORE_STAFF', name: 'Store Staff' },
  });
  const staffActor = await prisma.staffUser.create({
    data: {
      companyId: company.id,
      roleId: role.id,
      email: testEmail,
      name: 'PO Receipt Actor',
      passwordHash: 'hashed_test_secret',
    },
  });
  await prisma.user.create({
    data: {
      companyId: company.id,
      email: testEmail,
      name: 'PO Receipt Actor',
      passwordHash: 'hashed_test_secret',
      role: 'STORE_STAFF',
    },
  });
  const item = await prisma.item.create({
    data: {
      companyId: company.id,
      itemCode: 'PO-TEST-9001',
      name: 'PO Test Item',
      category: 'Test',
      mrp: 100,
    },
  });
  const po = await prisma.purchaseOrder.create({
    data: {
      companyId: company.id,
      siteId: site.id,
      poNumber: 'PO-TEST-001',
      supplierName: 'Test Supplier',
      status: 'OPEN',
      createdById: staffActor.id,
      lines: {
        create: {
          itemId: item.id,
          orderedQty: 5,
          receivedQty: 0,
        },
      },
    },
    include: { lines: true },
  });
  const line = po.lines[0];

  const token = jwt.sign(
    { userId: (await prisma.user.findUnique({ where: { email: testEmail } })).id, companyId: company.id, role: 'STORE_STAFF' },
    JWT_SECRET,
    { expiresIn: '8h' },
  );

  // 1. Part receipt: orderedQty = 5, receive 3 -> 200, openQty === 2
  const partRes = await fetch(`${API_BASE}/api/v1/purchase-orders/${po.id}/receive`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ lineId: line.id, quantity: 3 }),
  });
  const partBody = await partRes.json();

  assert.equal(partRes.status, 200);
  assert.equal(partBody.openQty, 2);

  const movementSum = await prisma.movement.aggregate({
    where: {
      companyId: company.id,
      siteId: site.id,
      itemId: item.id,
      movementType: 'RECEIPT',
    },
    _sum: { quantity: true },
  });
  assert.equal(movementSum._sum.quantity, 3, 'Movement sum must increase by the 3-unit receipt');

  // 2. Over-receipt: remaining open is 2, attempt 3 -> rejected
  const overRes = await fetch(`${API_BASE}/api/v1/purchase-orders/${po.id}/receive`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ lineId: line.id, quantity: 3 }),
  });

  assert.ok(overRes.status === 400 || overRes.status === 409);

  const reloadedLine = await prisma.purchaseOrderLine.findUnique({ where: { id: line.id } });
  assert.equal(reloadedLine?.receivedQty, 3);

  const movementCountAfterRejection = await prisma.movement.aggregate({
    where: {
      companyId: company.id,
      siteId: site.id,
      itemId: item.id,
      movementType: 'RECEIPT',
    },
    _sum: { quantity: true },
  });
  assert.equal(
    movementCountAfterRejection._sum.quantity,
    3,
    'Over-receipt must not create another movement',
  );

  await prisma.company.deleteMany({ where: { code: testCode } });
  console.log('PASS: Partial receipt and over-receipt rejection');
}

runPurchaseOrderReceiptTests()
  .then(() => console.log('ALL PURCHASE ORDER RECEIPT TESTS PASSED!'))
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
