"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { 
  Boxes, 
  Search, 
  PlusCircle, 
  SlidersHorizontal, 
  AlertTriangle, 
  History, 
  Download, 
  Upload, 
  Loader2, 
  X, 
  Package, 
  ShieldCheck
} from "lucide-react";
import { formatINR, formatDateIST } from "@/lib/totals";

interface ProductStock {
  productId: string;
  sku: string;
  name: string;
  size?: string;
  unit: string;
  category: "FINISHED" | "RAW";
  minStockLevel: number;
  godownLocation?: string;
  defaultRate: number;
  onHand: number;
  reserved: number;
  available: number;
  isLowStock: boolean;
  isActive: boolean;
}

interface StockMovementItem {
  id: string;
  product: { id: string; sku: string; name: string; unit: string; category: string } | null;
  type: string;
  qty: number;
  note?: string;
  reason?: string;
  orderId?: string | null;
  byUser: { name: string; role: string } | null;
  at: string;
}

interface ReservationDetail {
  orderId: string;
  quotationNo: string;
  customerId: string;
  customerName: string;
  reservedQty: number;
  stage: string;
  quotationDate: string;
}

export default function GodownPage() {
  const [products, setProducts] = useState<ProductStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | "FINISHED" | "RAW" | "LOW_STOCK">("ALL");
  const [isAdmin, setIsAdmin] = useState(false);

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showMovementsModal, setShowMovementsModal] = useState(false);
  const [showReservationsModal, setShowReservationsModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  // Selected item for modals
  const [activeProduct, setActiveProduct] = useState<ProductStock | null>(null);
  const [movements, setMovements] = useState<StockMovementItem[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [reservations, setReservations] = useState<ReservationDetail[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(false);

  // Form states
  const [createForm, setCreateForm] = useState({
    name: "",
    sku: "",
    size: "",
    hsn: "7308",
    unit: "NOS",
    category: "FINISHED",
    defaultRate: "",
    gstPercent: "18",
    minStockLevel: "0",
    openingStock: "0",
    godownLocation: "",
  });
  const [submittingCreate, setSubmittingCreate] = useState(false);

  const [adjustForm, setAdjustForm] = useState({
    productId: "",
    type: "ADJUSTMENT_IN",
    qty: "",
    reason: "",
    note: "",
  });
  const [submittingAdjust, setSubmittingAdjust] = useState(false);

  const [csvText, setCsvText] = useState("");
  const [submittingImport, setSubmittingImport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check admin role
  useEffect(() => {
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) setIsAdmin(true);
      })
      .catch(() => {});
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedCategory === "FINISHED" || selectedCategory === "RAW") {
        params.set("category", selectedCategory);
      }
      if (selectedCategory === "LOW_STOCK") {
        params.set("lowStockOnly", "true");
      }
      if (search.trim()) {
        params.set("search", search.trim());
      }

      const res = await fetch(`/api/godown/products?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setProducts(json.data.products);
      }
    } catch (err) {
      console.error("Failed to load products:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProducts();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchProducts]);

  // View movement history
  const handleOpenMovements = async (product?: ProductStock) => {
    setActiveProduct(product || null);
    setShowMovementsModal(true);
    setLoadingMovements(true);
    try {
      const url = product
        ? `/api/godown/movements?productId=${product.productId}`
        : `/api/godown/movements`;
      const res = await fetch(url);
      const json = await res.json();
      if (json.ok) {
        setMovements(json.data.movements);
      }
    } catch (err) {
      console.error("Failed to load movements:", err);
    } finally {
      setLoadingMovements(false);
    }
  };

  // View reservation details (admin only)
  const handleOpenReservations = async (product: ProductStock) => {
    if (!isAdmin) return;
    setActiveProduct(product);
    setShowReservationsModal(true);
    setLoadingReservations(true);
    try {
      const res = await fetch(`/api/godown/products/${product.productId}`);
      const json = await res.json();
      if (json.ok) {
        setReservations(json.data.reservations || []);
      }
    } catch (err) {
      console.error("Failed to load reservations:", err);
    } finally {
      setLoadingReservations(false);
    }
  };

  // Submit Create Product
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittingCreate(true);
    try {
      const res = await fetch("/api/godown/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to create product");
      }
      setShowCreateModal(false);
      setCreateForm({
        name: "",
        sku: "",
        size: "",
        hsn: "7308",
        unit: "NOS",
        category: "FINISHED",
        defaultRate: "",
        gstPercent: "18",
        minStockLevel: "0",
        openingStock: "0",
        godownLocation: "",
      });
      fetchProducts();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Error creating product");
    } finally {
      setSubmittingCreate(false);
    }
  };

  // Submit Stock Adjustment
  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittingAdjust(true);
    try {
      const res = await fetch("/api/godown/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(adjustForm),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to adjust stock");
      }
      setShowAdjustModal(false);
      setAdjustForm({
        productId: "",
        type: "ADJUSTMENT_IN",
        qty: "",
        reason: "",
        note: "",
      });
      fetchProducts();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Error adjusting stock");
    } finally {
      setSubmittingAdjust(false);
    }
  };

  // Submit CSV Import
  const handleImportCSV = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittingImport(true);
    try {
      // Parse CSV lines: sku,name,size,hsn,unit,category,defaultRate,minStockLevel,openingStock,godownLocation
      const lines = csvText.trim().split("\n").filter(Boolean);
      if (lines.length === 0) {
        throw new Error("CSV text khali hai");
      }

      const rows = lines.map((line) => {
        const parts = line.split(",").map((p) => p.trim());
        return {
          sku: parts[0] || "",
          name: parts[1] || "",
          size: parts[2] || "",
          hsn: parts[3] || "7308",
          unit: parts[4] || "NOS",
          category: parts[5] || "FINISHED",
          defaultRate: Number(parts[6]) || 0,
          minStockLevel: Number(parts[7]) || 0,
          openingStock: Number(parts[8]) || 0,
          godownLocation: parts[9] || "",
        };
      });

      const res = await fetch("/api/godown/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Import failed");
      }
      alert(`Import safal raha! ${json.data.imported} items import hue, ${json.data.skipped} skip hue.`);
      setShowImportModal(false);
      setCsvText("");
      fetchProducts();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Error importing CSV");
    } finally {
      setSubmittingImport(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    const headers = ["SKU,Name,Size,Category,Location,Unit,MinStock,OnHand,Reserved,Available,Rate"];
    const rows = products.map((p) =>
      `"${p.sku}","${p.name}","${p.size || ""}","${p.category}","${p.godownLocation || ""}","${p.unit}",${p.minStockLevel},${p.onHand},${p.reserved},${p.available},${p.defaultRate}`
    );
    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `godown-stock-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Aggregates for top cards
  const stats = useMemo(() => {
    let totalOnHand = 0;
    let totalReserved = 0;
    let lowStockCount = 0;
    for (const p of products) {
      totalOnHand += p.onHand;
      totalReserved += p.reserved;
      if (p.isLowStock) lowStockCount++;
    }
    return {
      productCount: products.length,
      totalOnHand,
      totalReserved,
      lowStockCount,
    };
  }, [products]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Boxes className="w-7 h-7 text-orange-600" />
            <span>Godown &amp; Stock Master</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Company-wide stock levels: On Hand, Reserved, live Available quantity aur stock movement ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleOpenMovements()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
          >
            <History className="w-4 h-4 text-slate-500" />
            <span>Movement History</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          {isAdmin && (
            <>
              <button
                onClick={() => {
                  setErrorMsg(null);
                  setShowImportModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
              >
                <Upload className="w-4 h-4 text-blue-600" />
                <span>Import CSV</span>
              </button>

              <button
                onClick={() => {
                  setErrorMsg(null);
                  setAdjustForm({
                    productId: products[0]?.productId || "",
                    type: "ADJUSTMENT_IN",
                    qty: "",
                    reason: "",
                    note: "",
                  });
                  setShowAdjustModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-sm transition"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Adjustment</span>
              </button>

              <button
                onClick={() => {
                  setErrorMsg(null);
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ Naya Product</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs text-slate-500 font-medium">Total Products</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.productCount}</p>
          <span className="text-[11px] text-slate-400">Master Catalog</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs text-slate-500 font-medium">Total On Hand Stock</p>
          <p className="text-2xl font-bold text-blue-700 mt-1">{stats.totalOnHand.toLocaleString("en-IN")}</p>
          <span className="text-[11px] text-blue-500">Godown me maujood</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs text-slate-500 font-medium">Total Reserved Stock</p>
          <p className="text-2xl font-bold text-purple-700 mt-1">{stats.totalReserved.toLocaleString("en-IN")}</p>
          <span className="text-[11px] text-purple-500">Active orders ke liye</span>
        </div>

        <div className={`p-4 rounded-xl border shadow-sm ${
          stats.lowStockCount > 0 ? "bg-amber-50 border-amber-300" : "bg-white border-slate-200"
        }`}>
          <p className="text-xs text-slate-500 font-medium">Low Stock Alerts</p>
          <p className={`text-2xl font-bold mt-1 ${stats.lowStockCount > 0 ? "text-amber-700" : "text-slate-900"}`}>
            {stats.lowStockCount}
          </p>
          <span className={`text-[11px] ${stats.lowStockCount > 0 ? "text-amber-600 font-medium" : "text-slate-400"}`}>
            {stats.lowStockCount > 0 ? "Stock limit se kam hai" : "Sabhi items safe level par"}
          </span>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          <button
            onClick={() => setSelectedCategory("ALL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              selectedCategory === "ALL" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Sabhi Items
          </button>
          <button
            onClick={() => setSelectedCategory("FINISHED")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              selectedCategory === "FINISHED" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Finished Goods
          </button>
          <button
            onClick={() => setSelectedCategory("RAW")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              selectedCategory === "RAW" ? "bg-amber-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Raw Materials
          </button>
          <button
            onClick={() => setSelectedCategory("LOW_STOCK")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              selectedCategory === "LOW_STOCK" ? "bg-red-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Low Stock ({stats.lowStockCount})
          </button>
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search SKU, item name, size..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Product Stock Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
            <span className="text-sm">Godown stock load ho raha hai...</span>
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center text-slate-500">
            <Package className="w-12 h-12 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-700">Koi product nahi mila</p>
            <p className="text-xs text-slate-400 mt-1">
              Filter badal kar dekhein ya admin se naye products add karne ko bolein.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">SKU &amp; Item Name</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Location</th>
                  <th className="px-3 py-3 text-right">Min Stock</th>
                  <th className="px-3 py-3 text-right">On Hand</th>
                  <th className="px-3 py-3 text-right">Reserved</th>
                  <th className="px-3 py-3 text-right font-bold text-slate-900">Available</th>
                  <th className="px-4 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.productId} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <span className="font-mono text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded text-[11px] border border-blue-200">
                          {p.sku}
                        </span>
                        <span>{p.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                        {p.size && <span>Size: {p.size}</span>}
                        <span>Unit: {p.unit}</span>
                        {p.defaultRate > 0 && <span>Rate: {formatINR(p.defaultRate)}</span>}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded ${
                        p.category === "FINISHED" 
                          ? "bg-blue-100 text-blue-800 border border-blue-200" 
                          : "bg-amber-100 text-amber-800 border border-amber-200"
                      }`}>
                        {p.category}
                      </span>
                    </td>

                    <td className="px-3 py-3 text-slate-600">
                      {p.godownLocation ? (
                        <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {p.godownLocation}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">-</span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-right font-mono text-slate-500">
                      {p.minStockLevel} {p.unit}
                    </td>

                    <td className="px-3 py-3 text-right">
                      <span className={`font-mono font-semibold ${
                        p.isLowStock ? "text-amber-700 font-bold" : "text-slate-900"
                      }`}>
                        {p.onHand} {p.unit}
                      </span>
                      {p.isLowStock && (
                        <div className="text-[10px] text-red-600 flex items-center justify-end gap-0.5 font-medium">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Low Stock</span>
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-3 text-right">
                      {isAdmin && p.reserved > 0 ? (
                        <button
                          onClick={() => handleOpenReservations(p)}
                          className="font-mono font-semibold text-purple-700 hover:underline hover:text-purple-900 cursor-pointer"
                          title="Click to view party reservation breakdown (Admin Only)"
                        >
                          {p.reserved} {p.unit}
                        </button>
                      ) : (
                        <span className="font-mono text-slate-600">
                          {p.reserved} {p.unit}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-right">
                      <span className={`font-mono font-bold text-sm px-2 py-0.5 rounded ${
                        p.available > 0 
                          ? "text-emerald-700 bg-emerald-50 border border-emerald-200" 
                          : "text-red-700 bg-red-50 border border-red-200"
                      }`}>
                        {p.available} {p.unit}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => handleOpenMovements(p)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition"
                          title="Movement History dekhein"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => {
                              setErrorMsg(null);
                              setAdjustForm({
                                productId: p.productId,
                                type: "ADJUSTMENT_IN",
                                qty: "",
                                reason: "",
                                note: "",
                              });
                              setShowAdjustModal(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 transition"
                            title="Stock Adjust karein"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: Create Product (Admin Only) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-blue-600" />
                <span>Naya Product Master Banayein</span>
              </h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateProduct} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU / Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SP-900-600"
                    value={createForm.sku}
                    onChange={(e) => setCreateForm({ ...createForm, sku: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={createForm.category}
                    onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  >
                    <option value="FINISHED">FINISHED (Finished Goods)</option>
                    <option value="RAW">RAW (Raw Material / Steel)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product Description / Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Shuttering Plate 900x600 mm"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Size / Dimension</label>
                  <input
                    type="text"
                    placeholder="e.g. 900x600 mm"
                    value={createForm.size}
                    onChange={(e) => setCreateForm({ ...createForm, size: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                  <select
                    value={createForm.unit}
                    onChange={(e) => setCreateForm({ ...createForm, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  >
                    <option value="NOS">NOS</option>
                    <option value="KG">KG</option>
                    <option value="MTR">MTR</option>
                    <option value="SET">SET</option>
                    <option value="SQM">SQM</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">HSN Code</label>
                  <input
                    type="text"
                    value={createForm.hsn}
                    onChange={(e) => setCreateForm({ ...createForm, hsn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Default Rate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="450"
                    value={createForm.defaultRate}
                    onChange={(e) => setCreateForm({ ...createForm, defaultRate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Stock Alert Level</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 50"
                    value={createForm.minStockLevel}
                    onChange={(e) => setCreateForm({ ...createForm, minStockLevel: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Initial Opening Stock</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 100"
                    value={createForm.openingStock}
                    onChange={(e) => setCreateForm({ ...createForm, openingStock: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Godown Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Shed 1 - Bay B"
                    value={createForm.godownLocation}
                    onChange={(e) => setCreateForm({ ...createForm, godownLocation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCreate}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {submittingCreate && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Product</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Stock Adjustment (Admin Only) */}
      {showAdjustModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-amber-600" />
                <span>Stock Adjustment (Admin Only)</span>
              </h2>
              <button
                onClick={() => setShowAdjustModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleAdjustStock} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product Select Karein *</label>
                <select
                  required
                  value={adjustForm.productId}
                  onChange={(e) => setAdjustForm({ ...adjustForm, productId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium"
                >
                  <option value="">-- Choose Product --</option>
                  {products.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.sku} - {p.name} (On Hand: {p.onHand} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Action Type *</label>
                  <select
                    value={adjustForm.type}
                    onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  >
                    <option value="ADJUSTMENT_IN">+ Stock Add (IN)</option>
                    <option value="ADJUSTMENT_OUT">- Stock Reduce (OUT)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="e.g. 20"
                    value={adjustForm.qty}
                    onChange={(e) => setAdjustForm({ ...adjustForm, qty: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Reason (Karan zaroori hai) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Physical count discrepancy / Damaged items written off"
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Additional Note (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Detailed remarks..."
                  value={adjustForm.note}
                  onChange={(e) => setAdjustForm({ ...adjustForm, note: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAdjust}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {submittingAdjust && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Record Adjustment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Movement History Ledger */}
      {showMovementsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-5 h-5 text-blue-600" />
                  <span>Stock Movement Ledger</span>
                </h2>
                {activeProduct && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Item: <span className="font-semibold text-slate-800">{activeProduct.sku} - {activeProduct.name}</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowMovementsModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mt-4">
              {loadingMovements ? (
                <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span className="text-xs">Ledger movements load ho rahe hain...</span>
                </div>
              ) : movements.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Koi stock movement record nahi mila.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Date / Time (IST)</th>
                        {!activeProduct && <th className="px-3 py-2">Product</th>}
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2">Reason / Note</th>
                        <th className="px-3 py-2">Recorded By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {movements.map((m) => {
                        const isPositive = [
                          "OPENING",
                          "PURCHASE",
                          "PRODUCTION",
                          "RETURN",
                          "ADJUSTMENT_IN",
                        ].includes(m.type);

                        return (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 whitespace-nowrap text-slate-500 font-mono text-[11px]">
                              {formatDateIST(m.at)}
                            </td>
                            {!activeProduct && (
                              <td className="px-3 py-2">
                                <span className="font-semibold text-slate-900">{m.product?.sku}</span>
                                <div className="text-[10px] text-slate-400">{m.product?.name}</div>
                              </td>
                            )}
                            <td className="px-3 py-2">
                              <span className={`inline-block px-1.5 py-0.5 text-[10px] font-bold rounded ${
                                isPositive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}>
                                {m.type}
                              </span>
                            </td>
                            <td className={`px-3 py-2 text-right font-mono font-bold ${
                              isPositive ? "text-emerald-700" : "text-red-700"
                            }`}>
                              {isPositive ? `+${m.qty}` : `-${m.qty}`}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {m.reason && <span className="font-medium text-slate-900">{m.reason}</span>}
                              {m.note && <div className="text-[10px] text-slate-500">{m.note}</div>}
                            </td>
                            <td className="px-3 py-2 text-slate-500 text-[11px]">
                              {m.byUser?.name || "System"} ({m.byUser?.role || "user"})
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Reservation Details Breakdown (Admin Only) */}
      {showReservationsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-purple-600" />
                  <span>Reserved Stock Party Breakdown</span>
                </h2>
                {activeProduct && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Item: <span className="font-semibold text-slate-800">{activeProduct.sku} - {activeProduct.name}</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setShowReservationsModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mt-4">
              {loadingReservations ? (
                <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
                  <span className="text-xs">Reservation data load ho raha hai...</span>
                </div>
              ) : reservations.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Is item par koi active order reservation nahi hai.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Quotation No</th>
                        <th className="px-3 py-2">Party Name</th>
                        <th className="px-3 py-2">Stage</th>
                        <th className="px-3 py-2 text-right">Reserved Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reservations.map((r) => (
                        <tr key={r.orderId} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono font-bold text-blue-600">
                            {r.quotationNo}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {r.customerName}
                          </td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                              {r.stage}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-purple-700">
                            {r.reservedQty} {activeProduct?.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: CSV Import (Admin Only) */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Upload className="w-5 h-5 text-blue-600" />
                <span>Import Products via CSV</span>
              </h2>
              <button
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleImportCSV} className="mt-4 space-y-3 text-xs">
              <div>
                <p className="text-slate-500 mb-2 leading-relaxed">
                  Har line me comma-separated values daalein format ke mutabiq:<br />
                  <code className="text-blue-700 font-mono bg-blue-50 px-1 py-0.5 rounded">
                    SKU,Name,Size,HSN,Unit,Category,DefaultRate,MinStock,OpeningStock,Location
                  </code>
                </p>
                <textarea
                  rows={8}
                  required
                  placeholder={`SP-900-600,Shuttering Plate 900x600,900x600 mm,7308,NOS,FINISHED,450,50,100,Shed 1\nCP-30,Cuplock Standard 3.0 m,3.0 m,7308,NOS,FINISHED,620,30,50,Shed 2`}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full font-mono text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingImport}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {submittingImport && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Import Data</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
