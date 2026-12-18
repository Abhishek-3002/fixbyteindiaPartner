import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  AlertCircle,
  Clock,
  ShieldCheck,
  QrCode,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { formatINR } from '../lib/businessLogic';

interface PublicOrderPayload {
  order: {
    orderNumber: string;
    invoiceNumber: string;
    customerName: string;
    serviceName: string;
    totalAmountPaise: number;
    netPaidPaise: number;
    remainingBalancePaise: number;
    paymentStatus: string;
    status: string;
  };
  upi: {
    upiId: string;
    payeeName: string;
    upiUri: string;
    qrDataUrl: string;
    configuredQrImageUrl: string | null;
  };
  razorpay: {
    available: boolean;
    keyId: string | null;
    mode: 'TEST' | 'LIVE';
    currency: string;
  };
  payments: Array<{
    id: string;
    paymentCode: string;
    paymentChannel: string;
    amountPaise: number;
    status: string;
    rejectionReason: string | null;
    createdAt: string;
  }>;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function statusStyle(status: string): string {
  switch (status) {
    case 'VERIFIED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
    case 'REJECTED':
    case 'FAILED':
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
    case 'SUBMITTED':
    case 'UNDER_VERIFICATION':
    case 'PENDING_VERIFICATION':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'REFUNDED':
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    default:
      return 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
  }
}

export const OrderPaymentPage: React.FC = () => {
  const { orderNumber = '' } = useParams();
  const [data, setData] = useState<PublicOrderPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [method, setMethod] = useState<'UPI' | 'RAZORPAY'>('UPI');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Manual UPI form
  const [utr, setUtr] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [payingRzp, setPayingRzp] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setNotFoundError(null);
    try {
      const res = await fetch(`/api/payments/public-order/${encodeURIComponent(orderNumber)}`);
      const json = await res.json();
      if (!res.ok) {
        setNotFoundError(json.error || 'Order not found. Please verify your Order ID.');
        setData(null);
        return;
      }
      setData(json as PublicOrderPayload);
      if (json.order?.remainingBalancePaise > 0) {
        setAmountRupees(String((json.order.remainingBalancePaise / 100).toFixed(2)));
      }
      if (json.razorpay?.available) {
        setMethod('RAZORPAY');
      } else {
        setMethod('UPI');
      }
    } catch {
      setNotFoundError('Unable to reach payment server right now.');
    } finally {
      setLoading(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleCopyUpi = async () => {
    if (!data?.upi.upiId) return;
    try {
      await navigator.clipboard.writeText(data.upi.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setFeedback({ type: 'err', text: 'Could not copy automatically. Please copy the UPI ID manually.' });
    }
  };

  const handleSubmitManualUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/payments/public-order/${encodeURIComponent(orderNumber)}/manual-upi`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            utr: utr.trim(),
            amountRupees,
            customerPhone: customerPhone.trim(),
            receiptUrl: receiptUrl.trim(),
            notes: notes.trim(),
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Could not submit UTR claim.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text:
          json.message ||
          `Payment reference ${json.payment?.paymentCode ?? ''} submitted. Verification happens after our Finance team confirms receipt.`,
      });
      setUtr('');
      setReceiptUrl('');
      setNotes('');
      await loadOrder();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while submitting your UTR reference.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayWithRazorpay = async () => {
    if (!data?.razorpay.available) return;
    setPayingRzp(true);
    setFeedback(null);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setFeedback({
          type: 'err',
          text: 'Could not load Razorpay Checkout. Please check your connection or use Manual UPI.',
        });
        return;
      }
      const orderRes = await fetch(
        `/api/payments/public-order/${encodeURIComponent(orderNumber)}/razorpay-order`,
        { method: 'POST' },
      );
      const orderJson = await orderRes.json();
      if (!orderRes.ok) {
        setFeedback({ type: 'err', text: orderJson.error || 'Could not start online checkout.' });
        return;
      }
      const rzp = new window.Razorpay({
        key: orderJson.keyId,
        amount: orderJson.amountPaise,
        currency: orderJson.currency || 'INR',
        name: 'FIXBYTE INDIA',
        description: `Order ${orderJson.orderNumber}`,
        order_id: orderJson.razorpayOrderId,
        prefill: {
          name: orderJson.customerName,
          email: orderJson.customerEmail,
          contact: orderJson.customerPhone,
        },
        theme: { color: '#1d4ed8' },
        handler: async (response: Record<string, string>) => {
          const verifyRes = await fetch(
            `/api/payments/public-order/${encodeURIComponent(orderNumber)}/razorpay-verify`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(response),
            },
          );
          const verifyJson = await verifyRes.json();
          if (!verifyRes.ok) {
            setFeedback({
              type: 'err',
              text: verifyJson.error || 'Payment verification failed on server.',
            });
            return;
          }
          setFeedback({
            type: 'ok',
            text: `Payment verified successfully (${verifyJson.payment?.paymentCode ?? ''}). Thank you for choosing FIXBYTE INDIA.`,
          });
          await loadOrder();
        },
      });
      rzp.open();
    } catch {
      setFeedback({ type: 'err', text: 'Unable to open Razorpay Checkout right now.' });
    } finally {
      setPayingRzp(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <BrandMark />
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Official Payment Page</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 space-y-6">
        {loading && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
            Loading order payment details...
          </div>
        )}

        {!loading && notFoundError && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/40 flex items-center justify-center text-red-600 dark:text-red-400">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">Order Not Found</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {notFoundError}
            </p>
            <p className="text-xs text-slate-500">
              Need help? WhatsApp{' '}
              <a href="https://wa.me/917357204736" className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                7357204736
              </a>{' '}
              or email{' '}
              <a href="mailto:fixbytesupports@gmail.com" className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                fixbytesupports@gmail.com
              </a>
              .
            </p>
            <div className="pt-2">
              <Link
                to="/staff/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Return to portal login
              </Link>
            </div>
          </div>
        )}

        {!loading && data && (
          <>
            {/* Order Summary Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                    {data.order.orderNumber}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono text-xs text-slate-500">{data.order.invoiceNumber}</span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle(data.order.paymentStatus)}`}
                  >
                    {data.order.paymentStatus.replace(/_/g, ' ')}
                  </span>
                </div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  {data.order.serviceName}
                </h1>
                <p className="text-xs text-slate-500">Customer: {data.order.customerName}</p>
              </div>
              <div className="grid grid-cols-3 sm:text-right gap-4 text-xs shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-slate-500">Total</p>
                  <p className="font-mono font-semibold">{formatINR(data.order.totalAmountPaise)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Paid</p>
                  <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatINR(data.order.netPaidPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Balance Due</p>
                  <p className="font-mono text-base font-bold text-blue-700 dark:text-blue-400">
                    {formatINR(data.order.remainingBalancePaise)}
                  </p>
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
                  feedback.type === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {data.order.remainingBalancePaise <= 0 ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-8 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <h2 className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                  Order Paid in Full
                </h2>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
                  All payments for {data.order.orderNumber} have been verified. No balance remains due.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {/* Payment Method Switch */}
                <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                  <button
                    type="button"
                    onClick={() => setMethod('RAZORPAY')}
                    className={`py-3.5 px-4 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors ${
                      method === 'RAZORPAY'
                        ? 'border-blue-700 text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-900'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Razorpay Checkout</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('UPI')}
                    className={`py-3.5 px-4 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors ${
                      method === 'UPI'
                        ? 'border-blue-700 text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-900'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Manual UPI + UTR</span>
                  </button>
                </div>

                {method === 'RAZORPAY' && (
                  <div className="p-6 sm:p-8 space-y-4">
                    {data.razorpay.available ? (
                      <div className="max-w-md mx-auto text-center space-y-4">
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          Pay securely using UPI, Cards, NetBanking, or Wallets via Razorpay ({data.razorpay.mode} mode).
                          Payment confirmation is verified server-side.
                        </p>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
                          <p className="text-[11px] text-slate-500">Exact Payable Amount</p>
                          <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                            {formatINR(data.order.remainingBalancePaise)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={payingRzp}
                          onClick={handlePayWithRazorpay}
                          className="w-full rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white py-3 text-sm font-semibold"
                        >
                          {payingRzp
                            ? 'Connecting to Razorpay...'
                            : `Pay ${formatINR(data.order.remainingBalancePaise)} Securely`}
                        </button>
                      </div>
                    ) : (
                      <div className="max-w-md mx-auto rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-5 text-center space-y-3">
                        <Clock className="w-6 h-6 text-amber-600 mx-auto" />
                        <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                          Online Checkout Currently Unavailable
                        </h3>
                        <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                          Razorpay Checkout is not active yet. Please switch to Manual UPI ({data.upi.upiId}) to pay directly to FIXBYTE INDIA and submit your UTR reference for verification.
                        </p>
                        <button
                          type="button"
                          onClick={() => setMethod('UPI')}
                          className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800"
                        >
                          Pay via Manual UPI
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {method === 'UPI' && (
                  <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
                    {/* QR & UPI Details */}
                    <div className="md:col-span-5 flex flex-col items-center text-center space-y-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Scan & Pay via Any UPI App
                      </p>
                      <img
                        src={data.upi.configuredQrImageUrl || data.upi.qrDataUrl}
                        alt={`UPI QR Code for ${data.upi.upiId}`}
                        className="w-48 h-48 rounded-lg border border-slate-200 bg-white p-2 object-contain"
                      />
                      <div className="w-full space-y-2">
                        <p className="text-[11px] text-slate-500">Official UPI ID</p>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">
                            {data.upi.upiId}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyUpi}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copiedUpi ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <a
                          href={data.upi.upiUri}
                          className="inline-flex items-center justify-center gap-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 py-2 text-xs font-semibold hover:bg-white dark:hover:bg-slate-900 md:hidden"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open UPI App
                        </a>
                        <p className="text-[11px] text-slate-500">
                          Payee: <strong className="text-slate-700 dark:text-slate-200">{data.upi.payeeName}</strong>
                        </p>
                      </div>
                    </div>

                    {/* UTR Submission Form */}
                    <form onSubmit={handleSubmitManualUpi} className="md:col-span-7 space-y-3.5 text-xs">
                      <div>
                        <h2 className="text-sm font-bold">Submit UTR After Payment</h2>
                        <p className="text-slate-500 mt-0.5">
                          Claims are saved as <strong>Submitted</strong> and marked Verified only after our Finance team confirms the credit in our official bank/UPI account.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium mb-1">UTR / Transaction Reference *</label>
                          <input
                            required
                            minLength={6}
                            placeholder="12-digit UTR number"
                            value={utr}
                            onChange={(e) => setUtr(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Amount Paid (INR) *</label>
                          <input
                            required
                            type="number"
                            min="1"
                            step="0.01"
                            value={amountRupees}
                            onChange={(e) => setAmountRupees(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-medium mb-1">WhatsApp / Phone</label>
                          <input
                            placeholder="Your mobile number"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Receipt Link (Optional)</label>
                          <input
                            type="url"
                            placeholder="https://... screenshot link"
                            value={receiptUrl}
                            onChange={(e) => setReceiptUrl(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Notes (Optional)</label>
                        <input
                          placeholder="e.g. Paid from PhonePe ending 4421"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white py-2.5 font-semibold"
                      >
                        {submitting ? 'Submitting UTR...' : 'Submit Payment Claim for Verification'}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* Payment Claims History */}
            {data.payments.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold">Payment Attempts & Status</h2>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.payments.map((p) => (
                    <div key={p.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-mono font-semibold text-slate-900 dark:text-white">
                          {p.paymentCode}{' '}
                          <span className="font-sans font-normal text-slate-500">
                            · {p.paymentChannel.replace(/_/g, ' ')}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(p.createdAt).toLocaleString('en-IN')}
                        </p>
                        {p.rejectionReason && (
                          <p className="text-[11px] text-red-600 dark:text-red-400 mt-0.5">
                            Reason: {p.rejectionReason}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold">{formatINR(p.amountPaise)}</span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle(p.status)}`}>
                          {p.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 text-center text-[11px] text-slate-500">
        FIXBYTE INDIA · Support: 7357204736 / 8000540156 · fixbytesupports@gmail.com
      </footer>
    </div>
  );
};
