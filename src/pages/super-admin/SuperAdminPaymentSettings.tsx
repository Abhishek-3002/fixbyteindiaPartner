import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Globe,
  History,
  KeyRound,
  MessageSquare,
  QrCode,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Copy,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SecretStatus {
  configured: boolean;
  source: 'DB_ENCRYPTED' | 'ENV' | 'NONE';
  masked: string;
}

interface PaymentSettingsResponse {
  config: {
    razorpayMode: 'TEST' | 'LIVE';
    razorpayKeyId: string;
    razorpayCheckoutEnabled: boolean;
    razorpayPaymentLinksEnabled: boolean;
    upiId: string;
    upiPayeeName: string;
    upiQrImageUrl: string;
    currency: string;
    defaultPaymentLinkExpiryHours: number;
    allowPartialPayments: boolean;
    refundPolicyDays: number;
    autoRefundEnabled: boolean;
    whatsappPhoneNumberId: string;
    whatsappBusinessAccountId: string;
    whatsappPaymentTemplates: Record<string, string>;
    websiteUrl: string;
  };
  secretStatuses: Record<string, SecretStatus>;
  history: Array<{
    id: string;
    actorEmail: string | null;
    changeSummary: string;
    createdAt: string;
  }>;
  recentWebhooks: Array<{
    id: string;
    source: string;
    eventId: string;
    eventType: string;
    signatureValid: boolean;
    status: string;
    errorMessage: string | null;
    receivedAt: string;
  }>;
  defaults: {
    upiId: string;
    upiPayeeName: string;
    allowedWhatsAppTypes: string[];
  };
  webhookEndpoints: Record<string, string>;
}

interface WebsiteIntegrationResponse {
  websiteUrl: string;
  secretConfigured: boolean;
  secretMasked: string;
  stats: {
    syncedEnquiries: number;
    syncedOrders: number;
    paymentLinks: number;
    acceptedWebhooks: number;
    rejectedWebhooks: number;
  };
  endpoints: Array<{ method: string; path: string; purpose: string }>;
  recentWebhooks: Array<{
    id: string;
    eventId: string;
    eventType: string;
    signatureValid: boolean;
    status: string;
    errorMessage: string | null;
    receivedAt: string;
  }>;
}

function sourceLabel(src: SecretStatus['source']): string {
  if (src === 'DB_ENCRYPTED') return 'Encrypted in DB';
  if (src === 'ENV') return 'Server Env';
  return 'Not set';
}

