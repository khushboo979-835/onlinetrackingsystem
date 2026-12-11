"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Building2,
  Landmark,
  FileText,
  Settings as SettingsIcon,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Upload,
} from "lucide-react";
import { compressImage } from "@/lib/compress";

interface SettingsData {
  companyName: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  phone: string;
  email: string;
  logoUrl?: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId?: string;
  quotationTerms: string;
  invoiceTerms: string;
  defaultGstPercent: number;
  advanceRequiredPercent: number;
  freightGstMode: "INCLUDED" | "EXCLUDED";
  scanDailyLimitPerUser: number;
  invoicePrefix: string;
  quotationPrefix: string;
}

export default function SettingsClient() {
  const [formData, setFormData] = useState<SettingsData>({
    companyName: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    gstin: "",
    phone: "",
    email: "",
    logoUrl: "",
    bankName: "",
    accountNo: "",
    ifsc: "",
    branch: "",
    upiId: "",
    quotationTerms: "",
    invoiceTerms: "",
    defaultGstPercent: 18,
    advanceRequiredPercent: 50,
    freightGstMode: "EXCLUDED",
    scanDailyLimitPerUser: 30,
    invoicePrefix: "INV",
    quotationPrefix: "QT",
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const logoInputRef = useRef<HTMLInputElement>(null);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    if (!rawFile.type.startsWith("image/")) {
      setErrorMsg("Please select an image file (PNG, JPG, WebP) for the company logo.");
      return;
    }
    if (rawFile.size > 10 * 1024 * 1024) {
      setErrorMsg("Logo file size must not exceed 10MB.");
      return;
    }

    setUploadingLogo(true);
    setErrorMsg("");
    try {
      const compressed = await compressImage(rawFile, 800, 0.9);
      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "logo",
          fileSize: compressed.size,
          fileType: compressed.type,
        }),
      });
      const signJson = await signRes.json();
      if (!signRes.ok || !signJson.ok) {
        throw new Error(signJson.error?.message || "Failed to authorize logo upload");
      }

      const { signature, timestamp, apiKey, cloudName, folder } = signJson.data;
      const uploadForm = new FormData();
      uploadForm.append("file", compressed);
      uploadForm.append("api_key", apiKey);
      uploadForm.append("timestamp", String(timestamp));
      uploadForm.append("signature", signature);
      uploadForm.append("folder", folder);

      const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
        method: "POST",
        body: uploadForm,
      });
      const uploadJson = await uploadRes.json();
      const uploadedUrl = uploadJson.secure_url || uploadJson.url;
      if (!uploadRes.ok || !uploadedUrl) {
        throw new Error(uploadJson?.error?.message || "Logo upload failed");
      }

      setFormData((prev) => ({ ...prev, logoUrl: uploadedUrl }));
      setSuccessMsg("Logo uploaded. Click 'Save Settings' to apply it to documents.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload logo");
    } finally {
      setUploadingLogo(false);
      if (e.target) e.target.value = "";
    }
  }

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/settings");
      const data = await res.json();
      if (data.ok && data.data) {
        setFormData({
          companyName: data.data.companyName || "",
          address: data.data.address || "",
          city: data.data.city || "",
          state: data.data.state || "",
          pincode: data.data.pincode || "",
          gstin: data.data.gstin || "",
          phone: data.data.phone || "",
          email: data.data.email || "",
          logoUrl: data.data.logoUrl || "",
          bankName: data.data.bankName || "",
          accountNo: data.data.accountNo || "",
          ifsc: data.data.ifsc || "",
          branch: data.data.branch || "",
          upiId: data.data.upiId || "",
          quotationTerms: data.data.quotationTerms || "",
          invoiceTerms: data.data.invoiceTerms || "",
          defaultGstPercent: data.data.defaultGstPercent ?? 18,
          advanceRequiredPercent: data.data.advanceRequiredPercent ?? 50,
          freightGstMode: data.data.freightGstMode || "EXCLUDED",
          scanDailyLimitPerUser: data.data.scanDailyLimitPerUser ?? 30,
          invoicePrefix: data.data.invoicePrefix || "INV",
          quotationPrefix: data.data.quotationPrefix || "QT",
        });
      }
    } catch {
      setErrorMsg("Failed to load company settings.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg("");
    setErrorMsg("");

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error?.message || "Failed to update settings.");
      } else {
        setSuccessMsg("Company Settings updated successfully!");
        setTimeout(() => setSuccessMsg(""), 4000);
      }
    } catch {
      setErrorMsg("An unexpected network error occurred.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        <span className="ml-3 text-slate-600 font-medium">Loading settings...</span>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <SettingsIcon className="h-6 w-6 text-blue-600" />
            Company & System Settings
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage your company profile, invoice/quotation terms, bank accounts, and defaults.
          </p>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg flex items-center gap-2 text-sm">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg flex items-center gap-2 text-sm">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Company Profile */}
        <div className="bg-white rounded-xl border p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2 border-b pb-3">
            <Building2 className="h-5 w-5 text-blue-600" />
            Company Profile & Contact Details
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Company Legal Name *</label>
              <input
                type="text"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.companyName}
                onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                placeholder="e.g. Your Company Name Pvt Ltd"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">GSTIN *</label>
              <input
                type="text"
                required
                maxLength={15}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                value={formData.gstin}
                onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                placeholder="e.g. 22ABCDE1234F1Z5"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Full Factory / Office Address *</label>
              <input
                type="text"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="Plot No., Industrial Area, Street"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">City *</label>
              <input
                type="text"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">State *</label>
              <input
                type="text"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.state}
                onChange={(e) => setFormData({ ...formData, state: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Pincode *</label>
              <input
                type="text"
                required
                maxLength={6}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Official Phone *</label>
              <input
                type="text"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Official Email *</label>
              <input
                type="email"
                required
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Company Logo (Printed on PDFs &amp; Tracking)</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="url"
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  value={formData.logoUrl || ""}
                  onChange={(e) => setFormData({ ...formData, logoUrl: e.target.value })}
                  placeholder="https://res.cloudinary.com/.../logo.png"
                />
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleLogoUpload}
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 disabled:opacity-60"
                >
                  {uploadingLogo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                </button>
              </div>
              {formData.logoUrl && (
                <div className="mt-2 flex items-center gap-3">
                  <div className="relative h-12 w-24 border border-slate-200 rounded bg-white p-1">
                    <Image
                      src={formData.logoUrl}
                      alt="Company logo preview"
                      fill
                      className="object-contain"
                      sizes="96px"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, logoUrl: "" })}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove logo
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 2: Bank Details */}
        <div className="bg-white rounded-xl border p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2 border-b pb-3">
            <Landmark className="h-5 w-5 text-emerald-600" />
            Bank & Payment Accounts (Printed on PDFs)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Bank Name</label>
              <input
                type="text"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.bankName}
                onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                placeholder="e.g. HDFC Bank"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Account Number</label>
              <input
                type="text"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                value={formData.accountNo}
                onChange={(e) => setFormData({ ...formData, accountNo: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">IFSC Code</label>
              <input
                type="text"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                value={formData.ifsc}
                onChange={(e) => setFormData({ ...formData, ifsc: e.target.value.toUpperCase() })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Branch Name</label>
              <input
                type="text"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.branch}
                onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">UPI ID (Optional)</label>
              <input
                type="text"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.upiId || ""}
                onChange={(e) => setFormData({ ...formData, upiId: e.target.value })}
                placeholder="e.g. companyname@okhdfcbank"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Document Terms & Business Rules */}
        <div className="bg-white rounded-xl border p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2 border-b pb-3">
            <FileText className="h-5 w-5 text-indigo-600" />
            Terms, Numbering & System Defaults
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Quotation Prefix</label>
              <input
                type="text"
                maxLength={6}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                value={formData.quotationPrefix}
                onChange={(e) => setFormData({ ...formData, quotationPrefix: e.target.value.toUpperCase() })}
              />
              <p className="text-xs text-slate-400 mt-1">E.g. &quot;QT&quot; creates QT/2526/0001</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Invoice Prefix</label>
              <input
                type="text"
                maxLength={6}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                value={formData.invoicePrefix}
                onChange={(e) => setFormData({ ...formData, invoicePrefix: e.target.value.toUpperCase() })}
              />
              <p className="text-xs text-slate-400 mt-1">E.g. &quot;INV&quot; creates INV/2526/0001</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Default GST %</label>
              <input
                type="number"
                min={0}
                max={100}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.defaultGstPercent}
                onChange={(e) => setFormData({ ...formData, defaultGstPercent: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Advance Required %</label>
              <input
                type="number"
                min={0}
                max={100}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.advanceRequiredPercent}
                onChange={(e) => setFormData({ ...formData, advanceRequiredPercent: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Freight GST Mode</label>
              <select
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none bg-white"
                value={formData.freightGstMode}
                onChange={(e) => setFormData({ ...formData, freightGstMode: e.target.value as "INCLUDED" | "EXCLUDED" })}
              >
                <option value="EXCLUDED">EXCLUDED (GST applied on freight)</option>
                <option value="INCLUDED">INCLUDED (Freight is net of GST)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Document Scan Daily Limit / User</label>
              <input
                type="number"
                min={1}
                max={500}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.scanDailyLimitPerUser}
                onChange={(e) => setFormData({ ...formData, scanDailyLimitPerUser: parseInt(e.target.value) || 30 })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Quotation Terms & Conditions</label>
              <textarea
                rows={4}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.quotationTerms}
                onChange={(e) => setFormData({ ...formData, quotationTerms: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Invoice Terms & Conditions</label>
              <textarea
                rows={4}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                value={formData.invoiceTerms}
                onChange={(e) => setFormData({ ...formData, invoiceTerms: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-sm shadow transition disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving Changes..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
