import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    BookOpen,
    Calendar,
    FileText,
    FileSpreadsheet,
    AlertTriangle,
    CheckCircle2,
    Search,
    RefreshCw,
    ExternalLink,
    ShieldCheck,
    Scale,
    Receipt,
    TrendingUp,
    Loader2,
    Filter
} from 'lucide-react';
import { toast } from 'sonner';
import { fiscalBooksApi } from '../../services/api';

type BookType = 'sales' | 'purchases';
type PeriodPreset = 'q1' | 'q2' | 'full';

interface FiscalBookRow {
    oper_num: number;
    document_id: number;
    document_source: 'sales' | 'purchases';
    date: string;
    date_display: string;
    rif: string;
    entity_name: string;
    retention_number: string;
    doc_type: string;
    invoice_number: string;
    control_number: string;
    affected_invoice_number?: string;
    total_with_iva: number;
    exempt_amount: number;
    taxable_base: number;
    taxable_16: number;
    taxable_8: number;
    aliquot_label: string;
    aliquot_pct: number;
    tax_amount: number;
    tax_16: number;
    tax_8: number;
    iva_retained: number;
    currency: string;
    exchange_rate: number;
    status?: string;
    payment_status?: string;
    purchase_type?: string;
    is_voided?: boolean;
    warnings: string[];
}

interface FiscalBookSummaryItem {
    key: string;
    label: string;
    base: number | null;
    tax: number | null;
    retained: number | null;
    is_total?: boolean;
    is_highlight?: boolean;
}

interface FiscalBookResponse {
    book_type: BookType;
    title: string;
    regulation: string;
    company: {
        legal_name: string;
        rif: string;
        fiscal_address: string;
        fiscal_phone?: string;
    };
    period: {
        start_date: string;
        end_date: string;
        label: string;
    };
    kpis: {
        total_base_imponible: number;
        total_exempt: number;
        total_taxable: number;
        total_taxable_16: number;
        total_taxable_8: number;
        total_iva: number;
        total_iva_16: number;
        total_iva_8: number;
        total_iva_retenido: number;
        total_with_iva: number;
        net_period_iva: number;
        documents_count: number;
        voided_count: number;
        missing_control_count: number;
        missing_retention_correlative_count: number;
        alerts_count: number;
    };
    rows: FiscalBookRow[];
    summary: FiscalBookSummaryItem[];
    alerts: {
        document_id: number;
        invoice_number: string;
        entity_name: string;
        warnings: string[];
    }[];
}

interface Props {
    onOpenSalesInvoice?: (invoiceId: number) => void;
    onOpenPurchaseInvoice?: (purchaseId: number) => void;
}

const MONTHS = [
    { value: 1, label: 'Enero' },
    { value: 2, label: 'Febrero' },
    { value: 3, label: 'Marzo' },
    { value: 4, label: 'Abril' },
    { value: 5, label: 'Mayo' },
    { value: 6, label: 'Junio' },
    { value: 7, label: 'Julio' },
    { value: 8, label: 'Agosto' },
    { value: 9, label: 'Septiembre' },
    { value: 10, label: 'Octubre' },
    { value: 11, label: 'Noviembre' },
    { value: 12, label: 'Diciembre' },
];

