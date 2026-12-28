import assert from 'node:assert/strict';
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL must be set before running parallel movement tests');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) }) as any;
const API_BASE = process.env.API_URL || 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET || 'REDACTED_SECRET';

async function cleanupTestData(testCode: string, testEmail: string) {
  const existing = await prisma.company.findUnique({ where: { code: testCode } });
  if (existing) {
    await prisma.movement.deleteMany({ where: { companyId: existing.id } });
    await prisma.itemVariant.deleteMany({ where: { item: { companyId: existing.id } } });
    await prisma.item.deleteMany({ where: { companyId: existing.id } });
    await prisma.site.deleteMany({ where: { companyId: existing.id } });
    await prisma.staffUser.deleteMany({ where: { companyId: existing.id } });
    await prisma.staffRole.deleteMany({ where: { companyId: existing.id } });
    await prisma.user.deleteMany({ where: { companyId: existing.id } });
    await prisma.company.delete({ where: { id: existing.id } });
  }
  await prisma.user.deleteMany({ where: { email: testEmail } });
}

async function runParallelMovementsTest() {
  const testCode = 'TEST_PARALLEL_MOVEMENTS_CO';
  const testEmail = 'parallel.actor@kashvi.test';
  const openingQty = 10;

  // 50 concurrent movements: 30 × (+2), 10 × (+3), 10 × (-1) => net delta = +80
  const quantities = Array.from({ length: 50 }, (_, index) => {
    if (index < 30) return 2;
    if (index < 40) return 3;
    return -1;
  });
  const expectedDelta = quantities.reduce((sum, q) => sum + q, 0);
  const expectedFinalStock = openingQty + expectedDelta;

  await cleanupTestData(testCode, testEmail);

  try {
    const company = await prisma.company.create({
      data: { code: testCode, name: 'Parallel Movements Test Co' },
    });
    const site = await prisma.site.create({
      data: { companyId: company.id, code: 'S1', name: 'Parallel Test Store', type: 'STORE' },
    });
    const role = await prisma.staffRole.create({
      data: { companyId: company.id, code: 'ADMIN', name: 'Admin' },
    });
    const authUser = await prisma.user.create({
      data: {
        companyId: company.id,
        email: testEmail,
        name: 'Parallel Actor',
        passwordHash: 'hashed_test_secret',
        role: 'ADMIN',
      },
    });
    // Reuse authUser.id so Movement.actorId FK matches req.user.id
    await prisma.staffUser.create({
      data: {
        id: authUser.id,
        companyId: company.id,
        roleId: role.id,
        email: testEmail,
        name: 'Parallel Actor',
        passwordHash: 'hashed_test_secret',
      },
    });
    const item = await prisma.item.create({
      data: {
        companyId: company.id,
        itemCode: 'PAR-TEST-1',
        name: 'Parallel Test Kurta',
        category: 'Test',
        mrp: 1000,
      },
    });
    const variant = await prisma.itemVariant.create({
      data: {
        itemId: item.id,
        colour: 'Maroon',
        size: 'M',
        variantCode: 'PAR-TEST-1-MAROON-M',
      },
    });

    await prisma.movement.create({
      data: {
        companyId: company.id,
        siteId: site.id,
        itemId: item.id,
        variantId: variant.id,
        quantity: openingQty,
        movementType: 'OPENING',
        reason: 'Initial opening stock',
        actorId: authUser.id,
      },
    });

    const token = jwt.sign(
      { userId: authUser.id, companyId: company.id, role: 'ADMIN' },
      JWT_SECRET,
      { expiresIn: '1h' },
    );
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const start = Date.now();
    const responses = await Promise.all(
      quantities.map((quantity, index) =>
        fetch(`${API_BASE}/api/v1/movements`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            siteId: site.id,
            itemId: item.id,
            variantId: variant.id,
            quantity,
            movementType: quantity > 0 ? 'RECEIPT' : 'SALE',
            reason: `Parallel entry #${index + 1}`,
          }),
        }),
      ),
    );
    const elapsedMs = Date.now() - start;

    const failedStatuses = responses.filter((res) => res.status !== 201).map((res) => res.status);
    assert.equal(
      failedStatuses.length,
      0,
      `Expected all 50 requests to return 201, got failures: ${failedStatuses.join(', ')}`,
    );

    const [movementCount, aggregate, stockRes] = await Promise.all([
      prisma.movement.count({
        where: { companyId: company.id, siteId: site.id, itemId: item.id, variantId: variant.id },
      }),
      prisma.movement.aggregate({
        where: { companyId: company.id, siteId: site.id, itemId: item.id, variantId: variant.id },
        _sum: { quantity: true },
      }),
      fetch(`${API_BASE}/api/v1/stock?productId=${encodeURIComponent(item.id)}`, { headers }),
    ]);

    assert.equal(stockRes.status, 200, 'GET /api/v1/stock should return 200');
    const stockBody = await stockRes.json();
    const balance = stockBody.balances.find(
      (b: { siteId: string; skuId: string; onHand: number; available: number }) =>
        b.siteId === site.id && b.skuId === variant.id,
    );

    const ledgerSum = aggregate._sum.quantity ?? 0;

    assert.equal(movementCount, 51, `Expected 51 movement rows (1 opening + 50 parallel), got ${movementCount}`);
    assert.equal(ledgerSum, expectedFinalStock, `Expected SUM(movements)=${expectedFinalStock}, got ${ledgerSum}`);
    assert.ok(balance, 'Expected stock balance entry for test site and variant');
    assert.equal(
      balance.onHand,
      ledgerSum,
      `Stock on hand (${balance.onHand}) must equal SUM(movements) (${ledgerSum})`,
    );
    assert.equal(
      balance.available,
      ledgerSum,
      `Available stock (${balance.available}) must equal SUM(movements) (${ledgerSum})`,
    );

    console.log('PASS: 50 parallel movement entries test');
    console.log(`  Requests: 50 concurrent POST /api/v1/movements (all 201) in ${elapsedMs}ms`);
    console.log(`  Opening: ${openingQty}, Delta: +${expectedDelta}`);
    console.log(`  Movement rows in DB: ${movementCount}`);
    console.log(`  SUM(movements): ${ledgerSum}`);
    console.log(`  GET /api/v1/stock onHand: ${balance.onHand}, available: ${balance.available}`);
  } finally {
    await cleanupTestData(testCode, testEmail);
    await prisma.$disconnect();
  }
}

runParallelMovementsTest().catch((err) => {
  console.error('FAIL:', err);
  process.exitCode = 1;
});
