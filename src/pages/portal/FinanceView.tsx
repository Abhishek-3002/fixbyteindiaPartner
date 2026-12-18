import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Download, Printer, CheckCircle2, XCircle, RotateCcw, ExternalLink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  calculateQuotationTotals,
  formatINR,
  rupeesToPaise,
  toCsvString,
} from '../../lib/businessLogic';
import { PaymentCenterView } from './PaymentCenterView';

interface ServiceRow {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  startingPricePaise: number;
  minPricePaise: number;
  maxDiscountPercent: number;
  gstPercent: number;
  commissionPercent: number;
  deliveryDays: number;
  isActive: boolean;
}

interface QuotationRow {
  id: string;
  quotationNumber: string;
  customerName: string;
  customerPhone: string;
  businessName: string | null;
  serviceNameSnapshot: string;
  unitPricePaise: number;
  discountPaise: number;
  thirdPartyExpensesPaise: number;
  gstPercentSnapshot: number;
  gstAmountPaise: number;
  totalPayablePaise: number;
  commissionPercentSnapshot: number;
  validityDate: string;
  terms: string;
  status: string;
}

interface PaymentRow {
  id: string;
  paymentCode: string;
  customerName: string;
  method: string;
  transactionRef: string;
  amountPaise: number;
  status: string;
  createdAt: string;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  customerName: string;
  serviceName: string;
  eligibleServiceAmountPaise: number;
  totalAmountPaise: number;
  collectedPaise: number;
  refundedPaise: number;
  commissionPercentSnapshot: number;
  status: string;
}

interface CommissionRow {
  id: string;
  commissionCode: string;
  staffName: string;
  serviceName: string;
  eligibleAmountPaise: number;
  ratePercentSnapshot: number;
  commissionAmountPaise: number;
  reversedAmountPaise: number;
  netCommissionPaise: number;
  status: string;
  payoutReference: string | null;
}

