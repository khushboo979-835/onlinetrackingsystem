"use client";

import { useState } from "react";
import { 
  Check, 
  ArrowRight, 
  Loader2, 
  XCircle, 
  AlertTriangle 
} from "lucide-react";

export type OrderStage = "QUOTATION" | "ADVANCE" | "MANUFACTURING" | "SHIPPING" | "DELIVERED";

interface StageBarProps {
  orderId: string;
  currentStage: OrderStage;
  status: "OPEN" | "CANCELLED" | "LOST";
  isAdmin: boolean;
  version?: number;
  onStageUpdated: () => void;
  onOpenPaymentModal: () => void;
}

const STAGES: { key: OrderStage; label: string; number: number }[] = [
  { key: "QUOTATION", label: "1. Quotation", number: 1 },
  { key: "ADVANCE", label: "2. Advance", number: 2 },
  { key: "MANUFACTURING", label: "3. Manufacturing", number: 3 },
  { key: "SHIPPING", label: "4. Shipping", number: 4 },
  { key: "DELIVERED", label: "5. Delivered", number: 5 },
];

export default function StageBar({
  orderId,
  currentStage,
  status,
  isAdmin,
  version,
  onStageUpdated,
  onOpenPaymentModal,
}: StageBarProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelStatus, setCancelStatus] = useState<"CANCELLED" | "LOST">("CANCELLED");
  const [cancelReason, setCancelReason] = useState("");

  const currentIndex = STAGES.findIndex((s) => s.key === currentStage);

  const handleNextStage = async () => {
    if (currentIndex >= STAGES.length - 1) return;
    const nextStage = STAGES[currentIndex + 1].key;

    if (currentStage === "QUOTATION") {
      onOpenPaymentModal();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/orders/${orderId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStage: nextStage, version }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (
          isAdmin &&
          nextStage === "MANUFACTURING" &&
          String(json.error?.message || "").toLowerCase().includes("advance payment")
        ) {
          const overrideReason = prompt(
            "No advance payment is recorded yet. Enter Admin override reason to start Manufacturing:"
          );
          if (!overrideReason || !overrideReason.trim()) {
            throw new Error(json.error?.message || "Advance payment required");
          }
          const overrideRes = await fetch(`/api/orders/${orderId}/stage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              targetStage: nextStage,
              overrideReason: overrideReason.trim(),
              version,
            }),
          });
          const overrideJson = await overrideRes.json();
          if (!overrideRes.ok || !overrideJson.ok) {
            throw new Error(overrideJson.error?.message || "Failed to update stage");
          }
          onStageUpdated();
          return;
        }
        throw new Error(json.error?.message || "Failed to update stage");
      }

      onStageUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Stage change error");
    } finally {
      setLoading(false);
    }
  };

  const handleAdminMoveBackward = async (targetStage: OrderStage) => {
    const reverseReason = prompt(
      `Admin Override: Enter reason for moving this order back to '${targetStage}':`
    );
    if (!reverseReason || !reverseReason.trim()) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/orders/${orderId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStage, reverseReason: reverseReason.trim(), version }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to reverse stage");
      }

      onStageUpdated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Reverse error");
    } finally {
      setLoading(false);
    }
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReason.trim()) {
      alert("Please enter a reason");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: cancelStatus,
          cancelReason: cancelReason.trim(),
          version,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to cancel order");
      }

      setShowCancelModal(false);
      onStageUpdated();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Cancel error");
    } finally {
      setLoading(false);
    }
  };

  const handleReopen = async () => {
    if (!confirm("Are you sure you want to reopen this order?")) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "OPEN", version }),
      });
      const json = await res.json();
      if (json.ok) onStageUpdated();
    } finally {
      setLoading(false);
    }
  };

  if (status === "CANCELLED" || status === "LOST") {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-red-800">
        <div className="flex items-center gap-3">
          <XCircle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <div>
            <span className="font-bold text-sm uppercase">Order Status: {status}</span>
            <p className="text-xs text-red-600 mt-0.5">This order has been closed.</p>
          </div>
        </div>
        {isAdmin && (
          <button
            onClick={handleReopen}
            disabled={loading}
            className="px-4 py-2 bg-white hover:bg-slate-50 border border-red-300 rounded-xl text-xs font-semibold text-red-700 shadow-sm transition"
          >
            Reopen Order
          </button>
        )}
      </div>
    );
  }

  // Next Stage Button Text
  let nextActionText = "Move to Next Stage";
  if (currentStage === "QUOTATION") {
    nextActionText = "Advance Received -> Record Payment";
  } else if (currentStage === "ADVANCE") {
    nextActionText = "Advance Confirmed -> Start Manufacturing";
  } else if (currentStage === "MANUFACTURING") {
    nextActionText = "Manufacturing 100% -> Move to Shipping";
  } else if (currentStage === "SHIPPING") {
    nextActionText = "Mark as Delivered";
  } else if (currentStage === "DELIVERED") {
    nextActionText = "Order Completed ✓";
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
      {/* 5-Step Horizontal Bar */}
      <div className="relative">
        <div className="hidden sm:block absolute top-1/2 left-6 right-6 h-0.5 -translate-y-1/2 bg-slate-200 -z-0" />

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 relative z-10">
          {STAGES.map((s, idx) => {
            const isDone = idx < currentIndex;
            const isCurrent = idx === currentIndex;

            return (
              <div
                key={s.key}
                className={`p-2.5 rounded-xl border flex items-center gap-2 transition ${
                  isCurrent
                    ? "bg-blue-50 border-blue-400 shadow-sm ring-1 ring-blue-400"
                    : isDone
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-slate-50/70 border-slate-200 text-slate-400"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold ${
                    isDone
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                      ? "bg-blue-600 text-white animate-pulse"
                      : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {isDone ? <Check className="w-4 h-4 stroke-[3]" /> : s.number}
                </div>

                <div className="min-w-0">
                  <span
                    className={`block text-xs font-bold truncate ${
                      isCurrent ? "text-blue-900" : isDone ? "text-emerald-900" : "text-slate-500"
                    }`}
                  >
                    {s.label.split(". ")[1]}
                  </span>
                  <span className="text-[10px] text-slate-400 block truncate">
                    {isDone ? "Done ✓" : isCurrent ? "Current Step" : "Upcoming"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Action Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-2">
          {/* Cancel / Lost deal button */}
          <button
            onClick={() => setShowCancelModal(true)}
            className="text-xs font-semibold text-slate-500 hover:text-red-600 transition px-2 py-1.5 rounded-lg hover:bg-red-50"
          >
            Cancel / Lost Deal
          </button>

          {/* Admin Reverse Stage Override */}
          {isAdmin && currentIndex > 0 && (
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handleAdminMoveBackward(e.target.value as OrderStage);
              }}
              className="text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-200"
            >
              <option value="">Admin: Reverse Stage...</option>
              {STAGES.slice(0, currentIndex).map((s) => (
                <option key={s.key} value={s.key}>
                  Move back to: {s.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Primary Stage Transition Button */}
        {currentStage !== "DELIVERED" ? (
          <button
            onClick={handleNextStage}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-600/20 active:scale-[0.98] transition disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking Rules...</span>
              </>
            ) : (
              <>
                <span>{nextActionText}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
            <Check className="w-4 h-4" />
            <span>Order Successfully Delivered</span>
          </span>
        )}
      </div>

      {/* Cancel Order Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Mark Order as Cancelled / Lost</h3>
            <p className="text-xs text-slate-500 mb-4">
              A reason is required. Order data will remain preserved and recorded in the audit log.
            </p>

            <form onSubmit={handleCancelOrder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCancelStatus("CANCELLED")}
                    className={`py-2 text-xs font-semibold rounded-lg border text-center ${
                      cancelStatus === "CANCELLED"
                        ? "bg-red-50 border-red-500 text-red-700"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    Cancelled
                  </button>
                  <button
                    type="button"
                    onClick={() => setCancelStatus("LOST")}
                    className={`py-2 text-xs font-semibold rounded-lg border text-center ${
                      cancelStatus === "LOST"
                        ? "bg-amber-50 border-amber-500 text-amber-800"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    Lost Deal
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Price mismatch, purchased from competitor, project delayed..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  disabled={loading}
                  className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !cancelReason.trim()}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-60"
                >
                  Confirm Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
