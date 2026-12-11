"use client";

import { useState, useRef, useEffect } from "react";
import { Loader2, IndianRupee, Save } from "lucide-react";
import { PaymentType, PaymentMode } from "@/models/Payment";

interface PaymentModalProps {
  orderId: string;
  defaultType?: PaymentType;
  suggestedAmount?: number;
  isOpen: boolean;
  onClose: () => void;
  onPaymentRecorded: () => void;
}

export default function PaymentModal({
  orderId,
  defaultType = "ADVANCE",
  suggestedAmount = 0,
  isOpen,
  onClose,
  onPaymentRecorded,
}: PaymentModalProps) {
  const [type, setType] = useState<PaymentType>(defaultType);
  const [amount, setAmount] = useState<number | "">(suggestedAmount || "");
  const [mode, setMode] = useState<PaymentMode>("UPI");
  const [referenceNo, setReferenceNo] = useState("");
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().split("T")[0]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idemKeyRef = useRef<string>("");

  useEffect(() => {
    if (isOpen) {
      idemKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setAmount(suggestedAmount || "");
      setError(null);
    }
  }, [isOpen, suggestedAmount]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      setError("Amount must be greater than 0");
      return;
    }

    setError(null);
    setSaving(true);

    try {
      const res = await fetch(`/api/orders/${orderId}/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idemKeyRef.current ? { "x-idempotency-key": idemKeyRef.current } : {}),
        },
        body: JSON.stringify({
          type,
          amount: Number(amount),
          mode,
          referenceNo: referenceNo.trim() || undefined,
          receivedDate,
          note: note.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to save payment");
      }

      onPaymentRecorded();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Payment error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
        <h3 className="text-lg font-bold text-slate-900 mb-1 flex items-center gap-2">
          <IndianRupee className="w-5 h-5 text-emerald-600" />
          <span>Record Payment</span>
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Record advance or balance payment received from the customer.
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-xs border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PaymentType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ADVANCE">Advance Payment</option>
                <option value="BALANCE">Balance Payment</option>
                <option value="OTHER">Other / Freight</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as PaymentMode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="UPI">UPI (GPay/PhonePe)</option>
                <option value="BANK">Bank Transfer (NEFT/RTGS)</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount (in ₹) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                ₹
              </span>
              <input
                type="number"
                step="any"
                required
                min="0.01"
                placeholder="50000"
                value={amount}
                onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))}
                className="w-full pl-8 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-base font-mono font-bold focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference / UTR / Cheque No
              </label>
              <input
                type="text"
                placeholder="UTR No / Cheque No"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Received Date
              </label>
              <input
                type="date"
                required
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Note (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Received via HDFC current a/c"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !amount}
              className="px-5 py-2 rounded-lg text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Payment</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
