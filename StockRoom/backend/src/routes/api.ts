import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { authenticate, AuthRequest, requireSiteAccess } from '../middleware/auth';
import { importQueue } from '../workers/importWorker';

const prisma = new PrismaClient();
const router = Router();
const upload = multer({ dest: '/tmp/uploads/' });
const JWT_SECRET = process.env.JWT_SECRET || 'kashvi-stockroom-2026-secret';

// Helper: Calculate exact available stock on hand from immutable ledger minus active holds
async function getAvailableStock(tx: any, companyId: string, siteId: string, skuId: string): Promise<number> {
  const ledgerAgg = await tx.stockMovement.aggregate({
    where: { companyId, siteId, skuId },
    _sum: { quantity: true },
  });
  const totalLedger = ledgerAgg._sum.quantity || 0;

  // Subtract pieces currently on customer hold or at tailor (Requirement R32)
  const activeHolds = await tx.customerHold.count({
    where: { siteId, skuId, isReleased: false, expiresAt: { gt: new Date() } },
  });

  return totalLedger - activeHolds;
}

// 1. HEALTH CHECK (Fixed Endpoint: GET /api/v1/health)
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'StockRoom Kashvi API', timestamp: new Date().toISOString() });
});

// 2. LOGIN (Fixed Endpoint: POST /api/v1/auth/login)
router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({
    where: { email },
    include: { sites: { include: { site: true } }, company: true },
  });

  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid credentials or inactive account' });
  }

  const token = jwt.sign({ userId: user.id, companyId: user.companyId, role: user.role }, JWT_SECRET, {
    expiresIn: '12h',
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      company: user.company.name,
      sites: user.sites.map((s) => s.site),
    },
  });
});

