import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { authenticate, AuthRequest } from '../middleware/auth';
import { prisma } from '../db';
import { SAFE_UPLOAD_DIR, stockLoadQueue } from '../workers/stockLoadWorker';

const router = Router();

// Secure Multer disk storage: random filename, .xlsx whitelist, 10MB max file size
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, SAFE_UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB limit
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.xlsx') {
      return cb(new Error('Only .xlsx Excel files are permitted'));
    }
    cb(null, true);
  },
});

// POST /api/v1/imports/stock — Upload Excel file and start background BullMQ load job
router.post('/stock', authenticate, upload.single('file'), async (req: AuthRequest, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please upload a valid .xlsx file under field "file"' });
  }

  const companyId = req.user!.companyId;
  if (!['ADMIN', 'GODOWN_INCHARGE'].includes(req.user!.role)) {
    fs.unlinkSync(req.file.path);
    return res.status(403).json({ error: 'Only administrators and godown staff can import stock' });
  }

  const actorId = req.user!.id;

  const fileHash = crypto.createHash('sha256').update(fs.readFileSync(req.file.path)).digest('hex');
  const existingBatch = await (prisma as any).importBatch.findUnique({
    where: { companyId_fileHash: { companyId, fileHash } },
  });
  if (existingBatch) {
    fs.unlinkSync(req.file.path);
    return res.json({
      batchId: existingBatch.id,
      status: existingBatch.status,
      duplicate: true,
    });
  }

  try {
    const batch = await (prisma as any).importBatch.create({
      data: {
        companyId,
        fileHash,
        originalFilename: req.file.originalname,
        status: 'QUEUED',
        actorId,
      },
    });

    const job = await stockLoadQueue.add('load-stock-dump', {
      batchId: batch.id,
      companyId,
      actorId,
      storedFileName: req.file.filename,
      fileHash,
    });

    return res.status(202).json({
      batchId: batch.id,
      jobId: job.id,
      status: 'QUEUED',
      duplicate: false,
    });
  } catch (error) {
    fs.unlinkSync(req.file.path);
    throw error;
  }
});

router.get('/:batchId', authenticate, async (req: AuthRequest, res) => {
  const batchId = String(req.params.batchId);
  const batch = await (prisma as any).importBatch.findFirst({
    where: { id: batchId, companyId: req.user!.companyId },
    select: {
      id: true,
      originalFilename: true,
      status: true,
      totalRows: true,
      processedRows: true,
      loadedRows: true,
      skippedRows: true,
      failedRows: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!batch) {
    return res.status(404).json({ error: 'Import batch not found' });
  }
  return res.json(batch);
});

// GET /api/v1/imports/:batchId/report — View summary + every row marked loaded, corrected, or skipped
router.get('/:batchId/report', authenticate, async (req: AuthRequest, res) => {
  const batchId = String(req.params.batchId);
  const companyId = req.user!.companyId;

  const batch = await (prisma as any).importBatch.findFirst({
    where: { id: batchId, companyId },
    include: {
      rows: {
        orderBy: { rowNumber: 'asc' },
      },
    },
  });

  if (!batch) {
    return res.status(404).json({ error: 'Import batch not found' });
  }

  return res.json({
    batchId: batch.id,
    fileName: batch.originalFilename,
    status: batch.status,
    stockOwnership: 'OWNED',
    summary: {
      totalRows: batch.totalRows,
      processed: batch.processedRows,
      loaded: batch.loadedRows,
      skipped: batch.skippedRows,
      failed: batch.failedRows,
    },
    rows: batch.rows,
  });
});

export default router;