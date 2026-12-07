import React, { useState, useEffect, useMemo } from 'react';
import {
    X,
    Receipt,
    Building2,
    Calendar,
    Hash,
    AlertTriangle,
    ShieldAlert,
    CheckCircle2,
    Loader2,
    Layers,
    Package,
    Percent,
    FileText,
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface ConvertToInvoiceModalProps {
    events: any[]; // 1 event (single or multiservicio) OR 2+ events (batch consolidation)
    onClose: () => void;
    onSuccess: (createdInvoice: any) => void;
}

const fmtDateDisplay = (iso?: string) => {
    if (!iso) return '---';
    const base = String(iso).split('T')[0].split(' ')[0];
    const parts = base.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return base;
};

const addDaysIso = (isoDate: string, days: number) => {
    const d = new Date(`${isoDate}T12:00:00`);
    d.setDate(d.getDate() + (days || 0));
    return d.toISOString().split('T')[0];
};

const fmtDoc = (val: number, cur: 'USD' | 'VES') =>
    cur === 'VES'
        ? `Bs. ${Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ConvertToInvoiceModal({ events, onClose, onSuccess }: ConvertToInvoiceModalProps) {
    const todayIso = new Date().toISOString().split('T')[0];
    const isBatch = events.length > 1;
    const singleEvent = events[0];
    const singleDetails = singleEvent?.details || [];
    const isMultiservice = !isBatch && singleDetails.length > 1;
    const abiertoEvents = events.filter((e) => e.status === 'Abierto');
    const hasAbierto = abiertoEvents.length > 0;
    const MAX_FORMA_LIBRE_LINES = 14;

    const commonCostCenter = useMemo(() => {
        const ccs = Array.from(
            new Set(events.map((e) => String(e.cost_center || '').trim()).filter(Boolean))
        );
        return ccs.join(', ');
    }, [events]);

    const [loadingInit, setLoadingInit] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [customers, setCustomers] = useState<any[]>([]);
    const [correlatives, setCorrelatives] = useState<any>(null);
    const [creditCheck, setCreditCheck] = useState<any>(null);

    const existingCustomerId = useMemo(() => {
        const found = events.find((e) => e.customer_id);
        return found?.customer_id ? String(found.customer_id) : '';
    }, [events]);

    const unbilledSingleDetailIds = useMemo(
        () => singleDetails.filter((d: any) => !d.sales_invoice_id).map((d: any) => d.id),
        [singleDetails]
    );

    const [billingMode, setBillingMode] = useState<'consolidated' | 'partial'>('consolidated');
    const [detailMode, setDetailMode] = useState<'summary' | 'detailed'>(isBatch ? 'summary' : 'summary');
    const [selectedDetailIds, setSelectedDetailIds] = useState<number[]>(unbilledSingleDetailIds);
    const [confirmExecution, setConfirmExecution] = useState<boolean>(hasAbierto);

    const buildDefaultNote = (targetEvents: any[], targetDetailIds?: number[]) => {
        const idsLabel = targetEvents.map((e) => `#${e.id}`).join(', ');
        const dates: string[] = [];
        const locs: string[] = [];
        const ccs: string[] = [];
        const resps: string[] = [];
        for (const ev of targetEvents) {
            if (ev.cost_center && !ccs.includes(ev.cost_center)) ccs.push(ev.cost_center);
            if (ev.responsible && !resps.includes(ev.responsible)) resps.push(ev.responsible);
            const dets = (ev.details || []).filter((d: any) => {
                if (d.sales_invoice_id) return false;
                if (targetDetailIds && targetDetailIds.length > 0 && targetEvents.length === 1) {
                    return targetDetailIds.includes(d.id);
                }
                return true;
            });
            for (const d of dets) {
                const ds = fmtDateDisplay(d.service_date);
                if (ds && !dates.includes(ds)) dates.push(ds);
                if (d.location && !locs.includes(d.location)) locs.push(d.location);
            }
        }
        return `Servicio${targetEvents.length > 1 ? 's' : ''} ${idsLabel} • Fecha Evento: ${dates.join(', ') || fmtDateDisplay(todayIso)} • Centro de Costo: ${ccs.join(', ') || 'N/A'} • Solicita: ${resps.join(', ') || 'N/A'} • Ubicación: ${locs.join(', ') || 'N/A'}`;
    };

    const [form, setForm] = useState({
        customer_id: existingCustomerId,
        invoice_number: '',
        control_number: '',
        cost_center_reference: commonCostCenter,
        issue_date: todayIso,
        due_date: todayIso,
        currency: 'USD' as 'USD' | 'VES',
        exchange_rate: 0,
        iva_percentage: Number(singleEvent?.iva_percentage || 16) || 16,
        apply_igtf: false,
        deduct_inventory: false,
        administrative_note: buildDefaultNote(events, unbilledSingleDetailIds),
    });

    useEffect(() => {
        const init = async () => {
            try {
                const [custRes, corrRes, rateRes] = await Promise.all([
                    inventoryApi.getCustomers({ only_active: true, include_kpis: true }),
                    inventoryApi.getReceivablesCorrelatives(),
                    inventoryApi.getLatestRate().catch(() => ({ data: { rate_value: 0 } })),
                ]);
                const custList = custRes.data || [];
                setCustomers(custList);
                setCorrelatives(corrRes.data);
                const latestRate = Number(rateRes.data?.rate_value || 0);

                // Match by customer_id or fallback by exact company name
                let matchedCust = custList.find((c: any) => String(c.id) === existingCustomerId);
                if (!matchedCust && singleEvent?.company) {
                    const compNorm = String(singleEvent.company).trim().toLowerCase();
                    matchedCust = custList.find(
                        (c: any) =>
                            (c.legal_name || '').trim().toLowerCase() === compNorm ||
                            (c.trade_name || '').trim().toLowerCase() === compNorm
                    );
                }

                setForm((prev) => ({
                    ...prev,
                    customer_id: matchedCust ? String(matchedCust.id) : prev.customer_id,
                    due_date: matchedCust ? addDaysIso(prev.issue_date, Number(matchedCust.credit_days || 0)) : prev.due_date,
                    currency: matchedCust?.preferred_currency === 'VES' ? 'VES' : 'USD',
                    exchange_rate: latestRate > 0 ? latestRate : prev.exchange_rate,
                }));
            } catch {
                toast.error('Error al preparar conversión a factura');
            } finally {
                setLoadingInit(false);
            }
        };
        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const selectedCustomer = useMemo(
        () => customers.find((c) => String(c.id) === String(form.customer_id)) || null,
        [customers, form.customer_id]
    );

    const activeDetails = useMemo(() => {
        const result: any[] = [];
        for (const ev of events) {
            const unbilled = (ev.details || []).filter((d: any) => !d.sales_invoice_id);
            if (isMultiservice && billingMode === 'partial') {
                result.push(...unbilled.filter((d: any) => selectedDetailIds.includes(d.id)));
            } else {
                result.push(...unbilled);
            }
        }
        return result;
    }, [events, isMultiservice, billingMode, selectedDetailIds]);

    const totals = useMemo(() => {
        const subUsd = activeDetails.reduce((acc, d) => acc + Number(d.estimated_amount || 0), 0);
        const rate = Number(form.exchange_rate || 0);
        const factor = form.currency === 'VES' && rate > 0 ? rate : 1;
        const subtotal = Number((subUsd * factor).toFixed(2));
        const iva = Number((subtotal * (Number(form.iva_percentage || 0) / 100)).toFixed(2));
        const subPlusIva = Number((subtotal + iva).toFixed(2));
        const igtf = form.apply_igtf ? Number((subPlusIva * 0.03).toFixed(2)) : 0;
        const total = Number((subPlusIva + igtf).toFixed(2));
        const totalUsd = form.currency === 'USD' ? total : rate > 0 ? total / rate : 0;
        const totalVes = form.currency === 'VES' ? total : rate > 0 ? total * rate : 0;
        return { subtotal, iva, igtf, total, totalUsd, totalVes };
    }, [activeDetails, form.currency, form.exchange_rate, form.iva_percentage, form.apply_igtf]);

    // Previsualización exacta de líneas a imprimir en Forma Libre (Modo Resumido vs Detallado)
    const previewLines = useMemo(() => {
        const rate = Number(form.exchange_rate || 0);
        const factor = form.currency === 'VES' && rate > 0 ? rate : 1;
        const ivaPct = Number(form.iva_percentage || 0);
        const ccOverride = form.cost_center_reference.trim();

        const lines: Array<{
            key: string;
            description: string;
            quantity: number;
            unit_price: number;
            iva_pct: number;
            total: number;
        }> = [];

        if (detailMode === 'summary') {
            for (const ev of events) {
                const unbilled = (ev.details || []).filter((d: any) => {
                    if (d.sales_invoice_id) return false;
                    if (isMultiservice && billingMode === 'partial') {
                        return selectedDetailIds.includes(d.id);
                    }
                    return true;
                });
                if (unbilled.length === 0) continue;

                const dates: string[] = [];
                const locs: string[] = [];
                let pax = 0;
                let subUsd = 0;
                for (const d of unbilled) {
                    const df = fmtDateDisplay(d.service_date);
                    if (df && !dates.includes(df)) dates.push(df);
                    if (d.location && !locs.includes(d.location)) locs.push(d.location);
                    pax += Number(d.attendees || 0);
                    subUsd += Number(d.estimated_amount || 0);
                }
                const subDoc = Number((subUsd * factor).toFixed(2));
                const totDoc = Number((subDoc * (1 + ivaPct / 100)).toFixed(2));
                const ccStr = (ev.cost_center || ccOverride || 'N/A').trim();
                lines.push({
                    key: `svc-${ev.id}`,
                    description: `Servicio #${ev.id} (${dates.join(', ') || fmtDateDisplay(form.issue_date)}) - Catering / Alimentación • ${locs.join(', ') || 'N/A'} • ${pax} PAX • CC: ${ccStr}`,
                    quantity: 1,
                    unit_price: subDoc,
                    iva_pct: ivaPct,
                    total: totDoc,
                });
            }
        } else {
            for (const ev of events) {
                const unbilled = (ev.details || []).filter((d: any) => {
                    if (d.sales_invoice_id) return false;
                    if (isMultiservice && billingMode === 'partial') {
                        return selectedDetailIds.includes(d.id);
                    }
                    return true;
                });
                for (const d of unbilled) {
                    const df = fmtDateDisplay(d.service_date);
                    const prefix = isBatch || (ev.details || []).length > 1 ? `[Serv. #${ev.id} · ${df}] ` : '';
                    const rawItems = d.selected_items || [];
                    if (rawItems.length > 0) {
                        rawItems.forEach((it: any, idx: number) => {
                            const qty = Number(it.quantity || 1);
                            const unit = it.unit || 'Unidad';
                            const mult = unit === 'Caja' && it.is_sold_by_case ? Number(it.units_per_case || 1) : 1;
                            const unitDoc = Number((Number(it.price || 0) * mult * factor).toFixed(2));
                            const subDoc = Number((qty * unitDoc).toFixed(2));
                            const totDoc = Number((subDoc * (1 + ivaPct / 100)).toFixed(2));
                            lines.push({
                                key: `it-${ev.id}-${d.id}-${idx}`,
                                description: `${prefix}${it.name || 'Ítem de Servicio'}${unit && unit !== 'Unidad' ? ` (${unit})` : ''}`,
                                quantity: qty,
                                unit_price: unitDoc,
                                iva_pct: ivaPct,
                                total: totDoc,
                            });
                        });
                    } else {
                        const subDoc = Number((Number(d.estimated_amount || 0) * factor).toFixed(2));
                        const totDoc = Number((subDoc * (1 + ivaPct / 100)).toFixed(2));
                        lines.push({
                            key: `fb-${ev.id}-${d.id}`,
                            description: `${prefix}${ev.title} (${d.attendees || 0} PAX)`,
                            quantity: 1,
                            unit_price: subDoc,
                            iva_pct: ivaPct,
                            total: totDoc,
                        });
                    }
                }
            }
        }
        return lines;
    }, [events, detailMode, isBatch, isMultiservice, billingMode, selectedDetailIds, form.currency, form.exchange_rate, form.iva_percentage, form.cost_center_reference, form.issue_date]);

    const detailedLineCount = useMemo(() => {
        let count = 0;
        for (const d of activeDetails) {
            const items = d.selected_items || [];
            count += items.length > 0 ? items.length : 1;
        }
        return count;
    }, [activeDetails]);

    const exceedsSingleSheet = previewLines.length > MAX_FORMA_LIBRE_LINES;

    const isCreditSale = Boolean(form.due_date > form.issue_date);

    // Live credit check
    useEffect(() => {
        if (!form.customer_id) {
            setCreditCheck(null);
            return;
        }
        let cancelled = false;
        const run = async () => {
            try {
                const res = await inventoryApi.checkCustomerCredit(
                    parseInt(form.customer_id, 10),
                    Number(totals.totalUsd.toFixed(2)),
                    isCreditSale
                );
                if (!cancelled) setCreditCheck(res.data);
            } catch {
                if (!cancelled) setCreditCheck(null);
            }
        };
        const t = setTimeout(run, 200);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [form.customer_id, totals.totalUsd, isCreditSale]);

    const toggleDetailId = (id: number) => {
        setSelectedDetailIds((prev) => {
            const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
            setForm((f) => ({ ...f, administrative_note: buildDefaultNote(events, next) }));
            return next;
        });
    };

    const handleCustomerChange = (cid: string) => {
        const cust = customers.find((c) => String(c.id) === cid);
        setForm((prev) => ({
            ...prev,
            customer_id: cid,
            due_date: cust ? addDaysIso(prev.issue_date, Number(cust.credit_days || 0)) : prev.issue_date,
            currency: cust?.preferred_currency === 'VES' ? 'VES' : 'USD',
        }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.customer_id) {
            toast.error('Selecciona el Cliente del maestro para emitir la factura.');
            return;
        }
        if (hasAbierto && !confirmExecution) {
            toast.error('Debes confirmar la ejecución de los servicios abiertos para poder facturarlos.');
            return;
        }
        if (activeDetails.length === 0) {
            toast.error('Selecciona al menos una jornada/sub-servicio pendiente por facturar.');
            return;
        }
        if (creditCheck?.blocked) {
            toast.error('Venta a crédito bloqueada por la política del cliente.');
            return;
        }
        if (Number(form.exchange_rate || 0) <= 0) {
            toast.error('Ingresa una Tasa BCV válida mayor a 0.');
            return;
        }

        setSubmitting(true);
        try {
            const res = await inventoryApi.convertServicesToInvoice({
                service_event_ids: events.map((ev) => ev.id),
                detail_ids: isMultiservice && billingMode === 'partial' ? selectedDetailIds : null,
                customer_id: parseInt(form.customer_id, 10),
                confirm_execution: confirmExecution,
                billing_detail_mode: detailMode,
                cost_center_reference: form.cost_center_reference.trim() || null,
                invoice_number: form.invoice_number.trim() || null,
                control_number: form.control_number.trim() || null,
                issue_date: form.issue_date,
                due_date: form.due_date,
                currency: form.currency,
                exchange_rate: Number(form.exchange_rate),
                iva_percentage: Number(form.iva_percentage),
                apply_igtf: form.apply_igtf,
                deduct_inventory: form.deduct_inventory,
                administrative_note: form.administrative_note.trim() || null,
            });
            toast.success(`Factura #${res.data.invoice_number} emitida y registrada en Cuentas por Cobrar.`);
            onSuccess(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al convertir servicio a factura');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm z-[80] flex items-center justify-center p-4"
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-gray-900 rounded-3xl max-w-4xl w-full max-h-[92vh] shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden"
            >
                {/* Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-emerald-50 to-white dark:from-emerald-950/40 dark:to-gray-900 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
                            <Receipt size={22} />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-gray-900 dark:text-white">
                                {isBatch
                                    ? `Facturación Consolidada (${events.length} Servicios)`
                                    : `Convertir Servicio #${singleEvent.id} a Factura Fiscal`}
                            </h3>
                            <p className="text-xs text-gray-500">
                                Generación automática en Cuentas por Cobrar con trazabilidad bidireccional
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                    >
                        <X size={20} />
                    </button>
                </div>

                {loadingInit ? (
                    <div className="py-20 flex flex-col items-center justify-center gap-3 text-gray-400">
                        <Loader2 className="animate-spin text-primary" size={34} />
                        <span className="text-xs font-bold">Cargando correlativos, tasa BCV y perfil de crédito...</span>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
                            {/* 1-Step Execution Confirmation when any selected service is Abierto */}
                            {hasAbierto && (
                                <label className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        className="mt-0.5 w-4 h-4 rounded text-primary"
                                        checked={confirmExecution}
                                        onChange={(e) => setConfirmExecution(e.target.checked)}
                                    />
                                    <div className="text-xs text-amber-900 dark:text-amber-200">
                                        <div className="font-black uppercase">Confirmar ejecución y facturar en un paso</div>
                                        <div className="mt-0.5 opacity-90">
                                            {abiertoEvents.length === 1
                                                ? <>El servicio <strong>#{abiertoEvents[0].id}</strong> está en estado <strong>ABIERTO</strong>.</>
                                                : <>Los servicios <strong>{abiertoEvents.map((e) => `#${e.id}`).join(', ')}</strong> están en estado <strong>ABIERTO</strong>.</>}{' '}
                                            Al marcar esta casilla confirmas que fueron ejecutados en sitio y autorizas emitir la factura inmediatamente.
                                        </div>
                                    </div>
                                </label>
                            )}

                            {/* Credit Control Alert */}
                            {creditCheck && creditCheck.warnings?.length > 0 && (
                                <div
                                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                        creditCheck.blocked
                                            ? 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
                                            : 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                                    }`}
                                >
                                    <div className="flex items-start gap-2.5 text-xs">
                                        {creditCheck.blocked ? (
                                            <ShieldAlert size={20} className="text-red-600 shrink-0 mt-0.5" />
                                        ) : (
                                            <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                                        )}
                                        <div className="space-y-0.5">
                                            <div className="font-black uppercase">
                                                {creditCheck.blocked
                                                    ? 'Venta a Crédito Bloqueada por Política del Cliente'
                                                    : 'Advertencia de Control de Crédito'}
                                            </div>
                                            {creditCheck.warnings.map((w: string, i: number) => (
                                                <div key={i}>{w}</div>
                                            ))}
                                        </div>
                                    </div>
                                    {creditCheck.blocked && isCreditSale && (
                                        <button
                                            type="button"
                                            onClick={() => setForm((p) => ({ ...p, due_date: p.issue_date }))}
                                            className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shrink-0"
                                        >
                                            Cambiar a Contado
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* MULTISERVICIO Mode Selector */}
                            {isMultiservice && (
                                <div className="p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-900/15 border border-purple-200 dark:border-purple-800 space-y-3">
                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-purple-900 dark:text-purple-200">
                                            <Layers size={15} className="text-purple-600" />
                                            Modalidad Multiservicio ({singleDetails.length} Jornadas)
                                        </div>
                                        <div className="flex items-center gap-1.5 bg-white dark:bg-gray-800 p-1 rounded-xl border border-purple-200 dark:border-purple-700 text-xs font-bold">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setBillingMode('consolidated');
                                                    setSelectedDetailIds(unbilledSingleDetailIds);
                                                    setForm((f) => ({
                                                        ...f,
                                                        administrative_note: buildDefaultNote(events, unbilledSingleDetailIds),
                                                    }));
                                                }}
                                                className={`px-3 py-1.5 rounded-lg transition-all ${
                                                    billingMode === 'consolidated'
                                                        ? 'bg-purple-600 text-white'
                                                        : 'text-gray-500 hover:text-gray-800'
                                                }`}
                                            >
                                                Facturación Consolidada
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setBillingMode('partial')}
                                                className={`px-3 py-1.5 rounded-lg transition-all ${
                                                    billingMode === 'partial'
                                                        ? 'bg-purple-600 text-white'
                                                        : 'text-gray-500 hover:text-gray-800'
                                                }`}
                                            >
                                                Parcial por Sub-servicio
                                            </button>
                                        </div>
                                    </div>

                                    {billingMode === 'partial' && (
                                        <div className="space-y-2">
                                            {singleDetails.map((d: any, idx: number) => {
                                                const alreadyBilled = Boolean(d.sales_invoice_id);
                                                const checked = !alreadyBilled && selectedDetailIds.includes(d.id);
                                                return (
                                                    <label
                                                        key={d.id}
                                                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs transition-all ${
                                                            alreadyBilled
                                                                ? 'bg-gray-100/80 dark:bg-gray-800/50 border-gray-200 opacity-60 cursor-not-allowed'
                                                                : checked
                                                                ? 'bg-white dark:bg-gray-800 border-purple-400 shadow-sm cursor-pointer'
                                                                : 'bg-white/70 dark:bg-gray-900 border-gray-200 dark:border-gray-700 cursor-pointer'
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <input
                                                                type="checkbox"
                                                                disabled={alreadyBilled}
                                                                checked={checked}
                                                                onChange={() => toggleDetailId(d.id)}
                                                                className="w-4 h-4 rounded text-purple-600"
                                                            />
                                                            <div>
                                                                <div className="font-bold text-gray-900 dark:text-white">
                                                                    Sub-servicio #{idx + 1} · {fmtDateDisplay(d.service_date)} ({d.service_time})
                                                                </div>
                                                                <div className="text-[11px] text-gray-500">
                                                                    {d.location || 'Sin ubicación'} · {d.attendees} PAX · {(d.selected_items || []).length} ítems
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="text-right">
                                                            {alreadyBilled ? (
                                                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-black text-[10px]">
                                                                    Facturado {d.invoice_number || ''}
                                                                </span>
                                                            ) : (
                                                                <span className="font-mono font-black text-gray-900 dark:text-white">
                                                                    ${Number(d.estimated_amount || 0).toFixed(2)}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Batch Summary List */}
                            {isBatch && (
                                <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-900/15 border border-indigo-200 dark:border-indigo-800 space-y-2">
                                    <div className="text-xs font-black uppercase text-indigo-900 dark:text-indigo-200">
                                        Servicios incluidos en esta Factura Consolidada ({events.length})
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {events.map((ev) => (
                                            <span
                                                key={ev.id}
                                                className="px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-indigo-200 dark:border-indigo-700 text-xs font-bold text-gray-800 dark:text-gray-200"
                                            >
                                                #{ev.id} · {ev.title} ({ev.cost_center || 'Sin C.C.'}) · $
                                                {(ev.details || []).reduce((a: number, d: any) => a + Number(d.estimated_amount || 0), 0).toFixed(2)}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Fiscal & Billing Fields */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                <div className="sm:col-span-2 space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                        <Building2 size={12} /> Cliente Fiscal (Maestro) *
                                    </label>
                                    <select
                                        required
                                        disabled={Boolean(existingCustomerId)}
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white disabled:opacity-75"
                                        value={form.customer_id}
                                        onChange={(e) => handleCustomerChange(e.target.value)}
                                    >
                                        <option value="">Seleccionar Cliente...</option>
                                        {customers.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.legal_name} ({c.rif})
                                            </option>
                                        ))}
                                    </select>
                                    {selectedCustomer && (
                                        <div className="text-[10px] text-gray-500">
                                            {selectedCustomer.iva_condition} · {selectedCustomer.payment_condition} ({selectedCustomer.credit_days}d)
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                        <Hash size={12} /> N° Factura (Siguiente)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder={correlatives?.next_invoice_preview || 'Auto'}
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white"
                                        value={form.invoice_number}
                                        onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                        <Hash size={12} /> N° Control (Siguiente)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder={correlatives?.next_control_preview || 'Auto'}
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white"
                                        value={form.control_number}
                                        onChange={(e) => setForm({ ...form, control_number: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                        <Calendar size={12} /> Fecha Emisión
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white"
                                        value={form.issue_date}
                                        onChange={(e) => {
                                            const nextIssue = e.target.value;
                                            const days = Number(selectedCustomer?.credit_days || 0);
                                            setForm({
                                                ...form,
                                                issue_date: nextIssue,
                                                due_date: addDaysIso(nextIssue, days),
                                            });
                                        }}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                        <Calendar size={12} /> Fecha Vencimiento
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        min={form.issue_date}
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white"
                                        value={form.due_date}
                                        onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Moneda & Tasa BCV</label>
                                    <div className="flex gap-1.5">
                                        <select
                                            className="w-20 px-2 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white"
                                            value={form.currency}
                                            onChange={(e) =>
                                                setForm({ ...form, currency: e.target.value === 'VES' ? 'VES' : 'USD' })
                                            }
                                        >
                                            <option value="USD">USD</option>
                                            <option value="VES">VES</option>
                                        </select>
                                        <input
                                            type="number"
                                            step="0.0001"
                                            min="0.01"
                                            required
                                            className="flex-1 px-2.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-blue-200 dark:border-blue-800 rounded-xl text-xs font-mono font-black text-blue-700 dark:text-blue-300"
                                            value={form.exchange_rate || ''}
                                            onChange={(e) =>
                                                setForm({ ...form, exchange_rate: parseFloat(e.target.value) || 0 })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">Condición IVA</label>
                                    <select
                                        className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white"
                                        value={form.iva_percentage}
                                        onChange={(e) => setForm({ ...form, iva_percentage: Number(e.target.value) })}
                                    >
                                        <option value={16}>IVA General (16%)</option>
                                        <option value={8}>IVA Reducido (8%)</option>
                                        <option value={0}>Exento (0%)</option>
                                    </select>
                                </div>

                                <div className="sm:col-span-2 lg:col-span-4 space-y-1">
                                    <label className="text-[11px] font-bold text-gray-500 uppercase">
                                        Centro de Costo / Referencia General (Editable)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Ej: 10531-400"
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-mono font-bold dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={form.cost_center_reference}
                                        onChange={(e) => setForm({ ...form, cost_center_reference: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Selector de Modo de Impresión en Forma Libre + Control de Capacidad (14 líneas) */}
                            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-gray-800/70 border border-slate-200 dark:border-gray-700 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs font-black uppercase tracking-wider text-gray-800 dark:text-white flex items-center gap-2">
                                        <FileText size={15} className="text-indigo-600" />
                                        Modo de Impresión en Forma Libre (Hoja Preimpresa)
                                    </div>
                                    <span
                                        className={`px-3 py-1 rounded-full text-[11px] font-black border ${
                                            exceedsSingleSheet
                                                ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700'
                                                : 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-200 dark:border-emerald-700'
                                        }`}
                                    >
                                        Líneas a imprimir: {previewLines.length} de {MAX_FORMA_LIBRE_LINES} máximas{' '}
                                        {exceedsSingleSheet ? '(Supera 1 hoja)' : '(Cabe en 1 hoja de Forma Libre)'}
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setDetailMode('summary')}
                                        className={`text-left p-3.5 rounded-xl border-2 transition-all ${
                                            detailMode === 'summary'
                                                ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-sm'
                                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-indigo-300'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-black text-gray-900 dark:text-white">
                                                Modo Resumido por Servicio
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                                                Recomendado Forma Libre
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                            Convierte cada servicio en <strong>1 sola línea fiscal</strong> ({events.length} línea{events.length === 1 ? '' : 's'}) y adjunta automáticamente el Anexo Detallado (N° REL-{form.invoice_number || correlatives?.next_invoice_preview || 'FAC'}).
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setDetailMode('detailed')}
                                        className={`text-left p-3.5 rounded-xl border-2 transition-all ${
                                            detailMode === 'detailed'
                                                ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-sm'
                                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-indigo-300'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-black text-gray-900 dark:text-white">
                                                Modo Detallado (Ítem por ítem)
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-[10px] font-bold">
                                                {detailedLineCount} líneas
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                            Lista todos los platos/productos individuales de cada servicio directamente en la factura.
                                        </p>
                                    </button>
                                </div>

                                {exceedsSingleSheet && (
                                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/25 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                                        <div className="flex items-start gap-2">
                                            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                                            <span className="font-bold">
                                                Este desglose supera 1 hoja de Forma Libre y consumiría 2 números de control. Usa el Modo Resumido por Servicio.
                                            </span>
                                        </div>
                                        {detailMode === 'detailed' && (
                                            <button
                                                type="button"
                                                onClick={() => setDetailMode('summary')}
                                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-black shrink-0"
                                            >
                                                Usar Modo Resumido
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Previsualización de Líneas Fiscales */}
                                <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden">
                                    <div className="max-h-44 overflow-y-auto custom-scrollbar">
                                        <table className="w-full text-left text-[11px]">
                                            <thead className="bg-gray-100 dark:bg-gray-800 text-[10px] font-black uppercase text-gray-500 sticky top-0">
                                                <tr>
                                                    <th className="px-3 py-2">Descripción en Factura</th>
                                                    <th className="px-2 py-2 text-right">Cant.</th>
                                                    <th className="px-2 py-2 text-right">Precio Unit.</th>
                                                    <th className="px-2 py-2 text-center">IVA</th>
                                                    <th className="px-3 py-2 text-right">Total</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                                {previewLines.map((ln) => (
                                                    <tr key={ln.key}>
                                                        <td className="px-3 py-2 font-medium text-gray-800 dark:text-gray-200">
                                                            {ln.description}
                                                        </td>
                                                        <td className="px-2 py-2 text-right font-mono font-bold">
                                                            {ln.quantity}
                                                        </td>
                                                        <td className="px-2 py-2 text-right font-mono">
                                                            {fmtDoc(ln.unit_price, form.currency)}
                                                        </td>
                                                        <td className="px-2 py-2 text-center font-bold">
                                                            {ln.iva_pct === 0 ? 'Exento' : `${ln.iva_pct}%`}
                                                        </td>
                                                        <td className="px-3 py-2 text-right font-mono font-black text-gray-900 dark:text-white">
                                                            {fmtDoc(ln.total, form.currency)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>

                            {/* Administrative Note */}
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-gray-500 uppercase flex items-center gap-1">
                                    <FileText size={12} /> Nota Administrativa en Factura (Editable)
                                </label>
                                <textarea
                                    rows={2}
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-medium dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                    value={form.administrative_note}
                                    onChange={(e) => setForm({ ...form, administrative_note: e.target.value })}
                                />
                            </div>

                            {/* Optional switches: Kardex + IGTF */}
                            <div className="flex flex-wrap items-center gap-4 text-xs">
                                <label className="flex items-center gap-2 cursor-pointer select-none px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                                    <input
                                        type="checkbox"
                                        className="w-4 h-4 rounded text-primary"
                                        checked={form.deduct_inventory}
                                        onChange={(e) => setForm({ ...form, deduct_inventory: e.target.checked })}
                                    />
                                    <Package size={14} className="text-emerald-600" />
                                    <span className="font-bold text-gray-700 dark:text-gray-200">
                                        Descontar stock en Kardex (ítems vinculados, fecha del evento)
                                    </span>
                                </label>

                                <label className="flex items-center gap-2 cursor-pointer select-none px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                                    <input
                                        type="checkbox"
                                        className="w-4 h-4 rounded text-indigo-600"
                                        checked={form.apply_igtf}
                                        onChange={(e) => setForm({ ...form, apply_igtf: e.target.checked })}
                                    />
                                    <Percent size={14} className="text-indigo-600" />
                                    <span className="font-bold text-gray-700 dark:text-gray-200">Aplicar IGTF (3%)</span>
                                </label>
                            </div>

                            {/* Live Summary Strip (Subtotal, IVA, Total con IVA) */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                                <div>
                                    <div className="text-[10px] font-black uppercase text-gray-500">Subtotal</div>
                                    <div className="text-base font-black font-mono text-gray-900 dark:text-white">
                                        {fmtDoc(totals.subtotal, form.currency)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-black uppercase text-gray-500">
                                        IVA ({form.iva_percentage}%)
                                    </div>
                                    <div className="text-base font-black font-mono text-gray-900 dark:text-white">
                                        {fmtDoc(totals.iva, form.currency)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">
                                        Total con IVA{form.apply_igtf ? ' + IGTF' : ''}
                                    </div>
                                    <div className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400">
                                        {fmtDoc(totals.total, form.currency)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-400">
                                        Equiv. BCV ({Number(form.exchange_rate || 0).toFixed(2)})
                                    </div>
                                    <div className="text-sm font-black font-mono text-blue-700 dark:text-blue-300 mt-0.5">
                                        {form.currency === 'USD'
                                            ? fmtDoc(totals.totalVes, 'VES')
                                            : fmtDoc(totals.totalUsd, 'USD')}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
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
                                disabled={
                                    submitting ||
                                    Boolean(creditCheck?.blocked) ||
                                    activeDetails.length === 0 ||
                                    (hasAbierto && !confirmExecution)
                                }
                                className="px-7 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-lg shadow-primary/20 flex items-center gap-2 disabled:opacity-50"
                            >
                                {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                                Emitir Factura ({correlatives?.next_invoice_preview || 'Auto'})
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
