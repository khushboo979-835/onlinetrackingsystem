"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Search, Users, FileText, X, Loader2, ArrowRight } from "lucide-react";
import { formatINR } from "@/lib/totals";

interface SearchParty {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  city: string;
}

interface SearchOrder {
  id: string;
  quotationNo: string;
  invoiceNo: string | null;
  partyName: string;
  stage: string;
  grandTotal: number;
  matchingItem: string | null;
}

export default function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [parties, setParties] = useState<SearchParty[]>([]);
  const [orders, setOrders] = useState<SearchOrder[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Shortcut listener for Ctrl+K, Cmd+K, or slash "/"
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery("");
      setParties([]);
      setOrders([]);
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (query.trim().length < 2) {
      setParties([]);
      setOrders([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        const data = await res.json();
        if (data.ok && data.data) {
          setParties(data.data.parties || []);
          setOrders(data.data.orders || []);
          setSelectedIndex(0);
        }
      } catch (err) {
        console.error("Search fetch error:", err);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const handleSelectParty = useCallback((id: string) => {
    setOpen(false);
    router.push(`/customers/${id}`);
  }, [router]);

  const handleSelectOrder = useCallback((id: string) => {
    setOpen(false);
    router.push(`/orders/${id}`);
  }, [router]);

  const totalResults = parties.length + orders.length;

  function handleInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % (totalResults || 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + (totalResults || 1)) % (totalResults || 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIndex < parties.length) {
        const p = parties[selectedIndex];
        if (p) handleSelectParty(p.id);
      } else {
        const o = orders[selectedIndex - parties.length];
        if (o) handleSelectOrder(o.id);
      }
    }
  }

  return (
    <div className="relative w-full max-w-md">
      {/* Search trigger button / bar */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700/80 text-slate-300 rounded-lg text-xs md:text-sm border border-slate-700 transition shadow-inner"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="truncate">Search party, phone, quotation, item...</span>
        </span>
        <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-400 bg-slate-900 border border-slate-700 rounded shadow-sm">
          Ctrl K
        </kbd>
      </button>

      {/* Modal / Dropdown Backdrop & Popup */}
      {open && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-0 sm:pt-20 sm:px-3">
          <div
            ref={containerRef}
            className="w-full max-w-2xl bg-white shadow-2xl border-0 sm:border sm:border-slate-200 overflow-hidden flex flex-col h-full sm:h-auto sm:max-h-[85vh] rounded-none sm:rounded-xl animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Search Input Bar */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <Search className="w-5 h-5 text-blue-600 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search by party name, contact, phone (+91), GSTIN, quotation #, or item description..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {loading && <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />}
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700 bg-slate-200/60 hover:bg-slate-200 rounded font-medium"
              >
                ESC
              </button>
            </div>

            {/* Results Container */}
            <div className="overflow-y-auto p-3 space-y-4 flex-1">
              {query.trim().length >= 2 && !loading && totalResults === 0 && (
                <div className="p-8 text-center text-slate-500 space-y-1">
                  <p className="font-semibold text-slate-700">No matching results found</p>
                  <p className="text-xs">
                    No party, mobile number, or order matched &apos;{query}&apos;.
                  </p>
                </div>
              )}

              {query.trim().length < 2 && (
                <div className="p-6 text-center text-slate-400 text-xs">
                  Type at least 2 characters (such as party name, last 4–5 digits of phone, or quotation number).
                </div>
              )}

              {/* Group 1: Parties */}
              {parties.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Parties ({parties.length})</span>
                  </div>
                  <div className="mt-1 space-y-1">
                    {parties.map((p, idx) => {
                      const isSelected = selectedIndex === idx;
                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectParty(p.id)}
                          className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition text-sm ${
                            isSelected
                              ? "bg-blue-50 text-blue-950 border border-blue-200"
                              : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div>
                            <p className="font-semibold text-slate-900">{p.name}</p>
                            <p className="text-xs text-slate-500">
                              {p.contactPerson ? `${p.contactPerson} • ` : ""}
                              {p.phone}
                              {p.city ? ` • ${p.city}` : ""}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group 2: Orders */}
              {orders.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Orders &amp; Quotations ({orders.length})</span>
                  </div>
                  <div className="mt-1 space-y-1">
                    {orders.map((o, idx) => {
                      const isSelected = selectedIndex === parties.length + idx;
                      return (
                        <div
                          key={o.id}
                          onClick={() => handleSelectOrder(o.id)}
                          className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition text-sm ${
                            isSelected
                              ? "bg-indigo-50 text-indigo-950 border border-indigo-200"
                              : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">{o.quotationNo}</span>
                              <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200 text-slate-700">
                                {o.stage}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {o.partyName} • {formatINR(o.grandTotal)}
                            </p>
                            {o.matchingItem && (
                              <p className="text-[11px] text-indigo-600 italic mt-0.5">
                                Matching item: &quot;{o.matchingItem}&quot;
                              </p>
                            )}
                          </div>
                          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer helper */}
            <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>Use ↑ ↓ to navigate, Enter to select</span>
              <span>Data wall: Only showing your accessible records</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
