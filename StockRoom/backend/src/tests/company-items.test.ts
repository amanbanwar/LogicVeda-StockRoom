// Import Prisma client and error classes for database & constraint checks
import { PrismaClient, Prisma } from '@prisma/client';
// Import Node's built-in assertion module for test verification
import assert from 'node:assert/strict';

const prisma = new PrismaClient() as any;

async function runCompanyAndItemTests() {
  console.log('Starting Company, Site, Location, Role & Item Variant tests...');

  const testCompanyCodes = ['TEST_KASHVI_A', 'TEST_KASHVI_B'];

  // Clean up any leftover test records from earlier runs so tests are repeatable
  await prisma.company.deleteMany({
    where: { code: { in: testCompanyCodes } },
  });

  // 1. Create two separate companies
  const companyA = await prisma.company.create({
    data: {
      code: 'TEST_KASHVI_A',
      name: 'Kashvi Apparel Retail',
    },
  });

  const companyB = await prisma.company.create({
    data: {
      code: 'TEST_KASHVI_B',
      name: 'Second Retail Company',
    },
  });

  // 2. Create a site, a rack/location inside that site, and a staff role for Company A
  const siteA = await prisma.site.create({
    data: {
      companyId: companyA.id,
      code: 'S1',
      name: 'Vijay Nagar Store',
      type: 'STORE',
    },
  });

  const rackLocationA = await prisma.location.create({
    data: {
      siteId: siteA.id,
      code: 'RACK-01',
      name: 'Festive Kurtas Rack',
      zone: 'Floor Front',
    },
  });

  const managerRoleA = await prisma.staffRole.create({
    data: {
      companyId: companyA.id,
      code: 'STORE_MANAGER',
      name: 'Store Manager',
      permissions: { approveSmallCountDiff: true },
    },
  });

  assert.ok(siteA.id, 'Site should be created');
  assert.ok(rackLocationA.id, 'Location (rack) should be created');
  assert.ok(managerRoleA.id, 'StaffRole should be created');

  // 3. Insert item code "KRT-1042" with variants in Company A -> SHOULD SUCCEED
  const itemInCompanyA = await prisma.item.create({
    data: {
      companyId: companyA.id,
      itemCode: 'KRT-1042',
      name: 'Cotton Kurta Straight',
      category: 'Kurtas',
      fabric: 'Cotton',
      supplier: 'Surat Textile Hub',
      season: 'FEST26',
      mrp: 1299,
      variants: {
        create: [
          { colour: 'Maroon', size: 'M', variantCode: 'KRT-1042-MAROON-M' },
          { colour: 'Maroon', size: 'L', variantCode: 'KRT-1042-MAROON-L' },
        ],
      },
    },
    include: { variants: true },
  });

  assert.equal(itemInCompanyA.variants.length, 2, 'Expected 2 variants for KRT-1042');
  console.log('PASS: Inserted item KRT-1042 with variants in Company A');

  // 4. Insert a second item with the SAME itemCode "KRT-1042" in Company A -> MUST FAIL (P2002)
  let failedWithUniqueError = false;
  try {
    await prisma.item.create({
      data: {
        companyId: companyA.id,
        itemCode: 'KRT-1042',
        name: 'Duplicate Code Kurta in Company A',
        category: 'Kurtas',
        mrp: 1499,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      failedWithUniqueError = true;
    } else {
      throw error;
    }
  }

  assert.equal(
    failedWithUniqueError,
    true,
    'Inserting duplicate itemCode within the same company must fail with Prisma P2002'
  );
  console.log('PASS: Duplicate itemCode in same company failed with unique constraint error P2002');

  // 5. Insert the SAME itemCode "KRT-1042" in Company B -> MUST SUCCEED
  const itemInCompanyB = await prisma.item.create({
    data: {
      companyId: companyB.id,
      itemCode: 'KRT-1042',
      name: 'Same Code Kurta in Company B',
      category: 'Kurtas',
      mrp: 999,
      variants: {
        create: [
          { colour: 'Blue', size: 'M', variantCode: 'KRT-1042-BLUE-M' },
        ],
      },
    },
    include: { variants: true },
  });

  assert.ok(itemInCompanyB.id, 'Same itemCode in a different company should succeed');
  assert.equal(itemInCompanyB.variants.length, 1, 'Expected 1 variant in Company B');
  console.log('PASS: Same itemCode inserted successfully in Company B');

  // Clean up test data after assertions complete
  await prisma.company.deleteMany({
    where: { code: { in: testCompanyCodes } },
  });
}

runCompanyAndItemTests()
  .then(() => {
    console.log('ALL COMPANY & ITEM VARIANT TESTS PASSED!');
  })
  .catch((err) => {
    console.error('TEST FAILED:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });