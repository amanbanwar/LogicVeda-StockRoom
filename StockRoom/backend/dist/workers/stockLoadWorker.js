"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stockLoadWorker = exports.stockLoadQueue = exports.SAFE_UPLOAD_DIR = void 0;
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const XLSX = __importStar(require("xlsx"));
const node_path_1 = __importDefault(require("node:path"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_crypto_1 = __importDefault(require("node:crypto"));
const db_1 = require("../db");
// Securely resolved upload directory to block path-traversal attacks
exports.SAFE_UPLOAD_DIR = node_path_1.default.resolve(process.cwd(), 'uploads');
if (!node_fs_1.default.existsSync(exports.SAFE_UPLOAD_DIR)) {
    node_fs_1.default.mkdirSync(exports.SAFE_UPLOAD_DIR, { recursive: true });
}
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const QUEUE_NAME = 'kashvi-stock-load';
const redisConnection = new ioredis_1.default(REDIS_URL, {
    maxRetriesPerRequest: null,
});
exports.stockLoadQueue = new bullmq_1.Queue(QUEUE_NAME, {
    connection: redisConnection,
});
// Colour standardization map based on KASHVI_STOCK_DUMP_18NOV.xlsx inspection
const COLOUR_NORMALIZATION = {
    MEHROON: 'Maroon',
    MRN: 'Maroon',
    MAROON: 'Maroon',
    TEEL: 'Teal',
    TEAL: 'Teal',
    WINE: 'Wine',
    'OFF WHITE': 'Off White',
    OFFWHITE: 'Off White',
    'BABY PINK': 'Baby Pink',
};
const KNOWN_COLOURS = ['Baby Pink', 'Maroon', 'Wine', 'Teal', 'Mustard', 'Grey', 'Off White', 'Blue', 'Black', 'Red', 'Green', 'Yellow', 'Pink'];
const SITE_COLUMNS = ['S1', 'S2', 'S3', 'S4', 'S5', 'OUT', 'GDN'];
// Parses dd-mm-yy and dd/mm/yyyy date strings safely without throwing
function parseReceiptDate(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === '') {
        return { date: null, corrected: true };
    }
    const str = String(raw).trim();
    const match = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (!match)
        return { date: null, corrected: true };
    const day = Number(match[1]);
    const month = Number(match[2]) - 1;
    let year = Number(match[3]);
    if (year < 100)
        year += 2000;
    const parsed = new Date(Date.UTC(year, month, day));
    if (Number.isNaN(parsed.getTime()))
        return { date: null, corrected: true };
    return { date: parsed, corrected: str.includes('/') };
}
// Normalizes a single Excel row and tracks every automatic correction
function cleanExcelRow(row) {
    const notes = [];
    // 1. Normalize STYLE_CD (e.g., "top 3007" -> "TOP-3007", "KRT1042" -> "KRT-1042", "KRT-1042-XL" -> "KRT-1042")
    const originalStyle = String(row.STYLE_CD ?? '').trim();
    let styleCode = originalStyle.toUpperCase().replace(/\s+/g, '-');
    styleCode = styleCode.replace(/^([A-Z]+)(\d+)$/, '$1-$2');
    let extractedSize = '';
    const embeddedSizeMatch = styleCode.match(/^([A-Z]+-\d+)-(S|M|L|XL|XXL|2XL|FREE)$/);
    if (embeddedSizeMatch) {
        styleCode = embeddedSizeMatch[1];
        extractedSize = embeddedSizeMatch[2];
        notes.push(`Extracted size "${extractedSize}" from STYLE_CD`);
    }
    if (styleCode !== originalStyle) {
        notes.push(`Normalized STYLE_CD "${originalStyle}" -> "${styleCode}"`);
    }
    // 2. Normalize DESC
    const desc = String(row.DESC ?? '').trim() || styleCode;
    // 3. Normalize CLR (infer from DESC if blank, otherwise default to Assorted)
    const rawClr = String(row.CLR ?? '').trim();
    let colour = '';
    if (!rawClr) {
        const inferred = KNOWN_COLOURS.find((c) => desc.toLowerCase().includes(c.toLowerCase()));
        if (inferred) {
            colour = inferred;
            notes.push(`Inferred blank CLR "${inferred}" from DESC`);
        }
        else {
            colour = 'Assorted';
            notes.push('Blank CLR defaulted to "Assorted"');
        }
    }
    else {
        const upperClr = rawClr.toUpperCase();
        colour = COLOUR_NORMALIZATION[upperClr] || rawClr;
        if (colour !== rawClr) {
            notes.push(`Normalized CLR "${rawClr}" -> "${colour}"`);
        }
    }
    // 4. Normalize SZ (2XL -> XXL, F/S & Free Size -> Free, blank -> Free)
    const rawSz = (String(row.SZ ?? '').trim() || extractedSize).toUpperCase();
    let size = rawSz;
    if (!rawSz || rawSz === 'F/S' || rawSz === 'FREE SIZE' || rawSz === 'FREE') {
        size = 'Free';
        if (rawSz !== 'FREE')
            notes.push(`Normalized SZ "${rawSz || 'blank'}" -> "Free"`);
    }
    else if (rawSz === '2XL') {
        size = 'XXL';
        notes.push('Normalized SZ "2XL" -> "XXL"');
    }
    // 5. Normalize MRP ("1299/-" -> 1299, blank -> 0)
    const rawMrpStr = String(row.MRP ?? '').trim();
    const numericMrp = Number(rawMrpStr.replace(/[^0-9.]/g, ''));
    const mrp = Number.isFinite(numericMrp) && numericMrp >= 0 ? numericMrp : 0;
    if (!rawMrpStr || rawMrpStr.includes('/-') || mrp === 0) {
        notes.push(`Cleaned MRP "${rawMrpStr || 'blank'}" -> ${mrp}`);
    }
    // 6. Clean site quantities (clamp negative counts to 0)
    const siteQuantities = {};
    for (const siteCode of SITE_COLUMNS) {
        const rawVal = Number(row[siteCode] ?? 0);
        if (!Number.isFinite(rawVal) || rawVal < 0) {
            siteQuantities[siteCode] = 0;
            notes.push(`Clamped invalid/negative ${siteCode} (${row[siteCode]}) -> 0`);
        }
        else {
            siteQuantities[siteCode] = Math.trunc(rawVal);
        }
    }
    const season = String(row.SEASON ?? '').trim() || 'UNASSIGNED';
    const supplier = String(row.SUPP ?? '').trim() || 'UNKNOWN';
    const receiptDateInfo = parseReceiptDate(row.RCPT_DT);
    return {
        styleCode,
        desc,
        colour,
        size,
        mrp,
        season,
        supplier,
        siteQuantities,
        receiptDate: receiptDateInfo.date,
        notes,
    };
}
exports.stockLoadWorker = new bullmq_1.Worker(QUEUE_NAME, async (job) => {
    const { batchId, companyId, actorId, storedFileName, fileHash } = job.data;
    // Security check: prevent path traversal outside SAFE_UPLOAD_DIR
    const safeBase = node_path_1.default.basename(storedFileName);
    const fullPath = node_path_1.default.resolve(exports.SAFE_UPLOAD_DIR, safeBase);
    if (!fullPath.startsWith(exports.SAFE_UPLOAD_DIR) || !node_fs_1.default.existsSync(fullPath)) {
        throw new Error('Invalid or missing upload file path');
    }
    const actualFileHash = node_crypto_1.default.createHash('sha256').update(node_fs_1.default.readFileSync(fullPath)).digest('hex');
    if (actualFileHash !== fileHash) {
        throw new Error('Uploaded file integrity check failed');
    }
    await db_1.prisma.importBatch.update({
        where: { id: batchId },
        data: { status: 'PROCESSING' },
    });
    // Read workbook and log exact row count
    const workbook = XLSX.readFile(fullPath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { defval: null });
    console.log(`[StockLoadWorker] Job ${job.id} opened "${sheetName}" — total data rows: ${rows.length}`);
    // Preload company sites into memory map (S1..S5, OUT, GDN)
    const sites = await db_1.prisma.site.findMany({ where: { companyId } });
    const siteMap = new Map(sites.map((s) => [s.code.toUpperCase(), s]));
    let loadedCount = 0;
    let correctedCount = 0;
    let skippedCount = 0;
    for (let idx = 0; idx < rows.length; idx++) {
        const rowNumber = idx + 1;
        const rawRow = rows[idx];
        // Skip rows missing mandatory STYLE_CD
        if (!rawRow.STYLE_CD || String(rawRow.STYLE_CD).trim() === '') {
            skippedCount++;
            await db_1.prisma.importRowLog.upsert({
                where: { batchId_rowNumber: { batchId, rowNumber } },
                update: {
                    status: 'SKIPPED',
                    notes: 'Missing mandatory STYLE_CD',
                    errorMessage: null,
                },
                create: {
                    batchId,
                    rowNumber,
                    itemCode: null,
                    colour: null,
                    size: null,
                    status: 'SKIPPED',
                    notes: 'Missing mandatory STYLE_CD',
                },
            });
            continue;
        }
        const cleaned = cleanExcelRow(rawRow);
        const category = cleaned.styleCode.split('-')[0] || 'GENERAL';
        // Upsert Item (idempotent across repeated runs)
        const item = await db_1.prisma.item.upsert({
            where: { companyId_itemCode: { companyId, itemCode: cleaned.styleCode } },
            update: {},
            create: {
                companyId,
                itemCode: cleaned.styleCode,
                name: cleaned.desc,
                category,
                supplier: cleaned.supplier,
                season: cleaned.season,
                mrp: cleaned.mrp,
            },
        });
        // Upsert ItemVariant (idempotent across repeated runs)
        const variantCode = `${cleaned.styleCode}-${cleaned.colour.toUpperCase()}-${cleaned.size}`;
        const variant = await db_1.prisma.itemVariant.upsert({
            where: {
                itemId_colour_size: {
                    itemId: item.id,
                    colour: cleaned.colour,
                    size: cleaned.size,
                },
            },
            update: {},
            create: {
                itemId: item.id,
                colour: cleaned.colour,
                size: cleaned.size,
                variantCode,
            },
        });
        // Write idempotent OPENING movements per site so running twice never doubles stock
        for (const siteCode of SITE_COLUMNS) {
            const site = siteMap.get(siteCode);
            const qty = cleaned.siteQuantities[siteCode];
            if (!site || qty <= 0)
                continue;
            const importKey = `LOAD:${batchId}:ROW:${rowNumber}:SITE:${siteCode}`;
            await db_1.prisma.movement.upsert({
                where: { importKey },
                update: {}, // Already loaded on an earlier run — do nothing
                create: {
                    companyId,
                    siteId: site.id,
                    itemId: item.id,
                    variantId: variant.id,
                    quantity: qty,
                    movementType: 'OPENING',
                    reason: `Initial stock import row ${rowNumber}`,
                    actorId,
                    importKey,
                },
            });
        }
        const status = cleaned.notes.length > 0 ? 'LOADED_WITH_CORRECTION' : 'LOADED_AS_IS';
        if (status === 'LOADED_WITH_CORRECTION')
            correctedCount++;
        else
            loadedCount++;
        await db_1.prisma.importRowLog.upsert({
            where: { batchId_rowNumber: { batchId, rowNumber } },
            update: {
                itemCode: cleaned.styleCode,
                colour: cleaned.colour,
                size: cleaned.size,
                status,
                notes: cleaned.notes.join('; ') || 'Loaded cleanly',
                errorMessage: null,
            },
            create: {
                batchId,
                rowNumber,
                itemCode: cleaned.styleCode,
                colour: cleaned.colour,
                size: cleaned.size,
                status,
                notes: cleaned.notes.join('; ') || 'Loaded cleanly',
            },
        });
    }
    await db_1.prisma.importBatch.update({
        where: { id: batchId },
        data: {
            status: 'COMPLETED',
            totalRows: rows.length,
            processedRows: loadedCount + correctedCount + skippedCount,
            loadedRows: loadedCount + correctedCount,
            skippedRows: skippedCount,
            failedRows: 0,
        },
    });
    return { totalRows: rows.length, loadedCount, correctedCount, skippedCount };
}, { connection: redisConnection });
