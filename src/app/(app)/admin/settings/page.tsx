import { Metadata } from "next";
import { getSessionUser } from "@/lib/session";
import { notFound } from "next/navigation";
import SettingsClient from "./SettingsClient";

export const metadata: Metadata = {
  title: "Company Settings | Order Tracker",
};

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    notFound();
  }

  return <SettingsClient />;
}
