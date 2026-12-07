import React, { useState, useEffect } from 'react';
import {
    X,
    Building2,
    CreditCard,
    AlertTriangle,
    Wallet,
    ShieldCheck,
    FileDown,
    FileSpreadsheet,
    Landmark,
    Receipt,
    Loader2,
    Mail,
    Phone,
    MapPin,
    CheckCircle2,
    Sparkles,
    Clock,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface CustomerDetailProps {
    customer: any;
    onClose: () => void;
    onEdit?: (customer: any) => void;
}

const fmtUsd = (v: number) =>
    `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDoc = (v: number, cur?: string) => (cur === 'VES' ? fmtBs(v) : fmtUsd(v));

export default function CustomerDetail({ customer, onClose, onEdit }: CustomerDetailProps) {
    const [loading, setLoading] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [activeTab, setActiveTab] = useState<'invoices' | 'banks' | 'credits' | 'info'>('invoices');
    const [downloadingPdf, setDownloadingPdf] = useState(false);
    const [downloadingXlsx, setDownloadingXlsx] = useState(false);

    useEffect(() => {
        const load = async () => {
            try {
                setLoading(true);
                const res = await inventoryApi.getCustomerProfile(customer.id);
                setProfile(res.data);
            } catch (err) {
                toast.error('Error al cargar el perfil del cliente');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [customer.id]);

    const handleDownloadStatementPdf = async () => {
        setDownloadingPdf(true);
        try {
            const res = await inventoryApi.getCustomerStatementPdfBlob(customer.id, true);
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Estado_Cuenta_${(customer.legal_name || 'Cliente').replace(/[^A-Za-z0-9]+/g, '_')}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 15000);
            toast.success('Estado de Cuenta PDF descargado.');
        } catch (err) {
            toast.error('Error al generar Estado de Cuenta PDF');
        } finally {
            setDownloadingPdf(false);
        }
    };

    const handleDownloadStatementXlsx = async () => {
        setDownloadingXlsx(true);
        try {
            await inventoryApi.downloadCustomerStatementXlsx(
                customer.id,
                `Estado_Cuenta_${(customer.legal_name || 'Cliente').replace(/[^A-Za-z0-9]+/g, '_')}.xlsx`
            );
            toast.success('Estado de Cuenta Excel descargado.');
        } catch (err) {
            toast.error('Error al generar Estado de Cuenta Excel');
        } finally {
            setDownloadingXlsx(false);
        }
    };

    const kpis = profile?.kpis || customer.kpis || {};
    const cust = profile?.customer || customer;
    const invoices = profile?.invoices || [];
    const creditLedger = profile?.credit_ledger || [];
    const creditLimit = Number(kpis.credit_limit_usd || cust.credit_limit_usd || 0);
    const usedRatio = creditLimit > 0 ? Math.min(100, (Number(kpis.total_receivable_usd || 0) / creditLimit) * 100) : 0;

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'Cobrada':
                return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400';
            case 'Cobrada Parcialmente':
                return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
            case 'Vencida':
                return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
            case 'Anulada':
                return 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-400';
            default:
                return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';
        }
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-50 flex items-center justify-end" onClick={onClose}>
            <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 26, stiffness: 220 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-gray-800 w-full max-w-3xl h-full shadow-2xl flex flex-col"
            >
                {/* Header */}
                <div className="p-6 md:p-7 border-b border-gray-100 dark:border-gray-700 flex items-start justify-between gap-4 bg-gray-50/70 dark:bg-gray-900/50">
                    <div className="flex items-center gap-4 min-w-0">
                        <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary shrink-0">
                            <Building2 size={28} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white leading-tight truncate">
                                {cust.legal_name}
                            </h2>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="font-mono text-xs font-bold text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 px-2 py-0.5 rounded-md border border-gray-200 dark:border-gray-700">
                                    {cust.rif}
                                </span>
                                <span
                                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                                        cust.iva_condition !== 'Contribuyente Ordinario'
                                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300'
                                            : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                    }`}
                                >
                                    {cust.iva_condition}
                                </span>
                                {cust.trade_name && (
                                    <span className="text-xs text-gray-400">({cust.trade_name})</span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {onEdit && (
                            <button
                                onClick={() => onEdit(cust)}
                                className="px-3.5 py-2 text-xs font-bold text-primary bg-primary/10 hover:bg-primary hover:text-white rounded-xl transition-all"
                            >
                                Editar
                            </button>
                        )}
                        <button
                            onClick={onClose}
                            className="p-2.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-all"
                        >
                            <X size={20} className="text-gray-400" />
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                        <Loader2 className="animate-spin text-primary" size={38} />
                        <p className="text-sm font-medium">Calculando KPIs y estado de cuenta en tiempo real...</p>
                    </div>
                ) : (
                    <div className="flex-1 overflow-y-auto custom-scrollbar p-6 md:p-7 space-y-6">
                        {/* Export Statement Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800">
                            <div>
                                <div className="text-xs font-black text-indigo-900 dark:text-indigo-200 uppercase tracking-wider">
                                    Estado de Cuenta del Cliente
                                </div>
                                <div className="text-[11px] text-indigo-600 dark:text-indigo-300">
                                    Incluye facturas abiertas, antigüedad de saldos (0-15, 16-30, +30 días) y retenciones pendientes
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={downloadingPdf}
                                    onClick={handleDownloadStatementPdf}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50"
                                >
                                    {downloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                                    PDF
                                </button>
                                <button
                                    type="button"
                                    disabled={downloadingXlsx}
                                    onClick={handleDownloadStatementXlsx}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50"
                                >
                                    {downloadingXlsx ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                                    Excel (.xlsx)
                                </button>
                            </div>
                        </div>

                        {/* 5 Real-time Customer KPIs */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-900/15 border border-emerald-100 dark:border-emerald-800 space-y-1">
                                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                    <CreditCard size={12} /> Crédito Disponible ($)
                                </div>
                                <div className="text-xl font-black text-gray-900 dark:text-white">
                                    {creditLimit > 0 ? fmtUsd(kpis.available_credit_usd) : 'Sin cupo'}
                                </div>
                                <div className="text-[11px] text-gray-500">
                                    Límite: {fmtUsd(creditLimit)} · {cust.credit_days}d
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-900/15 border border-blue-100 dark:border-blue-800 space-y-1">
                                <div className="text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1">
                                    <Wallet size={12} /> Saldo Por Cobrar Total
                                </div>
                                <div className="text-xl font-black text-gray-900 dark:text-white">
                                    {fmtUsd(kpis.total_receivable_usd)}
                                </div>
                                <div className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                                    {fmtBs(kpis.total_receivable_ves)}
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-red-50/70 dark:bg-red-900/15 border border-red-100 dark:border-red-800 space-y-1">
                                <div className="text-[10px] font-black uppercase tracking-wider text-red-700 dark:text-red-400 flex items-center gap-1">
                                    <AlertTriangle size={12} /> Saldo Vencido
                                </div>
                                <div className="text-xl font-black text-red-600 dark:text-red-400">
                                    {fmtUsd(kpis.overdue_balance_usd)}
                                </div>
                                <div className="text-[11px] text-gray-500">
                                    {kpis.overdue_invoices_count || 0} factura(s) en mora
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-teal-50/70 dark:bg-teal-900/15 border border-teal-100 dark:border-teal-800 space-y-1">
                                <div className="text-[10px] font-black uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1">
                                    <Sparkles size={12} /> Saldo a Favor / Anticipos
                                </div>
                                <div className="text-xl font-black text-teal-700 dark:text-teal-300">
                                    {fmtUsd(kpis.credit_balance_usd)}
                                </div>
                                <div className="text-[11px] text-gray-500">
                                    {fmtBs(kpis.credit_balance_ves)} disponibles
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-purple-50/70 dark:bg-purple-900/15 border border-purple-100 dark:border-purple-800 space-y-1 sm:col-span-2">
                                <div className="text-[10px] font-black uppercase tracking-wider text-purple-700 dark:text-purple-400 flex items-center gap-1">
                                    <ShieldCheck size={12} /> Retenciones Pendientes por Recibir
                                </div>
                                <div className="flex items-baseline gap-3">
                                    <div className="text-xl font-black text-purple-700 dark:text-purple-300">
                                        {fmtUsd(kpis.pending_retentions_usd)}
                                    </div>
                                    <div className="text-xs font-bold text-gray-500">
                                        ({fmtBs(kpis.pending_retentions_ves)})
                                    </div>
                                </div>
                                <div className="text-[11px] text-gray-500">
                                    IVA ({cust.iva_retention_percentage || 0}%) · ISLR ({cust.applies_islr_retention ? `${cust.islr_retention_percentage}%` : 'No aplica'})
                                </div>
                            </div>
                        </div>

                        {/* Credit Utilization + Aging Strip */}
                        {creditLimit > 0 && (
                            <div className="p-4 bg-gray-50 dark:bg-gray-900/50 rounded-2xl border border-gray-100 dark:border-gray-700 space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-gray-700 dark:text-gray-300">
                                        Uso de Cupo de Crédito ({cust.credit_control_policy === 'block' ? 'Bloqueo Activo' : 'Solo Advertencia'})
                                    </span>
                                    <span className="font-black text-gray-900 dark:text-white">
                                        {fmtUsd(kpis.total_receivable_usd)} / {fmtUsd(creditLimit)} ({usedRatio.toFixed(0)}%)
                                    </span>
                                </div>
                                <div className="h-2 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                                    <div
                                        className={`h-full transition-all ${usedRatio >= 90 ? 'bg-red-500' : usedRatio >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                        style={{ width: `${usedRatio}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Aging Buckets */}
                        <div className="grid grid-cols-4 gap-2.5 text-center">
                            <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700">
                                <div className="text-[10px] font-bold text-gray-400 uppercase">Vigente</div>
                                <div className="text-sm font-black text-gray-900 dark:text-white mt-0.5">{fmtUsd(kpis.aging_current_usd)}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-900/15 border border-amber-100 dark:border-amber-800">
                                <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">0 - 15 días</div>
                                <div className="text-sm font-black text-amber-700 dark:text-amber-300 mt-0.5">{fmtUsd(kpis.aging_0_15_usd)}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-orange-50/60 dark:bg-orange-900/15 border border-orange-100 dark:border-orange-800">
                                <div className="text-[10px] font-bold text-orange-700 dark:text-orange-300 uppercase">16 - 30 días</div>
                                <div className="text-sm font-black text-orange-700 dark:text-orange-300 mt-0.5">{fmtUsd(kpis.aging_16_30_usd)}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-red-50/60 dark:bg-red-900/15 border border-red-100 dark:border-red-800">
                                <div className="text-[10px] font-bold text-red-700 dark:text-red-300 uppercase">+30 días</div>
                                <div className="text-sm font-black text-red-600 dark:text-red-400 mt-0.5">{fmtUsd(kpis.aging_over_30_usd)}</div>
                            </div>
                        </div>

                        {/* Tabs */}
                        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-900 p-1 rounded-2xl">
                            {[
                                { id: 'invoices', label: `Facturas (${invoices.length})` },
                                { id: 'banks', label: `Bancos (${cust.bank_accounts?.length || 0})` },
                                { id: 'credits', label: `Anticipos (${creditLedger.length})` },
                                { id: 'info', label: 'Perfil Fiscal' },
                            ].map((t) => (
                                <button
                                    key={t.id}
                                    onClick={() => setActiveTab(t.id as any)}
                                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                                        activeTab === t.id
                                            ? 'bg-white dark:bg-gray-800 text-primary shadow-sm'
                                            : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                                    }`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        {/* Tab Content */}
                        {activeTab === 'invoices' && (
                            <div className="space-y-3">
                                {invoices.length === 0 ? (
                                    <div className="py-12 text-center text-gray-400 text-sm">
                                        <Receipt size={36} className="mx-auto mb-2 opacity-30" />
                                        No hay facturas emitidas para este cliente.
                                    </div>
                                ) : (
                                    invoices.map((inv: any) => (
                                        <div
                                            key={inv.id}
                                            className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 flex items-center justify-between gap-4"
                                        >
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono font-black text-sm text-gray-900 dark:text-white">
                                                        {inv.invoice_number}
                                                    </span>
                                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${getStatusBadge(inv.status)}`}>
                                                        {inv.status}
                                                    </span>
                                                    {inv.days_overdue > 0 && (
                                                        <span className="text-[10px] font-bold text-red-600 flex items-center gap-0.5">
                                                            <Clock size={10} /> {inv.days_overdue}d mora
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-gray-500 mt-1">
                                                    Emisión: {inv.issue_date} · Vence: {inv.due_date} · Tasa BCV: {Number(inv.exchange_rate || 0).toFixed(2)}
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className="text-sm font-black text-gray-900 dark:text-white">
                                                    {fmtDoc(inv.total_amount, inv.currency)}
                                                </div>
                                                <div className={`text-xs font-bold ${Number(inv.balance_due) > 0.009 ? 'text-red-600' : 'text-emerald-600'}`}>
                                                    Saldo: {fmtDoc(inv.balance_due, inv.currency)}
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {activeTab === 'banks' && (
                            <div className="space-y-3">
                                {(cust.bank_accounts || []).length === 0 ? (
                                    <div className="py-12 text-center text-gray-400 text-sm">
                                        <Landmark size={36} className="mx-auto mb-2 opacity-30" />
                                        Sin cuentas bancarias registradas para este cliente.
                                    </div>
                                ) : (
                                    cust.bank_accounts.map((b: any) => (
                                        <div
                                            key={b.id}
                                            className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 flex items-center justify-between"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 flex items-center justify-center">
                                                    <Landmark size={18} />
                                                </div>
                                                <div>
                                                    <div className="font-bold text-sm text-gray-900 dark:text-white">
                                                        {b.bank_platform}{' '}
                                                        <span className="text-[10px] font-black px-2 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 ml-1">
                                                            {b.currency}
                                                        </span>
                                                    </div>
                                                    <div className="font-mono text-xs text-gray-600 dark:text-gray-300 mt-0.5">
                                                        {b.account_identifier}
                                                    </div>
                                                    <div className="text-[11px] text-gray-400">Titular: {b.account_holder}</div>
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {activeTab === 'credits' && (
                            <div className="space-y-3">
                                {creditLedger.length === 0 ? (
                                    <div className="py-12 text-center text-gray-400 text-sm">
                                        <Sparkles size={36} className="mx-auto mb-2 opacity-30" />
                                        No hay movimientos de saldo a favor o anticipos registrados.
                                    </div>
                                ) : (
                                    creditLedger.map((entry: any) => (
                                        <div
                                            key={entry.id}
                                            className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 flex items-center justify-between"
                                        >
                                            <div>
                                                <div className="text-xs font-bold text-gray-900 dark:text-white">{entry.description}</div>
                                                <div className="text-[11px] text-gray-400 mt-0.5">
                                                    {entry.entry_date} · Tasa BCV: {Number(entry.exchange_rate || 0).toFixed(2)}
                                                </div>
                                            </div>
                                            <div className={`text-right font-black text-sm ${entry.entry_type === 'CREDIT' ? 'text-emerald-600' : 'text-orange-600'}`}>
                                                {entry.entry_type === 'CREDIT' ? '+' : '-'}
                                                {fmtUsd(entry.amount_usd)}
                                                <div className="text-[10px] font-medium text-gray-400">{fmtBs(entry.amount_ves)}</div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {activeTab === 'info' && (
                            <div className="p-5 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 space-y-3 text-sm">
                                <div className="flex items-start gap-2.5">
                                    <MapPin size={16} className="text-primary shrink-0 mt-0.5" />
                                    <div>
                                        <div className="text-[10px] font-black uppercase text-gray-400">Dirección Fiscal</div>
                                        <div className="text-gray-800 dark:text-gray-200">{cust.fiscal_address}</div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-200 dark:border-gray-700">
                                    <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                                        <Phone size={14} className="text-gray-400" /> {cust.phone || 'Sin teléfono'}
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                                        <Mail size={14} className="text-gray-400" /> Facturación: {cust.billing_email || '---'}
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                                        <Mail size={14} className="text-gray-400" /> Cobranzas: {cust.collections_email || '---'}
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                                        <CheckCircle2 size={14} className="text-emerald-500" /> Moneda Preferida: {cust.preferred_currency}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </motion.div>
        </div>
    );
}