export const SuperAdminPaymentSettings: React.FC<{
  mode: 'payment_settings' | 'website_sync';
}> = ({ mode }) => {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [data, setData] = useState<PaymentSettingsResponse | null>(null);
  const [webData, setWebData] = useState<WebsiteIntegrationResponse | null>(null);

  // Editable config fields (secrets remain blank unless rotating!)
  const [form, setForm] = useState<PaymentSettingsResponse['config'] | null>(null);
  const [secrets, setSecrets] = useState({
    razorpayKeySecret: '',
    razorpayWebhookSecret: '',
    whatsappAccessToken: '',
    whatsappAppSecret: '',
    websiteWebhookSecret: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      if (mode === 'payment_settings') {
        const res = await apiFetch('/api/super-admin/payment-settings');
        const json = await res.json();
        if (!res.ok) {
          setErr(json.error || 'Unable to load payment settings.');
          return;
        }
        setData(json as PaymentSettingsResponse);
        setForm((json as PaymentSettingsResponse).config);
      } else {
        const res = await apiFetch('/api/super-admin/website-integration');
        const json = await res.json();
        if (!res.ok) {
          setErr(json.error || 'Unable to load website integration status.');
          return;
        }
        setWebData(json as WebsiteIntegrationResponse);
      }
    } catch {
      setErr('Network error while loading settings.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const payload = {
        ...form,
        ...(secrets.razorpayKeySecret.trim() ? { razorpayKeySecret: secrets.razorpayKeySecret.trim() } : {}),
        ...(secrets.razorpayWebhookSecret.trim() ? { razorpayWebhookSecret: secrets.razorpayWebhookSecret.trim() } : {}),
        ...(secrets.whatsappAccessToken.trim() ? { whatsappAccessToken: secrets.whatsappAccessToken.trim() } : {}),
        ...(secrets.whatsappAppSecret.trim() ? { whatsappAppSecret: secrets.whatsappAppSecret.trim() } : {}),
        ...(secrets.websiteWebhookSecret.trim() ? { websiteWebhookSecret: secrets.websiteWebhookSecret.trim() } : {}),
      };
      const res = await apiFetch('/api/super-admin/payment-settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || 'Unable to save payment settings.');
        return;
      }
      setSecrets({
        razorpayKeySecret: '',
        razorpayWebhookSecret: '',
        whatsappAccessToken: '',
        whatsappAppSecret: '',
        websiteWebhookSecret: '',
      });
      setMsg(`Saved: ${json.summary || 'Payment settings updated'}.`);
      setData((prev) =>
        prev
          ? {
              ...prev,
              config: json.config,
              secretStatuses: json.secretStatuses,
              history: json.history,
            }
          : prev,
      );
      setForm(json.config);
    } catch {
      setErr('Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestRazorpay = async () => {
    setTesting(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch('/api/super-admin/payment-settings/test-razorpay', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || 'Razorpay connection test failed.');
        return;
      }
      setMsg(json.message || 'Razorpay API reachable.');
    } catch {
      setErr('Network error testing Razorpay API.');
    } finally {
      setTesting(false);
    }
  };

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setMsg(`${label} copied.`);
    } catch {
      setErr(`Failed to copy ${label}.`);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500 py-8">Loading Super Admin configuration...</p>;
  }

  if (mode === 'website_sync' && webData) {
    return (
      <div className="space-y-6 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
              <Globe className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              Website Integration ({webData.websiteUrl})
            </h2>
            <p className="text-slate-500">
              Signed server-to-server sync with timestamp replay protection and idempotency.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {err && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{err}</div>}

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Synced Enquiries', val: webData.stats.syncedEnquiries },
            { label: 'Synced Orders', val: webData.stats.syncedOrders },
            { label: 'Payment Links', val: webData.stats.paymentLinks },
            { label: 'Accepted Webhooks', val: webData.stats.acceptedWebhooks },
            { label: 'Rejected Signatures', val: webData.stats.rejectedWebhooks },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-[11px] text-slate-500">{c.label}</p>
              <p className="mt-1 text-xl font-bold font-mono">{c.val}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Signed Integration Endpoints</h3>
            <span className={`text-[11px] font-semibold ${webData.secretConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}`}>
              Shared Secret: {webData.secretConfigured ? webData.secretMasked : 'Not configured (configure in Payment Settings)'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Endpoint Path</th>
                  <th className="py-2">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {webData.endpoints.map((ep) => (
                  <tr key={ep.path}>
                    <td className="py-2.5 pr-4 font-mono font-bold text-blue-700 dark:text-blue-400">{ep.method}</td>
                    <td className="py-2.5 pr-4 font-mono">{ep.path}</td>
                    <td className="py-2.5 text-slate-600 dark:text-slate-300">{ep.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            Required headers on POST sync requests: <code className="font-mono">x-fixbyte-timestamp</code> and{' '}
            <code className="font-mono">x-fixbyte-signature</code> (HMAC-SHA256 of <code className="font-mono">{'{timestamp}.{rawBody}'}</code>).
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold">Website Webhook Log ({webData.recentWebhooks.length})</h3>
          </div>
          <table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-slate-950/50 text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Event</th>
                <th className="py-2.5 px-4">Signature</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {webData.recentWebhooks.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">No website webhook deliveries received yet.</td>
                </tr>
              ) : (
                webData.recentWebhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 px-4 font-mono">{w.eventType}</td>
                    <td className="py-2.5 px-4">{w.signatureValid ? 'Valid' : 'Invalid'}</td>
                    <td className="py-2.5 px-4 font-semibold">{w.status}</td>
                    <td className="py-2.5 px-4">{new Date(w.receivedAt).toLocaleString('en-IN')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (!data || !form) return null;

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            Payment Gateway & Secret Settings (Super Admin Only)
          </h2>
          <p className="text-slate-500">
            Secrets are encrypted server-side (AES-256-GCM), masked in UI, and never sent to the browser.
          </p>
        </div>
        <button
          type="button"
          disabled={testing}
          onClick={handleTestRazorpay}
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 text-blue-700 dark:text-blue-400 px-3 py-1.5 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40"
        >
          <Zap className="w-3.5 h-3.5" /> {testing ? 'Testing Razorpay...' : 'Test Razorpay Credentials'}
        </button>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Razorpay Settings */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">Razorpay Gateway & Webhooks</h3>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${form.razorpayMode === 'LIVE' ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>
              {form.razorpayMode} MODE
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Environment Mode</label>
              <select
                value={form.razorpayMode}
                onChange={(e) => setForm({ ...form, razorpayMode: e.target.value as 'TEST' | 'LIVE' })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="TEST">TEST Mode (rzp_test_...)</option>
                <option value="LIVE">LIVE Mode (requires rzp_live_ + Secret + Webhook Secret)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Razorpay Key ID (Public Identifier)</label>
              <input
                placeholder="rzp_test_... or rzp_live_..."
                value={form.razorpayKeyId}
                onChange={(e) => setForm({ ...form, razorpayKeyId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Razorpay Key Secret{' '}
                <span className="font-normal text-slate-500">
                  ({sourceLabel(data.secretStatuses.razorpay_key_secret?.source ?? 'NONE')}:{' '}
                  {data.secretStatuses.razorpay_key_secret?.masked})
                </span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep existing secret"
                value={secrets.razorpayKeySecret}
                onChange={(e) => setSecrets({ ...secrets, razorpayKeySecret: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Razorpay Webhook Secret{' '}
                <span className="font-normal text-slate-500">
                  ({sourceLabel(data.secretStatuses.razorpay_webhook_secret?.source ?? 'NONE')}:{' '}
                  {data.secretStatuses.razorpay_webhook_secret?.masked})
                </span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep existing webhook secret"
                value={secrets.razorpayWebhookSecret}
                onChange={(e) => setSecrets({ ...secrets, razorpayWebhookSecret: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.razorpayCheckoutEnabled}
                onChange={(e) => setForm({ ...form, razorpayCheckoutEnabled: e.target.checked })}
                className="accent-blue-700"
              />
              Enable Checkout
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.razorpayPaymentLinksEnabled}
                onChange={(e) => setForm({ ...form, razorpayPaymentLinksEnabled: e.target.checked })}
                className="accent-blue-700"
              />
              Enable Payment Links
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.allowPartialPayments}
                onChange={(e) => setForm({ ...form, allowPartialPayments: e.target.checked })}
                className="accent-blue-700"
              />
              Allow Partial Payments
            </label>
            <div>
              <label className="text-[11px] text-slate-500 block">Link Expiry (hrs)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={form.defaultPaymentLinkExpiryHours}
                onChange={(e) => setForm({ ...form, defaultPaymentLinkExpiryHours: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
              />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px]">
              Webhook URL: {window.location.origin}{data.webhookEndpoints.razorpay}
            </span>
            <button
              type="button"
              onClick={() => copyText(`${window.location.origin}${data.webhookEndpoints.razorpay}`, 'Webhook URL')}
              className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
          </div>
        </div>

        {/* Manual UPI Settings */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">Official Manual UPI + Verification Rules</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium mb-1">Official UPI ID</label>
              <input
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Payee Display Name</label>
              <input
                value={form.upiPayeeName}
                onChange={(e) => setForm({ ...form, upiPayeeName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Custom QR Image URL (Optional)</label>
              <input
                type="url"
                placeholder="Auto-generated dynamic QR if empty"
                value={form.upiQrImageUrl}
                onChange={(e) => setForm({ ...form, upiQrImageUrl: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>
        </div>

        {/* WhatsApp Payment-Only API Settings */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold">WhatsApp Business API — Payment-Only Policy</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Phone Number ID</label>
              <input
                value={form.whatsappPhoneNumberId}
                onChange={(e) => setForm({ ...form, whatsappPhoneNumberId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Business Account ID (WABA)</label>
              <input
                value={form.whatsappBusinessAccountId}
                onChange={(e) => setForm({ ...form, whatsappBusinessAccountId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                WhatsApp Access Token{' '}
                <span className="font-normal text-slate-500">
                  ({sourceLabel(data.secretStatuses.whatsapp_access_token?.source ?? 'NONE')}:{' '}
                  {data.secretStatuses.whatsapp_access_token?.masked})
                </span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep existing token"
                value={secrets.whatsappAccessToken}
                onChange={(e) => setSecrets({ ...secrets, whatsappAccessToken: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                WhatsApp App Secret{' '}
                <span className="font-normal text-slate-500">
                  ({sourceLabel(data.secretStatuses.whatsapp_app_secret?.source ?? 'NONE')}:{' '}
                  {data.secretStatuses.whatsapp_app_secret?.masked})
                </span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep existing secret"
                value={secrets.whatsappAppSecret}
                onChange={(e) => setSecrets({ ...secrets, whatsappAppSecret: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            {data.defaults.allowedWhatsAppTypes.map((typeKey) => (
              <div key={typeKey}>
                <label className="text-[10px] font-mono text-slate-500 block mb-0.5">{typeKey}</label>
                <input
                  value={form.whatsappPaymentTemplates[typeKey] ?? ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      whatsappPaymentTemplates: {
                        ...form.whatsappPaymentTemplates,
                        [typeKey]: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Website Sync Secret */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">Website Sync Secret ({form.websiteUrl})</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Authorized Website Origin URL</label>
              <input
                type="url"
                value={form.websiteUrl}
                onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Website HMAC Webhook Secret{' '}
                <span className="font-normal text-slate-500">
                  ({sourceLabel(data.secretStatuses.website_webhook_secret?.source ?? 'NONE')}:{' '}
                  {data.secretStatuses.website_webhook_secret?.masked})
                </span>
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep existing secret"
                value={secrets.websiteWebhookSecret}
                onChange={(e) => setSecrets({ ...secrets, websiteWebhookSecret: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-6 py-2.5 text-sm font-semibold text-white"
        >
          {saving ? 'Encrypting & Saving...' : 'Save Payment Settings'}
        </button>
      </form>

      {/* Recent Webhooks & Change History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">Settings Change History ({data.history.length})</h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {data.history.length === 0 ? (
              <p className="text-slate-500 py-4">No changes recorded yet.</p>
            ) : (
              data.history.map((h) => (
                <div key={h.id} className="py-2.5">
                  <p className="font-medium text-slate-900 dark:text-white">{h.changeSummary}</p>
                  <p className="text-[10px] text-slate-500">
                    {h.actorEmail || 'System'} · {new Date(h.createdAt).toLocaleString('en-IN')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Recent Webhook Logs ({data.recentWebhooks.length})</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {data.recentWebhooks.length === 0 ? (
              <p className="text-slate-500 py-4">No webhooks received yet.</p>
            ) : (
              data.recentWebhooks.map((w) => (
                <div key={w.id} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <p className="font-mono font-semibold">{w.source} · {w.eventType}</p>
                    <p className="text-[10px] text-slate-500">{w.errorMessage || (w.signatureValid ? 'Signature verified' : 'Invalid signature')}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`font-semibold text-[10px] ${w.status === 'REJECTED_SIGNATURE' ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {w.status}
                    </span>
                    <p className="text-[10px] text-slate-400">{new Date(w.receivedAt).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
