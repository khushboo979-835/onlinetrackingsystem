import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import AppNav from "./AppNav";
import GlobalSearch from "@/components/GlobalSearch";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  await connectDB();
  const dbUser = await User.findById(session.user.id)
    .select("name email role isActive mustChangePassword")
    .lean();

  if (!dbUser || !dbUser.isActive) {
    redirect("/login");
  }

  if (dbUser.mustChangePassword) {
    redirect("/change-password");
  }

  const user = {
    id: session.user.id,
    name: dbUser.name || session.user.name,
    email: dbUser.email || session.user.email,
    role: (dbUser.role as "admin" | "staff") || "staff",
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-100">
      <AppNav user={user} />

      {/* Main Content Area: pb-20 on mobile to clear bottom nav */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto pb-20 md:pb-8">
        {/* Top Bar on Every Page: Global Search & User Status */}
        <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 md:px-8 py-2.5 flex items-center justify-between sticky top-0 z-20 shadow-md">
          <div className="w-full max-w-lg">
            <GlobalSearch />
          </div>
          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-300">
            <span className="font-medium truncate max-w-[150px]">{user.name}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span className="uppercase font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              {user.role}
            </span>
          </div>
        </header>

        <div className="p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
