"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const node_path_1 = __importDefault(require("node:path"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_crypto_1 = __importDefault(require("node:crypto"));
const auth_1 = require("../middleware/auth");
const db_1 = require("../db");
const stockLoadWorker_1 = require("../workers/stockLoadWorker");
const router = (0, express_1.Router)();
// Secure Multer disk storage: random filename, .xlsx whitelist, 10MB max file size
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => cb(null, stockLoadWorker_1.SAFE_UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = node_path_1.default.extname(file.originalname).toLowerCase();
        cb(null, `${node_crypto_1.default.randomUUID()}${ext}`);
    },
});
const upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB limit
    fileFilter: (_req, file, cb) => {
        const ext = node_path_1.default.extname(file.originalname).toLowerCase();
        if (ext !== '.xlsx') {
            return cb(new Error('Only .xlsx Excel files are permitted'));
        }
        cb(null, true);
    },
});
// POST /api/v1/imports/stock — Upload Excel file and start background BullMQ load job
router.post('/stock', auth_1.authenticate, upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Please upload a valid .xlsx file under field "file"' });
    }
    const companyId = req.user.companyId;
    if (!['ADMIN', 'GODOWN_INCHARGE'].includes(req.user.role)) {
        node_fs_1.default.unlinkSync(req.file.path);
        return res.status(403).json({ error: 'Only administrators and godown staff can import stock' });
    }
    const staffUser = await db_1.prisma.staffUser.findFirst({
        where: {
            companyId,
            email: { equals: (await db_1.prisma.user.findUniqueOrThrow({ where: { id: req.user.id } })).email, mode: 'insensitive' },
            isActive: true,
        },
        include: { role: true },
    });
    if (!staffUser || !['ADMIN', 'GODOWN_INCHARGE'].includes(staffUser.role.code)) {
        node_fs_1.default.unlinkSync(req.file.path);
        return res.status(403).json({ error: 'An active matching staff account is required for stock imports' });
    }
    const fileHash = node_crypto_1.default.createHash('sha256').update(node_fs_1.default.readFileSync(req.file.path)).digest('hex');
    const existingBatch = await db_1.prisma.importBatch.findUnique({
        where: { companyId_fileHash: { companyId, fileHash } },
    });
    if (existingBatch) {
        node_fs_1.default.unlinkSync(req.file.path);
        return res.json({
            batchId: existingBatch.id,
            status: existingBatch.status,
            duplicate: true,
        });
    }
    try {
        const batch = await db_1.prisma.importBatch.create({
            data: {
                companyId,
                fileHash,
                originalFilename: req.file.originalname,
                status: 'QUEUED',
                actorId: staffUser.id,
            },
        });
        const job = await stockLoadWorker_1.stockLoadQueue.add('load-stock-dump', {
            batchId: batch.id,
            companyId,
            actorId: staffUser.id,
            storedFileName: req.file.filename,
            fileHash,
        });
        return res.status(202).json({
            batchId: batch.id,
            jobId: job.id,
            status: 'QUEUED',
            duplicate: false,
        });
    }
    catch (error) {
        node_fs_1.default.unlinkSync(req.file.path);
        throw error;
    }
});
router.get('/:batchId', auth_1.authenticate, async (req, res) => {
    const batchId = String(req.params.batchId);
    const batch = await db_1.prisma.importBatch.findFirst({
        where: { id: batchId, companyId: req.user.companyId },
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
router.get('/:batchId/report', auth_1.authenticate, async (req, res) => {
    const batchId = String(req.params.batchId);
    const companyId = req.user.companyId;
    const batch = await db_1.prisma.importBatch.findFirst({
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
exports.default = router;
