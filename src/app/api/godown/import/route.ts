import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import Product, { ProductUnit, ProductCategory } from "@/models/Product";
import { recordStockMovement } from "@/lib/stock";

interface ImportRow {
  sku: string;
  name: string;
  size?: string;
  hsn?: string;
  unit?: string;
  category?: string;
  defaultRate?: number;
  minStockLevel?: number;
  openingStock?: number;
  godownLocation?: string;
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Sirf admin CSV import kar sakte hain" },
        { status: 403 }
      );
    }

    const { rows } = (await req.json()) as { rows: ImportRow[] };
    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Kam se kam ek product row honi chahiye" },
        { status: 400 }
      );
    }

    await connectDB();

    let importedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    const validUnits: ProductUnit[] = ["NOS", "KG", "MTR", "SET", "SQM"];
    const validCategories: ProductCategory[] = ["FINISHED", "RAW"];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sku = (row.sku || "").toUpperCase().trim();
      const name = (row.name || "").trim();

      if (!sku || !name) {
        errors.push(`Row ${i + 1}: SKU aur Name zaroori hain`);
        skippedCount++;
        continue;
      }

      const existing = await Product.findOne({ sku });
      if (existing) {
        skippedCount++;
        continue; // Skip already existing SKUs
      }

      const unit = validUnits.includes(row.unit?.toUpperCase() as ProductUnit)
        ? (row.unit?.toUpperCase() as ProductUnit)
        : "NOS";

      const category = validCategories.includes(row.category?.toUpperCase() as ProductCategory)
        ? (row.category?.toUpperCase() as ProductCategory)
        : "FINISHED";

      const openingStock = Math.max(0, Number(row.openingStock) || 0);

      const product = new Product({
        sku,
        name,
        size: row.size?.trim(),
        hsn: row.hsn?.trim() || "7308",
        unit,
        category,
        defaultRate: Math.max(0, Number(row.defaultRate) || 0),
        minStockLevel: Math.max(0, Number(row.minStockLevel) || 0),
        openingStock,
        godownLocation: row.godownLocation?.trim(),
        isActive: true,
      });

      await product.save();
      importedCount++;

      if (openingStock > 0) {
        await recordStockMovement({
          productId: product._id,
          type: "OPENING",
          qty: openingStock,
          byUserId: session.user.id,
          note: "Imported via CSV",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      data: {
        imported: importedCount,
        skipped: skippedCount,
        errors,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to import products";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
