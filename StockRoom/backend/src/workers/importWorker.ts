import { Worker, Queue } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import * as XLSX from 'xlsx';
import IORedis from 'ioredis';

const prisma = new PrismaClient();
const connection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

export const importQueue = new Queue('stock-import', { connection });

// Color normalization dictionary per BRD Section 8
const COLOUR_MAP: Record<string, string> = {
  MEHROON: 'Maroon',
  MRN: 'Maroon',
  MAROON: 'Maroon',
  WINE: 'Wine',
  'OFF WHITE': 'Off White',
  OFFWHITE: 'Off White',
};

// Cleans style code and extracts embedded sizes like "KRT-1042-XL" -> style: "KRT-1042", size: "XL"
function normalizeRow(rawRow: any) {
  let rawCode = String(rawRow.STYLE_CD || '').trim().toUpperCase().replace(/\s+/g, '-');
  let rawSize = String(rawRow.SZ || '').trim().toUpperCase();
  const corrections: string[] = [];

  // Insert hyphen if missing between letters and numbers (e.g. KRT1042 -> KRT-1042)
  rawCode = rawCode.replace(/^([A-Z]+)(\d+)$/, '$1-$2');

  // Check if size is stuck onto the style code (e.g., KRT-1042-M)
  const suffixMatch = rawCode.match(/^([A-Z]+-\d+)-(S|M|L|XL|XXL|2XL|FREE)$/);
  if (suffixMatch) {
    rawCode = suffixMatch[1];
    if (!rawSize) rawSize = suffixMatch[2];
    corrections.push(`Extracted size ${rawSize} from STYLE_CD`);
  }

  // Standardize size labels
  if (rawSize === '2XL') {
    rawSize = 'XXL';
    corrections.push('Normalized size 2XL -> XXL');
  } else if (rawSize === 'F/S' || rawSize === 'FREE' || !rawSize) {
    rawSize = 'Free';
    corrections.push('Normalized size -> Free');
  }

  // Standardize colour names
  const rawColour = String(rawRow.CLR || '').trim().toUpperCase();
  const colour = COLOUR_MAP[rawColour] || (rawColour ? rawColour[0] + rawColour.slice(1).toLowerCase() : 'Assorted');
  if (!rawColour) corrections.push('Blank colour defaulted to Assorted');
  else if (COLOUR_MAP[rawColour] && COLOUR_MAP[rawColour].toUpperCase() !== rawColour) {
    corrections.push(`Normalized colour ${rawRow.CLR} -> ${colour}`);
  }

  // Clean MRP ("1299/-" -> 1299)
  const mrpClean = parseFloat(String(rawRow.MRP || '0').replace(/[^0-9.]/g, '')) || 0;
  if (String(rawRow.MRP || '').includes('/-')) {
    corrections.push('Stripped "/-" from MRP');
  }

  return { styleCode: rawCode, colour, size: rawSize, mrp: mrpClean, corrections };
}

// Background worker processing the Excel file
export const importWorker = new Worker(
  'stock-import',
  async (job) => {
    const { filePath, companyId, actorId, batchId } = job.data;
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    const sites = await prisma.site.findMany({ where: { companyId } });
    const siteByCode = Object.fromEntries(sites.map((s) => [s.code, s]));

    const report: any[] = [];
    const siteColumns = ['S1', 'S2', 'S3', 'S4', 'S5', 'OUT', 'GDN'];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2; // Excel 1-indexed + header

      if (!row.STYLE_CD) {
        report.push({ row: rowNum, status: 'LEFT_OUT', reason: 'Missing STYLE_CD' });
        continue;
      }

      const { styleCode, colour, size, mrp, corrections } = normalizeRow(row);

      // Upsert Style (Idempotent: running twice updates rather than duplicates)
      const style = await prisma.style.upsert({
        where: { companyId_styleCode: { companyId, styleCode } },
        update: {},
        create: {
          companyId,
          styleCode,
          name: String(row.DESC || styleCode).trim(),
          category: styleCode.split('-')[0] || 'GENERAL',
          supplier: String(row.SUPP || 'Unknown').trim(),
          season: String(row.SEASON || '2026').trim(),
          mrp,
          firstReceiptAt: new Date(),
        },
      });

      // Upsert SKU Variant
      const sku = await prisma.skuVariant.upsert({
        where: { styleId_colour_size: { styleId: style.id, colour, size } },
        update: {},
        create: {
          styleId: style.id,
          colour,
          size,
          skuCode: `${styleCode}-${colour.toUpperCase()}-${size}`,
        },
      });

      // Process quantities per site (S1..S5, OUT, GDN)
      for (const col of siteColumns) {
        const site = siteByCode[col];
        if (!site) continue;

        let qty = parseInt(String(row[col] || '0'), 10);
        if (isNaN(qty) || qty === 0) continue;

        if (qty < 0) {
          corrections.push(`Negative stock (${qty}) at ${col} clamped to 0`);
          continue;
        }

        // Idempotency key prevents duplicate movements if file is loaded twice (Acceptance #7)
        const refKey = `IMPORT-${batchId}-${rowNum}-${col}`;
        const existing = await prisma.stockMovement.findFirst({
          where: { companyId, referenceId: refKey },
        });

        if (!existing) {
          await prisma.stockMovement.create({
            data: {
              companyId,
              siteId: site.id,
              skuId: sku.id,
              quantity: qty,
              type: 'OPENING_LOAD',
              reason: 'Initial data migration',
              referenceId: refKey,
              actorId,
            },
          });
        }
      }

      report.push({
        row: rowNum,
        styleCode,
        colour,
        size,
        status: corrections.length > 0 ? 'LOADED_WITH_CORRECTION' : 'LOADED_AS_IS',
        notes: corrections.join('; '),
      });
    }

    return { totalRows: rows.length, report };
  },
  { connection }
);