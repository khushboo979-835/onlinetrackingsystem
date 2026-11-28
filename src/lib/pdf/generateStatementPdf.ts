import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { PartyStatementDocument, StatementEntry } from "./StatementTemplate";
import { CompanyConfig, formatCompanyConfig } from "./companyConfig";
import { getOrInitializeSettings } from "@/models/Settings";
import { connectDB } from "@/lib/db";

interface GenerateStatementOptions {
  customer: {
    name: string;
    contactPerson?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    gstin?: string;
  };
  fromDate?: string;
  toDate?: string;
  openingBalance: number;
  closingBalance: number;
  entries: StatementEntry[];
  company?: CompanyConfig;
}

export async function generateStatementPdf(options: GenerateStatementOptions): Promise<Buffer> {
  let company = options.company;

  if (!company) {
    await connectDB();
    const settings = await getOrInitializeSettings();
    company = formatCompanyConfig(settings);
  }

  const element = React.createElement(PartyStatementDocument, {
    customer: options.customer,
    company,
    fromDate: options.fromDate,
    toDate: options.toDate,
    openingBalance: options.openingBalance,
    closingBalance: options.closingBalance,
    entries: options.entries,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const buffer = await renderToBuffer(element as any);
  return Buffer.from(buffer);
}
