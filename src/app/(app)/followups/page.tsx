"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { 
  CalendarCheck, 
  Phone, 
  MessageSquare, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  Loader2
} from "lucide-react";
import { formatDateIST, formatINR } from "@/lib/totals";
import { FollowUpMode } from "@/models/FollowUp";

interface FollowUpItem {
  id: string;
  quotationNo: string;
  stage: string;
  grandTotal: number;
  customer: {
    id: string;
    name: string;
    contactPerson: string;
    phone: string;
    whatsapp: string;
    city: string;
  } | null;
  owner: { id: string; name: string } | null;
  nextFollowUpDate: string;
  lastNote: string;
  lastDoneAt: string | null;
  lastMode: string;
  isLate: boolean;
  isToday: boolean;
  isUpcoming: boolean;
}

interface StaffOption {
  id: string;
  name: string;
}

export default function FollowupsPage() {
  const [activeTab, setActiveTab] = useState<"late" | "today" | "upcoming7">("today");
  const [items, setItems] = useState<{
    late: FollowUpItem[];
    today: FollowUpItem[];
    upcoming7: FollowUpItem[];
    counts: { late: number; today: number; upcoming7: number };
  }>({
    late: [],
    today: [],
    upcoming7: [],
    counts: { late: 0, today: 0, upcoming7: 0 },
  });

  const [loading, setLoading] = useState(true);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  // Follow-up Done Modal State
  const [doneModalOrder, setDoneModalOrder] = useState<FollowUpItem | null>(null);
  const [mode, setMode] = useState<FollowUpMode>("CALL");
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [savingDone, setSavingDone] = useState(false);

  const fetchFollowUps = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedStaff) params.set("ownerId", selectedStaff);

      const res = await fetch(`/api/followups?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setItems(json.data);
        // Default to late tab if there are late follow-ups
        if (json.data.counts.late > 0 && activeTab === "today" && json.data.counts.today === 0) {
          setActiveTab("late");
        }
      }
    } catch (err) {
      console.error("Error fetching follow-ups:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedStaff, activeTab]);

  useEffect(() => {
    fetchFollowUps();

    // Check admin role
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setIsAdmin(true);
          setStaffList(json.data);
        }
      })
      .catch(() => {});
  }, [fetchFollowUps]);

  const handleSnooze = async (orderId: string, days: "1" | "3" | "7") => {
    try {
      const res = await fetch(`/api/orders/${orderId}/snooze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      const json = await res.json();
      if (json.ok) {
        await fetchFollowUps();
      } else {
        alert(json.error?.message || "Snooze fail ho gaya");
      }
    } catch {
      alert("Network error");
    }
  };

  const handleRecordDone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doneModalOrder) return;
    if (!note.trim()) {
      alert("Note likhna zaroori hai");
      return;
    }

    setSavingDone(true);
    try {
      const res = await fetch(`/api/orders/${doneModalOrder.id}/followups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          note: note.trim(),
          outcome: outcome.trim() || undefined,
          nextDate: nextDate || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Follow-up record nahi ho paya");
      }

      setDoneModalOrder(null);
      setNote("");
      setOutcome("");
      setNextDate("");
      await fetchFollowUps();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Error saving follow-up");
    } finally {
      setSavingDone(false);
    }
  };

  const currentList = items[activeTab] || [];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Follow-ups Pipeline</h1>
          <p className="text-sm text-slate-500 mt-1">
            Apne parties se rozana sampark karein aur pipeline active rakhein.
          </p>
        </div>

        {isAdmin && (
          <div className="w-full sm:w-56">
            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
            >
              <option value="">Sabhi Staff Follow-ups</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tabs: Late / Aaj / Agle 7 din */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
        <button
          onClick={() => setActiveTab("late")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "late"
              ? "bg-red-50 text-red-700 border border-red-200 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <AlertTriangle className="w-4 h-4 text-red-500" />
          <span>Late (Vilambit)</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
            {items.counts.late}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("today")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "today"
              ? "bg-blue-50 text-blue-700 border border-blue-200 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CalendarCheck className="w-4 h-4 text-blue-600" />
          <span>Aaj (Today)</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700">
            {items.counts.today}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("upcoming7")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "upcoming7"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Agle 7 Din</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
            {items.counts.upcoming7}
          </span>
        </button>
      </div>

      {/* Follow-up Cards / List */}
      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
          <p className="text-sm text-slate-500">Follow-ups load ho rahe hain...</p>
        </div>
      ) : currentList.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            {activeTab === "late"
              ? "Koi Late Follow-up Nahi Hai! Bahut Badhiya 🎉"
              : activeTab === "today"
              ? "Aaj ka koi pending follow-up nahi hai"
              : "Agle 7 din me koi follow-up schedule nahi hai"}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Naye quotations banayein ya puraani parties ke orders me next follow-up date set karein.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {currentList.map((item) => (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 transition ${
                item.isLate
                  ? "border-red-200 hover:border-red-300"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href={`/orders/${item.id}`}
                    className="font-mono font-bold text-blue-600 hover:underline"
                  >
                    {item.quotationNo}
                  </Link>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-slate-100 text-slate-700">
                    {item.stage}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {formatINR(item.grandTotal)}
                  </span>
                  {item.owner && (
                    <span className="text-[11px] text-slate-400 font-medium">
                      Staff: {item.owner.name}
                    </span>
                  )}
                </div>

                {item.customer && (
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/customers/${item.customer.id}`}
                      className="text-base font-bold text-slate-900 hover:text-blue-600 truncate"
                    >
                      {item.customer.name}
                    </Link>
                    {item.customer.city && (
                      <span className="text-xs text-slate-400">• {item.customer.city}</span>
                    )}
                  </div>
                )}

                {item.lastNote ? (
                  <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    <span className="font-semibold text-slate-700">Pichhla Note ({item.lastMode}): </span>
                    {item.lastNote}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 italic">Pehle koi follow-up note nahi hai.</p>
                )}

                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>Due Date: </span>
                  <span
                    className={`font-semibold font-mono ${
                      item.isLate ? "text-red-600" : "text-slate-800"
                    }`}
                  >
                    {formatDateIST(item.nextFollowUpDate)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                {item.customer && (
                  <>
                    <a
                      href={`tel:+91${item.customer.phone}`}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition"
                      title="Call Party"
                    >
                      <Phone className="w-3.5 h-3.5 text-blue-600" />
                      <span>Call</span>
                    </a>

                    <a
                      href={`https://wa.me/91${item.customer.whatsapp || item.customer.phone}?text=Namaste%20${encodeURIComponent(
                        item.customer.name
                      )},%20aapke%20quotation%20${item.quotationNo}%20ke%20baare%20me%20update.`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                      title="WhatsApp Chat"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                      <span>WhatsApp</span>
                    </a>
                  </>
                )}

                {/* Follow-up Done Button */}
                <button
                  onClick={() => {
                    setDoneModalOrder(item);
                    setNextDate(
                      new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Done</span>
                </button>

                {/* Quick Snooze Buttons */}
                <div className="flex items-center rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                  <button
                    onClick={() => handleSnooze(item.id, "1")}
                    className="px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 border-r border-slate-200 transition"
                    title="1 din badhaayein"
                  >
                    +1d
                  </button>
                  <button
                    onClick={() => handleSnooze(item.id, "3")}
                    className="px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 border-r border-slate-200 transition"
                    title="3 din badhaayein"
                  >
                    +3d
                  </button>
                  <button
                    onClick={() => handleSnooze(item.id, "7")}
                    className="px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 transition"
                    title="7 din badhaayein"
                  >
                    +7d
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Follow-up Done Modal */}
      {doneModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Follow-up Complete Karein</h3>
            <p className="text-xs text-slate-500 mb-4">
              Party se kya baat hui uska note likhein aur agli tareekh chunein.
            </p>

            <form onSubmit={handleRecordDone} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sampark Mode</label>
                <div className="grid grid-cols-4 gap-2">
                  {(["CALL", "WHATSAPP", "VISIT", "EMAIL"] as FollowUpMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`py-1.5 text-xs font-semibold rounded-lg border text-center transition ${
                        mode === m
                          ? "bg-blue-50 border-blue-600 text-blue-700"
                          : "bg-white border-slate-200 text-slate-600"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Baat Ka Vivaran (Note) <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Party se advance payment ke liye baat hui, kal transfer karne ko kaha..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Outcome / Parinam (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Promised advance, Rate negotiation..."
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Agla Follow-up Kab Karna Hai? (Next Date) <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDoneModalOrder(null)}
                  disabled={savingDone}
                  className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDone || !note.trim() || !nextDate}
                  className="px-5 py-2 rounded-lg text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 flex items-center gap-1.5"
                >
                  {savingDone && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Karein</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