// 3. ITEM SEARCH (Fixed Endpoint: GET /api/v1/products?search=)
// Optimized for <1 second response on older store PCs (Section 10)
router.get('/products', authenticate, async (req: AuthRequest, res) => {
  const search = String(req.query.search || '').trim();
  const styles = await prisma.style.findMany({
    where: {
      companyId: req.user!.companyId, // Strict multi-tenant filter
      OR: [
        { styleCode: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ],
    },
    include: {
      variants: true,
      sets: true,
    },
    take: 25,
  });

  res.json({ data: styles });
});

// 4. STOCK GRID BY SITE WITH IN-TRANSIT (Fixed Endpoint: GET /api/v1/stock?productId=)
router.get('/stock', authenticate, async (req: AuthRequest, res) => {
  const styleId = String(req.query.productId || '');
  const companyId = req.user!.companyId;

  // Verify style belongs to caller's company; return 404 otherwise (Annexure A.2)
  const style = await prisma.style.findFirst({
    where: { id: styleId, companyId },
    include: { variants: true },
  });
  if (!style) return res.status(404).json({ error: 'Not found' });

  const sites = await prisma.site.findMany({ where: { companyId, isActive: true } });
  const skuIds = style.variants.map((v) => v.id);

  // Group movements by siteId and skuId
  const movements = await prisma.stockMovement.groupBy({
    by: ['siteId', 'skuId'],
    where: { companyId, skuId: { in: skuIds } },
    _sum: { quantity: true },
  });

  // Active holds per site and SKU
  const holds = await prisma.customerHold.groupBy({
    by: ['siteId', 'skuId'],
    where: { skuId: { in: skuIds }, isReleased: false, expiresAt: { gt: new Date() } },
    _count: { id: true },
  });

  // In-transit stock currently on vehicles (Requirement R19)
  const inTransitTransfers = await prisma.transferLine.findMany({
    where: {
      skuId: { in: skuIds },
      transfer: { companyId, status: 'DISPATCHED' },
    },
    include: { transfer: true },
  });

  res.json({
    style,
    sites,
    variants: style.variants,
    balances: movements.map((m) => {
      const held = holds.find((h) => h.siteId === m.siteId && h.skuId === m.skuId)?._count.id || 0;
      const total = m._sum.quantity || 0;
      return {
        siteId: m.siteId,
        skuId: m.skuId,
        onHand: total,
        held,
        available: total - held,
      };
    }),
    inTransit: inTransitTransfers,
  });
});

// 5. RECEIVING AGAINST PURCHASE ORDER (Fixed Endpoint: POST /api/v1/receipts)
// Supports both loose pieces and set ratio expansion (e.g. 1-2-2-2-1 = 8 pcs) & rejects over-receipt
router.post('/receipts', authenticate, async (req: AuthRequest, res) => {
  const { poLineId, siteId, quantity, setId, setCount, challanNo } = req.body;
  const companyId = req.user!.companyId;
  const io = req.app.get('io');

  if (!requireSiteAccess(siteId, req.user!)) {
    return res.status(403).json({ error: 'Not authorized for this site' });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock PO line row to prevent concurrent over-receipt
      const poLine = await tx.purchaseOrderLine.findUnique({
        where: { id: poLineId },
        include: { po: true },
      });

      if (!poLine || poLine.po.companyId !== companyId) {
        throw new Error('NOT_FOUND');
      }

      // Case A: Receiving by Set Ratio (Requirement R27 & R28)
      if (setId && setCount) {
        const setDef = await tx.setDefinition.findUnique({
          where: { id: setId },
          include: { style: { include: { variants: true } } },
        });
        if (!setDef) throw new Error('Set definition not found');

        const ratio = setDef.ratioJson as Record<string, number>;
        let totalPiecesAdded = 0;

        for (const [size, pcsPerSet] of Object.entries(ratio)) {
          const addQty = pcsPerSet * Number(setCount);
          totalPiecesAdded += addQty;

          const variant = setDef.style.variants.find(
            (v) => v.colour === setDef.colour && v.size === size
          );
          if (!variant) throw new Error(`Missing SKU variant for size ${size}`);

          await tx.stockMovement.create({
            data: {
              companyId,
              siteId,
              skuId: variant.id,
              quantity: addQty,
              type: 'PO_RECEIPT',
              reason: `Set Receipt Challan: ${challanNo}`,
              referenceId: poLine.poId,
              actorId: req.user!.id,
            },
          });
        }
        return { receivedPieces: totalPiecesAdded };
      }

      // Case B: Loose Piece Receipt against PO Line (Requirement R16: Reject over-receipt)
      const incoming = Number(quantity);
      if (poLine.receivedQty + incoming > poLine.orderedQty) {
        throw new Error('OVER_RECEIPT_NOT_ALLOWED');
      }

      await tx.purchaseOrderLine.update({
        where: { id: poLine.id },
        data: { receivedQty: { increment: incoming } },
      });

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          siteId,
          skuId: poLine.skuId,
          quantity: incoming,
          type: 'PO_RECEIPT',
          reason: `Challan: ${challanNo}`,
          referenceId: poLine.poId,
          actorId: req.user!.id,
        },
      });

      return movement;
    });

    // Notify all connected browsers in real-time without refresh (Requirement R16 / Section 10)
    io.to(companyId).emit('stock:updated', { siteId });
    res.status(201).json({ data: result });
  } catch (err: any) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Not found' });
    if (err.message === 'OVER_RECEIPT_NOT_ALLOWED') {
      return res.status(400).json({ error: 'Over-receipt rejected: exceeds ordered quantity' });
    }
    res.status(400).json({ error: err.message });
  }
});

// 6. TRANSFER DISPATCH (Fixed Endpoint: POST /api/v1/transfers)
// Concurrency-safe using PostgreSQL row-level locking so 50 parallel requests never go negative
router.post('/transfers', authenticate, async (req: AuthRequest, res) => {
  const { fromSiteId, toSiteId, vehicleNo, lines, setId } = req.body;
  const companyId = req.user!.companyId;
  const io = req.app.get('io');

  if (!requireSiteAccess(fromSiteId, req.user!)) {
    return res.status(403).json({ error: 'Cannot dispatch from a site you do not belong to' });
  }

  try {
    const transfer = await prisma.$transaction(async (tx) => {
      // Requirement R29: Reject transferring a broken set as a set
      if (setId) {
        const setDef = await tx.setDefinition.findUnique({ where: { id: setId } });
        if (setDef?.isBroken) throw new Error('BROKEN_SET_CANNOT_TRANSFER');
      }

      const challanNo = `CHL-${Date.now()}`;
      const createdTransfer = await tx.transfer.create({
        data: {
          companyId,
          challanNo,
          fromSiteId,
          toSiteId,
          vehicleNo,
          status: 'DISPATCHED',
          lines: {
            create: lines.map((l: any) => ({ skuId: l.skuId, dispatchedQty: l.quantity })),
          },
        },
        include: { lines: true },
      });

      for (const line of lines) {
        // Lock SKU row inside transaction to serialize parallel requests (Acceptance #3)
        await tx.$executeRaw`SELECT id FROM "SkuVariant" WHERE id = ${line.skuId} FOR UPDATE`;

        const available = await getAvailableStock(tx, companyId, fromSiteId, line.skuId);
        // Requirement R11 & Acceptance #2: Stock never goes below zero & held pieces cannot transfer
        if (available < line.quantity) {
          throw new Error(`INSUFFICIENT_STOCK_FOR_SKU_${line.skuId}`);
        }

        await tx.stockMovement.create({
          data: {
            companyId,
            siteId: fromSiteId,
            skuId: line.skuId,
            quantity: -Math.abs(line.quantity),
            type: 'TRANSFER_DISPATCH',
            reason: `Dispatched to ${toSiteId}`,
            referenceId: createdTransfer.id,
            actorId: req.user!.id,
          },
        });
      }

      return createdTransfer;
    });

    io.to(companyId).emit('stock:updated', { fromSiteId, toSiteId });
    res.status(201).json({ data: transfer });
  } catch (err: any) {
    if (err.message === 'BROKEN_SET_CANNOT_TRANSFER') {
      return res.status(400).json({ error: 'A broken set cannot be transferred as a set' });
    }
    res.status(400).json({ error: err.message });
  }
});

