import React, { useState, useEffect, useMemo } from 'react';
import {
    X,
    ArrowLeft,
    Plus,
    Trash2,
    Save,
    Loader2,
    AlertTriangle,
    ShieldAlert,
    Building2,
    Calendar,
    Hash,
    Package,
    Briefcase,
    RefreshCw,
    CheckCircle2,
    Percent,
    Warehouse,
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface Props {
    editInvoice?: any | null;
    onClose: () => void;
    onSuccess: (savedInvoice?: any) => void;
}

interface InvoiceLine {
    id: string;
    item_type: 'product' | 'service';
    product_id: number | null;
    description: string;
    quantity: number;
    unit_price: number;
    tax_percentage: 16 | 8 | 0;
}

const fmtDoc = (val: number, cur: 'USD' | 'VES') =>
    cur === 'VES'
        ? `Bs. ${Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const addDaysIso = (isoDate: string, days: number) => {
    if (!isoDate) return '';
    const d = new Date(`${isoDate}T12:00:00`);
    d.setDate(d.getDate() + (days || 0));
    return d.toISOString().split('T')[0];
};

const toIsoDate = (val?: string | null, fallback = '') => {
    if (!val) return fallback;
    return String(val).split('T')[0];
};

const toTaxPct = (val: any): 16 | 8 | 0 => {
    const n = Number(val ?? 16);
    if (n === 0) return 0;
    if (n === 8) return 8;
    return 16;
};

export default function SalesInvoiceForm({ editInvoice, onClose, onSuccess }: Props) {
    const isEdit = Boolean(editInvoice?.id);
    const hasReceipts = isEdit && Array.isArray(editInvoice?.receipts) && editInvoice.receipts.length > 0;
    const todayIso = new Date().toISOString().split('T')[0];

    const [loading, setLoading] = useState(false);
    const [customers, setCustomers] = useState<any[]>([]);
    const [products, setProducts] = useState<any[]>([]);
    const [warehouses, setWarehouses] = useState<any[]>([]);
    const [correlatives, setCorrelatives] = useState<any>(null);
    const [creditCheck, setCreditCheck] = useState<any>(null);
    const [checkingCredit, setCheckingCredit] = useState(false);

    const [formData, setFormData] = useState(() => ({
        customer_id: editInvoice?.customer_id ? String(editInvoice.customer_id) : '',
        invoice_number: editInvoice?.invoice_number || '',
        issue_date: toIsoDate(editInvoice?.issue_date, todayIso),
        due_date: toIsoDate(editInvoice?.due_date, todayIso),
        dispatch_date: toIsoDate(editInvoice?.dispatch_date || editInvoice?.issue_date, todayIso),
        deduct_inventory: editInvoice ? editInvoice.deduct_inventory !== false : true,
        warehouse_id: editInvoice?.warehouse_id ? String(editInvoice.warehouse_id) : '',
        currency: (editInvoice?.currency === 'VES' ? 'VES' : 'USD') as 'USD' | 'VES',
        exchange_rate: Number(editInvoice?.exchange_rate || 0),
        apply_igtf: Boolean(editInvoice?.apply_igtf),
        igtf_base_amount:
            editInvoice?.apply_igtf && Number(editInvoice?.igtf_base_amount || 0) > 0
                ? String(editInvoice.igtf_base_amount)
                : '',
        concept: editInvoice?.concept || editInvoice?.service_reference_data?.responsible || '',
        notes: editInvoice?.notes || '',
    }));

    const [lines, setLines] = useState<InvoiceLine[]>(() => {
        if (editInvoice?.items && editInvoice.items.length > 0) {
            return editInvoice.items.map((it: any) => ({
                id: String(it.id || Math.random().toString(36).slice(2, 10)),
                item_type: it.item_type === 'product' && it.product_id ? 'product' : 'service',
                product_id: it.product_id ?? null,
                description: it.description || '',
                quantity: Number(it.quantity ?? 1),
                unit_price: Number(it.unit_price ?? 0),
                tax_percentage: toTaxPct(it.tax_percentage),
            }));
        }
        return [
            {
                id: Math.random().toString(36).slice(2, 10),
                item_type: 'service',
                product_id: null,
                description: '',
                quantity: 1,
                unit_price: 0,
                tax_percentage: 16,
            },
        ];
    });

    useEffect(() => {
        const init = async () => {
            try {
                const [custRes, prodRes, whRes, rateRes, corrRes] = await Promise.all([
                    inventoryApi.getCustomers({ only_active: !isEdit, include_kpis: true }),
                    inventoryApi.getProducts({ limit: 2000 }),
                    inventoryApi.getWarehouses(),
                    inventoryApi.getLatestRate().catch(() => ({ data: { rate_value: 0 } })),
                    inventoryApi.getReceivablesCorrelatives().catch(() => ({ data: null })),
                ]);
                setCustomers(custRes.data || []);
                setProducts(prodRes.data || []);
                const activeWh = (whRes.data || []).filter((w: any) => w.is_active !== false);
                setWarehouses(activeWh);
                const latestRate = Number(rateRes.data?.rate_value || 0);
                setCorrelatives(corrRes.data);

                if (!isEdit) {
                    setFormData((prev) => ({
                        ...prev,
                        exchange_rate: latestRate > 0 ? latestRate : prev.exchange_rate,
                        warehouse_id: activeWh[0]?.id ? String(activeWh[0].id) : '',
                    }));
                }
            } catch (err) {
                toast.error('Error al cargar catálogos de facturación');
            }
        };
        init();
    }, [isEdit]);

    const selectedCustomer = useMemo(
        () => customers.find((c) => String(c.id) === String(formData.customer_id)) || null,
        [customers, formData.customer_id]
    );

    // When customer changes, apply their credit_days & preferred_currency
    const handleSelectCustomer = (customerId: string) => {
        const cust = customers.find((c) => String(c.id) === customerId);
        setFormData((prev) => {
            const nextDue = cust ? addDaysIso(prev.issue_date, Number(cust.credit_days || 0)) : prev.issue_date;
            return {
                ...prev,
                customer_id: customerId,
                due_date: nextDue,
                currency: cust?.preferred_currency === 'VES' ? 'VES' : 'USD',
            };
        });
    };

    // Recompute due_date when issue_date changes and customer is selected
    const handleIssueDateChange = (nextIssue: string) => {
        const days = selectedCustomer ? Number(selectedCustomer.credit_days || 0) : 0;
        setFormData((prev) => ({
            ...prev,
            issue_date: nextIssue,
            due_date: addDaysIso(nextIssue, days),
            dispatch_date: nextIssue,
        }));
    };

    // Live fiscal calculations
    const totals = useMemo(() => {
        let exempt = 0;
        let base16 = 0;
        let base8 = 0;
        let iva = 0;
        for (const l of lines) {
            const sub = Math.max(0, (Number(l.quantity) || 0) * (Number(l.unit_price) || 0));
            const tax = sub * ((Number(l.tax_percentage) || 0) / 100);
            if (l.tax_percentage === 0) exempt += sub;
            else if (l.tax_percentage === 8) base8 += sub;
            else base16 += sub;
            iva += tax;
        }
        const subTaxable = base16 + base8;
        const subPlusIva = exempt + subTaxable + iva;
        const customIgtfBase = formData.igtf_base_amount !== '' ? parseFloat(formData.igtf_base_amount) : NaN;
        const igtfBase = formData.apply_igtf ? (!isNaN(customIgtfBase) && customIgtfBase > 0 ? customIgtfBase : subPlusIva) : 0;
        const igtf = formData.apply_igtf ? igtfBase * 0.03 : 0;
        const total = subPlusIva + igtf;
        const rate = Number(formData.exchange_rate || 0);
        const totalUsd = formData.currency === 'USD' ? total : rate > 0 ? total / rate : 0;
        const totalVes = formData.currency === 'VES' ? total : rate > 0 ? total * rate : 0;

        const expIvaRet =
            selectedCustomer &&
            selectedCustomer.iva_condition !== 'Contribuyente Ordinario' &&
            Number(selectedCustomer.iva_retention_percentage || 0) > 0
                ? iva * (Number(selectedCustomer.iva_retention_percentage) / 100)
                : 0;
        const expIslrRet =
            selectedCustomer &&
            selectedCustomer.applies_islr_retention &&
            Number(selectedCustomer.islr_retention_percentage || 0) > 0
                ? (exempt + subTaxable) * (Number(selectedCustomer.islr_retention_percentage) / 100)
                : 0;

        return {
            exempt,
            base16,
            base8,
            subTaxable,
            iva,
            igtfBase,
            igtf,
            total,
            totalUsd,
            totalVes,
            expIvaRet,
            expIslrRet,
        };
    }, [lines, formData.apply_igtf, formData.igtf_base_amount, formData.currency, formData.exchange_rate, selectedCustomer]);

    const isCreditSale = Boolean(formData.due_date && formData.issue_date && formData.due_date > formData.issue_date);

    // Live credit check whenever customer, totalUsd, or credit condition changes
    useEffect(() => {
        if (!formData.customer_id || hasReceipts) {
            setCreditCheck(null);
            return;
        }
        const sameCustomerEdit = isEdit && String(editInvoice?.customer_id) === String(formData.customer_id);
        const amountToCheck = sameCustomerEdit
            ? Math.max(0, Number((totals.totalUsd - Number(editInvoice?.total_amount_usd || 0)).toFixed(2)))
            : Number(totals.totalUsd.toFixed(2));
        if (sameCustomerEdit && amountToCheck <= 0.009) {
            setCreditCheck(null);
            return;
        }
        let cancelled = false;
        const runCheck = async () => {
            setCheckingCredit(true);
            try {
                const res = await inventoryApi.checkCustomerCredit(
                    parseInt(formData.customer_id),
                    amountToCheck,
                    isCreditSale
                );
                if (!cancelled) setCreditCheck(res.data);
            } catch {
                if (!cancelled) setCreditCheck(null);
            } finally {
                if (!cancelled) setCheckingCredit(false);
            }
        };
        const t = setTimeout(runCheck, 250);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [formData.customer_id, totals.totalUsd, isCreditSale, isEdit, hasReceipts, editInvoice]);

    const addLine = (itemType: 'product' | 'service' = 'service') => {
        setLines((prev) => [
            ...prev,
            {
                id: Math.random().toString(36).slice(2, 10),
                item_type: itemType,
                product_id: null,
                description: '',
                quantity: 1,
                unit_price: 0,
                tax_percentage: 16,
            },
        ]);
    };

    const updateLine = (id: string, patch: Partial<InvoiceLine>) => {
        setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    };

    const handleProductSelect = (lineId: string, productIdStr: string) => {
        const prod = products.find((p) => String(p.id) === productIdStr);
        if (!prod) {
            updateLine(lineId, { product_id: null });
            return;
        }
        const rate = Number(formData.exchange_rate || 0);
        const basePriceUsd = Number(prod.selling_price || prod.cost_price || 0);
        const unitPrice = formData.currency === 'VES' && rate > 0 ? Number((basePriceUsd * rate).toFixed(2)) : basePriceUsd;
        updateLine(lineId, {
            product_id: prod.id,
            description: `${prod.name}${prod.sku ? ` [${prod.sku}]` : ''}`,
            unit_price: unitPrice,
            tax_percentage: prod.is_tax_exempt ? 0 : 16,
        });
    };

    const removeLine = (id: string) => {
        if (lines.length === 1) return;
        setLines((prev) => prev.filter((l) => l.id !== id));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.customer_id) {
            toast.error('Selecciona un cliente.');
            return;
        }
        if (creditCheck?.blocked) {
            toast.error('Venta a crédito bloqueada por la política del cliente.');
            return;
        }
        if (Number(formData.exchange_rate || 0) <= 0) {
            toast.error('Ingresa una Tasa BCV válida mayor a 0.');
            return;
        }
        const validLines = lines.filter((l) => l.description.trim() && Number(l.quantity) > 0);
        if (validLines.length === 0) {
            toast.error('Agrega al menos un producto o servicio válido.');
            return;
        }

        setLoading(true);
        try {
            const payload = {
                customer_id: parseInt(formData.customer_id),
                invoice_number: formData.invoice_number.trim() || null,
                issue_date: formData.issue_date,
                due_date: formData.due_date || formData.issue_date,
                dispatch_date: formData.dispatch_date || formData.issue_date,
                deduct_inventory: formData.deduct_inventory,
                warehouse_id: formData.warehouse_id ? parseInt(formData.warehouse_id) : null,
                currency: formData.currency,
                exchange_rate: Number(formData.exchange_rate),
                apply_igtf: formData.apply_igtf,
                igtf_base_amount:
                    formData.apply_igtf && formData.igtf_base_amount !== ''
                        ? Number(formData.igtf_base_amount)
                        : null,
                concept: formData.concept.trim() || null,
                notes: formData.notes.trim() || null,
                items: validLines.map((l) => ({
                    item_type: l.item_type,
                    product_id: l.item_type === 'product' ? l.product_id : null,
                    description: l.description.trim(),
                    quantity: Number(l.quantity),
                    unit_price: Number(l.unit_price),
                    tax_percentage: Number(l.tax_percentage),
                })),
            };
            const res = isEdit
                ? await inventoryApi.updateSalesInvoice(editInvoice.id, payload)
                : await inventoryApi.createSalesInvoice(payload);
            toast.success(
                isEdit
                    ? `Factura de Venta #${res.data.invoice_number} actualizada exitosamente.`
                    : `Factura de Venta #${res.data.invoice_number} emitida exitosamente.`
            );
            onSuccess(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || (isEdit ? 'Error al actualizar la factura de venta' : 'Error al emitir la factura de venta'));
        } finally {
            setLoading(false);
        }
    };

    const hasProductLines = lines.some((l) => l.item_type === 'product');

    return (
        <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="w-full h-full flex flex-col overflow-hidden">
                {/* Sticky Header */}
                <div className="px-6 md:px-8 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between bg-white dark:bg-gray-800 shrink-0 shadow-sm">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={onClose}
                            type="button"
                            className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-bold transition-all"
                        >
                            <ArrowLeft size={18} />
                            <span>Volver</span>
                        </button>
                        <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />
                        <div>
                            <h2 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                {isEdit ? `Editar Factura de Venta #${editInvoice.invoice_number}` : 'Nueva Factura de Venta'}
                            </h2>
                            <p className="text-xs text-gray-500">
                                {isEdit
                                    ? 'Ajusta datos, fechas, conceptos, tasa BCV o condiciones fiscales de la factura'
                                    : 'Emisión multimoneda USD/VES con control de crédito, Kardex automático e IGTF (3%)'}
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} type="button" className="p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                    <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                        <div className="max-w-6xl mx-auto space-y-6 pb-6">
                            {hasReceipts && (
                                <div className="p-4 rounded-2xl border bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-3">
                                    <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                                    <div className="text-xs space-y-0.5">
                                        <div className="font-black uppercase tracking-wider">
                                            Factura con cobros registrados (Edición limitada)
                                        </div>
                                        <div>
                                            Puedes editar el <strong>N° de Factura</strong>, el <strong>Concepto</strong>, las <strong>fechas</strong> y las <strong>observaciones</strong>. Para modificar cliente, ítems, moneda o montos, elimina primero los recibos de cobro asociados.
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Credit Policy Alert Banner */}
                            {creditCheck && creditCheck.warnings?.length > 0 && (
                                <div
                                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                        creditCheck.blocked
                                            ? 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
                                            : 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                                    }`}
                                >
                                    <div className="flex items-start gap-3">
                                        {creditCheck.blocked ? (
                                            <ShieldAlert size={22} className="text-red-600 shrink-0 mt-0.5" />
                                        ) : (
                                            <AlertTriangle size={22} className="text-amber-600 shrink-0 mt-0.5" />
                                        )}
                                        <div className="space-y-1 text-xs">
                                            <div className="font-black uppercase tracking-wider">
                                                {creditCheck.blocked
                                                    ? 'Venta a Crédito Bloqueada por Política del Cliente'
                                                    : 'Alerta de Control de Crédito'}
                                            </div>
                                            {creditCheck.warnings.map((w: string, i: number) => (
                                                <div key={i}>{w}</div>
                                            ))}
                                        </div>
                                    </div>
                                    {creditCheck.blocked && isCreditSale && (
                                        <button
                                            type="button"
                                            onClick={() => setFormData((p) => ({ ...p, due_date: p.issue_date }))}
                                            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shrink-0"
                                        >
                                            Cambiar a Contado
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* Header Card: Customer + Dates + Correlatives + Currency */}
                            <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-5">
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                    <div className="lg:col-span-2 space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase flex items-center gap-1.5">
                                            <Building2 size={14} className="text-primary" /> Cliente *
                                        </label>
                                        <select
                                            required
                                            disabled={hasReceipts}
                                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold dark:text-white outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                                            value={formData.customer_id}
                                            onChange={(e) => handleSelectCustomer(e.target.value)}
                                        >
                                            <option value="">Seleccionar Cliente...</option>
                                            {customers.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.legal_name} ({c.rif}) · {c.payment_condition}
                                                </option>
                                            ))}
                                        </select>
                                        {selectedCustomer && (
                                            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-gray-500">
                                                <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 font-bold text-gray-700 dark:text-gray-300">
                                                    {selectedCustomer.iva_condition}
                                                </span>
                                                <span>
                                                    Cupo Disp.:{' '}
                                                    <strong className="text-emerald-600">
                                                        ${Number(selectedCustomer.kpis?.available_credit_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                    </strong>
                                                </span>
                                                {Number(selectedCustomer.kpis?.credit_balance_usd || 0) > 0 && (
                                                    <span className="text-teal-600 font-bold">
                                                        Saldo a Favor: ${Number(selectedCustomer.kpis.credit_balance_usd).toFixed(2)}
                                                    </span>
                                                )}
                                                {checkingCredit && <Loader2 size={12} className="animate-spin text-primary" />}
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">
                                            Moneda & Tasa BCV Emisión *
                                        </label>
                                        <div className="flex gap-2">
                                            <select
                                                disabled={hasReceipts}
                                                className="w-28 px-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-black dark:text-white outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                                                value={formData.currency}
                                                onChange={(e) =>
                                                    setFormData({ ...formData, currency: e.target.value === 'VES' ? 'VES' : 'USD' })
                                                }
                                            >
                                                <option value="USD">USD ($)</option>
                                                <option value="VES">VES (Bs.)</option>
                                            </select>
                                            <div className="relative flex-1">
                                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-black text-blue-500">
                                                    BCV
                                                </span>
                                                <input
                                                    required
                                                    disabled={hasReceipts}
                                                    type="number"
                                                    step="0.0001"
                                                    min="0.01"
                                                    className="w-full pl-12 pr-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-mono font-bold dark:text-white outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                                                    value={formData.exchange_rate || ''}
                                                    onChange={(e) =>
                                                        setFormData({ ...formData, exchange_rate: parseFloat(e.target.value) || 0 })
                                                    }
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-gray-100 dark:border-gray-700">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase flex items-center gap-1">
                                            <Hash size={12} /> N° Factura
                                        </label>
                                        <input
                                            type="text"
                                            placeholder={isEdit ? editInvoice.invoice_number : (correlatives?.next_invoice_preview || 'Auto-correlativo')}
                                            className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-mono font-bold dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                            value={formData.invoice_number}
                                            onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
                                        />
                                        <p className="text-[10px] text-gray-400">
                                            {isEdit ? (
                                                <>Número actual: <strong>{editInvoice.invoice_number}</strong></>
                                            ) : (
                                                <>Dejar vacío para asignar: <strong>{correlatives?.next_invoice_preview || 'auto'}</strong></>
                                            )}
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase flex items-center gap-1">
                                            <Calendar size={12} /> Fecha Emisión *
                                        </label>
                                        <input
                                            required
                                            type="date"
                                            className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-semibold dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                            value={formData.issue_date}
                                            onChange={(e) => handleIssueDateChange(e.target.value)}
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase flex items-center gap-1">
                                            <Calendar size={12} /> Fecha Vencimiento *
                                        </label>
                                        <input
                                            required
                                            type="date"
                                            min={formData.issue_date}
                                            className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-semibold dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                            value={formData.due_date}
                                            onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                                        />
                                        <p className="text-[10px] text-gray-400">
                                            {isCreditSale ? 'Venta a Crédito' : 'Venta de Contado'}
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-1.5 pt-2 border-t border-gray-100 dark:border-gray-700">
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">
                                        Concepto (Visible en encabezado de Factura PDF)
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={250}
                                        placeholder="Ej: ARIADNA MARTINEZ / Solicitante, evento o referencia..."
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-semibold dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={formData.concept}
                                        onChange={(e) => setFormData({ ...formData, concept: e.target.value })}
                                    />
                                </div>

                                {/* Kardex Dispatch Options */}
                                {hasProductLines && (
                                    <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-900/15 border border-emerald-200/70 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-4">
                                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                disabled={hasReceipts}
                                                className="w-4 h-4 rounded text-primary disabled:opacity-60"
                                                checked={formData.deduct_inventory}
                                                onChange={(e) => setFormData({ ...formData, deduct_inventory: e.target.checked })}
                                            />
                                            <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                                                Descontar stock automáticamente del Kardex en la fecha efectiva de despacho
                                            </span>
                                        </label>
                                        {formData.deduct_inventory && (
                                            <div className="flex flex-wrap items-center gap-3">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-[11px] font-bold text-gray-600 dark:text-gray-300">Despacho:</span>
                                                    <input
                                                        type="date"
                                                        className="px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700 rounded-lg text-xs font-semibold dark:text-white"
                                                        value={formData.dispatch_date}
                                                        onChange={(e) => setFormData({ ...formData, dispatch_date: e.target.value })}
                                                    />
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Warehouse size={14} className="text-emerald-600" />
                                                    <select
                                                        className="px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700 rounded-lg text-xs font-semibold dark:text-white"
                                                        value={formData.warehouse_id}
                                                        onChange={(e) => setFormData({ ...formData, warehouse_id: e.target.value })}
                                                    >
                                                        <option value="">Almacén principal del producto</option>
                                                        {warehouses.map((w) => (
                                                            <option key={w.id} value={w.id}>
                                                                {w.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Items / Concepts Section */}
                            <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h3 className="text-sm font-black text-gray-800 dark:text-white uppercase tracking-wider">
                                            Conceptos / Ítems Facturados ({lines.length})
                                        </h3>
                                        <p className="text-xs text-gray-500">
                                            Agrega productos del inventario o servicios facturados con su condición de IVA (16%, 8% o Exento)
                                        </p>
                                    </div>
                                    {!hasReceipts && (
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => addLine('product')}
                                                className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 rounded-xl text-xs font-bold transition-all"
                                            >
                                                <Package size={14} /> + Producto Inventario
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => addLine('service')}
                                                className="flex items-center gap-1.5 px-3.5 py-2 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl text-xs font-bold transition-all"
                                            >
                                                <Briefcase size={14} /> + Servicio / Concepto
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    {lines.map((line) => {
                                        const lineTotal =
                                            (Number(line.quantity) || 0) *
                                            (Number(line.unit_price) || 0) *
                                            (1 + (Number(line.tax_percentage) || 0) / 100);
                                        return (
                                            <div
                                                key={line.id}
                                                className="p-3.5 bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700 rounded-2xl grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                                            >
                                                <div className="md:col-span-2">
                                                    <select
                                                        disabled={hasReceipts}
                                                        className="w-full px-2.5 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white outline-none disabled:opacity-60"
                                                        value={line.item_type}
                                                        onChange={(e) =>
                                                            updateLine(line.id, {
                                                                item_type: e.target.value === 'product' ? 'product' : 'service',
                                                                product_id: null,
                                                            })
                                                        }
                                                    >
                                                        <option value="service">Servicio</option>
                                                        <option value="product">Producto</option>
                                                    </select>
                                                </div>

                                                <div className="md:col-span-4 space-y-1.5">
                                                    {line.item_type === 'product' ? (
                                                        <select
                                                            disabled={hasReceipts}
                                                            className="w-full px-3 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-semibold dark:text-white outline-none disabled:opacity-60"
                                                            value={line.product_id ?? ''}
                                                            onChange={(e) => handleProductSelect(line.id, e.target.value)}
                                                        >
                                                            <option value="">Seleccionar producto del inventario...</option>
                                                            {products.map((p) => (
                                                                <option key={p.id} value={p.id}>
                                                                    {p.name} [{p.sku}] · Stock: {Number(p.current_stock ?? 0)}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            required
                                                            disabled={hasReceipts}
                                                            placeholder="Descripción del servicio o concepto..."
                                                            className="w-full px-3 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-medium dark:text-white outline-none disabled:opacity-60"
                                                            value={line.description}
                                                            onChange={(e) => updateLine(line.id, { description: e.target.value })}
                                                        />
                                                    )}
                                                </div>

                                                <div className="md:col-span-1">
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0.01"
                                                        disabled={hasReceipts}
                                                        placeholder="Cant."
                                                        className="w-full px-2.5 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-right dark:text-white outline-none disabled:opacity-60"
                                                        value={line.quantity}
                                                        onChange={(e) =>
                                                            updateLine(line.id, { quantity: parseFloat(e.target.value) || 0 })
                                                        }
                                                    />
                                                </div>

                                                <div className="md:col-span-2">
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        disabled={hasReceipts}
                                                        placeholder="Precio Unit."
                                                        className="w-full px-2.5 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-right dark:text-white outline-none disabled:opacity-60"
                                                        value={line.unit_price}
                                                        onChange={(e) =>
                                                            updateLine(line.id, { unit_price: parseFloat(e.target.value) || 0 })
                                                        }
                                                    />
                                                </div>

                                                <div className="md:col-span-1">
                                                    <select
                                                        disabled={hasReceipts}
                                                        className="w-full px-2 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white outline-none disabled:opacity-60"
                                                        value={line.tax_percentage}
                                                        onChange={(e) =>
                                                            updateLine(line.id, {
                                                                tax_percentage: Number(e.target.value) as 16 | 8 | 0,
                                                            })
                                                        }
                                                    >
                                                        <option value={16}>16%</option>
                                                        <option value={8}>8%</option>
                                                        <option value={0}>Exento</option>
                                                    </select>
                                                </div>

                                                <div className="md:col-span-2 flex items-center justify-end gap-2">
                                                    <span className="font-mono text-xs font-black text-gray-900 dark:text-white">
                                                        {fmtDoc(lineTotal, formData.currency)}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={hasReceipts || lines.length === 1}
                                                        onClick={() => removeLine(line.id)}
                                                        className="p-1.5 text-gray-400 hover:text-red-500 disabled:opacity-30"
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Bottom Grid: IGTF 3% + Notes | Fiscal Totals Summary */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-4">
                                    {/* IGTF 3% Switch */}
                                    <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800 space-y-3">
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 flex items-center justify-center">
                                                    <Percent size={18} />
                                                </div>
                                                <div>
                                                    <div className="text-xs font-black text-indigo-900 dark:text-indigo-200 uppercase">
                                                        IGTF (3%) — Divisas / Fuera de Banca Nacional
                                                    </div>
                                                    <div className="text-[11px] text-indigo-600 dark:text-indigo-300">
                                                        Activar si el pago se recibe en divisas en efectivo o plataformas externas
                                                    </div>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                disabled={hasReceipts}
                                                onClick={() => setFormData((p) => ({ ...p, apply_igtf: !p.apply_igtf }))}
                                                className={`w-12 h-6 rounded-full transition-all relative shrink-0 disabled:opacity-50 ${
                                                    formData.apply_igtf ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'
                                                }`}
                                            >
                                                <div
                                                    className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${
                                                        formData.apply_igtf ? 'translate-x-6' : 'translate-x-0'
                                                    }`}
                                                />
                                            </button>
                                        </div>

                                        {formData.apply_igtf && (
                                            <div className="flex items-center justify-between gap-3 pt-2 border-t border-indigo-200/60 dark:border-indigo-800">
                                                <label className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
                                                    Base imponible IGTF (vacío = total factura):
                                                </label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    placeholder={totals.igtfBase.toFixed(2)}
                                                    className="w-36 px-3 py-1.5 bg-white dark:bg-gray-800 border border-indigo-200 dark:border-indigo-700 rounded-lg text-xs font-bold text-right dark:text-white"
                                                    value={formData.igtf_base_amount}
                                                    onChange={(e) => setFormData({ ...formData, igtf_base_amount: e.target.value })}
                                                />
                                            </div>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">
                                            Observaciones / Condiciones
                                        </label>
                                        <textarea
                                            rows={3}
                                            placeholder="Notas visibles en la factura de venta PDF..."
                                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                            value={formData.notes}
                                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                        />
                                    </div>
                                </div>

                                {/* Fiscal Summary Card */}
                                <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-3">
                                    <h3 className="text-xs font-black uppercase tracking-widest text-gray-400">
                                        Resumen Fiscal de Venta ({formData.currency})
                                    </h3>
                                    <div className="space-y-2 text-sm">
                                        <div className="flex justify-between text-gray-600 dark:text-gray-300">
                                            <span>Monto Exento (0%):</span>
                                            <span className="font-mono font-bold">{fmtDoc(totals.exempt, formData.currency)}</span>
                                        </div>
                                        <div className="flex justify-between text-gray-600 dark:text-gray-300">
                                            <span>Base Imponible (16%):</span>
                                            <span className="font-mono font-bold">{fmtDoc(totals.base16, formData.currency)}</span>
                                        </div>
                                        {totals.base8 > 0 && (
                                            <div className="flex justify-between text-gray-600 dark:text-gray-300">
                                                <span>Base Imponible (8%):</span>
                                                <span className="font-mono font-bold">{fmtDoc(totals.base8, formData.currency)}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between text-gray-600 dark:text-gray-300">
                                            <span>IVA:</span>
                                            <span className="font-mono font-bold">{fmtDoc(totals.iva, formData.currency)}</span>
                                        </div>
                                        {formData.apply_igtf && (
                                            <div className="flex justify-between text-indigo-600 dark:text-indigo-400 font-semibold">
                                                <span>IGTF (3%):</span>
                                                <span className="font-mono font-bold">{fmtDoc(totals.igtf, formData.currency)}</span>
                                            </div>
                                        )}
                                        <div className="pt-3 border-t border-gray-200 dark:border-gray-700 flex justify-between items-baseline">
                                            <span className="text-base font-black text-gray-900 dark:text-white">TOTAL FACTURA:</span>
                                            <span className="text-2xl font-black text-primary font-mono">
                                                {fmtDoc(totals.total, formData.currency)}
                                            </span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 flex items-center justify-between text-xs">
                                            <span className="font-bold text-blue-800 dark:text-blue-300">
                                                Equivalente BCV ({Number(formData.exchange_rate || 0).toFixed(4)}):
                                            </span>
                                            <span className="font-mono font-black text-blue-700 dark:text-blue-300">
                                                {formData.currency === 'USD'
                                                    ? fmtDoc(totals.totalVes, 'VES')
                                                    : fmtDoc(totals.totalUsd, 'USD')}
                                            </span>
                                        </div>
                                        {(totals.expIvaRet > 0 || totals.expIslrRet > 0) && (
                                            <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-100 dark:border-purple-800 text-[11px] text-purple-800 dark:text-purple-200 space-y-0.5">
                                                <div className="font-black uppercase">Retenciones Esperadas del Cliente (al cobrar):</div>
                                                <div className="flex justify-between">
                                                    <span>Ret. IVA ({selectedCustomer?.iva_retention_percentage}%):</span>
                                                    <strong className="font-mono">{fmtDoc(totals.expIvaRet, formData.currency)}</strong>
                                                </div>
                                                {totals.expIslrRet > 0 && (
                                                    <div className="flex justify-between">
                                                        <span>Ret. ISLR ({selectedCustomer?.islr_retention_percentage}%):</span>
                                                        <strong className="font-mono">{fmtDoc(totals.expIslrRet, formData.currency)}</strong>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Sticky Footer */}
                    <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0">
                        <div className="max-w-6xl mx-auto flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-6 py-3 text-sm font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={loading || Boolean(creditCheck?.blocked)}
                                className="bg-primary hover:bg-primary-hover text-white px-8 py-3 rounded-xl flex items-center gap-2 shadow-lg shadow-primary/20 transition-all active:scale-95 text-sm font-black uppercase tracking-widest disabled:opacity-50"
                            >
                                {loading ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                                {isEdit ? 'Guardar Cambios' : 'Emitir Factura de Venta'}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
