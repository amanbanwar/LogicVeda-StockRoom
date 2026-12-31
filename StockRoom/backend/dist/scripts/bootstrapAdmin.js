"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = require("../db");
function required(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`${name} is required`);
    return value;
}
async function main() {
    const email = required('BOOTSTRAP_ADMIN_EMAIL').toLowerCase();
    const passwordHash = required('BOOTSTRAP_ADMIN_PASSWORD_HASH');
    const companyName = process.env.BOOTSTRAP_ADMIN_COMPANY_NAME?.trim() || 'Kashvi Apparel';
    const companyCode = process.env.BOOTSTRAP_ADMIN_COMPANY_CODE?.trim() || 'KASHVI_APPAREL';
    if (!/^\\$2[aby]\\$12\\$[./A-Za-z0-9]{53}$/.test(passwordHash)) {
        throw new Error('BOOTSTRAP_ADMIN_PASSWORD_HASH must be a bcrypt cost-12 hash');
    }
    await db_1.prisma.$transaction(async (tx) => {
        const byName = await tx.company.findFirst({ where: { name: companyName } });
        const codeOwner = await tx.company.findUnique({ where: { code: companyCode } });
        if (byName && codeOwner && codeOwner.id !== byName.id) {
            throw new Error(`Company code ${companyCode} belongs to a different company`);
        }
        let company = byName;
        if (!company && codeOwner) {
            company = await tx.company.update({
                where: { id: codeOwner.id },
                data: { name: companyName, isActive: true },
            });
        }
        else if (company) {
            company = await tx.company.update({
                where: { id: company.id },
                data: { code: companyCode, name: companyName, isActive: true },
            });
        }
        else {
            company = await tx.company.create({
                data: { name: companyName, code: companyCode, isActive: true },
            });
        }
        await tx.user.upsert({
            where: { email },
            update: {
                companyId: company.id,
                name: 'Kashvi Admin 2',
                passwordHash,
                role: 'ADMIN',
                isActive: true,
            },
            create: {
                companyId: company.id,
                email,
                name: 'Kashvi Admin 2',
                passwordHash,
                role: 'ADMIN',
                isActive: true,
            },
        });
    });
    console.log(`Bootstrap admin ready: ${email}`);
}
main()
    .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
})
    .finally(async () => {
    await db_1.prisma.$disconnect();
});
