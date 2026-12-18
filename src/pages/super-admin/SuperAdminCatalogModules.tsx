import React, { useCallback, useEffect, useState } from 'react';
import { Plus, History, Archive, CheckCircle2, Tag, Layers, Package } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../lib/businessLogic';

interface ProductCategory {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

interface ProductRow {
  id: string;
  code: string;
  name: string;
  categoryName: string;
  shortDescription: string | null;
  description: string;
  basePricePaise: number;
  minPricePaise: number;
  maxPricePaise: number;
  gstPercent: number;
  discountLimitPercent: number;
  commissionPercent: number;
  status: string;
  isFeatured: boolean;
  isVisible: boolean;
  version: number;
}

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
  isArchived: boolean;
}

interface ServicePackageRow {
  id: string;
  serviceId: string;
  name: string;
  description: string | null;
  pricePaise: number;
  installationFeePaise: number;
  maintenanceFeePaise: number;
  deliveryDays: number;
}

interface PriceHistoryRow {
  id: string;
  productId?: string;
  serviceId?: string;
  previousBasePaise?: number;
  newBasePaise?: number;
  previousPricePaise?: number;
  newPricePaise?: number;
  version?: number;
  reason?: string | null;
  createdAt: string;
}

export const SuperAdminCatalogModules: React.FC<{
  mode: 'products' | 'services' | 'pricing';
}> = ({ mode }) => {
  const { apiFetch } = useAuth();
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [packages, setPackages] = useState<ServicePackageRow[]>([]);
  const [prodHistory, setProdHistory] = useState<PriceHistoryRow[]>([]);
  const [srvHistory, setSrvHistory] = useState<PriceHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [catName, setCatName] = useState('');
  const [prodForm, setProdForm] = useState({
    name: '',
    categoryName: 'Software',
    shortDescription: '',
    description: '',
    basePriceRupees: '',
    minPriceRupees: '',
    maxPriceRupees: '',
    gstPercent: '18',
    commissionPercent: '15',
    discountLimitPercent: '10',
  });
  const [editingProdPrice, setEditingProdPrice] = useState<Record<string, { price: string; reason: string }>>({});

  const [pkgForm, setPkgForm] = useState({
    serviceId: '',
    name: '',
    description: '',
    priceRupees: '',
    installationFeeRupees: '0',
    maintenanceFeeRupees: '0',
    deliveryDays: '14',
  });

  const [srvForm, setSrvForm] = useState({
    name: '',
    category: 'Web Development',
    description: '',
    startingPriceRupees: '',
    minPriceRupees: '',
    gstPercent: '18',
    commissionPercent: '15',
    deliveryDays: '10',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [pRes, prRes] = await Promise.all([
        apiFetch('/api/super-admin/products'),
        apiFetch('/api/super-admin/pricing-overview'),
      ]);
      if (pRes.ok) {
        const d = await pRes.json();
        setCategories(d.categories ?? []);
        setProducts(d.products ?? []);
      }
      if (prRes.ok) {
        const d = await prRes.json();
        setServices(d.services ?? []);
        setPackages(d.packages ?? []);
        setSrvHistory(d.servicePriceHistory ?? []);
        setProdHistory(d.productPriceHistory ?? []);
      }
    } catch {
      setErr('Unable to load catalogue and pricing records.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/super-admin/product-categories', {
      method: 'POST',
      body: JSON.stringify({ name: catName }),
    });
    if (!res.ok) {
      setErr((await res.json()).error || 'Could not create category.');
      return;
    }
    setCatName('');
    setMsg('Product category created.');
    await loadAll();
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/super-admin/products', {
      method: 'POST',
      body: JSON.stringify({
        ...prodForm,
        gstPercent: Number(prodForm.gstPercent),
        commissionPercent: Number(prodForm.commissionPercent),
        discountLimitPercent: Number(prodForm.discountLimitPercent),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not create product.');
      return;
    }
    setProdForm({
      name: '',
      categoryName: categories[0]?.name || 'Software',
      shortDescription: '',
      description: '',
      basePriceRupees: '',
      minPriceRupees: '',
      maxPriceRupees: '',
      gstPercent: '18',
      commissionPercent: '15',
      discountLimitPercent: '10',
    });
    setMsg(`Product ${d.product?.code} created and published.`);
    await loadAll();
  };

  const handleUpdateProductStatus = async (id: string, status: string) => {
    const res = await apiFetch(`/api/super-admin/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, isVisible: status === 'ACTIVE' }),
    });
    if (res.ok) {
      setMsg(`Product status updated to ${status}.`);
      await loadAll();
    }
  };

  const handleUpdateProductPrice = async (p: ProductRow) => {
    const edit = editingProdPrice[p.id];
    if (!edit?.price) return;
    setMsg(null);
    setErr(null);
    const res = await apiFetch(`/api/super-admin/products/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        basePriceRupees: edit.price,
        reason: edit.reason || 'Founder price revision',
      }),
    });
    if (!res.ok) {
      setErr((await res.json()).error || 'Failed to update price.');
      return;
    }
    setEditingProdPrice((prev) => {
      const copy = { ...prev };
      delete copy[p.id];
      return copy;
    });
    setMsg(`Updated price for ${p.name} and logged audit entry.`);
    await loadAll();
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/services', {
      method: 'POST',
      body: JSON.stringify({
        name: srvForm.name,
        category: srvForm.category,
        description: srvForm.description,
        startingPriceRupees: Number(srvForm.startingPriceRupees),
        minPriceRupees: Number(srvForm.minPriceRupees || srvForm.startingPriceRupees),
        gstPercent: Number(srvForm.gstPercent),
        commissionPercent: Number(srvForm.commissionPercent),
        deliveryDays: Number(srvForm.deliveryDays),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not create service.');
      return;
    }
    setSrvForm({
      name: '',
      category: 'Web Development',
      description: '',
      startingPriceRupees: '',
      minPriceRupees: '',
      gstPercent: '18',
      commissionPercent: '15',
      deliveryDays: '10',
    });
    setMsg('New official service added.');
    await loadAll();
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await apiFetch('/api/super-admin/service-packages', {
      method: 'POST',
      body: JSON.stringify(pkgForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setErr(d.error || 'Could not create package.');
      return;
    }
    setPkgForm({
      serviceId: '',
      name: '',
      description: '',
      priceRupees: '',
      installationFeeRupees: '0',
      maintenanceFeeRupees: '0',
      deliveryDays: '14',
    });
    setMsg('Service package created.');
    await loadAll();
  };

  if (loading) {
    return <p className="text-sm text-slate-500 py-8">Loading catalogue & pricing data...</p>;
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {mode === 'products' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleCreateProduct}
              className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold">Add Product to Master Catalogue</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  required
                  placeholder="Product name (e.g. Fixbyte GST ERP)"
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <select
                  value={prodForm.categoryName}
                  onChange={(e) => setProdForm({ ...prodForm, categoryName: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  {categories.length === 0 && <option value="Software">Software</option>}
                </select>
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Base Price (₹)"
                  value={prodForm.basePriceRupees}
                  onChange={(e) => setProdForm({ ...prodForm, basePriceRupees: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Min Authorized Price (₹)"
                  value={prodForm.minPriceRupees}
                  onChange={(e) => setProdForm({ ...prodForm, minPriceRupees: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="number"
                  min="0"
                  max="28"
                  placeholder="GST %"
                  value={prodForm.gstPercent}
                  onChange={(e) => setProdForm({ ...prodForm, gstPercent: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="number"
                  min="0"
                  max="50"
                  placeholder="Commission %"
                  value={prodForm.commissionPercent}
                  onChange={(e) => setProdForm({ ...prodForm, commissionPercent: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <input
                placeholder="Short one-line summary"
                value={prodForm.shortDescription}
                onChange={(e) => setProdForm({ ...prodForm, shortDescription: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <textarea
                required
                rows={2}
                placeholder="Detailed description and deliverables"
                value={prodForm.description}
                onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" /> Create Product
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold">Categories</h2>
              </div>
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  required
                  placeholder="New category name"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-blue-700 px-3 py-2 text-xs font-semibold text-white"
                >
                  Add
                </button>
              </form>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Products ({products.length})</h3>
            </div>
            {products.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                No products created yet. Add your first software product or digital kit above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase tracking-wide text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Base Price</th>
                      <th className="px-4 py-3">GST / Comm</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-[11px]">{p.code}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                          <p className="text-slate-500 truncate max-w-xs">{p.shortDescription || p.description}</p>
                        </td>
                        <td className="px-4 py-3">{p.categoryName}</td>
                        <td className="px-4 py-3 font-mono tabular-nums font-semibold">{formatINR(p.basePricePaise)}</td>
                        <td className="px-4 py-3 tabular-nums">{p.gstPercent}% / {p.commissionPercent}%</td>
                        <td className="px-4 py-3">
                          <span className={`font-semibold ${p.status === 'ACTIVE' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                            {p.status} (v{p.version})
                          </span>
                        </td>
                        <td className="px-4 py-3 space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateProductStatus(p.id, p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE')
                            }
                            className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                          >
                            {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                          {p.status !== 'ARCHIVED' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateProductStatus(p.id, 'ARCHIVED')}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600"
                            >
                              <Archive className="w-3 h-3" /> Archive
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {mode === 'services' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateService}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold">Add Official Service</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  required
                  placeholder="Service Name"
                  value={srvForm.name}
                  onChange={(e) => setSrvForm({ ...srvForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  required
                  placeholder="Category"
                  value={srvForm.category}
                  onChange={(e) => setSrvForm({ ...srvForm, category: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Starting Price (₹)"
                  value={srvForm.startingPriceRupees}
                  onChange={(e) => setSrvForm({ ...srvForm, startingPriceRupees: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="Commission %"
                  value={srvForm.commissionPercent}
                  onChange={(e) => setSrvForm({ ...srvForm, commissionPercent: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Scope description"
                value={srvForm.description}
                onChange={(e) => setSrvForm({ ...srvForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" /> Add Service
              </button>
            </form>

            <form
              onSubmit={handleCreatePackage}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold">Add Service Package Tier</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <select
                  required
                  value={pkgForm.serviceId}
                  onChange={(e) => setPkgForm({ ...pkgForm, serviceId: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="">Select service...</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Tier name (e.g. Growth)"
                  value={pkgForm.name}
                  onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  required
                  type="number"
                  placeholder="Package Price (₹)"
                  value={pkgForm.priceRupees}
                  onChange={(e) => setPkgForm({ ...pkgForm, priceRupees: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="Delivery Days"
                  value={pkgForm.deliveryDays}
                  onChange={(e) => setPkgForm({ ...pkgForm, deliveryDays: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Package inclusions"
                value={pkgForm.description}
                onChange={(e) => setPkgForm({ ...pkgForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" /> Add Package
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Official Services ({services.length}) · Packages ({packages.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase tracking-wide text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Starting</th>
                    <th className="px-4 py-3">GST / Comm</th>
                    <th className="px-4 py-3">Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {services.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono text-[11px]">{s.code}</td>
                      <td className="px-4 py-3 font-semibold">{s.name}</td>
                      <td className="px-4 py-3">{s.category}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{formatINR(s.startingPricePaise)}</td>
                      <td className="px-4 py-3 tabular-nums">{s.gstPercent}% / {s.commissionPercent}%</td>
                      <td className="px-4 py-3 tabular-nums">{s.deliveryDays} days</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {mode === 'pricing' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold mb-1">Custom Product Pricing & Version Control</h2>
            <p className="text-xs text-slate-500 mb-4">
              Every price change increments the product version and records an immutable audit history entry.
              Existing confirmed quotations and orders keep their original price snapshots.
            </p>
            {products.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Add products in Product Management to adjust custom pricing here.</p>
            ) : (
              <div className="space-y-3">
                {products.map((p) => {
                  const edit = editingProdPrice[p.id] ?? { price: '', reason: '' };
                  return (
                    <div
                      key={p.id}
                      className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {p.name} <span className="font-mono text-slate-500">v{p.version}</span>
                        </p>
                        <p className="text-slate-500">
                          Current Base: <strong className="font-mono">{formatINR(p.basePricePaise)}</strong> · GST {p.gstPercent}% · Comm {p.commissionPercent}%
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          placeholder="New Price (₹)"
                          value={edit.price}
                          onChange={(e) =>
                            setEditingProdPrice((prev) => ({
                              ...prev,
                              [p.id]: { ...edit, price: e.target.value },
                            }))
                          }
                          className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <input
                          placeholder="Reason for revision"
                          value={edit.reason}
                          onChange={(e) =>
                            setEditingProdPrice((prev) => ({
                              ...prev,
                              [p.id]: { ...edit, reason: e.target.value },
                            }))
                          }
                          className="w-44 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateProductPrice(p)}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                        >
                          Update Price
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">Service Price Audit History</h3>
              </div>
              {srvHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No service price changes recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-72 overflow-y-auto">
                  {srvHistory.map((h) => (
                    <div key={h.id} className="py-2.5 flex justify-between gap-2">
                      <div>
                        <p className="font-mono">
                          {formatINR(h.previousPricePaise ?? 0)} → <strong>{formatINR(h.newPricePaise ?? 0)}</strong>
                        </p>
                        <p className="text-slate-500 text-[11px]">{h.reason || 'Price updated'}</p>
                      </div>
                      <span className="text-slate-400 text-[11px] shrink-0">
                        {new Date(h.createdAt).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">Product Price Audit History</h3>
              </div>
              {prodHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No product price revisions recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-72 overflow-y-auto">
                  {prodHistory.map((h) => (
                    <div key={h.id} className="py-2.5 flex justify-between gap-2">
                      <div>
                        <p className="font-mono">
                          {formatINR(h.previousBasePaise ?? 0)} → <strong>{formatINR(h.newBasePaise ?? 0)}</strong> (v{h.version})
                        </p>
                        <p className="text-slate-500 text-[11px]">{h.reason || 'Founder revision'}</p>
                      </div>
                      <span className="text-slate-400 text-[11px] shrink-0">
                        {new Date(h.createdAt).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
