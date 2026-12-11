import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import "@/models/Customer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const q = searchParams.get("q")?.trim() || "";

    if (q.length < 2) {
      return NextResponse.json({
        ok: true,
        data: { parties: [], orders: [] },
      });
    }

    await connectDB();
    const scope = ownerScope(user);

    // Escape regex special chars
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");

    // Phone digits search (handles +91, 0-prefix, spaces, last 4-5 digits)
    const rawDigits = q.replace(/\D/g, "");
    const hasPlus91 = /^\s*\+91/.test(q) || (rawDigits.length === 12 && rawDigits.startsWith("91"));
    const phoneDigits =
      hasPlus91 && rawDigits.startsWith("91") && rawDigits.length >= 4
        ? rawDigits.slice(2)
        : rawDigits.length === 11 && rawDigits.startsWith("0")
        ? rawDigits.slice(1)
        : rawDigits;
    const phoneRegex = phoneDigits.length >= 2 ? new RegExp(phoneDigits) : regex;

    // Search Parties within ownerScope
    const partyFilter = {
      ...scope,
      $or: [
        { name: regex },
        { contactPerson: regex },
        { phone: phoneRegex },
        { whatsapp: phoneRegex },
        { gstin: regex },
        { city: regex },
      ],
    };

    // Search Orders within ownerScope (by quotationNo, invoiceNo, or item description)
    const orderFilter = {
      ...scope,
      $or: [
        { quotationNo: regex },
        { invoiceNo: regex },
        { "items.description": regex },
      ],
    };

    const [parties, orders] = await Promise.all([
      Customer.find(partyFilter, "name contactPerson phone city state gstin")
        .sort({ updatedAt: -1 })
        .limit(8)
        .lean(),
      Order.find(orderFilter, "quotationNo invoiceNo stage grandTotal items customerId")
        .populate("customerId", "name phone city")
        .sort({ updatedAt: -1 })
        .limit(8)
        .lean(),
    ]);

    const formattedParties = parties.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      contactPerson: p.contactPerson || "",
      phone: p.phone,
      city: p.city || "",
      state: p.state || "",
      gstin: p.gstin || "",
    }));

    const formattedOrders = orders.map((o) => {
      const cust = o.customerId as unknown as { name?: string; phone?: string; city?: string } | null;
      // Find matching item description if any
      const matchingItem = o.items.find((it) => regex.test(it.description));

      return {
        id: o._id.toString(),
        quotationNo: o.quotationNo,
        invoiceNo: o.invoiceNo || null,
        partyName: cust?.name || "—",
        stage: o.stage,
        grandTotal: o.grandTotal,
        matchingItem: matchingItem ? matchingItem.description : null,
      };
    });

    return NextResponse.json({
      ok: true,
      data: {
        parties: formattedParties,
        orders: formattedOrders,
      },
    });
  } catch (error) {
    console.error("Global search error:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Search failed" } },
      { status: 500 }
    );
  }
}
