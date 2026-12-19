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
const JWT_SECRET = process.env.JWT_SECRET || 'kashvi-stockroom-2026-secret';
const TRACKED_SITES = ['S1', 'S2', 'S3', 'S4', 'S5', 'OUT', 'GDN'];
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
            by: ['itemId', 'siteId'],
            where: { companyId },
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
    for (const row of movementSums) {
        const code = siteIdToCode.get(row.siteId);
        if (!code)
            continue;
        const current = stockByItem.get(row.itemId) ?? {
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
        stockByItem.set(row.itemId, current);
    }
    let products = items.map((item) => {
        const siteBreakdown = stockByItem.get(item.id) ?? {
            S1: 0,
            S2: 0,
            S3: 0,
            S4: 0,
            S5: 0,
            OUT: 0,
            GDN: 0,
            total: 0,
        };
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
            by: ['siteId', 'variantId'],
            where: { companyId, itemId: item.id },
            _sum: { quantity: true },
        }),
    ]);
    const quantities = new Map(movementSums.map((movement) => [
        `${movement.siteId}:${movement.variantId ?? ''}`,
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
            onHand: quantities.get(`${site.id}:${variant.id}`) ?? 0,
            held: 0,
            available: quantities.get(`${site.id}:${variant.id}`) ?? 0,
        }))),
    });
});
// POST /api/v1/movements — Append-only movement creation (no PUT/PATCH/DELETE allowed)
router.post('/movements', auth_1.authenticate, async (req, res) => {
    const companyId = req.user.companyId;
    const actorId = req.user.id;
    const { siteId, itemId, variantId, quantity, movementType, reason } = req.body ?? {};
    if (!siteId || !itemId || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity === 0) {
        return res.status(400).json({ error: 'siteId, itemId, and non-zero integer quantity are required' });
    }
    const allowedTypes = ['OPENING', 'RECEIPT', 'SALE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT'];
    const normalizedType = String(movementType ?? 'ADJUSTMENT').toUpperCase();
    if (!allowedTypes.includes(normalizedType)) {
        return res.status(400).json({ error: `Invalid movementType. Allowed: ${allowedTypes.join(', ')}` });
    }
    const movement = await db_1.prisma.movement.create({
        data: {
            companyId,
            siteId,
            itemId,
            variantId: variantId ?? null,
            quantity,
            movementType: normalizedType,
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
            createdAt: movement.createdAt,
        });
    }
    return res.status(201).json({ movement });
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
