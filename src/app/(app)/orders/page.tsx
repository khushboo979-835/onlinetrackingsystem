"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { 
  FileSpreadsheet, 
  PlusCircle, 
  Search, 
  Phone, 
  Loader2, 
  ChevronRight, 
  Clock, 
  AlertTriangle,
  Download,
  Camera
} from "lucide-react";
import { formatINR, formatDateIST } from "@/lib/totals";

interface OrderListItem {
  id: string;
  quotationNo: string;
  invoiceNo?: string | null;
  quotationDate: string;
  customer: { id: string; name: string; phone: string; city: string } | null;
  owner: { id: string; name: string } | null;
  subtotal: number;
  grandTotal: number;
  totalPaid?: number;
  balance?: number;
  paymentStatus?: "PENDING" | "PARTIAL" | "PAID";
  stage: string;
  status: string;
  itemCount: number;
  nextFollowUpDate?: string;
  ageDays: number;
}

interface StaffOption {
  id: string;
  name: string;
}

const STAGES = [
  { key: "ALL", label: "All Stages" },
  { key: "QUOTATION", label: "Quotation" },
  { key: "ADVANCE", label: "Advance Pending" },
  { key: "MANUFACTURING", label: "Manufacturing" },
  { key: "SHIPPING", label: "Shipping" },
  { key: "DELIVERED", label: "Delivered" },
];

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStage, setSelectedStage] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("OPEN");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  const buildFilterQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (selectedStage !== "ALL") params.set("stage", selectedStage);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (paymentStatusFilter !== "ALL") params.set("paymentStatus", paymentStatusFilter);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);
    if (search.trim()) params.set("search", search.trim());
    if (selectedStaff) params.set("ownerId", selectedStaff);
    return params.toString();
  }, [selectedStage, statusFilter, paymentStatusFilter, fromDate, toDate, search, selectedStaff]);

  const fetchOrders = useCallback(async () => {
    try {
      setLoading(true);
      const qs = buildFilterQuery();
      const res = await fetch(`/api/orders?${qs}`);
      const json = await res.json();
      if (json.ok) {
        setOrders(json.data.orders);
      }
    } catch (err) {
      console.error("Failed to load orders:", err);
    } finally {
      setLoading(false);
    }
  }, [buildFilterQuery]);

  useEffect(() => {
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setIsAdmin(true);
          setStaffList(json.data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrders();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchOrders]);

  const getStageBadgeColor = (stage: string) => {
    switch (stage) {
      case "QUOTATION":
        return "bg-slate-100 text-slate-800 border-slate-200";
      case "ADVANCE":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "MANUFACTURING":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "SHIPPING":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "DELIVERED":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      default:
        return "bg-slate-100 text-slate-700";
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Orders &amp; Quotations</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manufacturing pipeline: Quotations, advance payments, production, and delivery tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/orders/scan"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs shadow-sm transition"
          >
            <Camera className="w-4 h-4" />
            <span>Scan PO / Doc</span>
          </Link>
          <a
            href={`/api/orders/export?${buildFilterQuery()}`}
            download
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Export CSV</span>
          </a>
          <Link
            href="/orders/new"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition active:scale-[0.98]"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create New Quotation</span>
          </Link>
        </div>
      </div>

      {/* Stage Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {STAGES.map((s) => (
          <button
            key={s.key}
            onClick={() => setSelectedStage(s.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
              selectedStage === s.key
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Quotation No (e.g. QT/2627/0001) or Party Name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 bg-slate-50/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="OPEN">Status: Open Orders</option>
            <option value="ALL">Status: All Orders</option>
            <option value="CANCELLED">Status: Cancelled</option>
            <option value="LOST">Status: Lost Deals</option>
          </select>

          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="ALL">Payment: All</option>
            <option value="PENDING">Payment: Pending</option>
            <option value="PARTIAL">Payment: Partial</option>
            <option value="PAID">Payment: Paid</option>
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From quotation date"
            className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To quotation date"
            className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />

          {isAdmin && (
            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Staff</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-blue-600" />
            <p className="text-sm">Loading orders...</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <FileSpreadsheet className="w-12 h-12 mx-auto text-slate-300 mb-2" />
            <p className="font-semibold text-slate-700">No Orders Found</p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              No orders matched the selected filters. Click the button above to create a new quotation.
            </p>
            <Link
              href="/orders/new"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Create New Quotation</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5">Quotation No</th>
                  <th className="px-5 py-3.5">Party (Customer)</th>
                  <th className="px-5 py-3.5">Grand Total</th>
                  <th className="px-5 py-3.5">Stage</th>
                  <th className="px-5 py-3.5">Stage Age</th>
                  <th className="px-5 py-3.5">Next Follow-up</th>
                  {isAdmin && <th className="px-5 py-3.5">Staff</th>}
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-5 py-4">
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-mono font-bold text-blue-600 hover:underline block"
                      >
                        {o.quotationNo}
                      </Link>
                      <span className="text-[11px] text-slate-400 block">
                        {formatDateIST(o.quotationDate)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      {o.customer ? (
                        <div>
                          <Link
                            href={`/customers/${o.customer.id}`}
                            className="font-semibold text-slate-900 hover:text-blue-600 block truncate max-w-[200px]"
                          >
                            {o.customer.name}
                          </Link>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{o.customer.phone}</span>
                            {o.customer.city && <span>• {o.customer.city}</span>}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Party Removed</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      <span className="font-bold text-slate-900 block">
                        {formatINR(o.grandTotal)}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] text-slate-400">
                          {o.itemCount} items
                        </span>
                        {o.paymentStatus && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              o.paymentStatus === "PAID"
                                ? "bg-emerald-100 text-emerald-700"
                                : o.paymentStatus === "PARTIAL"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-50 text-rose-600"
                            }`}
                          >
                            {o.paymentStatus}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStageBadgeColor(
                          o.stage
                        )}`}
                      >
                        {o.stage}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      {o.ageDays > 7 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-md border border-red-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                          <span>{o.ageDays} days (Overdue)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{o.ageDays} days</span>
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-xs">
                      {o.nextFollowUpDate ? (
                        <span className="font-medium text-slate-700">
                          {formatDateIST(o.nextFollowUpDate)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {isAdmin && (
                      <td className="px-5 py-4 text-xs font-medium text-slate-700">
                        {o.owner?.name || "—"}
                      </td>
                    )}

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/orders/${o.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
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
