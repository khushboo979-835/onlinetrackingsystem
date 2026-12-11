import { deriveItemStatus } from "@/lib/stages";

/**
 * Public sanitized projection builder (excludes all pricing, payments, internal notes, and follow-ups).
 */
export function buildPublicTrackingPayload(input: {
  company: { name: string; logoUrl?: string; phone: string; address: string };
  order: {
    quotationNo: string;
    quotationDate: Date | string;
    stage: string;
    stageDates?: Record<string, Date | string | undefined>;
    customerName: string;
    city?: string;
    state?: string;
    items: Array<{
      description: string;
      size?: string;
      unit: string;
      qty: number;
      producedQty?: number;
      readyQty?: number;
      dispatchedQty?: number;
      itemStatus?: string;
    }>;
  };
  shipments: Array<{
    id: string;
    challanNo?: string;
    shipmentNo: string;
    transporter: string;
    lrNumber: string;
    vehicleNo?: string;
    dispatchDate: Date | string;
    status: string;
    items: Array<{ description: string; qty: number; unit: string }>;
  }>;
  attachments: Array<{
    id: string;
    url: string;
    caption?: string;
    kind: string;
    stage: string;
    visibleToCustomer: boolean;
  }>;
}) {
  return {
    company: {
      name: input.company.name,
      logoUrl: input.company.logoUrl || "",
      phone: input.company.phone,
      address: input.company.address,
    },
    order: {
      quotationNo: input.order.quotationNo,
      quotationDate: input.order.quotationDate,
      stage: input.order.stage,
      stageDates: input.order.stageDates || {},
      customerName: input.order.customerName,
      city: input.order.city || "",
      state: input.order.state || "",
      items: input.order.items.map((it) => {
        const producedQty = it.producedQty || 0;
        const dispatchedQty = it.dispatchedQty || 0;
        const readyQty = Math.max(0, Math.round((producedQty - dispatchedQty) * 100) / 100);
        return {
          description: it.description,
          size: it.size || "",
          unit: it.unit,
          qty: it.qty,
          readyQty,
          dispatchedQty,
          itemStatus: it.itemStatus || deriveItemStatus(it.qty, producedQty, dispatchedQty),
        };
      }),
    },
    shipments: input.shipments.map((s) => ({
      id: s.id,
      challanNo: s.challanNo || s.shipmentNo,
      transporter: s.transporter,
      lrNumber: s.lrNumber,
      vehicleNo: s.vehicleNo || "",
      dispatchDate: s.dispatchDate,
      status: s.status,
      items: s.items.map((si) => ({
        description: si.description,
        qty: si.qty,
        unit: si.unit,
      })),
    })),
    attachments: input.attachments
      .filter((att) => att.visibleToCustomer)
      .map((att) => ({
        id: att.id,
        url: att.url,
        caption: att.caption || att.kind,
        kind: att.kind,
        stage: att.stage,
      })),
  };
}