export const FinanceView: React.FC<{
  defaultTab?: 'payment_center' | 'services' | 'quotations' | 'payments' | 'orders' | 'commissions' | 'expenses';
}> = ({ defaultTab = 'quotations' }) => {
  const { apiFetch, can } = useAuth();
  const [tab, setTab] = useState<'payment_center' | 'services' | 'quotations' | 'payments' | 'orders' | 'commissions' | 'expenses'>(defaultTab);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [transactions, setTransactions] = useState<Array<{ id: string; txType: string; amountPaise: number; note: string; createdAt: string }>>([]);
  const [expenses, setExpenses] = useState<Array<{ id: string; expenseCode: string; category: string; description: string; amountPaise: number; expenseDate: string }>>([]);
  const [leads, setLeads] = useState<Array<{ id: string; leadCode: string; customerName: string; phone: string; businessName: string | null }>>([]);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [printQt, setPrintQt] = useState<QuotationRow | null>(null);

  // Forms
  const [qtForm, setQtForm] = useState({
    leadId: '',
    customerName: '',
    customerPhone: '',
    businessName: '',
    serviceId: '',
    discountRupees: '0',
    thirdPartyExpensesRupees: '0',
    validityDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  });
  const [payForm, setPayForm] = useState({
    quotationId: '',
    customerName: '',
    method: 'UPI',
    transactionRef: '',
    amountRupees: '',
  });
  const [expForm, setExpForm] = useState({
    category: 'Infrastructure',
    vendorName: '',
    description: '',
    amountRupees: '',
    expenseDate: new Date().toISOString().slice(0, 10),
  });

  const loadAll = useCallback(async () => {
    setErr(null);
    try {
      const [sRes, qRes, pRes, oRes, cRes, lRes] = await Promise.all([
        apiFetch('/api/services'),
        apiFetch('/api/quotations'),
        apiFetch('/api/payments'),
        apiFetch('/api/orders'),
        apiFetch('/api/commissions'),
        apiFetch('/api/leads'),
      ]);
      setServices((await sRes.json()).services ?? []);
      setQuotations((await qRes.json()).quotations ?? []);
      setPayments((await pRes.json()).payments ?? []);
      setOrders((await oRes.json()).orders ?? []);
      const cJson = await cRes.json();
      setCommissions(cJson.commissions ?? []);
      setTransactions(cJson.transactions ?? []);
      setLeads((await lRes.json()).leads ?? []);

      if (can('finance.view')) {
        const eRes = await apiFetch('/api/expenses');
        if (eRes.ok) setExpenses((await eRes.json()).expenses ?? []);
      }
    } catch {
      setErr('Unable to load financial data.');
    }
  }, [apiFetch, can]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedSrv = services.find((s) => s.id === qtForm.serviceId);
  const livePreview = selectedSrv
    ? calculateQuotationTotals({
        unitPricePaise: selectedSrv.startingPricePaise,
        discountPaise: rupeesToPaise(qtForm.discountRupees),
        thirdPartyExpensesPaise: rupeesToPaise(qtForm.thirdPartyExpensesRupees),
        gstPercent: selectedSrv.gstPercent,
        commissionPercent: selectedSrv.commissionPercent,
      })
    : null;

  const handleRequestQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    const res = await apiFetch('/api/quotations', { method: 'POST', body: JSON.stringify(qtForm) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Quotation failed.');
    else {
      setMsg(`Quotation ${data.quotation.quotationNumber} requested.`);
      setQtForm({ ...qtForm, customerName: '', customerPhone: '', businessName: '', discountRupees: '0', thirdPartyExpensesRupees: '0' });
      await loadAll();
    }
  };

  const handleQtStatus = async (id: string, status: string) => {
    const res = await apiFetch(`/api/quotations/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) });
    if (res.ok) {
      setMsg(`Quotation marked ${status}.`);
      await loadAll();
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    const res = await apiFetch('/api/payments', { method: 'POST', body: JSON.stringify(payForm) });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Could not record payment.');
    else {
      setMsg(`Payment ${data.payment.paymentCode} logged as PENDING VERIFICATION.`);
      setPayForm({ quotationId: '', customerName: '', method: 'UPI', transactionRef: '', amountRupees: '' });
      await loadAll();
    }
  };

  const handleVerifyPayment = async (id: string) => {
    setMsg(null); setErr(null);
    const res = await apiFetch(`/api/payments/${id}/verify`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Verification failed.');
    else {
      setMsg(`Payment verified. Order ${data.order?.orderNumber ?? ''} & delivery project created.`);
      await loadAll();
    }
  };

  const handleRejectPayment = async (id: string) => {
    const res = await apiFetch(`/api/payments/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason: 'Unmatched UTR' }) });
    if (res.ok) await loadAll();
  };

  const handleCommTransition = async (id: string, status: string) => {
    let payoutReference = '';
    if (status === 'PAID') {
      const ref = window.prompt('Enter bank/UPI payout reference number:');
      if (!ref) return;
      payoutReference = ref.trim();
    }
    setMsg(null); setErr(null);
    const res = await apiFetch(`/api/commissions/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ status, payoutReference }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Commission transition denied.');
    else {
      setMsg(`Commission updated to ${status}.`);
      await loadAll();
    }
  };

  const handleRefund = async (orderId: string) => {
    const amt = window.prompt('Refund amount in INR:');
    if (!amt) return;
    const reference = window.prompt('Official refund transaction reference:');
    if (!reference) return;
    const res = await apiFetch('/api/refunds', {
      method: 'POST',
      body: JSON.stringify({ orderId, amountRupees: amt, reference, reason: 'Authorized customer refund' }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Refund failed.');
    else {
      setMsg(`Refund ${data.refund.refundCode} processed with proportional commission reversal.`);
      await loadAll();
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/expenses', { method: 'POST', body: JSON.stringify(expForm) });
    if (res.ok) {
      setExpForm({ ...expForm, vendorName: '', description: '', amountRupees: '' });
      await loadAll();
    }
  };

  const exportCommCsv = () => {
    const csv = toCsvString(
      ['Code', 'Staff', 'Service', 'Eligible (INR)', 'Rate %', 'Gross (INR)', 'Reversed (INR)', 'Net (INR)', 'Status', 'Payout Ref'],
      commissions.map((c) => [
        c.commissionCode, c.staffName, c.serviceName, Math.round(c.eligibleAmountPaise / 100), c.ratePercentSnapshot,
        Math.round(c.commissionAmountPaise / 100), Math.round(c.reversedAmountPaise / 100), Math.round(c.netCommissionPaise / 100), c.status, c.payoutReference ?? '',
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'fixbyte-commissions.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  type FinanceTab = 'payment_center' | 'services' | 'quotations' | 'payments' | 'orders' | 'commissions' | 'expenses';
  const tabs: Array<{ id: FinanceTab; label: string }> = [
    ...(can('finance.view') ? [{ id: 'payment_center' as FinanceTab, label: 'Payment Center' }] : []),
    { id: 'quotations', label: 'Quotations' },
    { id: 'payments', label: 'Log Payment' },
    { id: 'orders', label: 'Orders & Invoices' },
    { id: 'commissions', label: 'Commissions' },
    { id: 'services', label: 'Services & Pricing' },
    ...(can('finance.view') ? [{ id: 'expenses' as FinanceTab, label: 'Expenses' }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Sales, Finance & Commission Ledger
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Integer paise accounting · Verified company payments only · Commissions exclude GST & third-party expenses
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === t.id ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-200">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">{err}</div>}

      {/* PAYMENT CENTER */}
      {tab === 'payment_center' && <PaymentCenterView />}

      {/* QUOTATIONS */}
      {tab === 'quotations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleRequestQuotation} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Request Official Quotation</h2>
            <select
              value={qtForm.leadId}
              onChange={(e) => {
                const ld = leads.find((x) => x.id === e.target.value);
                setQtForm({
                  ...qtForm,
                  leadId: e.target.value,
                  customerName: ld?.customerName ?? qtForm.customerName,
                  customerPhone: ld?.phone ?? qtForm.customerPhone,
                  businessName: ld?.businessName ?? qtForm.businessName,
                });
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="">Link to Lead (optional)</option>
              {leads.map((l) => <option key={l.id} value={l.id}>{l.leadCode} — {l.customerName}</option>)}
            </select>
            <input required placeholder="Customer Name *" value={qtForm.customerName} onChange={(e) => setQtForm({ ...qtForm, customerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required placeholder="Customer Phone *" value={qtForm.customerPhone} onChange={(e) => setQtForm({ ...qtForm, customerPhone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <select required value={qtForm.serviceId} onChange={(e) => setQtForm({ ...qtForm, serviceId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="">Select Official Service *</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({formatINR(s.startingPricePaise)})</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="0" placeholder="Discount (₹)" value={qtForm.discountRupees} onChange={(e) => setQtForm({ ...qtForm, discountRupees: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input type="number" min="0" placeholder="3rd Party Exp (₹)" value={qtForm.thirdPartyExpensesRupees} onChange={(e) => setQtForm({ ...qtForm, thirdPartyExpensesRupees: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <input type="date" required value={qtForm.validityDate} onChange={(e) => setQtForm({ ...qtForm, validityDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />

            {livePreview && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between"><span>Eligible Subtotal:</span><span>{formatINR(livePreview.subtotalPaise)}</span></div>
                <div className="flex justify-between"><span>GST ({selectedSrv?.gstPercent}%):</span><span>{formatINR(livePreview.gstAmountPaise)}</span></div>
                <div className="flex justify-between font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1"><span>Total Payable:</span><span>{formatINR(livePreview.totalPayablePaise)}</span></div>
                <div className="flex justify-between text-blue-700 dark:text-blue-400"><span>Est. Comm ({selectedSrv?.commissionPercent}%):</span><span>{formatINR(livePreview.projectedCommissionPaise)}</span></div>
              </div>
            )}

            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800">
              <Plus className="w-3.5 h-3.5" /> Submit Quotation Request
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Quote #</th>
                  <th className="py-3 px-4">Customer / Service</th>
                  <th className="py-3 px-4 text-right">Total Payable</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {quotations.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-500">No quotations yet.</td></tr>
                ) : quotations.map((q) => (
                  <tr key={q.id}>
                    <td className="py-3 px-4 font-mono">{q.quotationNumber}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold">{q.customerName}</p>
                      <p className="text-slate-500">{q.serviceNameSnapshot}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(q.totalPayablePaise)}</td>
                    <td className="py-3 px-4">{q.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button type="button" onClick={() => setPrintQt(q)} className="text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> PDF</button>
                      {can('quotations.approve') && q.status === 'REQUESTED' && (
                        <button type="button" onClick={() => handleQtStatus(q.id, 'APPROVED')} className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">Approve</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAYMENTS */}
      {tab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleRecordPayment} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Record Customer Payment</h2>
            <p className="text-[11px] text-slate-500">Payments enter pending status until verified by Finance/Admin against the official company account.</p>
            <select
              value={payForm.quotationId}
              onChange={(e) => {
                const qt = quotations.find((x) => x.id === e.target.value);
                setPayForm({
                  ...payForm,
                  quotationId: e.target.value,
                  customerName: qt?.customerName ?? payForm.customerName,
                  amountRupees: qt ? String(qt.totalPayablePaise / 100) : payForm.amountRupees,
                });
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="">Select Quotation (recommended)</option>
              {quotations.filter((q) => q.status !== 'CONVERTED').map((q) => (
                <option key={q.id} value={q.id}>{q.quotationNumber} — {q.customerName} ({formatINR(q.totalPayablePaise)})</option>
              ))}
            </select>
            <input required placeholder="Customer Name *" value={payForm.customerName} onChange={(e) => setPayForm({ ...payForm, customerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
              <option value="GATEWAY">Online Payment Gateway</option>
              <option value="CASH">Cash (Company Deposit)</option>
            </select>
            <input required placeholder="Unique UTR / Transaction Ref *" value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required type="number" min="1" step="0.01" placeholder="Amount Paid (₹) *" value={payForm.amountRupees} onChange={(e) => setPayForm({ ...payForm, amountRupees: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <button type="submit" className="w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800">Log for Verification</button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Customer / Method</th>
                  <th className="py-3 px-4">UTR / Reference</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-500">No payments logged yet.</td></tr>
                ) : payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono">{p.paymentCode}</td>
                    <td className="py-3 px-4"><p className="font-semibold">{p.customerName}</p><p className="text-slate-500">{p.method}</p></td>
                    <td className="py-3 px-4 font-mono">{p.transactionRef}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(p.amountPaise)}</td>
                    <td className="py-3 px-4">{p.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {can('finance.verify_payment') && p.status === 'PENDING_VERIFICATION' && (
                        <span className="inline-flex gap-2">
                          <button type="button" onClick={() => handleVerifyPayment(p.id)} className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1 hover:underline"><CheckCircle2 className="w-3.5 h-3.5" /> Verify</button>
                          <button type="button" onClick={() => handleRejectPayment(p.id)} className="text-red-600 inline-flex items-center gap-1 hover:underline"><XCircle className="w-3.5 h-3.5" /> Reject</button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ORDERS */}
      {tab === 'orders' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr>
                <th className="py-3 px-4">Order / Invoice</th>
                <th className="py-3 px-4">Customer / Service</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Collected</th>
                <th className="py-3 px-4 text-right">Refunded</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-slate-500">Orders are created automatically when Finance verifies a quotation payment.</td></tr>
              ) : orders.map((o) => (
                <tr key={o.id}>
                  <td className="py-3 px-4 font-mono">{o.orderNumber}<br /><span className="text-slate-400">{o.invoiceNumber}</span></td>
                  <td className="py-3 px-4"><p className="font-semibold">{o.customerName}</p><p className="text-slate-500">{o.serviceName}</p></td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(o.totalAmountPaise)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(o.collectedPaise)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">{formatINR(o.refundedPaise)}</td>
                  <td className="py-3 px-4">{o.status}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <Link
                      to={`/pay/${encodeURIComponent(o.orderNumber)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Pay Page
                    </Link>
                    {can('payment.refund') && o.collectedPaise > o.refundedPaise && (
                      <button type="button" onClick={() => handleRefund(o.id)} className="inline-flex items-center gap-1 text-red-600 font-medium hover:underline">
                        <RotateCcw className="w-3.5 h-3.5" /> Refund
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* COMMISSIONS */}
      {tab === 'commissions' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={exportCommCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium">
              <Download className="w-3.5 h-3.5" /> Download Statement CSV
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Staff / Service</th>
                  <th className="py-3 px-4 text-right">Eligible Amt</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Net Comm</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {commissions.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-slate-500">No commissions accrued yet.</td></tr>
                ) : commissions.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-mono">{c.commissionCode}</td>
                    <td className="py-3 px-4"><p className="font-semibold">{c.staffName}</p><p className="text-slate-500">{c.serviceName}</p></td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(c.eligibleAmountPaise)}</td>
                    <td className="py-3 px-4 text-right font-mono">{c.ratePercentSnapshot}%</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatINR(c.netCommissionPaise)}</td>
                    <td className="py-3 px-4">{c.status}{c.payoutReference ? <span className="block font-mono text-[10px] text-slate-400">Ref: {c.payoutReference}</span> : null}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {can('commissions.approve') && c.status === 'PENDING' && (
                        <button type="button" onClick={() => handleCommTransition(c.id, 'APPROVED')} className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">Approve</button>
                      )}
                      {can('commissions.approve') && c.status === 'APPROVED' && (
                        <button type="button" onClick={() => handleCommTransition(c.id, 'PAYABLE')} className="text-indigo-600 font-semibold hover:underline">Mark Payable</button>
                      )}
                      {can('commissions.approve') && c.status === 'PAYABLE' && (
                        <button type="button" onClick={() => handleCommTransition(c.id, 'PAID')} className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline">Record Payout</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {transactions.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-xs font-semibold mb-2">Append-Only Commission Ledger</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {transactions.slice(0, 12).map((tx) => (
                  <div key={tx.id} className="py-2 flex justify-between gap-4">
                    <span><strong>{tx.txType}</strong> — {tx.note}</span>
                    <span className={`font-mono tabular-nums ${tx.amountPaise < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {tx.amountPaise < 0 ? '' : '+'}{formatINR(tx.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SERVICES */}
      {tab === 'services' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Service / Category</th>
                <th className="py-3 px-4 text-right">Starting Price</th>
                <th className="py-3 px-4 text-right">Min Price</th>
                <th className="py-3 px-4 text-right">GST</th>
                <th className="py-3 px-4 text-right">Commission</th>
                <th className="py-3 px-4 text-right">Max Disc</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {services.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4 font-mono">{s.code}</td>
                  <td className="py-3 px-4"><p className="font-semibold">{s.name}</p><p className="text-slate-500">{s.category}</p></td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(s.startingPricePaise)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(s.minPricePaise)}</td>
                  <td className="py-3 px-4 text-right font-mono">{s.gstPercent}%</td>
                  <td className="py-3 px-4 text-right font-mono text-blue-700 dark:text-blue-400 font-semibold">{s.commissionPercent}%</td>
                  <td className="py-3 px-4 text-right font-mono">{s.maxDiscountPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* EXPENSES */}
      {tab === 'expenses' && can('finance.view') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddExpense} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Record Operating Expense</h2>
            <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option>Infrastructure</option><option>Marketing</option><option>Salaries</option><option>Software</option><option>Office</option><option>Vendor</option><option>Other</option>
            </select>
            <input placeholder="Vendor Name" value={expForm.vendorName} onChange={(e) => setExpForm({ ...expForm, vendorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required placeholder="Description *" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required type="number" min="1" placeholder="Amount (₹) *" value={expForm.amountRupees} onChange={(e) => setExpForm({ ...expForm, amountRupees: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required type="date" value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <button type="submit" className="w-full rounded-lg bg-blue-700 py-2 font-semibold text-white hover:bg-blue-800">Save Expense</button>
          </form>
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <tr><th className="py-3 px-4">Code</th><th className="py-3 px-4">Category / Description</th><th className="py-3 px-4">Date</th><th className="py-3 px-4 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {expenses.length === 0 ? <tr><td colSpan={4} className="py-8 text-center text-slate-500">No expenses recorded yet.</td></tr> : expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-3 px-4 font-mono">{ex.expenseCode}</td>
                    <td className="py-3 px-4"><p className="font-semibold">{ex.category}</p><p className="text-slate-500">{ex.description}</p></td>
                    <td className="py-3 px-4 font-mono">{ex.expenseDate}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(ex.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable Quotation Modal */}
      {printQt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white text-slate-900 p-8 space-y-4">
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">FIXBYTE INDIA</h2>
                <p className="text-xs text-slate-500">Official Quotation · {printQt.quotationNumber}</p>
              </div>
              <button type="button" onClick={() => setPrintQt(null)} className="no-print text-xs font-medium text-slate-500 hover:text-slate-900">Close</button>
            </div>
            <div className="text-xs space-y-1">
              <p><strong>To:</strong> {printQt.customerName} {printQt.businessName ? `(${printQt.businessName})` : ''}</p>
              <p><strong>Phone:</strong> {printQt.customerPhone}</p>
              <p><strong>Valid Until:</strong> {printQt.validityDate}</p>
            </div>
            <table className="w-full text-xs border-t border-b border-slate-200">
              <tbody>
                <tr className="border-b border-slate-100"><td className="py-2">{printQt.serviceNameSnapshot}</td><td className="py-2 text-right font-mono">{formatINR(printQt.unitPricePaise)}</td></tr>
                {printQt.discountPaise > 0 && <tr className="border-b border-slate-100"><td className="py-2">Approved Discount</td><td className="py-2 text-right font-mono">-{formatINR(printQt.discountPaise)}</td></tr>}
                <tr className="border-b border-slate-100"><td className="py-2">GST ({printQt.gstPercentSnapshot}%)</td><td className="py-2 text-right font-mono">{formatINR(printQt.gstAmountPaise)}</td></tr>
                {printQt.thirdPartyExpensesPaise > 0 && <tr className="border-b border-slate-100"><td className="py-2">Third-Party Expenses</td><td className="py-2 text-right font-mono">{formatINR(printQt.thirdPartyExpensesPaise)}</td></tr>}
                <tr className="font-bold"><td className="py-2">Total Payable</td><td className="py-2 text-right font-mono">{formatINR(printQt.totalPayablePaise)}</td></tr>
              </tbody>
            </table>
            <p className="text-[11px] text-slate-500">{printQt.terms}</p>
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">
                <Printer className="w-3.5 h-3.5" /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
