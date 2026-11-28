import { auth } from "@/lib/auth";
import { notFound } from "next/navigation";
import AdminReportsClient from "./AdminReportsClient";

export default async function AdminReportsPage() {
  const session = await auth();

  // Admin only; staff get a genuine 404 page
  if (!session?.user || session.user.role !== "admin") {
    notFound();
  }

  return <AdminReportsClient />;
}
