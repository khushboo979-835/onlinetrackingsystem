import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Font,
} from "@react-pdf/renderer";
import path from "path";
import fs from "fs";
import { CompanyConfig } from "./companyConfig";
import { numberToIndianWords } from "@/lib/amountInWords";
import { formatINR, formatDateIST } from "@/lib/totals";

export type PdfDocumentType = "quotation" | "invoice" | "challan";

// Register Noto Sans if present on disk for U+20B9 (₹) support
try {
  const fontPath = path.join(process.cwd(), "public", "fonts", "NotoSans.ttf");
  if (fs.existsSync(fontPath)) {
    Font.register({
      family: "NotoSans",
      fonts: [
        { src: fontPath, fontWeight: "normal" },
        { src: fontPath, fontWeight: "bold" },
      ],
    });
  }
} catch {
  // Fall back to built-in fonts if registration encounters any environment error
}

interface OrderPdfProps {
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
  company: CompanyConfig;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 8.5,
    paddingTop: 24,
    paddingBottom: 40,
    paddingHorizontal: 28,
    color: "#1e293b",
    lineHeight: 1.3,
  },
  headerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1.5,
    borderBottomColor: "#1e3a8a",
    paddingBottom: 8,
    marginBottom: 8,
  },
  companyDetails: {
    width: "62%",
  },
  companyName: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: "#1e3a8a",
    marginBottom: 2,
  },
  companySubText: {
    fontSize: 8,
    color: "#475569",
    marginBottom: 1,
  },
  docTitleBox: {
    width: "36%",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  docTitle: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    color: "#0f172a",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    marginBottom: 3,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    padding: 6,
    borderRadius: 4,
    marginBottom: 8,
  },
  infoCol: {
    width: "48%",
  },
  label: {
    fontFamily: "Helvetica-Bold",
    color: "#334155",
    fontSize: 8,
  },
  val: {
    color: "#0f172a",
  },
  customerBox: {
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    padding: 6,
    borderRadius: 4,
    marginBottom: 8,
  },
  table: {
    width: "100%",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#1e3a8a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 3.5,
    paddingHorizontal: 4,
  },
  colSr: { width: "5%", textAlign: "center" },
  colDesc: { width: "38%" },
  colSize: { width: "16%" },
  colHsn: { width: "11%", textAlign: "center" },
  colQty: { width: "10%", textAlign: "right" },
  colRate: { width: "10%", textAlign: "right" },
  colAmt: { width: "10%", textAlign: "right" },

  // For Challan (Rate and Amt omitted)
  colDescChallan: { width: "50%" },
  colSizeChallan: { width: "25%" },
  colQtyChallan: { width: "20%", textAlign: "right" },

  totalsSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  termsBox: {
    width: "55%",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    padding: 5,
    borderRadius: 4,
  },
  summaryBox: {
    width: "42%",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    overflow: "hidden",
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2.5,
    paddingHorizontal: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#f1f5f9",
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#1e3a8a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  wordsBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    padding: 5,
    borderRadius: 4,
    marginBottom: 8,
  },
  signatureSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 8,
  },
  sigBlock: {
    width: "42%",
    alignItems: "center",
  },
  sigLine: {
    width: "100%",
    borderTopWidth: 0.8,
    borderTopColor: "#94a3b8",
    marginTop: 28,
    marginBottom: 3,
  },
  footer: {
    position: "absolute",
    bottom: 14,
    left: 28,
    right: 28,
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: "#64748b",
  },
});