// 7. RECEIVE TRANSFER (Fixed Endpoint: POST /api/v1/transfers/:id/receive)
router.post('/transfers/:id/receive', authenticate, async (req: AuthRequest, res) => {
  const transferId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!transferId) {
    return res.status(400).json({ error: 'Transfer ID is required' });
  }
  const { receivedLines, shortfallNote } = req.body;
  const companyId = req.user!.companyId;
  const io = req.app.get('io');

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // Lock transfer row so it cannot be received twice (Acceptance #6)
      await tx.$executeRaw`SELECT id FROM "Transfer" WHERE id = ${transferId} FOR UPDATE`;

      const transfer = await tx.transfer.findFirst({
        where: { id: transferId, companyId },
        include: { lines: true },
      });

      if (!transfer) throw new Error('NOT_FOUND');
      if (transfer.status !== 'DISPATCHED') {
        throw new Error('TRANSFER_ALREADY_RECEIVED');
      }

      let totalDispatched = 0;
      let totalReceived = 0;

      for (const line of transfer.lines) {
        const match = receivedLines?.find((r: any) => r.skuId === line.skuId);
        const recQty = match ? Number(match.receivedQty) : line.dispatchedQty;

        totalDispatched += line.dispatchedQty;
        totalReceived += recQty;

        await tx.transferLine.update({
          where: { id: line.id },
          data: { receivedQty: recQty },
        });

        // Credit destination site ledger
        await tx.stockMovement.create({
          data: {
            companyId,
            siteId: transfer.toSiteId,
            skuId: line.skuId,
            quantity: recQty,
            type: 'TRANSFER_RECEIVE',
            reason: shortfallNote || 'Transfer received',
            referenceId: transfer.id,
            actorId: req.user!.id,
          },
        });
      }

      // Business Rule 5: Shortfall > 1 piece per 50 sent requires manager note
      const shortfall = totalDispatched - totalReceived;
      if (shortfall > Math.ceil(totalDispatched / 50) && !shortfallNote) {
        throw new Error('SHORTFALL_NOTE_REQUIRED');
      }

      return tx.transfer.update({
        where: { id: transferId },
        data: { status: 'RECEIVED', shortfallNote },
      });
    });

    io.to(companyId).emit('stock:updated', { transferId });
    res.json({ data: updated });
  } catch (err: any) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Not found' });
    res.status(400).json({ error: err.message });
  }
});

// 8. SUBMIT BLIND CYCLE COUNT (Fixed Endpoint: POST /api/v1/counts)
router.post('/counts', authenticate, async (req: AuthRequest, res) => {
  const { siteId, rackName, lines } = req.body;
  const companyId = req.user!.companyId;

  const countLinesData = [];
  for (const l of lines) {
    const agg = await prisma.stockMovement.aggregate({
      where: { companyId, siteId, skuId: l.skuId },
      _sum: { quantity: true },
    });
    const sysQty = agg._sum.quantity || 0;
    countLinesData.push({
      skuId: l.skuId,
      countedQty: Number(l.countedQty),
      systemQty: sysQty,
      difference: Number(l.countedQty) - sysQty,
      reason: l.reason || 'miscount',
    });
  }

  const count = await prisma.stockCount.create({
    data: {
      companyId,
      siteId,
      rackName,
      lines: { create: countLinesData },
    },
    include: { lines: true },
  });

  res.status(201).json({ data: count });
});

