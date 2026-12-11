import type { Metadata } from "next";
import { headers } from "next/headers";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Attachment } from "@/models/Attachment";
import { Shipment } from "@/models/Shipment";
import { getCompanyConfig } from "@/lib/pdf/companyConfig";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { formatDateIST } from "@/lib/totals";
import TrackAutoRefresh from "@/components/TrackAutoRefresh";
import Image from "next/image";
import { 
  Building2, 
  Check, 
  Truck, 
  Package, 
  MapPin, 
  Phone, 
  AlertTriangle
} from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Order Tracking",
  robots: {
    index: false,
    follow: false,
  },
};

interface TrackPageProps {
  params: Promise<{ token: string }>;
}

const STAGES = [
  { key: "QUOTATION", label: "Quotation Confirmed" },
  { key: "ADVANCE", label: "Advance Received" },
  { key: "MANUFACTURING", label: "Manufacturing" },
  { key: "SHIPPING", label: "Dispatched / Shipping" },
  { key: "DELIVERED", label: "Delivered" },
];

export default async function PublicTrackingPage({ params }: TrackPageProps) {
  const { token } = await params;
  const reqHeaders = await headers();
  const ip = getClientIp(reqHeaders);
  const rate = checkRateLimit(`track_page:${ip}`, 60, 60_000);

  await connectDB();
  const company = await getCompanyConfig();

  if (!rate.allowed) {
    return (
      <TrackingError
        message="Too many requests. Please wait a minute and refresh."
        company={company}
      />
    );
  }

  if (!token || token.length < 32) {
    return <TrackingError message="Invalid tracking token" company={company} />;
  }

  // Find order strictly by publicToken where publicEnabled is true
  const order = await Order.findOne({
    publicToken: token,
    publicEnabled: true,
  })
    .populate("customerId", "name city state")
    .lean();

  if (!order) {
    return (
      <TrackingError
        message="Tracking link is inactive or has expired."
        company={company}
      />
    );
  }

  const cust = order.customerId as unknown as { name: string; city?: string; state?: string } | null;

  // Retrieve ONLY attachments marked visibleToCustomer
  const publicAttachments = await Attachment.find({
    orderId: order._id,
    visibleToCustomer: true,
  })
    .sort({ createdAt: -1 })
    .lean();

  // Retrieve public shipments/challans for this order
  const publicShipments = await Shipment.find({
    orderId: order._id,
  })
    .sort({ dispatchDate: -1 })
    .lean();

  const currentStageIndex = STAGES.findIndex((s) => s.key === order.stage);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800">
      {/* Top Header */}
      <header className="bg-slate-900 text-white py-5 px-4 shadow-md">
        <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {company.logoUrl ? (
              <div className="relative w-10 h-10 bg-white rounded-xl overflow-hidden flex-shrink-0 p-1">
                <Image
                  src={company.logoUrl}
                  alt={company.name || "Company Logo"}
                  fill
                  className="object-contain"
                  sizes="40px"
                />
              </div>
            ) : (
              <div className="p-2 bg-blue-600 rounded-xl text-white">
                <Building2 className="w-6 h-6" />
              </div>
            )}
            <div>
              <h1 className="text-base font-bold tracking-wide">{company.name}</h1>
              <p className="text-xs text-slate-400">Customer Live Order Tracking</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Phone className="w-3.5 h-3.5 text-blue-400" />
            <span>{company.phone}</span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Order Status Banner */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-lg font-bold text-blue-600">
                  {order.quotationNo}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-blue-100 text-blue-800">
                  {order.stage}
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 mt-1">
                {cust?.name || "Customer Order"}
              </h2>
              {cust?.city && (
                <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{[cust.city, cust.state].filter(Boolean).join(", ")}</span>
                </p>
              )}
            </div>

            <div className="flex flex-col sm:items-end justify-between gap-2 text-xs text-slate-500">
              <TrackAutoRefresh quotationNo={order.quotationNo} />

              <div>
                <span className="block text-slate-400">Order Date:</span>
                <span className="font-semibold text-slate-800 font-mono">
                  {formatDateIST(order.quotationDate)}
                </span>
              </div>
            </div>
          </div>

          {/* 5-Stage Live Progress Bar */}
          <div className="pt-6">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
              Live Order Progress
            </h3>

            <div className="space-y-4">
              {STAGES.map((s, idx) => {
                const isDone = idx < currentStageIndex;
                const isCurrent = idx === currentStageIndex;
                const stageDate = order.stageDates?.[s.key.toLowerCase() as keyof typeof order.stageDates];

                return (
                  <div key={s.key} className="flex items-start gap-3">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5 transition ${
                        isDone
                          ? "bg-emerald-600 text-white"
                          : isCurrent
                          ? "bg-blue-600 text-white animate-pulse"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4 stroke-[3]" /> : idx + 1}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-sm font-bold ${
                            isCurrent
                              ? "text-blue-600"
                              : isDone
                              ? "text-slate-900"
                              : "text-slate-400"
                          }`}
                        >
                          {s.label}
                        </span>
                        {stageDate && (
                          <span className="text-xs text-slate-400 font-mono">
                            {formatDateIST(stageDate)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {isDone
                          ? "Completed successfully ✓"
                          : isCurrent
                          ? "Currently in progress at this stage."
                          : "Upcoming step"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Shipping & Dispatch Information (Shown once in Shipping or Delivered) */}
        {(order.stage === "SHIPPING" || order.stage === "DELIVERED") && order.shipping && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-600" />
              <span>Shipping &amp; Transport Details</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
              {order.shipping.transporter && (
                <div>
                  <span className="text-slate-400 block">Transporter:</span>
                  <span className="text-sm font-semibold text-slate-800">
                    {order.shipping.transporter}
                  </span>
                </div>
              )}

              {order.shipping.lrNumber && (
                <div>
                  <span className="text-slate-400 block">LR / Bilty Number:</span>
                  <span className="text-sm font-mono font-bold text-blue-600 uppercase">
                    {order.shipping.lrNumber}
                  </span>
                </div>
              )}

              {order.shipping.vehicleNo && (
                <div>
                  <span className="text-slate-400 block">Vehicle Number:</span>
                  <span className="text-sm font-mono font-semibold text-slate-800 uppercase">
                    {order.shipping.vehicleNo}
                  </span>
                </div>
              )}

              {order.shipping.dispatchDate && (
                <div>
                  <span className="text-slate-400 block">Dispatch Date:</span>
                  <span className="text-sm font-medium text-slate-800">
                    {formatDateIST(order.shipping.dispatchDate)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Order Items Status (Quantity Only - Strictly No Price Leaks) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-600" />
            <span>Ordered Items &amp; Dispatch Status</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Item Description</th>
                  <th className="px-3 py-2.5">Size</th>
                  <th className="px-3 py-2.5 text-right">Ordered</th>
                  <th className="px-3 py-2.5 text-right">Ready</th>
                  <th className="px-3 py-2.5 text-right">Dispatched</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((it, idx) => {
                  const produced = it.producedQty || 0;
                  const dispatched = it.dispatchedQty || 0;
                  const ready = Math.max(0, Math.round((produced - dispatched) * 100) / 100);
                  const isFullyDispatched = dispatched >= it.qty;
                  const prodPct = it.qty > 0 ? Math.min(100, Math.round((produced / it.qty) * 100)) : 0;

                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {it.description}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500">
                        {it.size || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium">
                        {it.qty} {it.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700">
                        {ready} {it.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-600">
                        {dispatched} {it.unit}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          isFullyDispatched
                            ? "bg-emerald-100 text-emerald-800"
                            : dispatched > 0
                            ? "bg-amber-100 text-amber-800"
                            : ready >= it.qty
                            ? "bg-emerald-50 text-emerald-700"
                            : produced > 0
                            ? "bg-blue-100 text-blue-800"
                            : "bg-slate-100 text-slate-600"
                        }`}>
                          {isFullyDispatched
                            ? "Dispatched ✓"
                            : dispatched > 0
                            ? "Partial Dispatch"
                            : produced >= it.qty
                            ? "Ready"
                            : produced > 0
                            ? `In production ${prodPct}%`
                            : "Queued"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Dispatch Batches / Challans Timeline */}
        {publicShipments.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-purple-600" />
              <span>Dispatch Challans ({publicShipments.length})</span>
            </h3>

            <div className="space-y-3">
              {publicShipments.map((s) => (
                <div
                  key={s._id.toString()}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-purple-700">
                        {s.challanNo || s.shipmentNo}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                        {s.status}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 font-mono">
                      Date: {formatDateIST(s.dispatchDate)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-600">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Transporter:</span>
                      <span className="font-semibold text-slate-800">{s.transporter}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">LR / Bilty No:</span>
                      <span className="font-mono font-bold text-blue-700">{s.lrNumber}</span>
                    </div>
                    {s.vehicleNo && (
                      <div>
                        <span className="text-slate-400 block text-[11px]">Vehicle:</span>
                        <span className="font-mono text-slate-800">{s.vehicleNo}</span>
                      </div>
                    )}
                  </div>

                  {s.items && s.items.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[11px] text-slate-400 block mb-1">Dispatched Items:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {s.items.map((it, i) => (
                          <span
                            key={i}
                            className="bg-white border border-slate-200 rounded px-2 py-0.5 text-[11px] text-slate-700 font-medium"
                          >
                            {it.description}: <strong className="text-blue-700">{it.qty} {it.unit}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Public Photos & Documents (Verified with visibleToCustomer) */}
        {publicAttachments.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600" />
              <span>Material Photos &amp; Bilty Copy</span>
            </h3>
            <p className="text-xs text-slate-500">
              Photos and dispatch receipts shared by the company.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {publicAttachments.map((att) => (
                <div
                  key={att._id.toString()}
                  className="border border-slate-200 rounded-xl overflow-hidden shadow-sm"
                >
                  <div className="relative aspect-video bg-slate-100">
                    <Image
                      src={att.url}
                      alt={att.caption || "Order attachment"}
                      fill
                      className="object-cover"
                      sizes="(max-width: 768px) 100vw, 50vw"
                    />
                  </div>
                  <div className="p-3 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-800 block truncate">
                        {att.caption || att.kind}
                      </span>
                      <span className="text-[10px] text-slate-400 uppercase">
                        Stage: {att.stage}
                      </span>
                    </div>
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 font-bold hover:underline"
                    >
                      View Full Size ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Contact Box */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center space-y-2">
          <p className="text-xs text-slate-600">
            For any assistance or inquiries, please contact the company:
          </p>
          <p className="text-sm font-bold text-slate-900">{company.phone}</p>
          <p className="text-[11px] text-slate-400">{company.address}</p>
        </div>
      </main>
    </div>
  );
}

function TrackingError({ message, company }: { message: string; company: { name: string; phone: string } }) {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-lg">
        <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Tracking Details Unavailable</h2>
        <p className="text-xs text-slate-500">{message}</p>
        <div className="pt-4 border-t border-slate-100">
          <p className="text-xs text-slate-400">Please contact the company:</p>
          <p className="text-sm font-bold text-slate-800 mt-1">{company.name}</p>
          <p className="text-xs font-semibold text-blue-600">{company.phone}</p>
        </div>
      </div>
    </div>
  );
}
