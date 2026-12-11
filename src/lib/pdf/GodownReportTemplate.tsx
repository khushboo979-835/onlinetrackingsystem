import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  Image as PdfImage,
  StyleSheet,
  Font,
} from "@react-pdf/renderer";
import path from "path";
import fs from "fs";
import { CompanyConfig } from "./companyConfig";
import { ProductStockInfo } from "@/lib/stock";
import { formatINR, formatDateIST } from "@/lib/totals";

const fontPath = path.join(process.cwd(), "public", "fonts", "NotoSans.ttf");
let hasNotoSans = false;
try {
  if (fs.existsSync(fontPath)) {
    Font.register({
      family: "NotoSans",
      fonts: [
        { src: fontPath, fontWeight: "normal" },
        { src: fontPath, fontWeight: "bold" },
      ],
    });
    hasNotoSans = true;
  }
} catch {
  hasNotoSans = false;
}

const FONT_REGULAR = hasNotoSans ? "NotoSans" : "Helvetica";
const FONT_BOLD = hasNotoSans ? "NotoSans" : "Helvetica-Bold";

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_REGULAR,
    fontSize: 8,
    paddingTop: 24,
    paddingBottom: 42,
    paddingHorizontal: 26,
    color: "#1e293b",
    lineHeight: 1.3,
  },
  headerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1.5,
    borderBottomColor: "#1e3a8a",
    paddingBottom: 8,
    marginBottom: 8,
  },
  companyRow: {
    width: "60%",
    flexDirection: "row",
    alignItems: "flex-start",
    paddingRight: 10,
  },
  companyLogo: {
    width: 40,
    height: 40,
    objectFit: "contain",
    marginRight: 8,
  },
  companyDetails: {
    flex: 1,
  },
  companyName: {
    fontSize: 12,
    fontFamily: FONT_BOLD,
    fontWeight: "bold",
    color: "#1e3a8a",
    marginBottom: 2,
  },
  companySubText: {
    fontSize: 7.5,
    color: "#475569",
    marginBottom: 1,
  },
  docTitleBox: {
    width: "38%",
    alignItems: "flex-end",
  },
  docTitle: {
    fontSize: 11.5,
    fontFamily: FONT_BOLD,
    fontWeight: "bold",
    textTransform: "uppercase",
    color: "#0f172a",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    marginBottom: 3,
  },
  summaryStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 6,
    marginBottom: 8,
  },
  table: {
    width: "100%",
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#1e3a8a",
    color: "#ffffff",
    fontFamily: FONT_BOLD,
    fontWeight: "bold",
    fontSize: 7.5,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 3.5,
    paddingHorizontal: 4,
  },
  colSku: { width: "12%", paddingRight: 3 },
  colName: { width: "26%", paddingRight: 4 },
  colCat: { width: "9%" },
  colLoc: { width: "11%", paddingRight: 3 },
  colMin: { width: "8%", textAlign: "right", paddingRight: 3 },
  colOnHand: { width: "10%", textAlign: "right", paddingRight: 3 },
  colReserved: { width: "10%", textAlign: "right", paddingRight: 3 },
  colAvail: { width: "14%", textAlign: "right" },
  footer: {
    position: "absolute",
    bottom: 14,
    left: 26,
    right: 26,
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: "#64748b",
  },
});

interface GodownReportProps {
  company: CompanyConfig;
  products: ProductStockInfo[];
  filterLabel?: string;
}

export const GodownReportDocument: React.FC<GodownReportProps> = ({
  company,
  products,
  filterLabel,
}) => {
  const totalOnHand = products.reduce((s, p) => s + p.onHand, 0);
  const totalReserved = products.reduce((s, p) => s + p.reserved, 0);
  const totalAvailable = products.reduce((s, p) => s + p.available, 0);
  const lowStockCount = products.filter((p) => p.isLowStock).length;
  const estStockValue = products.reduce((s, p) => s + p.onHand * (p.defaultRate || 0), 0);

  return (
    <Document title="Godown Stock Report">
      <Page size="A4" style={styles.page}>
        <View style={styles.headerContainer}>
          <View style={styles.companyRow}>
            {company.logoUrl ? (
              <PdfImage src={company.logoUrl} style={styles.companyLogo} />
            ) : null}
            <View style={styles.companyDetails}>
              <Text style={styles.companyName}>{company.name || "Company Not Configured"}</Text>
              {company.address ? <Text style={styles.companySubText}>{company.address}</Text> : null}
              <Text style={styles.companySubText}>
                {[company.city, company.state, company.pincode].filter(Boolean).join(", ")}
              </Text>
              <Text style={styles.companySubText}>
                {[
                  company.gstin ? `GSTIN: ${company.gstin}` : "",
                  company.phone ? `Phone: ${company.phone}` : "",
                ]
                  .filter(Boolean)
                  .join(" | ")}
              </Text>
            </View>
          </View>
          <View style={styles.docTitleBox}>
            <Text style={styles.docTitle}>GODOWN STOCK REPORT</Text>
            <Text style={{ fontSize: 7.5, color: "#64748b" }}>
              Generated: {formatDateIST(new Date())}
            </Text>
            {filterLabel ? (
              <Text style={{ fontSize: 7, color: "#475569", marginTop: 1 }}>{filterLabel}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.summaryStrip}>
          <Text>Items: {products.length}</Text>
          <Text>On Hand: {totalOnHand}</Text>
          <Text>Reserved: {totalReserved}</Text>
          <Text>Available: {totalAvailable}</Text>
          <Text>Low Stock: {lowStockCount}</Text>
          <Text>Est. Value: {formatINR(estStockValue)}</Text>
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={styles.colSku}>SKU</Text>
            <Text style={styles.colName}>Product &amp; Size</Text>
            <Text style={styles.colCat}>Cat.</Text>
            <Text style={styles.colLoc}>Location</Text>
            <Text style={styles.colMin}>Min</Text>
            <Text style={styles.colOnHand}>On Hand</Text>
            <Text style={styles.colReserved}>Reserved</Text>
            <Text style={styles.colAvail}>Available</Text>
          </View>

          {products.map((p, idx) => (
            <View
              key={p.productId}
              style={[
                styles.tableRow,
                { backgroundColor: idx % 2 === 1 ? "#f8fafc" : "#ffffff" },
              ]}
              wrap={false}
            >
              <Text style={styles.colSku}>{p.sku}</Text>
              <Text style={styles.colName}>
                {p.name}
                {p.size ? ` (${p.size})` : ""}
              </Text>
              <Text style={styles.colCat}>{p.category}</Text>
              <Text style={styles.colLoc}>{p.godownLocation || "—"}</Text>
              <Text style={styles.colMin}>{p.minStockLevel}</Text>
              <Text style={styles.colOnHand}>
                {p.onHand} {p.unit}
              </Text>
              <Text style={styles.colReserved}>
                {p.reserved} {p.unit}
              </Text>
              <Text
                style={[
                  styles.colAvail,
                  {
                    fontFamily: FONT_BOLD,
                    fontWeight: "bold",
                    color: p.isLowStock ? "#b91c1c" : "#047857",
                  },
                ]}
              >
                {p.available} {p.unit}
                {p.isLowStock ? " (LOW)" : ""}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>This is a computer generated document and does not require physical signature.</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
};
