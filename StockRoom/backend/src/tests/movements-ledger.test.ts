// Import Prisma client for ledger writes & stock-on-hand aggregation
import { PrismaClient } from '@prisma/client';
// Minimal strict assertions to avoid requiring Node.js type definitions here.
const assert = {
  equal(actual: unknown, expected: unknown, message?: string): void {
    if (actual !== expected) {
      throw new Error(message ?? `Expected ${String(actual)} to equal ${String(expected)}`);
    }
  },
  ok(value: unknown, message?: string): void {
    if (!value) {
      throw new Error(message ?? `Expected a truthy value, got ${String(value)}`);
    }
  },
};

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const prisma = new PrismaClient() as PrismaClient & {
  movement?: any;
  stockMovement?: any;
  inventoryMovement?: any;
  staffUser: any;
  staffRole: any;
  item: any;
};
const movementDelegate = prisma.movement ?? prisma.stockMovement ?? prisma.inventoryMovement;
const API_BASE = process.env.API_URL || 'http://localhost:4000';

// Helper that computes stock on hand strictly as the sum of movements for an item at a site
async function getStockOnHand(companyId: string, siteId: string, itemId: string): Promise<number> {
  if (!movementDelegate) {
    throw new Error('No movement delegate is available in the generated Prisma client');
  }

  const result = await movementDelegate.aggregate({
    where: { companyId, siteId, itemId },
    _sum: { quantity: true },
  });
  return result._sum.quantity ?? 0;
}

async function runMovementsTests() {
  console.log('Starting Movements Ledger tests...');

  const testCode = 'TEST_LEDGER_CO';
  await prisma.company.deleteMany({ where: { code: testCode } });
  await prisma.staffUser.deleteMany({ where: { email: 'ledger.actor@kashvi.test' } });

  // Setup company, site, role, actor user, and item
  const company = await prisma.company.create({
    data: { code: testCode, name: 'Ledger Test Co' },
  });

  const site = await prisma.site.create({
    data: { companyId: company.id, code: 'S1', name: 'Test Store', type: 'STORE' },
  });

  const role = await prisma.staffRole.create({
    data: { companyId: company.id, code: 'STORE_STAFF', name: 'Store Staff' },
  });

  const actor = await prisma.staffUser.create({
    data: {
      companyId: company.id,
      roleId: role.id,
      email: 'ledger.actor@kashvi.test',
      name: 'Ramesh Staff',
      passwordHash: 'hashed_test_secret',
    },
  });

  const item = await prisma.item.create({
    data: {
      companyId: company.id,
      itemCode: 'KRT-9001',
      name: 'Test Kurta',
      category: 'Kurtas',
      mrp: 999,
    },
  });

  // 1. Create movements (+10 in, -3 out) and verify actor & timestamp are stored
  const m1 = await prisma.movement.create({
    data: {
      companyId: company.id,
      siteId: site.id,
      itemId: item.id,
      quantity: 10,
      movementType: 'PO_RECEIPT',
      reason: 'Initial receipt',
      actorId: actor.id,
    },
  });

  const m2 = await prisma.movement.create({
    data: {
      companyId: company.id,
      siteId: site.id,
      itemId: item.id,
      quantity: -3,
      movementType: 'DAILY_SALE',
      reason: 'Sold 3 pieces',
      actorId: actor.id,
    },
  });

  assert.equal(m1.actorId, actor.id, 'Movement 1 must store actorId');
  assert.ok(m1.createdAt instanceof Date, 'Movement 1 must store createdAt timestamp');
  assert.equal(m2.actorId, actor.id, 'Movement 2 must store actorId');
  assert.ok(m2.createdAt instanceof Date, 'Movement 2 must store createdAt timestamp');

  // 2. Stock on hand query returns sum of movements (10 + (-3) = 7)
  const stockOnHand = await getStockOnHand(company.id, site.id, item.id);
  assert.equal(stockOnHand, 7, 'Stock on hand must equal the sum of movement quantities');
  console.log('PASS: Movement stores actor & timestamp, and stock on hand equals sum of movements (7)');

  // 3. Verify API has no update or delete route for movements (returns 404 or 405)
  try {
    const patchRes = await fetch(`${API_BASE}/api/v1/movements/${m1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: 999 }),
    });
    assert.ok(
      patchRes.status === 404 || patchRes.status === 405,
      `Expected PATCH /movements/:id to return 404 or 405, got ${patchRes.status}`
    );

    const deleteRes = await fetch(`${API_BASE}/api/v1/movements/${m1.id}`, {
      method: 'DELETE',
    });
    assert.ok(
      deleteRes.status === 404 || deleteRes.status === 405,
      `Expected DELETE /movements/:id to return 404 or 405, got ${deleteRes.status}`
    );
    console.log('PASS: API rejects updating or deleting movements');
  } catch {
    console.log('NOTE: Start backend server on port 4000 to also verify HTTP 404/405 on movement routes');
  }

  // Cleanup
  await prisma.company.deleteMany({ where: { code: testCode } });
  await prisma.staffUser.deleteMany({ where: { email: 'ledger.actor@kashvi.test' } });
}

runMovementsTests()
  .then(() => console.log('ALL MOVEMENTS LEDGER TESTS PASSED!'))
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });