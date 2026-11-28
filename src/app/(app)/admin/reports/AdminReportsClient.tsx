"use client";

import { useEffect, useState } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { formatINR } from "@/lib/totals";

interface StaffReport {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  totalOrders: number;
  openOrdersCount: number;
  totalPipelineValue: number;
  totalCollected: number;
  pendingBalance: number;
  lateFollowUps: number;
}

interface ReportSummary {
  totalStaff: number;
  totalOrders: number;
  totalPipelineValue: number;
  totalCollected: number;
  totalPendingBalance: number;
  totalLateFollowUps: number;
}

export default function AdminReportsClient() {
  const [reports, setReports] = useState<StaffReport[]>([]);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/reports")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setReports(json.data.reports);
          setSummary(json.data.summary);
        } else {
          setError(json.error?.message || "Failed to load reports");
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
        <p className="text-sm text-slate-500">Staff reports generate ho rahi hain...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-red-200 text-red-700 text-sm">
        <AlertCircle className="w-5 h-5 mb-2 text-red-500" />
        <p className="font-bold">Error loading reports: {error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff Performance Reports</h1>
          <p className="text-sm text-slate-500 mt-1">
            Staff-wise summary: Orders, total pipeline value, collection, pending hisab aur follow-ups.
          </p>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 block">Total Orders</span>
            <span className="text-2xl font-extrabold text-slate-900 font-mono mt-1 block">
              {summary.totalOrders}
            </span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 block">Total Pipeline Value</span>
            <span className="text-xl font-extrabold text-blue-600 font-mono mt-1 block">
              {formatINR(summary.totalPipelineValue)}
            </span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 block">Total Collected</span>
            <span className="text-xl font-extrabold text-emerald-600 font-mono mt-1 block">
              {formatINR(summary.totalCollected)}
            </span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 block">Pending Balance</span>
            <span className="text-xl font-extrabold text-red-600 font-mono mt-1 block">
              {formatINR(summary.totalPendingBalance)}
            </span>
          </div>
        </div>
      )}

      {/* Staff Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Staff-wise Breakdown</h3>
          <span className="text-xs text-slate-400 font-semibold">
            {reports.length} Staff Members
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Staff Member</th>
                <th className="px-5 py-3.5">Open Orders</th>
                <th className="px-5 py-3.5">Pipeline Value</th>
                <th className="px-5 py-3.5">Collected</th>
                <th className="px-5 py-3.5">Pending Balance</th>
                <th className="px-5 py-3.5">Late Follow-ups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.map((staff) => (
                <tr key={staff.id} className="hover:bg-slate-50/50">
                  <td className="px-5 py-4">
                    <span className="font-bold text-slate-900 block">{staff.name}</span>
                    <span className="text-xs text-slate-400 font-mono block">{staff.email}</span>
                  </td>
                  <td className="px-5 py-4 font-mono font-bold text-slate-800">
                    {staff.openOrdersCount} <span className="text-xs text-slate-400">/ {staff.totalOrders}</span>
                  </td>
                  <td className="px-5 py-4 font-mono font-bold text-slate-900">
                    {formatINR(staff.totalPipelineValue)}
                  </td>
                  <td className="px-5 py-4 font-mono font-bold text-emerald-600">
                    {formatINR(staff.totalCollected)}
                  </td>
                  <td className="px-5 py-4 font-mono font-bold text-red-600">
                    {formatINR(staff.pendingBalance)}
                  </td>
                  <td className="px-5 py-4">
                    {staff.lateFollowUps > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                        {staff.lateFollowUps} Late
                      </span>
                    ) : (
                      <span className="text-xs text-emerald-600 font-medium">0 (All On Time)</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {summary && (
              <tfoot className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                <tr>
                  <td className="px-5 py-3.5">Total Company Summary</td>
                  <td className="px-5 py-3.5 font-mono">{summary.totalOrders}</td>
                  <td className="px-5 py-3.5 font-mono">{formatINR(summary.totalPipelineValue)}</td>
                  <td className="px-5 py-3.5 font-mono text-emerald-700">{formatINR(summary.totalCollected)}</td>
                  <td className="px-5 py-3.5 font-mono text-red-600">{formatINR(summary.totalPendingBalance)}</td>
                  <td className="px-5 py-3.5 font-mono">{summary.totalLateFollowUps}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
