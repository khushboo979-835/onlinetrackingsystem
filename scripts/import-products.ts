import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import Product, { ProductCategory, ProductUnit } from "../src/models/Product";
import { User } from "../src/models/User";
import { recordStockMovement } from "../src/lib/stock";

const VALID_UNITS = new Set<ProductUnit>(["NOS", "KG", "MTR", "SET", "SQM"]);
const VALID_CATEGORIES = new Set<ProductCategory>(["FINISHED", "RAW"]);

interface ParsedCsvRow {
  lineNo: number;
  sku: string;
  name: string;
  size: string;
  hsn: string;
  unit: ProductUnit;
  category: ProductCategory;
  defaultRate: number;
  minStockLevel: number;
  openingStock: number;
  godownLocation: string;
  error: string | null;
}

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function parseCsvLines(csvContent: string): ParsedCsvRow[] {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seenSkus = new Set<string>();
  const rows: ParsedCsvRow[] = [];

  lines.forEach((line, idx) => {
    if (idx === 0 && line.toLowerCase().startsWith("sku,")) {
      return;
    }

    const parts = line.split(",").map((p) => p.trim());
    const sku = (parts[0] || "").toUpperCase();
    const name = parts[1] || "";
    const size = parts[2] || "";
    const hsn = parts[3] || "7308";
    const unitRaw = (parts[4] || "NOS").toUpperCase();
    const catRaw = (parts[5] || "FINISHED").toUpperCase();
    const rateNum = Number(parts[6] ?? "0");
    const minNum = Number(parts[7] ?? "0");
    const openingNum = Number(parts[8] ?? "0");
    const godownLocation = parts[9] || "";

    const errors: string[] = [];
    if (!sku) errors.push("SKU is required");
    if (!name || name.length < 2) errors.push("Product Name (min 2 chars) is required");
    if (sku && seenSkus.has(sku)) errors.push("Duplicate SKU inside CSV");
    if (sku) seenSkus.add(sku);
    if (!VALID_UNITS.has(unitRaw as ProductUnit)) errors.push(`Invalid unit "${unitRaw}"`);
    if (!VALID_CATEGORIES.has(catRaw as ProductCategory)) errors.push(`Invalid category "${catRaw}"`);
    if (Number.isNaN(rateNum) || rateNum < 0) errors.push("Invalid defaultRate");
    if (Number.isNaN(minNum) || minNum < 0) errors.push("Invalid minStockLevel");
    if (Number.isNaN(openingNum) || openingNum < 0) errors.push("Invalid openingStock");

    rows.push({
      lineNo: idx + 1,
      sku,
      name,
      size,
      hsn,
      unit: (VALID_UNITS.has(unitRaw as ProductUnit) ? unitRaw : "NOS") as ProductUnit,
      category: (VALID_CATEGORIES.has(catRaw as ProductCategory) ? catRaw : "FINISHED") as ProductCategory,
      defaultRate: Number.isNaN(rateNum) ? 0 : Math.max(0, rateNum),
      minStockLevel: Number.isNaN(minNum) ? 0 : Math.max(0, minNum),
      openingStock: Number.isNaN(openingNum) ? 0 : Math.max(0, openingNum),
      godownLocation,
      error: errors.length > 0 ? errors.join("; ") : null,
    });
  });

  return rows;
}

async function main() {
  const filePathArg = getArgValue("--file");
  const applyMode = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI;

  if (!filePathArg) {
    console.error("Usage: npx tsx scripts/import-products.ts --file <path/to/products.csv> [--apply]");
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), filePathArg);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`❌ CSV file not found: ${resolvedPath}`);
    process.exit(1);
  }

  if (!uri) {
    console.error("❌ MONGODB_URI is missing in environment variables.");
    process.exit(1);
  }

  const csvContent = fs.readFileSync(resolvedPath, "utf-8");
  const parsedRows = parseCsvLines(csvContent);

  if (parsedRows.length === 0) {
    console.error("❌ CSV file has no product rows.");
    process.exit(1);
  }

  console.log("=======================================================");
  console.log(
    applyMode
      ? "⚠️  RUNNING PRODUCT IMPORT IN --apply MODE (WRITING TO DATABASE)"
      : "🔍 RUNNING PRODUCT IMPORT IN --dry-run MODE (NO CHANGES WRITTEN)"
  );
  console.log("Format: SKU,Name,Size,HSN,Unit,Category,DefaultRate,MinStock,OpeningStock,Location");
  console.log("=======================================================\n");

  await mongoose.connect(uri);

  const adminUser = await User.findOne({ role: "admin", isActive: true }).select("_id email").lean();
  if (!adminUser) {
    console.error("❌ No active admin user found. Run scripts/seed-admin.ts first.");
    await mongoose.disconnect();
    process.exit(1);
  }

  let validCount = 0;
  let errorCount = 0;
  let importedCount = 0;
  let skippedExisting = 0;

  for (const row of parsedRows) {
    if (row.error) {
      errorCount++;
      console.log(`[Line ${row.lineNo}] ❌ ERROR (${row.sku || "NO-SKU"}): ${row.error}`);
      continue;
    }

    const existing = await Product.findOne({ sku: row.sku }).select("_id").lean();
    if (existing) {
      skippedExisting++;
      console.log(`[Line ${row.lineNo}] ⏭ SKIP (${row.sku}): SKU already exists`);
      continue;
    }

    validCount++;
    console.log(
      `[Line ${row.lineNo}] ✓ READY: ${row.sku} | ${row.name} | ${row.unit} | Rate ₹${row.defaultRate} | Opening ${row.openingStock}`
    );

    if (!applyMode) continue;

    const product = await Product.create({
      sku: row.sku,
      name: row.name,
      size: row.size,
      hsn: row.hsn,
      unit: row.unit,
      category: row.category,
      defaultRate: row.defaultRate,
      minStockLevel: row.minStockLevel,
      openingStock: row.openingStock,
      godownLocation: row.godownLocation,
      isActive: true,
    });

    if (row.openingStock > 0) {
      await recordStockMovement({
        productId: product._id,
        type: "OPENING",
        qty: row.openingStock,
        byUserId: adminUser._id,
        note: "Initial opening stock via CSV import script",
      });
    }

    importedCount++;
  }

  console.log("\n=======================================================");
  console.log(`Total CSV rows: ${parsedRows.length}`);
  console.log(`Valid new rows: ${validCount} | Invalid: ${errorCount} | Existing skipped: ${skippedExisting}`);
  if (applyMode) {
    console.log(`Imported products: ${importedCount}`);
  } else {
    console.log("Dry-run complete. Pass --apply to commit changes.");
  }
  console.log("=======================================================");

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Import script error:", err);
  process.exit(1);
});
