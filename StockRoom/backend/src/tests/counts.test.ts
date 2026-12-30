import assert from 'node:assert/strict';
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL must be set before running count tests');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) }) as any;
const API_BASE = process.env.API_URL || 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');

async function runCountTests() {
  const testCode = 'TEST_STOCK_COUNT_CO';
  const testEmail = 'count.actor@kashvi.test';
  await prisma.company.deleteMany({ where: { code: testCode } });

  const company = await prisma.company.create({ data: { code: testCode, name: 'Stock Count Test Co' } });
  const site = await prisma.site.create({
    data: { companyId: company.id, code: 'S1', name: 'Count Test Store', type: 'STORE' },
  });
  const role = await prisma.staffRole.create({
    data: { companyId: company.id, code: 'STORE_MANAGER', name: 'Store Manager' },
  });
  await prisma.staffUser.create({
    data: {
      companyId: company.id,
      roleId: role.id,
      email: testEmail,
      name: 'Count Actor',
      passwordHash: 'hashed_test_secret',
    },
  });
  const authUser = await prisma.user.create({
    data: {
      companyId: company.id,
      email: testEmail,
      name: 'Count Actor',
      passwordHash: 'hashed_test_secret',
      role: 'STORE_MANAGER',
    },
  });
  const item = await prisma.item.create({
    data: {
      companyId: company.id,
      itemCode: 'CNT-TEST-1',
      name: 'Count Test Item',
      category: 'Test',
      mrp: 100,
    },
  });

  await prisma.movement.create({
    data: {
      companyId: company.id,
      siteId: site.id,
      itemId: item.id,
      quantity: 10,
      movementType: 'OPENING',
      reason: 'Test opening stock',
      actorId: (await prisma.staffUser.findUnique({ where: { email: testEmail } })).id,
    },
  });

  const token = jwt.sign(
    { userId: authUser.id, companyId: company.id, role: 'STORE_MANAGER' },
    JWT_SECRET,
    { expiresIn: '8h' },
  );
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const diffRes = await fetch(`${API_BASE}/api/v1/counts`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ siteId: site.id, itemId: item.id, countedQty: 7 }),
  });
  const diffBody = await diffRes.json();
  assert.equal(diffRes.status, 201);
  assert.equal(diffBody.count.status, 'PENDING');
  assert.equal(diffBody.count.difference, -3);

  let system = await prisma.movement.aggregate({
    where: { companyId: company.id, siteId: site.id, itemId: item.id },
    _sum: { quantity: true },
  });
  assert.equal(system._sum.quantity ?? 0, 10);

  const approveRes = await fetch(`${API_BASE}/api/v1/counts/${diffBody.count.id}/approve`, {
    method: 'POST',
    headers,
  });
  const approveBody = await approveRes.json();
  assert.equal(approveRes.status, 200);
  assert.equal(approveBody.count.status, 'APPROVED');
  assert.equal(approveBody.movement.movementType, 'ADJUSTMENT');

  system = await prisma.movement.aggregate({
    where: { companyId: company.id, siteId: site.id, itemId: item.id },
    _sum: { quantity: true },
  });
  assert.equal(system._sum.quantity ?? 0, 7);

  const sameRes = await fetch(`${API_BASE}/api/v1/counts`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ siteId: site.id, itemId: item.id, countedQty: 7 }),
  });
  const sameBody = await sameRes.json();
  assert.equal(sameRes.status, 201);
  assert.equal(sameBody.count.status, 'RECONCILED');
  assert.equal(sameBody.count.difference, 0);

  await prisma.company.deleteMany({ where: { code: testCode } });
  console.log('PASS: PENDING, APPROVED adjustment, and RECONCILED count cases');
}

runCountTests()
  .then(() => console.log('ALL STOCK COUNT TESTS PASSED'))
  .catch((error) => {
    console.error('TEST FAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
