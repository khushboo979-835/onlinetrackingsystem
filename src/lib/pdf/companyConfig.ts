import { ISettings } from "@/models/Settings";

export interface CompanyConfig {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  phone: string;
  email: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId?: string;
  bankDetails: string;
  logoUrl?: string;
  quotationTerms?: string;
  invoiceTerms?: string;
}

export function formatCompanyConfig(s: Partial<ISettings>): CompanyConfig {
  const bankDetails = [
    s.bankName ? `Bank: ${s.bankName}` : "",
    s.accountNo ? `A/C: ${s.accountNo}` : "",
    s.ifsc ? `IFSC: ${s.ifsc}` : "",
    s.branch ? `Branch: ${s.branch}` : "",
    s.upiId ? `UPI: ${s.upiId}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  return {
    name: s.companyName || "",
    address: s.address || "",
    city: s.city || "",
    state: s.state || "",
    pincode: s.pincode || "",
    gstin: s.gstin || "",
    phone: s.phone || "",
    email: s.email || "",
    bankName: s.bankName || "",
    accountNo: s.accountNo || "",
    ifsc: s.ifsc || "",
    branch: s.branch || "",
    upiId: s.upiId || "",
    bankDetails: bankDetails || "Bank details not configured",
    logoUrl: s.logoUrl || "",
    quotationTerms: s.quotationTerms,
    invoiceTerms: s.invoiceTerms,
  };
}

export async function getCompanyConfig(): Promise<CompanyConfig> {
  const { getOrInitializeSettings } = await import("@/models/Settings");
  const settings = await getOrInitializeSettings();
  return formatCompanyConfig(settings);
}