export const OrderPdfDocument: React.FC<OrderPdfProps> = ({
  type,
  order,
  customer,
  company,
}) => {
  const isChallan = type === "challan";
  const isQuotation = type === "quotation";
  const titleText =
    isQuotation
      ? "QUOTATION"
      : type === "invoice"
      ? "PROFORMA INVOICE"
      : "DELIVERY CHALLAN";

  // GST Split logic
  const isSameState =
    Boolean(customer.state && company.state) &&
    customer.state?.trim().toLowerCase() === company.state?.trim().toLowerCase();
  const halfGstPercent = order.gstPercent / 2;
  const halfGstAmount = Math.round((order.gstAmount / 2) * 100) / 100;

  // Selected terms
  const termsText =
    order.terms ||
    (isQuotation
      ? company.quotationTerms ||
        "1. Rates valid for 7 days.\n2. 50% advance with order.\n3. Balance before dispatch."
      : company.invoiceTerms ||
        "1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction only.");

  return (
    <Document title={`${titleText}_${order.quotationNo}`}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerContainer}>
          <View style={styles.companyDetails}>
            <Text style={styles.companyName}>{company.name || "Company Name"}</Text>
            {company.address ? <Text style={styles.companySubText}>{company.address}</Text> : null}
            <Text style={styles.companySubText}>
              {[company.city, company.state, company.pincode].filter(Boolean).join(", ")}
            </Text>
            <Text style={styles.companySubText}>
              {company.gstin ? `GSTIN: ${company.gstin}` : ""}
              {company.phone ? ` | Phone: ${company.phone}` : ""}
              {company.email ? ` | Email: ${company.email}` : ""}
            </Text>
          </View>
          <View style={styles.docTitleBox}>
            <Text style={styles.docTitle}>{titleText}</Text>
            <Text style={{ fontSize: 7.5, color: "#64748b" }}>
              Original for Recipient
            </Text>
          </View>
        </View>

        {/* Info Grid */}
        <View style={styles.infoRow}>
          <View style={styles.infoCol}>
            <Text>
              <Text style={styles.label}>
                {isChallan ? "Challan / Ref No: " : type === "invoice" ? "Invoice No: " : "Quotation No: "}
              </Text>
              <Text style={styles.val}>{order.quotationNo}</Text>
            </Text>
            <Text>
              <Text style={styles.label}>Date: </Text>
              <Text style={styles.val}>{formatDateIST(order.quotationDate)}</Text>
            </Text>
            {!isChallan && order.validTill && (
              <Text>
                <Text style={styles.label}>Valid Till: </Text>
                <Text style={styles.val}>{formatDateIST(order.validTill)}</Text>
              </Text>
            )}
          </View>

          {/* Transporter/LR/Vehicle ONLY for Invoice and Challan, NEVER Quotation */}
          {!isQuotation && (
            <View style={styles.infoCol}>
              {order.shipping?.transporter && (
                <Text>
                  <Text style={styles.label}>Transporter: </Text>
                  <Text style={styles.val}>{order.shipping.transporter}</Text>
                </Text>
              )}
              {order.shipping?.lrNumber && (
                <Text>
                  <Text style={styles.label}>LR / Bilty No: </Text>
                  <Text style={styles.val}>{order.shipping.lrNumber}</Text>
                </Text>
              )}
              {order.shipping?.vehicleNo && (
                <Text>
                  <Text style={styles.label}>Vehicle No: </Text>
                  <Text style={styles.val}>{order.shipping.vehicleNo}</Text>
                </Text>
              )}
              {isChallan && order.shipping?.dispatchDate && (
                <Text>
                  <Text style={styles.label}>Dispatch Date: </Text>
                  <Text style={styles.val}>{formatDateIST(order.shipping.dispatchDate)}</Text>
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Customer Details Box */}
        <View style={styles.customerBox}>
          <Text style={{ fontFamily: "Helvetica-Bold", color: "#1e3a8a", marginBottom: 2 }}>
            Party / Customer Details:
          </Text>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9.5 }}>{customer.name}</Text>
          {customer.address && <Text style={styles.companySubText}>{customer.address}</Text>}
          <Text style={styles.companySubText}>
            {[customer.city, customer.state].filter(Boolean).join(", ")}
          </Text>
          <Text style={styles.companySubText}>
            {customer.gstin ? `GSTIN: ${customer.gstin}` : "GSTIN: Unregistered / NA"}
            {customer.phone ? ` | Phone: ${customer.phone}` : ""}
            {customer.contactPerson ? ` | Contact: ${customer.contactPerson}` : ""}
          </Text>
        </View>

        {/* Items Table - tableHeader repeats on page break */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={styles.colSr}>#</Text>
            <Text style={isChallan ? styles.colDescChallan : styles.colDesc}>Item Description</Text>
            <Text style={isChallan ? styles.colSizeChallan : styles.colSize}>Size</Text>
            {!isChallan && <Text style={styles.colHsn}>HSN</Text>}
            <Text style={isChallan ? styles.colQtyChallan : styles.colQty}>Quantity</Text>
            {!isChallan && <Text style={styles.colRate}>Rate (INR)</Text>}
            {!isChallan && <Text style={styles.colAmt}>Amount (INR)</Text>}
          </View>

          {order.items.map((item, idx) => (
            <View
              key={idx}
              style={[
                styles.tableRow,
                { backgroundColor: idx % 2 === 1 ? "#f8fafc" : "#ffffff" },
              ]}
              wrap={false}
            >
              <Text style={styles.colSr}>{idx + 1}</Text>
              <Text style={isChallan ? styles.colDescChallan : styles.colDesc}>
                {item.description}
              </Text>
              <Text style={isChallan ? styles.colSizeChallan : styles.colSize}>
                {item.size || "—"}
              </Text>
              {!isChallan && <Text style={styles.colHsn}>{item.hsn || "7308"}</Text>}
              <Text style={isChallan ? styles.colQtyChallan : styles.colQty}>
                {item.qty} {item.unit}
              </Text>
              {!isChallan && (
                <Text style={styles.colRate}>{item.rate.toFixed(2)}</Text>
              )}
              {!isChallan && (
                <Text style={styles.colAmt}>{item.amount.toFixed(2)}</Text>
              )}
            </View>
          ))}
        </View>

        {/* Totals & Terms Section (Omitted on Delivery Challan) */}
        {!isChallan ? (
          <>
            <View style={styles.totalsSection} wrap={false}>
              {/* Terms & Bank details */}
              <View style={styles.termsBox}>
                <Text style={[styles.label, { color: "#1e3a8a", marginBottom: 2 }]}>
                  Terms &amp; Conditions:
                </Text>
                <Text style={{ fontSize: 7, color: "#475569", marginBottom: 4 }}>
                  {termsText}
                </Text>
                <Text style={[styles.label, { color: "#1e3a8a", marginBottom: 1 }]}>
                  Bank Details for Payment:
                </Text>
                <Text style={{ fontSize: 7, color: "#475569" }}>
                  {company.bankDetails}
                </Text>
              </View>

              {/* Summary Calculation Box */}
              <View style={styles.summaryBox}>
                <View style={styles.summaryRow}>
                  <Text style={styles.label}>Subtotal:</Text>
                  <Text>{formatINR(order.subtotal)}</Text>
                </View>

                {order.discountAmount > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.label}>Discount ({order.discountPercent}%):</Text>
                    <Text>- {formatINR(order.discountAmount)}</Text>
                  </View>
                )}

                {isSameState ? (
                  <>
                    <View style={styles.summaryRow}>
                      <Text style={styles.label}>CGST ({halfGstPercent}%):</Text>
                      <Text>{formatINR(halfGstAmount)}</Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.label}>SGST ({halfGstPercent}%):</Text>
                      <Text>{formatINR(halfGstAmount)}</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.summaryRow}>
                    <Text style={styles.label}>IGST ({order.gstPercent}%):</Text>
                    <Text>{formatINR(order.gstAmount)}</Text>
                  </View>
                )}

                {order.freight > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.label}>Freight:</Text>
                    <Text>{formatINR(order.freight)}</Text>
                  </View>
                )}

                {order.roundOff !== 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.label}>Round Off:</Text>
                    <Text>{order.roundOff > 0 ? `+${order.roundOff}` : order.roundOff}</Text>
                  </View>
                )}

                <View style={styles.grandTotalRow}>
                  <Text>Grand Total:</Text>
                  <Text>{formatINR(order.grandTotal)}</Text>
                </View>
              </View>
            </View>

            {/* Amount in Words */}
            <View style={styles.wordsBox} wrap={false}>
              <Text>
                <Text style={styles.label}>Amount in Words: </Text>
                <Text style={{ fontStyle: "italic" }}>
                  {numberToIndianWords(order.grandTotal)}
                </Text>
              </Text>
            </View>
          </>
        ) : (
          /* Delivery Challan Note */
          <View style={styles.wordsBox} wrap={false}>
            <Text style={{ fontSize: 8, color: "#475569" }}>
              Note: This is a Delivery Challan for material dispatch/transport. All goods must be verified and checked at the time of delivery.
            </Text>
          </View>
        )}

        {/* Signature Section */}
        <View style={styles.signatureSection} wrap={false}>
          <View style={styles.sigBlock}>
            <View style={styles.sigLine} />
            <Text style={{ fontSize: 7.5, color: "#64748b" }}>
              Customer / Receiver&apos;s Signature &amp; Stamp
            </Text>
          </View>

          <View style={styles.sigBlock}>
            <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold", textAlign: "center" }}>
              For {company.name || "Authorized Company"}
            </Text>
            <View style={styles.sigLine} />
            <Text style={{ fontSize: 7.5, color: "#64748b" }}>Authorized Signatory</Text>
          </View>
        </View>

        {/* Running Footer with Page Numbers & Computer Generated notice */}
        <View style={styles.footer} fixed>
          <Text>This is a computer generated document and does not require physical signature.</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
};
