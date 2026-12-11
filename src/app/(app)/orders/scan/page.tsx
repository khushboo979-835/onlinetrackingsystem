"use client";

import { useEffect, useState, useRef, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  Upload,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Sparkles,
  Plus,
  Trash2,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { compressImage } from "@/lib/compress";
import { calculateOrderTotals, formatINR } from "@/lib/totals";

interface PartyCandidate {
  id: string;
  name: string;
  phone: string;
  gstin: string;
  city: string;
  state: string;
  score: number;
  matchedBy: "GSTIN" | "PHONE" | "NAME";
}

interface ProductCandidate {
  productId: string;
  sku: string;
  name: string;
  size: string;
  hsn: string;
  unit: string;
  defaultRate: number;
  gstPercent: number;
  score: number;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  gstin?: string;
  city?: string;
  state?: string;
}

interface CatalogProduct {
  productId: string;
  sku: string;
  name: string;
  size?: string;
  hsn?: string;
  unit: string;
  defaultRate: number;
  available: number;
}

interface ReviewItem {
  id: string;
  productId?: string;
  description: string;
  size: string;
  hsn: string;
  qty: string;
  unit: string;
  rate: string;
  confidence: number;
  mismatch: { printed: number; computed: number } | null;
  productCandidates: ProductCandidate[];
  flagReasons: string[];
  confirmed: boolean;
}

function ScanOrderContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedCustomerId = searchParams.get("customerId") || "";

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);

  const [step, setStep] = useState<"upload" | "review">("upload");
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [allowManualFallback, setAllowManualFallback] = useState(false);

  // Uploaded document metadata (nothing saved to Order before final Confirm)
  const [uploadedDoc, setUploadedDoc] = useState<{
    url: string;
    publicId: string;
    resourceType: string;
    mimeType: string;
  } | null>(null);

  // Scan Review Form State
  const [documentNo, setDocumentNo] = useState("");
  const [documentType, setDocumentType] = useState("PO");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [dailyUsage, setDailyUsage] = useState<{ used: number; limit: number } | null>(null);

  // Party matching vs creating new
  const [partyMode, setPartyMode] = useState<"existing" | "new">(
    preselectedCustomerId ? "existing" : "existing"
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(preselectedCustomerId);
  const [partyCandidates, setPartyCandidates] = useState<PartyCandidate[]>([]);
  const [newParty, setNewParty] = useState({
    name: "",
    phone: "",
    gstin: "",
    address: "",
    city: "",
    state: "",
  });
  const [partyFlagReasons, setPartyFlagReasons] = useState<string[]>([]);
  const [partyConfirmed, setPartyConfirmed] = useState(true);

  // Items
  const [items, setItems] = useState<ReviewItem[]>([]);

  // Totals & Commercials
  const [discountPercent, setDiscountPercent] = useState("0");
  const [gstPercent, setGstPercent] = useState("18");
  const [freight, setFreight] = useState("0");
  const [printedGrandTotal, setPrintedGrandTotal] = useState<number | null>(null);
  const [totalsFlagReasons, setTotalsFlagReasons] = useState<string[]>([]);
  const [totalsConfirmed, setTotalsConfirmed] = useState(true);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Load owner-scoped parties + Godown catalog
  useEffect(() => {
    fetch("/api/customers?limit=50")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && Array.isArray(json.data?.customers)) {
          setCustomers(json.data.customers);
        }
      })
      .catch(() => {});

    fetch("/api/godown/products")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && Array.isArray(json.data?.products)) {
          setCatalogProducts(json.data.products);
        }
      })
      .catch(() => {});
  }, []);

  const computedTotals = useMemo(() => {
    const lineInputs = items.map((it) => ({
      description: it.description || "Item",
      size: it.size,
      hsn: it.hsn || "7308",
      qty: Number(it.qty) || 0,
      unit: it.unit || "NOS",
      rate: Number(it.rate) || 0,
    }));
    return calculateOrderTotals(
      lineInputs,
      Number(discountPercent) || 0,
      Number(gstPercent) || 18,
      Number(freight) || 0
    );
  }, [items, discountPercent, gstPercent, freight]);

  const openManualFallback = (doc: {
    url: string;
    publicId: string;
    resourceType: string;
    mimeType: string;
  }) => {
    setUploadedDoc(doc);
    setDocumentType("PO");
    setDocumentNo("");
    setWarnings(["Manual review required — AI could not auto-extract this document."]);
    if (!preselectedCustomerId) {
      setPartyMode("new");
      setPartyFlagReasons(["Select existing party or enter new party details"]);
      setPartyConfirmed(false);
    }
    setItems([
      {
        id: crypto.randomUUID(),
        description: "",
        size: "",
        hsn: "7308",
        qty: "1",
        unit: "NOS",
        rate: "0",
        confidence: 0,
        mismatch: null,
        productCandidates: [],
        flagReasons: ["Enter item description, quantity, and rate from document"],
        confirmed: false,
      },
    ]);
    setTotalsFlagReasons([]);
    setTotalsConfirmed(true);
    setStep("review");
  };

  const handleUploadAndScan = async (file: File) => {
    setScanError(null);
    setAllowManualFallback(false);

    if (file.size > 10 * 1024 * 1024) {
      setScanError("File size must be under 10MB.");
      return;
    }

    if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
      setScanError("Only images (JPG, PNG, WEBP) or PDF documents (max 5 pages) are allowed.");
      return;
    }

    setUploading(true);
    let docRef: { url: string; publicId: string; resourceType: string; mimeType: string } | null = null;

    try {
      const processedFile = await compressImage(file, 1600, 0.85);
      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "scan",
          fileSize: processedFile.size,
          fileType: processedFile.type,
        }),
      });
      const signJson = await signRes.json();
      if (!signRes.ok || !signJson.ok) {
        throw new Error(signJson.error?.message || "Failed to sign upload");
      }

      const { signature, timestamp, apiKey, cloudName, folder } = signJson.data;
      const isPdf = processedFile.type === "application/pdf";
      const resourceType = isPdf ? "raw" : "image";

      const formData = new FormData();
      formData.append("file", processedFile);
      formData.append("api_key", apiKey);
      formData.append("timestamp", String(timestamp));
      formData.append("signature", signature);
      formData.append("folder", folder);

      const cloudRes = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
        { method: "POST", body: formData }
      );
      const cloudJson = await cloudRes.json();
      if (!cloudRes.ok || cloudJson.error) {
        throw new Error(cloudJson.error?.message || "Cloudinary upload failed");
      }

      docRef = {
        url: cloudJson.secure_url || cloudJson.url,
        publicId: cloudJson.public_id,
        resourceType,
        mimeType: processedFile.type,
      };
      setUploadedDoc(docRef);
      setUploading(false);

      // Call POST /api/scan
      setScanning(true);
      const scanRes = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl: docRef.url, mimeType: docRef.mimeType }),
      });
      const scanJson = await scanRes.json();
      if (!scanRes.ok || !scanJson.ok) {
        setAllowManualFallback(Boolean(scanJson.error?.allowManualFallback));
        throw new Error(scanJson.error?.message || "Document scan failed");
      }

      const d = scanJson.data;
      setDocumentType(d.documentType || "PO");
      setDocumentNo(d.documentNo || "");
      setNotes(d.notes || "");
      setWarnings(Array.isArray(d.warnings) ? d.warnings : []);
      if (d.dailyUsage) setDailyUsage(d.dailyUsage);
      if (typeof d.freight === "number") setFreight(String(d.freight));
      setPrintedGrandTotal(typeof d.grandTotal === "number" ? d.grandTotal : null);

      // Populate Party matches
      const pCand: PartyCandidate[] = Array.isArray(d.partyCandidates) ? d.partyCandidates : [];
      setPartyCandidates(pCand);

      const partyConf = Number(d.confidence?.partyName ?? 0.85);
      const pFlags: string[] = [];
      if (partyConf < 0.8) pFlags.push(`Low OCR confidence (${Math.round(partyConf * 100)}%) for party name`);
      if (!d.party?.name) pFlags.push("Party name missing or unreadable in document");

      if (preselectedCustomerId) {
        setPartyMode("existing");
        setSelectedCustomerId(preselectedCustomerId);
      } else if (pCand.length > 0 && pCand[0].score >= 0.8) {
        setPartyMode("existing");
        setSelectedCustomerId(pCand[0].id);
      } else {
        setPartyMode("new");
        setSelectedCustomerId("");
        if (!d.party?.phone) pFlags.push("Verify 10-digit phone number for new party");
      }

      setNewParty({
        name: d.party?.name || "",
        phone: d.party?.phone || "",
        gstin: d.party?.gstin || "",
        address: d.party?.address || "",
        city: d.party?.city || "",
        state: d.party?.state || "",
      });
      setPartyFlagReasons(pFlags);
      setPartyConfirmed(pFlags.length === 0);

      // Populate Items with top 3 candidates + flag reasons
      const parsedItems: ReviewItem[] = (Array.isArray(d.items) ? d.items : []).map(
        (it: {
          description?: string;
          size?: string | null;
          hsn?: string | null;
          qty?: number | null;
          unit?: string | null;
          rate?: number | null;
          confidence?: number;
          mismatch?: { printed: number; computed: number } | null;
          productCandidates?: ProductCandidate[];
        }) => {
          const itemFlags: string[] = [];
          const conf = Number(it.confidence ?? 0.85);
          if (conf < 0.8) {
            itemFlags.push(`Low OCR confidence (${Math.round(conf * 100)}%)`);
          }
          if (!it.qty || it.qty <= 0) {
            itemFlags.push("Quantity missing or zero");
          }
          if (it.rate === null || it.rate === undefined || it.rate <= 0) {
            itemFlags.push("Rate missing or zero — verify rate");
          }
          if (it.mismatch) {
            itemFlags.push(
              `Amount mismatch: printed ₹${it.mismatch.printed}, qty × rate = ₹${it.mismatch.computed}`
            );
          }

          const bestMatch = it.productCandidates?.[0];
          const autoLink = bestMatch && bestMatch.score >= 0.6 ? bestMatch : undefined;

          return {
            id: crypto.randomUUID(),
            productId: autoLink?.productId,
            description: it.description || "",
            size: it.size || autoLink?.size || "",
            hsn: it.hsn || autoLink?.hsn || "7308",
            qty: it.qty ? String(it.qty) : "1",
            unit: it.unit || autoLink?.unit || "NOS",
            rate: it.rate !== null && it.rate !== undefined ? String(it.rate) : String(autoLink?.defaultRate ?? 0),
            confidence: conf,
            mismatch: it.mismatch || null,
            productCandidates: it.productCandidates || [],
            flagReasons: itemFlags,
            confirmed: itemFlags.length === 0,
          };
        }
      );

      setItems(parsedItems);

      // Totals confidence check
      const tFlags: string[] = [];
      const totalsConf = Number(d.confidence?.totals ?? 0.85);
      if (totalsConf < 0.8) {
        tFlags.push(`Low OCR confidence (${Math.round(totalsConf * 100)}%) on totals`);
      }
      const totalMismatchWarnings = (Array.isArray(d.warnings) ? d.warnings : []).filter((w: string) =>
        w.toLowerCase().includes("mismatch")
      );
      if (totalMismatchWarnings.length > 0) {
        tFlags.push(...totalMismatchWarnings);
      }
      setTotalsFlagReasons(tFlags);
      setTotalsConfirmed(tFlags.length === 0);

      setStep("review");
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : "Scan failed");
      if (docRef) {
        setAllowManualFallback(true);
      }
    } finally {
      setUploading(false);
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  // Determine unconfirmed yellow fields blocking Create Order
  const unconfirmedCount = useMemo(() => {
    let count = 0;
    if (partyFlagReasons.length > 0 && !partyConfirmed) count++;
    items.forEach((it) => {
      if (it.flagReasons.length > 0 && !it.confirmed) count++;
    });
    if (totalsFlagReasons.length > 0 && !totalsConfirmed) count++;
    return count;
  }, [partyFlagReasons, partyConfirmed, items, totalsFlagReasons, totalsConfirmed]);

  const canCreateOrder =
    !submitting &&
    unconfirmedCount === 0 &&
    items.length > 0 &&
    (partyMode === "existing" ? Boolean(selectedCustomerId) : newParty.name.trim().length >= 2);

  const handleConfirmCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateOrder) return;

    setSubmitError(null);
    setSubmitting(true);

    try {
      let customerIdToUse = selectedCustomerId;

      if (partyMode === "new") {
        const custRes = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newParty.name.trim(),
            phone: newParty.phone.trim(),
            gstin: newParty.gstin.trim() || undefined,
            address: newParty.address.trim() || undefined,
            city: newParty.city.trim() || undefined,
            state: newParty.state.trim() || undefined,
          }),
        });
        const custJson = await custRes.json();
        if (!custRes.ok || !custJson.ok) {
          throw new Error(custJson.error?.message || "Failed to create party");
        }
        customerIdToUse = custJson.data.id;
      }

      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          customerId: customerIdToUse,
          items: items.map((it) => ({
            productId: it.productId || undefined,
            description: it.description.trim(),
            size: it.size.trim(),
            hsn: it.hsn.trim() || "7308",
            qty: Number(it.qty) || 1,
            unit: it.unit.trim() || "NOS",
            rate: Number(it.rate) || 0,
          })),
          discountPercent: Number(discountPercent) || 0,
          gstPercent: Number(gstPercent) || 18,
          freight: Number(freight) || 0,
          notes: notes.trim() || `Created via Scan (${documentType}${documentNo ? ` #${documentNo}` : ""})`,
          scanSource: {
            documentNo: documentNo.trim() || undefined,
            scannedAt: new Date().toISOString(),
          },
          partyDocument: uploadedDoc
            ? {
                url: uploadedDoc.url,
                publicId: uploadedDoc.publicId,
                resourceType: uploadedDoc.resourceType,
                caption: `${documentType}${documentNo ? ` #${documentNo}` : ""} (Scanned)`,
              }
            : undefined,
        }),
      });

      const orderJson = await orderRes.json();
      if (!orderRes.ok || !orderJson.ok) {
        throw new Error(orderJson.error?.message || "Failed to create order");
      }

      router.push(`/orders/${orderJson.data.id}`);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save scanned order");
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/orders"
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <span>Scan Party PO / Quotation</span>
            </h1>
            <p className="text-xs text-slate-500">
              Upload a photo or PDF (max 10MB, 5 pages). Nothing is saved until you verify and confirm.
            </p>
          </div>
        </div>

        {dailyUsage && (
          <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 w-fit">
            Scans Today: {dailyUsage.used} / {dailyUsage.limit}
          </span>
        )}
      </div>

      {/* Upload Step */}
      {step === "upload" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 shadow-sm text-center space-y-5 max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mx-auto">
            <FileText className="w-8 h-8 text-indigo-600" />
          </div>

          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">Upload Document for AI Extraction</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Supports printed Purchase Orders, Quotations, Challans, Hindi/English invoices, and handwritten slips (JPG, PNG, WEBP, or PDF up to 10MB / 5 pages).
            </p>
          </div>

          {scanError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-left text-xs text-red-800 space-y-2">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span>{scanError}</span>
              </p>
              {allowManualFallback && uploadedDoc && (
                <button
                  type="button"
                  onClick={() => openManualFallback(uploadedDoc)}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 transition"
                >
                  Open Manual Entry Beside Uploaded Document →
                </button>
              )}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadAndScan(f);
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadAndScan(f);
            }}
          />

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={uploading || scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition disabled:opacity-60"
            >
              {uploading || scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>Capture Photo</span>
            </button>

            <button
              type="button"
              disabled={uploading || scanning}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition disabled:opacity-60"
            >
              {uploading || scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>
                {uploading ? "Uploading to Cloudinary..." : scanning ? "Scanning with AI..." : "Choose File / PDF"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Split Review Step */}
      {step === "review" && uploadedDoc && (
        <form onSubmit={handleConfirmCreateOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Uploaded Document Viewer */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm lg:sticky lg:top-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Uploaded Document Preview
              </span>
              <a
                href={uploadedDoc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Open Full Screen ↗
              </a>
            </div>

            {uploadedDoc.mimeType.includes("pdf") ? (
              <iframe
                src={uploadedDoc.url}
                title="Uploaded PO PDF"
                className="w-full h-[520px] rounded-xl border border-slate-200 bg-slate-50"
              />
            ) : (
              <div className="bg-slate-900/5 rounded-xl border border-slate-200 overflow-auto max-h-[600px] flex items-center justify-center p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={uploadedDoc.url}
                  alt="Scanned document"
                  className="w-full h-auto rounded-lg object-contain"
                />
              </div>
            )}
          </div>

          {/* Right: Editable Pre-filled Review Form */}
          <div className="lg:col-span-7 space-y-4">
            {warnings.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Review Warnings ({warnings.length})</span>
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
                {submitError}
              </div>
            )}

            {/* 1. Party Selection / Creation */}
            <div
              className={`rounded-2xl border p-4 sm:p-5 shadow-sm space-y-3 ${
                partyFlagReasons.length > 0 && !partyConfirmed
                  ? "bg-amber-50/70 border-amber-400"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span>1. Party (Customer) Match</span>
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPartyMode("existing")}
                    className={`px-3 py-1 rounded-lg font-semibold ${
                      partyMode === "existing"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Match Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartyMode("new")}
                    className={`px-3 py-1 rounded-lg font-semibold ${
                      partyMode === "new"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    + Create New Party
                  </button>
                </div>
              </div>

              {partyFlagReasons.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-100/80 border border-amber-300 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>{partyFlagReasons.join(" • ")}</div>
                  <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={partyConfirmed}
                      onChange={(e) => setPartyConfirmed(e.target.checked)}
                      className="w-4 h-4 rounded text-amber-700"
                    />
                    <span>Confirm Party</span>
                  </label>
                </div>
              )}

              {partyMode === "existing" ? (
                <div className="space-y-2 text-xs">
                  {partyCandidates.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {partyCandidates.map((pc) => (
                        <button
                          key={pc.id}
                          type="button"
                          onClick={() => setSelectedCustomerId(pc.id)}
                          className={`px-2.5 py-1 rounded-lg border font-semibold ${
                            selectedCustomerId === pc.id
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-emerald-50 text-emerald-800 border-emerald-200"
                          }`}
                        >
                          {pc.name} ({pc.matchedBy} match)
                        </button>
                      ))}
                    </div>
                  )}

                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-medium"
                  >
                    <option value="">-- Choose Existing Party --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.city ? `(${c.city})` : ""} - {c.phone}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Party Name *</label>
                    <input
                      type="text"
                      required
                      value={newParty.name}
                      onChange={(e) => setNewParty({ ...newParty, name: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Phone (10-digit) *</label>
                    <input
                      type="text"
                      required
                      value={newParty.phone}
                      onChange={(e) => setNewParty({ ...newParty, phone: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">GSTIN</label>
                    <input
                      type="text"
                      value={newParty.gstin}
                      onChange={(e) => setNewParty({ ...newParty, gstin: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">City / State</label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="City"
                        value={newParty.city}
                        onChange={(e) => setNewParty({ ...newParty, city: e.target.value })}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        placeholder="State"
                        value={newParty.state}
                        onChange={(e) => setNewParty({ ...newParty, state: e.target.value })}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Extracted Items Review */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">2. Items &amp; Product Linking</h3>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        id: crypto.randomUUID(),
                        description: "",
                        size: "",
                        hsn: "7308",
                        qty: "1",
                        unit: "NOS",
                        rate: "0",
                        confidence: 1,
                        mismatch: null,
                        productCandidates: [],
                        flagReasons: [],
                        confirmed: true,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold text-xs hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>

              <div className="space-y-3">
                {items.map((it, idx) => {
                  const needsConfirm = it.flagReasons.length > 0 && !it.confirmed;
                  return (
                    <div
                      key={it.id}
                      className={`p-3 rounded-xl border space-y-2 text-xs ${
                        needsConfirm
                          ? "bg-amber-50/80 border-amber-400"
                          : it.flagReasons.length > 0
                          ? "bg-emerald-50/40 border-emerald-300"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-700">Item #{idx + 1}</span>
                        <div className="flex items-center gap-2">
                          <select
                            value={it.productId || ""}
                            onChange={(e) => {
                              const pid = e.target.value;
                              const matched =
                                it.productCandidates.find((p) => p.productId === pid) ||
                                catalogProducts.find((p) => p.productId === pid);
                              setItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id
                                    ? {
                                        ...row,
                                        productId: pid || undefined,
                                        size: matched?.size || row.size,
                                        hsn: matched?.hsn || row.hsn,
                                        unit: matched?.unit || row.unit,
                                      }
                                    : row
                                )
                              );
                            }}
                            className="px-2 py-1 rounded-lg border border-blue-200 bg-white text-[11px] font-semibold max-w-[200px]"
                          >
                            <option value="">Link Godown Product (Optional)</option>
                            {it.productCandidates.length > 0 && (
                              <optgroup label="Top Suggested Matches">
                                {it.productCandidates.map((pc) => (
                                  <option key={pc.productId} value={pc.productId}>
                                    {pc.sku} - {pc.name} ({Math.round(pc.score * 100)}%)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="All Godown Products">
                              {catalogProducts.map((p) => (
                                <option key={p.productId} value={p.productId}>
                                  {p.sku} - {p.name} (Avail: {p.available})
                                </option>
                              ))}
                            </optgroup>
                          </select>

                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((r) => r.id !== it.id))}
                            className="p-1 text-red-500 hover:bg-red-100 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {it.flagReasons.length > 0 && (
                        <div className="p-2 rounded-lg bg-amber-100/90 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-amber-900">
                          <span>{it.flagReasons.join(" • ")}</span>
                          <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={it.confirmed}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((row) =>
                                    row.id === it.id ? { ...row, confirmed: e.target.checked } : row
                                  )
                                )
                              }
                              className="w-4 h-4 rounded text-amber-700"
                            />
                            <span>Confirm Item</span>
                          </label>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                        <input
                          type="text"
                          required
                          placeholder="Description"
                          value={it.description}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, description: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                        <input
                          type="text"
                          placeholder="Size"
                          value={it.size}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, size: e.target.value } : row
                              )
                            )
                          }
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          placeholder="Qty"
                          value={it.qty}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, qty: e.target.value } : row
                              )
                            )
                          }
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Unit"
                          value={it.unit}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, unit: e.target.value } : row
                              )
                            )
                          }
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white uppercase"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          placeholder="Rate ₹"
                          value={it.rate}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((row) =>
                                row.id === it.id ? { ...row, rate: e.target.value } : row
                              )
                            )
                          }
                          className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Taxes, Document Ref & Final Confirm */}
            <div
              className={`rounded-2xl border p-4 sm:p-5 shadow-sm space-y-3 text-xs ${
                totalsFlagReasons.length > 0 && !totalsConfirmed
                  ? "bg-amber-50/70 border-amber-400"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Doc / PO No</label>
                  <input
                    type="text"
                    value={documentNo}
                    onChange={(e) => setDocumentNo(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Freight (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={freight}
                    onChange={(e) => setFreight(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>

              {totalsFlagReasons.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>{totalsFlagReasons.join(" • ")}</div>
                  <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={totalsConfirmed}
                      onChange={(e) => setTotalsConfirmed(e.target.checked)}
                      className="w-4 h-4 rounded text-amber-700"
                    />
                    <span>Confirm Totals</span>
                  </label>
                </div>
              )}

              <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[11px] text-slate-400 block">
                    Subtotal: {formatINR(computedTotals.subtotal)} • GST: {formatINR(computedTotals.gstAmount)}
                    {printedGrandTotal !== null && ` (Doc Printed: ${formatINR(printedGrandTotal)})`}
                  </span>
                  <div className="text-lg font-extrabold font-mono">
                    Grand Total: {formatINR(computedTotals.grandTotal)}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <button
                    type="submit"
                    disabled={!canCreateOrder}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-600 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center gap-2 shadow transition"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : unconfirmedCount > 0 ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Create Order</span>
                  </button>
                  {unconfirmedCount > 0 && (
                    <span className="text-[10px] text-amber-300 font-semibold">
                      Confirm {unconfirmedCount} highlighted section(s) above to enable
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

export default function ScanOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      }
    >
      <ScanOrderContent />
    </Suspense>
  );
}
