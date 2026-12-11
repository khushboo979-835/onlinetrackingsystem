import { NextRequest, NextResponse } from "next/server";
import React from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { connectDB } from "@/lib/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { getProductsStockSummary } from "@/lib/stock";
import { getCompanyConfig } from "@/lib/pdf/companyConfig";
import { GodownReportDocument } from "@/lib/pdf/GodownReportTemplate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function escapeCsv(val: unknown): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

// GET /api/godown/report?format=pdf|csv
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const searchParams = req.nextUrl.searchParams;
    const format = (searchParams.get("format") || "pdf").toLowerCase();
    const category = searchParams.get("category") || "ALL";
    const search = searchParams.get("search") || "";
    const lowStockOnly = searchParams.get("lowStockOnly") === "true";

    await connectDB();

    const products = await getProductsStockSummary({
      category,
      search,
      lowStockOnly,
      activeOnly: true,
    });

    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      const headers = [
        "SKU",
        "Name",
        "Size",
        "HSN",
        "Category",
        "Location",
        "Unit",
        "MinStock",
        "OnHand",
        "Reserved",
        "Available",
        "LowStock",
        "DefaultRate",
      ];
      const rows = products.map((p) =>
        [
          escapeCsv(p.sku),
          escapeCsv(p.name),
          escapeCsv(p.size || ""),
          escapeCsv(p.hsn),
          escapeCsv(p.category),
          escapeCsv(p.godownLocation || ""),
          escapeCsv(p.unit),
          p.minStockLevel,
          p.onHand,
          p.reserved,
          p.available,
          p.isLowStock ? "YES" : "NO",
          p.defaultRate.toFixed(2),
        ].join(",")
      );

      return new NextResponse([headers.join(","), ...rows].join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="godown-stock-${dateStr}.csv"`,
        },
      });
    }

    const company = await getCompanyConfig();
    const filterLabel = lowStockOnly
      ? "Filter: Low Stock Only"
      : category !== "ALL"
      ? `Category: ${category}`
      : "All Active Items";

    const element = React.createElement(GodownReportDocument, {
      company,
      products,
      filterLabel,
    }) as React.ReactElement<DocumentProps>;

    const buffer = await renderToBuffer(element);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Godown_Stock_Report_${dateStr}.pdf"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (err) {
    console.error("[GODOWN_REPORT_GET]", err);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to generate godown report" } },
      { status: 500 }
    );
  }
}
