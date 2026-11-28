"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { 
  CalendarCheck, 
  AlertTriangle, 
  IndianRupee, 
  Loader2, 
  ChevronRight
} from "lucide-react";
import { formatINR } from "@/lib/totals";

interface DashboardData {
  todayFollowUpsCount: number;
  lateFollowUpsCount: number;
  stageCounts: Record<string, { count: number; totalVal: number }>;
  advancePendingCount: number;
  advancePendingAmount: number;
  balancePendingAmount: number;
  readyToShipCount: number;
  recentOrders: {
    id: string;
    quotationNo: string;
    partyName: string;
    phone: string;
    city: string;
    grandTotal: number;
    paid: number;
    balance: number;
    stage: string;
    status: string;
    ownerName: string;
    updatedAt: string;
  }[];
}

interface StaffOption {
  id: string;
  name: string;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  const fetchDashboard = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedStaff) params.set("ownerId", selectedStaff);

      const res = await fetch(`/api/dashboard?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setData(json.data);
      }
    } catch (err) {
      console.error("Dashboard error:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedStaff]);

  useEffect(() => {
    fetchDashboard();

    // Check admin
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setIsAdmin(true);
          setStaffList(json.data);
        }
      })
      .catch(() => {});
  }, [fetchDashboard]);

  if (loading || !data) {
    return (
      <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
        <p className="text-sm text-slate-500">Dashboard metrics load ho rahe hain...</p>
      </div>
    );
  }

  const STAGES = [
    { key: "QUOTATION", label: "Quotation", color: "bg-slate-100 text-slate-800" },
    { key: "ADVANCE", label: "Advance", color: "bg-amber-100 text-amber-800" },
    { key: "MANUFACTURING", label: "Manufacturing", color: "bg-blue-100 text-blue-800" },
    { key: "SHIPPING", label: "Shipping", color: "bg-purple-100 text-purple-800" },
    { key: "DELIVERED", label: "Delivered", color: "bg-emerald-100 text-emerald-800" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner with Staff Filter for Admin */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manufacturing Dashboard</h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time pipeline: Follow-ups, order stages, collections aur pending balance.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Staff Filter:</span>
            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="">Sabhi Staff (Company Wide)</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Main Metric Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Aaj Ke Follow-ups */}
        <Link
          href="/followups"
          className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Aaj Ke Follow-ups</span>
            <CalendarCheck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono">
            {data.todayFollowUpsCount}
          </p>
          <span className="text-[11px] text-blue-600 font-medium block mt-1">
            Follow-ups list dekhein →
          </span>
        </Link>

        {/* Late Follow-ups */}
        <Link
          href="/followups"
          className={`p-5 rounded-2xl border shadow-sm hover:shadow-md transition ${
            data.lateFollowUpsCount > 0
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-white border-slate-200"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold mb-2">
            <span className={data.lateFollowUpsCount > 0 ? "text-red-700" : "text-slate-500"}>
              Late Follow-ups
            </span>
            <AlertTriangle
              className={`w-4 h-4 ${
                data.lateFollowUpsCount > 0 ? "text-red-600" : "text-slate-400"
              }`}
            />
          </div>
          <p className={`text-2xl font-bold font-mono ${data.lateFollowUpsCount > 0 ? "text-red-700" : "text-slate-900"}`}>
            {data.lateFollowUpsCount}
          </p>
          <span className={`text-[11px] font-medium block mt-1 ${data.lateFollowUpsCount > 0 ? "text-red-600" : "text-slate-400"}`}>
            {data.lateFollowUpsCount > 0 ? "Action required!" : "Sab on track hai ✓"}
          </span>
        </Link>

        {/* Advance Pending */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Advance Pending</span>
            <IndianRupee className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-bold text-amber-700 font-mono">
            {formatINR(data.advancePendingAmount)}
          </p>
          <span className="text-[11px] text-slate-400 block mt-1">
            {data.advancePendingCount} orders me advance baaki
          </span>
        </div>

        {/* Balance Pending */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold mb-2">
            <span>Total Balance Pending</span>
            <IndianRupee className="w-4 h-4 text-red-600" />
          </div>
          <p className="text-xl font-bold text-slate-900 font-mono">
            {formatINR(data.balancePendingAmount)}
          </p>
          <span className="text-[11px] text-slate-400 block mt-1">
            Open orders ki baaki payment
          </span>
        </div>
      </div>

      {/* 5 Stage Tiles (Clickable to filter /orders?stage=...) */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Orders By Stage (Click karein list dekhne ke liye)
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {STAGES.map((s) => {
            const stageData = data.stageCounts[s.key] || { count: 0, totalVal: 0 };

            return (
              <Link
                key={s.key}
                href={`/orders?stage=${s.key}`}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-blue-400 bg-slate-50/60 hover:bg-blue-50/40 transition group"
              >
                <span className="text-[11px] font-bold text-slate-500 uppercase block truncate">
                  {s.label}
                </span>
                <p className="text-xl font-extrabold text-slate-900 font-mono mt-1 group-hover:text-blue-600 transition">
                  {stageData.count}
                </p>
                <span className="text-[10px] text-slate-400 block font-mono truncate mt-0.5">
                  {formatINR(stageData.totalVal)}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recently Updated Orders (10) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Recently Updated Orders (10)</h3>
          <Link href="/orders" className="text-xs font-semibold text-blue-600 hover:underline">
            Sabhi Orders Dekhein →
          </Link>
        </div>

        {data.recentOrders.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">Koi order darj nahi hai.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Quotation No</th>
                  <th className="px-5 py-3">Party Name</th>
                  <th className="px-5 py-3">Grand Total</th>
                  <th className="px-5 py-3">Paid / Balance</th>
                  <th className="px-5 py-3">Stage</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/50">
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-mono font-bold text-blue-600 hover:underline block"
                      >
                        {o.quotationNo}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                      {o.partyName}
                      {o.city && <span className="text-xs font-normal text-slate-400"> ({o.city})</span>}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-bold text-slate-900">
                      {formatINR(o.grandTotal)}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span className="text-emerald-700 font-semibold">{formatINR(o.paid)}</span>
                      <span className="text-slate-400"> / </span>
                      <span className="text-red-600 font-semibold">{formatINR(o.balance)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-slate-100 text-slate-700">
                        {o.stage}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/orders/${o.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        <span>Open</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
