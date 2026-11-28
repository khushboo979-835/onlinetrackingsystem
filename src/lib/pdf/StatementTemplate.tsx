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

// Register Noto Sans if present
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
} catch {}

export interface StatementEntry {
  date: Date | string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface StatementPdfProps {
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
  fromDate?: string;
  toDate?: string;
  openingBalance: number;
  closingBalance: number;
  entries: StatementEntry[];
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
    width: "60%",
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
    width: "38%",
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
  partyBox: {
    width: "55%",
  },
  summaryCol: {
    width: "42%",
  },
  label: {
    fontFamily: "Helvetica-Bold",
    color: "#334155",
    fontSize: 8,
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
  colDate: { width: "13%" },
  colRef: { width: "17%" },
  colDesc: { width: "32%" },
  colDebit: { width: "12%", textAlign: "right" },
  colCredit: { width: "12%", textAlign: "right" },
  colBal: { width: "14%", textAlign: "right" },
  closingBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#1e3a8a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    padding: 6,
    borderRadius: 4,
    marginBottom: 8,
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

export const PartyStatementDocument: React.FC<StatementPdfProps> = ({
  customer,
  company,
  fromDate,
  toDate,
  openingBalance,
  closingBalance,
  entries,
}) => {
  return (
    <Document title={`Statement_${customer.name}`}>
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
            </Text>
          </View>
          <View style={styles.docTitleBox}>
            <Text style={styles.docTitle}>STATEMENT OF ACCOUNT</Text>
            <Text style={{ fontSize: 7.5, color: "#64748b" }}>
              Period: {fromDate ? formatDateIST(fromDate) : "Inception"} to{" "}
              {toDate ? formatDateIST(toDate) : formatDateIST(new Date())}
            </Text>
          </View>
        </View>

        {/* Party Details & Period Summary */}
        <View style={styles.infoRow}>
          <View style={styles.partyBox}>
            <Text style={[styles.label, { color: "#1e3a8a", marginBottom: 2 }]}>
              Account of:
            </Text>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9.5 }}>{customer.name}</Text>
            {customer.address ? <Text style={styles.companySubText}>{customer.address}</Text> : null}
            <Text style={styles.companySubText}>
              {[customer.city, customer.state].filter(Boolean).join(", ")}
            </Text>
            <Text style={styles.companySubText}>
              {customer.gstin ? `GSTIN: ${customer.gstin}` : "GSTIN: Unregistered / NA"}
              {customer.phone ? ` | Phone: ${customer.phone}` : ""}
            </Text>
          </View>

          <View style={styles.summaryCol}>
            <Text style={[styles.label, { color: "#1e3a8a", marginBottom: 2 }]}>
              Balance Summary:
            </Text>
            <Text style={styles.companySubText}>
              Opening Balance: <Text style={{ fontFamily: "Helvetica-Bold" }}>{formatINR(openingBalance)}</Text>
            </Text>
            <Text style={styles.companySubText}>
              Closing Balance: <Text style={{ fontFamily: "Helvetica-Bold" }}>{formatINR(closingBalance)}</Text>
            </Text>
            <Text style={{ fontSize: 7, color: "#64748b", marginTop: 2 }}>
              Status: {closingBalance > 0 ? "Debit (Party Owes)" : closingBalance < 0 ? "Credit (Advance Paid)" : "Settled (Nil)"}
            </Text>
          </View>
        </View>

        {/* Ledger Table - Header repeats on page break */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={styles.colDate}>Date</Text>
            <Text style={styles.colRef}>Reference</Text>
            <Text style={styles.colDesc}>Particulars</Text>
            <Text style={styles.colDebit}>Debit (INR)</Text>
            <Text style={styles.colCredit}>Credit (INR)</Text>
            <Text style={styles.colBal}>Balance (INR)</Text>
          </View>

          {/* Opening balance row if any */}
          <View style={[styles.tableRow, { backgroundColor: "#f1f5f9" }]}>
            <Text style={styles.colDate}>—</Text>
            <Text style={styles.colRef}>OPENING</Text>
            <Text style={styles.colDesc}>Opening Balance Brought Forward</Text>
            <Text style={styles.colDebit}>{openingBalance > 0 ? formatINR(openingBalance) : "—"}</Text>
            <Text style={styles.colCredit}>{openingBalance < 0 ? formatINR(Math.abs(openingBalance)) : "—"}</Text>
            <Text style={styles.colBal}>{formatINR(openingBalance)}</Text>
          </View>

          {entries.map((e, idx) => (
            <View
              key={idx}
              style={[
                styles.tableRow,
                { backgroundColor: idx % 2 === 1 ? "#f8fafc" : "#ffffff" },
              ]}
              wrap={false}
            >
              <Text style={styles.colDate}>{formatDateIST(e.date)}</Text>
              <Text style={styles.colRef}>{e.reference}</Text>
              <Text style={styles.colDesc}>{e.description}</Text>
              <Text style={styles.colDebit}>{e.debit > 0 ? formatINR(e.debit) : "—"}</Text>
              <Text style={styles.colCredit}>{e.credit > 0 ? formatINR(e.credit) : "—"}</Text>
              <Text style={[styles.colBal, { fontFamily: "Helvetica-Bold" }]}>
                {formatINR(e.runningBalance)}
              </Text>
            </View>
          ))}
        </View>

        {/* Closing Balance Strip */}
        <View style={styles.closingBox} wrap={false}>
          <Text>Net Outstanding Closing Balance:</Text>
          <Text>{formatINR(closingBalance)}</Text>
        </View>

        {/* Amount in words */}
        {closingBalance !== 0 && (
          <View style={[styles.infoRow, { marginTop: 4 }]} wrap={false}>
            <Text>
              <Text style={styles.label}>Closing Balance in Words: </Text>
              <Text style={{ fontStyle: "italic" }}>
                {numberToIndianWords(Math.abs(closingBalance))}
                {closingBalance > 0 ? " (Debit)" : " (Credit)"}
              </Text>
            </Text>
          </View>
        )}

        {/* Running Footer */}
        <View style={styles.footer} fixed>
          <Text>This is a computer generated party statement and does not require physical signature.</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
};
