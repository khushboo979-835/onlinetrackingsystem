import { auth } from "@/lib/auth";
import { notFound } from "next/navigation";
import AdminUsersClient from "./AdminUsersClient";

export default async function AdminUsersPage() {
  const session = await auth();

  // Admin only; staff get a genuine 404 page
  if (!session?.user || session.user.role !== "admin") {
    notFound();
  }

  return <AdminUsersClient />;
}
