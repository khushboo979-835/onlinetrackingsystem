import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { ScanLog } from "@/models/ScanLog";
import { getOrInitializeSettings } from "@/models/Settings";
import { getIstDayBounds } from "@/lib/totals";
import { getSessionUser, notFoundResponse, unauthorizedResponse } from "@/lib/session";

export const dynamic = "force-dynamic";

// GET /api/admin/reports - Staff-wise performance breakdown + Document Scan usage (Admin Only; staff get 404)
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    if (user.role !== "admin") return notFoundResponse("Page or resource not found");

    await connectDB();

    const { start: todayStart } = getIstDayBounds();

    const [allUsers, settings] = await Promise.all([
      User.find({}, "_id name email role isActive").sort({ role: 1, name: 1 }).lean(),
      getOrInitializeSettings(),
    ]);

    const staffUsers = allUsers.filter((u) => u.role === "staff");
    const staffIds = staffUsers.map((s) => s._id);

    const [orders, paymentsAgg, scanTotalsAgg, scanTodayAgg] = await Promise.all([
      Order.find({ ownerId: { $in: staffIds } }, "ownerId status grandTotal nextFollowUpDate stage").lean(),
      Payment.aggregate([
        { $match: { ownerId: { $in: staffIds } } },
        { $group: { _id: "$ownerId", totalCollected: { $sum: "$amount" } } },
      ]),
      ScanLog.aggregate([
        {
          $group: {
            _id: "$userId",
            totalScans: { $sum: { $cond: [{ $eq: ["$status", "SUCCESS"] }, 1, 0] } },
            failedScans: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
            totalTokens: { $sum: { $ifNull: ["$tokens.totalTokens", 0] } },
          },
        },
      ]),
      ScanLog.aggregate([
        { $match: { at: { $gte: todayStart }, status: "SUCCESS" } },
        { $group: { _id: "$userId", todayScans: { $sum: 1 } } },
      ]),
    ]);

    const collectedMap = new Map(paymentsAgg.map((p) => [p._id.toString(), p.totalCollected as number]));
    const scanTotalsMap = new Map(
      scanTotalsAgg.map((s) => [
        s._id.toString(),
        {
          totalScans: s.totalScans as number,
          failedScans: s.failedScans as number,
          totalTokens: s.totalTokens as number,
        },
      ])
    );
    const scanTodayMap = new Map(scanTodayAgg.map((s) => [s._id.toString(), s.todayScans as number]));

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

      const scanStat = scanTotalsMap.get(sId) || { totalScans: 0, failedScans: 0, totalTokens: 0 };
      const scansToday = scanTodayMap.get(sId) || 0;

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
        scansToday,
        scansTotal: scanStat.totalScans,
        failedScans: scanStat.failedScans,
        tokensUsed: scanStat.totalTokens,
      };
    });

    const scanUsage = allUsers.map((u) => {
      const uid = u._id.toString();
      const st = scanTotalsMap.get(uid) || { totalScans: 0, failedScans: 0, totalTokens: 0 };
      const todayScans = scanTodayMap.get(uid) || 0;
      return {
        userId: uid,
        name: u.name,
        role: u.role,
        scansToday: todayScans,
        dailyLimit: settings.scanDailyLimitPerUser || 30,
        scansTotal: st.totalScans,
        failedScans: st.failedScans,
        tokensUsed: st.totalTokens,
      };
    });

    const summary = {
      totalStaff: staffUsers.length,
      totalOrders: reports.reduce((sum, r) => sum + r.totalOrders, 0),
      totalPipelineValue: reports.reduce((sum, r) => sum + r.totalPipelineValue, 0),
      totalCollected: reports.reduce((sum, r) => sum + r.totalCollected, 0),
      totalPendingBalance: reports.reduce((sum, r) => sum + r.pendingBalance, 0),
      totalLateFollowUps: reports.reduce((sum, r) => sum + r.lateFollowUps, 0),
      totalScansToday: scanUsage.reduce((sum, s) => sum + s.scansToday, 0),
      totalScansAllTime: scanUsage.reduce((sum, s) => sum + s.scansTotal, 0),
      totalScanTokens: scanUsage.reduce((sum, s) => sum + s.tokensUsed, 0),
    };

    return NextResponse.json({
      ok: true,
      data: {
        reports,
        scanUsage,
        summary,
      },
    });
  } catch (error) {
    console.error("Error generating admin reports:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to generate reports" } },
      { status: 500 }
    );
  }
}
