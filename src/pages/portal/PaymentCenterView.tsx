import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Download,
  ExternalLink,
  Copy,
  History,
  Link2,
  MessageSquare,
  Plus,
  Search,
  BarChart3,
  RefreshCw,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/businessLogic';

interface PaymentRecord {
  id: string;
  paymentCode: string;
  orderId: string | null;
  orderRef: string | null;
  customerName: string;
  customerPhone: string | null;
  method: string;
  paymentChannel: string;
  transactionRef: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  razorpaySignatureVerified: boolean;
  receiptUrl: string | null;
  amountPaise: number;
  status: string;
  rejectionReason: string | null;
  notes: string | null;
  recordedBy: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

interface PaymentLinkRecord {
  id: string;
  linkCode: string;
  orderId: string | null;
  customerName: string;
  customerPhone: string;
  description: string;
  amountPaise: number;
  shortUrl: string | null;
  razorpayLinkId: string | null;
  status: string;
  whatsappDeliveryStatus: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface RefundRecord {
  id: string;
  refundCode: string;
  orderId: string;
  amountPaise: number;
  reference: string;
  reason: string;
  status: string;
  createdAt: string;
}

interface AuditEvent {
  id: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  actorEmail: string | null;
  notes: string;
  createdAt: string;
}

interface ReportsData {
  pnl: {
    verifiedPaymentsPaise: number;
    pendingVerificationPaise: number;
    totalRefundsPaise: number;
    netRevenuePaise: number;
    gstCollectedPaise: number;
    totalExpensesPaise: number;
    commPaidPaise: number;
    commLiabilityPaise: number;
    netProfitPaise: number;
  };
  channelBreakdown: {
    RAZORPAY_CHECKOUT: number;
    RAZORPAY_PAYMENT_LINK: number;
    MANUAL_UPI: number;
  };
  staffPerformance: Array<{
    staffId: string;
    name: string;
    staffCode: string;
    orders: number;
    collectedPaise: number;
  }>;
}

interface OrderLite {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string | null;
  serviceName: string;
  totalAmountPaise: number;
  collectedPaise: number;
  refundedPaise: number;
}

function statusPill(status: string): string {
  switch (status) {
    case 'VERIFIED':
    case 'PAID':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
    case 'REJECTED':
    case 'FAILED':
    case 'CANCELLED':
    case 'EXPIRED':
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
    case 'SUBMITTED':
    case 'UNDER_VERIFICATION':
    case 'PENDING_VERIFICATION':
    case 'PENDING':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'SENT':
    case 'CREATED':
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export const PaymentCenterView: React.FC = () => {
  const { apiFetch, can, user } = useAuth();
  const [subTab, setSubTab] = useState<'all' | 'queue' | 'links' | 'refunds' | 'reports'>('all');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [clickToChatUrl, setClickToChatUrl] = useState<string | null>(null);

  const [summary, setSummary] = useState({
    verifiedPaise: 0,
    pendingPaise: 0,
    rejectedPaise: 0,
    failedPaise: 0,
    refundedPaise: 0,
    netCollectedPaise: 0,
    activeLinksCount: 0,
    pendingQueueCount: 0,
  });
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [links, setLinks] = useState<PaymentLinkRecord[]>([]);
  const [orders, setOrders] = useState<OrderLite[]>([]);
  const [reports, setReports] = useState<ReportsData | null>(null);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Inline modals
  const [rejectTarget, setRejectTarget] = useState<PaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [auditTarget, setAuditTarget] = useState<PaymentRecord | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [refundForm, setRefundForm] = useState({ orderId: '', amountRupees: '', reference: '', reason: '' });

  // New Payment Link form
  const [linkForm, setLinkForm] = useState({
    orderId: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    description: '',
    amountRupees: '',
    expiryHours: '72',
  });

  const canVerify = can('payment.verify') || can('finance.verify_payment');
  const canLinks = can('payment.links') || can('finance.verify_payment');
  const canRefund = can('payment.refund');

  const loadReconciliation = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams();
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (channelFilter) qs.set('channel', channelFilter);
      if (dateFrom) qs.set('from', dateFrom);
      if (dateTo) qs.set('to', dateTo);

      const [recRes, lnkRes, ordRes] = await Promise.all([
        apiFetch(`/api/payments/reconciliation?${qs.toString()}`),
        apiFetch('/api/payment-links'),
        apiFetch('/api/orders'),
      ]);

      if (recRes.ok) {
        const rec = await recRes.json();
        setSummary(rec.summary ?? summary);
        setPayments(rec.payments ?? []);
        setRefunds(rec.refunds ?? []);
      } else {
        const recErr = await recRes.json().catch(() => ({}));
        setErr(recErr.error || 'Unable to load payment reconciliation.');
      }

      if (lnkRes.ok) {
        const lnk = await lnkRes.json();
        setLinks(lnk.paymentLinks ?? []);
      }
      if (ordRes.ok) {
        const ord = await ordRes.json();
        setOrders(ord.orders ?? []);
      }
    } catch {
      setErr('Network error while loading Payment Center.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, searchQ, statusFilter, channelFilter, dateFrom, dateTo]);

  const loadReports = useCallback(async () => {
    const res = await apiFetch('/api/finance/reports');
    if (res.ok) {
      setReports(await res.json());
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadReconciliation();
  }, [loadReconciliation]);

  useEffect(() => {
    if (subTab === 'reports') void loadReports();
  }, [subTab, loadReports]);

  const handleExportCsv = async () => {
    const qs = new URLSearchParams({ format: 'csv' });
    if (searchQ.trim()) qs.set('q', searchQ.trim());
    if (statusFilter) qs.set('status', statusFilter);
    if (channelFilter) qs.set('channel', channelFilter);
    if (dateFrom) qs.set('from', dateFrom);
    if (dateTo) qs.set('to', dateTo);
    const res = await apiFetch(`/api/payments/reconciliation?${qs.toString()}`);
    if (!res.ok) {
      setErr('Could not export reconciliation CSV.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fixbyte-payments-reconciliation.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerify = async (p: PaymentRecord) => {
    setMsg(null);
    setErr(null);
    const res = await apiFetch(`/api/payments/${p.id}/verify`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Verification denied.');
      return;
    }
    setMsg(`Payment ${p.paymentCode} verified and recorded in order ledger.`);
    await loadReconciliation();
  };

  const handleUnderVerification = async (p: PaymentRecord) => {
    setMsg(null);
    setErr(null);
    const res = await apiFetch(`/api/payments/${p.id}/mark-under-verification`, {
      method: 'POST',
      body: JSON.stringify({ notes: 'Checking bank/UPI statement.' }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Status update denied.');
      return;
    }
    setMsg(`Payment ${p.paymentCode} moved to Under Verification.`);
    await loadReconciliation();
  };

  const handleRejectConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !rejectReason.trim()) return;
    setMsg(null);
    setErr(null);
    const res = await apiFetch(`/api/payments/${rejectTarget.id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: rejectReason.trim() }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Rejection failed.');
      return;
    }
    setMsg(`Payment ${rejectTarget.paymentCode} rejected.`);
    setRejectTarget(null);
    setRejectReason('');
    await loadReconciliation();
  };

  const handleOpenAudit = async (p: PaymentRecord) => {
    setAuditTarget(p);
    setAuditEvents([]);
    const res = await apiFetch(`/api/payments/${p.id}/audit`);
    if (res.ok) {
      const d = await res.json();
      setAuditEvents(d.events ?? []);
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/payment-links', {
      method: 'POST',
      body: JSON.stringify(linkForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Unable to create Razorpay payment link.');
      return;
    }
    setMsg(`Payment link ${d.paymentLink?.linkCode ?? ''} created.`);
    setLinkForm({
      orderId: '',
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      description: '',
      amountRupees: '',
      expiryHours: '72',
    });
    await loadReconciliation();
  };

  const handleSendLinkWhatsApp = async (link: PaymentLinkRecord) => {
    setMsg(null);
    setErr(null);
    setClickToChatUrl(null);
    const res = await apiFetch(`/api/payment-links/${link.id}/send-whatsapp`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'WhatsApp dispatch failed.');
      return;
    }
    if (d.status === 'CLICK_TO_CHAT') {
      setClickToChatUrl(d.clickToChatUrl || null);
      setMsg(
        `WhatsApp Cloud API is not configured. Prepared a payment-only click-to-chat link for ${link.customerName} (not auto-marked as Sent).`,
      );
    } else if (d.status === 'SENT') {
      setMsg(`Payment link sent via WhatsApp Cloud API to ${link.customerPhone}.`);
    } else if (d.status === 'DUPLICATE_SKIPPED') {
      setMsg(`This payment link was already dispatched earlier (duplicate prevented).`);
    } else {
      setErr(d.error || `Dispatch status: ${d.status}`);
    }
    await loadReconciliation();
  };

  const handleCancelLink = async (link: PaymentLinkRecord) => {
    setMsg(null);
    setErr(null);
    const res = await apiFetch(`/api/payment-links/${link.id}/cancel`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Unable to cancel link.');
      return;
    }
    setMsg(`Payment link ${link.linkCode} cancelled.`);
    await loadReconciliation();
  };

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/refunds', {
      method: 'POST',
      body: JSON.stringify(refundForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Refund denied.');
      return;
    }
    setMsg(`Refund ${d.refund?.refundCode ?? ''} recorded with proportional commission adjustment.`);
    setRefundForm({ orderId: '', amountRupees: '', reference: '', reason: '' });
    await loadReconciliation();
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(`${label} copied to clipboard.`);
    } catch {
      setErr(`Unable to copy ${label}.`);
    }
  };

  const visiblePayments =
    subTab === 'queue'
      ? payments.filter((p) =>
          ['SUBMITTED', 'UNDER_VERIFICATION', 'PENDING_VERIFICATION', 'PENDING'].includes(p.status),
        )
      : payments;

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Payment Management Control Center
          </h2>
          <p className="text-slate-500">
            Razorpay Checkout · Razorpay Payment Links · Manual UPI (8000540156@ptsbi) Verification
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadReconciliation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Net Collected', value: formatINR(summary.netCollectedPaise), tone: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'Verified Gross', value: formatINR(summary.verifiedPaise), tone: 'text-slate-900 dark:text-white' },
          { label: `Pending Queue (${summary.pendingQueueCount})`, value: formatINR(summary.pendingPaise), tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Active Links', value: String(summary.activeLinksCount), tone: 'text-blue-700 dark:text-blue-400' },
          { label: 'Refunded', value: formatINR(summary.refundedPaise), tone: 'text-red-600 dark:text-red-400' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-[11px] text-slate-500">{k.label}</p>
            <p className={`mt-1 text-lg font-bold font-mono tabular-nums ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {[
          { id: 'all', label: `All Payments (${payments.length})` },
          { id: 'queue', label: `Pending Queue (${summary.pendingQueueCount})` },
          { id: 'links', label: `Payment Links (${links.length})` },
          { id: 'refunds', label: `Refunds (${refunds.length})` },
          { id: 'reports', label: 'P&L & GST Reports' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 font-medium rounded-md whitespace-nowrap ${
              subTab === t.id
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <span>{msg}</span>
          {clickToChatUrl && (
            <a
              href={clickToChatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
            >
              <ExternalLink className="w-3 h-3" /> Open WhatsApp Click-to-Chat
            </a>
          )}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {/* ALL PAYMENTS / PENDING QUEUE */}
      {(subTab === 'all' || subTab === 'queue') && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                placeholder="Search Order ID, UTR, Payment ID, customer or phone..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="">All Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="UNDER_VERIFICATION">Under Verification</option>
              <option value="PENDING_VERIFICATION">Pending Verification</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
              <option value="FAILED">Failed</option>
              <option value="REFUNDED">Refunded</option>
            </select>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="">All Methods</option>
              <option value="RAZORPAY_CHECKOUT">Razorpay Checkout</option>
              <option value="RAZORPAY_PAYMENT_LINK">Razorpay Link</option>
              <option value="MANUAL_UPI">Manual UPI</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Payment / Order</th>
                  <th className="py-3 px-4">Customer / Method</th>
                  <th className="py-3 px-4">UTR / Gateway ID</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visiblePayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      {subTab === 'queue'
                        ? 'Verification queue is clear — no pending claims.'
                        : 'No payment records match the current filters.'}
                    </td>
                  </tr>
                ) : (
                  visiblePayments.map((p) => {
                    const isSelfRecorded = Boolean(p.recordedBy && user?.id && p.recordedBy === user.id);
                    const isPending = [
                      'SUBMITTED',
                      'UNDER_VERIFICATION',
                      'PENDING_VERIFICATION',
                    ].includes(p.status);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          <p className="font-semibold">{p.paymentCode}</p>
                          <p className="text-[11px] text-slate-500">{p.orderRef || 'Unlinked'}</p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold">{p.customerName}</p>
                          <p className="text-[11px] text-slate-500">
                            {(p.paymentChannel || p.method).replace(/_/g, ' ')}
                            {p.razorpaySignatureVerified ? ' · Sig OK' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          <p>{p.transactionRef}</p>
                          {p.receiptUrl && (
                            <a
                              href={p.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-sans text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" /> Receipt
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                          {formatINR(p.amountPaise)}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusPill(p.status)}`}>
                            {p.status.replace(/_/g, ' ')}
                          </span>
                          {p.rejectionReason && (
                            <p className="text-[10px] text-red-600 mt-0.5 max-w-[160px] truncate" title={p.rejectionReason}>
                              {p.rejectionReason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          {canVerify && isPending && !isSelfRecorded && (
                            <>
                              {p.status !== 'UNDER_VERIFICATION' && (
                                <button
                                  type="button"
                                  onClick={() => handleUnderVerification(p)}
                                  className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                                >
                                  <Clock className="w-3.5 h-3.5" /> Check
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleVerify(p)}
                                className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(p);
                                  setRejectReason('');
                                }}
                                className="text-red-600 hover:underline inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                            </>
                          )}
                          {canVerify && isPending && isSelfRecorded && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400"
                              title="Self-approval is blocked. Another authorized verifier must review this payment."
                            >
                              <AlertTriangle className="w-3 h-3" /> Self-approval blocked
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenAudit(p)}
                            className="text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
                          >
                            <History className="w-3.5 h-3.5" /> Audit
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAYMENT LINKS */}
      {subTab === 'links' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canLinks && (
            <form
              onSubmit={handleCreateLink}
              className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">Create Razorpay Payment Link</h3>
              </div>
              <select
                value={linkForm.orderId}
                onChange={(e) => {
                  const ord = orders.find((o) => o.id === e.target.value);
                  const remaining = ord ? Math.max(0, ord.totalAmountPaise - ord.collectedPaise + ord.refundedPaise) : 0;
                  setLinkForm({
                    ...linkForm,
                    orderId: e.target.value,
                    customerName: ord?.customerName ?? linkForm.customerName,
                    customerPhone: ord?.customerPhone ?? linkForm.customerPhone,
                    description: ord ? `${ord.orderNumber} — ${ord.serviceName}` : linkForm.description,
                    amountRupees: remaining > 0 ? (remaining / 100).toFixed(2) : linkForm.amountRupees,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="">Link to Order (optional)</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.customerName}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Customer Name *"
                value={linkForm.customerName}
                onChange={(e) => setLinkForm({ ...linkForm, customerName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                required
                placeholder="Customer WhatsApp Phone *"
                value={linkForm.customerPhone}
                onChange={(e) => setLinkForm({ ...linkForm, customerPhone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="email"
                placeholder="Customer Email (optional)"
                value={linkForm.customerEmail}
                onChange={(e) => setLinkForm({ ...linkForm, customerEmail: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                required
                placeholder="Payment Description *"
                value={linkForm.description}
                onChange={(e) => setLinkForm({ ...linkForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  placeholder="Amount (INR) *"
                  value={linkForm.amountRupees}
                  onChange={(e) => setLinkForm({ ...linkForm, amountRupees: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  min="1"
                  max="720"
                  placeholder="Expiry (hrs)"
                  value={linkForm.expiryHours}
                  onChange={(e) => setLinkForm({ ...linkForm, expiryHours: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" /> Create Link via Razorpay
              </button>
              <p className="text-[11px] text-slate-500">
                Requires Razorpay credentials configured in Super Admin Payment Settings. Links are never simulated.
              </p>
            </form>
          )}

          <div className={`${canLinks ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto`}>
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Code / Customer</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {links.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No Razorpay payment links created yet.
                    </td>
                  </tr>
                ) : (
                  links.map((l) => (
                    <tr key={l.id}>
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold">{l.linkCode}</p>
                        <p className="text-slate-500">{l.customerName} · {l.customerPhone}</p>
                      </td>
                      <td className="py-3 px-4">{l.description}</td>
                      <td className="py-3 px-4 text-right font-mono">{formatINR(l.amountPaise)}</td>
                      <td className="py-3 px-4">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill(l.status)}`}>
                          {l.status}
                        </span>
                        {l.whatsappDeliveryStatus && l.whatsappDeliveryStatus !== 'NOT_SENT' && (
                          <p className="text-[10px] text-slate-500 mt-0.5">WA: {l.whatsappDeliveryStatus}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {l.shortUrl && (
                          <button
                            type="button"
                            onClick={() => copyText(l.shortUrl!, 'Payment link URL')}
                            className="text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" /> Copy
                          </button>
                        )}
                        {canLinks && l.shortUrl && ['CREATED', 'SENT'].includes(l.status) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSendLinkWhatsApp(l)}
                              className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline inline-flex items-center gap-1"
                            >
                              <MessageSquare className="w-3 h-3" /> WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelLink(l)}
                              className="text-red-600 hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REFUNDS */}
      {subTab === 'refunds' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canRefund && (
            <form
              onSubmit={handleProcessRefund}
              className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold">Issue Authorized Refund</h3>
              <p className="text-[11px] text-slate-500">
                Requires explicit <code className="font-mono">payment.refund</code> permission. Automatically adjusts linked sales commission proportionally.
              </p>
              <select
                required
                value={refundForm.orderId}
                onChange={(e) => setRefundForm({ ...refundForm, orderId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="">Select Order *</option>
                {orders
                  .filter((o) => o.collectedPaise > o.refundedPaise)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName} (Net {formatINR(o.collectedPaise - o.refundedPaise)})
                    </option>
                  ))}
              </select>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                placeholder="Refund Amount (INR) *"
                value={refundForm.amountRupees}
                onChange={(e) => setRefundForm({ ...refundForm, amountRupees: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Gateway / Bank Refund Reference *"
                value={refundForm.reference}
                onChange={(e) => setRefundForm({ ...refundForm, reference: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Reason for Refund *"
                value={refundForm.reason}
                onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-lg bg-red-600 hover:bg-red-700 py-2 font-semibold text-white">
                Record Refund
              </button>
            </form>
          )}
          <div className={`${canRefund ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto`}>
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {refunds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">No refunds recorded.</td>
                  </tr>
                ) : (
                  refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono">{r.refundCode}</td>
                      <td className="py-3 px-4 font-mono">{r.reference}</td>
                      <td className="py-3 px-4">{r.reason}</td>
                      <td className="py-3 px-4 text-right font-mono text-red-600">{formatINR(r.amountPaise)}</td>
                      <td className="py-3 px-4">{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VERIFIED-ONLY P&L & GST REPORTS */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          {!reports ? (
            <p className="text-slate-500 py-6">Computing verified-only financial report...</p>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                  <div className="flex items-center gap-2 mb-2">
                    <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <h3 className="text-sm font-semibold">Profit & Loss Summary (Verified Payments Only)</h3>
                  </div>
                  {[
                    ['Verified Payments Collected', reports.pnl.verifiedPaymentsPaise, 'text-emerald-700 dark:text-emerald-400'],
                    ['Less: Authorized Refunds', -reports.pnl.totalRefundsPaise, 'text-red-600'],
                    ['Net Verified Revenue', reports.pnl.netRevenuePaise, 'font-bold text-slate-900 dark:text-white'],
                    ['Estimated GST Portion Collected', -reports.pnl.gstCollectedPaise, 'text-slate-600 dark:text-slate-300'],
                    ['Operating Expenses', -reports.pnl.totalExpensesPaise, 'text-slate-600 dark:text-slate-300'],
                    ['Commissions Paid Out', -reports.pnl.commPaidPaise, 'text-slate-600 dark:text-slate-300'],
                    ['Net Operating Profit (excl. unpaid comm.)', reports.pnl.netProfitPaise, 'font-bold text-blue-700 dark:text-blue-400'],
                  ].map(([label, val, cls]) => (
                    <div key={String(label)} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <span>{label}</span>
                      <span className={`font-mono tabular-nums ${cls}`}>{formatINR(Number(val))}</span>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-500 pt-2">
                    Pending verification claims ({formatINR(reports.pnl.pendingVerificationPaise)}) and unpaid commission liability ({formatINR(reports.pnl.commLiabilityPaise)}) are excluded from realized revenue and profit.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Verified Channel Mix</h3>
                  <div className="space-y-2.5">
                    {[
                      ['Razorpay Checkout', reports.channelBreakdown.RAZORPAY_CHECKOUT],
                      ['Razorpay Payment Links', reports.channelBreakdown.RAZORPAY_PAYMENT_LINK],
                      ['Manual UPI Verified', reports.channelBreakdown.MANUAL_UPI],
                    ].map(([name, val]) => (
                      <div key={String(name)} className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                        <span>{name}</span>
                        <span className="font-mono font-semibold">{formatINR(Number(val))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold">Staff Collection Performance</h3>
                </div>
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Staff</th>
                      <th className="py-2.5 px-4 text-right">Orders</th>
                      <th className="py-2.5 px-4 text-right">Verified Net Collected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reports.staffPerformance.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-slate-500">No attributed staff orders yet.</td>
                      </tr>
                    ) : (
                      reports.staffPerformance.map((s) => (
                        <tr key={s.staffId}>
                          <td className="py-2.5 px-4 font-medium">
                            {s.name} <span className="font-mono text-slate-400 text-[10px]">{s.staffCode}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono">{s.orders}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatINR(s.collectedPaise)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleRejectConfirm}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Reject Payment {rejectTarget.paymentCode}</h3>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-500">
              UTR: <span className="font-mono text-slate-900 dark:text-white">{rejectTarget.transactionRef}</span> · Amount:{' '}
              <span className="font-mono">{formatINR(rejectTarget.amountPaise)}</span>
            </p>
            <div>
              <label className="block font-medium mb-1">Required Rejection Reason *</label>
              <textarea
                required
                minLength={3}
                rows={3}
                placeholder="e.g. UTR not found in bank statement for the claimed date."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700">
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Audit Trail Drawer */}
      {auditTarget && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60">
          <div className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold">Audit Trail — {auditTarget.paymentCode}</h3>
                <p className="text-[11px] font-mono text-slate-500">{auditTarget.transactionRef}</p>
              </div>
              <button type="button" onClick={() => setAuditTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 mt-3">
              {auditEvents.length === 0 ? (
                <p className="text-slate-500 py-8 text-center">No audit events recorded for this payment.</p>
              ) : (
                auditEvents.map((ev) => (
                  <div key={ev.id} className="py-3 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-blue-700 dark:text-blue-400">
                        {ev.eventType}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(ev.createdAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                    {ev.previousStatus && ev.newStatus && (
                      <p className="text-[11px] text-slate-500">
                        {ev.previousStatus} → <strong>{ev.newStatus}</strong>
                      </p>
                    )}
                    <p className="text-slate-700 dark:text-slate-300">{ev.notes}</p>
                    {ev.actorEmail && (
                      <p className="text-[10px] text-slate-400">By: {ev.actorEmail}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
