import assert from 'node:assert/strict';
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app } from '../index';

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL must be set before running company isolation tests');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) }) as any;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');

async function run() {
  const runTag = `iso-${Date.now()}`;
  const companyCodes = [`ISO-A-${runTag}`, `ISO-B-${runTag}`];

  await prisma.company.deleteMany({ where: { code: { in: companyCodes } } });

  const companyA = await prisma.company.create({
    data: { code: companyCodes[0], name: `Company A ${runTag}` },
  });
  const companyB = await prisma.company.create({
    data: { code: companyCodes[1], name: `Company B ${runTag}` },
  });

  const siteA = await prisma.site.create({
    data: { companyId: companyA.id, code: 'S1', name: 'A Store 1', type: 'STORE' },
  });
  const siteB = await prisma.site.create({
    data: { companyId: companyB.id, code: 'S1', name: 'B Store 1', type: 'STORE' },
  });

  const roleA = await prisma.staffRole.create({
    data: { companyId: companyA.id, code: 'ADMIN', name: 'Admin' },
  });
  const roleB = await prisma.staffRole.create({
    data: { companyId: companyB.id, code: 'ADMIN', name: 'Admin' },
  });

  const staffA = await prisma.staffUser.create({
    data: {
      companyId: companyA.id,
      roleId: roleA.id,
      email: `staff-a-${runTag}@example.com`,
      name: 'Staff A',
      passwordHash: 'hashed_test_secret',
    },
  });
  const staffB = await prisma.staffUser.create({
    data: {
      companyId: companyB.id,
      roleId: roleB.id,
      email: `staff-b-${runTag}@example.com`,
      name: 'Staff B',
      passwordHash: 'hashed_test_secret',
    },
  });

  const authA = await prisma.user.create({
    data: {
      companyId: companyA.id,
      email: `user-a-${runTag}@example.com`,
      name: 'Staff A',
      passwordHash: 'hashed_test_secret',
      role: 'ADMIN',
    },
  });

  const itemA = await prisma.item.create({
    data: {
      companyId: companyA.id,
      itemCode: `DRS-A-${runTag}`,
      name: 'Company A Dress',
      category: 'DRS',
      mrp: 1499,
    },
  });
  const itemB = await prisma.item.create({
    data: {
      companyId: companyB.id,
      itemCode: `DRS-B-${runTag}`,
      name: 'Company B Dress',
      category: 'DRS',
      mrp: 2499,
    },
  });

  await prisma.movement.createMany({
    data: [
      {
        companyId: companyA.id,
        siteId: siteA.id,
        itemId: itemA.id,
        quantity: 10,
        movementType: 'OPENING',
        reason: 'Company A opening stock',
        actorId: staffB.id,
        idempotencyKey: `ISO:${runTag}:A`,
      },
      {
        companyId: companyB.id,
        siteId: siteB.id,
        itemId: itemB.id,
        quantity: 25,
        movementType: 'OPENING',
        reason: 'Company B opening stock',
        actorId: staffA.id,
        idempotencyKey: `ISO:${runTag}:B`,
      },
    ],
  });

  const tokenA = jwt.sign(
    { userId: authA.id, companyId: companyA.id, role: 'ADMIN' },
    JWT_SECRET,
    { expiresIn: '1h' },
  );

  const catalogRes = await request(app)
    .get('/api/v1/catalog/products')
    .set('Authorization', `Bearer ${tokenA}`);

  assert.equal(catalogRes.status, 200);
  const styleCodes: string[] = (catalogRes.body.products ?? []).map(
    (product: { styleCode: string }) => product.styleCode,
  );
  assert.ok(styleCodes.includes(itemA.itemCode), 'Expected Company A item in catalog');
  assert.ok(!styleCodes.includes(itemB.itemCode), 'Company B item leaked into Company A catalog');

  const batchB = await prisma.importBatch.create({
    data: {
      companyId: companyB.id,
      actorId: staffB!.id,
      originalFilename: 'b-dump.xlsx',
      fileHash: `ISO:${runTag}:B`,
      status: 'COMPLETED',
    },
  });

  const reportRes = await request(app)
    .get(`/api/v1/imports/${batchB.id}/report`)
    .set('Authorization', `Bearer ${tokenA}`);
  assert.equal(reportRes.status, 404);

  await prisma.importBatch.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.movement.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.item.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.user.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.staffUser.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.staffRole.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.site.deleteMany({ where: { companyId: { in: [companyA.id, companyB.id] } } });
  await prisma.company.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });

  console.log('PASS: Company A cannot read Company B stock or import reports.');
}

run()
  .catch((error) => {
    console.error('FAIL:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
