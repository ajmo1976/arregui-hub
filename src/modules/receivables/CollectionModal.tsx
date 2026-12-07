import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    X,
    Wallet,
    Landmark,
    ShieldCheck,
    ArrowRightLeft,
    Upload,
    Loader2,
    CheckCircle2,
    Sparkles,
    AlertTriangle,
    Paperclip,
    TrendingUp,
    TrendingDown,
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface CollectionModalProps {
    invoice: any;
    latestBcvRate: number;
    banks: any[];
    paymentMethods: any[];
    onClose: () => void;
    onSuccess: (receipt: any) => void;
}

const fmtUsd = (v: number) =>
    `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDoc = (v: number, cur: string) => (cur === 'VES' ? fmtBs(v) : fmtUsd(v));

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
    'Efectivo USD',
    'Efectivo Bs.',
    'Binance / USDT',
];

export default function CollectionModal({
    invoice,
    latestBcvRate,
    banks,
    paymentMethods,
    onClose,
    onSuccess,
}: CollectionModalProps) {
    const todayIso = new Date().toISOString().split('T')[0];
    const invCur: 'USD' | 'VES' = invoice.currency === 'VES' ? 'VES' : 'USD';
    const issueRate = Number(invoice.exchange_rate || latestBcvRate || 1);
    const defaultPayRate = Number(latestBcvRate || issueRate || 1);
    const balanceBefore = Number(invoice.balance_due || 0);

    const isSpecialClient = invoice.customer_iva_condition && invoice.customer_iva_condition !== 'Contribuyente Ordinario';
    const remainingIvaTax = Math.max(0, Number(invoice.tax_amount || 0));
    const remainingExpectedIvaRet = Math.max(
        0,
        Number(invoice.expected_iva_retention || 0) - Number(invoice.iva_retained || 0)
    );
    const remainingExpectedIslrRet = Math.max(
        0,
        Number(invoice.expected_islr_retention || 0) - Number(invoice.islr_retained || 0)
    );
    const customerCreditAvailUsd = Number(invoice.customer_credit_balance_usd || 0);
    const customerCreditAvailVes = Number(invoice.customer_credit_balance_ves || 0);

    const proofInputRef = useRef<HTMLInputElement | null>(null);
    const ivaProofInputRef = useRef<HTMLInputElement | null>(null);
    const islrProofInputRef = useRef<HTMLInputElement | null>(null);

    const [saving, setSaving] = useState(false);
    const [uploadingTarget, setUploadingTarget] = useState<'proof' | 'iva' | 'islr' | null>(null);

    const [form, setForm] = useState({
        payment_date: todayIso,
        destination_account: banks?.[0]?.name || DEFAULT_DEST_ACCOUNTS[0],
        payment_method: 'Transferencia',
        reference_number: '',
        payment_currency: (invCur === 'VES' ? 'VES' : 'VES') as 'VES' | 'USD',
        exchange_rate: defaultPayRate,
        amount_received: 0,
        credit_balance_used: 0,
        apply_igtf: false,
        iva_retention_amount: Number(remainingExpectedIvaRet.toFixed(2)),
        iva_retention_pct: remainingExpectedIvaRet > 0 ? Number(invoice.customer_iva_retention_pct || 0) : 0,
        iva_retention_number: '',
        iva_retention_proof_url: '',
        islr_retention_amount: Number(remainingExpectedIslrRet.toFixed(2)),
        islr_retention_pct: remainingExpectedIslrRet > 0 ? Number(invoice.customer_islr_pct || 0) : 0,
        islr_retention_number: '',
        islr_retention_proof_url: '',
        treat_rate_diff_as_exchange_diff: true,
        proof_image_url: '',
        observations: '',
    });

    // Pre-fill smart bank amount on mount (balance minus expected retentions, converted to payment_currency at today's rate)
    useEffect(() => {
        const netAfterRet = Math.max(0, balanceBefore - remainingExpectedIvaRet - remainingExpectedIslrRet);
        let suggested = netAfterRet;
        if (invCur === 'USD' && form.payment_currency === 'VES') {
            suggested = netAfterRet * defaultPayRate;
        } else if (invCur === 'VES' && form.payment_currency === 'USD' && defaultPayRate > 0) {
            suggested = netAfterRet / defaultPayRate;
        }
        setForm((prev) => ({ ...prev, amount_received: Number(suggested.toFixed(2)) }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fillExactSettlement = (targetPayCur?: 'VES' | 'USD', targetRate?: number) => {
        const pCur = targetPayCur || form.payment_currency;
        const pRate = targetRate ?? (Number(form.exchange_rate) || defaultPayRate || 1);
        const netAfterRet = Math.max(
            0,
            balanceBefore - Number(form.iva_retention_amount || 0) - Number(form.islr_retention_amount || 0) - Number(form.credit_balance_used || 0)
        );
        let exact = netAfterRet;
        if (invCur === 'USD' && pCur === 'VES') {
            exact = netAfterRet * pRate;
        } else if (invCur === 'VES' && pCur === 'USD' && pRate > 0) {
            exact = netAfterRet / pRate;
        } else if (invCur === 'VES' && pCur === 'VES' && form.treat_rate_diff_as_exchange_diff && issueRate > 0 && Math.abs(pRate - issueRate) > 0.0001) {
            exact = (netAfterRet / issueRate) * pRate;
        }
        setForm((prev) => ({
            ...prev,
            payment_currency: pCur,
            exchange_rate: pRate,
            amount_received: Number(exact.toFixed(2)),
        }));
    };

    const applyQuickIvaPct = (pct: 0 | 75 | 100) => {
        const amt = pct === 0 ? 0 : Number((remainingIvaTax * (pct / 100)).toFixed(2));
        setForm((prev) => ({
            ...prev,
            iva_retention_pct: pct,
            iva_retention_amount: amt,
        }));
    };

    const applyQuickIslrPct = (pct: number) => {
        const base = Number(invoice.subtotal_exempt || 0) + Number(invoice.subtotal_taxable || 0);
        const amt = pct === 0 ? 0 : Number((base * (pct / 100)).toFixed(2));
        setForm((prev) => ({
            ...prev,
            islr_retention_pct: pct,
            islr_retention_amount: amt,
        }));
    };

    const handleUploadFile = async (files: FileList | null, target: 'proof' | 'iva' | 'islr') => {
        if (!files || files.length === 0) return;
        const fd = new FormData();
        Array.from(files)
            .slice(0, 4)
            .forEach((f) => fd.append('files', f));
        fd.append('prefix', target === 'proof' ? 'uploads/receivables/payments' : 'uploads/receivables/retentions');
        setUploadingTarget(target);
        try {
            const res = await inventoryApi.uploadReceivablesAttachment(fd);
            const url = res.data.url;
            if (target === 'proof') setForm((p) => ({ ...p, proof_image_url: url }));
            else if (target === 'iva') setForm((p) => ({ ...p, iva_retention_proof_url: url }));
            else setForm((p) => ({ ...p, islr_retention_proof_url: url }));
            toast.success('Comprobante adjuntado correctamente.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir comprobante');
        } finally {
            setUploadingTarget(null);
            if (proofInputRef.current) proofInputRef.current.value = '';
            if (ivaProofInputRef.current) ivaProofInputRef.current.value = '';
            if (islrProofInputRef.current) islrProofInputRef.current.value = '';
        }
    };

    // Live Preview of Exchange Differential & Overpayment Engine (mirrors backend logic 1-to-1)
    const preview = useMemo(() => {
        const payRate = Number(form.exchange_rate || 0) || defaultPayRate || 1;
        const amtBank = Math.max(0, Number(form.amount_received || 0));
        const ivaRet = Math.max(0, Number(form.iva_retention_amount || 0));
        const islrRet = Math.max(0, Number(form.islr_retention_amount || 0));
        const credUsed = Math.max(0, Number(form.credit_balance_used || 0));

        const amtBankUsd = form.payment_currency === 'USD' ? amtBank : amtBank / payRate;
        const amtBankVes = form.payment_currency === 'VES' ? amtBank : amtBank * payRate;

        const netAfterRet = Math.max(0, balanceBefore - ivaRet - islrRet);
        const effCredit = Math.min(credUsed, netAfterRet);
        const netForBank = Math.max(0, netAfterRet - effCredit);

        const netForBankVesAtIssue = invCur === 'USD' ? netForBank * issueRate : netForBank;
        const netForBankVesAtPay = invCur === 'USD' ? netForBank * payRate : (netForBank / issueRate) * payRate;

        let applied = 0;
        let diffVes = 0;
        let overPayUsd = 0;
        let overPayVes = 0;

        if (amtBank > 0) {
            if (invCur === 'USD') {
                if (form.payment_currency === 'VES') {
                    const paidUsd = amtBankVes / payRate;
                    if (netForBank > 0 && Math.abs(amtBankVes - netForBankVesAtPay) <= Math.max(0.5, 0.02 * payRate)) {
                        applied = netForBank;
                        diffVes = amtBankVes - netForBankVesAtIssue;
                    } else if (paidUsd > netForBank + 0.01) {
                        applied = netForBank;
                        diffVes = netForBankVesAtPay - netForBankVesAtIssue;
                        overPayVes = amtBankVes - netForBankVesAtPay;
                        overPayUsd = overPayVes / payRate;
                    } else {
                        applied = paidUsd;
                        diffVes = amtBankVes - applied * issueRate;
                    }
                } else {
                    if (netForBank > 0 && Math.abs(amtBankUsd - netForBank) <= 0.02) {
                        applied = netForBank;
                        diffVes = amtBankUsd * payRate - netForBankVesAtIssue;
                    } else if (amtBankUsd > netForBank + 0.02) {
                        applied = netForBank;
                        diffVes = netForBank * payRate - netForBankVesAtIssue;
                        overPayUsd = amtBankUsd - netForBank;
                        overPayVes = overPayUsd * payRate;
                    } else {
                        applied = amtBankUsd;
                        diffVes = applied * payRate - applied * issueRate;
                    }
                }
            } else {
                const netUsdAtIssue = netForBank / issueRate;
                if (form.payment_currency === 'VES') {
                    const isRateDiff =
                        form.treat_rate_diff_as_exchange_diff &&
                        Math.abs(payRate - issueRate) > 0.0001 &&
                        netForBank > 0 &&
                        Math.abs(amtBankVes - netForBankVesAtPay) <= Math.max(1.0, 0.02 * payRate);
                    if (isRateDiff) {
                        applied = netForBank;
                        diffVes = amtBankVes - netForBank;
                    } else if (netForBank > 0 && Math.abs(amtBankVes - netForBank) <= 0.1) {
                        applied = netForBank;
                        diffVes = amtBankVes - netForBank;
                    } else if (amtBankVes > netForBank + 0.1) {
                        if (form.treat_rate_diff_as_exchange_diff && payRate > issueRate && amtBankVes > netForBankVesAtPay + 0.1) {
                            applied = netForBank;
                            diffVes = netForBankVesAtPay - netForBank;
                            overPayVes = amtBankVes - netForBankVesAtPay;
                            overPayUsd = overPayVes / payRate;
                        } else {
                            applied = netForBank;
                            overPayVes = amtBankVes - netForBank;
                            overPayUsd = overPayVes / payRate;
                        }
                    } else {
                        applied = amtBankVes;
                    }
                } else {
                    if (
                        netForBank > 0 &&
                        (Math.abs(amtBankVes - netForBank) <= Math.max(1.0, 0.02 * payRate) ||
                            (form.treat_rate_diff_as_exchange_diff && Math.abs(amtBankUsd - netUsdAtIssue) <= 0.02))
                    ) {
                        applied = netForBank;
                        diffVes = amtBankVes - netForBank;
                    } else if (amtBankVes > netForBank + 0.5) {
                        applied = netForBank;
                        overPayVes = amtBankVes - netForBank;
                        overPayUsd = overPayVes / payRate;
                    } else {
                        applied = amtBankVes;
                    }
                }
            }
        }

        let balanceAfter = Math.max(0, netForBank - applied);
        if (balanceAfter <= 0.01) balanceAfter = 0;

        return {
            netForBankVesAtIssue,
            amtBankVes,
            amtBankUsd,
            diffVes: Number(diffVes.toFixed(2)),
            overPayUsd: Number(overPayUsd.toFixed(2)),
            overPayVes: Number(overPayVes.toFixed(2)),
            balanceAfter: Number(balanceAfter.toFixed(2)),
            closesCleanly: balanceAfter <= 0.009,
        };
    }, [form, balanceBefore, invCur, issueRate, defaultPayRate]);

    const ivaDigits = (form.iva_retention_number || '').replace(/\D/g, '');
    const ivaCertInvalid = Number(form.iva_retention_amount || 0) > 0 && ivaDigits.length !== 14;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (ivaCertInvalid) {
            toast.error('El N° de Comprobante de Retención IVA (SENIAT) debe tener exactamente 14 dígitos.');
            return;
        }
        if (
            Number(form.amount_received || 0) <= 0 &&
            Number(form.credit_balance_used || 0) <= 0 &&
            Number(form.iva_retention_amount || 0) <= 0 &&
            Number(form.islr_retention_amount || 0) <= 0
        ) {
            toast.error('Ingresa un monto de cobro, anticipo o retención mayor a 0.');
            return;
        }

        setSaving(true);
        try {
            const res = await inventoryApi.recordSalesReceipt(invoice.id, {
                payment_date: form.payment_date,
                destination_account: form.destination_account,
                payment_method: form.payment_method,
                reference_number: form.reference_number.trim() || null,
                payment_currency: form.payment_currency,
                exchange_rate: Number(form.exchange_rate),
                amount_received: Number(form.amount_received || 0),
                credit_balance_used: Number(form.credit_balance_used || 0),
                apply_igtf: form.apply_igtf,
                iva_retention_amount: Number(form.iva_retention_amount || 0),
                iva_retention_pct: Number(form.iva_retention_pct || 0),
                iva_retention_number: ivaDigits || null,
                iva_retention_proof_url: form.iva_retention_proof_url || null,
                islr_retention_amount: Number(form.islr_retention_amount || 0),
                islr_retention_pct: Number(form.islr_retention_pct || 0),
                islr_retention_number: form.islr_retention_number.trim() || null,
                islr_retention_proof_url: form.islr_retention_proof_url || null,
                treat_rate_diff_as_exchange_diff: form.treat_rate_diff_as_exchange_diff,
                proof_image_url: form.proof_image_url || null,
                observations: form.observations.trim() || null,
            });
            toast.success(`Recibo ${res.data.receipt_number} registrado exitosamente.`);
            onSuccess(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al registrar cobro');
        } finally {
            setSaving(false);
        }
    };

    const accountOptions = useMemo(() => {
        const dynamicNames = (banks || []).map((b: any) => b.name);
        return Array.from(new Set([...dynamicNames, ...DEFAULT_DEST_ACCOUNTS]));
    }, [banks]);

    const methodOptions = useMemo(() => {
        const dynamicNames = (paymentMethods || []).map((m: any) => m.name);
        return Array.from(new Set([...DEFAULT_METHODS, ...dynamicNames]));
    }, [paymentMethods]);

    const maxCreditInInvCur = invCur === 'USD' ? customerCreditAvailUsd : customerCreditAvailVes || customerCreditAvailUsd * (Number(form.exchange_rate) || defaultPayRate);

    return (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-[80] flex items-center justify-center p-4" onClick={onClose}>
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-gray-900 rounded-3xl max-w-4xl w-full max-h-[92vh] shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden"
            >
                {/* Modal Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-emerald-50 to-white dark:from-emerald-950/40 dark:to-gray-900 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
                            <Wallet size={22} />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-gray-900 dark:text-white">
                                Registrar Cobro · Factura #{invoice.invoice_number}
                            </h3>
                            <p className="text-xs text-gray-500">
                                {invoice.customer_name} · Saldo Actual:{' '}
                                <strong className="text-red-600 dark:text-red-400">{fmtDoc(balanceBefore, invCur)}</strong> · Tasa Emisión:{' '}
                                <strong>Bs. {issueRate.toFixed(4)}</strong>
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                    <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
                        {/* BLOQUE 1: Datos del Ingreso Bancario / Caja */}
                        <div className="p-5 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Landmark size={16} className="text-blue-600" />
                                    <h4 className="text-xs font-black uppercase tracking-wider text-gray-800 dark:text-white">
                                        1. Datos del Ingreso Bancario / Caja
                                    </h4>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => fillExactSettlement()}
                                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                                >
                                    <Sparkles size={12} /> Calcular monto exacto a tasa de hoy
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Fecha de Cobro *</label>
                                    <input
                                        type="date"
                                        required
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white"
                                        value={form.payment_date}
                                        onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Banco / Caja Destino *</label>
                                    <select
                                        required
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white"
                                        value={form.destination_account}
                                        onChange={(e) => setForm({ ...form, destination_account: e.target.value })}
                                    >
                                        {accountOptions.map((acc) => (
                                            <option key={acc} value={acc}>
                                                {acc}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Método de Pago *</label>
                                    <select
                                        required
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white"
                                        value={form.payment_method}
                                        onChange={(e) => {
                                            const m = e.target.value;
                                            const autoUsd = m.includes('Zelle') || m.includes('USD') || m.includes('USDT');
                                            const nextCur = autoUsd ? 'USD' : 'VES';
                                            setForm((p) => ({ ...p, payment_method: m, payment_currency: nextCur }));
                                        }}
                                    >
                                        {methodOptions.map((m) => (
                                            <option key={m} value={m}>
                                                {m}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Moneda & Monto Recibido</label>
                                    <div className="flex gap-1.5">
                                        <select
                                            className="w-20 px-2 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white"
                                            value={form.payment_currency}
                                            onChange={(e) => {
                                                const nextC = e.target.value === 'USD' ? 'USD' : 'VES';
                                                fillExactSettlement(nextC, form.exchange_rate);
                                            }}
                                        >
                                            <option value="VES">Bs.</option>
                                            <option value="USD">USD</option>
                                        </select>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            className="flex-1 px-3 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-mono font-black text-right dark:text-white"
                                            value={form.amount_received}
                                            onChange={(e) =>
                                                setForm({ ...form, amount_received: parseFloat(e.target.value) || 0 })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Tasa BCV del Día del Cobro *</label>
                                    <input
                                        type="number"
                                        step="0.0001"
                                        min="0.01"
                                        required
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-800 rounded-xl text-sm font-mono font-black text-blue-700 dark:text-blue-300"
                                        value={form.exchange_rate}
                                        onChange={(e) =>
                                            setForm({ ...form, exchange_rate: parseFloat(e.target.value) || 0 })
                                        }
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">N° Referencia</label>
                                    <input
                                        type="text"
                                        placeholder="Ej. 00459182"
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white"
                                        value={form.reference_number}
                                        onChange={(e) => setForm({ ...form, reference_number: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Capture Upload + Optional Credit Balance */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-200/70 dark:border-gray-700">
                                <div className="flex items-center gap-2">
                                    <input
                                        ref={proofInputRef}
                                        type="file"
                                        accept="image/*,application/pdf"
                                        multiple
                                        className="hidden"
                                        onChange={(e) => handleUploadFile(e.target.files, 'proof')}
                                    />
                                    <button
                                        type="button"
                                        disabled={uploadingTarget === 'proof'}
                                        onClick={() => proofInputRef.current?.click()}
                                        className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-600 hover:border-primary text-xs font-bold text-gray-700 dark:text-gray-200 rounded-xl"
                                    >
                                        {uploadingTarget === 'proof' ? (
                                            <Loader2 size={14} className="animate-spin" />
                                        ) : (
                                            <Upload size={14} className="text-primary" />
                                        )}
                                        {form.proof_image_url ? 'Capture adjunto ✓ (Cambiar)' : 'Adjuntar Capture / Comprobante'}
                                    </button>
                                </div>

                                {maxCreditInInvCur > 0.01 && (
                                    <div className="flex items-center gap-2 bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 px-3 py-1.5 rounded-xl">
                                        <span className="text-[11px] font-bold text-teal-800 dark:text-teal-200">
                                            Aplicar Saldo a Favor (Disp. {fmtDoc(maxCreditInInvCur, invCur)}):
                                        </span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            max={Number(maxCreditInInvCur.toFixed(2))}
                                            className="w-24 px-2 py-1 bg-white dark:bg-gray-900 border border-teal-300 rounded-lg text-xs font-mono font-bold text-right dark:text-white"
                                            value={form.credit_balance_used}
                                            onChange={(e) =>
                                                setForm({
                                                    ...form,
                                                    credit_balance_used: Math.min(maxCreditInInvCur, parseFloat(e.target.value) || 0),
                                                })
                                            }
                                        />
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* BLOQUE 2: Retenciones Aplicadas por el Cliente */}
                        <div className="p-5 rounded-2xl bg-purple-50/50 dark:bg-purple-900/15 border border-purple-200/70 dark:border-purple-800 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck size={16} className="text-purple-600" />
                                    <h4 className="text-xs font-black uppercase tracking-wider text-purple-900 dark:text-purple-200">
                                        2. Retenciones Aplicadas por el Cliente ({isSpecialClient ? 'Contribuyente Especial' : 'Opcional'})
                                    </h4>
                                </div>
                                <span className="text-[11px] text-purple-700 dark:text-purple-300">
                                    Rebajan el saldo por cobrar sin exigir ingreso bancario (en {invCur})
                                </span>
                            </div>

                            {/* Retención IVA */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                                <div className="md:col-span-4 space-y-1">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[11px] font-bold text-gray-600 dark:text-gray-300 uppercase">
                                            Retención IVA ({invCur})
                                        </label>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => applyQuickIvaPct(75)}
                                                className={`px-2 py-0.5 rounded text-[10px] font-black transition-all ${
                                                    form.iva_retention_pct === 75
                                                        ? 'bg-purple-600 text-white'
                                                        : 'bg-white dark:bg-gray-800 border border-purple-200 text-purple-700'
                                                }`}
                                            >
                                                IVA 75%
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyQuickIvaPct(100)}
                                                className={`px-2 py-0.5 rounded text-[10px] font-black transition-all ${
                                                    form.iva_retention_pct === 100
                                                        ? 'bg-purple-600 text-white'
                                                        : 'bg-white dark:bg-gray-800 border border-purple-200 text-purple-700'
                                                }`}
                                            >
                                                IVA 100%
                                            </button>
                                            {form.iva_retention_amount > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => applyQuickIvaPct(0)}
                                                    className="px-1.5 py-0.5 rounded text-[10px] font-bold text-gray-400 hover:text-red-500"
                                                >
                                                    0%
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-purple-200 dark:border-purple-700 rounded-xl text-sm font-mono font-bold text-right dark:text-white"
                                        value={form.iva_retention_amount}
                                        onChange={(e) =>
                                            setForm({ ...form, iva_retention_amount: parseFloat(e.target.value) || 0 })
                                        }
                                    />
                                </div>

                                <div className="md:col-span-5 space-y-1">
                                    <label className="text-[11px] font-bold text-gray-600 dark:text-gray-300 uppercase">
                                        N° Comprobante Retención IVA (SENIAT — 14 dígitos){' '}
                                        {form.iva_retention_amount > 0 ? '*' : ''}
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={18}
                                        placeholder="Ej. 20261200000123"
                                        className={`w-full px-3 py-2.5 bg-white dark:bg-gray-900 border rounded-xl text-xs font-mono font-bold dark:text-white ${
                                            ivaCertInvalid
                                                ? 'border-red-400 focus:ring-2 focus:ring-red-300'
                                                : 'border-purple-200 dark:border-purple-700'
                                        }`}
                                        value={form.iva_retention_number}
                                        onChange={(e) => setForm({ ...form, iva_retention_number: e.target.value })}
                                    />
                                    {ivaCertInvalid && (
                                        <p className="text-[10px] font-bold text-red-600">
                                            Debe tener 14 dígitos exactos (llevas {ivaDigits.length}/14)
                                        </p>
                                    )}
                                </div>

                                <div className="md:col-span-3">
                                    <input
                                        ref={ivaProofInputRef}
                                        type="file"
                                        accept="image/*,application/pdf"
                                        className="hidden"
                                        onChange={(e) => handleUploadFile(e.target.files, 'iva')}
                                    />
                                    <button
                                        type="button"
                                        disabled={uploadingTarget === 'iva'}
                                        onClick={() => ivaProofInputRef.current?.click()}
                                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white dark:bg-gray-900 border border-dashed border-purple-300 rounded-xl text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-50"
                                    >
                                        {uploadingTarget === 'iva' ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
                                        {form.iva_retention_proof_url ? 'PDF IVA ✓' : 'PDF Ret. IVA'}
                                    </button>
                                </div>
                            </div>

                            {/* Retención ISLR */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-purple-200/60 dark:border-purple-800/60">
                                <div className="md:col-span-4 space-y-1">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[11px] font-bold text-gray-600 dark:text-gray-300 uppercase">
                                            Retención ISLR ({invCur})
                                        </label>
                                        <div className="flex items-center gap-1">
                                            {[1, 2, 3, 5].map((pct) => (
                                                <button
                                                    key={pct}
                                                    type="button"
                                                    onClick={() => applyQuickIslrPct(pct)}
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                        form.islr_retention_pct === pct
                                                            ? 'bg-indigo-600 text-white'
                                                            : 'bg-white dark:bg-gray-800 border border-indigo-200 text-indigo-700'
                                                    }`}
                                                >
                                                    {pct}%
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-purple-200 dark:border-purple-700 rounded-xl text-sm font-mono font-bold text-right dark:text-white"
                                        value={form.islr_retention_amount}
                                        onChange={(e) =>
                                            setForm({ ...form, islr_retention_amount: parseFloat(e.target.value) || 0 })
                                        }
                                    />
                                </div>

                                <div className="md:col-span-5 space-y-1">
                                    <label className="text-[11px] font-bold text-gray-600 dark:text-gray-300 uppercase">
                                        N° Comprobante Retención ISLR
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="N° Comprobante ISLR (opcional)"
                                        className="w-full px-3 py-2.5 bg-white dark:bg-gray-900 border border-purple-200 dark:border-purple-700 rounded-xl text-xs font-mono font-bold dark:text-white"
                                        value={form.islr_retention_number}
                                        onChange={(e) => setForm({ ...form, islr_retention_number: e.target.value })}
                                    />
                                </div>

                                <div className="md:col-span-3">
                                    <input
                                        ref={islrProofInputRef}
                                        type="file"
                                        accept="image/*,application/pdf"
                                        className="hidden"
                                        onChange={(e) => handleUploadFile(e.target.files, 'islr')}
                                    />
                                    <button
                                        type="button"
                                        disabled={uploadingTarget === 'islr'}
                                        onClick={() => islrProofInputRef.current?.click()}
                                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 bg-white dark:bg-gray-900 border border-dashed border-purple-300 rounded-xl text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-50"
                                    >
                                        {uploadingTarget === 'islr' ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
                                        {form.islr_retention_proof_url ? 'PDF ISLR ✓' : 'PDF Ret. ISLR'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* BLOQUE 3: Motor de Diferencial Cambiario y Excedentes */}
                        <div className="p-5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <ArrowRightLeft size={16} className="text-blue-600" />
                                    <h4 className="text-xs font-black uppercase tracking-wider text-blue-900 dark:text-blue-200">
                                        3. Motor de Diferencial Cambiario y Excedentes (Conciliación en Vivo)
                                    </h4>
                                </div>
                                <span className="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-300">
                                    Emisión: Bs. {issueRate.toFixed(4)} → Cobro: Bs. {Number(form.exchange_rate || 0).toFixed(4)}
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                <div className="p-3 rounded-xl bg-white dark:bg-gray-900 border border-blue-100 dark:border-blue-900">
                                    <div className="text-[10px] font-bold text-gray-400 uppercase">Saldo Neto a Tasa Emisión</div>
                                    <div className="text-sm font-black font-mono text-gray-900 dark:text-white mt-0.5">
                                        {fmtBs(preview.netForBankVesAtIssue)}
                                    </div>
                                </div>
                                <div className="p-3 rounded-xl bg-white dark:bg-gray-900 border border-blue-100 dark:border-blue-900">
                                    <div className="text-[10px] font-bold text-gray-400 uppercase">Cobrado en Bs. (Tasa Día)</div>
                                    <div className="text-sm font-black font-mono text-blue-700 dark:text-blue-300 mt-0.5">
                                        {fmtBs(preview.amtBankVes)}
                                    </div>
                                    <div className="text-[10px] text-gray-400 font-mono">Equiv. {fmtUsd(preview.amtBankUsd)}</div>
                                </div>
                                <div
                                    className={`p-3 rounded-xl border ${
                                        preview.closesCleanly
                                            ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700'
                                            : 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700'
                                    }`}
                                >
                                    <div className="text-[10px] font-bold uppercase text-gray-500">Nuevo Saldo de Factura</div>
                                    <div
                                        className={`text-sm font-black font-mono mt-0.5 ${
                                            preview.closesCleanly ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
                                        }`}
                                    >
                                        {fmtDoc(preview.balanceAfter, invCur)}
                                    </div>
                                    <div className="text-[10px] font-bold">
                                        {preview.closesCleanly ? '✓ Cierra exactamente en 0,00' : 'Quedará saldo pendiente'}
                                    </div>
                                </div>
                            </div>

                            {/* Automatic Exchange Diff & Overpayment Callouts */}
                            <div className="flex flex-wrap gap-2.5">
                                {Math.abs(preview.diffVes) >= 0.01 && (
                                    <div
                                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border ${
                                            preview.diffVes > 0
                                                ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 text-emerald-800 dark:text-emerald-300'
                                                : 'bg-orange-50 dark:bg-orange-900/20 border-orange-200 text-orange-800 dark:text-orange-300'
                                        }`}
                                    >
                                        {preview.diffVes > 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
                                        Ajuste Diferencial Cambiario ({preview.diffVes > 0 ? 'Ganancia Cambiaria' : 'Pérdida Cambiaria'}):{' '}
                                        <span className="font-mono font-black">
                                            {preview.diffVes > 0 ? '+' : ''}
                                            {fmtBs(preview.diffVes)}
                                        </span>
                                    </div>
                                )}

                                {(preview.overPayUsd > 0.009 || preview.overPayVes > 0.009) && (
                                    <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-teal-50 dark:bg-teal-900/20 border border-teal-300 dark:border-teal-700 text-teal-800 dark:text-teal-200">
                                        <Sparkles size={15} />
                                        Excedente de Pago → Se acreditará automáticamente a <strong>Saldo a Favor del Cliente</strong>:{' '}
                                        <span className="font-mono font-black">
                                            {fmtUsd(preview.overPayUsd)} ({fmtBs(preview.overPayVes)})
                                        </span>
                                    </div>
                                )}
                            </div>

                            <input
                                type="text"
                                placeholder="Observaciones del recibo de cobro (opcional)..."
                                className="w-full px-3.5 py-2 bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-800 rounded-xl text-xs dark:text-white outline-none"
                                value={form.observations}
                                onChange={(e) => setForm({ ...form, observations: e.target.value })}
                            />
                        </div>
                    </div>

                    {/* Modal Footer */}
                    <div className="px-6 py-4 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 flex items-center justify-end gap-3 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || ivaCertInvalid}
                            className="px-7 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-lg shadow-primary/20 flex items-center gap-2 disabled:opacity-50"
                        >
                            {saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                            Registrar Cobro y Generar Recibo
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
