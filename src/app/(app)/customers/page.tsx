"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { 
  Users, 
  UserPlus, 
  Search, 
  Phone, 
  MessageSquare, 
  MapPin, 
  Loader2, 
  ChevronRight,
  Shield,
  Building
} from "lucide-react";

interface CustomerItem {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  city: string;
  state: string;
  gstin: string;
  owner: { id: string; name: string } | null;
  updatedAt: string;
}

interface StaffOption {
  id: string;
  name: string;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [currentUserRole, setCurrentUserRole] = useState<string>("");

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (selectedStaff) params.set("ownerId", selectedStaff);

      const res = await fetch(`/api/customers?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setCustomers(json.data.customers);
      }
    } catch (err) {
      console.error("Failed to load customers:", err);
    } finally {
      setLoading(false);
    }
  }, [search, selectedStaff]);

  useEffect(() => {
    // Check user info and load staff list if admin
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) {
          setCurrentUserRole("admin");
          setStaffList(json.data);
        } else {
          setCurrentUserRole("staff");
        }
      })
      .catch(() => setCurrentUserRole("staff"));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCustomers();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Parties (Customers)</h1>
          <p className="text-sm text-slate-500 mt-1">
            Apne customers ka data dekhein, naya party jodein aur follow-up rakhein.
          </p>
        </div>
        <Link
          href="/customers/new"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition active:scale-[0.98]"
        >
          <UserPlus className="w-4 h-4" />
          <span>Nayi Party Jodein</span>
        </Link>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Party naam, mobile no, contact person ya city se khojein..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 bg-slate-50/50"
          />
        </div>

        {currentUserRole === "admin" && (
          <div className="w-full md:w-56 flex-shrink-0">
            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Sabhi Staff Members</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Customers List / Grid */}
      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
          <p className="text-sm text-slate-500">Parties load ho rahi hain...</p>
        </div>
      ) : customers.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
          <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-700">Koi Party Nahi Mili</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            {search
              ? "Aapke search ke anusaar koi record nahi mila."
              : "Abhi tak koi party add nahi hui hai. Pehli party add karein!"}
          </p>
          <Link
            href="/customers/new"
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nayi Party Banayein</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {customers.map((c) => (
            <div
              key={c.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/customers/${c.id}`}
                      className="font-bold text-base text-slate-900 hover:text-blue-600 transition truncate block"
                    >
                      {c.name}
                    </Link>
                    {c.contactPerson && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Sampark: <span className="font-medium text-slate-700">{c.contactPerson}</span>
                      </p>
                    )}
                  </div>
                  {c.owner && (
                    <span className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full border border-slate-200">
                      <Shield className="w-3 h-3 text-slate-400" />
                      {c.owner.name}
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="font-mono text-slate-800">{c.phone}</span>
                  </div>

                  {(c.city || c.state) && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span>{[c.city, c.state].filter(Boolean).join(", ")}</span>
                    </div>
                  )}

                  {c.gstin && (
                    <div className="flex items-center gap-2">
                      <Building className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span className="font-mono text-slate-500 uppercase">{c.gstin}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons: Call, WhatsApp, View Details */}
              <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <a
                    href={`tel:+91${c.phone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
                    title="Direct Call"
                  >
                    <Phone className="w-3.5 h-3.5 text-blue-600" />
                    <span>Call</span>
                  </a>

                  <a
                    href={`https://wa.me/91${c.whatsapp || c.phone}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                    title="Open WhatsApp Chat"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp</span>
                  </a>
                </div>

                <Link
                  href={`/customers/${c.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  <span>Details</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
