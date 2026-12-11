import React, { useState, useEffect, useCallback } from 'react';
import {
    Wallet,
    AlertTriangle,
    Clock,
    CheckCircle2,
    Search,
    SlidersHorizontal,
    Plus,
    Loader2,
    Calendar,
    RotateCcw,
    X,
    Eye,
    ArrowLeft,
    FileText,
    Printer,
    Download,
    Trash2,
    Ban,
    ShieldCheck,
    Settings2,
    FolderArchive,
    ExternalLink,
    TrendingUp,
    Sparkles,
    Receipt,
    Package,
    UtensilsCrossed,
    Pencil,
    Layers,
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';
import { useCurrency } from '../../contexts/CurrencyContext';
import SalesInvoiceForm from './SalesInvoiceForm';
import CollectionModal from './CollectionModal';
import BatchCollectionModal from './BatchCollectionModal';
import ReceiptBatchDetailModal from './ReceiptBatchDetailModal';

const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const resolveAssetUrl = (url?: string | null) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${BACKEND_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

const formatDateOnly = (iso?: string) => {
    if (!iso) return '---';
    const parts = String(iso).split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return iso;
};

interface ReceivablesViewProps {
    initialSelectedInvoiceId?: number | null;
    onClearRoute?: () => void;
    onNavigateToService?: (eventId: number) => void;
}

export default function ReceivablesView({
    initialSelectedInvoiceId,
    onClearRoute,
    onNavigateToService,
}: ReceivablesViewProps = {}) {
    const { currency, exchangeRate, canShowPrices, formatDocAmount, formatCurrencyValue } = useCurrency();
    const [loading, setLoading] = useState(true);
    const [dashboard, setDashboard] = useState<any>(null);
    const [invoices, setInvoices] = useState<any[]>([]);
    const [customers, setCustomers] = useState<any[]>([]);
    const [banks, setBanks] = useState<any[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<any[]>([]);

    // Filters
    const [search, setSearch] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const [statusFilter, setStatusFilter] = useState('');
    const [customerFilter, setCustomerFilter] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [dueFilter, setDueFilter] = useState<'' | 'overdue' | 'due_soon_7d'>('');

    // Modals / Views
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [editingInvoice, setEditingInvoice] = useState<any>(null);
    const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [showCollectionModal, setShowCollectionModal] = useState(false);
    const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<number[]>([]);
    const [showBatchCollectionModal, setShowBatchCollectionModal] = useState(false);
    const [selectedReceiptBatch, setSelectedReceiptBatch] = useState<any>(null);
    const [showCorrelativesModal, setShowCorrelativesModal] = useState(false);
    const [correlativesForm, setCorrelativesForm] = useState<any>(null);
    const [savingCorrelatives, setSavingCorrelatives] = useState(false);

    // PDF states
    const [pdfLoadingKey, setPdfLoadingKey] = useState<string | null>(null);
    const [previewAsset, setPreviewAsset] = useState<{ url: string; title: string } | null>(null);
    const [previewLoadError, setPreviewLoadError] = useState(false);

    useEffect(() => {
        setPreviewLoadError(false);
    }, [previewAsset?.url]);

    // Void modal
    const [showVoidModal, setShowVoidModal] = useState(false);
    const [voidReason, setVoidReason] = useState('');
    const [voiding, setVoiding] = useState(false);

    const fetchAll = useCallback(async (overrideFilters?: {
        status?: string;
        customer_id?: string;
        start_date?: string;
        end_date?: string;
        due_filter?: '' | 'overdue' | 'due_soon_7d';
    }) => {
        setLoading(true);
        try {
            const st = overrideFilters?.status !== undefined ? overrideFilters.status : statusFilter;
            const cid = overrideFilters?.customer_id !== undefined ? overrideFilters.customer_id : customerFilter;
            const sd = overrideFilters?.start_date !== undefined ? overrideFilters.start_date : startDate;
            const ed = overrideFilters?.end_date !== undefined ? overrideFilters.end_date : endDate;
            const df = overrideFilters?.due_filter !== undefined ? overrideFilters.due_filter : dueFilter;

            const params: Record<string, any> = {};
            if (st) params.status = st;
            if (cid) params.customer_id = parseInt(cid);
            if (sd) params.start_date = sd;
            if (ed) params.end_date = ed;
            if (df) params.due_filter = df;

            const [dashRes, invRes] = await Promise.all([
                inventoryApi.getReceivablesDashboard(),
                inventoryApi.getSalesInvoices(params),
            ]);
            setDashboard(dashRes.data);
            setInvoices(invRes.data || []);
        } catch (err) {
            toast.error('Error al cargar Cuentas por Cobrar');
        } finally {
            setLoading(false);
        }
    }, [statusFilter, customerFilter, startDate, endDate, dueFilter]);

    useEffect(() => {
        const init = async () => {
            try {
                const [custRes, bankRes, pmRes] = await Promise.all([
                    inventoryApi.getCustomers({ include_kpis: false }),
                    inventoryApi.getParameters('bank').catch(() => ({ data: [] })),
                    inventoryApi.getParameters('payment_method').catch(() => ({ data: [] })),
                ]);
                setCustomers(custRes.data || []);
                setBanks((bankRes.data || []).filter((b: any) => b.is_active));
                setPaymentMethods((pmRes.data || []).filter((p: any) => p.is_active));
            } catch {
                // non-blocking
            }
            fetchAll();
        };
        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const openDetail = async (invoiceId: number) => {
        setDetailLoading(true);
        try {
            const res = await inventoryApi.getSalesInvoice(invoiceId);
            setSelectedInvoice(res.data);
        } catch {
            toast.error('Error al cargar detalle de factura');
        } finally {
            setDetailLoading(false);
        }
    };

    const openEdit = async (invoiceId: number) => {
        setDetailLoading(true);
        try {
            const res = await inventoryApi.getSalesInvoice(invoiceId);
            setEditingInvoice(res.data);
        } catch {
            toast.error('Error al cargar la factura para editar');
        } finally {
            setDetailLoading(false);
        }
    };

    const openReceiptBatch = async (batchId: number) => {
        try {
            const res = await inventoryApi.getSalesReceiptBatch(batchId);
            setSelectedReceiptBatch(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al cargar el recibo de cobro consolidado');
        }
    };

    const isInvoiceSelectable = (inv: any) =>
        (inv.status === 'Pendiente' || inv.status === 'Cobrada Parcialmente' || inv.status === 'Vencida') &&
        Number(inv.balance_due || 0) > 0.009;

    const toggleSelectInvoice = (invId: number) => {
        setSelectedInvoiceIds((prev) =>
            prev.includes(invId) ? prev.filter((id) => id !== invId) : [...prev, invId]
        );
    };

    useEffect(() => {
        if (initialSelectedInvoiceId) {
            openDetail(initialSelectedInvoiceId);
            if (onClearRoute) onClearRoute();
        }
    }, [initialSelectedInvoiceId, onClearRoute]);

    const openCorrelativesModal = async () => {
        try {
            const res = await inventoryApi.getReceivablesCorrelatives();
            setCorrelativesForm(res.data);
            setShowCorrelativesModal(true);
        } catch {
            toast.error('Error al cargar correlativos');
        }
    };

    const handleSaveCorrelatives = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!correlativesForm) return;
        setSavingCorrelatives(true);
        try {
            const res = await inventoryApi.updateReceivablesCorrelatives({
                invoice_prefix: correlativesForm.invoice_prefix,
                invoice_last_correlative: Number(correlativesForm.invoice_last_correlative || 0),
                invoice_padding: Number(correlativesForm.invoice_padding || 6),
                control_prefix: correlativesForm.control_prefix,
                control_last_correlative: Number(correlativesForm.control_last_correlative || 0),
                control_padding: Number(correlativesForm.control_padding || 6),
                receipt_last_correlative: Number(correlativesForm.receipt_last_correlative || 0),
            });
            setCorrelativesForm(res.data);
            toast.success('Correlativos actualizados.');
            setShowCorrelativesModal(false);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al guardar correlativos');
        } finally {
            setSavingCorrelatives(false);
        }
    };

    const handleOpenPdf = async (
        key: string,
        fetcher: () => Promise<any>,
        filename: string,
        download: boolean = false
    ) => {
        setPdfLoadingKey(key);
        try {
            const res = await fetcher();
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            if (download) {
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 15000);
                toast.success('Documento PDF descargado.');
            } else {
                const win = window.open(url, '_blank');
                if (!win) {
                    setPreviewAsset({ url, title: filename });
                }
            }
        } catch {
            toast.error('Error al generar documento PDF');
        } finally {
            setPdfLoadingKey(null);
        }
    };

    const handleDeleteReceipt = async (receiptId: number) => {
        if (!selectedInvoice) return;
        if (!window.confirm('¿Eliminar este recibo de cobro? El saldo de la factura y los anticipos del cliente se recalcularán automáticamente.')) return;
        try {
            const res = await inventoryApi.deleteSalesReceipt(selectedInvoice.id, receiptId);
            setSelectedInvoice(res.data);
            toast.success('Recibo eliminado y saldo recalculado.');
            fetchAll();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al eliminar recibo');
        }
    };

    const handleVoidInvoice = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedInvoice) return;
        setVoiding(true);
        try {
            const res = await inventoryApi.voidSalesInvoice(
                selectedInvoice.id,
                voidReason.trim() || 'Anulación solicitada por usuario'
            );
            setSelectedInvoice(res.data);
            setShowVoidModal(false);
            setVoidReason('');
            toast.success('Factura anulada y movimientos de Kardex revertidos.');
            fetchAll();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al anular factura');
        } finally {
            setVoiding(false);
        }
    };

    const handleClearFilters = () => {
        setStatusFilter('');
        setCustomerFilter('');
        setStartDate('');
        setEndDate('');
        setDueFilter('');
        fetchAll({ status: '', customer_id: '', start_date: '', end_date: '', due_filter: '' });
    };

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

    const displayedInvoices = invoices.filter((inv) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
            (inv.invoice_number || '').toLowerCase().includes(q) ||
            (inv.control_number || '').toLowerCase().includes(q) ||
            (inv.customer_name || '').toLowerCase().includes(q) ||
            (inv.customer_rif || '').toLowerCase().includes(q)
        );
    });

    if (showCreateForm || editingInvoice) {
        return (
            <SalesInvoiceForm
                editInvoice={editingInvoice}
                onClose={() => {
                    setShowCreateForm(false);
                    setEditingInvoice(null);
                }}
                onSuccess={(saved) => {
                    setShowCreateForm(false);
                    setEditingInvoice(null);
                    fetchAll();
                    if (saved?.id) openDetail(saved.id);
                }}
            />
        );
    }

    const latestRate = Number(dashboard?.latest_bcv_rate || exchangeRate || 0);
    const fmtView = (amount: number, docCurrency?: string | null, docRate?: number | null) =>
        formatDocAmount(amount, docCurrency, Number(docRate || 0) > 0 ? Number(docRate) : latestRate);
    const fmtPair = (usdVal: number, vesVal: number) => ({
        primary: currency === 'VES' ? formatCurrencyValue(vesVal, 'VES') : formatCurrencyValue(usdVal, 'USD'),
        secondary: currency === 'VES' ? formatCurrencyValue(usdVal, 'USD') : formatCurrencyValue(vesVal, 'VES'),
    });

    // --- DETAIL VIEW OF SELECTED SALES INVOICE ---
    if (selectedInvoice) {
        const inv = selectedInvoice;
        const cur = inv.currency || 'USD';
        const invRate = Number(inv.exchange_rate || 0) || latestRate;
        const isConverted = cur !== currency && invRate > 0;
        const isOpen = inv.status !== 'Anulada' && Number(inv.balance_due || 0) > 0.009;
        const invTotalPrimary =
            currency === 'VES'
                ? formatCurrencyValue(Number(inv.total_amount_ves || 0) > 0 ? inv.total_amount_ves : (cur === 'VES' ? inv.total_amount : Number(inv.total_amount || 0) * invRate), 'VES')
                : formatCurrencyValue(Number(inv.total_amount_usd || 0) > 0 ? inv.total_amount_usd : (cur === 'USD' ? inv.total_amount : invRate > 0 ? Number(inv.total_amount || 0) / invRate : 0), 'USD');
        const invTotalSecondary = isConverted
            ? `Orig: ${formatCurrencyValue(inv.total_amount, cur)}`
            : `Ref: ${cur === 'USD' ? formatCurrencyValue(inv.total_amount_ves, 'VES') : formatCurrencyValue(inv.total_amount_usd, 'USD')}`;

        return (
            <div className="p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300">
                {/* Top Detail Bar */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => setSelectedInvoice(null)}
                            className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                        >
                            <ArrowLeft size={16} /> Volver
                        </button>
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h1 className="text-2xl font-black text-gray-900 dark:text-white font-mono">
                                    Factura #{inv.invoice_number}
                                </h1>
                                <span className={`px-3 py-1 rounded-full text-xs font-black ${getStatusBadge(inv.status)}`}>
                                    {inv.status}
                                </span>
                                {inv.days_overdue > 0 && (
                                    <span className="px-2.5 py-1 rounded-full text-xs font-black bg-red-50 text-red-600 border border-red-200">
                                        {inv.days_overdue} días de mora
                                    </span>
                                )}
                                {isConverted && (
                                    <span
                                        className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                                        title={`Los montos se muestran en ${currency === 'VES' ? 'Bs.' : 'USD'} de forma referencial usando tasa BCV ${invRate.toFixed(4)}`}
                                    >
                                        Ref. en {currency === 'VES' ? 'Bs.' : 'USD'} · Orig: {cur === 'VES' ? 'Bs.' : 'USD'}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">
                                {inv.customer_name} ({inv.customer_rif})
                                {inv.concept ? (
                                    <> · Concepto: <strong>{inv.concept}</strong></>
                                ) : null}
                                {' '}· Emisión: {formatDateOnly(inv.issue_date)} · Vence: {formatDateOnly(inv.due_date)}
                            </p>
                            {inv.source_type === 'service' && (inv.service_event_ids?.length > 0) && (
                                <div className="flex flex-wrap items-center gap-2 mt-2">
                                    {inv.service_event_ids.map((sid: number) => (
                                        <button
                                            key={sid}
                                            type="button"
                                            onClick={() => onNavigateToService && onNavigateToService(sid)}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs font-black hover:bg-teal-100 transition-all"
                                            title="Abrir detalle operativo del Servicio"
                                        >
                                            <UtensilsCrossed size={12} />
                                            Origen: Servicio #{sid}
                                            <ExternalLink size={10} />
                                        </button>
                                    ))}
                                    {inv.service_reference_data?.cost_center && (
                                        <span className="text-xs font-bold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded-lg">
                                            C.C.: {inv.service_reference_data.cost_center}
                                        </span>
                                    )}
                                    {inv.service_reference_data?.responsible && (
                                        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                                            Solicita: <strong>{inv.service_reference_data.responsible}</strong>
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            disabled={pdfLoadingKey === 'invoice'}
                            onClick={() =>
                                handleOpenPdf(
                                    'invoice',
                                    () => inventoryApi.getSalesInvoicePdfBlob(inv.id, false),
                                    `Factura_Venta_${inv.invoice_number}.pdf`,
                                    false
                                )
                            }
                            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold hover:bg-gray-50"
                        >
                            {pdfLoadingKey === 'invoice' ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} className="text-blue-500" />}
                            Factura PDF
                        </button>

                        {inv.source_type === 'service' && inv.service_reference_data && (
                            <button
                                type="button"
                                disabled={pdfLoadingKey === 'service-annex'}
                                onClick={() =>
                                    handleOpenPdf(
                                        'service-annex',
                                        () => inventoryApi.getSalesInvoiceServiceAnnexPdfBlob(inv.id, false),
                                        `Anexo_Servicios_REL_${inv.invoice_number}.pdf`,
                                        false
                                    )
                                }
                                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 rounded-xl text-xs font-bold hover:bg-teal-100"
                                title="Descargar Anexo de Relación Detallada de Servicios (soporte sin N° de control)"
                            >
                                {pdfLoadingKey === 'service-annex' ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    <UtensilsCrossed size={14} />
                                )}
                                Anexo Servicios (PDF)
                            </button>
                        )}

                        <button
                            type="button"
                            disabled={pdfLoadingKey === 'packet'}
                            onClick={() =>
                                handleOpenPdf(
                                    'packet',
                                    () => inventoryApi.getSalesAccountingPacketBlob(inv.id, { download: true }),
                                    `Expediente_Venta_${inv.invoice_number}.pdf`,
                                    true
                                )
                            }
                            className="flex items-center gap-1.5 px-3.5 py-2.5 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 rounded-xl text-xs font-bold hover:bg-indigo-100"
                        >
                            {pdfLoadingKey === 'packet' ? <Loader2 size={14} className="animate-spin" /> : <FolderArchive size={14} />}
                            Carpeta Contable PDF
                        </button>

                        {inv.status !== 'Anulada' && (
                            <button
                                type="button"
                                onClick={() => setEditingInvoice(inv)}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-bold hover:bg-amber-100"
                            >
                                <Pencil size={14} /> Editar
                            </button>
                        )}

                        {inv.status !== 'Anulada' && (inv.receipts || []).length === 0 && (
                            <button
                                type="button"
                                onClick={() => setShowVoidModal(true)}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold hover:bg-red-100"
                            >
                                <Ban size={14} /> Anular
                            </button>
                        )}

                        {isOpen && (
                            <button
                                type="button"
                                onClick={() => setShowCollectionModal(true)}
                                className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-primary/20 active:scale-95 transition-all"
                            >
                                <Wallet size={15} /> Registrar Cobro
                            </button>
                        )}
                    </div>
                </div>

                {/* Financial Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
                        <div className="text-[10px] font-black text-gray-400 uppercase">Total Factura</div>
                        <div className="text-lg font-black text-gray-900 dark:text-white mt-0.5">{invTotalPrimary}</div>
                        <div className="text-[11px] text-blue-600 font-bold">
                            {invTotalSecondary}
                        </div>
                    </div>
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
                        <div className="text-[10px] font-black text-gray-400 uppercase">Cobrado / Anticipos</div>
                        <div className="text-lg font-black text-emerald-600 mt-0.5">{fmtView(inv.amount_collected, cur, invRate)}</div>
                        <div className="text-[11px] text-gray-400">
                            {isConverted && Number(inv.amount_collected || 0) > 0
                                ? `Orig: ${formatCurrencyValue(inv.amount_collected, cur)} · `
                                : ''}
                            BCV Emisión: {Number(inv.exchange_rate).toFixed(4)}
                        </div>
                    </div>
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
                        <div className="text-[10px] font-black text-gray-400 uppercase">Ret. IVA Recibida</div>
                        <div className="text-lg font-black text-purple-600 mt-0.5">{fmtView(inv.iva_retained, cur, invRate)}</div>
                        {Number(inv.expected_iva_retention || 0) > 0 && (
                            <div className="text-[11px] text-gray-400">Esp.: {fmtView(inv.expected_iva_retention, cur, invRate)}</div>
                        )}
                    </div>
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
                        <div className="text-[10px] font-black text-gray-400 uppercase">Ret. ISLR Recibida</div>
                        <div className="text-lg font-black text-indigo-600 mt-0.5">{fmtView(inv.islr_retained, cur, invRate)}</div>
                        {Number(inv.expected_islr_retention || 0) > 0 && (
                            <div className="text-[11px] text-gray-400">Esp.: {fmtView(inv.expected_islr_retention, cur, invRate)}</div>
                        )}
                    </div>
                    <div className="p-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
                        <div className="text-[10px] font-black text-gray-400 uppercase">Diferencial Cambiario</div>
                        <div
                            className={`text-lg font-black mt-0.5 ${
                                Number(inv.exchange_diff_ves || 0) >= 0 ? 'text-emerald-600' : 'text-orange-600'
                            }`}
                        >
                            {canShowPrices ? (
                                <>
                                    {Number(inv.exchange_diff_ves || 0) > 0 ? '+' : ''}
                                    {fmtBs(inv.exchange_diff_ves)}
                                </>
                            ) : '***'}
                        </div>
                        <div className="text-[11px] text-gray-400">
                            {Number(inv.exchange_diff_ves || 0) > 0
                                ? 'Ganancia cambiaria'
                                : Number(inv.exchange_diff_ves || 0) < 0
                                ? 'Pérdida cambiaria'
                                : 'Sin ajuste'}
                        </div>
                    </div>
                    <div
                        className={`p-4 rounded-2xl border ${
                            Number(inv.balance_due || 0) > 0.009
                                ? 'bg-red-50 dark:bg-red-900/15 border-red-200 dark:border-red-800'
                                : 'bg-emerald-50 dark:bg-emerald-900/15 border-emerald-200 dark:border-emerald-800'
                        }`}
                    >
                        <div className="text-[10px] font-black uppercase text-gray-500">Saldo Pendiente</div>
                        <div
                            className={`text-lg font-black mt-0.5 ${
                                Number(inv.balance_due || 0) > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                        >
                            {fmtView(inv.balance_due, cur, invRate)}
                        </div>
                        <div className="text-[11px] font-bold text-gray-500">
                            {Number(inv.balance_due || 0) <= 0.009
                                ? 'Liquidada en 0,00'
                                : isConverted
                                ? `Orig: ${formatCurrencyValue(inv.balance_due, cur)}`
                                : 'Abierta'}
                        </div>
                    </div>
                </div>

                {/* Items Table */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden shadow-sm">
                    <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between flex-wrap gap-2">
                        <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-white">
                            Detalle de Ítems ({inv.items?.length || 0})
                        </h3>
                        <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
                            <span>Exento: <strong>{fmtView(inv.subtotal_exempt, cur, invRate)}</strong></span>
                            <span>Base: <strong>{fmtView(inv.subtotal_taxable, cur, invRate)}</strong></span>
                            <span>IVA: <strong>{fmtView(inv.tax_amount, cur, invRate)}</strong></span>
                            {inv.apply_igtf && <span>IGTF 3%: <strong className="text-indigo-600">{fmtView(inv.igtf_amount, cur, invRate)}</strong></span>}
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs text-gray-500 uppercase">
                                <tr>
                                    <th className="px-6 py-3">Concepto / Producto</th>
                                    <th className="px-6 py-3 text-right">Cant.</th>
                                    <th className="px-6 py-3 text-right">Precio Unit.</th>
                                    <th className="px-6 py-3 text-center">IVA</th>
                                    <th className="px-6 py-3 text-right">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                {(inv.items || []).map((it: any) => (
                                    <tr key={it.id}>
                                        <td className="px-6 py-3.5">
                                            <div className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                                                {it.item_type === 'product' && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                                        <Package size={10} /> Kardex
                                                    </span>
                                                )}
                                                {it.description}
                                            </div>
                                        </td>
                                        <td className="px-6 py-3.5 text-right font-bold">{it.quantity}</td>
                                        <td className="px-6 py-3.5 text-right font-mono">{fmtView(it.unit_price, cur, invRate)}</td>
                                        <td className="px-6 py-3.5 text-center">
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300">
                                                {Number(it.tax_percentage) === 0 ? 'Exento' : `${it.tax_percentage}%`}
                                            </span>
                                        </td>
                                        <td className="px-6 py-3.5 text-right font-mono font-bold text-gray-900 dark:text-white">
                                            {fmtView(it.total, cur, invRate)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Receipts / Collections History */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden shadow-sm">
                    <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                        <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-white flex items-center gap-2">
                            <Receipt size={16} className="text-primary" />
                            Recibos de Cobro y Retenciones ({inv.receipts?.length || 0})
                        </h3>
                        {isOpen && (
                            <button
                                type="button"
                                onClick={() => setShowCollectionModal(true)}
                                className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                            >
                                <Plus size={14} /> Nuevo Cobro
                            </button>
                        )}
                    </div>

                    {(inv.receipts || []).length === 0 ? (
                        <div className="py-12 text-center text-gray-400 text-sm">
                            No hay cobros ni retenciones registrados para esta factura.
                        </div>
                    ) : (
                        <div className="divide-y divide-gray-100 dark:divide-gray-700">
                            {inv.receipts.map((r: any) => (
                                <div key={r.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-gray-50/70 dark:hover:bg-gray-700/20">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {r.batch_id ? (
                                                <button
                                                    type="button"
                                                    onClick={() => openReceiptBatch(r.batch_id)}
                                                    className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                                                    title="Ver detalle completo del Recibo de Cobro Consolidado"
                                                >
                                                    Recibo: {r.batch_receipt_number || r.receipt_number}
                                                    <ExternalLink size={11} />
                                                </button>
                                            ) : (
                                                <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                                                    Recibo: {r.receipt_number}
                                                </span>
                                            )}
                                            {Number(r.batch_invoice_count || 1) > 1 && (
                                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                                    Lote · {r.batch_invoice_count} facturas
                                                </span>
                                            )}
                                            <span className="text-xs text-gray-500">{formatDateOnly(r.payment_date)}</span>
                                            <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200">
                                                {r.destination_account} · {r.payment_method}
                                            </span>
                                            {r.reference_number && (
                                                <span className="font-mono text-xs text-gray-500">Ref: {r.reference_number}</span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            {Number(r.amount_received || 0) > 0 && (() => {
                                                const recCur = (r.payment_currency || 'VES').toUpperCase() === 'VES' ? 'VES' : 'USD';
                                                const recRate = Number(r.exchange_rate || 0) || invRate;
                                                const recDisplay =
                                                    currency === 'VES'
                                                        ? formatCurrencyValue(
                                                            Number(r.amount_received_ves || 0) > 0
                                                                ? r.amount_received_ves
                                                                : (recCur === 'VES' ? r.amount_received : Number(r.amount_received || 0) * recRate),
                                                            'VES'
                                                        )
                                                        : formatCurrencyValue(
                                                            Number(r.amount_received_usd || 0) > 0
                                                                ? r.amount_received_usd
                                                                : (recCur === 'USD' ? r.amount_received : recRate > 0 ? Number(r.amount_received || 0) / recRate : 0),
                                                            'USD'
                                                        );
                                                return (
                                                    <span className="font-bold text-gray-800 dark:text-gray-200">
                                                        Banco: {recDisplay}
                                                        {recCur !== currency && (
                                                            <span className="text-gray-500 font-normal">
                                                                {' '}(Orig: {formatCurrencyValue(r.amount_received, recCur)})
                                                            </span>
                                                        )}
                                                        {' '}· BCV {Number(r.exchange_rate).toFixed(4)}
                                                    </span>
                                                );
                                            })()}
                                            {Number(r.iva_retention_amount || 0) > 0 && (
                                                <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 font-bold">
                                                    Ret. IVA: {fmtView(r.iva_retention_amount, cur, r.exchange_rate || invRate)} · Comp. {r.iva_retention_number}
                                                </span>
                                            )}
                                            {Number(r.islr_retention_amount || 0) > 0 && (
                                                <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-bold">
                                                    Ret. ISLR: {fmtView(r.islr_retention_amount, cur, r.exchange_rate || invRate)}
                                                </span>
                                            )}
                                            {Math.abs(Number(r.exchange_diff_ves || 0)) >= 0.01 && (
                                                <span
                                                    className={`px-2 py-0.5 rounded font-bold ${
                                                        Number(r.exchange_diff_ves) > 0
                                                            ? 'bg-emerald-50 text-emerald-700'
                                                            : 'bg-orange-50 text-orange-700'
                                                    }`}
                                                >
                                                    Dif. Camb.: {canShowPrices ? `${Number(r.exchange_diff_ves) > 0 ? '+' : ''}${fmtBs(r.exchange_diff_ves)}` : '***'}
                                                </span>
                                            )}
                                            {Number(r.overpayment_usd || 0) > 0.009 && (
                                                <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 font-bold flex items-center gap-1">
                                                    <Sparkles size={11} /> Excedente a Favor:{' '}
                                                    {currency === 'VES'
                                                        ? formatCurrencyValue(
                                                            Number(r.overpayment_ves || 0) > 0
                                                                ? r.overpayment_ves
                                                                : Number(r.overpayment_usd || 0) * (Number(r.exchange_rate || 0) || invRate),
                                                            'VES'
                                                        )
                                                        : formatCurrencyValue(r.overpayment_usd, 'USD')}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3 pt-1">
                                            {r.proof_image_url && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setPreviewAsset({
                                                            url: resolveAssetUrl(r.proof_image_url),
                                                            title: `Capture de Cobro · ${r.receipt_number}`,
                                                        })
                                                    }
                                                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                                                >
                                                    <Eye size={12} /> Ver Capture
                                                </button>
                                            )}
                                            {r.iva_retention_proof_url && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setPreviewAsset({
                                                            url: resolveAssetUrl(r.iva_retention_proof_url),
                                                            title: `Comprobante Ret. IVA · ${r.iva_retention_number}`,
                                                        })
                                                    }
                                                    className="text-[11px] font-bold text-purple-600 hover:underline flex items-center gap-1"
                                                >
                                                    <ShieldCheck size={12} /> Ver PDF Ret. IVA
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            disabled={pdfLoadingKey === `rec-${r.id}`}
                                            onClick={() =>
                                                handleOpenPdf(
                                                    `rec-${r.id}`,
                                                    () =>
                                                        r.batch_id
                                                            ? inventoryApi.getSalesReceiptBatchPdfBlob(r.batch_id, false)
                                                            : inventoryApi.getSalesReceiptPdfBlob(r.id, false),
                                                    `${r.batch_receipt_number || r.receipt_number}.pdf`,
                                                    false
                                                )
                                            }
                                            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold hover:bg-emerald-100"
                                        >
                                            {pdfLoadingKey === `rec-${r.id}` ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                                            {Number(r.batch_invoice_count || 1) > 1 ? 'Recibo Consolidado PDF' : 'Recibo PDF'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteReceipt(r.id)}
                                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl"
                                            title="Eliminar recibo"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Collection Modal */}
                {showCollectionModal && (
                    <CollectionModal
                        invoice={inv}
                        latestBcvRate={Number(dashboard?.latest_bcv_rate || inv.exchange_rate || 1)}
                        banks={banks}
                        paymentMethods={paymentMethods}
                        onClose={() => setShowCollectionModal(false)}
                        onSuccess={() => {
                            setShowCollectionModal(false);
                            openDetail(inv.id);
                            fetchAll();
                        }}
                    />
                )}

                {/* Void Modal */}
                {showVoidModal && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[85] flex items-center justify-center p-4">
                        <form
                            onSubmit={handleVoidInvoice}
                            className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4"
                        >
                            <div className="flex items-center justify-between">
                                <h4 className="font-black text-gray-900 dark:text-white flex items-center gap-2">
                                    <Ban size={18} className="text-red-500" /> Anular Factura #{inv.invoice_number}
                                </h4>
                                <button type="button" onClick={() => setShowVoidModal(false)} className="text-gray-400">
                                    <X size={18} />
                                </button>
                            </div>
                            <p className="text-xs text-gray-500">
                                Si la factura descontó productos del inventario, el stock será revertido automáticamente al Kardex mediante una devolución.
                            </p>
                            <textarea
                                required
                                rows={3}
                                placeholder="Indica el motivo de la anulación..."
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none"
                                value={voidReason}
                                onChange={(e) => setVoidReason(e.target.value)}
                            />
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setShowVoidModal(false)} className="px-4 py-2 text-xs font-bold text-gray-500">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={voiding}
                                    className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-50"
                                >
                                    {voiding && <Loader2 size={14} className="animate-spin" />} Confirmar Anulación
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* Asset Preview Modal */}
                {previewAsset && (
                    <div className="fixed inset-0 bg-black/80 z-[110] flex items-center justify-center p-4" onClick={() => setPreviewAsset(null)}>
                        <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
                            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                                <h4 className="font-bold text-sm text-gray-900 dark:text-white">{previewAsset.title}</h4>
                                <div className="flex items-center gap-3">
                                    <a href={previewAsset.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                                        <ExternalLink size={14} /> Abrir original
                                    </a>
                                    <button type="button" onClick={() => setPreviewAsset(null)} className="p-1.5 text-gray-500">
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>
                            <div className="flex-1 overflow-y-auto p-6 bg-gray-100 dark:bg-gray-950">
                                {previewAsset.url.split('?')[0].toLowerCase().endsWith('.pdf') || previewAsset.url.startsWith('blob:') ? (
                                    <iframe src={previewAsset.url} title={previewAsset.title} className="w-full h-[75vh] rounded-xl bg-white" />
                                ) : previewLoadError ? (
                                    <div className="py-12 px-6 text-center bg-white dark:bg-gray-900 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-2">
                                        <p className="font-bold text-gray-900 dark:text-white text-sm">No se pudo visualizar el archivo adjunto</p>
                                        <p className="text-xs text-gray-500 dark:text-gray-400">El archivo no se encontró en el servidor o el enlace temporal expiró.</p>
                                    </div>
                                ) : (
                                    <img src={previewAsset.url} alt={previewAsset.title} onError={() => setPreviewLoadError(true)} className="w-full h-auto rounded-xl shadow" />
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {selectedReceiptBatch && (
                    <ReceiptBatchDetailModal
                        batch={selectedReceiptBatch}
                        onClose={() => setSelectedReceiptBatch(null)}
                        onOpenInvoice={(invId) => openDetail(invId)}
                        onPreviewAsset={(url, title) => setPreviewAsset({ url, title })}
                        onDeleted={() => {
                            fetchAll();
                            if (selectedInvoice?.id) openDetail(selectedInvoice.id);
                        }}
                    />
                )}
            </div>
        );
    }

    const selectableDisplayed = displayedInvoices.filter(isInvoiceSelectable);
    const allDisplayedSelected =
        selectableDisplayed.length > 0 &&
        selectableDisplayed.every((inv) => selectedInvoiceIds.includes(inv.id));
    const selectedInvoices = invoices.filter((inv) => selectedInvoiceIds.includes(inv.id) && isInvoiceSelectable(inv));
    const selectedCustomerIds = Array.from(new Set(selectedInvoices.map((inv) => inv.customer_id)));
    const hasMultipleCustomers = selectedCustomerIds.length > 1;
    const selectedTotalUsd = selectedInvoices.reduce((acc, inv) => {
        const bal = Number(inv.balance_due || 0);
        if ((inv.currency || 'USD') === 'VES') {
            return acc + (latestRate > 0 ? bal / latestRate : 0);
        }
        return acc + bal;
    }, 0);
    const selectedTotalVes = selectedInvoices.reduce((acc, inv) => {
        const bal = Number(inv.balance_due || 0);
        if ((inv.currency || 'USD') === 'VES') {
            return acc + bal;
        }
        return acc + bal * latestRate;
    }, 0);

    const kpiPorCobrar = fmtPair(dashboard?.total_por_cobrar_usd || 0, dashboard?.total_por_cobrar_ves || 0);
    const kpiVencido = fmtPair(dashboard?.vencido_usd || 0, dashboard?.vencido_ves || 0);
    const kpiPorVencer = fmtPair(dashboard?.por_vencer_7d_usd || 0, dashboard?.por_vencer_7d_ves || 0);
    const kpiCobradoMes = fmtPair(dashboard?.cobrado_mes_usd || 0, dashboard?.cobrado_mes_ves || 0);
    const selectedTotalPair = fmtPair(selectedTotalUsd, selectedTotalVes);

    // --- MAIN DASHBOARD & INVOICES LIST ---
    const activeFilterCount = [statusFilter, customerFilter, startDate, endDate, dueFilter].filter(Boolean).length;

    return (
        <div className="p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Page Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-1">
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
                        <Wallet size={30} className="text-primary" />
                        Gestión de Facturación y Cobranzas
                    </h1>
                    <p className="text-gray-500 dark:text-gray-400">
                        Emisión de facturas de venta, control de vencimientos, retenciones recibidas y diferencial cambiario BCV.
                    </p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                        type="button"
                        onClick={openCorrelativesModal}
                        className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700 text-sm font-bold"
                    >
                        <Settings2 size={17} className="text-primary" />
                        Correlativos
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowCreateForm(true)}
                        className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-md shadow-green-900/15 transition-all active:scale-95"
                    >
                        <Plus size={18} />
                        Nueva Factura de Venta
                    </button>
                </div>
            </div>

            {/* 4 Top KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/15 flex items-center justify-center">
                            <Wallet size={24} className="text-blue-500" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            Ref. {currency === 'VES' ? 'Bs.' : 'USD'}
                        </span>
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Total Por Cobrar</div>
                        <div className="text-2xl font-bold text-gray-900 dark:text-white">
                            {kpiPorCobrar.primary}
                        </div>
                        <div className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                            Ref: {kpiPorCobrar.secondary}
                        </div>
                    </div>
                </div>

                <div
                    onClick={() => {
                        const next = dueFilter === 'overdue' ? '' : 'overdue';
                        setDueFilter(next);
                        fetchAll({ due_filter: next });
                    }}
                    className={`bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border space-y-3 cursor-pointer select-none transition-all hover:shadow-md ${
                        dueFilter === 'overdue'
                            ? 'ring-2 ring-red-500 border-red-300 dark:border-red-700'
                            : 'border-gray-100 dark:border-gray-700'
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/15 flex items-center justify-center">
                            <AlertTriangle size={24} className="text-red-500" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            {dueFilter === 'overdue' ? 'Activo' : `${dashboard?.vencido_count || 0} fact.`}
                        </span>
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Vencido (En Mora)</div>
                        <div className="text-2xl font-bold text-red-600 dark:text-red-400">
                            {kpiVencido.primary}
                        </div>
                        <div className="text-xs font-bold text-red-500/80 mt-0.5">
                            Ref: {kpiVencido.secondary}
                        </div>
                    </div>
                </div>

                <div
                    onClick={() => {
                        const next = dueFilter === 'due_soon_7d' ? '' : 'due_soon_7d';
                        setDueFilter(next);
                        fetchAll({ due_filter: next });
                    }}
                    className={`bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border space-y-3 cursor-pointer select-none transition-all hover:shadow-md ${
                        dueFilter === 'due_soon_7d'
                            ? 'ring-2 ring-amber-500 border-amber-300 dark:border-amber-700'
                            : 'border-gray-100 dark:border-gray-700'
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-900/15 flex items-center justify-center">
                            <Clock size={24} className="text-amber-500" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            {dueFilter === 'due_soon_7d' ? 'Activo' : `${dashboard?.por_vencer_7d_count || 0} fact.`}
                        </span>
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Por Vencer (Próx. 7 días)</div>
                        <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                            {kpiPorVencer.primary}
                        </div>
                        <div className="text-xs font-bold text-amber-600/80 mt-0.5">
                            Ref: {kpiPorVencer.secondary}
                        </div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-900/15 flex items-center justify-center">
                            <CheckCircle2 size={24} className="text-emerald-500" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            {dashboard?.cobrado_mes_count || 0} cobro(s)
                        </span>
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Cobrado en el Mes</div>
                        <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                            {kpiCobradoMes.primary}
                        </div>
                        <div className="text-xs font-bold text-emerald-600/80 mt-0.5">
                            Ref: {kpiCobradoMes.secondary}
                        </div>
                    </div>
                </div>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="space-y-4">
                <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    <div className="relative flex-1 max-w-lg">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder="Buscar por N° Factura, N° Control, Cliente o RIF..."
                            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowFilters((p) => !p)}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition-all ${
                                showFilters || activeFilterCount > 0
                                    ? 'bg-primary/10 border-primary text-primary'
                                    : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'
                            }`}
                        >
                            <SlidersHorizontal size={16} />
                            Filtros
                            {activeFilterCount > 0 && (
                                <span className="px-2 py-0.5 text-[11px] font-black rounded-full bg-primary text-white">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>
                        {activeFilterCount > 0 && (
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-gray-500 hover:text-red-500 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                            >
                                <RotateCcw size={14} /> Limpiar
                            </button>
                        )}
                    </div>
                </div>

                {showFilters && (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            fetchAll();
                        }}
                        className="bg-white dark:bg-gray-800 p-5 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end"
                    >
                        <div className="lg:col-span-2 space-y-1">
                            <label className="text-xs font-bold text-gray-500 uppercase">Cliente</label>
                            <select
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                value={customerFilter}
                                onChange={(e) => setCustomerFilter(e.target.value)}
                            >
                                <option value="">Todos los clientes</option>
                                {customers.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.legal_name} ({c.rif})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 uppercase">Estado</label>
                            <select
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                            >
                                <option value="">Todos</option>
                                <option value="Pendiente">Pendiente</option>
                                <option value="Cobrada Parcialmente">Cobrada Parcialmente</option>
                                <option value="Vencida">Vencida</option>
                                <option value="Cobrada">Cobrada</option>
                                <option value="Anulada">Anulada</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 uppercase">Desde</label>
                            <input
                                type="date"
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-bold text-gray-500 uppercase">Hasta</label>
                            <input
                                type="date"
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                            />
                        </div>
                        <button
                            type="submit"
                            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl"
                        >
                            <Search size={15} /> Consultar
                        </button>
                    </form>
                )}
            </div>

            {/* Main Sales Invoices Table */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-base font-bold text-gray-900 dark:text-white">
                        Facturas de Venta ({displayedInvoices.length})
                    </h3>
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {['', 'Pendiente', 'Cobrada Parcialmente', 'Vencida', 'Cobrada', 'Anulada'].map((st) => (
                            <button
                                key={st || 'all'}
                                type="button"
                                onClick={() => {
                                    setStatusFilter(st);
                                    setDueFilter('');
                                    fetchAll({ status: st, due_filter: '' });
                                }}
                                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                                    statusFilter === st && !dueFilter
                                        ? 'bg-primary text-white shadow-sm'
                                        : 'bg-gray-100 dark:bg-gray-700/60 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                                }`}
                            >
                                {st || 'Todas'}
                            </button>
                        ))}
                    </div>
                </div>

                {loading || detailLoading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="animate-spin text-primary" size={38} />
                    </div>
                ) : displayedInvoices.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-gray-400 space-y-2">
                        <Receipt size={56} strokeWidth={1.4} className="opacity-30" />
                        <p className="text-base font-bold">No se encontraron facturas de venta</p>
                        <p className="text-xs">Emite tu primera factura con el botón "Nueva Factura de Venta".</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                <tr>
                                    <th className="pl-5 pr-2 py-4 w-10">
                                        <input
                                            type="checkbox"
                                            disabled={selectableDisplayed.length === 0}
                                            checked={allDisplayedSelected}
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    setSelectedInvoiceIds(selectableDisplayed.map((i) => i.id));
                                                } else {
                                                    setSelectedInvoiceIds([]);
                                                }
                                            }}
                                            className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-30"
                                            title="Seleccionar facturas abiertas visibles"
                                        />
                                    </th>
                                    <th className="px-4 py-4">Emisión / Venc.</th>
                                    <th className="px-6 py-4">Factura / Recibo</th>
                                    <th className="px-6 py-4">Cliente</th>
                                    <th className="px-6 py-4 text-right">Total</th>
                                    <th className="px-6 py-4 text-right">Cobrado / Ret.</th>
                                    <th className="px-6 py-4 text-right">Saldo</th>
                                    <th className="px-6 py-4">Estado</th>
                                    <th className="px-6 py-4 text-right">Acciones</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                {displayedInvoices.map((inv) => {
                                    const cur = inv.currency || 'USD';
                                    const invRate = Number(inv.exchange_rate || 0) || latestRate;
                                    const isRowConverted = cur !== currency && invRate > 0;
                                    const settled =
                                        Number(inv.amount_collected || 0) +
                                        Number(inv.iva_retained || 0) +
                                        Number(inv.islr_retained || 0);
                                    const canSelect = isInvoiceSelectable(inv);
                                    const isChecked = selectedInvoiceIds.includes(inv.id);
                                    const rowTotalPrimary =
                                        currency === 'VES'
                                            ? formatCurrencyValue(
                                                Number(inv.total_amount_ves || 0) > 0
                                                    ? inv.total_amount_ves
                                                    : (cur === 'VES' ? inv.total_amount : Number(inv.total_amount || 0) * invRate),
                                                'VES'
                                            )
                                            : formatCurrencyValue(
                                                Number(inv.total_amount_usd || 0) > 0
                                                    ? inv.total_amount_usd
                                                    : (cur === 'USD' ? inv.total_amount : invRate > 0 ? Number(inv.total_amount || 0) / invRate : 0),
                                                'USD'
                                            );
                                    const rowTotalSub = isRowConverted
                                        ? `Orig: ${formatCurrencyValue(inv.total_amount, cur)}`
                                        : `Ref: ${cur === 'USD' ? formatCurrencyValue(inv.total_amount_ves, 'VES') : formatCurrencyValue(inv.total_amount_usd, 'USD')}`;
                                    return (
                                        <tr
                                            key={inv.id}
                                            className={`transition-colors ${
                                                isChecked
                                                    ? 'bg-emerald-50/70 dark:bg-emerald-900/20'
                                                    : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'
                                            }`}
                                        >
                                            <td className="pl-5 pr-2 py-4 w-10">
                                                <input
                                                    type="checkbox"
                                                    disabled={!canSelect}
                                                    checked={isChecked}
                                                    onChange={() => toggleSelectInvoice(inv.id)}
                                                    className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed"
                                                    title={
                                                        canSelect
                                                            ? 'Seleccionar para Cobro Múltiple'
                                                            : 'Solo facturas Pendientes, Parciales o Vencidas'
                                                    }
                                                />
                                            </td>
                                            <td className="px-4 py-4 whitespace-nowrap text-xs">
                                                <div className="font-bold text-gray-900 dark:text-white">{formatDateOnly(inv.issue_date)}</div>
                                                <div className={`text-[11px] mt-0.5 ${inv.days_overdue > 0 ? 'text-red-600 font-bold' : 'text-gray-400'}`}>
                                                    Vence: {formatDateOnly(inv.due_date)}
                                                    {inv.days_overdue > 0 ? ` (${inv.days_overdue}d mora)` : ''}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="font-mono font-black text-sm text-gray-900 dark:text-white">
                                                    {inv.invoice_number}
                                                </div>
                                                <div className="flex items-center gap-1.5 mt-1">
                                                    <span
                                                        className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                            cur === 'VES'
                                                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                                                : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                                        }`}
                                                    >
                                                        {cur}
                                                    </span>
                                                    {inv.control_number && (
                                                        <span className="text-[11px] text-gray-400">Ctrl: {inv.control_number}</span>
                                                    )}
                                                    {inv.apply_igtf && (
                                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-indigo-100 text-indigo-700">
                                                            IGTF 3%
                                                        </span>
                                                    )}
                                                </div>
                                                {inv.receipt_links && inv.receipt_links.length > 0 && (
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                        {inv.receipt_links.map((rl: any) => (
                                                            <button
                                                                key={`${inv.id}-${rl.receipt_id}`}
                                                                type="button"
                                                                onClick={() =>
                                                                    rl.batch_id
                                                                        ? openReceiptBatch(rl.batch_id)
                                                                        : openDetail(inv.id)
                                                                }
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-black hover:bg-emerald-100 transition-colors"
                                                                title={
                                                                    rl.batch_id
                                                                        ? `Ver Recibo Consolidado ${rl.receipt_number} (${rl.invoice_count} fact.)`
                                                                        : `Ver Recibo ${rl.receipt_number}`
                                                                }
                                                            >
                                                                <Receipt size={10} />
                                                                Recibo: {rl.receipt_number}
                                                                {Number(rl.invoice_count || 1) > 1 && (
                                                                    <span className="text-[9px] opacity-75">({rl.invoice_count})</span>
                                                                )}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                                {inv.source_type === 'service' && inv.service_event_ids?.length > 0 && (
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                inv.service_event_ids.length > 1
                                                                    ? openDetail(inv.id)
                                                                    : onNavigateToService && onNavigateToService(inv.service_event_ids[0])
                                                            }
                                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-[10px] font-black hover:bg-teal-100 transition-colors"
                                                            title={
                                                                inv.service_event_ids.length > 1
                                                                    ? 'Ver resumen y acceso a cada servicio agrupado en esta factura'
                                                                    : 'Ir al detalle operativo del Servicio'
                                                            }
                                                        >
                                                            <UtensilsCrossed size={10} />
                                                            Origen: {inv.service_event_ids.length > 1
                                                                ? `Servicios ${inv.service_event_ids.map((i: number) => `#${i}`).join(', ')}`
                                                                : `Servicio #${inv.service_event_ids[0]}`}
                                                            <ExternalLink size={9} />
                                                        </button>
                                                        {inv.service_reference_data?.cost_center && (
                                                            <span className="text-[10px] font-bold text-gray-500">
                                                                CC: {inv.service_reference_data.cost_center}
                                                            </span>
                                                        )}
                                                        {inv.service_reference_data?.responsible && (
                                                            <span className="text-[10px] text-gray-400">
                                                                · {inv.service_reference_data.responsible}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="font-bold text-sm text-gray-900 dark:text-white">{inv.customer_name}</div>
                                                <div className="text-[11px] font-mono text-gray-400">{inv.customer_rif}</div>
                                            </td>
                                            <td className="px-6 py-4 text-right whitespace-nowrap">
                                                <div className="font-bold text-sm text-gray-900 dark:text-white">
                                                    {rowTotalPrimary}
                                                </div>
                                                <div className="text-[10px] text-gray-400 font-mono">
                                                    {rowTotalSub}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right whitespace-nowrap text-sm font-semibold text-emerald-600">
                                                <div>{fmtView(settled, cur, invRate)}</div>
                                                {isRowConverted && settled > 0 && (
                                                    <div className="text-[10px] text-gray-400 font-mono font-normal">
                                                        Orig: {formatCurrencyValue(settled, cur)}
                                                    </div>
                                                )}
                                            </td>
                                            <td
                                                className={`px-6 py-4 text-right whitespace-nowrap text-sm font-black ${
                                                    Number(inv.balance_due) > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-gray-400'
                                                }`}
                                            >
                                                <div>{fmtView(inv.balance_due, cur, invRate)}</div>
                                                {isRowConverted && Number(inv.balance_due || 0) > 0.009 && (
                                                    <div className="text-[10px] text-gray-400 font-mono font-normal">
                                                        Orig: {formatCurrencyValue(inv.balance_due, cur)}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`px-3 py-1 rounded-full text-xs font-bold ${getStatusBadge(inv.status)}`}>
                                                    {inv.status}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => openDetail(inv.id)}
                                                        className="inline-flex items-center gap-1 text-primary hover:underline text-xs font-bold px-2 py-1"
                                                    >
                                                        <Eye size={14} /> Detalle
                                                    </button>
                                                    {inv.status !== 'Anulada' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openEdit(inv.id)}
                                                            className="p-1.5 text-gray-400 hover:text-amber-600 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-900/20"
                                                            title="Editar Factura"
                                                        >
                                                            <Pencil size={14} />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleOpenPdf(
                                                                `inv-${inv.id}`,
                                                                () => inventoryApi.getSalesInvoicePdfBlob(inv.id, false),
                                                                `Factura_Venta_${inv.invoice_number}.pdf`,
                                                                false
                                                            )
                                                        }
                                                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                                                        title="Ver Factura PDF"
                                                    >
                                                        <Printer size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Correlatives Configuration Modal */}
            {showCorrelativesModal && correlativesForm && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[85] flex items-center justify-center p-4" onClick={() => setShowCorrelativesModal(false)}>
                    <form
                        onSubmit={handleSaveCorrelatives}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white dark:bg-gray-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-5"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                                    <Settings2 size={20} />
                                </div>
                                <div>
                                    <h4 className="font-black text-gray-900 dark:text-white">Correlativos de Facturación</h4>
                                    <p className="text-xs text-gray-500">Configura N° de Factura, N° de Control y Recibos RC</p>
                                </div>
                            </div>
                            <button type="button" onClick={() => setShowCorrelativesModal(false)} className="text-gray-400">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="space-y-4 text-xs">
                            <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 space-y-2">
                                <div className="font-black uppercase text-gray-600 dark:text-gray-300">Factura de Venta</div>
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Prefijo</label>
                                        <input
                                            type="text"
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.invoice_prefix}
                                            onChange={(e) => setCorrelativesForm({ ...correlativesForm, invoice_prefix: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Último N°</label>
                                        <input
                                            type="number"
                                            min={0}
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.invoice_last_correlative}
                                            onChange={(e) =>
                                                setCorrelativesForm({ ...correlativesForm, invoice_last_correlative: parseInt(e.target.value) || 0 })
                                            }
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Dígitos</label>
                                        <input
                                            type="number"
                                            min={3}
                                            max={10}
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.invoice_padding}
                                            onChange={(e) =>
                                                setCorrelativesForm({ ...correlativesForm, invoice_padding: parseInt(e.target.value) || 6 })
                                            }
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 space-y-2">
                                <div className="font-black uppercase text-gray-600 dark:text-gray-300">Número de Control</div>
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Prefijo</label>
                                        <input
                                            type="text"
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.control_prefix}
                                            onChange={(e) => setCorrelativesForm({ ...correlativesForm, control_prefix: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Último N°</label>
                                        <input
                                            type="number"
                                            min={0}
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.control_last_correlative}
                                            onChange={(e) =>
                                                setCorrelativesForm({ ...correlativesForm, control_last_correlative: parseInt(e.target.value) || 0 })
                                            }
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400">Dígitos</label>
                                        <input
                                            type="number"
                                            min={3}
                                            max={10}
                                            className="w-full mt-1 px-2.5 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                            value={correlativesForm.control_padding}
                                            onChange={(e) =>
                                                setCorrelativesForm({ ...correlativesForm, control_padding: parseInt(e.target.value) || 6 })
                                            }
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 space-y-2">
                                <div className="font-black uppercase text-gray-600 dark:text-gray-300">Recibo de Cobro (RC-AAAAMM-XXXXX)</div>
                                <div>
                                    <label className="text-[10px] font-bold text-gray-400">Último correlativo RC</label>
                                    <input
                                        type="number"
                                        min={0}
                                        className="w-full mt-1 px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl font-mono font-bold dark:text-white"
                                        value={correlativesForm.receipt_last_correlative}
                                        onChange={(e) =>
                                            setCorrelativesForm({ ...correlativesForm, receipt_last_correlative: parseInt(e.target.value) || 0 })
                                        }
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" onClick={() => setShowCorrelativesModal(false)} className="px-4 py-2 text-xs font-bold text-gray-500">
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={savingCorrelatives}
                                className="px-5 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-50"
                            >
                                {savingCorrelatives && <Loader2 size={14} className="animate-spin" />} Guardar Correlativos
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Floating Action Bar for Multi-Invoice Collection */}
            {selectedInvoices.length > 0 && (
                <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-2rem)] max-w-4xl bg-gray-900 dark:bg-gray-800 text-white rounded-2xl shadow-2xl border border-gray-700 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in slide-in-from-bottom-4 duration-200">
                    <div className="flex items-center gap-3 flex-wrap">
                        <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                            <Layers size={18} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-black uppercase tracking-wider">
                                    {selectedInvoices.length} {selectedInvoices.length === 1 ? 'factura seleccionada' : 'facturas seleccionadas'}
                                </span>
                                {hasMultipleCustomers ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold">
                                        <AlertTriangle size={12} /> Selecciona facturas de un mismo cliente
                                    </span>
                                ) : (
                                    <span className="text-xs text-emerald-300 font-bold">
                                        · {selectedInvoices[0]?.customer_name}
                                    </span>
                                )}
                            </div>
                            <div className="text-xs text-gray-300 font-mono mt-0.5">
                                Total seleccionado: <strong className="text-white">{selectedTotalPair.primary}</strong> ·{' '}
                                <span className="text-emerald-300">Ref: {selectedTotalPair.secondary}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => setSelectedInvoiceIds([])}
                            className="px-3.5 py-2 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                        >
                            Limpiar
                        </button>
                        <button
                            type="button"
                            disabled={hasMultipleCustomers}
                            onClick={() => setShowBatchCollectionModal(true)}
                            title={hasMultipleCustomers ? 'Selecciona facturas de un mismo cliente' : 'Registrar Cobro Múltiple'}
                            className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:bg-gray-600 disabled:text-gray-300 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all active:scale-95"
                        >
                            <Wallet size={15} />
                            Registrar Cobro ({selectedInvoices.length} {selectedInvoices.length === 1 ? 'factura' : 'facturas'})
                        </button>
                    </div>
                </div>
            )}

            {/* Multi-Invoice Batch Collection Modal */}
            {showBatchCollectionModal && selectedInvoices.length > 0 && !hasMultipleCustomers && (
                <BatchCollectionModal
                    invoices={selectedInvoices}
                    latestBcvRate={latestRate}
                    banks={banks}
                    paymentMethods={paymentMethods}
                    onClose={() => setShowBatchCollectionModal(false)}
                    onSuccess={(createdBatch) => {
                        setShowBatchCollectionModal(false);
                        setSelectedInvoiceIds([]);
                        fetchAll();
                        if (createdBatch?.id) setSelectedReceiptBatch(createdBatch);
                    }}
                />
            )}

            {/* Consolidated Receipt Batch Detail Modal */}
            {selectedReceiptBatch && (
                <ReceiptBatchDetailModal
                    batch={selectedReceiptBatch}
                    onClose={() => setSelectedReceiptBatch(null)}
                    onOpenInvoice={(invId) => openDetail(invId)}
                    onPreviewAsset={(url, title) => setPreviewAsset({ url, title })}
                    onDeleted={() => {
                        fetchAll();
                    }}
                />
            )}

            {/* Asset Preview Modal (shared in list view) */}
            {previewAsset && (
                <div className="fixed inset-0 bg-black/80 z-[110] flex items-center justify-center p-4" onClick={() => setPreviewAsset(null)}>
                    <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                            <h4 className="font-bold text-sm text-gray-900 dark:text-white">{previewAsset.title}</h4>
                            <div className="flex items-center gap-3">
                                <a href={previewAsset.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                                    <ExternalLink size={14} /> Abrir original
                                </a>
                                <button type="button" onClick={() => setPreviewAsset(null)} className="p-1.5 text-gray-500">
                                    <X size={18} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 bg-gray-100 dark:bg-gray-950">
                            {previewAsset.url.split('?')[0].toLowerCase().endsWith('.pdf') || previewAsset.url.startsWith('blob:') ? (
                                <iframe src={previewAsset.url} title={previewAsset.title} className="w-full h-[75vh] rounded-xl bg-white" />
                            ) : previewLoadError ? (
                                <div className="py-12 px-6 text-center bg-white dark:bg-gray-900 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-2">
                                    <p className="font-bold text-gray-900 dark:text-white text-sm">No se pudo visualizar el archivo adjunto</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">El archivo no se encontró en el servidor o el enlace temporal expiró.</p>
                                </div>
                            ) : (
                                <img src={previewAsset.url} alt={previewAsset.title} onError={() => setPreviewLoadError(true)} className="w-full h-auto rounded-xl shadow" />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
