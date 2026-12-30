"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const auth_1 = require("../middleware/auth");
const db_1 = require("../db");
const router = (0, express_1.Router)();
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET)
    throw new Error('JWT_SECRET is required');
const DEFAULT_DUE_BACK_DATE = new Date('2027-02-15T00:00:00Z');
const TRACKED_SITES = ['S1', 'S2', 'S3', 'S4', 'S5', 'OUT', 'GDN'];
function parseStockOwnership(value) {
    const normalized = String(value ?? 'OWNED').trim().toUpperCase();
    if (normalized === 'OWNED' || normalized === 'SALE_OR_RETURN')
        return normalized;
    throw new Error('stockOwnership must be OWNED or SALE_OR_RETURN');
}
function parseDueBackDate(value) {
    if (!value)
        return null;
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime()))
        throw new Error('dueBackDate must be a valid date');
    return date;
}
function validateSaleOrReturnFields(stockOwnership, supplierName, dueBackDate) {
    if (stockOwnership !== 'SALE_OR_RETURN') {
        return { supplierName: null, dueBackDate: null };
    }
    const supplier = typeof supplierName === 'string' ? supplierName.trim() : '';
    if (!supplier)
        throw new Error('supplierName is required for SALE_OR_RETURN stock');
    return {
        supplierName: supplier,
        dueBackDate: dueBackDate ?? DEFAULT_DUE_BACK_DATE,
    };
}
router.post('/auth/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }
    const user = await db_1.prisma.user.findUnique({
        where: { email },
        include: { company: { select: { name: true, isActive: true } } },
    });
    if (!user || !user.isActive || !user.company.isActive) {
        return res.status(401).json({ error: 'Invalid email or password' });
    }
    const passwordMatches = await bcryptjs_1.default.compare(password, user.passwordHash);
    if (!passwordMatches) {
        return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = jsonwebtoken_1.default.sign({ userId: user.id, companyId: user.companyId, role: user.role }, JWT_SECRET, { expiresIn: '8h' });
    return res.json({
        token,
        user: {
            id: user.id,
            name: user.name,
            role: user.role,
            company: user.company.name,
        },
    });
});
// GET /api/v1/catalog/products?q=&category=&tab=
router.get('/catalog/products', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const category = String(req.query.category ?? '').trim().toUpperCase();
    const tab = String(req.query.tab ?? 'all').trim().toLowerCase();
    const ownershipQuery = String(req.query.stockOwnership ?? 'OWNED').trim().toUpperCase();
    if (!['OWNED', 'SALE_OR_RETURN', 'ALL'].includes(ownershipQuery)) {
        return res.status(400).json({ error: 'stockOwnership must be OWNED, SALE_OR_RETURN, or ALL' });
    }
    const [items, movementSums] = await Promise.all([
        db_1.prisma.item.findMany({
            where: {
                companyId,
                ...(category && category !== 'ALL' ? { category } : {}),
            },
            include: { variants: true },
            orderBy: { createdAt: 'desc' },
            take: 100,
        }),
        db_1.prisma.movement.groupBy({
            by: ['itemId', 'siteId', 'stockOwnership'],
            where: {
                companyId,
                ...(ownershipQuery === 'ALL' ? {} : { stockOwnership: ownershipQuery }),
            },
            _sum: { quantity: true },
        }),
    ]);
    const sites = await db_1.prisma.site.findMany({
        where: { companyId },
        select: { id: true, code: true },
    });
    const siteIdToCode = new Map(sites.map((s) => [s.id, s.code.toUpperCase()]));
    // Aggregate movement sums into { [itemId]: { S1: number, ..., total: number } }
    const stockByItem = new Map();
    const saleOrReturnStockByItem = new Map();
    for (const row of movementSums) {
        const code = siteIdToCode.get(row.siteId);
        if (!code)
            continue;
        const target = row.stockOwnership === 'SALE_OR_RETURN' ? saleOrReturnStockByItem : stockByItem;
        const current = target.get(row.itemId) ?? {
            S1: 0,
            S2: 0,
            S3: 0,
            S4: 0,
            S5: 0,
            OUT: 0,
            GDN: 0,
            total: 0,
        };
        const qty = row._sum.quantity ?? 0;
        current[code] = (current[code] ?? 0) + qty;
        current.total += qty;
        target.set(row.itemId, current);
    }
    let products = items.map((item) => {
        const ownedBreakdown = stockByItem.get(item.id) ?? {
            S1: 0,
            S2: 0,
            S3: 0,
            S4: 0,
            S5: 0,
            OUT: 0,
            GDN: 0,
            total: 0,
        };
        const saleOrReturnBreakdown = saleOrReturnStockByItem.get(item.id) ?? {
            S1: 0, S2: 0, S3: 0, S4: 0, S5: 0, OUT: 0, GDN: 0, total: 0,
        };
        const siteBreakdown = ownershipQuery === 'SALE_OR_RETURN'
            ? saleOrReturnBreakdown
            : ownedBreakdown;
        const sizes = Array.from(new Set(item.variants.map((variant) => variant.size))).filter((size) => Boolean(size));
        const colours = Array.from(new Set(item.variants.map((variant) => variant.colour))).filter((colour) => Boolean(colour));
        return {
            id: item.id,
            styleCode: item.itemCode,
            name: item.name,
            category: item.category,
            season: item.season ?? 'Season-26',
            supplier: item.supplier ?? 'Kashvi Supplier',
            mrp: item.mrp,
            colours,
            sizes,
            siteBreakdown,
            ownedStock: ownedBreakdown,
            saleOrReturnStock: saleOrReturnBreakdown,
            totalStock: siteBreakdown.total,
        };
    });
    if (q) {
        products = products.filter((p) => p.styleCode.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q) ||
            p.supplier.toLowerCase().includes(q) ||
            p.colours.some((c) => c.toLowerCase().includes(q)));
    }
    if (tab === 'godown') {
        products.sort((a, b) => (b.siteBreakdown.GDN ?? 0) - (a.siteBreakdown.GDN ?? 0));
    }
    else if (tab === 'bestseller') {
        products.sort((a, b) => b.totalStock - a.totalStock);
    }
    return res.json({
        trackedSites: TRACKED_SITES,
        products,
    });
});
router.get('/stock', auth_1.authenticate, async (req, res) => {
    const productId = String(req.query.productId ?? '').trim();
    if (!productId) {
        return res.status(400).json({ error: 'productId is required' });
    }
    const companyId = req.user.companyId;
    const ownershipQuery = String(req.query.stockOwnership ?? 'OWNED').trim().toUpperCase();
    if (!['OWNED', 'SALE_OR_RETURN', 'ALL'].includes(ownershipQuery)) {
        return res.status(400).json({ error: 'stockOwnership must be OWNED, SALE_OR_RETURN, or ALL' });
    }
    const item = await db_1.prisma.item.findFirst({
        where: { id: productId, companyId },
        include: { variants: true },
    });
    if (!item) {
        return res.status(404).json({ error: 'Product not found' });
    }
    const [sites, movementSums] = await Promise.all([
        db_1.prisma.site.findMany({
            where: { companyId, isActive: true },
            select: { id: true, code: true, name: true },
            orderBy: { code: 'asc' },
        }),
        db_1.prisma.movement.groupBy({
            by: ['siteId', 'variantId', 'stockOwnership'],
            where: {
                companyId,
                itemId: item.id,
                ...(ownershipQuery === 'ALL' ? {} : { stockOwnership: ownershipQuery }),
            },
            _sum: { quantity: true },
        }),
    ]);
    const quantities = new Map(movementSums.map((movement) => [
        `${movement.siteId}:${movement.variantId ?? ''}:${movement.stockOwnership}`,
        movement._sum.quantity ?? 0,
    ]));
    return res.json({
        style: {
            id: item.id,
            styleCode: item.itemCode,
            name: item.name,
            category: item.category,
            mrp: item.mrp,
            imageUrl: '',
            variants: item.variants.map((variant) => ({
                id: variant.id,
                colour: variant.colour,
                size: variant.size,
            })),
            label: '',
            rating: '',
            reviews: 0,
            collection: 'Best Sellers',
        },
        sites,
        variants: item.variants.map((variant) => ({
            id: variant.id,
            colour: variant.colour,
            size: variant.size,
        })),
        balances: item.variants.flatMap((variant) => sites.map((site) => ({
            siteId: site.id,
            skuId: variant.id,
            onHand: ownershipQuery === 'ALL'
                ? (quantities.get(`${site.id}:${variant.id}:OWNED`) ?? 0)
                    + (quantities.get(`${site.id}:${variant.id}:SALE_OR_RETURN`) ?? 0)
                : quantities.get(`${site.id}:${variant.id}:${ownershipQuery}`) ?? 0,
            held: 0,
            available: ownershipQuery === 'ALL'
                ? (quantities.get(`${site.id}:${variant.id}:OWNED`) ?? 0)
                    + (quantities.get(`${site.id}:${variant.id}:SALE_OR_RETURN`) ?? 0)
                : quantities.get(`${site.id}:${variant.id}:${ownershipQuery}`) ?? 0,
            ownedAvailable: quantities.get(`${site.id}:${variant.id}:OWNED`) ?? 0,
            saleOrReturnAvailable: quantities.get(`${site.id}:${variant.id}:SALE_OR_RETURN`) ?? 0,
        }))),
    });
});
router.get('/sale-or-return/due-back', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const movements = await db_1.prisma.movement.findMany({
        where: {
            companyId,
            stockOwnership: 'SALE_OR_RETURN',
            supplierName: { not: null },
            dueBackDate: { not: null },
        },
        select: {
            itemId: true,
            variantId: true,
            quantity: true,
            movementType: true,
            supplierName: true,
            dueBackDate: true,
            item: { select: { itemCode: true, name: true } },
            variant: { select: { variantCode: true } },
        },
    });
    const grouped = new Map();
    for (const movement of movements) {
        const date = new Date(movement.dueBackDate).toISOString().slice(0, 10);
        const key = `${movement.supplierName}|${movement.itemId}|${movement.variantId ?? ''}|${date}`;
        const current = grouped.get(key) ?? {
            supplierName: movement.supplierName,
            itemId: movement.itemId,
            itemCode: movement.item.itemCode,
            itemName: movement.item.name,
            variantId: movement.variantId,
            variantCode: movement.variant?.variantCode ?? null,
            dueBackDate: date,
            receivedQty: 0,
            soldQty: 0,
            returnedQty: 0,
        };
        if (movement.quantity > 0)
            current.receivedQty += movement.quantity;
        if (movement.quantity < 0 && movement.movementType === 'SALE')
            current.soldQty += Math.abs(movement.quantity);
        if (movement.quantity < 0 && movement.movementType === 'RETURN_TO_SUPPLIER') {
            current.returnedQty += Math.abs(movement.quantity);
        }
        grouped.set(key, current);
    }
    const rows = Array.from(grouped.values())
        .map((row) => ({ ...row, dueBackQty: row.receivedQty - row.soldQty - row.returnedQty }))
        .filter((row) => row.dueBackQty > 0)
        .sort((a, b) => a.supplierName.localeCompare(b.supplierName)
        || a.dueBackDate.localeCompare(b.dueBackDate)
        || a.itemCode.localeCompare(b.itemCode));
    return res.json({ rows });
});
router.get('/sale-or-return/due-back.csv', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const movements = await db_1.prisma.movement.findMany({
        where: {
            companyId,
            stockOwnership: 'SALE_OR_RETURN',
            supplierName: { not: null },
            dueBackDate: { not: null },
        },
        select: {
            itemId: true,
            variantId: true,
            quantity: true,
            movementType: true,
            supplierName: true,
            dueBackDate: true,
            item: { select: { itemCode: true, name: true } },
            variant: { select: { variantCode: true } },
        },
    });
    const grouped = new Map();
    for (const movement of movements) {
        const date = new Date(movement.dueBackDate).toISOString().slice(0, 10);
        const key = `${movement.supplierName}|${movement.itemId}|${movement.variantId ?? ''}|${date}`;
        const current = grouped.get(key) ?? {
            supplierName: movement.supplierName,
            itemCode: movement.item.itemCode,
            itemName: movement.item.name,
            variantCode: movement.variant?.variantCode ?? '',
            dueBackDate: date,
            receivedQty: 0,
            soldQty: 0,
            returnedQty: 0,
        };
        if (movement.quantity > 0)
            current.receivedQty += movement.quantity;
        if (movement.quantity < 0 && movement.movementType === 'SALE')
            current.soldQty += Math.abs(movement.quantity);
        if (movement.quantity < 0 && movement.movementType === 'RETURN_TO_SUPPLIER') {
            current.returnedQty += Math.abs(movement.quantity);
        }
        grouped.set(key, current);
    }
    const rows = Array.from(grouped.values())
        .map((row) => ({ ...row, dueBackQty: row.receivedQty - row.soldQty - row.returnedQty }))
        .filter((row) => row.dueBackQty > 0);
    const csv = [
        'Supplier,Item Code,Item Name,Variant Code,Due Back Date,Received,Sold,Returned,Due Back',
        ...rows.map((row) => [row.supplierName, row.itemCode, row.itemName, row.variantCode, row.dueBackDate,
            row.receivedQty, row.soldQty, row.returnedQty, row.dueBackQty]
            .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sale-or-return-due-back.csv"');
    return res.send(csv);
});
// POST /api/v1/movements — Append-only movement creation (no PUT/PATCH/DELETE allowed)
router.post('/movements', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { siteId, itemId, variantId, quantity, movementType, reason, supplierName } = req.body ?? {};
    if (!siteId || !itemId || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity === 0) {
        return res.status(400).json({ error: 'siteId, itemId, and non-zero integer quantity are required' });
    }
    const allowedTypes = ['OPENING', 'RECEIPT', 'SALE', 'RETURN_TO_SUPPLIER', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT'];
    const normalizedType = String(movementType ?? 'ADJUSTMENT').toUpperCase();
    if (!allowedTypes.includes(normalizedType)) {
        return res.status(400).json({ error: `Invalid movementType. Allowed: ${allowedTypes.join(', ')}` });
    }
    let stockOwnership;
    let dueBackDate;
    let supplier;
    try {
        stockOwnership = parseStockOwnership(req.body?.stockOwnership);
        dueBackDate = parseDueBackDate(req.body?.dueBackDate);
        const validated = validateSaleOrReturnFields(stockOwnership, supplierName, dueBackDate);
        supplier = validated.supplierName;
        dueBackDate = validated.dueBackDate;
    }
    catch (error) {
        return res.status(400).json({ error: error.message });
    }
    if (stockOwnership === 'SALE_OR_RETURN'
        && ['SALE', 'RETURN_TO_SUPPLIER'].includes(normalizedType)
        && quantity >= 0) {
        return res.status(400).json({ error: 'SALE and RETURN_TO_SUPPLIER quantities must be negative' });
    }
    if (stockOwnership === 'SALE_OR_RETURN'
        && ['SALE', 'RETURN_TO_SUPPLIER'].includes(normalizedType)) {
        const available = await db_1.prisma.movement.aggregate({
            where: {
                companyId,
                siteId,
                itemId,
                ...(variantId ? { variantId } : {}),
                stockOwnership,
                supplierName: supplier,
                dueBackDate,
            },
            _sum: { quantity: true },
        });
        if ((available._sum.quantity ?? 0) < Math.abs(quantity)) {
            return res.status(409).json({
                error: 'Not enough sale-or-return stock for this supplier/date',
            });
        }
    }
    const movement = await db_1.prisma.movement.create({
        data: {
            companyId,
            siteId,
            itemId,
            variantId: variantId ?? null,
            quantity,
            movementType: normalizedType,
            stockOwnership,
            supplierName: supplier,
            dueBackDate,
            reason: reason ? String(reason).trim() : null,
            actorId,
        },
    });
    const io = req.app.get('io');
    if (io) {
        io.to(companyId).emit('stock:updated', {
            itemId: movement.itemId,
            siteId: movement.siteId,
            quantity: movement.quantity,
            movementType: movement.movementType,
            stockOwnership: movement.stockOwnership,
            createdAt: movement.createdAt,
        });
    }
    return res.status(201).json({ movement });
});
// POST /api/v1/transfers
router.post('/legacy/transfers', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { challanNo, vehicleNo, fromSiteId, toSiteId } = req.body ?? {};
    const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    if (!challanNo || !fromSiteId || !toSiteId || rawLines.length === 0) {
        return res.status(400).json({
            error: 'challanNo, fromSiteId, toSiteId, and at least one line are required',
        });
    }
    try {
        const transfer = await db_1.prisma.$transaction(async (tx) => {
            const [fromSite, toSite] = await Promise.all([
                tx.site.findFirst({ where: { id: fromSiteId, companyId } }),
                tx.site.findFirst({ where: { id: toSiteId, companyId } }),
            ]);
            if (!fromSite || !toSite) {
                const error = new Error('Transfer sites must belong to the company');
                error.statusCode = 400;
                throw error;
            }
            let actor = await tx.staffUser.findUnique({ where: { id: actorId } });
            if (!actor) {
                const authUser = await tx.user.findUnique({ where: { id: actorId }, select: { email: true } });
                if (authUser)
                    actor = await tx.staffUser.findUnique({ where: { email: authUser.email } });
            }
            if (!actor) {
                const error = new Error('Authenticated actor is not an auditable staff user');
                error.statusCode = 403;
                throw error;
            }
            const lines = [];
            for (const rawLine of rawLines) {
                const qty = rawLine.quantity ?? rawLine.qty ?? rawLine.dispatchedQty;
                if (!Number.isInteger(qty) || qty <= 0) {
                    const error = new Error('Each transfer line requires a positive integer quantity');
                    error.statusCode = 400;
                    throw error;
                }
                let itemId = typeof rawLine.itemId === 'string' ? rawLine.itemId : null;
                let variantId = typeof rawLine.variantId === 'string'
                    ? rawLine.variantId
                    : typeof rawLine.skuId === 'string'
                        ? rawLine.skuId
                        : null;
                if (!itemId && variantId) {
                    const variant = await tx.itemVariant.findFirst({
                        where: { id: variantId, item: { companyId } },
                        select: { id: true, itemId: true },
                    });
                    if (variant)
                        itemId = variant.itemId;
                }
                if (!itemId) {
                    const error = new Error('Each transfer line must reference a company item');
                    error.statusCode = 400;
                    throw error;
                }
                lines.push({
                    skuId: typeof rawLine.skuId === 'string' ? rawLine.skuId : null,
                    itemId,
                    variantId,
                    dispatchedQty: qty,
                    receivedQty: null,
                });
            }
            return tx.transfer.create({
                data: {
                    companyId,
                    challanNo: String(challanNo).trim(),
                    vehicleNo: vehicleNo ? String(vehicleNo).trim() : null,
                    fromSiteId,
                    toSiteId,
                    status: 'DRAFT',
                    lines: { create: lines },
                },
                include: { lines: true },
            });
        });
        return res.status(201).json({ transfer });
    }
    catch (error) {
        if (error?.statusCode)
            return res.status(error.statusCode).json({ error: error.message });
        if (error?.code === 'P2002')
            return res.status(409).json({ error: 'Challan number already exists' });
        console.error('Transfer create error:', error);
        return res.status(500).json({ error: 'Failed to create transfer' });
    }
});
async function resolveActor(tx, actorId) {
    let actor = await tx.staffUser.findUnique({ where: { id: actorId } });
    if (!actor) {
        const authUser = await tx.user.findUnique({ where: { id: actorId }, select: { email: true } });
        if (authUser)
            actor = await tx.staffUser.findUnique({ where: { email: authUser.email } });
    }
    return actor;
}
async function applyTransferStep(req, res, action) {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const transferId = String(req.params.transferId ?? '').trim();
    if (!transferId)
        return res.status(400).json({ error: 'transferId is required' });
    try {
        const movements = await db_1.prisma.$transaction(async (tx) => {
            const transfer = await tx.transfer.findFirst({
                where: { id: transferId, companyId },
                include: { lines: true },
            });
            if (!transfer) {
                const error = new Error('Transfer not found');
                error.statusCode = 404;
                throw error;
            }
            const requiredStatus = action === 'DISPATCH' ? 'DRAFT' : 'DISPATCHED';
            if (transfer.status !== requiredStatus) {
                const error = new Error(action === 'DISPATCH'
                    ? `Dispatch blocked: transfer is ${transfer.status}, expected DRAFT`
                    : `Receive blocked: transfer is ${transfer.status}, expected DISPATCHED`);
                error.statusCode = 409;
                throw error;
            }
            const updated = await tx.transfer.updateMany({
                where: { id: transfer.id, companyId, status: requiredStatus },
                data: { status: action === 'DISPATCH' ? 'DISPATCHED' : 'RECEIVED' },
            });
            if (updated.count !== 1) {
                const error = new Error('Transfer changed while processing');
                error.statusCode = 409;
                throw error;
            }
            const actor = await resolveActor(tx, actorId);
            if (!actor) {
                const error = new Error('Authenticated actor is not an auditable staff user');
                error.statusCode = 403;
                throw error;
            }
            const createdMovements = [];
            for (const line of transfer.lines) {
                let itemId = line.itemId;
                let variantId = line.variantId;
                if (!itemId && line.skuId) {
                    const variant = await tx.itemVariant.findFirst({
                        where: { id: line.skuId, item: { companyId } },
                        select: { id: true, itemId: true },
                    });
                    if (variant) {
                        itemId = variant.itemId;
                        variantId = variant.id;
                    }
                }
                if (!itemId) {
                    const error = new Error('Transfer line is not mapped to a company item');
                    error.statusCode = 400;
                    throw error;
                }
                const quantity = action === 'DISPATCH' ? -line.dispatchedQty : line.dispatchedQty;
                const movement = await tx.movement.create({
                    data: {
                        companyId,
                        siteId: action === 'DISPATCH' ? transfer.fromSiteId : transfer.toSiteId,
                        itemId,
                        variantId: variantId ?? null,
                        quantity,
                        movementType: action === 'DISPATCH' ? 'TRANSFER_OUT' : 'TRANSFER_IN',
                        reason: `${action === 'DISPATCH' ? 'Dispatch' : 'Receive'} transfer ${transfer.challanNo}`,
                        actorId: actor.id,
                    },
                });
                createdMovements.push(movement);
                await tx.transferLine.update({
                    where: { id: line.id },
                    data: action === 'DISPATCH'
                        ? { dispatchedQty: line.dispatchedQty }
                        : { receivedQty: line.dispatchedQty },
                });
            }
            return { transfer, movements: createdMovements };
        });
        const io = req.app.get('io');
        if (io) {
            for (const movement of movements.movements) {
                io.to(companyId).emit('stock:updated', {
                    itemId: movement.itemId,
                    siteId: movement.siteId,
                    quantity: movement.quantity,
                    movementType: movement.movementType,
                    createdAt: movement.createdAt,
                });
            }
        }
        return res.status(200).json({
            transferId,
            status: action === 'DISPATCH' ? 'DISPATCHED' : 'RECEIVED',
            movements: movements.movements,
        });
    }
    catch (error) {
        if (error?.statusCode)
            return res.status(error.statusCode).json({ error: error.message });
        console.error(`Transfer ${action.toLowerCase()} error:`, error);
        return res.status(500).json({ error: `Failed to ${action.toLowerCase()} transfer` });
    }
}
router.post('/legacy/transfers/:transferId/dispatch', auth_1.authenticate, (req, res) => applyTransferStep(req, res, 'DISPATCH'));
router.post('/legacy/transfers/:transferId/receive', auth_1.authenticate, (req, res) => applyTransferStep(req, res, 'RECEIVE'));
async function getStockInTransit(companyId, itemId) {
    const agg = await db_1.prisma.transfer.aggregate({
        where: {
            companyId,
            status: 'DISPATCHED',
            ...(itemId ? { itemId } : {}),
        },
        _sum: { quantity: true },
    });
    return agg._sum.quantity ?? 0;
}
// POST /api/v1/transfers — create a DRAFT transfer with no stock movement
router.post('/transfers', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { fromSiteId, toSiteId, itemId, variantId, quantity, notes, supplierName } = req.body ?? {};
    if (!fromSiteId || !toSiteId || !itemId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
            error: 'fromSiteId, toSiteId, itemId, and positive integer quantity are required',
        });
    }
    if (fromSiteId === toSiteId) {
        return res.status(400).json({ error: 'fromSiteId and toSiteId must be different' });
    }
    const [fromSite, toSite, item] = await Promise.all([
        db_1.prisma.site.findFirst({ where: { id: fromSiteId, companyId } }),
        db_1.prisma.site.findFirst({ where: { id: toSiteId, companyId } }),
        db_1.prisma.item.findFirst({ where: { id: itemId, companyId } }),
    ]);
    if (!fromSite || !toSite || !item) {
        return res.status(400).json({ error: 'Transfer sites and item must belong to the company' });
    }
    let stockOwnership;
    let dueBackDate;
    let supplier;
    try {
        stockOwnership = parseStockOwnership(req.body?.stockOwnership);
        dueBackDate = parseDueBackDate(req.body?.dueBackDate);
        const validated = validateSaleOrReturnFields(stockOwnership, supplierName, dueBackDate);
        supplier = validated.supplierName;
        dueBackDate = validated.dueBackDate;
    }
    catch (error) {
        return res.status(400).json({ error: error.message });
    }
    if (stockOwnership === 'SALE_OR_RETURN') {
        const available = await db_1.prisma.movement.aggregate({
            where: {
                companyId,
                siteId: fromSiteId,
                itemId,
                ...(variantId ? { variantId } : {}),
                stockOwnership,
                supplierName: supplier,
                dueBackDate,
            },
            _sum: { quantity: true },
        });
        if ((available._sum.quantity ?? 0) < quantity) {
            return res.status(409).json({
                error: 'Not enough sale-or-return stock at the source site for this supplier/date',
            });
        }
    }
    try {
        const transfer = await db_1.prisma.transfer.create({
            data: {
                companyId,
                fromSiteId,
                toSiteId,
                itemId,
                variantId: variantId ?? null,
                quantity,
                stockOwnership,
                supplierName: supplier,
                dueBackDate,
                status: 'DRAFT',
                notes: notes ? String(notes).trim() : null,
                createdById: actorId,
            },
        });
        return res.status(201).json({
            transfer,
            stockInTransit: await getStockInTransit(companyId, itemId),
        });
    }
    catch (error) {
        console.error('Transfer create error:', error);
        return res.status(500).json({ error: 'Failed to create transfer' });
    }
});
// POST /api/v1/transfers/:id/dispatch — DRAFT -> DISPATCHED
router.post('/transfers/:id/dispatch', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { id } = req.params;
    try {
        const result = await db_1.prisma.$transaction(async (tx) => {
            const transfer = await tx.transfer.findFirst({ where: { id, companyId } });
            if (!transfer)
                return { status: 404, error: 'Transfer not found' };
            if (transfer.status !== 'DRAFT') {
                return {
                    status: 409,
                    error: `Illegal state change: cannot dispatch a transfer in ${transfer.status} status`,
                };
            }
            const actor = await resolveActor(tx, actorId);
            if (!actor) {
                return { status: 403, error: 'Authenticated actor is not an auditable staff user' };
            }
            const updatedCount = await tx.transfer.updateMany({
                where: { id: transfer.id, companyId, status: 'DRAFT' },
                data: {
                    status: 'DISPATCHED',
                    dispatchedBy: actorId,
                    dispatchedAt: new Date(),
                },
            });
            if (updatedCount.count !== 1) {
                return { status: 409, error: 'Illegal state change: transfer is no longer DRAFT' };
            }
            const movement = await tx.movement.create({
                data: {
                    companyId,
                    siteId: transfer.fromSiteId,
                    itemId: transfer.itemId,
                    variantId: transfer.variantId,
                    quantity: -transfer.quantity,
                    movementType: 'TRANSFER_OUT',
                    stockOwnership: transfer.stockOwnership,
                    supplierName: transfer.supplierName,
                    dueBackDate: transfer.dueBackDate,
                    reason: `Transfer ${transfer.id} dispatched`,
                    actorId: actor.id,
                    idempotencyKey: `TRF:${transfer.id}:OUT`,
                },
            });
            const updated = await tx.transfer.findUnique({ where: { id: transfer.id } });
            const stockInTransit = await getStockInTransit(companyId, transfer.itemId);
            return { status: 200, transfer: updated, stockInTransit, movement };
        });
        if ('error' in result)
            return res.status(result.status).json({ error: result.error });
        const io = req.app.get('io');
        if (io) {
            io.to(companyId).emit('stock:updated', {
                itemId: result.transfer.itemId,
                siteId: result.transfer.fromSiteId,
                stockInTransit: result.stockInTransit,
                movementType: 'TRANSFER_OUT',
            });
        }
        return res.status(200).json({
            status: 200,
            transfer: result.transfer,
            stockInTransit: result.stockInTransit,
            movement: result.movement,
        });
    }
    catch (error) {
        if (error?.code === 'P2002') {
            return res.status(409).json({ error: 'Transfer dispatch already recorded' });
        }
        console.error('Transfer dispatch error:', error);
        return res.status(500).json({ error: 'Failed to dispatch transfer' });
    }
});
// POST /api/v1/transfers/:id/receive — DISPATCHED -> RECEIVED
router.post('/transfers/:id/receive', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { id } = req.params;
    try {
        const result = await db_1.prisma.$transaction(async (tx) => {
            const transfer = await tx.transfer.findFirst({ where: { id, companyId } });
            if (!transfer)
                return { status: 404, error: 'Transfer not found' };
            if (transfer.status !== 'DISPATCHED') {
                return {
                    status: 409,
                    error: `Illegal state change: cannot receive a transfer in ${transfer.status} status`,
                };
            }
            const actor = await resolveActor(tx, actorId);
            if (!actor) {
                return { status: 403, error: 'Authenticated actor is not an auditable staff user' };
            }
            const updatedCount = await tx.transfer.updateMany({
                where: { id: transfer.id, companyId, status: 'DISPATCHED' },
                data: {
                    status: 'RECEIVED',
                    receivedBy: actorId,
                    receivedAt: new Date(),
                },
            });
            if (updatedCount.count !== 1) {
                return { status: 409, error: 'Illegal state change: transfer is no longer DISPATCHED' };
            }
            const movement = await tx.movement.create({
                data: {
                    companyId,
                    siteId: transfer.toSiteId,
                    itemId: transfer.itemId,
                    variantId: transfer.variantId,
                    quantity: transfer.quantity,
                    movementType: 'TRANSFER_IN',
                    stockOwnership: transfer.stockOwnership,
                    supplierName: transfer.supplierName,
                    dueBackDate: transfer.dueBackDate,
                    reason: `Transfer ${transfer.id} received`,
                    actorId: actor.id,
                    idempotencyKey: `TRF:${transfer.id}:IN`,
                },
            });
            const updated = await tx.transfer.findUnique({ where: { id: transfer.id } });
            const stockInTransit = await getStockInTransit(companyId, transfer.itemId);
            return { status: 200, transfer: updated, stockInTransit, movement };
        });
        if ('error' in result)
            return res.status(result.status).json({ error: result.error });
        const io = req.app.get('io');
        if (io) {
            io.to(companyId).emit('stock:updated', {
                itemId: result.transfer.itemId,
                siteId: result.transfer.toSiteId,
                stockInTransit: result.stockInTransit,
                movementType: 'TRANSFER_IN',
            });
        }
        return res.status(200).json({
            status: 200,
            transfer: result.transfer,
            stockInTransit: result.stockInTransit,
            movement: result.movement,
        });
    }
    catch (error) {
        if (error?.code === 'P2002') {
            return res.status(409).json({ error: 'Transfer receive already recorded' });
        }
        console.error('Transfer receive error:', error);
        return res.status(500).json({ error: 'Failed to receive transfer' });
    }
});
// GET /api/v1/transfers
router.get('/transfers', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const [transfers, totalStockInTransit] = await Promise.all([
        db_1.prisma.transfer.findMany({
            where: { companyId },
            orderBy: { createdAt: 'desc' },
        }),
        getStockInTransit(companyId),
    ]);
    return res.json({ totalStockInTransit, transfers });
});
async function getSystemQty(companyId, siteId, itemId, variantId, stockOwnership = 'OWNED') {
    const agg = await db_1.prisma.movement.aggregate({
        where: {
            companyId,
            siteId,
            itemId,
            stockOwnership,
            ...(variantId ? { variantId } : {}),
        },
        _sum: { quantity: true },
    });
    return agg._sum.quantity ?? 0;
}
// POST /api/v1/counts
router.post('/counts', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { siteId, itemId, variantId, countedQty, notes, supplierName } = req.body ?? {};
    if (!siteId || !itemId || typeof countedQty !== 'number' || !Number.isInteger(countedQty) || countedQty < 0) {
        return res.status(400).json({
            error: 'siteId, itemId, and non-negative integer countedQty are required',
        });
    }
    let stockOwnership;
    let dueBackDate;
    let supplier;
    try {
        stockOwnership = parseStockOwnership(req.body?.stockOwnership);
        dueBackDate = parseDueBackDate(req.body?.dueBackDate);
        const validated = validateSaleOrReturnFields(stockOwnership, supplierName, dueBackDate);
        supplier = validated.supplierName;
        dueBackDate = validated.dueBackDate;
    }
    catch (error) {
        return res.status(400).json({ error: error.message });
    }
    try {
        const result = await db_1.prisma.$transaction(async (tx) => {
            const [site, item] = await Promise.all([
                tx.site.findFirst({ where: { id: siteId, companyId } }),
                tx.item.findFirst({ where: { id: itemId, companyId } }),
            ]);
            if (!site || !item) {
                const error = new Error('Count site and item must belong to the company');
                error.statusCode = 400;
                throw error;
            }
            const agg = await tx.movement.aggregate({
                where: {
                    companyId,
                    siteId,
                    itemId,
                    stockOwnership,
                    supplierName: supplier,
                    dueBackDate,
                    ...(variantId ? { variantId } : {}),
                },
                _sum: { quantity: true },
            });
            const systemQty = agg._sum.quantity ?? 0;
            const difference = countedQty - systemQty;
            const status = difference === 0 ? 'RECONCILED' : 'PENDING';
            const count = await tx.stockCount.create({
                data: {
                    companyId,
                    siteId,
                    itemId,
                    variantId: variantId ?? null,
                    countedQty,
                    systemQty,
                    difference,
                    stockOwnership,
                    supplierName: supplier,
                    dueBackDate,
                    status,
                    notes: notes ? String(notes).trim() : null,
                    countedById: actorId,
                },
            });
            return { count, movementCreated: false };
        });
        return res.status(201).json(result);
    }
    catch (error) {
        if (error?.statusCode)
            return res.status(error.statusCode).json({ error: error.message });
        console.error('Stock count create error:', error);
        return res.status(500).json({ error: 'Failed to record stock count' });
    }
});
// POST /api/v1/counts/:id/approve
router.post('/counts/:id/approve', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { id } = req.params;
    try {
        const result = await db_1.prisma.$transaction(async (tx) => {
            const count = await tx.stockCount.findFirst({ where: { id, companyId } });
            if (!count)
                return { status: 404, error: 'Stock count not found' };
            if (count.status !== 'PENDING') {
                return {
                    status: 409,
                    error: `Count cannot be approved from ${count.status} status`,
                };
            }
            if (count.difference === 0) {
                const reconciled = await tx.stockCount.update({
                    where: { id: count.id },
                    data: { status: 'RECONCILED', approvedById: actorId, approvedAt: new Date() },
                });
                return { status: 200, count: reconciled, movement: null };
            }
            const actor = await resolveActor(tx, actorId);
            if (!actor) {
                return { status: 403, error: 'Authenticated actor is not an auditable staff user' };
            }
            const approved = await tx.stockCount.updateMany({
                where: { id: count.id, companyId, status: 'PENDING' },
                data: {
                    status: 'APPROVED',
                    approvedById: actorId,
                    approvedAt: new Date(),
                },
            });
            if (approved.count !== 1) {
                return { status: 409, error: 'Stock count changed while approving' };
            }
            const movement = await tx.movement.create({
                data: {
                    companyId,
                    siteId: count.siteId,
                    itemId: count.itemId,
                    variantId: count.variantId,
                    quantity: count.difference,
                    movementType: 'ADJUSTMENT',
                    stockOwnership: count.stockOwnership,
                    supplierName: count.supplierName,
                    dueBackDate: count.dueBackDate,
                    reason: `Approved stock count ${count.id}`,
                    actorId: actor.id,
                    idempotencyKey: `CNT:${count.id}:ADJ`,
                },
            });
            const updatedCount = await tx.stockCount.findUnique({ where: { id: count.id } });
            return { status: 200, count: updatedCount, movement };
        });
        if ('error' in result)
            return res.status(result.status).json({ error: result.error });
        if (result.movement) {
            const io = req.app.get('io');
            if (io) {
                io.to(companyId).emit('stock:updated', {
                    itemId: result.movement.itemId,
                    siteId: result.movement.siteId,
                    quantity: result.movement.quantity,
                    movementType: 'ADJUSTMENT',
                });
            }
        }
        return res.status(200).json(result);
    }
    catch (error) {
        if (error?.code === 'P2002') {
            return res.status(409).json({ error: 'Stock count adjustment already recorded' });
        }
        console.error('Stock count approve error:', error);
        return res.status(500).json({ error: 'Failed to approve stock count' });
    }
});
// GET /api/v1/counts
router.get('/counts', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const counts = await db_1.prisma.stockCount.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
    });
    return res.json({ counts });
});
// POST /api/v1/purchase-orders/:poId/lines/:lineId/receive
// POST /api/v1/purchase-orders/:poId/receive (body may contain lineId)
router.post('/purchase-orders/:poId/lines/:lineId/receive', auth_1.authenticate, async (req, res) => receivePurchaseOrder(req, res));
router.post('/purchase-orders/:poId/receive', auth_1.authenticate, async (req, res) => receivePurchaseOrder(req, res));
async function receivePurchaseOrder(req, res) {
    const companyId = req.user.companyId;
    const authenticatedActorId = req.user.id;
    const poId = String(req.params.poId ?? '').trim();
    const lineId = String(req.params.lineId ?? req.body?.lineId ?? '').trim();
    const incomingQty = req.body?.quantity ?? req.body?.incomingQty ?? req.body?.qty;
    let stockOwnership;
    let requestedDueBackDate;
    try {
        stockOwnership = parseStockOwnership(req.body?.stockOwnership);
        requestedDueBackDate = parseDueBackDate(req.body?.dueBackDate);
    }
    catch (error) {
        return res.status(400).json({ error: error.message });
    }
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim()
        : null;
    if (!poId || !lineId) {
        return res.status(400).json({ error: 'poId and lineId are required' });
    }
    if (typeof incomingQty !== 'number' || !Number.isInteger(incomingQty) || incomingQty <= 0) {
        return res.status(400).json({ error: 'A positive integer receipt quantity is required' });
    }
    try {
        const result = await db_1.prisma.$transaction(async (tx) => {
            const scopedIdempotencyKey = idempotencyKey ? `${companyId}:${idempotencyKey}` : null;
            if (idempotencyKey) {
                const existing = await tx.movement.findUnique({
                    where: { idempotencyKey: scopedIdempotencyKey },
                });
                if (existing && existing.companyId === companyId) {
                    const line = await tx.purchaseOrderLine.findFirst({
                        where: { id: lineId, purchaseOrder: { id: poId, companyId } },
                        include: { purchaseOrder: true },
                    });
                    if (!line) {
                        const error = new Error('Purchase order line not found');
                        error.statusCode = 404;
                        throw error;
                    }
                    return {
                        movement: existing,
                        line,
                        status: line.purchaseOrder.status,
                        openQty: line.orderedQty - line.receivedQty,
                        idempotentReplay: true,
                    };
                }
            }
            const po = await tx.purchaseOrder.findFirst({
                where: { id: poId, companyId },
                include: { lines: true },
            });
            if (!po) {
                return { error: 'Purchase order not found', status: 404 };
            }
            const line = po.lines.find((candidate) => candidate.id === lineId);
            if (!line) {
                return { error: 'Purchase order line not found', status: 404 };
            }
            if (po.status === 'CANCELLED') {
                return { error: 'Cannot receive against a cancelled purchase order', status: 409 };
            }
            const supplierName = typeof req.body?.supplierName === 'string' && req.body.supplierName.trim()
                ? req.body.supplierName.trim()
                : po.supplierName;
            const validated = validateSaleOrReturnFields(stockOwnership, supplierName, requestedDueBackDate);
            if (line.receivedQty + incomingQty > line.orderedQty) {
                return {
                    error: `Over-receipt rejected: ${line.receivedQty + incomingQty} would exceed orderedQty ${line.orderedQty}`,
                    status: 409,
                };
            }
            // The conditional update prevents another concurrent receipt from bypassing the PO limit.
            const updated = await tx.purchaseOrderLine.updateMany({
                where: {
                    id: line.id,
                    purchaseOrderId: po.id,
                    receivedQty: { lte: line.orderedQty - incomingQty },
                },
                data: { receivedQty: { increment: incomingQty } },
            });
            if (updated.count !== 1) {
                const error = new Error('Purchase order line changed while receiving; please retry');
                error.statusCode = 409;
                throw error;
            }
            const itemId = line.itemId;
            const variantId = line.variantId ?? null;
            if (!itemId) {
                const error = new Error('Receipt SKU is not mapped to a company item');
                error.statusCode = 400;
                throw error;
            }
            let actor = await tx.staffUser.findUnique({ where: { id: authenticatedActorId } });
            if (!actor) {
                const authUser = await tx.user.findUnique({
                    where: { id: authenticatedActorId },
                    select: { email: true },
                });
                if (authUser) {
                    actor = await tx.staffUser.findUnique({ where: { email: authUser.email } });
                }
            }
            if (!actor) {
                const error = new Error('Authenticated actor is not an auditable staff user');
                error.statusCode = 403;
                throw error;
            }
            const movement = await tx.movement.create({
                data: {
                    companyId,
                    siteId: po.siteId,
                    itemId,
                    variantId: variantId ?? null,
                    quantity: incomingQty,
                    movementType: 'RECEIPT',
                    stockOwnership,
                    supplierName: validated.supplierName,
                    dueBackDate: validated.dueBackDate,
                    reason: req.body?.reason ? String(req.body.reason).trim() : `Receipt for PO ${po.poNumber}`,
                    actorId: actor.id,
                    ...(scopedIdempotencyKey ? { idempotencyKey: scopedIdempotencyKey } : {}),
                },
            });
            const nextLineReceivedQty = line.receivedQty + incomingQty;
            const nextLines = po.lines.map((candidate) => candidate.id === line.id
                ? { ...candidate, receivedQty: nextLineReceivedQty }
                : candidate);
            const nextStatus = nextLines.every((candidate) => candidate.receivedQty >= candidate.orderedQty)
                ? 'RECEIVED'
                : nextLines.some((candidate) => candidate.receivedQty > 0)
                    ? 'PARTIALLY_RECEIVED'
                    : 'OPEN';
            await tx.purchaseOrder.update({
                where: { id: po.id },
                data: { status: nextStatus },
            });
            return {
                movement,
                line: { ...line, receivedQty: nextLineReceivedQty },
                status: nextStatus,
                openQty: line.orderedQty - nextLineReceivedQty,
                idempotentReplay: false,
            };
        });
        if ('error' in result) {
            return res.status(result.status).json({ error: result.error });
        }
        const io = req.app.get('io');
        if (io) {
            io.to(companyId).emit('stock:updated', {
                itemId: result.movement.itemId,
                siteId: result.movement.siteId,
                quantity: result.movement.quantity,
                movementType: result.movement.movementType,
                createdAt: result.movement.createdAt,
            });
        }
        return res.status(200).json({
            status: 200,
            openQty: result.openQty,
            line: result.line,
            movement: result.movement,
        });
    }
    catch (error) {
        const statusCode = error?.statusCode;
        if (statusCode) {
            return res.status(statusCode).json({ error: error.message });
        }
        throw error;
    }
}
exports.default = router;
