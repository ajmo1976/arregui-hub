import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
    X,
    Wallet,
    Landmark,
    ShieldCheck,
    Upload,
    Loader2,
    CheckCircle2,
    Sparkles,
    AlertTriangle,
    Paperclip,
    TrendingUp,
    TrendingDown,
    Layers,
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface BatchCollectionModalProps {
    invoices: any[];
    latestBcvRate: number;
    banks: any[];
    paymentMethods: any[];
    onClose: () => void;
    onSuccess: (batch: any) => void;
}

interface RowApplication {
    invoice_id: number;
    invoice_number: string;
    issue_date: string;
    currency: 'USD' | 'VES';
    exchange_rate: number;
    total_amount: number;
    tax_amount: number;
    base_for_islr: number;
    balance_before: number;
    iva_retention_pct: number;
    iva_retention_amount: number;
    iva_retention_number: string;
    iva_retention_proof_url: string;
    islr_retention_pct: number;
    islr_retention_amount: number;
    amount_applied: number;
    manually_edited_amount: boolean;
}

const fmtUsd = (v: number) =>
    `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDoc = (v: number, cur: string) => (cur === 'VES' ? fmtBs(v) : fmtUsd(v));

const formatDateOnly = (iso?: string) => {
    if (!iso) return '---';
    const parts = String(iso).split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return iso;
};

const DEFAULT_DEST_ACCOUNTS = [
    'Banesco (Empresa)',
    'Mercantil (Empresa)',
    'BBVA Provincial (Empresa)',
    'Bancamiga (Empresa)',
    'Banco de Venezuela (Empresa)',
    'Zelle Corporativo',
    'Banesco Panamá',
    'Caja Principal USD (Efectivo)',
    'Caja Chica Bs. (Efectivo)',
];

const DEFAULT_METHODS = [
    'Transferencia',
    'Pago Móvil',
    'Zelle',
    'Efectivo',
    'Efectivo USD',
    'Efectivo Bs.',
    'Binance / USDT',
];

export default function BatchCollectionModal({
    invoices,
    latestBcvRate,
    banks,
    paymentMethods,
    onClose,
    onSuccess,
}: BatchCollectionModalProps) {
    const todayIso = new Date().toISOString().split('T')[0];
    const firstInv = invoices[0];
    const customerId = firstInv?.customer_id;
    const customerName = firstInv?.customer_name || 'Cliente';
    const customerRif = firstInv?.customer_rif || '';
    const customerCreditAvailUsd = Number(firstInv?.customer_credit_balance_usd || 0);
    const customerCreditAvailVes = Number(firstInv?.customer_credit_balance_ves || 0);
    const defaultPayRate = Number(latestBcvRate || firstInv?.exchange_rate || 1);

    const proofInputRef = useRef<HTMLInputElement | null>(null);
    const [saving, setSaving] = useState(false);
    const [uploadingProof, setUploadingProof] = useState(false);
    const [uploadingIvaForId, setUploadingIvaForId] = useState<number | null>(null);

    const bankOptions = useMemo(() => {
        const names = (banks || []).map((b: any) => b.name).filter(Boolean);
        return names.length > 0 ? names : DEFAULT_DEST_ACCOUNTS;
    }, [banks]);

    const methodOptions = useMemo(() => {
        const names = (paymentMethods || []).map((m: any) => m.name).filter(Boolean);
        const merged = Array.from(new Set(['Transferencia', 'Pago Móvil', 'Zelle', 'Efectivo', ...names]));
        return merged.length > 0 ? merged : DEFAULT_METHODS;
    }, [paymentMethods]);

    const [form, setForm] = useState({
        payment_date: todayIso,
        destination_account: bankOptions[0] || DEFAULT_DEST_ACCOUNTS[0],
        payment_method: 'Transferencia',
        reference_number: '',
        payment_currency: 'VES' as 'VES' | 'USD',
        exchange_rate: defaultPayRate,
        amount_received: 0,
        credit_balance_used: 0,
        treat_rate_diff_as_exchange_diff: true,
        proof_image_url: '',
        observations: '',
    });

    const [rows, setRows] = useState<RowApplication[]>(() =>
        invoices.map((inv) => {
            const cur: 'USD' | 'VES' = inv.currency === 'VES' ? 'VES' : 'USD';
            const bal = Number(inv.balance_due || 0);
            const taxAmt = Number(inv.tax_amount || 0);
            const baseIslr = Number(inv.subtotal_exempt || 0) + Number(inv.subtotal_taxable || 0);
            const remExpIva = Math.max(0, Number(inv.expected_iva_retention || 0) - Number(inv.iva_retained || 0));
            const remExpIslr = Math.max(0, Number(inv.expected_islr_retention || 0) - Number(inv.islr_retained || 0));
            const ivaAmt = Math.min(bal, Number(remExpIva.toFixed(2)));
            const islrAmt = Math.min(Math.max(0, bal - ivaAmt), Number(remExpIslr.toFixed(2)));
            const netApplied = Number(Math.max(0, bal - ivaAmt - islrAmt).toFixed(2));
            return {
                invoice_id: inv.id,
                invoice_number: inv.invoice_number,
                issue_date: inv.issue_date,
                currency: cur,
                exchange_rate: Number(inv.exchange_rate || defaultPayRate || 1),
                total_amount: Number(inv.total_amount || 0),
                tax_amount: taxAmt,
                base_for_islr: baseIslr,
                balance_before: bal,
                iva_retention_pct: ivaAmt > 0 ? Number(inv.customer_iva_retention_pct || 0) : 0,
                iva_retention_amount: ivaAmt,
                iva_retention_number: '',
                iva_retention_proof_url: '',
                islr_retention_pct: islrAmt > 0 ? Number(inv.customer_islr_pct || 0) : 0,
                islr_retention_amount: islrAmt,
                amount_applied: netApplied,
                manually_edited_amount: false,
            };
        })
    );

    const [bankAmountManuallyEdited, setBankAmountManuallyEdited] = useState(false);

    // Live summary calculations
    const summary = useMemo(() => {
        const payRate = Number(form.exchange_rate || 0) || defaultPayRate || 1;
        let totalAppliedUsd = 0;
        let totalAppliedVesAtPay = 0;
        let totalDiffVes = 0;
        let totalIvaRetUsd = 0;
        let totalIslrRetUsd = 0;

        for (const r of rows) {
            const amt = Math.max(0, Number(r.amount_applied || 0));
            const iva = Math.max(0, Number(r.iva_retention_amount || 0));
            const islr = Math.max(0, Number(r.islr_retention_amount || 0));

            if (r.currency === 'USD') {
                const vesAtPay = amt * payRate;
                const vesAtIssue = amt * r.exchange_rate;
                totalAppliedUsd += amt;
                totalAppliedVesAtPay += vesAtPay;
                totalDiffVes += vesAtPay - vesAtIssue;
                totalIvaRetUsd += iva;
                totalIslrRetUsd += islr;
            } else {
                const issueRate = r.exchange_rate > 0 ? r.exchange_rate : payRate;
                if (form.treat_rate_diff_as_exchange_diff && Math.abs(payRate - issueRate) > 0.0001) {
                    const usdVal = amt / issueRate;
                    const vesAtPay = usdVal * payRate;
                    totalAppliedUsd += usdVal;
                    totalAppliedVesAtPay += vesAtPay;
                    totalDiffVes += vesAtPay - amt;
                } else {
                    totalAppliedVesAtPay += amt;
                    totalAppliedUsd += amt / payRate;
                }
                totalIvaRetUsd += iva / payRate;
                totalIslrRetUsd += islr / payRate;
            }
        }

        const amtBank = Math.max(0, Number(form.amount_received || 0));
        const creditUsed = Math.max(0, Number(form.credit_balance_used || 0));
        const bankVes = form.payment_currency === 'VES' ? amtBank : amtBank * payRate;
        const bankUsd = form.payment_currency === 'USD' ? amtBank : amtBank / payRate;
        const creditVes = form.payment_currency === 'VES' ? creditUsed : creditUsed * payRate;
        const creditUsd = form.payment_currency === 'USD' ? creditUsed : creditUsed / payRate;

        const totalAvailVes = bankVes + creditVes;
        const totalAvailUsd = bankUsd + creditUsd;

        const suggestedBankVes = Math.max(0, totalAppliedVesAtPay - creditVes);
        const suggestedBankUsd = Math.max(0, totalAppliedUsd - creditUsd);
        const suggestedBank = form.payment_currency === 'VES' ? suggestedBankVes : suggestedBankUsd;

        const tolVes = Math.max(1.5, 0.05 * payRate);
        const diffAvailVes = totalAvailVes - totalAppliedVesAtPay;
        const diffAvailUsd = diffAvailVes / payRate;

        let balanceState: 'exact' | 'overpayment' | 'shortfall' = 'exact';
        if (totalAppliedVesAtPay > 0 && diffAvailVes < -tolVes) {
            balanceState = 'shortfall';
        } else if (diffAvailVes > tolVes) {
            balanceState = 'overpayment';
        }

        return {
            payRate,
            totalAppliedUsd,
            totalAppliedVesAtPay,
            totalDiffVes,
            totalIvaRetUsd,
            totalIslrRetUsd,
            bankVes,
            bankUsd,
            totalAvailVes,
            totalAvailUsd,
            suggestedBank,
            diffAvailVes,
            diffAvailUsd,
            balanceState,
        };
    }, [rows, form.exchange_rate, form.amount_received, form.credit_balance_used, form.payment_currency, form.treat_rate_diff_as_exchange_diff, defaultPayRate]);

    // Auto-sync suggested bank amount while user hasn't manually overridden it
    useEffect(() => {
        if (!bankAmountManuallyEdited) {
            setForm((prev) => ({
                ...prev,
                amount_received: Number(summary.suggestedBank.toFixed(2)),
            }));
        }
    }, [summary.suggestedBank, bankAmountManuallyEdited]);

    const updateRow = (invoiceId: number, updater: (r: RowApplication) => RowApplication) => {
        setRows((prev) => prev.map((r) => (r.invoice_id === invoiceId ? updater(r) : r)));
    };

    const applyQuickIva = (invoiceId: number, pct: 0 | 75 | 100) => {
        updateRow(invoiceId, (r) => {
            const newIva = pct === 0 ? 0 : Number(Math.min(r.balance_before, r.tax_amount * (pct / 100)).toFixed(2));
            const maxNet = Number(Math.max(0, r.balance_before - newIva - r.islr_retention_amount).toFixed(2));
            return {
                ...r,
                iva_retention_pct: pct,
                iva_retention_amount: newIva,
                amount_applied: r.manually_edited_amount ? Math.min(r.amount_applied, maxNet) : maxNet,
            };
        });
    };

    const applyQuickIslr = (invoiceId: number, pct: number) => {
        updateRow(invoiceId, (r) => {
            const newIslr = pct === 0 ? 0 : Number(Math.min(Math.max(0, r.balance_before - r.iva_retention_amount), r.base_for_islr * (pct / 100)).toFixed(2));
            const maxNet = Number(Math.max(0, r.balance_before - r.iva_retention_amount - newIslr).toFixed(2));
            return {
                ...r,
                islr_retention_pct: pct,
                islr_retention_amount: newIslr,
                amount_applied: r.manually_edited_amount ? Math.min(r.amount_applied, maxNet) : maxNet,
            };
        });
    };

    const handleUploadBankProof = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setUploadingProof(true);
        try {
            const fd = new FormData();
            Array.from(files).slice(0, 5).forEach((f) => fd.append('files', f));
            fd.append('prefix', 'uploads/receivables/payments');
            const res = await inventoryApi.uploadReceivablesAttachment(fd);
            setForm((prev) => ({ ...prev, proof_image_url: res.data.url }));
            toast.success('Capture bancario cargado correctamente.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir el capture bancario');
        } finally {
            setUploadingProof(false);
        }
    };

    const handleUploadIvaProof = async (invoiceId: number, files: FileList | null) => {
        if (!files || files.length === 0) return;
        setUploadingIvaForId(invoiceId);
        try {
            const fd = new FormData();
            Array.from(files).slice(0, 5).forEach((f) => fd.append('files', f));
            fd.append('prefix', 'uploads/receivables/retentions');
            const res = await inventoryApi.uploadReceivablesAttachment(fd);
            updateRow(invoiceId, (r) => ({ ...r, iva_retention_proof_url: res.data.url }));
            toast.success('Comprobante de Retención IVA adjuntado.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir comprobante de retención');
        } finally {
            setUploadingIvaForId(null);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (Number(form.exchange_rate || 0) <= 0) {
            toast.error('Ingresa una Tasa BCV válida mayor a 0.');
            return;
        }
        // Validate 14-digit SENIAT numbers on rows with IVA retention > 0
        for (const r of rows) {
            if (Number(r.iva_retention_amount || 0) > 0) {
                const digits = (r.iva_retention_number || '').replace(/\D/g, '');
                if (digits.length !== 14) {
                    toast.error(
                        `Factura #${r.invoice_number}: el N° Comprobante SENIAT es obligatorio y debe tener exactamente 14 dígitos.`
                    );
                    return;
                }
            }
        }
        if (summary.balanceState === 'shortfall') {
            toast.error('El monto recibido en banco es menor a la suma de abonos netos aplicados. Ajusta los montos antes de continuar.');
            return;
        }

        setSaving(true);
        try {
            const payload = {
                customer_id: customerId,
                payment_date: form.payment_date,
                destination_account: form.destination_account,
                payment_method: form.payment_method,
                reference_number: form.reference_number.trim() || null,
                payment_currency: form.payment_currency,
                exchange_rate: Number(form.exchange_rate),
                amount_received: Number(form.amount_received || 0),
                credit_balance_used: Number(form.credit_balance_used || 0),
                treat_rate_diff_as_exchange_diff: form.treat_rate_diff_as_exchange_diff,
                proof_image_url: form.proof_image_url || null,
                observations: form.observations.trim() || null,
                applications: rows.map((r) => ({
                    invoice_id: r.invoice_id,
                    amount_applied: Number(r.amount_applied || 0),
                    iva_retention_amount: Number(r.iva_retention_amount || 0),
                    iva_retention_pct: Number(r.iva_retention_pct || 0),
                    iva_retention_number: r.iva_retention_amount > 0 ? r.iva_retention_number.replace(/\D/g, '') : null,
                    iva_retention_proof_url: r.iva_retention_proof_url || null,
                    islr_retention_amount: Number(r.islr_retention_amount || 0),
                    islr_retention_pct: Number(r.islr_retention_pct || 0),
                })),
            };
            const res = await inventoryApi.createSalesReceiptBatch(payload);
            toast.success(
                `Recibo Consolidado ${res.data.receipt_number} registrado (${rows.length} factura${rows.length > 1 ? 's' : ''}).`
            );
            onSuccess(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al registrar el cobro consolidado');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-[90] flex items-center justify-center p-3 md:p-5 overflow-y-auto">
            <form
                onSubmit={handleSubmit}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-gray-200 dark:border-gray-700 animate-in fade-in zoom-in-95 duration-200"
            >
                {/* Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                            <Layers size={22} />
                        </div>
                        <div>
                            <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                                Registrar Cobro Múltiple
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-white/20">
                                    {rows.length} {rows.length === 1 ? 'factura' : 'facturas'}
                                </span>
                            </h2>
                            <p className="text-xs text-emerald-100">
                                {customerName} ({customerRif}) · Un recibo maestro consolidado aplicado a múltiples facturas
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl hover:bg-white/15 transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-5 md:p-6 space-y-5 bg-gray-50/70 dark:bg-gray-950/40">
                    {/* BLOQUE 1: Datos Únicos de la Transacción Bancaria */}
                    <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-200/80 dark:border-gray-700 shadow-sm space-y-4">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <h3 className="text-xs font-black uppercase tracking-wider text-gray-600 dark:text-gray-300 flex items-center gap-2">
                                <Landmark size={15} className="text-emerald-600" />
                                1. Datos Únicos de la Transacción Bancaria
                            </h3>
                            <span className="text-[11px] text-gray-400">
                                Comprobante y referencia compartidos por todo el lote
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">Fecha de Cobro *</label>
                                <input
                                    required
                                    type="date"
                                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={form.payment_date}
                                    onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">Banco / Caja Destino *</label>
                                <select
                                    required
                                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={form.destination_account}
                                    onChange={(e) => setForm({ ...form, destination_account: e.target.value })}
                                >
                                    {bankOptions.map((b: string) => (
                                        <option key={b} value={b}>{b}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">Método de Pago *</label>
                                <select
                                    required
                                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={form.payment_method}
                                    onChange={(e) => {
                                        const m = e.target.value;
                                        const isUsdMethod = /zelle|usd|binance|usdt|panam/i.test(m);
                                        setForm((p) => ({
                                            ...p,
                                            payment_method: m,
                                            payment_currency: isUsdMethod ? 'USD' : p.payment_currency,
                                        }));
                                    }}
                                >
                                    {methodOptions.map((m: string) => (
                                        <option key={m} value={m}>{m}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">N° de Referencia Única</label>
                                <input
                                    type="text"
                                    placeholder="Ej: 0048291042"
                                    className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={form.reference_number}
                                    onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">Moneda del Pago & Tasa BCV *</label>
                                <div className="flex gap-1.5">
                                    <select
                                        className="w-24 px-2 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white outline-none"
                                        value={form.payment_currency}
                                        onChange={(e) => {
                                            setBankAmountManuallyEdited(false);
                                            setForm({ ...form, payment_currency: e.target.value === 'USD' ? 'USD' : 'VES' });
                                        }}
                                    >
                                        <option value="VES">Bs.</option>
                                        <option value="USD">USD</option>
                                    </select>
                                    <input
                                        required
                                        type="number"
                                        step="0.0001"
                                        min="0.01"
                                        className="flex-1 px-3 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                        value={form.exchange_rate || ''}
                                        onChange={(e) => setForm({ ...form, exchange_rate: parseFloat(e.target.value) || 0 })}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1 lg:col-span-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">
                                        Monto Total Recibido en Banco ({form.payment_currency}) *
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setBankAmountManuallyEdited(false);
                                            setForm((p) => ({
                                                ...p,
                                                amount_received: Number(summary.suggestedBank.toFixed(2)),
                                            }));
                                        }}
                                        className="text-[10px] font-black text-emerald-600 hover:underline"
                                    >
                                        Igualar al Neto ({fmtDoc(summary.suggestedBank, form.payment_currency)})
                                    </button>
                                </div>
                                <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    className="w-full px-3.5 py-2.5 bg-emerald-50/60 dark:bg-emerald-900/20 border border-emerald-300 dark:border-emerald-700 rounded-xl text-sm font-mono font-black text-emerald-900 dark:text-emerald-200 outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={form.amount_received}
                                    onChange={(e) => {
                                        setBankAmountManuallyEdited(true);
                                        setForm({ ...form, amount_received: parseFloat(e.target.value) || 0 });
                                    }}
                                />
                                <p className="text-[10px] text-gray-400 font-mono">
                                    Equivalente: {form.payment_currency === 'VES' ? fmtUsd(summary.bankUsd) : fmtBs(summary.bankVes)}
                                </p>
                            </div>

                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase">Capture / Comprobante Bancario</label>
                                <input
                                    ref={proofInputRef}
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="hidden"
                                    onChange={(e) => handleUploadBankProof(e.target.files)}
                                />
                                <button
                                    type="button"
                                    disabled={uploadingProof}
                                    onClick={() => proofInputRef.current?.click()}
                                    className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                                        form.proof_image_url
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-700 dark:text-emerald-300'
                                            : 'bg-gray-50 hover:bg-gray-100 border-dashed border-gray-300 text-gray-600 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-300'
                                    }`}
                                >
                                    {uploadingProof ? (
                                        <Loader2 size={14} className="animate-spin" />
                                    ) : form.proof_image_url ? (
                                        <CheckCircle2 size={14} />
                                    ) : (
                                        <Upload size={14} />
                                    )}
                                    {form.proof_image_url ? 'Capture Cargado' : 'Subir Capture / PDF'}
                                </button>
                                <p className="text-[10px] text-gray-400">
                                    Se anexará automáticamente en la pág. 2 del Recibo PDF
                                </p>
                            </div>
                        </div>

                        {customerCreditAvailUsd > 0.009 && (
                            <div className="p-3 rounded-xl bg-teal-50/70 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-xs text-teal-800 dark:text-teal-200">
                                    <Sparkles size={15} className="text-teal-600" />
                                    <span>
                                        Saldo a Favor disponible del cliente:{' '}
                                        <strong>
                                            {fmtUsd(customerCreditAvailUsd)} / {fmtBs(customerCreditAvailVes || customerCreditAvailUsd * summary.payRate)}
                                        </strong>
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                                        Aplicar anticipo ({form.payment_currency}):
                                    </span>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        className="w-28 px-2.5 py-1.5 bg-white dark:bg-gray-900 border border-teal-300 dark:border-teal-700 rounded-lg text-xs font-mono font-bold text-right dark:text-white"
                                        value={form.credit_balance_used || ''}
                                        onChange={(e) => setForm({ ...form, credit_balance_used: parseFloat(e.target.value) || 0 })}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* BLOQUE 2: Tabla Interactiva de Facturas Seleccionadas */}
                    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200/80 dark:border-gray-700 shadow-sm overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between flex-wrap gap-2">
                            <h3 className="text-xs font-black uppercase tracking-wider text-gray-700 dark:text-gray-200 flex items-center gap-2">
                                <ShieldCheck size={15} className="text-purple-600" />
                                2. Detalle de Aplicación por Factura ({rows.length})
                            </h3>
                            <span className="text-[11px] text-gray-400">
                                Edita retenciones IVA/ISLR o realiza abonos parciales por fila
                            </span>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-gray-50 dark:bg-gray-900/60 text-[10px] font-black uppercase text-gray-500 border-b border-gray-200 dark:border-gray-700">
                                    <tr>
                                        <th className="px-4 py-3">Factura</th>
                                        <th className="px-3 py-3 text-right">Total / Saldo</th>
                                        <th className="px-3 py-3">Retención IVA + N° SENIAT (14 díg.)</th>
                                        <th className="px-3 py-3">Retención ISLR</th>
                                        <th className="px-3 py-3 text-right">Monto Abonado</th>
                                        <th className="px-4 py-3 text-right">Saldo Restante</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {rows.map((r) => {
                                        const netDue = Math.max(0, r.balance_before - r.iva_retention_amount - r.islr_retention_amount);
                                        const remAfter = Math.max(0, Number((netDue - r.amount_applied).toFixed(2)));
                                        const seniatDigits = (r.iva_retention_number || '').replace(/\D/g, '').length;
                                        const needsSeniat = r.iva_retention_amount > 0 && seniatDigits !== 14;

                                        return (
                                            <tr key={r.invoice_id} className="align-top hover:bg-gray-50/50 dark:hover:bg-gray-700/20">
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <div className="font-mono font-black text-gray-900 dark:text-white">
                                                        {r.invoice_number}
                                                    </div>
                                                    <div className="text-[10px] text-gray-400">
                                                        {formatDateOnly(r.issue_date)} · {r.currency}
                                                    </div>
                                                    <div className="text-[10px] text-blue-500 font-mono">
                                                        BCV: {r.exchange_rate.toFixed(2)}
                                                    </div>
                                                </td>

                                                <td className="px-3 py-3 text-right whitespace-nowrap font-mono">
                                                    <div className="text-gray-400 text-[10px]">
                                                        Tot: {fmtDoc(r.total_amount, r.currency)}
                                                    </div>
                                                    <div className="font-black text-gray-900 dark:text-white">
                                                        {fmtDoc(r.balance_before, r.currency)}
                                                    </div>
                                                    {r.tax_amount > 0 && (
                                                        <div className="text-[10px] text-purple-500">
                                                            IVA: {fmtDoc(r.tax_amount, r.currency)}
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Retención IVA + 75% / 100% + SENIAT 14 dígitos */}
                                                <td className="px-3 py-3 min-w-[270px] space-y-1.5">
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => applyQuickIva(r.invoice_id, 75)}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                                                                r.iva_retention_pct === 75 && r.iva_retention_amount > 0
                                                                    ? 'bg-purple-600 text-white'
                                                                    : 'bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 hover:bg-purple-100'
                                                            }`}
                                                        >
                                                            75%
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => applyQuickIva(r.invoice_id, 100)}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                                                                r.iva_retention_pct === 100 && r.iva_retention_amount > 0
                                                                    ? 'bg-purple-600 text-white'
                                                                    : 'bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 hover:bg-purple-100'
                                                            }`}
                                                        >
                                                            100%
                                                        </button>
                                                        {r.iva_retention_amount > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => applyQuickIva(r.invoice_id, 0)}
                                                                className="px-1.5 py-1 rounded-lg text-[10px] font-bold text-gray-400 hover:text-red-500"
                                                            >
                                                                0%
                                                            </button>
                                                        )}
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            min="0"
                                                            placeholder="0.00"
                                                            className="w-24 ml-auto px-2 py-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-mono font-bold text-right dark:text-white"
                                                            value={r.iva_retention_amount || ''}
                                                            onChange={(e) => {
                                                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                                                updateRow(r.invoice_id, (row) => {
                                                                    const maxNet = Number(Math.max(0, row.balance_before - val - row.islr_retention_amount).toFixed(2));
                                                                    return {
                                                                        ...row,
                                                                        iva_retention_amount: val,
                                                                        iva_retention_pct: row.tax_amount > 0 ? Number(((val / row.tax_amount) * 100).toFixed(2)) : 0,
                                                                        amount_applied: row.manually_edited_amount ? Math.min(row.amount_applied, maxNet) : maxNet,
                                                                    };
                                                                });
                                                            }}
                                                        />
                                                    </div>

                                                    {r.iva_retention_amount > 0 && (
                                                        <div className="flex items-center gap-1.5">
                                                            <input
                                                                type="text"
                                                                maxLength={14}
                                                                placeholder="N° Comprobante SENIAT (14 díg.)"
                                                                className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold outline-none border ${
                                                                    needsSeniat
                                                                        ? 'bg-red-50/70 border-red-300 text-red-900 dark:bg-red-900/20 dark:border-red-700 dark:text-red-200'
                                                                        : 'bg-purple-50/50 border-purple-300 text-purple-900 dark:bg-purple-900/20 dark:border-purple-700 dark:text-purple-200'
                                                                }`}
                                                                value={r.iva_retention_number}
                                                                onChange={(e) =>
                                                                    updateRow(r.invoice_id, (row) => ({
                                                                        ...row,
                                                                        iva_retention_number: e.target.value.replace(/\D/g, '').slice(0, 14),
                                                                    }))
                                                                }
                                                            />
                                                            <span
                                                                className={`text-[10px] font-mono font-black ${
                                                                    seniatDigits === 14 ? 'text-emerald-600' : 'text-red-500'
                                                                }`}
                                                            >
                                                                {seniatDigits}/14
                                                            </span>
                                                            <label
                                                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                                                    r.iva_retention_proof_url
                                                                        ? 'bg-purple-100 border-purple-300 text-purple-700'
                                                                        : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'
                                                                }`}
                                                                title="Adjuntar PDF Comprobante Ret. IVA"
                                                            >
                                                                {uploadingIvaForId === r.invoice_id ? (
                                                                    <Loader2 size={12} className="animate-spin" />
                                                                ) : (
                                                                    <Paperclip size={12} />
                                                                )}
                                                                <input
                                                                    type="file"
                                                                    accept="image/*,application/pdf"
                                                                    className="hidden"
                                                                    onChange={(e) => handleUploadIvaProof(r.invoice_id, e.target.files)}
                                                                />
                                                            </label>
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Retención ISLR */}
                                                <td className="px-3 py-3 min-w-[140px] space-y-1.5">
                                                    <div className="flex items-center gap-1">
                                                        {[0, 1, 2, 3, 5].map((pct) => (
                                                            <button
                                                                key={pct}
                                                                type="button"
                                                                onClick={() => applyQuickIslr(r.invoice_id, pct)}
                                                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                                    r.islr_retention_pct === pct && (pct > 0 ? r.islr_retention_amount > 0 : r.islr_retention_amount === 0)
                                                                        ? 'bg-indigo-600 text-white'
                                                                        : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-indigo-100'
                                                                }`}
                                                            >
                                                                {pct}%
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        placeholder="0.00"
                                                        className="w-full px-2 py-1 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-mono font-bold text-right dark:text-white"
                                                        value={r.islr_retention_amount || ''}
                                                        onChange={(e) => {
                                                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                                                            updateRow(r.invoice_id, (row) => {
                                                                const maxNet = Number(Math.max(0, row.balance_before - row.iva_retention_amount - val).toFixed(2));
                                                                return {
                                                                    ...row,
                                                                    islr_retention_amount: val,
                                                                    islr_retention_pct: row.base_for_islr > 0 ? Number(((val / row.base_for_islr) * 100).toFixed(2)) : 0,
                                                                    amount_applied: row.manually_edited_amount ? Math.min(row.amount_applied, maxNet) : maxNet,
                                                                };
                                                            });
                                                        }}
                                                    />
                                                </td>

                                                {/* Monto Abonado a la Factura */}
                                                <td className="px-3 py-3 text-right min-w-[135px]">
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        max={netDue}
                                                        className="w-28 px-2.5 py-1.5 bg-emerald-50/40 dark:bg-emerald-900/15 border border-emerald-300 dark:border-emerald-700 rounded-lg text-xs font-mono font-black text-right text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                                        value={r.amount_applied}
                                                        onChange={(e) => {
                                                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                                                            updateRow(r.invoice_id, (row) => ({
                                                                ...row,
                                                                amount_applied: Math.min(val, netDue),
                                                                manually_edited_amount: true,
                                                            }));
                                                        }}
                                                    />
                                                    {r.manually_edited_amount && Math.abs(r.amount_applied - netDue) > 0.01 && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateRow(r.invoice_id, (row) => ({
                                                                    ...row,
                                                                    amount_applied: Number(netDue.toFixed(2)),
                                                                    manually_edited_amount: false,
                                                                }))
                                                            }
                                                            className="block ml-auto mt-1 text-[10px] font-bold text-emerald-600 hover:underline"
                                                        >
                                                            Liquidar ({fmtDoc(netDue, r.currency)})
                                                        </button>
                                                    )}
                                                </td>

                                                {/* Saldo Restante */}
                                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                                    {remAfter <= 0.01 ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                                            <CheckCircle2 size={11} /> CANCELADA
                                                        </span>
                                                    ) : (
                                                        <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                                                            {fmtDoc(remAfter, r.currency)}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* BLOQUE 3: Validación de Cuadre, Diferencial Cambiario y Excedentes */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl border border-gray-200/80 dark:border-gray-700 space-y-2">
                            <label className="text-[11px] font-bold text-gray-500 uppercase">Observaciones del Lote de Cobro</label>
                            <textarea
                                rows={3}
                                placeholder="Notas visibles en el Recibo de Cobro Consolidado PDF..."
                                className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                value={form.observations}
                                onChange={(e) => setForm({ ...form, observations: e.target.value })}
                            />
                        </div>

                        <div
                            className={`p-4 rounded-2xl border space-y-2.5 ${
                                summary.balanceState === 'shortfall'
                                    ? 'bg-red-50/70 dark:bg-red-900/20 border-red-300 dark:border-red-800'
                                    : summary.balanceState === 'overpayment'
                                    ? 'bg-teal-50/70 dark:bg-teal-900/20 border-teal-300 dark:border-teal-800'
                                    : 'bg-emerald-50/70 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-800'
                            }`}
                        >
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-gray-600 dark:text-gray-300">Suma de Abonos Netos Aplicados:</span>
                                <span className="font-mono font-black text-gray-900 dark:text-white">
                                    {fmtUsd(summary.totalAppliedUsd)} · {fmtBs(summary.totalAppliedVesAtPay)}
                                </span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-gray-600 dark:text-gray-300">Total Recibido en Banco (+ Anticipo):</span>
                                <span className="font-mono font-black text-gray-900 dark:text-white">
                                    {fmtUsd(summary.totalAvailUsd)} · {fmtBs(summary.totalAvailVes)}
                                </span>
                            </div>
                            {Math.abs(summary.totalDiffVes) >= 0.01 && (
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-gray-600 dark:text-gray-300 flex items-center gap-1">
                                        {summary.totalDiffVes > 0 ? (
                                            <TrendingUp size={13} className="text-emerald-600" />
                                        ) : (
                                            <TrendingDown size={13} className="text-orange-600" />
                                        )}
                                        Diferencial Cambiario Estimado:
                                    </span>
                                    <span
                                        className={`font-mono font-black ${
                                            summary.totalDiffVes > 0 ? 'text-emerald-700' : 'text-orange-700'
                                        }`}
                                    >
                                        {summary.totalDiffVes > 0 ? '+' : ''}
                                        {fmtBs(summary.totalDiffVes)}
                                    </span>
                                </div>
                            )}

                            <div className="pt-2 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
                                {summary.balanceState === 'exact' && (
                                    <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200 font-black">
                                        <CheckCircle2 size={15} />
                                        Cuadre perfecto — listo para generar Recibo Consolidado
                                    </div>
                                )}
                                {summary.balanceState === 'overpayment' && (
                                    <div className="flex items-center gap-1.5 text-teal-800 dark:text-teal-200 font-black">
                                        <Sparkles size={15} />
                                        Excedente a Saldo a Favor del Cliente: +{fmtUsd(summary.diffAvailUsd)} ({fmtBs(summary.diffAvailVes)})
                                    </div>
                                )}
                                {summary.balanceState === 'shortfall' && (
                                    <>
                                        <div className="flex items-center gap-1.5 text-red-800 dark:text-red-200 font-black">
                                            <AlertTriangle size={15} />
                                            Faltante en Banco: {fmtDoc(Math.abs(form.payment_currency === 'VES' ? summary.diffAvailVes : summary.diffAvailUsd), form.payment_currency)}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setBankAmountManuallyEdited(false);
                                                setForm((p) => ({
                                                    ...p,
                                                    amount_received: Number(summary.suggestedBank.toFixed(2)),
                                                }));
                                            }}
                                            className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[10px] font-black shrink-0"
                                        >
                                            Ajustar Banco
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between gap-3 shrink-0">
                    <div className="text-xs text-gray-500 hidden sm:block">
                        Retenciones del lote: <strong>IVA {fmtUsd(summary.totalIvaRetUsd)}</strong> · <strong>ISLR {fmtUsd(summary.totalIslrRetUsd)}</strong>
                    </div>
                    <div className="flex items-center gap-3 ml-auto">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || summary.balanceState === 'shortfall'}
                            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50 active:scale-95 transition-all"
                        >
                            {saving ? <Loader2 size={15} className="animate-spin" /> : <Wallet size={15} />}
                            Registrar Cobro ({rows.length} {rows.length === 1 ? 'factura' : 'facturas'})
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
}
