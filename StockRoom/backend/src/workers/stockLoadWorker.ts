import { Queue, Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import * as XLSX from 'xlsx';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { prisma } from '../db';

// Securely resolved upload directory to block path-traversal attacks
export const SAFE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(SAFE_UPLOAD_DIR)) {
  fs.mkdirSync(SAFE_UPLOAD_DIR, { recursive: true });
}

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const QUEUE_NAME = 'kashvi-stock-load';

const redisConnection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

export interface StockLoadJobData {
  batchId: string;
  companyId: string;
  actorId: string;
  storedFileName: string; // Only basename allowed; resolved inside SAFE_UPLOAD_DIR
  fileHash: string;
}

export const stockLoadQueue = new Queue<StockLoadJobData>(QUEUE_NAME, {
  connection: redisConnection,
});

// Colour standardization map based on KASHVI_STOCK_DUMP_18NOV.xlsx inspection
const COLOUR_NORMALIZATION: Record<string, string> = {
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
const SITE_COLUMNS = ['S1', 'S2', 'S3', 'S4', 'S5', 'OUT', 'GDN'] as const;

// Parses dd-mm-yy and dd/mm/yyyy date strings safely without throwing
function parseReceiptDate(raw: unknown): { date: Date | null; corrected: boolean } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { date: null, corrected: true };
  }
  const str = String(raw).trim();
  const match = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (!match) return { date: null, corrected: true };

  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  let year = Number(match[3]);
  if (year < 100) year += 2000;

  const parsed = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(parsed.getTime())) return { date: null, corrected: true };
  return { date: parsed, corrected: str.includes('/') };
}

// Normalizes a single Excel row and tracks every automatic correction
function cleanExcelRow(row: Record<string, unknown>) {
  const notes: string[] = [];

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
    } else {
      colour = 'Assorted';
      notes.push('Blank CLR defaulted to "Assorted"');
    }
  } else {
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
    if (rawSz !== 'FREE') notes.push(`Normalized SZ "${rawSz || 'blank'}" -> "Free"`);
  } else if (rawSz === '2XL') {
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
  const siteQuantities: Record<string, number> = {};
  for (const siteCode of SITE_COLUMNS) {
    const rawVal = Number(row[siteCode] ?? 0);
    if (!Number.isFinite(rawVal) || rawVal < 0) {
      siteQuantities[siteCode] = 0;
      notes.push(`Clamped invalid/negative ${siteCode} (${row[siteCode]}) -> 0`);
    } else {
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

export const stockLoadWorker = new Worker<StockLoadJobData>(
  QUEUE_NAME,
  async (job: Job<StockLoadJobData>) => {
    const { batchId, companyId, actorId, storedFileName, fileHash } = job.data;

    // Security check: prevent path traversal outside SAFE_UPLOAD_DIR
    const safeBase = path.basename(storedFileName);
    const fullPath = path.resolve(SAFE_UPLOAD_DIR, safeBase);
    if (!fullPath.startsWith(SAFE_UPLOAD_DIR) || !fs.existsSync(fullPath)) {
      throw new Error('Invalid or missing upload file path');
    }

    const actualFileHash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
    if (actualFileHash !== fileHash) {
      throw new Error('Uploaded file integrity check failed');
    }

    await (prisma as any).importBatch.update({
      where: { id: batchId },
      data: { status: 'PROCESSING' },
    });

    // Read workbook and log exact row count
    const workbook = XLSX.readFile(fullPath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: null });

    console.log(`[StockLoadWorker] Job ${job.id} opened "${sheetName}" — total data rows: ${rows.length}`);

    await (prisma as any).importBatch.update({
      where: { id: batchId },
      data: { totalRows: rows.length, processedRows: 0, loadedRows: 0, skippedRows: 0, failedRows: 0, errorMessage: null },
    });

    // Preload company sites into memory map (S1..S5, OUT, GDN)
    const sites = await prisma.site.findMany({ where: { companyId } });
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
        await (prisma as any).importRowLog.upsert({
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
      const item = await (prisma as any).item.upsert({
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
      const variant = await (prisma as any).itemVariant.upsert({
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

      const status = cleaned.notes.length > 0 ? 'LOADED_WITH_CORRECTION' : 'LOADED_AS_IS';
      if (status === 'LOADED_WITH_CORRECTION') correctedCount++;
      else loadedCount++;

      // Write idempotent OPENING movements per site + row log in parallel
      const movementWrites = SITE_COLUMNS.map((siteCode) => {
        const site = siteMap.get(siteCode);
        const qty = cleaned.siteQuantities[siteCode];
        if (!site || qty <= 0) return null;

        const importKey = `LOAD:${batchId}:ROW:${rowNumber}:SITE:${siteCode}`;
        return (prisma as any).movement.upsert({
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
      }).filter((op): op is Promise<unknown> => op !== null);

      await Promise.all([
        ...movementWrites,
        (prisma as any).importRowLog.upsert({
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
        }),
      ]);

      // Update live batch progress every 10 rows (and at the end below)
      if (rowNumber % 10 === 0) {
        const processed = loadedCount + correctedCount + skippedCount;
        await (prisma as any).importBatch.update({
          where: { id: batchId },
          data: {
            processedRows: processed,
            loadedRows: loadedCount + correctedCount,
            skippedRows: skippedCount,
          },
        });
        console.log(`[StockLoadWorker] Batch ${batchId.slice(0, 8)} progress: ${processed}/${rows.length}`);
      }
    }

    await (prisma as any).importBatch.update({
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
  },
  { connection: redisConnection }
);

stockLoadWorker.on('failed', async (job, err) => {
  console.error(`[StockLoadWorker] Job ${job?.id ?? 'unknown'} failed:`, err);
  if (!job?.data?.batchId) return;
  try {
    await (prisma as any).importBatch.update({
      where: { id: job.data.batchId },
      data: {
        status: 'FAILED',
        errorMessage: err instanceof Error ? err.message : String(err),
      },
    });
  } catch (updateErr) {
    console.error('[StockLoadWorker] Failed to mark batch as FAILED:', updateErr);
  }
});