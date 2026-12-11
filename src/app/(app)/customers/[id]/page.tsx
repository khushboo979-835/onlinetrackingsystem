"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { 
  ArrowLeft, 
  Phone, 
  MessageSquare, 
  FileText, 
  PlusCircle, 
  Edit3, 
  Save, 
  X, 
  Loader2, 
  AlertCircle,
  UserCheck,
  ShieldCheck,
  Download,
  DollarSign,
  Clock,
  Package,
  Layers,
  ScanLine
} from "lucide-react";
import { formatINR, formatDateIST } from "@/lib/totals";

interface CustomerDetail {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  notes: string;
  owner: { id: string; name: string; email: string } | null;
  createdAt: string;
}

interface MoneySummary {
  totalBusiness: number;
  totalPaid: number;
  outstandingBalance: number;
  oldestDueDays: number;
}

interface LinkedOrder {
  id: string;
  quotationNo: string;
  quotationDate: string;
  stage: string;
  status: string;
  grandTotal: number;
  paid: number;
  balance: number;
  itemCount: number;
}

interface ItemSummary {
  description: string;
  size: string;
  unit: string;
  orderedQty: number;
  producedQty?: number;
  dispatchedQty?: number;
}

interface LedgerRow {
  date: string;
  type: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface CustomerFile {
  id: string;
  url: string;
  stage: string;
  kind: string;
  caption: string;
  visibleToCustomer: boolean;
  createdAt: string;
}

interface StaffOption {
  id: string;
  name: string;
}

export default function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const customerId = resolvedParams.id;

  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [moneySummary, setMoneySummary] = useState<MoneySummary | null>(null);
  const [orders, setOrders] = useState<LinkedOrder[]>([]);
  const [itemsSummary, setItemsSummary] = useState<ItemSummary[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [files, setFiles] = useState<CustomerFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Tab: "orders" | "items" | "ledger" | "followups" | "files"
  const [activeTab, setActiveTab] = useState<"orders" | "items" | "ledger" | "followups" | "files">("orders");
  const [statementFrom, setStatementFrom] = useState("");
  const [statementTo, setStatementTo] = useState("");

  // Edit Mode State
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editContactPerson, setEditContactPerson] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editWhatsapp, setEditWhatsapp] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editState, setEditState] = useState("");
  const [editPincode, setEditPincode] = useState("");
  const [editGstin, setEditGstin] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Reassignment Modal State (Admin only)
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [showReassignModal, setShowReassignModal] = useState(false);
  const [reassignTargetStaff, setReassignTargetStaff] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Customer Follow-ups Timeline State
  const [followups, setFollowups] = useState<Array<{
    id: string;
    doneAt: string;
    mode: string;
    note: string;
    outcome?: string;
    nextDate?: string;
    quotationNo: string;
    stage: string;
  }>>([]);
  const [loadingFollowups, setLoadingFollowups] = useState(true);

  const fetchCustomer = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/customers/${customerId}`);
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Party not found or access denied (404)");
      }
      const data = json.data;
      setCustomer(data.customer);
      setMoneySummary(data.moneySummary);
      setOrders(data.orders || []);
      setItemsSummary(data.itemsSummary || []);
      setLedger(data.ledger || []);
      setFiles(data.files || []);

      setEditName(data.customer.name);
      setEditContactPerson(data.customer.contactPerson);
      setEditPhone(data.customer.phone);
      setEditWhatsapp(data.customer.whatsapp);
      setEditEmail(data.customer.email);
      setEditAddress(data.customer.address);
      setEditCity(data.customer.city);
      setEditState(data.customer.state);
      setEditPincode(data.customer.pincode);
      setEditGstin(data.customer.gstin);
      setEditNotes(data.customer.notes);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching customer");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomer();

    // Fetch customer followups timeline
    fetch(`/api/customers/${customerId}/followups`)
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) setFollowups(json.data);
      })
      .catch((err) => console.error("Error loading followups:", err))
      .finally(() => setLoadingFollowups(false));

    // Check if user is admin
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setIsAdmin(true);
          setStaffList(json.data);
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          contactPerson: editContactPerson.trim(),
          phone: editPhone.trim(),
          whatsapp: editWhatsapp.trim(),
          email: editEmail.trim(),
          address: editAddress.trim(),
          city: editCity.trim(),
          state: editState.trim(),
          pincode: editPincode.trim(),
          gstin: editGstin.trim().toUpperCase(),
          notes: editNotes.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to update party");
      }

      await fetchCustomer();
      setIsEditing(false);
      setActionBanner({ type: "success", text: "Party profile updated." });
    } catch (err: unknown) {
      setActionBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update party",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReassign = async () => {
    if (!reassignTargetStaff) return;
    setReassigning(true);
    setActionBanner(null);
    try {
      const res = await fetch(`/api/customers/${customerId}/reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newOwnerId: reassignTargetStaff }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to reassign party");
      }

      setActionBanner({
        type: "success",
        text: "Party successfully reassigned to the selected staff member.",
      });
      setShowReassignModal(false);
      await fetchCustomer();
    } catch (err: unknown) {
      setActionBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Reassignment failed",
      });
    } finally {
      setReassigning(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
        <p className="text-sm text-slate-500">Loading Party 360 data...</p>
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-red-200 text-center max-w-md mx-auto space-y-4">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Record Not Found (404)</h2>
        <p className="text-xs text-slate-500">
          This party does not exist or is outside your assigned access scope.
        </p>
        <Link
          href="/customers"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Parties List</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {actionBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            actionBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="p-1 rounded hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Header Bar with Quick Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/customers"
            className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">{customer.name}</h1>
              {customer.owner && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                  Owner: {customer.owner.name}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Party 360 Dashboard • GSTIN: {customer.gstin || "Unregistered"} • {customer.city || "India"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Call & WhatsApp */}
          <a
            href={`tel:+91${customer.phone}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
          >
            <Phone className="w-4 h-4" />
            <span>Call</span>
          </a>

          <a
            href={`https://wa.me/91${customer.whatsapp || customer.phone}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
          >
            <MessageSquare className="w-4 h-4" />
            <span>WhatsApp</span>
          </a>

          {/* Statement PDF */}
          <a
            href={`/api/customers/${customer.id}/statement`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition"
          >
            <Download className="w-4 h-4" />
            <span>Statement PDF</span>
          </a>

          {/* Scan Quotation */}
          <Link
            href={`/orders/scan?customerId=${customer.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition"
          >
            <ScanLine className="w-4 h-4" />
            <span>Scan PO</span>
          </Link>

          {/* Admin: Reassign */}
          {isAdmin && (
            <button
              onClick={() => setShowReassignModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-semibold transition"
            >
              <UserCheck className="w-4 h-4" />
              <span>Reassign</span>
            </button>
          )}

          {/* Edit Party toggle */}
          <button
            onClick={() => setIsEditing(!isEditing)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
          >
            {isEditing ? <X className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
            <span>{isEditing ? "Cancel" : "Edit"}</span>
          </button>

          {/* New Quotation button */}
          <Link
            href={`/orders/new?customerId=${customer.id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Quotation</span>
          </Link>
        </div>
      </div>

      {/* 2. Financial Summary Cards (Money Summary) */}
      {moneySummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">Total Business</span>
              <DollarSign className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900">
              {formatINR(moneySummary.totalBusiness)}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Confirmed orders booked</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">Total Paid</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-emerald-600">
              {formatINR(moneySummary.totalPaid)}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Payments received &amp; logged</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">Outstanding Balance</span>
              <DollarSign className="w-4 h-4 text-rose-600" />
            </div>
            <div className={`text-xl sm:text-2xl font-bold ${moneySummary.outstandingBalance > 0 ? "text-rose-600" : "text-slate-900"}`}>
              {formatINR(moneySummary.outstandingBalance)}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {moneySummary.outstandingBalance > 0 ? "Pending collection" : "All dues cleared"}
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider">Oldest Due</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900">
              {moneySummary.oldestDueDays} <span className="text-sm font-normal text-slate-500">days</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Age of oldest pending invoice</p>
          </div>
        </div>
      )}

      {/* 3. Main Details & Tabs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Party Contact Information / Edit Form */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b pb-2">
            Party Profile Details
          </h3>

          {isEditing ? (
            <form onSubmit={handleUpdate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Party Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Person</label>
                <input
                  type="text"
                  value={editContactPerson}
                  onChange={(e) => setEditContactPerson(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile *</label>
                <input
                  type="tel"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
                <input
                  type="tel"
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN</label>
                <input
                  type="text"
                  value={editGstin}
                  onChange={(e) => setEditGstin(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    value={editState}
                    onChange={(e) => setEditState(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
                <textarea
                  rows={2}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-1"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-xs text-slate-400 block">Contact Person</span>
                <span className="font-semibold text-slate-800">{customer.contactPerson || "—"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Phone</span>
                <span className="font-mono font-semibold text-slate-800">{customer.phone}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">WhatsApp</span>
                <span className="font-mono text-slate-800">{customer.whatsapp || customer.phone}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Email</span>
                <span className="text-slate-800">{customer.email || "—"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">GSTIN</span>
                <span className="font-mono font-semibold text-slate-800">{customer.gstin || "Unregistered / NA"}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Address</span>
                <span className="text-slate-700">
                  {[customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(", ") || "—"}
                </span>
              </div>
              {customer.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-400 block mb-1">Notes</span>
                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    {customer.notes}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Tabbed Views (Orders, Items, Ledger, Followups, Files) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 bg-white p-1 rounded-xl shadow-sm overflow-x-auto">
            <button
              onClick={() => setActiveTab("orders")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === "orders" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Orders ({orders.length})</span>
            </button>

            <button
              onClick={() => setActiveTab("items")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === "items" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Items Summary ({itemsSummary.length})</span>
            </button>

            <button
              onClick={() => setActiveTab("ledger")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === "ledger" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Payment Ledger ({ledger.length})</span>
            </button>

            <button
              onClick={() => setActiveTab("followups")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === "followups" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Timeline ({followups.length})</span>
            </button>

            <button
              onClick={() => setActiveTab("files")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === "files" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Files ({files.length})</span>
            </button>
          </div>

          {/* Tab 1: Orders List */}
          {activeTab === "orders" && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              {orders.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">No orders found</p>
                  <p className="text-xs text-slate-400">Create the first quotation for this party</p>
                  <Link
                    href={`/orders/new?customerId=${customer.id}`}
                    className="inline-block mt-2 px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg shadow"
                  >
                    + Create New Quotation
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  {orders.map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl border border-slate-200 transition gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Link href={`/orders/${o.id}`} className="font-mono font-bold text-blue-600 hover:underline">
                            {o.quotationNo}
                          </Link>
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200 text-slate-700">
                            {o.stage}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Date: {formatDateIST(o.quotationDate)} • {o.itemCount} Items
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        <div className="text-right">
                          <p className="text-xs font-bold text-slate-900">{formatINR(o.grandTotal)}</p>
                          <p className="text-[11px] text-slate-500">
                            Paid: {formatINR(o.paid)} • <span className={o.balance > 0 ? "text-rose-600 font-semibold" : "text-emerald-600"}>Bal: {formatINR(o.balance)}</span>
                          </p>
                        </div>
                        <Link
                          href={`/orders/${o.id}`}
                          className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-sm"
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Items Summary */}
          {activeTab === "items" && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              {itemsSummary.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">No items summary available.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4">Item Description</th>
                        <th className="py-2.5 px-4">Size</th>
                        <th className="py-2.5 px-4 text-right">Ordered</th>
                        <th className="py-2.5 px-4 text-right">Produced</th>
                        <th className="py-2.5 px-4 text-right">Dispatched</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemsSummary.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900">{item.description}</td>
                          <td className="py-2.5 px-4 text-slate-600">{item.size || "—"}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                            {item.orderedQty} {item.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-blue-700">
                            {item.producedQty ?? 0} {item.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                            {item.dispatchedQty ?? 0} {item.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Payment Ledger */}
          {activeTab === "ledger" && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Chronological Account Statement</span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={statementFrom}
                    onChange={(e) => setStatementFrom(e.target.value)}
                    aria-label="Statement from date"
                    className="px-2 py-1 rounded border border-slate-200 text-[11px] bg-white"
                  />
                  <span className="text-[11px] text-slate-400">to</span>
                  <input
                    type="date"
                    value={statementTo}
                    onChange={(e) => setStatementTo(e.target.value)}
                    aria-label="Statement to date"
                    className="px-2 py-1 rounded border border-slate-200 text-[11px] bg-white"
                  />
                  <a
                    href={`/api/customers/${customer.id}/statement${
                      statementFrom || statementTo
                        ? `?${new URLSearchParams({
                            ...(statementFrom ? { from: statementFrom } : {}),
                            ...(statementTo ? { to: statementTo } : {}),
                          }).toString()}`
                        : ""
                    }`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Statement PDF</span>
                  </a>
                </div>
              </div>

              {ledger.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">No ledger entries recorded.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Reference</th>
                      <th className="py-2.5 px-3">Particulars</th>
                      <th className="py-2.5 px-3 text-right">Debit (₹)</th>
                      <th className="py-2.5 px-3 text-right">Credit (₹)</th>
                      <th className="py-2.5 px-3 text-right">Balance (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-slate-600">{formatDateIST(row.date)}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{row.reference}</td>
                        <td className="py-2.5 px-3 text-slate-700">{row.description}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-rose-600">
                          {row.debit > 0 ? formatINR(row.debit) : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-600">
                          {row.credit > 0 ? formatINR(row.credit) : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {formatINR(row.runningBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Follow-up Timeline */}
          {activeTab === "followups" && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Follow-up History
              </h4>
              {loadingFollowups ? (
                <p className="text-xs text-slate-400">Loading timeline...</p>
              ) : followups.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No follow-up notes recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {followups.map((f) => (
                    <div key={f.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-blue-600">{f.quotationNo}</span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {formatDateIST(f.doneAt)}
                        </span>
                      </div>
                      <p className="text-slate-700">{f.note}</p>
                      {f.outcome && (
                        <p className="text-[11px] text-slate-500 italic">Outcome: {f.outcome}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 5: Files Gallery */}
          {activeTab === "files" && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              {files.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  No photos or documents have been uploaded for any order of this party.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {files.map((file) => (
                    <a
                      key={file.id}
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group block border border-slate-200 rounded-xl overflow-hidden hover:shadow-md transition bg-slate-50"
                    >
                      <div className="aspect-video bg-slate-200 flex items-center justify-center overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={file.url}
                          alt={file.caption || "Attachment"}
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                        />
                      </div>
                      <div className="p-2 text-[11px]">
                        <p className="font-semibold text-slate-800 truncate">{file.caption || file.kind}</p>
                        <p className="text-[10px] text-slate-400 font-mono uppercase">{file.stage}</p>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Admin Reassign Staff Modal */}
      {showReassignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Reassign Party to Another Staff</h3>
            <p className="text-xs text-slate-500 mb-4">
              Full ownership and follow-ups for this party will be transferred to the selected staff member.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select New Staff</label>
                <select
                  value={reassignTargetStaff}
                  onChange={(e) => setReassignTargetStaff(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">-- Select Staff Member --</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReassignModal(false)}
                  disabled={reassigning}
                  className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReassign}
                  disabled={reassigning || !reassignTargetStaff}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-60 flex items-center gap-1.5"
                >
                  {reassigning && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirm Reassign</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
