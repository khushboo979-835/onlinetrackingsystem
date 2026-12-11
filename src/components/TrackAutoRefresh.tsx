"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Share2 } from "lucide-react";

interface TrackAutoRefreshProps {
  quotationNo: string;
}

export default function TrackAutoRefresh({ quotationNo }: TrackAutoRefreshProps) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");

  useEffect(() => {
    const updateStamp = () => {
      setLastRefreshed(
        new Date().toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    updateStamp();

    const interval = setInterval(() => {
      router.refresh();
      updateStamp();
    }, 60_000);

    return () => clearInterval(interval);
  }, [router]);

  const handleManualRefresh = () => {
    setRefreshing(true);
    router.refresh();
    setLastRefreshed(
      new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
      })
    );
    setTimeout(() => setRefreshing(false), 600);
  };

  const handleWhatsAppShare = () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const msg = `Hello! Here is the live tracking link for order ${quotationNo}: ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span>Live • Auto-refresh 60s{lastRefreshed ? ` (${lastRefreshed} IST)` : ""}</span>
      </div>

      <button
        type="button"
        onClick={handleManualRefresh}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold shadow-sm transition"
      >
        <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
        <span>Refresh</span>
      </button>

      <button
        type="button"
        onClick={handleWhatsAppShare}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition"
      >
        <Share2 className="w-3.5 h-3.5" />
        <span>Share on WhatsApp</span>
      </button>
    </div>
  );
}
