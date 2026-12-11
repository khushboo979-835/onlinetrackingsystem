"use client";

import { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import { 
  ArrowLeft, 
  Phone, 
  MessageSquare, 
  FileSpreadsheet, 
  Calendar,
  CalendarCheck,
  Loader2, 
  AlertCircle, 
  ShieldCheck, 
  CreditCard, 
  History, 
  PlusCircle, 
  IndianRupee, 
  Hammer, 
  Truck, 
  CheckCircle, 
  Image as ImageIcon,
  Save,
  FileDown,
  Copy,
  Check,
  Share2,
  ExternalLink,
  RefreshCw,
  Trash2,
  X,
  Edit3
} from "lucide-react";
import { formatINR, formatDateIST } from "@/lib/totals";
import StageBar, { OrderStage } from "@/components/StageBar";
import PaymentModal from "@/components/PaymentModal";
import PhotoUploader from "@/components/PhotoUploader";

interface OrderItem {
  _id?: string;
  productId?: string;
  description: string;
  size: string;
  hsn: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
  producedQty?: number;
  readyQty?: number;
  dispatchedQty?: number;
  itemStatus?: string;
  productionNotes?: Array<{ date: string; qty: number; note: string }>;
}

interface ShipmentRecord {
  id: string;
  shipmentNo: string;
  challanNo?: string;
  invoiceNo?: string;
  items: Array<{ orderItemId: string; description: string; size?: string; unit: string; qty: number }>;
  transporter: string;
  lrNumber: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  dispatchDate: string;
  eta?: string;
  ewayBillNo?: string;
  freightAmount?: number;
  status: "DISPATCHED" | "IN_TRANSIT" | "DELIVERED";
  deliveredDate?: string;
  receivedBy?: string;
  notes?: string;
  createdAt?: string;
}

interface OrderDetail {
  id: string;
  quotationNo: string;
  invoiceNo?: string | null;
  invoiceDate?: string | null;
  invoiceLocked?: boolean;
  paymentStatus?: "PENDING" | "PARTIAL" | "PAID";
  version?: number;
  quotationDate: string;
  validTill: string;
  customer: {
    id: string;
    name: string;
    contactPerson: string;
    phone: string;
    whatsapp: string;
    city: string;
    state: string;
    gstin: string;
    address: string;
  } | null;
  owner: { id: string; name: string; email: string } | null;
  items: OrderItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstAmount: number;
  freight: number;
  roundOff: number;
  grandTotal: number;
  stage: OrderStage;
  status: "OPEN" | "CANCELLED" | "LOST";
  stageDates: Record<string, string>;
  manufacturing: {
    progressPercent: number;
    startDate?: string;
    readyDate?: string;
    remarks?: string;
  };
  shipping: {
    transporter?: string;
    lrNumber?: string;
    vehicleNo?: string;
    dispatchDate?: string;
    eta?: string;
    freightPaidBy?: "PAID_BY_COMPANY" | "TO_PAY_CUSTOMER";
  };
  delivery: {
    deliveredDate?: string;
    receivedBy?: string;
    remarks?: string;
  };
  publicToken: string;
  publicEnabled?: boolean;
  terms: string;
  notes: string;
  advanceRequiredPercent: number;
  createdAt: string;
  updatedAt: string;
}

interface PaymentRecord {
  id: string;
  type: "ADVANCE" | "BALANCE" | "OTHER";
  amount: number;
  mode: string;
  referenceNo: string;
  receivedDate: string;
  note: string;
  createdAt?: string;
}

interface ActivityItem {
  id: string;
  action: string;
  fromStage: string;
  toStage: string;
  meta: Record<string, unknown>;
  user: { name: string; role: string } | null;
  at: string;
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.id;

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [totalPaid, setTotalPaid] = useState(0);
  const [balance, setBalance] = useState(0);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [followups, setFollowups] = useState<Array<{
    id: string;
    doneAt: string;
    mode: "CALL" | "WHATSAPP" | "VISIT" | "EMAIL";
    note: string;
    outcome?: string;
    nextDate?: string;
  }>>([]);
  const [showFollowUpForm, setShowFollowUpForm] = useState(false);
  const [fuMode, setFuMode] = useState<"CALL" | "WHATSAPP" | "VISIT" | "EMAIL">("CALL");
  const [fuNote, setFuNote] = useState("");
  const [fuOutcome, setFuOutcome] = useState("");
  const [fuNextDate, setFuNextDate] = useState("");
  const [savingFu, setSavingFu] = useState(false);

  // Production Modal State
  const [showProdModal, setShowProdModal] = useState(false);
  const [selectedItemForProd, setSelectedItemForProd] = useState<OrderItem | null>(null);
  const [prodQty, setProdQty] = useState("");
  const [prodNote, setProdNote] = useState("");
  const [loggingProd, setLoggingProd] = useState(false);

  // Partial Dispatch / Shipment Modal State
  const [showShipModal, setShowShipModal] = useState(false);
  const [dispatchItemQtys, setDispatchItemQtys] = useState<Record<string, number>>({});
  const [shipTransporter, setShipTransporter] = useState("");
  const [shipLrNumber, setShipLrNumber] = useState("");
  const [shipVehicleNo, setShipVehicleNo] = useState("");
  const [shipDriverName, setShipDriverName] = useState("");
  const [shipDriverPhone, setShipDriverPhone] = useState("");
  const [shipDispatchDate, setShipDispatchDate] = useState("");
  const [shipEta, setShipEta] = useState("");
  const [shipEwayBill, setShipEwayBill] = useState("");
  const [shipFreightAmount, setShipFreightAmount] = useState("0");
  const [shipNotes, setShipNotes] = useState("");
  const [shipOverrideReason, setShipOverrideReason] = useState("");
  const [submittingShipment, setSubmittingShipment] = useState(false);

  // Mark Shipment Delivered Modal State
  const [deliverModalShipment, setDeliverModalShipment] = useState<ShipmentRecord | null>(null);
  const [deliverModalDate, setDeliverModalDate] = useState("");
  const [deliverModalReceivedBy, setDeliverModalReceivedBy] = useState("");
  const [deliverModalNotes, setDeliverModalNotes] = useState("");
  const [markingDelivered, setMarkingDelivered] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    "items" | "payments" | "manufacturing" | "shipping" | "delivery" | "photos" | "followups" | "history"
  >("items");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // Edit Order Items / Locked Invoice Modal State
  const [showEditOrderModal, setShowEditOrderModal] = useState(false);
  const [editItems, setEditItems] = useState<Array<{
    productId?: string;
    description: string;
    size: string;
    hsn: string;
    qty: string;
    unit: string;
    rate: string;
  }>>([]);
  const [editDiscountPercent, setEditDiscountPercent] = useState("0");
  const [editGstPercent, setEditGstPercent] = useState("18");
  const [editFreight, setEditFreight] = useState("0");
  const [editTerms, setEditTerms] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editOrderError, setEditOrderError] = useState<string | null>(null);
  const [savingOrderEdits, setSavingOrderEdits] = useState(false);

  // Manufacturing Form State
  const [mfgProgress, setMfgProgress] = useState(0);
  const [mfgRemarks, setMfgRemarks] = useState("");
  const [mfgReadyDate, setMfgReadyDate] = useState("");
  const [savingMfg, setSavingMfg] = useState(false);

  // Shipping Form State
  const [transporter, setTransporter] = useState("");
  const [lrNumber, setLrNumber] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [dispatchDate, setDispatchDate] = useState("");
  const [eta, setEta] = useState("");
  const [freightPaidBy, setFreightPaidBy] = useState<"PAID_BY_COMPANY" | "TO_PAY_CUSTOMER">("TO_PAY_CUSTOMER");
  const [savingShipping, setSavingShipping] = useState(false);

  // Delivery Form State
  const [deliveredDate, setDeliveredDate] = useState("");
  const [receivedBy, setReceivedBy] = useState("");
  const [deliveryRemarks, setDeliveryRemarks] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);

  // Tracking link state
  const [copied, setCopied] = useState(false);
  const [updatingToken, setUpdatingToken] = useState(false);
  const [issuingInvoice, setIssuingInvoice] = useState(false);

  const handleIssueInvoice = async () => {
    if (!order || issuingInvoice) return;
    if (order.invoiceLocked && order.invoiceNo) return;
    if (!confirm("Issue and lock official Tax Invoice number for this order?")) return;
    setIssuingInvoice(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/invoice`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to issue invoice");
      }
      await fetchOrderData();
      alert(`Invoice ${json.data.invoiceNo} issued and locked!`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to issue invoice");
    } finally {
      setIssuingInvoice(false);
    }
  };

  const handleCopyTrackingLink = () => {
    if (!order?.publicToken) return;
    const url = `${window.location.origin}/track/${order.publicToken}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleToggleTracking = async (action: "regenerate" | "toggle") => {
    setUpdatingToken(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error?.message || "Token update failed");
      await fetchOrderData();
      alert(action === "regenerate" ? "New public tracking link generated!" : "Tracking link status updated!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Error updating token");
    } finally {
      setUpdatingToken(false);
    }
  };

  const fetchOrderData = useCallback(async () => {
    try {
      setLoading(true);
      const [orderRes, payRes, actRes, fuRes, shipRes] = await Promise.all([
        fetch(`/api/orders/${orderId}`),
        fetch(`/api/orders/${orderId}/payments`),
        fetch(`/api/orders/${orderId}/activity`),
        fetch(`/api/orders/${orderId}/followups`),
        fetch(`/api/orders/${orderId}/shipments`),
      ]);

      const [orderJson, payJson, actJson, fuJson, shipJson] = await Promise.all([
        orderRes.json(),
        payRes.json(),
        actRes.json(),
        fuRes.json(),
        shipRes.json(),
      ]);

      if (!orderRes.ok || !orderJson.ok) {
        throw new Error(orderJson.error?.message || "Order not found (404)");
      }

      const ordData: OrderDetail = orderJson.data;
      setOrder(ordData);
      setMfgProgress(ordData.manufacturing?.progressPercent || 0);
      setMfgRemarks(ordData.manufacturing?.remarks || "");
      setMfgReadyDate(ordData.manufacturing?.readyDate ? ordData.manufacturing.readyDate.split("T")[0] : "");

      setTransporter(ordData.shipping?.transporter || "");
      setLrNumber(ordData.shipping?.lrNumber || "");
      setVehicleNo(ordData.shipping?.vehicleNo || "");
      setDispatchDate(ordData.shipping?.dispatchDate ? ordData.shipping.dispatchDate.split("T")[0] : "");
      setEta(ordData.shipping?.eta ? ordData.shipping.eta.split("T")[0] : "");
      setFreightPaidBy(ordData.shipping?.freightPaidBy || "TO_PAY_CUSTOMER");

      setDeliveredDate(ordData.delivery?.deliveredDate ? ordData.delivery.deliveredDate.split("T")[0] : "");
      setReceivedBy(ordData.delivery?.receivedBy || "");
      setDeliveryRemarks(ordData.delivery?.remarks || "");

      if (payJson.ok) {
        setPayments(payJson.data.payments);
        setTotalPaid(payJson.data.totalPaid);
        setBalance(payJson.data.balance);
      }
      if (actJson.ok) {
        setActivities(actJson.data);
      }
      if (fuJson.ok) {
        setFollowups(fuJson.data);
      }
      if (shipJson.ok) {
        setShipments(shipJson.data.shipments || []);
      }
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching order");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  const handleLogProduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemForProd) return;
    const qtyNum = Number(prodQty);
    if (!qtyNum || qtyNum <= 0) {
      alert("Please enter a valid production quantity");
      return;
    }

    setLoggingProd(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/production`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          orderItemId: selectedItemForProd._id,
          qty: qtyNum,
          note: prodNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const errMsg = typeof json.error === "string" ? json.error : json.error?.message;
        throw new Error(errMsg || "Production entry failed");
      }
      setShowProdModal(false);
      setSelectedItemForProd(null);
      setProdQty("");
      setProdNote("");
      await fetchOrderData();
      alert("Production entry recorded successfully!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to log production");
    } finally {
      setLoggingProd(false);
    }
  };

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingShipment) return;
    if (!shipTransporter.trim()) {
      alert("Transporter name is required");
      return;
    }
    if (!shipLrNumber.trim()) {
      alert("LR / Bilty number is required");
      return;
    }

    const itemsToDispatch: Array<{ orderItemId: string; qty: number }> = [];
    for (const [orderItemId, qty] of Object.entries(dispatchItemQtys)) {
      if (qty && qty > 0) {
        itemsToDispatch.push({ orderItemId, qty });
      }
    }

    if (itemsToDispatch.length === 0) {
      alert("Please select quantity for at least one item to dispatch");
      return;
    }

    setSubmittingShipment(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/shipments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          items: itemsToDispatch,
          transporter: shipTransporter.trim(),
          lrNumber: shipLrNumber.trim(),
          vehicleNo: shipVehicleNo.trim() || undefined,
          driverName: shipDriverName.trim() || undefined,
          driverPhone: shipDriverPhone.trim() || undefined,
          dispatchDate: shipDispatchDate || undefined,
          eta: shipEta || undefined,
          ewayBillNo: shipEwayBill.trim() || undefined,
          freightAmount: Number(shipFreightAmount) || 0,
          notes: shipNotes.trim() || undefined,
          overrideReason: shipOverrideReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const errMsg = typeof json.error === "string" ? json.error : json.error?.message;
        throw new Error(errMsg || "Dispatch creation failed");
      }
      setShowShipModal(false);
      setDispatchItemQtys({});
      setShipTransporter("");
      setShipLrNumber("");
      setShipVehicleNo("");
      setShipDriverName("");
      setShipDriverPhone("");
      setShipDispatchDate("");
      setShipEta("");
      setShipEwayBill("");
      setShipFreightAmount("0");
      setShipNotes("");
      setShipOverrideReason("");
      await fetchOrderData();
      alert("Dispatch Challan created successfully!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to create dispatch");
    } finally {
      setSubmittingShipment(false);
    }
  };

  const handleMarkShipmentDelivered = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverModalShipment || markingDelivered) return;
    setMarkingDelivered(true);
    try {
      const res = await fetch(
        `/api/orders/${orderId}/shipments/${deliverModalShipment.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "DELIVERED",
            deliveredDate: deliverModalDate || undefined,
            receivedBy: deliverModalReceivedBy.trim() || undefined,
            notes: deliverModalNotes.trim() || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const errMsg = typeof json.error === "string" ? json.error : json.error?.message;
        throw new Error(errMsg || "Failed to mark shipment delivered");
      }
      setDeliverModalShipment(null);
      setDeliverModalDate("");
      setDeliverModalReceivedBy("");
      setDeliverModalNotes("");
      await fetchOrderData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update shipment");
    } finally {
      setMarkingDelivered(false);
    }
  };

  const openEditOrderModal = () => {
    if (!order) return;
    setEditOrderError(null);
    setEditReason("");
    setEditItems(
      order.items.map((it) => ({
        productId: it.productId,
        description: it.description,
        size: it.size || "",
        hsn: it.hsn || "7308",
        qty: String(it.qty),
        unit: it.unit || "NOS",
        rate: String(it.rate),
      }))
    );
    setEditDiscountPercent(String(order.discountPercent || 0));
    setEditGstPercent(String(order.gstPercent || 18));
    setEditFreight(String(order.freight || 0));
    setEditTerms(order.terms || "");
    setShowEditOrderModal(true);
  };

  const handleSaveOrderEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || savingOrderEdits) return;

    const requiresReason = order.stage !== "QUOTATION" || Boolean(order.invoiceLocked);
    if (requiresReason && !editReason.trim()) {
      setEditOrderError("A written audit reason is required to modify post-quotation or locked invoice details.");
      return;
    }

    if (editItems.length === 0 || editItems.some((it) => !it.description.trim() || Number(it.qty) <= 0)) {
      setEditOrderError("Every item needs a description and quantity > 0.");
      return;
    }

    setSavingOrderEdits(true);
    setEditOrderError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: order.version,
          items: editItems.map((it) => ({
            productId: it.productId || undefined,
            description: it.description.trim(),
            size: it.size.trim(),
            hsn: it.hsn.trim() || "7308",
            qty: Number(it.qty),
            unit: it.unit.trim() || "NOS",
            rate: Number(it.rate) || 0,
          })),
          discountPercent: Number(editDiscountPercent) || 0,
          gstPercent: Number(editGstPercent) || 18,
          freight: Number(editFreight) || 0,
          terms: editTerms,
          editReason: editReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = typeof json.error === "string" ? json.error : json.error?.message;
        throw new Error(msg || "Failed to update order items");
      }
      setShowEditOrderModal(false);
      await fetchOrderData();
    } catch (err: unknown) {
      setEditOrderError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSavingOrderEdits(false);
    }
  };

  useEffect(() => {
    fetchOrderData();

    // Check user role
    fetch("/api/admin/users")
      .then((res) => res.json())
      .then((json) => {
        if (json.ok) setIsAdmin(true);
      })
      .catch(() => {});
  }, [fetchOrderData]);

  const handleSaveManufacturing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMfg(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manufacturing: {
            progressPercent: Number(mfgProgress),
            remarks: mfgRemarks.trim(),
            readyDate: mfgReadyDate || undefined,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error?.message || "Save error");
      await fetchOrderData();
      alert("Manufacturing details saved successfully!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingMfg(false);
    }
  };

  const handleSaveShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShipping(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping: {
            transporter: transporter.trim(),
            lrNumber: lrNumber.trim(),
            vehicleNo: vehicleNo.trim(),
            dispatchDate: dispatchDate || undefined,
            eta: eta || undefined,
            freightPaidBy,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error?.message || "Save error");
      await fetchOrderData();
      alert("Shipping details saved successfully!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingShipping(false);
    }
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDelivery(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delivery: {
            deliveredDate: deliveredDate || undefined,
            receivedBy: receivedBy.trim(),
            remarks: deliveryRemarks.trim(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error?.message || "Save error");
      await fetchOrderData();
      alert("Delivery details saved successfully!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingDelivery(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!confirm("Are you sure you want to delete this payment record?")) return;
    try {
      const res = await fetch(`/api/orders/${orderId}/payments/${paymentId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to delete payment");
      }
      await fetchOrderData();
      alert("Payment record deleted");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuNote.trim()) {
      alert("Follow-up note is required");
      return;
    }
    const isClosed = order?.stage === "DELIVERED" || order?.status !== "OPEN";
    if (!isClosed && !fuNextDate) {
      alert("Please select the next follow-up date");
      return;
    }

    setSavingFu(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/followups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: fuMode,
          note: fuNote.trim(),
          outcome: fuOutcome.trim() || undefined,
          nextDate: fuNextDate || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message || "Failed to record follow-up");
      }

      setFuNote("");
      setFuOutcome("");
      setFuNextDate("");
      setShowFollowUpForm(false);
      await fetchOrderData();
      alert("Follow-up recorded and next follow-up date updated!");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Follow-up error");
    } finally {
      setSavingFu(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
        <p className="text-sm text-slate-500">Loading order details...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-red-200 text-center max-w-md mx-auto space-y-4">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Record Not Found (404)</h2>
        <p className="text-xs text-slate-500">
          This order does not exist or is outside your assigned access scope.
        </p>
        <Link
          href="/orders"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Orders List</span>
        </Link>
      </div>
    );
  }

  const cust = order.customer;
  const advanceAmountRequired = Math.round(order.grandTotal * ((order.advanceRequiredPercent || 50) / 100));

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <Link
              href="/orders"
              className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 transition mt-1"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xl font-extrabold text-blue-600">
                  {order.quotationNo}
                </span>
                {order.invoiceNo && (
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {order.invoiceNo} {order.invoiceLocked ? "🔒" : ""}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-blue-100 text-blue-800">
                  {order.stage}
                </span>
                {order.paymentStatus && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                      order.paymentStatus === "PAID"
                        ? "bg-emerald-100 text-emerald-800"
                        : order.paymentStatus === "PARTIAL"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {order.paymentStatus}
                  </span>
                )}
                {order.owner && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                    Owner: {order.owner.name}
                  </span>
                )}
              </div>

              {cust && (
                <div className="mt-1 flex items-center gap-2">
                  <Link
                    href={`/customers/${cust.id}`}
                    className="text-base font-bold text-slate-900 hover:text-blue-600 transition"
                  >
                    {cust.name}
                  </Link>
                  {cust.city && <span className="text-xs text-slate-400">• {cust.city}</span>}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cust && (
              <>
                <a
                  href={`tel:+91${cust.phone}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition"
                >
                  <Phone className="w-4 h-4 text-blue-600" />
                  <span>Call</span>
                </a>

                <a
                  href={`https://wa.me/91${cust.whatsapp || cust.phone}?text=Hello%20${encodeURIComponent(
                    cust.name
                  )},%20here%20is%20an%20update%20for%20your%20order%20${order.quotationNo}%20(Total:%20${formatINR(
                    order.grandTotal
                  )}).`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>WhatsApp</span>
                </a>
              </>
            )}

            <button
              onClick={() => setShowPaymentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
            >
              <IndianRupee className="w-4 h-4" />
              <span>Record Payment</span>
            </button>
          </div>
        </div>

        {/* Financial Highlights */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4">
          <div>
            <span className="text-xs text-slate-400 block font-medium">Grand Total</span>
            <span className="text-xl font-extrabold text-slate-900 font-mono">
              {formatINR(order.grandTotal)}
            </span>
          </div>

          <div>
            <span className="text-xs text-slate-400 block font-medium">Total Paid</span>
            <span className="text-lg font-bold text-emerald-600 font-mono">
              {formatINR(totalPaid)}
            </span>
          </div>

          <div>
            <span className="text-xs text-slate-400 block font-medium">Pending Balance</span>
            <span className="text-lg font-bold text-red-600 font-mono">
              {formatINR(balance)}
            </span>
          </div>

          <div>
            <span className="text-xs text-slate-400 block font-medium">Advance Required ({order.advanceRequiredPercent}%)</span>
            <span className="text-sm font-semibold text-slate-700 font-mono">
              {formatINR(advanceAmountRequired)}
            </span>
          </div>

          <div>
            <span className="text-xs text-slate-400 block font-medium">Quotation Date</span>
            <span className="text-xs font-medium text-slate-700 flex items-center gap-1 mt-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {formatDateIST(order.quotationDate)}
            </span>
          </div>
        </div>

        {/* Phase 6: Documents & Public Tracking Quick Actions */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
          {/* PDF Downloads */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600 block sm:inline mb-1 sm:mb-0 mr-1">
              Documents:
            </span>

            <a
              href={`/api/orders/${order.id}/pdf/quotation`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-600" />
              <span>Quotation PDF</span>
            </a>

            <a
              href={`/api/orders/${order.id}/pdf/invoice`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-600" />
              <span>{order.invoiceNo ? `Invoice (${order.invoiceNo})` : "Proforma Invoice"}</span>
            </a>

            {!order.invoiceLocked && order.status === "OPEN" && (
              <button
                type="button"
                onClick={handleIssueInvoice}
                disabled={issuingInvoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shadow-sm disabled:opacity-60"
              >
                {issuingInvoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                <span>Issue &amp; Lock Invoice</span>
              </button>
            )}

            <a
              href={`/api/orders/${order.id}/pdf/challan`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5 text-purple-600" />
              <span>Challan PDF</span>
            </a>
          </div>

          {/* Tracking Link & WhatsApp */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleCopyTrackingLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition shadow-sm"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
              <span>{copied ? "Link Copied!" : "Copy Tracking Link"}</span>
            </button>

            {order.publicToken && (
              <a
                href={`/track/${order.publicToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-blue-600 text-xs font-semibold hover:bg-slate-100 transition shadow-sm"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Tracking</span>
              </a>
            )}

            {cust && (
              <a
                href={`https://wa.me/91${cust.whatsapp || cust.phone}?text=Hello%20${encodeURIComponent(
                  cust.name
                )},%20track%20the%20live%20status%20of%20your%20order%20(${order.quotationNo})%20here:%20${encodeURIComponent(
                  typeof window !== "undefined"
                    ? `${window.location.origin}/track/${order.publicToken}`
                    : `/track/${order.publicToken}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>WhatsApp Share</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => handleToggleTracking("toggle")}
              disabled={updatingToken}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                order.publicEnabled !== false
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                  : "bg-red-50 border-red-200 text-red-700 hover:bg-red-100"
              }`}
              title="Enable or revoke customer tracking access"
            >
              {order.publicEnabled !== false ? "Tracking: ON" : "Tracking: Revoked"}
            </button>

            <button
              onClick={() => handleToggleTracking("regenerate")}
              disabled={updatingToken}
              className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800 transition"
              title="Regenerate tracking link"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updatingToken ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* StageBar Component */}
      <StageBar
        orderId={order.id}
        currentStage={order.stage}
        status={order.status}
        isAdmin={isAdmin}
        version={order.version}
        onStageUpdated={fetchOrderData}
        onOpenPaymentModal={() => setShowPaymentModal(true)}
      />

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-1 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab("items")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "items"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Items &amp; Quotation ({order.items.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("payments")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "payments"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Payments ({payments.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("manufacturing")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "manufacturing"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Hammer className="w-4 h-4" />
          <span>Manufacturing ({order.manufacturing?.progressPercent || 0}%)</span>
        </button>

        <button
          onClick={() => setActiveTab("shipping")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "shipping"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Shipping &amp; Bilty</span>
        </button>

        <button
          onClick={() => setActiveTab("delivery")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "delivery"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CheckCircle className="w-4 h-4" />
          <span>Delivery</span>
        </button>

        <button
          onClick={() => setActiveTab("photos")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "photos"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>Photos &amp; Files</span>
        </button>

        <button
          onClick={() => setActiveTab("followups")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "followups"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CalendarCheck className="w-4 h-4 text-amber-500" />
          <span>Follow-ups ({followups.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("history")}
          className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
            activeTab === "history"
              ? "bg-white text-blue-600 shadow-sm border border-slate-200"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <History className="w-4 h-4" />
          <span>Audit Log ({activities.length})</span>
        </button>
      </div>

      {/* Tab 1: Items & Totals */}
      {activeTab === "items" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          {order.status === "OPEN" && ((order.stage === "QUOTATION" && !order.invoiceLocked) || isAdmin) && (
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <p className="text-xs text-slate-500">
                {order.invoiceLocked
                  ? "Issued invoice is locked. Admin may modify with a logged reason."
                  : order.stage !== "QUOTATION"
                  ? "Order is past Quotation stage. Admin may adjust items with a reason."
                  : "Quotation items and pricing are editable prior to advance/locking."}
              </p>
              <button
                type="button"
                onClick={openEditOrderModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{order.invoiceLocked ? "Admin Edit Locked Invoice" : "Edit Items & Pricing"}</span>
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Item Description</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">HSN</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 text-right">Rate (₹)</th>
                  <th className="px-4 py-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((item, index) => (
                  <tr key={index} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">{index + 1}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{item.description}</td>
                    <td className="px-4 py-3 text-xs">{item.size || "—"}</td>
                    <td className="px-4 py-3 text-xs font-mono">{item.hsn || "7308"}</td>
                    <td className="px-4 py-3 text-right font-mono font-medium">
                      {item.qty} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{formatINR(item.rate)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      {formatINR(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row justify-between gap-6">
            <div className="max-w-md space-y-3">
              {order.terms && (
                <div>
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Terms &amp; Conditions
                  </h4>
                  <pre className="text-xs text-slate-600 whitespace-pre-line bg-slate-50 p-3 rounded-xl border border-slate-100 font-sans">
                    {order.terms}
                  </pre>
                </div>
              )}

              {order.notes && (
                <div>
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Internal Notes
                  </h4>
                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {order.notes}
                  </p>
                </div>
              )}
            </div>

            <div className="w-full sm:w-80 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="font-mono font-medium">{formatINR(order.subtotal)}</span>
              </div>

              {order.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Discount ({order.discountPercent}%):</span>
                  <span className="font-mono font-medium">- {formatINR(order.discountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between text-slate-600">
                <span>GST ({order.gstPercent}%):</span>
                <span className="font-mono font-medium">{formatINR(order.gstAmount)}</span>
              </div>

              {order.freight > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Freight:</span>
                  <span className="font-mono font-medium">{formatINR(order.freight)}</span>
                </div>
              )}

              {order.roundOff !== 0 && (
                <div className="flex justify-between text-slate-400 text-xs">
                  <span>Round off:</span>
                  <span className="font-mono">{order.roundOff > 0 ? `+₹${order.roundOff}` : `-₹${Math.abs(order.roundOff)}`}</span>
                </div>
              )}

              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                <span className="font-bold text-slate-900 text-base">Grand Total:</span>
                <span className="font-mono font-extrabold text-2xl text-blue-600">
                  {formatINR(order.grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Payments */}
      {activeTab === "payments" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Payments &amp; Collection Ledger</h3>
              <p className="text-xs text-slate-500">Details of advance and balance payments.</p>
            </div>
            <button
              onClick={() => setShowPaymentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add New Payment</span>
            </button>
          </div>

          {payments.length === 0 ? (
            <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
              <CreditCard className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="font-medium text-slate-700">No Payments Recorded</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Click &apos;Add New Payment&apos; when advance or balance payment is received.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Reference / UTR</th>
                    <th className="px-4 py-3">Note</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 text-xs font-mono">{formatDateIST(p.receivedDate)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            p.type === "ADVANCE"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {p.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-700">{p.mode}</td>
                      <td className="px-4 py-3 font-mono text-xs">{p.referenceNo || "—"}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{p.note || "—"}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                        {formatINR(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeletePayment(p.id)}
                          className="p-1 text-slate-400 hover:text-red-600 transition rounded hover:bg-red-50"
                          title="Delete Payment (within 24 hours)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
              Payment Proof / UTR Screenshots
            </h4>
            <PhotoUploader
              orderId={order.id}
              stage="ADVANCE"
              kind="PAYMENT_PROOF"
              onUploadSuccess={fetchOrderData}
            />
          </div>
        </div>
      )}

      {/* Tab 3: Manufacturing */}
      {activeTab === "manufacturing" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveManufacturing}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Manufacturing Details (Production)</h3>
                <p className="text-xs text-slate-500">
                  Update production progress. 100% completion is required before shipping.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingMfg}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60"
              >
                {savingMfg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Progress</span>
              </button>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-bold text-slate-700">
                  Manufacturing Progress: <span className="text-blue-600">{mfgProgress}%</span>
                </label>
                <span className="text-xs font-mono font-semibold text-slate-500">{mfgProgress}/100%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={mfgProgress}
                onChange={(e) => setMfgProgress(Number(e.target.value))}
                className="w-full h-2.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Estimated Ready Date
                </label>
                <input
                  type="date"
                  value={mfgReadyDate}
                  onChange={(e) => setMfgReadyDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Production Remarks / Status
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cutting completed, welding in progress..."
                  value={mfgRemarks}
                  onChange={(e) => setMfgRemarks(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          </form>

          {/* Item-level Production Tracking Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Item-wise Daily Production</h3>
                <p className="text-xs text-slate-500">
                  Log daily shop-floor output. Ready items become available for dispatch.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5">Item Description</th>
                    <th className="px-3 py-2.5">Size</th>
                    <th className="px-3 py-2.5 text-right">Total Order</th>
                    <th className="px-3 py-2.5 text-right">Produced Qty</th>
                    <th className="px-3 py-2.5 text-right">Ready / Remaining</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    <th className="px-3 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((it, idx) => {
                    const produced = it.producedQty || 0;
                    const ready = it.readyQty ?? Math.max(0, produced - (it.dispatchedQty || 0));
                    const pct = it.qty > 0 ? Math.min(100, Math.round((produced / it.qty) * 100)) : 0;
                    const isFull = produced >= it.qty;
                    const statusLabel =
                      it.itemStatus === "DISPATCHED"
                        ? "Dispatched"
                        : it.itemStatus === "PARTLY_DISPATCHED"
                        ? "Partly Dispatched"
                        : isFull
                        ? "Ready 100%"
                        : produced > 0
                        ? `In production ${pct}%`
                        : "Not Started";

                    return (
                      <tr key={it._id || idx} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">{it.description}</p>
                          <div className="w-32 h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isFull ? "bg-emerald-500" : produced > 0 ? "bg-blue-500" : "bg-slate-300"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{it.size || "—"}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-medium">
                          {it.qty} {it.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-600">
                          {produced} {it.unit} ({pct}%)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-600">
                          {ready} {it.unit}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            isFull
                              ? "bg-emerald-100 text-emerald-800"
                              : produced > 0
                              ? "bg-blue-100 text-blue-800"
                              : "bg-slate-100 text-slate-600"
                          }`}>
                            {statusLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedItemForProd(it);
                              setProdQty("");
                              setProdNote("");
                              setShowProdModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] border border-blue-200 transition"
                          >
                            <Hammer className="w-3 h-3" />
                            <span>+ Log Output</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Factory Photo Upload for Manufacturing Stage */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <PhotoUploader
              orderId={order.id}
              stage="MANUFACTURING"
              kind="PHOTO"
              onUploadSuccess={fetchOrderData}
            />
          </div>
        </div>
      )}

      {/* Tab 4: Shipping & Bilty */}
      {activeTab === "shipping" && (
        <div className="space-y-6">
          {/* Partial Dispatch Challans History */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-5 h-5 text-blue-600" />
                  <span>Dispatch Challans &amp; Partial Shipments</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Multiple partial shipments: Each dispatch generates a separate Delivery Challan.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  // Initialize dispatch quantities for items that still have remaining qty
                  const initialQtys: Record<string, number> = {};
                  order.items.forEach((it) => {
                    const remaining = Math.max(0, it.qty - (it.dispatchedQty || 0));
                    if (remaining > 0) {
                      initialQtys[it._id || ""] = Math.min(remaining, it.readyQty || remaining);
                    }
                  });
                  setDispatchItemQtys(initialQtys);
                  setShipTransporter(transporter || "");
                  setShipLrNumber(lrNumber || "");
                  setShipVehicleNo(vehicleNo || "");
                  setShipDispatchDate(new Date().toISOString().split("T")[0]);
                  setShowShipModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ New Dispatch (Challan)</span>
              </button>
            </div>

            {shipments.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-400">
                <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="font-semibold text-slate-600">No dispatch challans issued yet</p>
                <p className="mt-0.5">Use the button above to create the first dispatch challan.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {shipments.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          {s.challanNo || s.shipmentNo}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                          {s.status}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          Date: {formatDateIST(s.dispatchDate)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>Transporter: <strong className="text-slate-800">{s.transporter}</strong></span>
                        <span>LR No: <strong className="font-mono text-blue-700">{s.lrNumber}</strong></span>
                        {s.vehicleNo && <span>Vehicle: <strong className="font-mono">{s.vehicleNo}</strong></span>}
                        {s.driverName && <span>Driver: {s.driverName} {s.driverPhone ? `(${s.driverPhone})` : ""}</span>}
                      </div>

                      {s.items && s.items.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] text-slate-400">Items:</span>
                          {s.items.map((it, idx) => (
                            <span
                              key={idx}
                              className="bg-white border border-slate-200 px-2 py-0.5 rounded text-[11px] text-slate-700 font-medium"
                            >
                              {it.description}: <strong className="text-blue-700">{it.qty} {it.unit}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/orders/${order.id}/pdf/challan?shipmentId=${s.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
                      >
                        <FileDown className="w-4 h-4 text-purple-600" />
                        <span>Challan PDF</span>
                      </a>

                      <a
                        href={`/api/orders/${order.id}/pdf/invoice?shipmentId=${s.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-sm transition"
                      >
                        <FileDown className="w-4 h-4 text-emerald-600" />
                        <span>Invoice PDF</span>
                      </a>

                      {s.status !== "DELIVERED" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDeliverModalShipment(s);
                            setDeliverModalDate(new Date().toISOString().split("T")[0]);
                            setDeliverModalReceivedBy("");
                            setDeliverModalNotes("");
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition"
                        >
                          <CheckCircle className="w-4 h-4" />
                          <span>Mark Delivered</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-[11px]">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>
                            Delivered {s.deliveredDate ? formatDateIST(s.deliveredDate) : ""}
                            {s.receivedBy ? ` • ${s.receivedBy}` : ""}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveShipping}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Shipping &amp; Dispatch Details</h3>
                <p className="text-xs text-slate-500">
                  Enter transporter, LR number (Bilty), and vehicle details.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingShipping}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60"
              >
                {savingShipping ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Shipping Details</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Transporter Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. VRL Logistics / Local Truck"
                  value={transporter}
                  onChange={(e) => setTransporter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  LR Number / Bilty No <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. LR-987654"
                  value={lrNumber}
                  onChange={(e) => setLrNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Number</label>
                <input
                  type="text"
                  placeholder="e.g. PB 65 AB 1234"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dispatch Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={dispatchDate}
                  onChange={(e) => setDispatchDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Delivery (ETA)</label>
                <input
                  type="date"
                  value={eta}
                  onChange={(e) => setEta(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Freight Payment Mode</label>
                <select
                  value={freightPaidBy}
                  onChange={(e) => setFreightPaidBy(e.target.value as "PAID_BY_COMPANY" | "TO_PAY_CUSTOMER")}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="TO_PAY_CUSTOMER">To Pay (Paid by Customer)</option>
                  <option value="PAID_BY_COMPANY">Paid by Company (Billed)</option>
                </select>
              </div>
            </div>
          </form>

          {/* Bilty Photo Upload */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              Bilty / LR Receipt Upload
            </h4>
            <PhotoUploader
              orderId={order.id}
              stage="SHIPPING"
              kind="BILTY"
              onUploadSuccess={fetchOrderData}
            />
          </div>
        </div>
      )}

      {/* Tab 5: Delivery */}
      {activeTab === "delivery" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveDelivery}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Delivery Confirmation</h3>
                <p className="text-xs text-slate-500">
                  Record site material receipt and delivery date.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingDelivery}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60"
              >
                {savingDelivery ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Delivery</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Delivery Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={deliveredDate}
                  onChange={(e) => setDeliveredDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Received By
                </label>
                <input
                  type="text"
                  placeholder="e.g. Site Supervisor Manoj / Security"
                  value={receivedBy}
                  onChange={(e) => setReceivedBy(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Delivery Remarks / Condition
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. All 100 plates received in good condition, no damage."
                  value={deliveryRemarks}
                  onChange={(e) => setDeliveryRemarks(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          </form>

          {/* Delivery Receiving Proof Upload */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              Site Delivery / Receiving Challan Proof
            </h4>
            <PhotoUploader
              orderId={order.id}
              stage="DELIVERED"
              kind="PHOTO"
              onUploadSuccess={fetchOrderData}
            />
          </div>
        </div>
      )}

      {/* Tab 6: Photos & Files */}
      {activeTab === "photos" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <PhotoUploader
            orderId={order.id}
            stage={order.stage}
            showAllStages={true}
            onUploadSuccess={fetchOrderData}
          />
        </div>
      )}

      {/* Tab: Follow-ups Timeline */}
      {activeTab === "followups" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">Follow-up Timeline &amp; Calling Notes</h3>
              <p className="text-xs text-slate-500">
                Record party conversation notes and schedule the next follow-up date.
              </p>
            </div>
            <button
              onClick={() => setShowFollowUpForm(!showFollowUpForm)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Log New Follow-up</span>
            </button>
          </div>

          {/* Form to record follow-up */}
          {showFollowUpForm && (
            <form onSubmit={handleSaveFollowUp} className="p-4 bg-amber-50/50 rounded-2xl border border-amber-200 space-y-4">
              <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Record Follow-up
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={fuMode}
                    onChange={(e) => setFuMode(e.target.value as "CALL" | "WHATSAPP" | "VISIT" | "EMAIL")}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="CALL">Phone Call</option>
                    <option value="WHATSAPP">WhatsApp Chat</option>
                    <option value="VISIT">Site / Office Visit</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Outcome</label>
                  <input
                    type="text"
                    placeholder="e.g. Negotiated rate / Will check tomorrow"
                    value={fuOutcome}
                    onChange={(e) => setFuOutcome(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Next Follow-up Date {order.stage !== "DELIVERED" && <span className="text-red-500">*</span>}
                  </label>
                  <input
                    type="date"
                    required={order.stage !== "DELIVERED" && order.status === "OPEN"}
                    value={fuNextDate}
                    onChange={(e) => setFuNextDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Follow-up Note <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Enter conversation details (e.g. Promised advance RTGS transfer tomorrow)..."
                  value={fuNote}
                  onChange={(e) => setFuNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFollowUpForm(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFu}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-sm disabled:opacity-60 flex items-center gap-1.5"
                >
                  {savingFu && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Follow-up</span>
                </button>
              </div>
            </form>
          )}

          {/* Timeline List */}
          {followups.length === 0 ? (
            <p className="text-xs text-slate-400 italic p-4 text-center bg-slate-50 rounded-xl">
              No follow-ups recorded yet. Click the button above to add a follow-up.
            </p>
          ) : (
            <div className="space-y-3">
              {followups.map((fu) => (
                <div
                  key={fu.id}
                  className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                        {fu.mode}
                      </span>
                      <span className="font-semibold text-slate-800">{fu.note}</span>
                    </div>
                    {fu.outcome && (
                      <p className="text-slate-500 text-[11px] italic">
                        Outcome: <span className="font-medium text-slate-700">{fu.outcome}</span>
                      </p>
                    )}
                    {fu.nextDate && (
                      <p className="text-[11px] text-blue-600 font-semibold">
                        Next Follow-up: {formatDateIST(fu.nextDate)}
                      </p>
                    )}
                  </div>

                  <span className="text-slate-400 font-mono text-[10px] whitespace-nowrap">
                    Done: {formatDateIST(fu.doneAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 7: History / Audit Log */}
      {activeTab === "history" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-slate-900 pb-2 border-b border-slate-100">
            Order Activity History (Audit Trail)
          </h3>

          {activities.length === 0 ? (
            <p className="text-xs text-slate-400 p-4">No activity recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 uppercase">
                        {act.action.replace("_", " ")}
                      </span>
                      {act.fromStage && act.toStage && (
                        <span className="text-slate-500">
                          ({act.fromStage} → <span className="font-semibold text-blue-600">{act.toStage}</span>)
                        </span>
                      )}
                    </div>
                    {act.meta && Object.keys(act.meta).length > 0 && (
                      <p className="text-slate-600 font-mono text-[11px]">
                        {JSON.stringify(act.meta)}
                      </p>
                    )}
                    <span className="text-slate-400 block text-[10px]">
                      By: <span className="font-semibold text-slate-600">{act.user?.name || "System"}</span> ({act.user?.role || "user"})
                    </span>
                  </div>

                  <span className="text-slate-400 font-mono text-[10px] whitespace-nowrap">
                    {formatDateIST(act.at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal 1: Log Daily Production */}
      {showProdModal && selectedItemForProd && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Hammer className="w-5 h-5 text-blue-600" />
                <span>Log Daily Production</span>
              </h2>
              <button
                onClick={() => {
                  setShowProdModal(false);
                  setSelectedItemForProd(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogProduction} className="mt-4 space-y-3.5 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900">{selectedItemForProd.description}</p>
                {selectedItemForProd.size && <p className="text-slate-500">Size: {selectedItemForProd.size}</p>}
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200">
                  <span>Total Order: <strong className="font-mono">{selectedItemForProd.qty} {selectedItemForProd.unit}</strong></span>
                  <span>Produced: <strong className="font-mono text-blue-600">{selectedItemForProd.producedQty || 0} {selectedItemForProd.unit}</strong></span>
                  <span>Remaining: <strong className="font-mono text-amber-600">{Math.max(0, selectedItemForProd.qty - (selectedItemForProd.producedQty || 0))} {selectedItemForProd.unit}</strong></span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Quantity Produced Today ({selectedItemForProd.unit}) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  placeholder="e.g. 50"
                  value={prodQty}
                  onChange={(e) => setProdQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Production Note / Shift</label>
                <input
                  type="text"
                  placeholder="e.g. Day shift welding & cutting completed"
                  value={prodNote}
                  onChange={(e) => setProdNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowProdModal(false);
                    setSelectedItemForProd(null);
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loggingProd}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {loggingProd && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Output</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Partial Dispatch / Shipment Creator */}
      {showShipModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-600" />
                <span>Create New Dispatch &amp; Delivery Challan</span>
              </h2>
              <button
                onClick={() => setShowShipModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateShipment} className="mt-4 space-y-4 text-xs">
              {/* Item quantities selection for partial dispatch */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">
                  1. Select Items &amp; Quantities to Dispatch *
                </label>
                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {order.items.map((it) => {
                    const remaining = Math.max(0, it.qty - (it.dispatchedQty || 0));
                    const currentDispatch = dispatchItemQtys[it._id || ""] ?? 0;

                    return (
                      <div key={it._id || it.description} className="p-3 bg-slate-50 flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{it.description}</p>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2">
                            <span>Order: {it.qty} {it.unit}</span>
                            <span>• Dispatched: {it.dispatchedQty || 0}</span>
                            <span className="text-blue-600 font-semibold">• Remaining: {remaining} {it.unit}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <span className="text-[11px] font-semibold text-slate-600">Dispatch Qty:</span>
                          <input
                            type="number"
                            min="0"
                            max={remaining}
                            step="any"
                            value={currentDispatch}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(remaining, Number(e.target.value) || 0));
                              setDispatchItemQtys((prev) => ({
                                ...prev,
                                [it._id || ""]: val,
                              }));
                            }}
                            className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg text-sm font-mono font-bold text-right bg-white"
                          />
                          <span className="text-xs font-semibold text-slate-500">{it.unit}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Transport details */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="block font-bold text-slate-800">2. Transport &amp; Bilty Details</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Transporter Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. VRL Logistics / Sharma Roadways"
                      value={shipTransporter}
                      onChange={(e) => setShipTransporter(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">LR Number / Bilty No *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. LR-45892"
                      value={shipLrNumber}
                      onChange={(e) => setShipLrNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Vehicle Number</label>
                    <input
                      type="text"
                      placeholder="e.g. PB 65 AB 1234"
                      value={shipVehicleNo}
                      onChange={(e) => setShipVehicleNo(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Driver Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh"
                      value={shipDriverName}
                      onChange={(e) => setShipDriverName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Driver Phone No</label>
                    <input
                      type="text"
                      placeholder="e.g. 9876543210"
                      value={shipDriverPhone}
                      onChange={(e) => setShipDriverPhone(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Dispatch Date *</label>
                    <input
                      type="date"
                      required
                      value={shipDispatchDate}
                      onChange={(e) => setShipDispatchDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Expected Delivery (ETA)</label>
                    <input
                      type="date"
                      value={shipEta}
                      onChange={(e) => setShipEta(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">E-Way Bill Number</label>
                    <input
                      type="text"
                      placeholder="e.g. 121548789562"
                      value={shipEwayBill}
                      onChange={(e) => setShipEwayBill(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Remarks / Note</label>
                  <input
                    type="text"
                    placeholder="e.g. Material loaded in safe condition"
                    value={shipNotes}
                    onChange={(e) => setShipNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                {isAdmin && (
                  <div>
                    <label className="block font-semibold text-amber-800 mb-1">
                      Admin Override Reason (only if overriding low stock / pending production)
                    </label>
                    <input
                      type="text"
                      placeholder="Optional written reason for admin override"
                      value={shipOverrideReason}
                      onChange={(e) => setShipOverrideReason(e.target.value)}
                      className="w-full px-3 py-2 border border-amber-300 bg-amber-50/40 rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowShipModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingShipment}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {submittingShipment && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Generate Challan &amp; Dispatch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      <PaymentModal
        orderId={order.id}
        defaultType={order.stage === "QUOTATION" ? "ADVANCE" : "BALANCE"}
        suggestedAmount={balance > 0 ? balance : advanceAmountRequired}
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        onPaymentRecorded={fetchOrderData}
      />

      {/* Modal 3: Mark Shipment Delivered (POD) */}
      {deliverModalShipment && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-emerald-600" />
                <span>Mark Shipment Delivered ({deliverModalShipment.challanNo || deliverModalShipment.shipmentNo})</span>
              </h2>
              <button
                onClick={() => setDeliverModalShipment(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleMarkShipmentDelivered} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Delivered Date *</label>
                  <input
                    type="date"
                    required
                    value={deliverModalDate}
                    onChange={(e) => setDeliverModalDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Received By</label>
                  <input
                    type="text"
                    placeholder="Site supervisor / receiver name"
                    value={deliverModalReceivedBy}
                    onChange={(e) => setDeliverModalReceivedBy(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Delivery / POD Notes</label>
                <input
                  type="text"
                  placeholder="Condition, shortage, or unloading note"
                  value={deliverModalNotes}
                  onChange={(e) => setDeliverModalNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-slate-100">
                <p className="font-semibold text-slate-700 mb-2">Upload Proof of Delivery (POD) Photo</p>
                <PhotoUploader
                  orderId={order.id}
                  stage="DELIVERED"
                  kind="POD"
                  onUploadSuccess={fetchOrderData}
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeliverModalShipment(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={markingDelivered}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {markingDelivered && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirm Shipment Delivered</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Edit Order Items / Admin Locked Invoice Edit */}
      {showEditOrderModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-600" />
                <span>
                  {order.invoiceLocked
                    ? `Admin Edit Locked Invoice (${order.invoiceNo || order.quotationNo})`
                    : `Edit Quotation Items (${order.quotationNo})`}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => setShowEditOrderModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editOrderError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
                {editOrderError}
              </div>
            )}

            <form onSubmit={handleSaveOrderEdits} className="space-y-4 text-xs">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">Line Items *</label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditItems((prev) => [
                        ...prev,
                        { description: "", size: "", hsn: "7308", qty: "1", unit: "NOS", rate: "0" },
                      ])
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold hover:bg-blue-100"
                  >
                    + Add Line Item
                  </button>
                </div>

                {editItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                    <input
                      type="text"
                      required
                      placeholder="Description"
                      value={it.description}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                        )
                      }
                      className="col-span-2 sm:col-span-4 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Size"
                      value={it.size}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, size: e.target.value } : r))
                        )
                      }
                      className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r))
                        )
                      }
                      className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Unit"
                      value={it.unit}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r))
                        )
                      }
                      className="sm:col-span-1 px-2 py-1.5 border border-slate-300 rounded-lg bg-white uppercase text-center"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      placeholder="Rate"
                      value={it.rate}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r))
                        )
                      }
                      className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                    <button
                      type="button"
                      disabled={editItems.length <= 1}
                      onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 p-1.5 text-red-500 hover:bg-red-100 rounded-lg disabled:opacity-40 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Discount (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={editDiscountPercent}
                    onChange={(e) => setEditDiscountPercent(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={editGstPercent}
                    onChange={(e) => setEditGstPercent(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Freight (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editFreight}
                    onChange={(e) => setEditFreight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Terms &amp; Conditions</label>
                <textarea
                  rows={2}
                  value={editTerms}
                  onChange={(e) => setEditTerms(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {(order.stage !== "QUOTATION" || order.invoiceLocked) && (
                <div>
                  <label className="block font-semibold text-amber-800 mb-1">
                    Written Audit Reason (Required) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Reason for editing post-quotation or locked invoice"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-400 bg-amber-50/40 rounded-lg"
                  />
                </div>
              )}

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditOrderModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOrderEdits}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shadow"
                >
                  {savingOrderEdits && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save &amp; Recompute Totals</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
