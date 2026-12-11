"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  LayoutDashboard, 
  Users, 
  CalendarCheck, 
  FileSpreadsheet, 
  ShieldCheck, 
  LogOut, 
  Building2,
  Boxes,
  Truck,
  Menu,
  X
} from "lucide-react";

interface AppNavProps {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    role: "admin" | "staff";
  };
}

export default function AppNav({ user }: AppNavProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAdmin = user.role === "admin";

  const navLinks = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, color: "text-blue-400" },
    { href: "/followups", label: "Follow-ups", icon: CalendarCheck, color: "text-amber-400" },
    { href: "/customers", label: "Parties", icon: Users, color: "text-emerald-400" },
    { href: "/orders", label: "Orders", icon: FileSpreadsheet, color: "text-indigo-400" },
    { href: "/tracking", label: "Tracking", icon: Truck, color: "text-cyan-400" },
    { href: "/godown", label: "Godown", icon: Boxes, color: "text-orange-400" },
  ];

  return (
    <>
      {/* 1. Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 bg-slate-900 text-white flex-shrink-0 flex-col justify-between p-4 shadow-xl">
        <div>
          {/* Logo & Header */}
          <div className="flex items-center gap-3 px-2 py-4 mb-4 border-b border-slate-800">
            <div className="p-2 bg-blue-600 rounded-xl text-white shadow">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-bold text-base tracking-wide text-white">Order Tracker</h2>
              <p className="text-xs text-slate-400">Manufacturing ERP</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            {navLinks.map((link) => {
              const Icon = link.icon;
              const isActive = pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-600/20 text-blue-300 border border-blue-500/30 font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-slate-800"
                  }`}
                >
                  <Icon className={`w-5 h-5 ${link.color}`} />
                  <span>{link.label}</span>
                </Link>
              );
            })}

            {isAdmin && (
              <div className="pt-4 mt-4 border-t border-slate-800">
                <p className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Admin Controls
                </p>
                <Link
                  href="/admin/users"
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    pathname.startsWith("/admin/users")
                      ? "bg-red-600/20 text-red-300 border border-red-500/30 font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-slate-800"
                  }`}
                >
                  <ShieldCheck className="w-5 h-5 text-red-400" />
                  <span>Staff & Users</span>
                </Link>
                <Link
                  href="/admin/reports"
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    pathname.startsWith("/admin/reports")
                      ? "bg-purple-600/20 text-purple-300 border border-purple-500/30 font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-slate-800"
                  }`}
                >
                  <FileSpreadsheet className="w-5 h-5 text-purple-400" />
                  <span>Staff Reports</span>
                </Link>
                <Link
                  href="/admin/settings"
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    pathname.startsWith("/admin/settings")
                      ? "bg-blue-600/20 text-blue-300 border border-blue-500/30 font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-slate-800"
                  }`}
                >
                  <Building2 className="w-5 h-5 text-blue-400" />
                  <span>Company Settings</span>
                </Link>
              </div>
            )}
          </nav>
        </div>

        {/* User Card & Logout */}
        <div className="pt-4 border-t border-slate-800">
          <div className="flex items-center justify-between px-2 py-2 mb-2">
            <div className="overflow-hidden">
              <p className="text-sm font-semibold text-white truncate">{user.name || "Staff Member"}</p>
              <p className="text-xs text-slate-400 truncate">{user.email}</p>
            </div>
            <span
              className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                isAdmin
                  ? "bg-red-500/20 text-red-400 border border-red-500/30"
                  : "bg-blue-500/20 text-blue-400 border border-blue-500/30"
              }`}
            >
              {user.role.toUpperCase()}
            </span>
          </div>

          <form action="/api/auth/signout" method="POST">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-red-400 hover:bg-red-950/40 hover:text-red-300 transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </form>
        </div>
      </aside>

      {/* 2. Mobile Top Bar with Hamburger */}
      <header className="md:hidden bg-slate-900 text-white border-b border-slate-800 px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-blue-600 rounded-lg text-white">
            <Building2 className="w-5 h-5" />
          </div>
          <span className="font-bold text-white text-base">Order Tracker</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 text-xs font-bold rounded-full ${
              isAdmin ? "bg-red-500/20 text-red-400 border border-red-500/30" : "bg-blue-500/20 text-blue-400 border border-blue-500/30"
            }`}
          >
            {user.role.toUpperCase()}
          </span>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
            aria-label="Open menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* 3. Mobile Slide-out Menu Overlay */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex justify-end">
          <div className="w-4/5 max-w-xs bg-slate-900 h-full p-5 flex flex-col justify-between shadow-2xl">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-blue-600 rounded-lg text-white">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-white text-sm">Order Tracker</span>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Profile summary */}
              <div className="bg-slate-800/60 p-3 rounded-lg mb-4">
                <p className="text-sm font-semibold text-white">{user.name}</p>
                <p className="text-xs text-slate-400 truncate">{user.email}</p>
                <span className="inline-block mt-1.5 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-blue-500/20 text-blue-400">
                  {user.role}
                </span>
              </div>

              {/* Navigation list */}
              <nav className="space-y-2">
                {navLinks.map((link) => {
                  const Icon = link.icon;
                  const isActive = pathname.startsWith(link.href);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive ? "bg-blue-600 text-white font-semibold" : "text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span>{link.label}</span>
                    </Link>
                  );
                })}

                {isAdmin && (
                  <div className="pt-3 border-t border-slate-800 mt-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 uppercase px-3">Admin</p>
                    <Link
                      href="/admin/users"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800"
                    >
                      <ShieldCheck className="w-5 h-5 text-red-400" />
                      <span>Staff & Users</span>
                    </Link>
                    <Link
                      href="/admin/reports"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800"
                    >
                      <FileSpreadsheet className="w-5 h-5 text-purple-400" />
                      <span>Staff Reports</span>
                    </Link>
                    <Link
                      href="/admin/settings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800"
                    >
                      <Building2 className="w-5 h-5 text-blue-400" />
                      <span>Company Settings</span>
                    </Link>
                  </div>
                )}
              </nav>
            </div>

            {/* Logout button */}
            <form action="/api/auth/signout" method="POST" className="pt-4 border-t border-slate-800">
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4. Mobile Bottom Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900 border-t border-slate-800 flex justify-around items-center py-2 px-1 shadow-lg">
        {navLinks.map((link) => {
          const Icon = link.icon;
          const isActive = pathname.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded transition ${
                isActive ? "text-blue-400 font-bold" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="text-[11px] leading-tight truncate">{link.label}</span>
            </Link>
          );
        })}
        {isAdmin && (
          <Link
            href="/admin/users"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded transition ${
              pathname.startsWith("/admin") ? "text-red-400 font-bold" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShieldCheck className="w-5 h-5 mb-0.5" />
            <span className="text-[11px] leading-tight truncate">Admin</span>
          </Link>
        )}
      </nav>
    </>
  );
}
