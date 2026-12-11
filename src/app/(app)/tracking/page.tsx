"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Truck,
  Search,
  AlertTriangle,
  Clock,
  Check,
  Phone,
  MessageSquare,
  ExternalLink,
  Loader2,
  UserCheck,
  Package,
} from "lucide-react";
import { formatDateIST } from "@/lib/totals";

interface TrackingItem {
  id: string;
  description: string;
  size: string;
  qty: number;
  unit: string;
  producedQty: number;
  readyQty: number;
  dispatchedQty: number;
  itemStatus: string;
}

interface TrackingOrder {
  id: string;
  quotationNo: string;
  invoiceNo: string | null;
  quotationDate: string;
  stage: "QUOTATION" | "ADVANCE" | "MANUFACTURING" | "SHIPPING" | "DELIVERED";
  stageDates: Record<string, string>;
  ageDays: number;
  isDelayed: boolean;
  customer: {
    id: string;
    name: string;
    phone: string;
    whatsapp: string;
    city: string;
    state: string;
  } | null;
  owner: { id: string; name: string } | null;
  manufacturing: { progressPercent: number };
  shipments: { total: number; delivered: number };
  items: TrackingItem[];
  lastUpdatedAt: string;
  lastUpdatedBy: string;
  lastAction: string;
}

interface StaffOption {
  id: string;
  name: string;
  role: string;
}

const STAGES: Array<{ key: TrackingOrder["stage"]; label: string }> = [
  { key: "QUOTATION", label: "Quotation" },
  { key: "ADVANCE", label: "Advance" },
  { key: "MANUFACTURING", label: "Mfg" },
  { key: "SHIPPING", label: "Shipping" },
  { key: "DELIVERED", label: "Delivered" },
];

