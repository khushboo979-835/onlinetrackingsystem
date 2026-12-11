"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { 
  ArrowLeft, 
  Plus, 
  Trash2, 
  Loader2, 
  AlertCircle, 
  Building2, 
  Sparkles,
  Save,
  FileText,
  Camera,
  UserPlus,
  X
} from "lucide-react";
import { calculateOrderTotals, formatINR } from "@/lib/totals";

interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  city: string;
  state: string;
}

interface ProductCatalogItem {
  productId: string;
  sku: string;
  name: string;
  size?: string;
  hsn?: string;
  unit: string;
  category: string;
  defaultRate: number;
  gstPercent?: number;
  onHand: number;
  reserved: number;
  available: number;
}

interface ItemRow {
  id: string;
  productId?: string;
  description: string;
  size: string;
  hsn: string;
  qty: number | "";
  unit: string;
  rate: number | "";
  onHand?: number;
  reserved?: number;
  available?: number;
  isScanned?: boolean;
}

// Quick shortcuts for common manufacturing items
const QUICK_ITEMS = [
  { desc: "Shuttering Plate 900x600 mm", size: "900x600 mm", unit: "NOS", rate: 450 },
  { desc: "Shuttering Plate 1200x600 mm", size: "1200x600 mm", unit: "NOS", rate: 580 },
  { desc: "Cuplock Standard 3.0 m", size: "3.0 m", unit: "NOS", rate: 620 },
  { desc: "Cuplock Ledger 1.5 m", size: "1.5 m", unit: "NOS", rate: 310 },
  { desc: "Adjustable Prop 2.0m - 3.5m", size: "2.0 - 3.5 m", unit: "NOS", rate: 850 },
  { desc: "U-Head Jack 450 mm", size: "450 mm", unit: "NOS", rate: 260 },
];

