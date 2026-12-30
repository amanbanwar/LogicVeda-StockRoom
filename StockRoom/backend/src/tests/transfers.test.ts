import assert from 'node:assert/strict';
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL must be set before running transfer tests');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) }) as any;
const API_BASE = process.env.API_URL || 'http://localhost:4000';
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');

async function runTransferTests() {
  const testCode = 'TEST_TRANSFER_CO';
  const testEmail = 'transfer.actor@kashvi.test';
  await prisma.company.deleteMany({ where: { code: testCode } });

  const company = await prisma.company.create({ data: { code: testCode, name: 'Transfer Test Co' } });
  const gdn = await prisma.site.create({
    data: { companyId: company.id, code: 'GDN', name: 'Test Godown', type: 'GODOWN' },
  });
  const s1 = await prisma.site.create({
    data: { companyId: company.id, code: 'S1', name: 'Test Store', type: 'STORE' },
  });
  const role = await prisma.staffRole.create({
    data: { companyId: company.id, code: 'GODOWN_INCHARGE', name: 'Godown Incharge' },
  });
  await prisma.staffUser.create({
    data: {
      companyId: company.id,
      roleId: role.id,
      email: testEmail,
      name: 'Transfer Actor',
      passwordHash: 'hashed_test_secret',
    },
  });
  const authUser = await prisma.user.create({
    data: {
      companyId: company.id,
      email: testEmail,
      name: 'Transfer Actor',
      passwordHash: 'hashed_test_secret',
      role: 'GODOWN_INCHARGE',
    },
  });
  const item = await prisma.item.create({
    data: {
      companyId: company.id,
      itemCode: 'TRF-TEST-1',
      name: 'Transfer Test Item',
      category: 'Test',
      mrp: 100,
    },
  });
  const token = jwt.sign(
    { userId: authUser.id, companyId: company.id, role: 'GODOWN_INCHARGE' },
    JWT_SECRET,
    { expiresIn: '8h' },
  );
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const draftRes = await fetch(`${API_BASE}/api/v1/transfers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fromSiteId: gdn.id, toSiteId: s1.id, itemId: item.id, quantity: 4 }),
  });
  const draftBody = await draftRes.json();
  assert.equal(draftRes.status, 201);
  assert.equal(draftBody.transfer.status, 'DRAFT');
  const transferId = draftBody.transfer.id;

  const illegalRes = await fetch(`${API_BASE}/api/v1/transfers/${transferId}/receive`, {
    method: 'POST',
    headers,
  });
  assert.equal(illegalRes.status, 409);

  const dispatchRes = await fetch(`${API_BASE}/api/v1/transfers/${transferId}/dispatch`, {
    method: 'POST',
    headers,
  });
  const dispatchBody = await dispatchRes.json();
  assert.equal(dispatchRes.status, 200);
  assert.equal(dispatchBody.transfer.status, 'DISPATCHED');
  assert.equal(dispatchBody.stockInTransit, 4);

  const receiveRes = await fetch(`${API_BASE}/api/v1/transfers/${transferId}/receive`, {
    method: 'POST',
    headers,
  });
  const receiveBody = await receiveRes.json();
  assert.equal(receiveRes.status, 200);
  assert.equal(receiveBody.transfer.status, 'RECEIVED');
  assert.equal(receiveBody.stockInTransit, 0);

  await prisma.company.deleteMany({ where: { code: testCode } });
  console.log('PASS: Illegal transfer receive blocked; dispatch and receive state transitions passed');
}

runTransferTests()
  .then(() => console.log('ALL TRANSFER TESTS PASSED'))
  .catch((error) => {
    console.error('TEST FAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
