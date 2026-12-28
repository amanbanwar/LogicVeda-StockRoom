import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Role, SiteType } from '@prisma/client';
import { prisma } from '../src/db';

const DEFAULT_PASSWORD = 'password123';

const SITES: Array<{ code: string; name: string; type: SiteType; address: string }> = [
  { code: 'GDN', name: 'Palda Godown', type: SiteType.GODOWN, address: 'Palda Industrial Area, Indore' },
  { code: 'S1', name: 'Store 1', type: SiteType.STORE, address: 'Indore' },
  { code: 'S2', name: 'Store 2', type: SiteType.STORE, address: 'Indore' },
  { code: 'S3', name: 'Store 3', type: SiteType.STORE, address: 'Indore' },
  { code: 'S4', name: 'Store 4', type: SiteType.STORE, address: 'Indore' },
  { code: 'S5', name: 'Store 5', type: SiteType.STORE, address: 'Indore' },
  { code: 'OUT', name: 'Dewas Naka Outlet', type: SiteType.OUTLET, address: 'Dewas Naka, Indore' },
];

const ROLES: Array<{ code: Role; name: string; permissions: string[] }> = [
  { code: Role.ADMIN, name: 'Administrator', permissions: ['*'] },
  { code: Role.GODOWN_INCHARGE, name: 'Godown Incharge', permissions: ['imports', 'po', 'transfers', 'counts', 'inventory'] },
  { code: Role.MERCHANDISER, name: 'Merchandiser', permissions: ['catalog', 'inventory', 'reports'] },
  { code: Role.STORE_MANAGER, name: 'Store Manager', permissions: ['counts:approve', 'transfers', 'sales', 'holds', 'inventory'] },
  { code: Role.STORE_STAFF, name: 'Store Staff', permissions: ['po:receive', 'counts', 'sales', 'holds'] },
  { code: Role.VIEWER, name: 'Viewer', permissions: ['read'] },
];

const TEST_USERS: Array<{
  email: string;
  name: string;
  role: Role;
  siteCodes: string[];
}> = [
  {
    email: 'admin@kashvi.test',
    name: 'Admin User',
    role: Role.ADMIN,
    siteCodes: SITES.map((s) => s.code),
  },
  {
    email: 'godown@kashvi.test',
    name: 'Godown Incharge',
    role: Role.GODOWN_INCHARGE,
    siteCodes: ['GDN'],
  },
  {
    email: 'merchandiser@kashvi.test',
    name: 'Merchandiser User',
    role: Role.MERCHANDISER,
    siteCodes: SITES.map((s) => s.code),
  },
  {
    email: 'manager@kashvi.test',
    name: 'Store 1 Manager',
    role: Role.STORE_MANAGER,
    siteCodes: ['S1'],
  },
  {
    email: 'staff@kashvi.test',
    name: 'Store 1 Staff',
    role: Role.STORE_STAFF,
    siteCodes: ['S1'],
  },
  {
    email: 'viewer@kashvi.test',
    name: 'Viewer User',
    role: Role.VIEWER,
    siteCodes: SITES.map((s) => s.code),
  },
];

async function main() {
  const company = await prisma.company.upsert({
    where: { code: 'KASHVI' },
    update: { name: 'Kashvi Creations', isActive: true },
    create: { code: 'KASHVI', name: 'Kashvi Creations', isActive: true },
  });

  const siteMap = new Map<string, string>();
  for (const s of SITES) {
    const site = await prisma.site.upsert({
      where: { companyId_code: { companyId: company.id, code: s.code } },
      update: { name: s.name, type: s.type, address: s.address, isActive: true },
      create: {
        companyId: company.id,
        code: s.code,
        name: s.name,
        type: s.type,
        address: s.address,
        isActive: true,
      },
    });
    siteMap.set(s.code, site.id);
  }

  const roleMap = new Map<Role, string>();
  for (const r of ROLES) {
    const role = await prisma.staffRole.upsert({
      where: { companyId_code: { companyId: company.id, code: r.code } },
      update: { name: r.name, permissions: r.permissions },
      create: {
        companyId: company.id,
        code: r.code,
        name: r.name,
        permissions: r.permissions,
      },
    });
    roleMap.set(r.code, role.id);
  }

  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  for (const u of TEST_USERS) {
    const roleId = roleMap.get(u.role)!;

    const authUser = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        companyId: company.id,
        role: u.role,
        passwordHash,
        isActive: true,
      },
      create: {
        companyId: company.id,
        email: u.email,
        name: u.name,
        role: u.role,
        passwordHash,
        isActive: true,
      },
    });

    const staffUser = await prisma.staffUser.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        companyId: company.id,
        roleId,
        passwordHash,
        isActive: true,
      },
      create: {
        id: authUser.id,
        companyId: company.id,
        roleId,
        email: u.email,
        name: u.name,
        passwordHash,
        isActive: true,
      },
    });

    for (const code of u.siteCodes) {
      const siteId = siteMap.get(code)!;

      await prisma.staffUserSite.upsert({
        where: { staffUserId_siteId: { staffUserId: staffUser.id, siteId } },
        update: {},
        create: { staffUserId: staffUser.id, siteId },
      });

      await prisma.userSite.upsert({
        where: { userId_siteId: { userId: authUser.id, siteId } },
        update: {},
        create: { userId: authUser.id, siteId },
      });
    }
  }

  console.log(`Seeded company "${company.name}" (${company.code})`);
  console.log(`Sites: ${SITES.length}, Roles: ${ROLES.length}, Test users: ${TEST_USERS.length}`);
  console.log(`Default test password for all users: ${DEFAULT_PASSWORD}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
