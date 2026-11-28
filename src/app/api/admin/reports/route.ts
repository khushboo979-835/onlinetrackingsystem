import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { getSessionUser, notFoundResponse, unauthorizedResponse } from "@/lib/session";

export const dynamic = "force-dynamic";

// GET /api/admin/reports - Staff-wise performance breakdown (Admin Only; staff get 404)
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    if (user.role !== "admin") return notFoundResponse("Page ya resource nahi mila");

    await connectDB();

    const staffUsers = await User.find({ role: "staff" }, "_id name email isActive")
      .sort({ name: 1 })
      .lean();

    const staffIds = staffUsers.map((s) => s._id);

    // Fetch all open orders for staff
    const [orders, paymentsAgg] = await Promise.all([
      Order.find({ ownerId: { $in: staffIds } }, "ownerId status grandTotal nextFollowUpDate stage").lean(),
      Payment.aggregate([
        { $match: { ownerId: { $in: staffIds } } },
        { $group: { _id: "$ownerId", totalCollected: { $sum: "$amount" } } },
      ]),
    ]);

    const collectedMap = new Map(paymentsAgg.map((p) => [p._id.toString(), p.totalCollected]));

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

    const reports = staffUsers.map((staff) => {
      const sId = staff._id.toString();
      const staffOrders = orders.filter((o) => o.ownerId.toString() === sId);
      const openOrders = staffOrders.filter((o) => o.status === "OPEN");

      const totalPipelineValue = staffOrders.reduce((sum, o) => sum + o.grandTotal, 0);
      const totalCollected = collectedMap.get(sId) || 0;
      const pendingBalance = Math.max(0, totalPipelineValue - totalCollected);

      const lateFollowUps = openOrders.filter((o) => {
        if (!o.nextFollowUpDate) return false;
        return new Date(o.nextFollowUpDate) < todayStart;
      }).length;

      return {
        id: sId,
        name: staff.name,
        email: staff.email,
        isActive: staff.isActive,
        totalOrders: staffOrders.length,
        openOrdersCount: openOrders.length,
        totalPipelineValue,
        totalCollected,
        pendingBalance,
        lateFollowUps,
      };
    });

    const summary = {
      totalStaff: staffUsers.length,
      totalOrders: reports.reduce((sum, r) => sum + r.totalOrders, 0),
      totalPipelineValue: reports.reduce((sum, r) => sum + r.totalPipelineValue, 0),
      totalCollected: reports.reduce((sum, r) => sum + r.totalCollected, 0),
      totalPendingBalance: reports.reduce((sum, r) => sum + r.pendingBalance, 0),
      totalLateFollowUps: reports.reduce((sum, r) => sum + r.lateFollowUps, 0),
    };

    return NextResponse.json({
      ok: true,
      data: {
        reports,
        summary,
      },
    });
  } catch (error) {
    console.error("Error generating admin reports:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Reports generate nahi ho payi" } },
      { status: 500 }
    );
  }
}
