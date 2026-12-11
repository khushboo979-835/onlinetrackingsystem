import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import React from "react";
import { OrderPdfDocument, PdfDocumentType } from "./DocumentTemplate";
import { CompanyConfig, formatCompanyConfig } from "./companyConfig";
import { getOrInitializeSettings } from "@/models/Settings";
import { connectDB } from "@/lib/db";

interface GeneratePdfOptions {
  type: PdfDocumentType;
  order: {
    quotationNo: string;
    quotationDate: string | Date;
    validTill?: string | Date;
    items: {
      description: string;
      size?: string;
      hsn?: string;
      qty: number;
      unit: string;
      rate: number;
      amount: number;
    }[];
    subtotal: number;
    discountPercent: number;
    discountAmount: number;
    gstPercent: number;
    gstAmount: number;
    freight: number;
    roundOff: number;
    grandTotal: number;
    terms?: string;
    shipping?: {
      transporter?: string;
      lrNumber?: string;
      vehicleNo?: string;
      dispatchDate?: string | Date;
    };
  };
  customer: {
    name: string;
    contactPerson?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    gstin?: string;
  };
  company?: CompanyConfig;
}

export async function generateOrderPdf(options: GeneratePdfOptions): Promise<Buffer> {
  let company = options.company;

  if (!company) {
    await connectDB();
    const settings = await getOrInitializeSettings();
    company = formatCompanyConfig(settings);
  }

  const element = React.createElement(OrderPdfDocument, {
    type: options.type,
    order: options.order,
    customer: options.customer,
    company,
  }) as React.ReactElement<DocumentProps>;

  const buffer = await renderToBuffer(element);
  return Buffer.from(buffer);
}