export default function InternalTrackingPage() {
  const [orders, setOrders] = useState<TrackingOrder[]>([]);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState("");

  const fetchTracking = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (stageFilter !== "ALL") params.set("stage", stageFilter);
      if (delayedOnly) params.set("delayed", "true");
      if (ownerFilter) params.set("ownerId", ownerFilter);

      const res = await fetch(`/api/tracking?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to load tracking board");
      }
      setOrders(json.data.orders || []);
      if (Array.isArray(json.data.staffList)) {
        setStaffList(json.data.staffList);
      }
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [search, stageFilter, delayedOnly, ownerFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTracking();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchTracking]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-6 h-6 text-cyan-600" />
            <span>Live Order Tracking Board</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track party orders end-to-end: per-item manufacturing, ready quantity, dispatch progress, and delayed deals.
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search party name, phone, quotation no, or item..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setDelayedOnly(!delayedOnly)}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition ${
              delayedOnly
                ? "bg-red-600 border-red-600 text-white shadow-sm"
                : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Delayed (&gt;7d / Overdue)</span>
          </button>

          {staffList.length > 0 && (
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-slate-700"
            >
              <option value="">All Staff Users</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.role})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {["ALL", ...STAGES.map((s) => s.key)].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                stageFilter === st
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st === "ALL" ? "All Stages" : st}
            </button>
          ))}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Orders Cards */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
          <p className="text-xs text-slate-500 mt-2">Loading live order tracking...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400">
          <Package className="w-10 h-10 mx-auto mb-2 text-slate-300" />
          <p className="text-sm font-semibold text-slate-600">No matching open orders found</p>
          <p className="text-xs mt-1">Try clearing filters or search another party name.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((ord) => {
            const currentIdx = STAGES.findIndex((s) => s.key === ord.stage);

            return (
              <div
                key={ord.id}
                className={`bg-white rounded-2xl border shadow-sm p-4 sm:p-5 space-y-4 ${
                  ord.isDelayed ? "border-red-300 ring-1 ring-red-100" : "border-slate-200"
                }`}
              >
                {/* Card Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/orders/${ord.id}`}
                        className="font-mono font-bold text-sm text-blue-600 hover:underline"
                      >
                        {ord.quotationNo}
                      </Link>
                      {ord.invoiceNo && (
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {ord.invoiceNo}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                        {ord.stage} · {ord.ageDays}d
                      </span>
                      {ord.isDelayed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Delayed</span>
                        </span>
                      )}
                    </div>

                    {ord.customer ? (
                      <div className="mt-1">
                        <Link
                          href={`/customers/${ord.customer.id}`}
                          className="text-base font-bold text-slate-900 hover:text-blue-600 transition"
                        >
                          {ord.customer.name}
                        </Link>
                        {ord.customer.city && (
                          <span className="text-xs text-slate-500 ml-2">
                            {ord.customer.city}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm font-bold text-slate-700 mt-1">Unknown Party</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.customer?.phone && (
                      <a
                        href={`tel:+91${ord.customer.phone}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        <Phone className="w-3.5 h-3.5 text-blue-600" />
                        <span>Call</span>
                      </a>
                    )}
                    {ord.customer && (
                      <a
                        href={`https://wa.me/91${ord.customer.whatsapp || ord.customer.phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <Link
                      href={`/orders/${ord.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
                    >
                      <span>Open Order</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>

                {/* Compact 5-Step Stage Bar */}
                <div className="grid grid-cols-5 gap-1.5">
                  {STAGES.map((st, idx) => {
                    const isDone = idx < currentIdx || ord.stage === "DELIVERED";
                    const isCurrent = idx === currentIdx && ord.stage !== "DELIVERED";
                    const stDate = ord.stageDates?.[st.key.toLowerCase()];

                    return (
                      <div
                        key={st.key}
                        className={`p-2 rounded-xl border text-center ${
                          isDone
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : isCurrent
                            ? "bg-blue-50 border-blue-300 text-blue-800 font-bold"
                            : "bg-slate-50 border-slate-200 text-slate-400"
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-[11px] font-bold">
                          {isDone && <Check className="w-3 h-3 text-emerald-600" />}
                          <span className="truncate">{st.label}</span>
                        </div>
                        <span className="block text-[10px] font-mono mt-0.5 opacity-80">
                          {stDate ? formatDateIST(stDate) : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Per-Item Progress Bars */}
                <div className="space-y-2 pt-1">
                  {ord.items.map((it, idx) => {
                    const prodPct = it.qty > 0 ? Math.min(100, Math.round((it.producedQty / it.qty) * 100)) : 0;
                    const dispPct = it.qty > 0 ? Math.min(100, Math.round((it.dispatchedQty / it.qty) * 100)) : 0;

                    return (
                      <div
                        key={it.id || idx}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="font-semibold text-slate-900">
                            {it.description}
                            {it.size ? ` (${it.size})` : ""}
                          </span>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <span className="text-slate-600">
                              Ord: <strong>{it.qty} {it.unit}</strong>
                            </span>
                            <span className="text-blue-700">
                              Ready: <strong>{it.readyQty}</strong>
                            </span>
                            <span className="text-emerald-700">
                              Disp: <strong>{it.dispatchedQty}</strong>
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-sans font-bold text-slate-700">
                              {it.itemStatus === "IN_PRODUCTION"
                                ? `In production ${prodPct}%`
                                : it.itemStatus}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
                              <span>Production</span>
                              <span>{prodPct}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-600 rounded-full"
                                style={{ width: `${prodPct}%` }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] text-slate-500 mb-0.5">
                              <span>Dispatched</span>
                              <span>{dispPct}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${dispPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer Meta */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Updated {formatDateIST(ord.lastUpdatedAt)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                      <span>By {ord.lastUpdatedBy}</span>
                    </span>
                    {ord.owner && (
                      <span className="text-slate-400">Owner: {ord.owner.name}</span>
                    )}
                  </div>

                  <div>
                    Shipments: <strong>{ord.shipments.delivered}/{ord.shipments.total} delivered</strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