const fmtBs = (amount: number) => {
    const val = Number(amount || 0);
    const sign = val < 0 ? '-' : '';
    const [intPart, decPart] = Math.abs(val).toFixed(2).split('.');
    const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}Bs. ${withDots},${decPart}`;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const computeDateRange = (year: number, month: number, preset: PeriodPreset): { start: string; end: string } => {
    const lastDay = new Date(year, month, 0).getDate();
    if (preset === 'q1') {
        return {
            start: `${year}-${pad2(month)}-01`,
            end: `${year}-${pad2(month)}-15`,
        };
    }
    if (preset === 'q2') {
        return {
            start: `${year}-${pad2(month)}-16`,
            end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
        };
    }
    return {
        start: `${year}-${pad2(month)}-01`,
        end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
    };
};

export default function FiscalBooksView({ onOpenSalesInvoice, onOpenPurchaseInvoice }: Props) {
    const now = new Date();
    const [bookType, setBookType] = useState<BookType>('sales');
    const [year, setYear] = useState<number>(now.getFullYear());
    const [month, setMonth] = useState<number>(now.getMonth() + 1);
    const [preset, setPreset] = useState<PeriodPreset>('full');
    const [search, setSearch] = useState<string>('');
    const [onlyAlerts, setOnlyAlerts] = useState<boolean>(false);

    const [bookData, setBookData] = useState<FiscalBookResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [exportingPdf, setExportingPdf] = useState<boolean>(false);
    const [exportingXlsx, setExportingXlsx] = useState<boolean>(false);

    const { start: startDate, end: endDate } = useMemo(
        () => computeDateRange(year, month, preset),
        [year, month, preset]
    );

    const yearOptions = useMemo(() => {
        const curY = new Date().getFullYear();
        return [curY - 2, curY - 1, curY, curY + 1];
    }, []);

    const fetchBook = useCallback(async () => {
        setLoading(true);
        try {
            const res = bookType === 'sales'
                ? await fiscalBooksApi.getSalesBook(startDate, endDate)
                : await fiscalBooksApi.getPurchasesBook(startDate, endDate);
            setBookData(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al cargar el libro fiscal');
        } finally {
            setLoading(false);
        }
    }, [bookType, startDate, endDate]);

    useEffect(() => {
        fetchBook();
    }, [fetchBook]);

    useEffect(() => {
        setOnlyAlerts(false);
    }, [bookType, startDate, endDate]);

    const handleExportPdf = async () => {
        setExportingPdf(true);
        try {
            if (bookType === 'sales') {
                await fiscalBooksApi.downloadSalesBookPdf(startDate, endDate);
            } else {
                await fiscalBooksApi.downloadPurchasesBookPdf(startDate, endDate);
            }
            toast.success('PDF Horizontal generado y descargado.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al exportar PDF');
        } finally {
            setExportingPdf(false);
        }
    };

    const handleExportXlsx = async () => {
        setExportingXlsx(true);
        try {
            if (bookType === 'sales') {
                await fiscalBooksApi.downloadSalesBookXlsx(startDate, endDate);
            } else {
                await fiscalBooksApi.downloadPurchasesBookXlsx(startDate, endDate);
            }
            toast.success('Archivo Excel (.xlsx) con fórmulas descargado.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al exportar Excel');
        } finally {
            setExportingXlsx(false);
        }
    };

    const filteredRows = useMemo(() => {
        if (!bookData) return [];
        const q = search.trim().toLowerCase();
        return bookData.rows.filter(r => {
            if (onlyAlerts && r.warnings.length === 0) return false;
            if (!q) return true;
            return (
                r.entity_name.toLowerCase().includes(q) ||
                r.rif.toLowerCase().includes(q) ||
                r.invoice_number.toLowerCase().includes(q) ||
                r.control_number.toLowerCase().includes(q) ||
                r.retention_number.toLowerCase().includes(q)
            );
        });
    }, [bookData, search, onlyAlerts]);

    const handleRowClick = (row: FiscalBookRow) => {
        if (row.document_source === 'sales' && onOpenSalesInvoice) {
            onOpenSalesInvoice(row.document_id);
        } else if (row.document_source === 'purchases' && onOpenPurchaseInvoice) {
            onOpenPurchaseInvoice(row.document_id);
        }
    };

    const isSales = bookType === 'sales';
    const kpis = bookData?.kpis;
    const hasIntegrityWarnings = Boolean(
        kpis && (kpis.missing_control_count > 0 || kpis.missing_retention_correlative_count > 0 || kpis.alerts_count > 0)
    );

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-[1680px] mx-auto space-y-6 animate-in fade-in duration-300">
            {/* Top Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                        isSales
                            ? 'bg-teal-600/15 text-teal-700 dark:text-teal-400'
                            : 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-400'
                    }`}>
                        <BookOpen size={24} />
                    </div>
                    <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                                Libros Fiscales SENIAT
                            </h1>
                            {bookData?.company?.rif && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
                                    {bookData.company.legal_name} · {bookData.company.rif}
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                            Auditoría en línea, validación de correlativos fiscales y exportación oficial en PDF Horizontal y Excel con fórmulas dinámicas (Bs.).
                        </p>
                    </div>
                </div>

                {/* Export Action Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                        type="button"
                        onClick={fetchBook}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all disabled:opacity-50"
                        title="Recargar datos del período"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        Actualizar
                    </button>
                    <button
                        type="button"
                        onClick={handleExportPdf}
                        disabled={loading || exportingPdf}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                        {exportingPdf ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                        Exportar PDF (Horizontal)
                    </button>
                    <button
                        type="button"
                        onClick={handleExportXlsx}
                        disabled={loading || exportingXlsx}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                        {exportingXlsx ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                        Exportar Excel (.xlsx)
                    </button>
                </div>
            </div>

            {/* Book Tabs + Period Selector Bar */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 shadow-sm space-y-4">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    {/* Sales vs Purchases Tabs */}
                    <div className="inline-flex bg-gray-100 dark:bg-gray-900 p-1 rounded-xl self-start">
                        <button
                            type="button"
                            onClick={() => setBookType('sales')}
                            className={`px-4 py-2 rounded-lg text-xs font-black tracking-tight transition-all flex items-center gap-2 ${
                                isSales
                                    ? 'bg-teal-600 text-white shadow-sm'
                                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                            }`}
                        >
                            <TrendingUp size={15} />
                            Libro de Ventas
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${isSales ? 'bg-white/20 text-white' : 'bg-gray-200/80 dark:bg-gray-800 text-gray-500'}`}>
                                SNAT/2011/0071
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setBookType('purchases')}
                            className={`px-4 py-2 rounded-lg text-xs font-black tracking-tight transition-all flex items-center gap-2 ${
                                !isSales
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                            }`}
                        >
                            <Receipt size={15} />
                            Libro de Compras
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${!isSales ? 'bg-white/20 text-white' : 'bg-gray-200/80 dark:bg-gray-800 text-gray-500'}`}>
                                Crédito Fiscal
                            </span>
                        </button>
                    </div>

                    {/* Period Controls: Year, Month + Quick Fortnight/Month Buttons */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-2.5 py-1.5">
                            <Calendar size={14} className="text-gray-400 shrink-0" />
                            <select
                                value={month}
                                onChange={e => setMonth(Number(e.target.value))}
                                className="bg-transparent text-xs font-bold text-gray-800 dark:text-white outline-none pr-1 cursor-pointer"
                            >
                                {MONTHS.map(m => (
                                    <option key={m.value} value={m.value} className="dark:bg-gray-900">
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                            <span className="text-gray-300 dark:text-gray-700">/</span>
                            <select
                                value={year}
                                onChange={e => setYear(Number(e.target.value))}
                                className="bg-transparent text-xs font-bold text-gray-800 dark:text-white outline-none cursor-pointer"
                            >
                                {yearOptions.map(y => (
                                    <option key={y} value={y} className="dark:bg-gray-900">
                                        {y}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="inline-flex bg-gray-100 dark:bg-gray-900 p-1 rounded-xl gap-1">
                            {([
                                { id: 'q1', label: '1ra Quincena (01-15)' },
                                { id: 'q2', label: '2da Quincena (16-fin de mes)' },
                                { id: 'full', label: 'Mes Completo' },
                            ] as { id: PeriodPreset; label: string }[]).map(opt => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setPreset(opt.id)}
                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                                        preset === opt.id
                                            ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                                            : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Search + Period Indicator + Alert Filter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-gray-100 dark:border-gray-700/70">
                    <div className="relative flex-1 max-w-md">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            placeholder={`Buscar por RIF, ${isSales ? 'cliente' : 'proveedor'}, N° factura, control o comprobante...`}
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-800 dark:text-white placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-indigo-500/30"
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        {bookData?.period?.label && (
                            <span className="px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-300 font-semibold">
                                Período activo: <strong className="text-gray-900 dark:text-white">{bookData.period.label}</strong>
                            </span>
                        )}
                        {kpis && kpis.alerts_count > 0 && (
                            <button
                                type="button"
                                onClick={() => setOnlyAlerts(prev => !prev)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                                    onlyAlerts
                                        ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800'
                                }`}
                            >
                                <Filter size={13} />
                                {onlyAlerts ? 'Mostrando solo alertas' : `Ver ${kpis.alerts_count} con alerta fiscal`}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* 4 KPI Cards de Cuadre Fiscal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {/* KPI 1: Total Base Imponible (Exenta + Gravada) */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                            Total Base Imponible
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                            <Scale size={16} />
                        </div>
                    </div>
                    <div className="text-xl font-black text-gray-900 dark:text-white tabular-nums">
                        {loading ? '...' : fmtBs(kpis?.total_base_imponible || 0)}
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                        <span>Exenta: <strong className="text-emerald-700 dark:text-emerald-400 tabular-nums">{fmtBs(kpis?.total_exempt || 0)}</strong></span>
                        <span>Gravada: <strong className="text-gray-800 dark:text-gray-200 tabular-nums">{fmtBs(kpis?.total_taxable || 0)}</strong></span>
                    </div>
                </div>

                {/* KPI 2: Total Impuesto IVA (Débito o Crédito Fiscal) */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                            {isSales ? 'Total IVA (Débito Fiscal)' : 'Total IVA (Crédito Fiscal)'}
                        </span>
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            isSales
                                ? 'bg-teal-50 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400'
                                : 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                        }`}>
                            <Receipt size={16} />
                        </div>
                    </div>
                    <div className={`text-xl font-black tabular-nums ${
                        isSales ? 'text-teal-700 dark:text-teal-400' : 'text-blue-700 dark:text-blue-400'
                    }`}>
                        {loading ? '...' : fmtBs(kpis?.total_iva || 0)}
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                        <span>Alíc. 16%: <strong className="text-gray-800 dark:text-gray-200 tabular-nums">{fmtBs(kpis?.total_iva_16 || 0)}</strong></span>
                        {(kpis?.total_iva_8 || 0) !== 0 && (
                            <span>Alíc. 8%: <strong className="text-gray-800 dark:text-gray-200 tabular-nums">{fmtBs(kpis?.total_iva_8 || 0)}</strong></span>
                        )}
                    </div>
                </div>

                {/* KPI 3: Total IVA Retenido (75% / 100%) */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                            Total IVA Retenido (75% / 100%)
                        </span>
                        <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                            <ShieldCheck size={16} />
                        </div>
                    </div>
                    <div className="text-xl font-black text-purple-700 dark:text-purple-400 tabular-nums">
                        {loading ? '...' : fmtBs(kpis?.total_iva_retenido || 0)}
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-700 text-[11px] text-gray-500 dark:text-gray-400">
                        {isSales ? 'Retenido por compradores (terceros)' : 'Retenido a proveedores (Agente Ret.)'}
                    </div>
                </div>

                {/* KPI 4: Resumen Neto del Período + Integridad Fiscal */}
                <div className={`rounded-2xl border p-5 shadow-sm ${
                    hasIntegrityWarnings
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                        : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'
                }`}>
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-gray-600 dark:text-gray-300">
                            Resumen Neto del Período
                        </span>
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            hasIntegrityWarnings
                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                        }`}>
                            {hasIntegrityWarnings ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
                        </div>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                        <div className="text-xl font-black text-gray-900 dark:text-white tabular-nums">
                            {loading ? '...' : fmtBs(kpis?.total_with_iva || 0)}
                        </div>
                        <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                            {kpis?.documents_count || 0} doc{(kpis?.documents_count || 0) === 1 ? '' : 's'}
                        </span>
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-200/70 dark:border-gray-700 text-[11px]">
                        {hasIntegrityWarnings ? (
                            <button
                                type="button"
                                onClick={() => setOnlyAlerts(prev => !prev)}
                                className="text-left text-amber-800 dark:text-amber-300 font-bold hover:underline flex items-start gap-1.5"
                            >
                                <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                                <span>
                                    {[
                                        (kpis?.missing_control_count || 0) > 0
                                            ? `${kpis?.missing_control_count} sin N° Control`
                                            : null,
                                        (kpis?.missing_retention_correlative_count || 0) > 0
                                            ? `${kpis?.missing_retention_correlative_count} retención sin correlativo SENIAT`
                                            : null,
                                    ].filter(Boolean).join(' · ') || `${kpis?.alerts_count} documento(s) con alerta`}
                                </span>
                            </button>
                        ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                                <CheckCircle2 size={13} />
                                Integridad fiscal completa · IVA Neto: <strong className="tabular-nums">{fmtBs(kpis?.net_period_iva || 0)}</strong>
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* Audited Preview Table */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                            {isSales ? 'Detalle Cronológico — Libro de Ventas' : 'Detalle Cronológico — Libro de Compras'}
                        </h2>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">
                            Haz clic en cualquier fila para abrir el detalle completo de la factura. Montos normalizados a Bolívares (Bs.).
                        </p>
                    </div>
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                        Mostrando <strong className="text-gray-900 dark:text-white">{filteredRows.length}</strong> de {bookData?.rows.length || 0} operaciones
                    </span>
                </div>

                {loading ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-3 text-gray-400">
                        <Loader2 size={28} className="animate-spin text-indigo-600" />
                        <span className="text-xs font-bold">Auditando operaciones fiscales del período...</span>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[1320px]">
                            <thead className={`text-[10px] font-black uppercase tracking-wider text-white ${
                                isSales ? 'bg-teal-700 dark:bg-teal-900' : 'bg-slate-800 dark:bg-slate-900'
                            }`}>
                                <tr>
                                    <th className="px-2.5 py-3 text-center w-12">N° Oper.</th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap">
                                        {isSales ? 'Fecha Doc.' : 'Fecha Factura'}
                                    </th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap">
                                        {isSales ? 'RIF Cliente' : 'RIF Proveedor'}
                                    </th>
                                    <th className="px-3 py-3 min-w-[200px]">Nombre o Razón Social</th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap">N° Comprobante Retención</th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap">Tipo Doc.</th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap min-w-[125px]">N° Factura</th>
                                    <th className="px-2.5 py-3 text-center whitespace-nowrap min-w-[105px]">N° Control</th>
                                    {isSales && (
                                        <th className="px-2.5 py-3 text-center whitespace-nowrap">N° Fact. Afectada</th>
                                    )}
                                    <th className="px-2.5 py-3 text-right whitespace-nowrap">
                                        {isSales ? 'Total Ventas con IVA' : 'Total Compras con IVA'}
                                    </th>
                                    <th className="px-2.5 py-3 text-right whitespace-nowrap">
                                        {isSales ? 'Ventas Exentas' : 'Compras Exentas / Sin Der. Crédito'}
                                    </th>
                                    <th className="px-2.5 py-3 text-right whitespace-nowrap">Base Imponible</th>
                                    <th className="px-2 py-3 text-center whitespace-nowrap">% Alíc.</th>
                                    <th className="px-2.5 py-3 text-right whitespace-nowrap">
                                        {isSales ? 'Impuesto IVA' : 'Impuesto IVA (Crédito Fiscal)'}
                                    </th>
                                    <th className="px-3 py-3 text-right whitespace-nowrap">
                                        {isSales ? 'IVA Retenido por Comprador' : 'IVA Retenido a Proveedor'}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/70 text-xs">
                                {filteredRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={isSales ? 15 : 14} className="px-6 py-12 text-center text-gray-400">
                                            No hay operaciones fiscales que coincidan con el período o filtro seleccionado.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRows.map((row, idx) => {
                                        const hasWarn = row.warnings.length > 0;
                                        return (
                                            <tr
                                                key={`${row.document_source}-${row.document_id}`}
                                                onClick={() => handleRowClick(row)}
                                                className={`cursor-pointer transition-colors group ${
                                                    row.is_voided
                                                        ? 'bg-red-50/40 dark:bg-red-950/15 text-gray-400 line-through'
                                                        : hasWarn
                                                            ? 'bg-amber-50/50 dark:bg-amber-950/15 hover:bg-amber-100/60 dark:hover:bg-amber-900/25'
                                                            : idx % 2 === 1
                                                                ? 'bg-slate-50/60 dark:bg-gray-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30'
                                                                : 'bg-white dark:bg-gray-800 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30'
                                                }`}
                                                title={hasWarn ? `Alertas: ${row.warnings.join(' | ')}` : 'Clic para abrir el detalle de la factura'}
                                            >
                                                <td className="px-2.5 py-3 text-center font-bold text-gray-500 tabular-nums">
                                                    <div className="flex items-center justify-center gap-1">
                                                        {hasWarn && <AlertTriangle size={12} className="text-amber-600 shrink-0" />}
                                                        <span>{row.oper_num}</span>
                                                    </div>
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap font-medium text-gray-700 dark:text-gray-300 tabular-nums">
                                                    {row.date_display}
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap font-mono text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                                                    {row.rif}
                                                </td>
                                                <td className="px-3 py-3 font-semibold text-gray-900 dark:text-white break-words leading-snug">
                                                    <div className="flex items-start justify-between gap-1.5">
                                                        <span>{row.entity_name}</span>
                                                        <ExternalLink size={12} className="text-gray-300 group-hover:text-indigo-500 shrink-0 mt-0.5 transition-colors" />
                                                    </div>
                                                    {hasWarn && (
                                                        <div className="mt-1 flex flex-wrap gap-1">
                                                            {row.warnings.map((w, wi) => (
                                                                <span key={wi} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                                                    {w}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap font-mono text-[11px]">
                                                    {row.retention_number ? (
                                                        <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 font-bold">
                                                            {row.retention_number}
                                                        </span>
                                                    ) : (
                                                        <span className="text-gray-400">---</span>
                                                    )}
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap">
                                                    <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-[10px] font-black">
                                                        {row.doc_type}
                                                    </span>
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap font-mono font-bold text-gray-900 dark:text-white">
                                                    {row.invoice_number}
                                                </td>
                                                <td className="px-2.5 py-3 text-center whitespace-nowrap font-mono text-[11px]">
                                                    {row.control_number ? (
                                                        <span className="text-gray-700 dark:text-gray-300">{row.control_number}</span>
                                                    ) : (
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                                                            Faltante
                                                        </span>
                                                    )}
                                                </td>
                                                {isSales && (
                                                    <td className="px-2.5 py-3 text-center whitespace-nowrap font-mono text-[11px] text-gray-400">
                                                        {row.affected_invoice_number || '---'}
                                                    </td>
                                                )}
                                                <td className="px-2.5 py-3 text-right whitespace-nowrap font-bold text-gray-900 dark:text-white tabular-nums">
                                                    {fmtBs(row.total_with_iva)}
                                                </td>
                                                <td className="px-2.5 py-3 text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400 tabular-nums">
                                                    {fmtBs(row.exempt_amount)}
                                                </td>
                                                <td className="px-2.5 py-3 text-right whitespace-nowrap text-gray-800 dark:text-gray-200 tabular-nums">
                                                    {fmtBs(row.taxable_base)}
                                                </td>
                                                <td className="px-2 py-3 text-center whitespace-nowrap">
                                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                        row.aliquot_pct === 0
                                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                                            : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                                                    }`}>
                                                        {row.aliquot_label}
                                                    </span>
                                                </td>
                                                <td className="px-2.5 py-3 text-right whitespace-nowrap font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                                                    {fmtBs(row.tax_amount)}
                                                </td>
                                                <td className="px-3 py-3 text-right whitespace-nowrap font-bold text-purple-700 dark:text-purple-400 tabular-nums">
                                                    {fmtBs(row.iva_retained)}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                            {kpis && filteredRows.length > 0 && (
                                <tfoot className="bg-slate-100 dark:bg-gray-900 border-t-2 border-gray-300 dark:border-gray-600 text-xs font-black">
                                    <tr>
                                        <td colSpan={isSales ? 9 : 8} className="px-3 py-3 text-right uppercase tracking-wider text-gray-700 dark:text-gray-200">
                                            Totales del Período:
                                        </td>
                                        <td className="px-2.5 py-3 text-right whitespace-nowrap text-gray-900 dark:text-white tabular-nums">
                                            {fmtBs(filteredRows.reduce((s, r) => s + r.total_with_iva, 0))}
                                        </td>
                                        <td className="px-2.5 py-3 text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400 tabular-nums">
                                            {fmtBs(filteredRows.reduce((s, r) => s + r.exempt_amount, 0))}
                                        </td>
                                        <td className="px-2.5 py-3 text-right whitespace-nowrap text-gray-900 dark:text-white tabular-nums">
                                            {fmtBs(filteredRows.reduce((s, r) => s + r.taxable_base, 0))}
                                        </td>
                                        <td className="px-2 py-3 text-center text-gray-400">—</td>
                                        <td className="px-2.5 py-3 text-right whitespace-nowrap text-blue-700 dark:text-blue-400 tabular-nums">
                                            {fmtBs(filteredRows.reduce((s, r) => s + r.tax_amount, 0))}
                                        </td>
                                        <td className="px-3 py-3 text-right whitespace-nowrap text-purple-700 dark:text-purple-400 tabular-nums">
                                            {fmtBs(filteredRows.reduce((s, r) => s + r.iva_retained, 0))}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                )}
            </div>

            {/* Cuadro Resumen Final */}
            {bookData && (
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                        <div>
                            <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">
                                Cuadro Resumen Final — {bookData.title}
                            </h3>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                {bookData.regulation} · Período {bookData.period.label}
                            </p>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead className="bg-gray-50 dark:bg-gray-900/70 text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                                <tr>
                                    <th className="px-5 py-3">Concepto Fiscal</th>
                                    <th className="px-5 py-3 text-right">Base Imponible (Bs.)</th>
                                    <th className="px-5 py-3 text-right">
                                        {isSales ? 'Débito Fiscal IVA (Bs.)' : 'Crédito Fiscal IVA (Bs.)'}
                                    </th>
                                    <th className="px-5 py-3 text-right">
                                        {isSales ? 'IVA Retenido por Terceros (Bs.)' : 'IVA Retenido a Proveedores (Bs.)'}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-xs">
                                {bookData.summary.map(item => (
                                    <tr
                                        key={item.key}
                                        className={
                                            item.is_total
                                                ? 'bg-slate-100 dark:bg-gray-900 font-black text-gray-900 dark:text-white'
                                                : item.is_highlight
                                                    ? isSales
                                                        ? 'bg-teal-50/70 dark:bg-teal-950/30 font-black text-teal-900 dark:text-teal-200'
                                                        : 'bg-indigo-50/70 dark:bg-indigo-950/30 font-black text-indigo-900 dark:text-indigo-200'
                                                    : 'text-gray-700 dark:text-gray-300'
                                        }
                                    >
                                        <td className="px-5 py-3">{item.label}</td>
                                        <td className="px-5 py-3 text-right tabular-nums">
                                            {item.base !== null ? fmtBs(item.base) : '—'}
                                        </td>
                                        <td className="px-5 py-3 text-right tabular-nums">
                                            {item.tax !== null ? fmtBs(item.tax) : '—'}
                                        </td>
                                        <td className="px-5 py-3 text-right tabular-nums">
                                            {item.retained !== null ? fmtBs(item.retained) : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