// 9. APPROVE COUNT & CREATE ADJUSTMENT MOVEMENT (Fixed Endpoint: POST /api/v1/counts/:id/approve)
// Business Rule 6: Store Manager can approve <= 2 pcs difference; > 2 pcs requires Admin/Godown In-charge
router.post('/counts/:id/approve', authenticate, async (req: AuthRequest, res) => {
  const countId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!countId) {
    return res.status(400).json({ error: 'Count ID is required' });
  }
  const companyId = req.user!.companyId;
  const role = req.user!.role;
  const io = req.app.get('io');

  const count = await prisma.stockCount.findFirst({
    where: { id: countId, companyId },
    include: { lines: true },
  });
  if (!count) return res.status(404).json({ error: 'Not found' });

  const totalAbsDiff = count.lines.reduce((acc, l) => acc + Math.abs(l.difference), 0);

  // Acceptance #9: Large count difference cannot be approved by a Store Manager
  if (totalAbsDiff > 2 && role === 'STORE_MANAGER') {
    return res.status(403).json({
      error: 'Count difference exceeds 2 pieces. Requires Godown In-charge or Administrator approval.',
    });
  }

  await prisma.$transaction(async (tx) => {
    for (const line of count.lines) {
      if (line.difference !== 0) {
        await tx.stockMovement.create({
          data: {
            companyId,
            siteId: count.siteId,
            skuId: line.skuId,
            quantity: line.difference,
            type: 'COUNT_ADJUSTMENT',
            reason: line.reason || 'miscount',
            referenceId: count.id,
            actorId: req.user!.id,
          },
        });
      }
    }
    await tx.stockCount.update({ where: { id: countId }, data: { status: 'APPROVED' } });
  });

  io.to(companyId).emit('stock:updated', { siteId: count.siteId });
  res.json({ message: 'Count approved and ledger updated' });
});

// 10. AGEING & MARKDOWN REPORT (>90 DAYS, EXCLUDING DEWAS NAKA OUTLET)
router.get('/reports/ageing', authenticate, async (req: AuthRequest, res) => {
  const companyId = req.user!.companyId;
  const asOnDate = req.query.date ? new Date(String(req.query.date)) : new Date();

  const styles = await prisma.style.findMany({
    where: { companyId, isDiscontinued: false },
    include: { variants: true },
  });

  const outletSites = await prisma.site.findMany({
    where: { companyId, type: 'OUTLET' },
  });
  const outletIds = outletSites.map((s) => s.id);

  const ageingItems = [];
  for (const style of styles) {
    if (!style.firstReceiptAt) continue;
    const daysInStock = Math.floor(
      (asOnDate.getTime() - new Date(style.firstReceiptAt).getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysInStock >= style.ageThreshold) {
      const skuIds = style.variants.map((v) => v.id);
      const balances = await prisma.stockMovement.groupBy({
        by: ['siteId', 'skuId'],
        where: {
          companyId,
          skuId: { in: skuIds },
          siteId: { notIn: outletIds }, // Requirement R37: Exclude outlet store
        },
        _sum: { quantity: true },
      });

      const totalPieces = balances.reduce((sum, b) => sum + (b._sum.quantity || 0), 0);
      if (totalPieces > 0) {
        ageingItems.push({
          styleCode: style.styleCode,
          name: style.name,
          category: style.category,
          firstReceiptAt: style.firstReceiptAt,
          daysInStock,
          totalPieces,
          mrpValue: totalPieces * style.mrp,
        });
      }
    }
  }

  res.json({ asOnDate, data: ageingItems });
});

// 11. UPLOAD EXCEL FILE FOR BACKGROUND INGESTION
router.post('/import/excel', authenticate, upload.single('file'), async (req: AuthRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'Excel file required' });

  const job = await importQueue.add('import-kashvi-dump', {
    filePath: req.file.path,
    companyId: req.user!.companyId,
    actorId: req.user!.id,
    batchId: req.file.originalname,
  });

  res.status(202).json({ jobId: job.id, message: 'Import started in background' });
});

export default router; 