"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Image from "next/image";
import { 
  Camera, 
  Upload, 
  FileText, 
  Trash2, 
  Eye, 
  EyeOff, 
  Loader2, 
  AlertCircle 
} from "lucide-react";
import { compressImage } from "@/lib/compress";
import { AttachmentKind } from "@/models/Attachment";

interface AttachmentItem {
  id: string;
  stage: string;
  kind: AttachmentKind;
  url: string;
  publicId: string;
  resourceType: string;
  caption: string;
  visibleToCustomer: boolean;
  uploadedBy: { id: string; name: string } | null;
  createdAt: string;
}

interface PhotoUploaderProps {
  orderId: string;
  stage?: string;
  kind?: AttachmentKind;
  onUploadSuccess?: () => void;
  showAllStages?: boolean;
}

export default function PhotoUploader({
  orderId,
  stage = "GENERAL",
  kind = "PHOTO",
  onUploadSuccess,
  showAllStages = false,
}: PhotoUploaderProps) {
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [caption, setCaption] = useState("");
  const [visibleToCustomer, setVisibleToCustomer] = useState(false);
  const [selectedKind, setSelectedKind] = useState<AttachmentKind>(kind);
  const [uploadStage, setUploadStage] = useState(stage);
  const [activeStageFilter, setActiveStageFilter] = useState<string>("ALL");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const fetchAttachments = useCallback(async () => {
    try {
      setLoading(true);
      const url = showAllStages 
        ? `/api/orders/${orderId}/attachments`
        : `/api/orders/${orderId}/attachments?stage=${stage}`;
      const res = await fetch(url);
      const json = await res.json();
      if (json.ok) {
        setAttachments(json.data);
      }
    } catch (err) {
      console.error("Error fetching attachments:", err);
    } finally {
      setLoading(false);
    }
  }, [orderId, stage, showAllStages]);

  useEffect(() => {
    fetchAttachments();
  }, [fetchAttachments]);

  const handleUploadFiles = async (files: File[]) => {
    if (!files.length) return;

    // Validate size and types upfront
    for (const rawFile of files) {
      if (rawFile.size > 10 * 1024 * 1024) {
        setError(`File '${rawFile.name}' exceeds 10MB limit`);
        return;
      }
      if (!rawFile.type.startsWith("image/") && rawFile.type !== "application/pdf") {
        setError(`File '${rawFile.name}' has an invalid format. Only images and PDF documents can be uploaded.`);
        return;
      }
    }

    setError(null);
    setUploading(true);

    try {
      const targetStage = showAllStages ? uploadStage : stage;

      for (let i = 0; i < files.length; i++) {
        const rawFile = files[i];
        setUploadProgress(Math.round((i / files.length) * 100) + 10);

        // 1. Client-side image compression (max ~1600px for images)
        const fileToUpload = await compressImage(rawFile, 1600, 0.8);
        setUploadProgress(Math.round((i / files.length) * 100) + 25);

        // 2. Request Cloudinary signed parameters from our backend
        const signRes = await fetch("/api/uploads/sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            orderId, 
            stage: targetStage,
            fileSize: rawFile.size,
            fileType: rawFile.type,
          }),
        });

        const signJson = await signRes.json();
        if (!signRes.ok || !signJson.ok) {
          throw new Error(signJson.error?.message || "Upload authorization failed");
        }

        const { signature, timestamp, apiKey, cloudName, folder } = signJson.data;

        // 3. Direct browser upload to Cloudinary (bypassing Vercel body limits)
        const formData = new FormData();
        formData.append("file", fileToUpload);
        formData.append("api_key", apiKey);
        formData.append("timestamp", timestamp.toString());
        formData.append("signature", signature);
        formData.append("folder", folder);

        const isPdf = fileToUpload.type === "application/pdf";
        const resourceType = isPdf ? "raw" : "image";
        const cloudUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;

        const uploadRes = await fetch(cloudUrl, {
          method: "POST",
          body: formData,
        });

        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok || uploadJson.error) {
          throw new Error(uploadJson.error?.message || "Cloudinary upload error");
        }

        // 4. Save metadata to our database
        const saveRes = await fetch(`/api/orders/${orderId}/attachments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stage: targetStage,
            kind: selectedKind,
            url: uploadJson.secure_url || uploadJson.url,
            publicId: uploadJson.public_id,
            resourceType,
            caption: caption.trim() || undefined,
            visibleToCustomer,
          }),
        });

        const saveJson = await saveRes.json();
        if (!saveRes.ok || !saveJson.ok) {
          throw new Error(saveJson.error?.message || "Failed to save attachment metadata");
        }
      }

      setUploadProgress(100);
      setCaption("");
      setVisibleToCustomer(false);
      await fetchAttachments();
      if (onUploadSuccess) onUploadSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleToggleVisibility = async (att: AttachmentItem) => {
    setTogglingId(att.id);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/attachments/${att.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibleToCustomer: !att.visibleToCustomer }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to update visibility");
      }
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === att.id ? { ...a, visibleToCustomer: json.data.visibleToCustomer } : a
        )
      );
      if (onUploadSuccess) onUploadSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update visibility");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (attId: string) => {
    if (!confirm("Are you sure you want to delete this photo/file?")) return;

    try {
      const res = await fetch(`/api/orders/${orderId}/attachments/${attId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.ok) {
        await fetchAttachments();
      } else {
        alert(json.error?.message || "Failed to delete file");
      }
    } catch {
      alert("Delete network error");
    }
  };

  const filteredAttachments = showAllStages && activeStageFilter !== "ALL"
    ? attachments.filter((att) => att.stage === activeStageFilter)
    : attachments;

  return (
    <div className="space-y-4">
      {/* Upload Controls Box */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-800">
              Photos &amp; Documents {showAllStages ? "(All Stages)" : `(${stage})`}
            </h4>
            <p className="text-xs text-slate-500">
              Upload camera photos, bilty receipts, or documents (Multi-select, Max 10MB per file).
            </p>
          </div>

          <div className="flex items-center gap-2">
            {showAllStages && (
              <select
                value={uploadStage}
                onChange={(e) => setUploadStage(e.target.value)}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="QUOTATION">Quotation Stage</option>
                <option value="ADVANCE">Advance Stage</option>
                <option value="MANUFACTURING">Manufacturing Stage</option>
                <option value="SHIPPING">Shipping Stage</option>
                <option value="DELIVERED">Delivered Stage</option>
              </select>
            )}

            <select
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value as AttachmentKind)}
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              <option value="PHOTO">Photo</option>
              <option value="BILTY">Bilty / LR Receipt</option>
              <option value="POD">POD (Delivery Proof)</option>
              <option value="PAYMENT_PROOF">Payment Proof</option>
              <option value="PARTY_DOCUMENT">Party PO / Document</option>
              <option value="PDF">PDF Document</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Photo caption (e.g. 50 Plates ready for dispatch)..."
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
          />

          <label className="flex items-center gap-2 px-3 py-2 bg-white rounded-xl border border-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={visibleToCustomer}
              onChange={(e) => setVisibleToCustomer(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs font-medium text-slate-700">
              Visible to Customer (on Public Tracking Link)
            </span>
          </label>
        </div>

        {/* Buttons for Camera vs File Gallery with Multi-select */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {/* File Picker with multiple select */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) handleUploadFiles(files);
            }}
          />

          {/* Direct Camera Capture on Mobile */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) handleUploadFiles(files);
            }}
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            <span>Take Photo with Camera</span>
          </button>

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>Gallery / File Upload (Multiple)</span>
          </button>
        </div>

        {/* Upload Progress Bar */}
        {uploading && (
          <div className="space-y-1.5 pt-2">
            <div className="flex justify-between text-xs text-blue-700 font-semibold">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Uploading directly to Cloudinary...
              </span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Stage Filter Buttons when viewing all stages */}
      {showAllStages && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          <span className="font-semibold text-slate-500 whitespace-nowrap">Filter By Stage:</span>
          {["ALL", "QUOTATION", "ADVANCE", "MANUFACTURING", "SHIPPING", "DELIVERED"].map((st) => (
            <button
              key={st}
              onClick={() => setActiveStageFilter(st)}
              className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap ${
                activeStageFilter === st
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      )}

      {/* Grid of Uploaded Photos */}
      {loading ? (
        <div className="p-4 text-center text-xs text-slate-400">Loading files...</div>
      ) : filteredAttachments.length === 0 ? (
        <p className="text-xs text-slate-400 italic">No photos or documents have been uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {filteredAttachments.map((att) => {
            const isImage = att.resourceType === "image" || att.url.match(/\.(jpg|jpeg|png|webp)$/i);

            return (
              <div
                key={att.id}
                className="group relative bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm flex flex-col justify-between"
              >
                {/* Media Preview */}
                <div className="relative aspect-video bg-slate-100 flex items-center justify-center overflow-hidden">
                  {isImage ? (
                    <Image
                      src={att.url}
                      alt={att.caption || "Order attachment"}
                      fill
                      className="object-cover group-hover:scale-105 transition duration-300"
                      sizes="(max-width: 768px) 50vw, 25vw"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <FileText className="w-8 h-8 text-blue-500 mb-1" />
                      <span className="text-[10px] font-bold uppercase">{att.kind}</span>
                    </div>
                  )}

                  {/* Stage & Public Visibility Badges (Clickable Toggle) */}
                  <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-slate-900/80 text-white w-fit">
                      {att.stage}
                    </span>
                    <button
                      type="button"
                      disabled={togglingId === att.id}
                      onClick={() => handleToggleVisibility(att)}
                      title="Toggle visibility on customer tracking link"
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold shadow-sm transition w-fit ${
                        att.visibleToCustomer
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                          : "bg-slate-800/85 hover:bg-slate-900 text-white"
                      }`}
                    >
                      {att.visibleToCustomer ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{att.visibleToCustomer ? "Show to Customer: ON" : "Internal Only"}</span>
                    </button>
                  </div>

                  {/* Delete Button */}
                  <button
                    onClick={() => handleDelete(att.id)}
                    className="absolute top-1.5 right-1.5 p-1 rounded-md bg-red-600/90 hover:bg-red-700 text-white shadow-sm transition"
                    title="Delete attachment"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Caption / Kind info */}
                <div className="p-2 text-xs">
                  <p className="font-semibold text-slate-800 truncate" title={att.caption || att.kind}>
                    {att.caption || att.kind}
                  </p>
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-blue-600 hover:underline block truncate mt-0.5"
                  >
                    View Original ↗
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