export default function NewOrderPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedCustomerId = searchParams.get("customerId") || "";

  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(preselectedCustomerId);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<ProductCatalogItem[]>([]);

  // Inline Quick-Add Party Modal State
  const [showAddPartyModal, setShowAddPartyModal] = useState(false);
  const [quickParty, setQuickParty] = useState({
    name: "",
    phone: "",
    contactPerson: "",
    city: "",
    state: "",
    gstin: "",
  });
  const [creatingParty, setCreatingParty] = useState(false);
  const [partyModalError, setPartyModalError] = useState<string | null>(null);

  const createRowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // Form Fields
  const [items, setItems] = useState<ItemRow[]>([
    {
      id: "1",
      description: "Shuttering Plate 900x600 mm",
      size: "900x600 mm",
      hsn: "7308",
      qty: 100,
      unit: "NOS",
      rate: 450,
    },
  ]);
  const [discountPercent, setDiscountPercent] = useState<number | "">(0);
  const [gstPercent, setGstPercent] = useState<number | "">(18);
  const [freight, setFreight] = useState<number | "">(0);
  const [advancePercent, setAdvancePercent] = useState<number | "">(50);
  const [terms, setTerms] = useState(
    "1. Payment: 50% advance along with confirmed order.\n2. GST 18% extra as applicable.\n3. Freight extra at actuals.\n4. Delivery within 7-10 working days from date of advance receipt."
  );
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  // Document Scanning State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const handleScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsScanning(true);
      setError(null);
      setScanNotice("Uploading and scanning PO document...");

      // 1. Authorize upload
      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "scan",
          fileSize: file.size,
          fileType: file.type,
        }),
      });

      const signJson = await signRes.json();
      if (!signJson.ok) {
        throw new Error(signJson.error?.message || "Upload authorization failed");
      }

      const { signature, timestamp, apiKey, cloudName, folder } = signJson.data;

      // 2. Direct upload to Cloudinary (or mock fallback if in mock config)
      let fileUrl = "";
      if (cloudName === "mock_cloud" || apiKey === "123456789012345") {
        // Mock upload url
        fileUrl = `https://res.cloudinary.com/demo/image/upload/sample.jpg`;
      } else {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("api_key", apiKey);
        formData.append("timestamp", timestamp.toString());
        formData.append("signature", signature);
        formData.append("folder", folder);

        const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
          method: "POST",
          body: formData,
        });

        const uploadJson = await uploadRes.json();
        fileUrl = uploadJson.secure_url || uploadJson.url || "";
        if (!uploadRes.ok || !fileUrl) {
          throw new Error(uploadJson?.error?.message || "Failed to upload document for scanning");
        }
      }

      // 3. Call OCR Scan API
      setScanNotice("AI Claude is extracting items from your document...");
      const scanRes = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl, mimeType: file.type }),
      });

      const scanResult = await scanRes.json();
      if (!scanResult.ok) {
        throw new Error(scanResult.error?.message || "Document scan failed");
      }

      const extracted = scanResult.data;

      // Match Party
      if (extracted.partyName) {
        const found = customers.find(
          (c) =>
            (extracted.gstin && c.name.toLowerCase().includes(extracted.partyName.toLowerCase())) ||
            c.name.toLowerCase().includes(extracted.partyName.toLowerCase()) ||
            extracted.partyName.toLowerCase().includes(c.name.toLowerCase())
        );
        if (found) {
          setSelectedCustomerId(found.id);
          setScanNotice(`Matched Party: "${found.name}". Scanned items have been added.`);
        } else {
          setScanNotice(`Scanned Party: "${extracted.partyName}". Please select the party from the list.`);
        }
      }

      // Add Extracted Items
      if (Array.isArray(extracted.items) && extracted.items.length > 0) {
        const newRows: ItemRow[] = extracted.items.map((it: { description?: string; size?: string; hsn?: string; qty?: number; unit?: string; rate?: number }, idx: number) => ({
          id: `scanned-${Date.now()}-${idx}`,
          description: it.description || "Scanned Item",
          size: it.size || "",
          hsn: it.hsn || "7308",
          qty: Number(it.qty) || 1,
          unit: it.unit || "NOS",
          rate: Number(it.rate) || 0,
          isScanned: true,
        }));

        setItems((prev) => {
          if (prev.length === 1 && (!prev[0].description || prev[0].description === "Shuttering Plate 900x600 mm")) {
            return newRows;
          }
          return [...prev, ...newRows];
        });
      }
    } catch (err: unknown) {
      console.error("Scan error:", err);
      setError((err as Error)?.message || "Failed to scan document");
      setScanNotice(null);
    } finally {
      setIsScanning(false);
      if (e.target) e.target.value = "";
    }
  };

  // Load customer list and godown product catalog
  useEffect(() => {
    fetch("/api/customers?limit=200")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setCustomers(json.data.customers);
          if (preselectedCustomerId) {
            setSelectedCustomerId(preselectedCustomerId);
          }
        } else {
          setCustomersError(json.error?.message || "Failed to load parties");
        }
      })
      .catch((err) => {
        console.error("Error loading customers:", err);
        setCustomersError("Failed to load parties. Please refresh the page.");
      })
      .finally(() => setLoadingCustomers(false));

    fetch("/api/godown/products")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setCatalogProducts(json.data.products);
        }
      })
      .catch((err) => console.error("Error loading godown catalog:", err));
  }, [preselectedCustomerId]);

  // Live Totals Calculation
  const computedTotals = useMemo(() => {
    const validItems = items.map((it) => ({
      description: it.description,
      size: it.size,
      hsn: it.hsn,
      qty: Number(it.qty) || 0,
      unit: it.unit,
      rate: Number(it.rate) || 0,
    }));

    return calculateOrderTotals(
      validItems,
      Number(discountPercent) || 0,
      Number(gstPercent) || 0,
      Number(freight) || 0
    );
  }, [items, discountPercent, gstPercent, freight]);

  const handleSelectProduct = (itemId: string, selectedProdId: string) => {
    const prod = catalogProducts.find((p) => p.productId === selectedProdId);
    if (!prod) return;

    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        return {
          ...it,
          productId: prod.productId,
          description: prod.name,
          size: prod.size || "",
          hsn: prod.hsn || it.hsn || "7308",
          unit: prod.unit,
          rate: prod.defaultRate || it.rate,
          onHand: prod.onHand,
          reserved: prod.reserved,
          available: prod.available,
        };
      })
    );
  };

  const handleCreateQuickParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingParty) return;

    if (quickParty.name.trim().length < 2) {
      setPartyModalError("Party name must be at least 2 characters");
      return;
    }

    if (!quickParty.phone.trim()) {
      setPartyModalError("Mobile number is required");
      return;
    }

    setCreatingParty(true);
    setPartyModalError(null);

    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: quickParty.name.trim(),
          phone: quickParty.phone.trim(),
          contactPerson: quickParty.contactPerson.trim() || undefined,
          city: quickParty.city.trim() || undefined,
          state: quickParty.state.trim() || undefined,
          gstin: quickParty.gstin.trim().toUpperCase() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to save party");
      }

      const created: CustomerOption = {
        id: json.data.id,
        name: json.data.name,
        phone: json.data.phone,
        city: quickParty.city.trim(),
        state: quickParty.state.trim(),
      };

      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setError(null);
      setQuickParty({ name: "", phone: "", contactPerson: "", city: "", state: "", gstin: "" });
      setShowAddPartyModal(false);
    } catch (err: unknown) {
      setPartyModalError(err instanceof Error ? err.message : "Failed to save party");
    } finally {
      setCreatingParty(false);
    }
  };

  const handleAddItem = (preset?: typeof QUICK_ITEMS[0]) => {
    const emptyIdx = preset
      ? items.findIndex((it) => !it.description.trim() && Number(it.rate) === 0)
      : -1;

    if (preset && emptyIdx !== -1) {
      setItems((prev) =>
        prev.map((it, idx) =>
          idx === emptyIdx
            ? {
                ...it,
                description: preset.desc,
                size: preset.size,
                unit: preset.unit,
                qty: Number(it.qty) > 0 ? it.qty : 1,
                rate: preset.rate,
              }
            : it
        )
      );
      return;
    }

    const newItem: ItemRow = {
      id: createRowId(),
      description: preset ? preset.desc : "",
      size: preset ? preset.size : "",
      hsn: "7308",
      qty: 1,
      unit: preset ? preset.unit : "NOS",
      rate: preset ? preset.rate : 0,
    };
    setItems((prev) => [...prev, newItem]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      setError("At least one item is required");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleItemChange = (id: string, field: keyof ItemRow, val: string | number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return { ...it, [field]: val };
      })
    );
  };

  const showFormError = (msg: string) => {
    setError(msg);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return; // Prevent double submit

    if (!selectedCustomerId) {
      showFormError("Please select a party (customer) first, or click '+ Add New Party' to add one.");
      return;
    }

    const hasEmptyDescription = items.some((it) => !it.description.trim());
    if (hasEmptyDescription) {
      showFormError("All items must have a description");
      return;
    }

    const hasInvalidQty = items.some((it) => !(Number(it.qty) > 0));
    if (hasInvalidQty) {
      showFormError("All items must have a quantity greater than 0");
      return;
    }

    const hasInvalidRate = items.some((it) => Number(it.rate) < 0 || it.rate === "");
    if (hasInvalidRate) {
      showFormError("Please enter a valid rate (0 or greater) for all items");
      return;
    }

    const parsedAdvance = advancePercent === "" ? 50 : Number(advancePercent);
    if (parsedAdvance < 0 || parsedAdvance > 100) {
      showFormError("Required Advance (%) must be between 0 and 100");
      return;
    }

    setError(null);
    setSaving(true);

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          customerId: selectedCustomerId,
          items: items.map((it) => ({
            productId: it.productId,
            description: it.description.trim(),
            size: it.size.trim(),
            hsn: it.hsn.trim() || "7308",
            qty: Number(it.qty) || 0,
            unit: it.unit.trim().toUpperCase() || "NOS",
            rate: Number(it.rate) || 0,
          })),
          discountPercent: Number(discountPercent) || 0,
          gstPercent: Number(gstPercent) || 0,
          freight: Number(freight) || 0,
          advanceRequiredPercent: parsedAdvance,
          terms: terms.trim(),
          notes: notes.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to save quotation");
      }

      router.push(`/orders/${json.data.id}`);
      router.refresh();
    } catch (err: unknown) {
      showFormError(err instanceof Error ? err.message : "Save error");
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/orders"
          className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Create New Quotation</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a party, add items, and generate an automatic quotation number.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-700 text-sm">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Could Not Create Quotation</p>
            <p className="text-xs text-red-600 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      <form noValidate onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Customer Selection */}
        <div
          className={`bg-white p-6 rounded-2xl border shadow-sm space-y-4 ${
            error && !selectedCustomerId ? "border-red-300 ring-2 ring-red-100" : "border-slate-200"
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-600" />
              <span>1. Select Party (Customer)</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setPartyModalError(null);
                setShowAddPartyModal(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add New Party</span>
            </button>
          </div>

          {customersError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {customersError}
            </div>
          )}

          {loadingCustomers ? (
            <p className="text-xs text-slate-400">Loading parties...</p>
          ) : customers.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-900">No parties added yet</p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Add a party first to select it and generate this quotation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPartyModalError(null);
                  setShowAddPartyModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition shadow-sm flex-shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add New Party</span>
              </button>
            </div>
          ) : (
            <div>
              <select
                required
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  if (e.target.value && error?.includes("select a party")) {
                    setError(null);
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">-- Select Party --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone}) {c.city ? `• ${c.city}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Step 2: Items Table */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-800">2. Item Details</h3>
              <p className="text-xs text-slate-400">Enter material description, size, quantity, and unit rate.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Scan PO / Order Document button */}
              <input
                type="file"
                ref={fileInputRef}
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={handleScanFile}
              />
              <button
                type="button"
                disabled={isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 flex items-center gap-1.5 transition shadow-sm disabled:opacity-60"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Scanning PO...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Scan PO / Doc</span>
                  </>
                )}
              </button>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-400 font-medium flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Quick:
                </span>
                {QUICK_ITEMS.map((preset) => (
                  <button
                    type="button"
                    key={preset.desc}
                    onClick={() => handleAddItem(preset)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                  >
                    + {preset.desc.split(" ")[0]} {preset.size}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {scanNotice && (
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <span>{scanNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setScanNotice(null)}
                className="text-indigo-500 hover:text-indigo-800 font-bold ml-2"
              >
                ✕
              </button>
            </div>
          )}

          <div className="space-y-3">
            {items.map((item, index) => {
              const lineAmount = (Number(item.qty) || 0) * (Number(item.rate) || 0);

              return (
                <div
                  key={item.id}
                  className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                >
                  <div className="sm:col-span-4">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600 flex items-center">
                        <span>Item #{index + 1} Description</span>
                        <span className="text-red-500 ml-0.5">*</span>
                        {item.isScanned && (
                          <span className="ml-2 px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-100 text-indigo-700">
                            AI Scanned
                          </span>
                        )}
                      </label>
                      {catalogProducts.length > 0 && (
                        <select
                          className="text-[10px] text-blue-600 font-semibold bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 max-w-[150px] truncate"
                          value={item.productId || ""}
                          onChange={(e) => handleSelectProduct(item.id, e.target.value)}
                        >
                          <option value="">Select Godown Item...</option>
                          {catalogProducts.map((p) => (
                            <option key={p.productId} value={p.productId}>
                              {p.sku} (Avail: {p.available})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Shuttering Plate"
                      value={item.description}
                      onChange={(e) => handleItemChange(item.id, "description", e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Size</label>
                    <input
                      type="text"
                      placeholder="900x600 mm"
                      value={item.size}
                      onChange={(e) => handleItemChange(item.id, "size", e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quantity</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={item.qty}
                        onChange={(e) => handleItemChange(item.id, "qty", e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono bg-white"
                      />
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => handleItemChange(item.id, "unit", e.target.value)}
                        className="w-16 px-1.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold uppercase bg-white text-center"
                      />
                    </div>
                    {item.productId && item.available !== undefined && (
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          Number(item.qty) > item.available
                            ? "text-amber-700 font-semibold"
                            : "text-emerald-700"
                        }`}
                      >
                        Available: {item.available} {item.unit}
                        {Number(item.qty) > item.available && " (exceeds current stock)"}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={item.rate}
                      onChange={(e) => handleItemChange(item.id, "rate", e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0">
                    <div className="text-right">
                      <span className="block text-[10px] uppercase font-semibold text-slate-400">Amount</span>
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {formatINR(lineAmount)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 transition"
                      title="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {item.productId && (
                    <div className="sm:col-span-12 mt-1 flex flex-wrap items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
                      <span className="font-semibold text-slate-700">Live Godown Stock:</span>
                      <span className={`font-mono font-bold ${
                        (item.available || 0) > 0 ? "text-emerald-700" : "text-amber-700"
                      }`}>
                        {item.available ?? 0} {item.unit} Available
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-500 font-mono">On Hand: {item.onHand ?? 0}</span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-500 font-mono">Reserved: {item.reserved ?? 0}</span>
                      {Number(item.qty) > (item.available || 0) && (
                        <span className="sm:ml-auto text-amber-700 font-medium bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          ⚠ Shortfall: {Math.max(0, Number(item.qty) - (item.available || 0))} {item.unit} must be manufactured
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => handleAddItem()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Item</span>
            </button>
          </div>
        </div>

        {/* Step 3: Tax, Discount, Freight & Live Totals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-800">3. Taxes &amp; Discount</h3>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Discount (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GST (%)</label>
                <input
                  type="number"
                  min="0"
                  max="28"
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Freight Charges (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={freight}
                  onChange={(e) => setFreight(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Required Advance (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={advancePercent}
                  onChange={(e) => setAdvancePercent(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Terms &amp; Conditions</label>
              <textarea
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-700 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Internal Notes</label>
              <input
                type="text"
                placeholder="Any internal remarks..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {/* Live Summary Card */}
          <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-xl flex flex-col justify-between">
            <div>
              <h3 className="text-base font-bold text-white mb-4 pb-2 border-b border-slate-800">
                Calculation Summary (Live)
              </h3>

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-300">
                  <span>Subtotal ({computedTotals.items.length} items)</span>
                  <span className="font-mono">{formatINR(computedTotals.subtotal)}</span>
                </div>

                {computedTotals.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount ({computedTotals.discountPercent}%)</span>
                    <span className="font-mono">- {formatINR(computedTotals.discountAmount)}</span>
                  </div>
                )}

                <div className="flex justify-between text-slate-300">
                  <span>Taxable Amount</span>
                  <span className="font-mono">{formatINR(computedTotals.taxableAmount)}</span>
                </div>

                <div className="flex justify-between text-slate-300">
                  <span>GST ({computedTotals.gstPercent}%)</span>
                  <span className="font-mono">{formatINR(computedTotals.gstAmount)}</span>
                </div>

                {computedTotals.freight > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Freight</span>
                    <span className="font-mono">{formatINR(computedTotals.freight)}</span>
                  </div>
                )}

                {computedTotals.roundOff !== 0 && (
                  <div className="flex justify-between text-slate-400 text-xs">
                    <span>Round Off</span>
                    <span className="font-mono">{computedTotals.roundOff > 0 ? `+₹${computedTotals.roundOff}` : `-₹${Math.abs(computedTotals.roundOff)}`}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-slate-800">
              <div className="flex justify-between items-baseline mb-4">
                <span className="text-sm font-semibold text-slate-400">Grand Total:</span>
                <span className="text-3xl font-extrabold text-white font-mono">
                  {formatINR(computedTotals.grandTotal)}
                </span>
              </div>

              <div className="text-xs text-amber-300 bg-amber-950/40 border border-amber-800/40 p-2.5 rounded-xl mb-4">
                Advance Required ({advancePercent === "" ? 50 : Number(advancePercent)}%):{" "}
                <span className="font-mono font-bold text-white">
                  {formatINR(
                    Math.round(
                      computedTotals.grandTotal *
                        ((advancePercent === "" ? 50 : Number(advancePercent)) / 100)
                    )
                  )}
                </span>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-blue-600/30 transition flex items-center justify-center gap-2"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Generating Quotation...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-5 h-5" />
                    <span>Save &amp; Generate Quotation</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Inline Quick-Add Party Modal */}
      {showAddPartyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Add New Party</h3>
                <p className="text-xs text-slate-500">
                  Party will be saved and auto-selected for this quotation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddPartyModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuickParty} className="p-5 space-y-4">
              {partyModalError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {partyModalError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Party / Company Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Sharma Construction Pvt Ltd"
                  value={quickParty.name}
                  onChange={(e) => setQuickParty((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number (10 digits) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="9876543210"
                    value={quickParty.phone}
                    onChange={(e) => setQuickParty((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Rajesh Sharma"
                    value={quickParty.contactPerson}
                    onChange={(e) => setQuickParty((p) => ({ ...p, contactPerson: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    placeholder="e.g. Mohali"
                    value={quickParty.city}
                    onChange={(e) => setQuickParty((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    placeholder="e.g. Punjab"
                    value={quickParty.state}
                    onChange={(e) => setQuickParty((p) => ({ ...p, state: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. 22ABCDE1234F1Z5"
                  value={quickParty.gstin}
                  onChange={(e) =>
                    setQuickParty((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                <Link
                  href="/customers/new?returnTo=/orders/new"
                  className="text-xs font-medium text-slate-500 hover:text-blue-600 hover:underline"
                >
                  Open full party form →
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPartyModal(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingParty}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 flex items-center gap-1.5"
                  >
                    {creatingParty ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save & Select Party</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
