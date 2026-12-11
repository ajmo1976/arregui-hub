import React, { useState } from 'react';
import {
    X,
    Receipt,
    Printer,
    Download,
    Eye,
    Trash2,
    Loader2,
    CheckCircle2,
    Sparkles,
    Landmark,
    ExternalLink,
    ShieldCheck,
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';
import { useCurrency } from '../../contexts/CurrencyContext';

interface ReceiptBatchDetailModalProps {
    batch: any;
    onClose: () => void;
    onOpenInvoice?: (invoiceId: number) => void;
    onPreviewAsset?: (url: string, title: string) => void;
    onDeleted?: () => void;
}

const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateOnly = (iso?: string) => {
    if (!iso) return '---';
    const parts = String(iso).split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return iso;
};

const resolveAssetUrl = (url?: string | null) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${BACKEND_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

export default function ReceiptBatchDetailModal({
    batch,
    onClose,
    onOpenInvoice,
    onPreviewAsset,
    onDeleted,
}: ReceiptBatchDetailModalProps) {
    const { currency, canShowPrices, formatDocAmount, formatCurrencyValue } = useCurrency();
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [deleting, setDeleting] = useState(false);

    const payCur = (batch.payment_currency || 'VES').toUpperCase() === 'VES' ? 'VES' : 'USD';
    const batchRate = Number(batch.exchange_rate || 0);
    const apps: any[] = batch.applications || [];
    const depositedPrimary =
        currency === 'VES'
            ? formatCurrencyValue(
                Number(batch.total_amount_received_ves || 0) > 0
                    ? batch.total_amount_received_ves
                    : (payCur === 'VES' ? batch.total_amount_received : Number(batch.total_amount_received || 0) * batchRate),
                'VES'
            )
            : formatCurrencyValue(
                Number(batch.total_amount_received_usd || 0) > 0
                    ? batch.total_amount_received_usd
                    : (payCur === 'USD' ? batch.total_amount_received : batchRate > 0 ? Number(batch.total_amount_received || 0) / batchRate : 0),
                'USD'
            );
    const depositedSecondary =
        payCur !== currency
            ? `Orig: ${formatCurrencyValue(batch.total_amount_received, payCur)}`
            : `Ref: ${payCur === 'VES' ? formatCurrencyValue(batch.total_amount_received_usd, 'USD') : formatCurrencyValue(batch.total_amount_received_ves, 'VES')}`;

    const handleOpenPdf = async (download: boolean) => {
        setLoadingPdf(true);
        try {
            const res = await inventoryApi.getSalesReceiptBatchPdfBlob(batch.id, download);
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            if (download) {
                const a = document.createElement('a');
                a.href = url;
                a.download = `${batch.receipt_number}.pdf`;
                document.body.appendChild(a);
                a.click();
                a.remove();
            } else {
                window.open(url, '_blank');
            }
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al generar el Recibo Consolidado PDF');
        } finally {
            setLoadingPdf(false);
        }
    };

    const handleDeleteBatch = async () => {
        const msg =
            apps.length > 1
                ? `¿Eliminar el Recibo Consolidado ${batch.receipt_number}? Se revertirán los cobros de las ${apps.length} facturas del lote y cualquier saldo a favor generado.`
                : `¿Eliminar el Recibo ${batch.receipt_number}? Se revertirá el cobro y cualquier saldo a favor asociado.`;
        if (!window.confirm(msg)) return;
        setDeleting(true);
        try {
            await inventoryApi.deleteSalesReceiptBatch(batch.id);
            toast.success(`Recibo ${batch.receipt_number} eliminado y saldos recalculados.`);
            if (onDeleted) onDeleted();
            onClose();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al eliminar el recibo');
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm z-[95] flex items-center justify-center p-4 overflow-y-auto"
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-gray-200 dark:border-gray-700 animate-in fade-in zoom-in-95 duration-200"
            >
                {/* Header */}
                <div className="px-6 py-4 bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center">
                            <Receipt size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-lg font-black text-gray-900 dark:text-white font-mono">
                                    {batch.receipt_number}
                                </h2>
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                                    {apps.length > 1 ? `Lote Consolidado · ${apps.length} Facturas` : 'Recibo de Cobro'}
                                </span>
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {batch.customer_name} ({batch.customer_rif}) · Fecha: <strong>{formatDateOnly(batch.payment_date)}</strong>
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 text-gray-400 hover:bg-white dark:hover:bg-gray-800 rounded-xl"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
                    {/* Transaction Meta Strip */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                            <div className="text-[10px] font-black uppercase text-gray-400">Banco / Método</div>
                            <div className="text-xs font-black text-gray-900 dark:text-white mt-0.5 flex items-center gap-1">
                                <Landmark size={12} className="text-emerald-600 shrink-0" />
                                {batch.destination_account}
                            </div>
                            <div className="text-[11px] text-gray-500">{batch.payment_method}</div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                            <div className="text-[10px] font-black uppercase text-gray-400">Referencia / Tasa</div>
                            <div className="text-xs font-mono font-black text-gray-900 dark:text-white mt-0.5">
                                {batch.reference_number || '---'}
                            </div>
                            <div className="text-[11px] text-blue-600 font-mono">
                                BCV: Bs. {Number(batch.exchange_rate || 0).toFixed(4)}
                            </div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                            <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">Total Depositado</div>
                            <div className="text-sm font-mono font-black text-emerald-800 dark:text-emerald-200 mt-0.5">
                                {depositedPrimary}
                            </div>
                            <div className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 font-mono">
                                {depositedSecondary}
                            </div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
                            <div className="text-[10px] font-black uppercase text-gray-400">Conciliación</div>
                            {Math.abs(Number(batch.total_exchange_diff_ves || 0)) >= 0.01 ? (
                                <div className={`text-xs font-mono font-black mt-0.5 ${Number(batch.total_exchange_diff_ves) > 0 ? 'text-emerald-600' : 'text-orange-600'}`}>
                                    Dif: {canShowPrices ? `${Number(batch.total_exchange_diff_ves) > 0 ? '+' : ''}${fmtBs(batch.total_exchange_diff_ves)}` : '***'}
                                </div>
                            ) : (
                                <div className="text-xs font-bold text-gray-500 mt-0.5">Sin dif. cambiario</div>
                            )}
                            {Number(batch.overpayment_usd || 0) > 0.009 && (
                                <div className="text-[10px] font-black text-teal-600 flex items-center gap-1 mt-0.5">
                                    <Sparkles size={10} /> Saldo a Favor: +
                                    {currency === 'VES'
                                        ? formatCurrencyValue(
                                            Number(batch.overpayment_ves || 0) > 0
                                                ? batch.overpayment_ves
                                                : Number(batch.overpayment_usd || 0) * batchRate,
                                            'VES'
                                        )
                                        : formatCurrencyValue(batch.overpayment_usd, 'USD')}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Applications Table */}
                    <div className="rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                        <div className="px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 text-xs font-black uppercase tracking-wider text-gray-600 dark:text-gray-300">
                            Facturas Liquidadas en este Lote ({apps.length})
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-gray-50/60 dark:bg-gray-900/40 text-[10px] font-black uppercase text-gray-500 border-b border-gray-100 dark:border-gray-700">
                                    <tr>
                                        <th className="px-4 py-2.5">N° Factura</th>
                                        <th className="px-3 py-2.5">Fecha</th>
                                        <th className="px-3 py-2.5 text-right">Total Factura</th>
                                        <th className="px-3 py-2.5">Ret. IVA + N° SENIAT</th>
                                        <th className="px-3 py-2.5 text-right">Ret. ISLR</th>
                                        <th className="px-3 py-2.5 text-right">Monto Aplicado</th>
                                        <th className="px-4 py-2.5 text-right">Saldo Restante</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {apps.map((app) => {
                                        const icur = app.invoice_currency || 'USD';
                                        const appRate = Number(app.invoice_exchange_rate || 0) || batchRate;
                                        const totalAppliedHere = Number(app.amount_applied_to_invoice || 0) + Number(app.credit_balance_used || 0);
                                        return (
                                            <tr key={app.receipt_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                                                <td className="px-4 py-3">
                                                    {onOpenInvoice ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                onClose();
                                                                onOpenInvoice(app.invoice_id);
                                                            }}
                                                            className="font-mono font-black text-primary hover:underline inline-flex items-center gap-1"
                                                        >
                                                            {app.invoice_number}
                                                            <ExternalLink size={10} />
                                                        </button>
                                                    ) : (
                                                        <span className="font-mono font-black text-gray-900 dark:text-white">
                                                            {app.invoice_number}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-gray-500">{formatDateOnly(app.issue_date)}</td>
                                                <td className="px-3 py-3 text-right font-mono">{formatDocAmount(app.invoice_total, icur, appRate)}</td>
                                                <td className="px-3 py-3">
                                                    {Number(app.iva_retention_amount || 0) > 0 ? (
                                                        <div>
                                                            <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                                                                {formatDocAmount(app.iva_retention_amount, icur, appRate)}
                                                            </span>
                                                            {app.iva_retention_number && (
                                                                <div className="text-[10px] font-mono text-gray-500">
                                                                    Comp: {app.iva_retention_number}
                                                                </div>
                                                            )}
                                                            {app.iva_retention_proof_url && onPreviewAsset && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        onPreviewAsset(
                                                                            resolveAssetUrl(app.iva_retention_proof_url),
                                                                            `Comprobante Ret. IVA · ${app.iva_retention_number}`
                                                                        )
                                                                    }
                                                                    className="text-[10px] font-bold text-purple-600 hover:underline inline-flex items-center gap-1 mt-0.5"
                                                                >
                                                                    <ShieldCheck size={10} /> Ver Comprobante
                                                                </button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-gray-400">---</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-3 text-right font-mono">
                                                    {Number(app.islr_retention_amount || 0) > 0
                                                        ? formatDocAmount(app.islr_retention_amount, icur, appRate)
                                                        : '---'}
                                                </td>
                                                <td className="px-3 py-3 text-right font-mono font-black text-gray-900 dark:text-white">
                                                    {formatDocAmount(totalAppliedHere, icur, appRate)}
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    {Number(app.invoice_balance_after || 0) <= 0.009 ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">
                                                            <CheckCircle2 size={10} /> CANCELADA
                                                        </span>
                                                    ) : (
                                                        <span className="font-mono font-bold text-amber-600">
                                                            {formatDocAmount(app.invoice_balance_after, icur, appRate)}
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

                    {/* Shared Bank Capture Preview */}
                    {batch.proof_image_url && (
                        <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-900/15 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-3">
                            <div className="text-xs text-blue-900 dark:text-blue-200">
                                <div className="font-black">Capture Bancario Compartido</div>
                                <div className="text-[11px] text-blue-700/80 dark:text-blue-300/80">
                                    Anexado automáticamente en la página 2 del Recibo Consolidado PDF y en la Carpeta Contable de cada factura.
                                </div>
                            </div>
                            {onPreviewAsset && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onPreviewAsset(
                                            resolveAssetUrl(batch.proof_image_url),
                                            `Capture Bancario · ${batch.receipt_number}`
                                        )
                                    }
                                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
                                >
                                    <Eye size={14} /> Ver Capture
                                </button>
                            )}
                        </div>
                    )}

                    {batch.observations && (
                        <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300">
                            <strong>Observaciones:</strong> {batch.observations}
                        </div>
                    )}
                </div>

                {/* Footer Actions */}
                <div className="px-6 py-4 bg-gray-50 dark:bg-gray-800/60 border-t border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDeleteBatch}
                        className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl"
                    >
                        {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        Eliminar Lote de Cobro
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={loadingPdf}
                            onClick={() => handleOpenPdf(false)}
                            className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold hover:bg-gray-50"
                        >
                            {loadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} className="text-emerald-600" />}
                            Ver Recibo Consolidado PDF
                        </button>
                        <button
                            type="button"
                            disabled={loadingPdf}
                            onClick={() => handleOpenPdf(true)}
                            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/20"
                        >
                            <Download size={14} /> Descargar PDF
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
