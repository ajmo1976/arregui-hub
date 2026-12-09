import React, { useState, useEffect, useRef } from 'react';
import {
    X,
    Loader2,
    Plus,
    Trash2,
    FileText,
    Calendar,
    Hash,
    Truck,
    Sparkles,
    Upload,
    Eye,
    AlertTriangle,
    RefreshCw,
    PlusCircle,
    Briefcase,
    CheckCircle2,
    CreditCard,
    Paperclip,
    ArrowLeft
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';

export const EXPENSE_CATEGORIES = [
    'Honorarios Profesionales',
    'Contabilidad',
    'Sistemas / TI',
    'RRHH / Cestaticket',
    'Salud Ocupacional',
    'Mantenimiento',
    'Decoración / Mobiliario',
    'Servicios Básicos',
    'Impuestos / Tasas',
    'Otros Gastos',
];

interface Props {
    onClose: () => void;
    onSuccess: (createdInvoice?: any) => void;
    editPurchase?: any;
}

interface ConceptLine {
    id: string;
    description: string;
    quantity: number;
    unit_price: number;
    discount: number;
    tax_percentage: number;
    applies_islr: boolean;
}

export default function ExpenseInvoiceForm({ onClose, onSuccess, editPurchase }: Props) {
    const isEditMode = Boolean(editPurchase?.id);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const attachOnlyInputRef = useRef<HTMLInputElement | null>(null);

    const [loading, setLoading] = useState(false);
    const [parsing, setParsing] = useState(false);
    const [uploadingAttachment, setUploadingAttachment] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const [providers, setProviders] = useState<any[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
    const [bcvRateSystem, setBcvRateSystem] = useState<number>(0);

    const resolveUrl = (url?: string | null) => {
        if (!url) return '';
        if (url.startsWith('http://') || url.startsWith('https://')) return url;
        return `${BACKEND_URL}${url.startsWith('/') ? '' : '/'}${url}`;
    };

    const [formData, setFormData] = useState({
        invoice_date: editPurchase?.invoice_date
            ? String(editPurchase.invoice_date).split('T')[0]
            : new Date().toISOString().split('T')[0],
        invoice_number: editPurchase?.invoice_number || '',
        control_number: editPurchase?.control_number || '',
        provider_id: editPurchase?.provider_id ? String(editPurchase.provider_id) : '',
        expense_category: editPurchase?.expense_category || 'Honorarios Profesionales',
        currency: (editPurchase?.currency === 'USD' ? 'USD' : 'VES') as 'VES' | 'USD',
        exchange_rate: Number(editPurchase?.exchange_rate || 0),
        islr_retention: Number(editPurchase?.islr_retention || 0),
        iva_retention: Number(editPurchase?.iva_retention || 0),
        iva_retention_percentage: Number(editPurchase?.iva_retention_percentage || 0),
        invoice_image_url: (editPurchase?.invoice_image_url || null) as string | null,
        notes: editPurchase?.notes || '',
        mark_as_paid: false,
        payment_method: 'Transferencia',
        payment_reference: '',
    });

    const [lines, setLines] = useState<ConceptLine[]>(() => {
        if (editPurchase?.expense_items?.length) {
            return editPurchase.expense_items.map((it: any) => ({
                id: Math.random().toString(36).slice(2, 10),
                description: it.description || '',
                quantity: Number(it.quantity || 1),
                unit_price: Number(it.unit_price || 0),
                discount: Number(it.discount || 0),
                tax_percentage: Number(it.tax_percentage ?? 16),
                applies_islr: Boolean(it.applies_islr),
            }));
        }
        return [
            {
                id: Math.random().toString(36).slice(2, 10),
                description: '',
                quantity: 1,
                unit_price: 0,
                discount: 0,
                tax_percentage: 16,
                applies_islr: false,
            }
        ];
    });

    const [scanInfo, setScanInfo] = useState<{
        providerName: string | null;
        providerRuc: string | null;
        providerAddress: string | null;
        extractedNetToPay: number | null;
        extractedUsdEquiv: number | null;
        warnings: string[];
    } | null>(null);

    const [previewUrls, setPreviewUrls] = useState<{ url: string; name: string; isPdf: boolean; isRemote?: boolean }[]>(() => {
        if (!editPurchase?.invoice_image_url) return [];
        const full = editPurchase.invoice_image_url.startsWith('http')
            ? editPurchase.invoice_image_url
            : `${BACKEND_URL}${editPurchase.invoice_image_url.startsWith('/') ? '' : '/'}${editPurchase.invoice_image_url}`;
        return [{
            url: full,
            name: `Respaldo Factura #${editPurchase.invoice_number}`,
            isPdf: full.split('?')[0].toLowerCase().endsWith('.pdf'),
            isRemote: true,
        }];
    });
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    // Fiscal regime & automatic retention flags
    const [isSpecialTaxpayer, setIsSpecialTaxpayer] = useState<boolean>(true);
    const [autoIvaRetention, setAutoIvaRetention] = useState<boolean>(!isEditMode);
    const [ivaRetOverridePct, setIvaRetOverridePct] = useState<number | null>(null);
    const [autoIslrRetention, setAutoIslrRetention] = useState<boolean>(!isEditMode);

    // Quick-create provider modal
    const [showQuickProvider, setShowQuickProvider] = useState(false);
    const [quickProviderSaving, setQuickProviderSaving] = useState(false);
    const [quickProviderForm, setQuickProviderForm] = useState({ name: '', ruc: '', phone: '', address: '' });

    useEffect(() => {
        const init = async () => {
            try {
                const [provRes, pmRes, cfgRes, retRes] = await Promise.all([
                    inventoryApi.getProviders(),
                    inventoryApi.getParameters('payment_method'),
                    inventoryApi.getSystemConfig(),
                    inventoryApi.getRetentionConfig().catch(() => ({ data: { is_special_taxpayer: true } })),
                ]);
                setProviders(provRes.data);
                setPaymentMethods(pmRes.data.filter((p: any) => p.is_active));
                const rate = Number(cfgRes.data?.exchange_rate || 0);
                setBcvRateSystem(rate);
                setIsSpecialTaxpayer(retRes.data?.is_special_taxpayer !== false);
            } catch (err) {
                console.error(err);
            }
        };
        init();
    }, []);

    useEffect(() => {
        return () => {
            previewUrls.forEach(p => { if (!p.isRemote) URL.revokeObjectURL(p.url); });
        };
    }, [previewUrls]);

    const handleAttachOnlyFiles = async (fileList: FileList | File[]) => {
        const selected = Array.from(fileList).slice(0, 8);
        if (selected.length === 0) return;

        const fd = new FormData();
        selected.forEach(f => fd.append('files', f));
        fd.append('prefix', 'uploads/purchases');

        setUploadingAttachment(true);

        try {
            const res = await inventoryApi.uploadStandaloneAttachment(fd);
            const savedUrl: string = res.data.url;
            setFormData(prev => ({ ...prev, invoice_image_url: savedUrl }));
            previewUrls.forEach(p => { if (!p.isRemote) URL.revokeObjectURL(p.url); });
            const full = resolveUrl(savedUrl);
            setPreviewUrls([{
                url: full,
                name: selected.length > 1 ? `Factura (${selected.length} págs.)` : selected[0].name,
                isPdf: full.split('?')[0].toLowerCase().endsWith('.pdf'),
                isRemote: true,
            }]);
            toast.success('Respaldo de factura adjuntado.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir archivo adjunto');
        } finally {
            setUploadingAttachment(false);
            if (attachOnlyInputRef.current) attachOnlyInputRef.current.value = '';
        }
    };

    const handleFiles = async (fileList: FileList | File[]) => {
        const selected = Array.from(fileList).slice(0, 5);
        if (selected.length === 0) return;

        previewUrls.forEach(p => URL.revokeObjectURL(p.url));
        setPreviewUrls(
            selected.map(f => ({
                url: URL.createObjectURL(f),
                name: f.name,
                isPdf: f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
            }))
        );

        const fd = new FormData();
        selected.forEach(f => fd.append('files', f));
        fd.append('mode', 'expense');

        setParsing(true);
        try {
            const res = await inventoryApi.parseInvoice(fd);
            const data = res.data;
            const rate = Number(data.detected_exchange_rate || 0);
            const cur = data.currency === 'USD' ? 'USD' : 'VES';

            const matchedProv = data.matched_provider_id
                ? providers.find(p => String(p.id) === String(data.matched_provider_id))
                : null;
            const matchedIslrConcept = matchedProv?.islr_concept || null;
            const extractedIslr = Number(data.extracted_islr_retention || 0);

            if (data.matched_provider_id) {
                setIvaRetOverridePct(null);
                setAutoIvaRetention(true);
            }

            let scannedLines: ConceptLine[] = [];
            if (data.items && data.items.length > 0) {
                scannedLines = data.items.map((it: any) => ({
                    id: Math.random().toString(36).slice(2, 10),
                    description: it.raw_description || '',
                    quantity: Number(it.quantity || 1),
                    unit_price: Number(it.unit_cost || 0),
                    discount: 0,
                    tax_percentage: Number(it.tax_percentage ?? (it.is_exempt ? 0 : 16)),
                    applies_islr: false,
                }));

                if (extractedIslr > 0 && matchedIslrConcept) {
                    const pct = Number(matchedIslrConcept.retention_percentage || 0);
                    const sustBs = Number(matchedIslrConcept.sustraendo || 0);
                    const effRate = rate > 0 ? rate : bcvRateSystem;
                    const sustInDocCur = cur === 'VES'
                        ? sustBs
                        : (effRate > 0 ? sustBs / effRate : 0);
                    const calcIslrForBase = (base: number) =>
                        base > 0 ? Number(Math.max(0, (base * (pct / 100)) - sustInDocCur).toFixed(2)) : 0;
                    const tol = Math.max(1.0, extractedIslr * 0.01);

                    // 1. Check if a single item's base matches the extracted ISLR retention (e.g. Cestaticket commission)
                    const singleMatchIdx = scannedLines.findIndex(l => {
                        const base = Math.max(0, l.quantity * l.unit_price - l.discount);
                        return Math.abs(calcIslrForBase(base) - extractedIslr) <= tol;
                    });
                    if (singleMatchIdx >= 0) {
                        scannedLines[singleMatchIdx].applies_islr = true;
                        setAutoIslrRetention(true);
                    } else {
                        // 2. Check if only taxable (IVA > 0) items match
                        const taxableBase = scannedLines
                            .filter(l => l.tax_percentage > 0)
                            .reduce((acc, l) => acc + Math.max(0, l.quantity * l.unit_price - l.discount), 0);
                        const totalBase = scannedLines
                            .reduce((acc, l) => acc + Math.max(0, l.quantity * l.unit_price - l.discount), 0);
                        if (taxableBase > 0 && Math.abs(calcIslrForBase(taxableBase) - extractedIslr) <= tol) {
                            scannedLines = scannedLines.map(l => ({ ...l, applies_islr: l.tax_percentage > 0 }));
                            setAutoIslrRetention(true);
                        } else if (totalBase > 0 && Math.abs(calcIslrForBase(totalBase) - extractedIslr) <= tol) {
                            scannedLines = scannedLines.map(l => ({ ...l, applies_islr: true }));
                            setAutoIslrRetention(true);
                        } else {
                            // Keep AI-extracted ISLR untouched for manual review
                            setAutoIslrRetention(false);
                        }
                    }
                } else if (extractedIslr > 0) {
                    setAutoIslrRetention(false);
                } else if (data.matched_provider_id) {
                    setAutoIslrRetention(true);
                }
            } else if (data.matched_provider_id) {
                setAutoIslrRetention(extractedIslr <= 0);
            }

            setFormData(prev => ({
                ...prev,
                invoice_date: data.invoice_date || prev.invoice_date,
                invoice_number: data.invoice_number || prev.invoice_number,
                control_number: data.control_number || prev.control_number,
                provider_id: data.matched_provider_id ? data.matched_provider_id.toString() : prev.provider_id,
                expense_category: data.suggested_expense_category || prev.expense_category,
                currency: cur,
                exchange_rate: rate,
                islr_retention: extractedIslr,
                iva_retention: Number(data.extracted_iva_retention || 0),
                invoice_image_url: data.invoice_image_url || prev.invoice_image_url,
                mark_as_paid: false,
                payment_method: data.suggested_payment_method || prev.payment_method,
            }));

            setScanInfo({
                providerName: data.provider_name || null,
                providerRuc: data.provider_ruc || null,
                providerAddress: data.provider_address || null,
                extractedNetToPay: data.extracted_net_to_pay ?? data.extracted_total ?? null,
                extractedUsdEquiv: data.extracted_usd_equivalent ?? null,
                warnings: data.warnings || [],
            });

            if (scannedLines.length > 0) {
                setLines(scannedLines);
                toast.success(`Factura de gasto escaneada (${scannedLines.length} concepto${scannedLines.length === 1 ? '' : 's'}).`);
            } else {
                toast.warning('Factura leída, pero sin conceptos detectados. Agrégalos manualmente.');
            }
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al analizar la factura con IA');
        } finally {
            setParsing(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const addLine = () => {
        setLines(prev => [
            ...prev,
            {
                id: Math.random().toString(36).slice(2, 10),
                description: '',
                quantity: 1,
                unit_price: 0,
                discount: 0,
                tax_percentage: 16,
                applies_islr: false,
            }
        ]);
    };

    const updateLine = (id: string, field: keyof ConceptLine, value: any) => {
        setLines(prev => prev.map(l => (l.id === id ? { ...l, [field]: value } : l)));
    };

    const removeLine = (id: string) => {
        if (lines.length === 1) return;
        setLines(prev => prev.filter(l => l.id !== id));
    };

    // Fiscal calculations in document's original currency (VES or USD)
    const lineBase = (l: ConceptLine) => Math.max(0, (l.quantity || 0) * (l.unit_price || 0) - (l.discount || 0));

    const subtotalExemptOrig = lines
        .filter(l => (l.tax_percentage || 0) === 0)
        .reduce((acc, l) => acc + lineBase(l), 0);

    const subtotalTaxableOrig = lines
        .filter(l => (l.tax_percentage || 0) > 0)
        .reduce((acc, l) => acc + lineBase(l), 0);

    const taxAmountOrig = lines
        .filter(l => (l.tax_percentage || 0) > 0)
        .reduce((acc, l) => acc + lineBase(l) * ((l.tax_percentage || 0) / 100), 0);

    const subtotalIslrBaseOrig = lines
        .filter(l => l.applies_islr)
        .reduce((acc, l) => acc + lineBase(l), 0);

    const selectedProviderObj = providers.find(p => String(p.id) === String(formData.provider_id));
    const providerIvaPct = Number(selectedProviderObj?.iva_retention_percentage || 0);
    const effectiveIvaRetPct = ivaRetOverridePct !== null ? ivaRetOverridePct : providerIvaPct;
    const providerIslrConcept = selectedProviderObj?.islr_concept || null;

    // Automatically recalculate IVA retention (only if company is Contribuyente Especial)
    useEffect(() => {
        if (!isSpecialTaxpayer) {
            if (!isEditMode) {
                setFormData(prev => (
                    prev.iva_retention === 0 && prev.iva_retention_percentage === 0
                        ? prev
                        : { ...prev, iva_retention: 0, iva_retention_percentage: 0 }
                ));
            }
            return;
        }
        if (!autoIvaRetention) return;
        const nextIvaRet = effectiveIvaRetPct > 0 && taxAmountOrig > 0
            ? Number((taxAmountOrig * (effectiveIvaRetPct / 100)).toFixed(2))
            : 0;
        const nextPct = nextIvaRet > 0 ? effectiveIvaRetPct : 0;
        setFormData(prev => {
            if (prev.iva_retention === nextIvaRet && prev.iva_retention_percentage === nextPct) {
                return prev;
            }
            return {
                ...prev,
                iva_retention: nextIvaRet,
                iva_retention_percentage: nextPct,
            };
        });
    }, [isSpecialTaxpayer, isEditMode, autoIvaRetention, effectiveIvaRetPct, taxAmountOrig, formData.provider_id]);

    // Automatically recalculate ISLR retention (Decreto 1.808 — applies only to lines toggled with applies_islr)
    useEffect(() => {
        if (!autoIslrRetention) return;
        const baseForIslr = subtotalIslrBaseOrig;
        let nextIslr = 0;
        if (providerIslrConcept && baseForIslr > 0) {
            const pct = Number(providerIslrConcept.retention_percentage || 0);
            const sustBs = Number(providerIslrConcept.sustraendo || 0);
            const effRate = formData.exchange_rate > 0 ? formData.exchange_rate : bcvRateSystem;
            const sustInDocCur = formData.currency === 'VES'
                ? sustBs
                : (effRate > 0 ? sustBs / effRate : 0);
            nextIslr = Number(Math.max(0, (baseForIslr * (pct / 100)) - sustInDocCur).toFixed(2));
        }
        setFormData(prev => (prev.islr_retention === nextIslr ? prev : { ...prev, islr_retention: nextIslr }));
    }, [autoIslrRetention, providerIslrConcept, subtotalIslrBaseOrig, formData.currency, formData.exchange_rate, bcvRateSystem, formData.provider_id]);

    const grossTotalOrig = subtotalExemptOrig + subtotalTaxableOrig + taxAmountOrig;
    const netToPayOrig = Math.max(
        0,
        grossTotalOrig - (formData.islr_retention || 0) - (formData.iva_retention || 0)
    );
    const displayIvaPct = Number(
        formData.iva_retention_percentage > 0
            ? formData.iva_retention_percentage
            : (formData.iva_retention > 0 && taxAmountOrig > 0
                ? Number(((formData.iva_retention / taxAmountOrig) * 100).toFixed(2))
                : 0)
    );
    const displayIslrPct = providerIslrConcept
        ? Number(providerIslrConcept.retention_percentage || 0)
        : (formData.islr_retention > 0 && subtotalIslrBaseOrig > 0
            ? Number(((formData.islr_retention / subtotalIslrBaseOrig) * 100).toFixed(2))
            : 0);

    const refRate = formData.exchange_rate > 0 ? formData.exchange_rate : 0;
    const refUsdEquiv = formData.currency === 'VES' && refRate > 0 ? netToPayOrig / refRate : 0;
    const fmtVesRef = (val: number) => `Bs. ${val.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const fmtOrig = (val: number) =>
        formData.currency === 'VES'
            ? `Bs. ${val.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const handleCreateQuickProvider = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!quickProviderForm.name.trim()) {
            toast.error('Ingresa el nombre del proveedor');
            return;
        }
        setQuickProviderSaving(true);
        try {
            const res = await inventoryApi.createProvider({
                name: quickProviderForm.name.trim(),
                ruc: quickProviderForm.ruc.trim() || null,
                phone: quickProviderForm.phone.trim() || null,
                address: quickProviderForm.address.trim() || null,
                category: formData.expense_category,
                is_active: true,
            });
            const created = res.data;
            setProviders(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
            setFormData(prev => ({ ...prev, provider_id: created.id.toString() }));
            setShowQuickProvider(false);
            toast.success(`Proveedor "${created.name}" creado y seleccionado.`);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al crear proveedor');
        } finally {
            setQuickProviderSaving(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.provider_id) {
            toast.error('Selecciona o crea un proveedor');
            return;
        }
        if (!formData.invoice_number.trim()) {
            toast.error('Ingresa el N° de Factura');
            return;
        }
        if (lines.every(l => !l.description.trim())) {
            toast.error('Agrega al menos un concepto facturado');
            return;
        }

        setLoading(true);
        try {
            const payload = {
                invoice_date: formData.invoice_date,
                invoice_number: formData.invoice_number.trim(),
                control_number: formData.control_number.trim() || null,
                document_type: 'Factura',
                provider_id: parseInt(formData.provider_id),
                expense_category: formData.expense_category,
                currency: formData.currency,
                exchange_rate: refRate > 0 ? refRate : null,
                subtotal_exempt: Number(subtotalExemptOrig.toFixed(2)),
                subtotal_taxable: Number(subtotalTaxableOrig.toFixed(2)),
                tax_amount: Number(taxAmountOrig.toFixed(2)),
                islr_retention: Number((formData.islr_retention || 0).toFixed(2)),
                iva_retention: Number((formData.iva_retention || 0).toFixed(2)),
                iva_retention_percentage: Number(
                    (formData.iva_retention || 0) > 0
                        ? (formData.iva_retention_percentage || providerIvaPct || (taxAmountOrig > 0 ? (formData.iva_retention / taxAmountOrig) * 100 : 0))
                        : 0
                ),
                total_amount: Number(netToPayOrig.toFixed(2)),
                original_amount: null,
                invoice_image_url: formData.invoice_image_url,
                expense_items: lines
                    .filter(l => l.description.trim())
                    .map(l => {
                        const base = lineBase(l);
                        const totalOrig = base * (1 + (l.tax_percentage || 0) / 100);
                        return {
                            description: l.description.trim(),
                            quantity: Number(l.quantity || 1),
                            unit_price: Number(l.unit_price || 0),
                            discount: Number(l.discount || 0),
                            tax_percentage: Number(l.tax_percentage || 0),
                            applies_islr: Boolean(l.applies_islr && providerIslrConcept),
                            total: Number(totalOrig.toFixed(2)),
                        };
                    }),
                notes: formData.notes.trim() || null,
                mark_as_paid: isEditMode ? false : formData.mark_as_paid,
                payment_method: formData.payment_method,
                payment_reference: formData.payment_reference.trim() || null,
            };

            if (isEditMode) {
                const res = await inventoryApi.fullUpdatePurchase(editPurchase.id, payload);
                toast.success('Factura de gasto / servicio actualizada exitosamente.');
                onSuccess(res.data);
            } else {
                const res = await inventoryApi.createExpensePurchase(payload);
                toast.success('Factura de gasto / servicio registrada exitosamente (sin afectar inventario).');
                onSuccess(res.data);
            }
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || (isEditMode ? 'Error al actualizar factura' : 'Error al registrar factura de gasto'));
        } finally {
            setLoading(false);
        }
    };

    const inputClass = "w-full px-3.5 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all dark:text-white placeholder:text-gray-400 text-xs";
    const labelClass = "text-[11px] font-bold text-gray-600 dark:text-gray-400 uppercase tracking-tight flex items-center gap-1.5 mb-1";

    return (
        <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="w-full h-full flex flex-col overflow-hidden">
                {/* Sticky Full-Screen Header */}
                <div className="px-6 md:px-8 py-4 flex items-center justify-between bg-white dark:bg-gray-800 border-b border-indigo-100 dark:border-gray-700 shrink-0 shadow-sm">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-bold transition-all"
                        >
                            <ArrowLeft size={18} />
                            <span>Volver</span>
                        </button>
                        <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />
                        <div className="w-10 h-10 bg-indigo-600/15 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                            <Briefcase size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg md:text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                {isEditMode ? `Editar Factura #${editPurchase.invoice_number}` : 'Registrar Factura de Gasto / Servicio'}
                            </h3>
                            <p className="text-xs text-gray-500">
                                Honorarios, contabilidad, sistemas, RRHH, salud o gastos operativos — <strong>no afecta el stock de inventario</strong>.
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl text-gray-400" title="Cerrar">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                    <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                        <div className="max-w-6xl mx-auto space-y-6 pb-4">
                        {/* AI SCAN DROPZONE */}
                        <section
                            onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={e => {
                                e.preventDefault();
                                setIsDragging(false);
                                if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
                            }}
                            className={`rounded-2xl border-2 border-dashed p-5 transition-all ${isDragging
                                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20'
                                : scanInfo
                                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-900/10'
                                    : 'border-indigo-300/70 bg-indigo-50/40 dark:bg-indigo-950/20 hover:border-indigo-500'
                                }`}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={e => { if (e.target.files?.length) handleFiles(e.target.files); }}
                            />
                            <input
                                ref={attachOnlyInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={e => { if (e.target.files?.length) handleAttachOnlyFiles(e.target.files); }}
                            />
                            {parsing ? (
                                <div className="flex items-center justify-center gap-4 py-3">
                                    <Loader2 className="animate-spin text-indigo-600" size={26} />
                                    <div>
                                        <div className="text-sm font-bold text-gray-900 dark:text-white">Analizando factura de gasto/servicio con IA...</div>
                                        <div className="text-xs text-gray-500">Extrayendo emisor, moneda (Bs./USD), tasa BCV, exentos, IVA 16% y retenciones ISLR.</div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                                    <div className="flex items-center gap-4">
                                        <div className="w-11 h-11 rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                                            <Sparkles size={22} />
                                        </div>
                                        <div>
                                            <div className="text-sm font-black text-gray-900 dark:text-white">
                                                {scanInfo ? 'Factura escaneada con IA — verifica los datos antes de guardar' : 'Escanear Factura o Ticket de Gasto (Foto o PDF)'}
                                            </div>
                                            <p className="text-xs text-gray-500 mt-0.5">
                                                Soporta facturas fiscales, recibos de honorarios, Cestaticket, laboratorios y tickets térmicos SENIAT en Bs. o USD.
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                        {previewUrls.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setShowPreviewModal(true)}
                                                className="flex items-center gap-1.5 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50"
                                            >
                                                <Eye size={15} className="text-indigo-600" />
                                                Ver Factura
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            disabled={uploadingAttachment}
                                            onClick={() => attachOnlyInputRef.current?.click()}
                                            className="flex items-center gap-1.5 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 disabled:opacity-50"
                                            title="Guardar foto(s) o PDF como respaldo para la carpeta contable sin sobrescribir campos"
                                        >
                                            {uploadingAttachment ? <Loader2 size={14} className="animate-spin text-indigo-600" /> : <Paperclip size={14} className="text-indigo-600" />}
                                            {formData.invoice_image_url ? 'Cambiar Respaldo' : 'Adjuntar sin IA'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-all active:scale-95"
                                        >
                                            {scanInfo ? <RefreshCw size={14} /> : <Upload size={14} />}
                                            {scanInfo ? 'Escanear otra' : 'Escanear con IA'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {scanInfo && scanInfo.warnings.length > 0 && (
                                <div className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-1">
                                    {scanInfo.warnings.map((w, idx) => (
                                        <div key={idx} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                                            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                            <span>{w}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* HEADER & PROVIDER & CURRENCY */}
                        <section className="bg-gray-50/50 dark:bg-gray-800/30 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div>
                                    <label className={labelClass}><Calendar size={13} /> Fecha de Emisión *</label>
                                    <input
                                        type="date"
                                        required
                                        className={inputClass}
                                        value={formData.invoice_date}
                                        onChange={e => setFormData({ ...formData, invoice_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}><Hash size={13} /> N° Factura *</label>
                                    <input
                                        required
                                        placeholder="Ej: 4443297"
                                        className={inputClass}
                                        value={formData.invoice_number}
                                        onChange={e => setFormData({ ...formData, invoice_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}><Hash size={13} /> N° Control</label>
                                    <input
                                        placeholder="Ej: 00-08138363"
                                        className={inputClass}
                                        value={formData.control_number}
                                        onChange={e => setFormData({ ...formData, control_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}><Briefcase size={13} /> Categoría de Gasto *</label>
                                    <select
                                        className={inputClass}
                                        value={formData.expense_category}
                                        onChange={e => setFormData({ ...formData, expense_category: e.target.value })}
                                    >
                                        {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                                <div className="lg:col-span-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                        <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 uppercase tracking-tight flex items-center gap-1.5">
                                            <Truck size={13} /> Proveedor / Emisor *
                                        </label>
                                        {selectedProviderObj && isSpecialTaxpayer && (
                                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black tracking-tight ${
                                                providerIvaPct > 0
                                                    ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
                                                    : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                                            }`}>
                                                Retención IVA habitual: {providerIvaPct}%
                                            </span>
                                        )}
                                    </div>
                                    <select
                                        required
                                        className={inputClass}
                                        value={formData.provider_id}
                                        onChange={e => {
                                            setIvaRetOverridePct(null);
                                            setAutoIvaRetention(true);
                                            setAutoIslrRetention(true);
                                            setFormData({ ...formData, provider_id: e.target.value });
                                        }}
                                    >
                                        <option value="">Seleccionar proveedor...</option>
                                        {providers.map(p => (
                                            <option key={p.id} value={p.id}>
                                                {p.name}{p.ruc ? ` (${p.ruc})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>Moneda de la Factura *</label>
                                    <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, currency: 'VES' })}
                                            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${formData.currency === 'VES' ? 'bg-white dark:bg-gray-700 text-indigo-600 shadow-sm' : 'text-gray-500'}`}
                                        >
                                            Bs. (VES)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, currency: 'USD' })}
                                            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${formData.currency === 'USD' ? 'bg-white dark:bg-gray-700 text-primary shadow-sm' : 'text-gray-500'}`}
                                        >
                                            USD ($)
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <label className={labelClass}>
                                        Tasa Ref. (opcional)
                                        {formData.currency === 'USD' && <span className="text-[10px] font-normal text-gray-400">(N/A)</span>}
                                    </label>
                                    <input
                                        type="number"
                                        step="any"
                                        disabled={formData.currency === 'USD'}
                                        className={inputClass + ' disabled:opacity-40'}
                                        value={formData.exchange_rate || ''}
                                        onChange={e => setFormData({ ...formData, exchange_rate: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                        placeholder={bcvRateSystem ? `Opcional (hoy: ${bcvRateSystem.toFixed(2)})` : 'Solo informativa'}
                                    />
                                </div>
                            </div>

                            {/* Unmatched provider quick-create helper */}
                            {scanInfo && !formData.provider_id && (scanInfo.providerName || scanInfo.providerRuc) && (
                                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div className="text-xs text-amber-800 dark:text-amber-300">
                                        <strong>Emisor detectado (no registrado):</strong>{' '}
                                        {scanInfo.providerName || 'Sin nombre'}
                                        {scanInfo.providerRuc ? ` · RIF: ${scanInfo.providerRuc}` : ''}
                                        {scanInfo.providerAddress ? ` · Dir.: ${scanInfo.providerAddress}` : ''}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setQuickProviderForm({
                                                name: scanInfo.providerName || '',
                                                ruc: scanInfo.providerRuc || '',
                                                phone: '',
                                                address: scanInfo.providerAddress || '',
                                            });
                                            setShowQuickProvider(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold shrink-0"
                                    >
                                        <PlusCircle size={14} /> Crear proveedor
                                    </button>
                                </div>
                            )}
                        </section>

                        {/* CONCEPT LINES (FREE TEXT - NO INVENTORY SKU) */}
                        <section className="space-y-3">
                            <h4 className="text-xs font-black text-gray-800 dark:text-white uppercase tracking-wider flex items-center gap-2">
                                <FileText size={15} className="text-indigo-600" />
                                Conceptos Facturados ({formData.currency === 'VES' ? 'en Bolívares Bs.' : 'en USD $'})
                            </h4>
                            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-x-auto">
                                <table className="w-full text-left min-w-[880px]">
                                    <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] font-bold text-gray-500 uppercase">
                                        <tr>
                                            <th className="px-4 py-3 w-[36%]">Descripción / Concepto</th>
                                            <th className="px-3 py-3 w-20 text-center">Cant.</th>
                                            <th className="px-3 py-3 w-32 text-right">Monto Unit.</th>
                                            <th className="px-3 py-3 w-28 text-center">Condición IVA</th>
                                            <th className="px-3 py-3 w-40 text-center">Retención ISLR (por concepto)</th>
                                            <th className="px-4 py-3 w-32 text-right">Total Línea</th>
                                            <th className="px-2 py-3 w-10"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                        {lines.map(line => {
                                            const base = lineBase(line);
                                            const total = base * (1 + (line.tax_percentage || 0) / 100);
                                            const isExempt = (line.tax_percentage || 0) === 0;
                                            return (
                                                <tr key={line.id}>
                                                    <td className="px-4 py-2.5">
                                                        <input
                                                            required
                                                            placeholder="Ej: Honorarios profesionales de contabilidad / Comisión Cestaticket..."
                                                            className={inputClass}
                                                            value={line.description}
                                                            onChange={e => updateLine(line.id, 'description', e.target.value)}
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2.5">
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            className={inputClass + ' text-center font-bold'}
                                                            value={line.quantity}
                                                            onChange={e => updateLine(line.id, 'quantity', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2.5">
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            className={inputClass + ' text-right font-semibold'}
                                                            value={line.unit_price}
                                                            onChange={e => updateLine(line.id, 'unit_price', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateLine(line.id, 'tax_percentage', isExempt ? 16 : 0)}
                                                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${isExempt
                                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                                                : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                                                                }`}
                                                        >
                                                            {isExempt ? 'Exento (0%)' : `IVA ${line.tax_percentage}%`}
                                                        </button>
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center">
                                                        <button
                                                            type="button"
                                                            disabled={!providerIslrConcept}
                                                            onClick={() => {
                                                                setAutoIslrRetention(true);
                                                                updateLine(line.id, 'applies_islr', !line.applies_islr);
                                                            }}
                                                            title={
                                                                !providerIslrConcept
                                                                    ? 'Este proveedor no tiene un concepto de retención ISLR configurado en su ficha'
                                                                    : line.applies_islr
                                                                        ? `Retención ISLR activa (${Number(providerIslrConcept.retention_percentage).toFixed(2)}% · [${providerIslrConcept.code}]). Clic para quitar de este rubro.`
                                                                        : `Clic para aplicar Retención ISLR (${Number(providerIslrConcept.retention_percentage).toFixed(2)}% · [${providerIslrConcept.code}]) a este rubro.`
                                                            }
                                                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                                                                !providerIslrConcept
                                                                    ? 'bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500 cursor-not-allowed'
                                                                    : line.applies_islr
                                                                        ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 ring-1 ring-purple-300/70 dark:ring-purple-700/60'
                                                                        : 'bg-gray-100 text-gray-500 hover:bg-purple-50 hover:text-purple-600 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-purple-900/20 dark:hover:text-purple-300'
                                                            }`}
                                                        >
                                                            {!providerIslrConcept
                                                                ? 'No aplica'
                                                                : line.applies_islr
                                                                    ? `ISLR ${Number(providerIslrConcept.retention_percentage)}%`
                                                                    : 'Sin ISLR'}
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right text-xs font-bold text-gray-900 dark:text-white whitespace-nowrap">
                                                        {fmtOrig(total)}
                                                    </td>
                                                    <td className="px-2 py-2.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => removeLine(line.id)}
                                                            disabled={lines.length === 1}
                                                            className="p-1.5 text-gray-400 hover:text-red-500 disabled:opacity-30"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                <button
                                    type="button"
                                    onClick={addLine}
                                    className="w-full py-3 text-xs font-bold text-gray-400 hover:text-indigo-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 border-t border-dashed border-gray-200 dark:border-gray-700"
                                >
                                    <Plus size={14} /> Agregar concepto
                                </button>
                            </div>
                        </section>

                        {/* RETENTIONS & CASH PAYMENT */}
                        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* Retentions & Notes */}
                            <div className="bg-gray-50/60 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="text-xs font-black text-gray-800 dark:text-white uppercase tracking-wider">
                                        Retenciones y Observaciones ({formData.currency})
                                    </h4>
                                    {isSpecialTaxpayer && taxAmountOrig > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-tight">Ajuste rápido IVA:</span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIvaRetOverridePct(75);
                                                    setAutoIvaRetention(true);
                                                }}
                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                                                    displayIvaPct === 75 && formData.iva_retention > 0
                                                        ? 'bg-blue-600 text-white shadow-sm'
                                                        : 'bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                                }`}
                                                title="Aplicar 75% de Retención sobre el IVA"
                                            >
                                                IVA 75%
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIvaRetOverridePct(100);
                                                    setAutoIvaRetention(true);
                                                }}
                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                                                    displayIvaPct === 100 && formData.iva_retention > 0
                                                        ? 'bg-blue-600 text-white shadow-sm'
                                                        : 'bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                                }`}
                                                title="Aplicar 100% de Retención sobre el IVA"
                                            >
                                                IVA 100%
                                            </button>
                                        </div>
                                    )}
                                </div>
                                {!isSpecialTaxpayer && (
                                    <div className="px-3 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[11px] text-gray-700 dark:text-gray-300 flex items-center gap-2">
                                        <AlertTriangle size={14} className="text-gray-500 shrink-0" />
                                        <span>
                                            <strong>Contribuyente Ordinario:</strong> la empresa no actúa como Agente de Retención de IVA (solo aplica ISLR según Decreto 1.808). Puedes cambiarlo en <em>Configuración → Retenciones SENIAT</em>.
                                        </span>
                                    </div>
                                )}
                                {(() => {
                                    const selProv = providers.find(p => String(p.id) === String(formData.provider_id));
                                    const concept = selProv?.islr_concept;
                                    const ivaPct = Number(selProv?.iva_retention_percentage || 0);
                                    if (selProv && isSpecialTaxpayer && ivaPct <= 0 && !concept && taxAmountOrig > 0) {
                                        return (
                                            <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                                                <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                                                <span>
                                                    <strong>{selProv.name}</strong> tiene <strong>0% Retención IVA</strong> y sin <strong>ISLR</strong> configurado en su ficha. Si corresponde retener, usa <strong>IVA 75% / 100%</strong> arriba o configúralo en el módulo de <em>Proveedores</em> para futuros cálculos automáticos.
                                                </span>
                                            </div>
                                        );
                                    }
                                    if (!concept && (!isSpecialTaxpayer || ivaPct <= 0)) return null;
                                    return (
                                        <div className="px-3 py-2 rounded-xl bg-purple-50/70 dark:bg-purple-900/20 border border-purple-200/70 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-200 space-y-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                {isSpecialTaxpayer && ivaPct > 0 && (
                                                    <span className="font-bold">
                                                        Ret. IVA Proveedor: {ivaPct}%{ivaRetOverridePct !== null && ivaRetOverridePct !== ivaPct ? ` · Ajustada a ${ivaRetOverridePct}%` : (!autoIvaRetention ? ' · Ajuste manual' : '')}
                                                    </span>
                                                )}
                                                {concept && (
                                                    <span>
                                                        ISLR: <strong>[{concept.code}] {concept.description}</strong> ({Number(concept.retention_percentage).toFixed(2)}%
                                                        {Number(concept.sustraendo || 0) > 0 ? ` · Sustraendo Bs. ${Number(concept.sustraendo).toFixed(2)}` : ''})
                                                    </span>
                                                )}
                                            </div>
                                            {concept && (
                                                <div className="text-[10px] text-indigo-700 dark:text-indigo-300">
                                                    {subtotalIslrBaseOrig > 0
                                                        ? `Base sujeta a ISLR (${lines.filter(l => l.applies_islr).length} rubro${lines.filter(l => l.applies_islr).length === 1 ? '' : 's'}): ${fmtOrig(subtotalIslrBaseOrig)}`
                                                        : 'Marca el botón "Sin ISLR" en el/los concepto(s) de la tabla que lleven retención para aplicarla automáticamente.'}
                                                </div>
                                            )}
                                            {isSpecialTaxpayer && formData.iva_retention > 0 && (
                                                <div className="text-[10px] text-purple-700 dark:text-purple-300">
                                                    {editPurchase?.iva_retention_number
                                                        ? `N° Comprobante Ret. IVA (SENIAT): ${editPurchase.iva_retention_number}`
                                                        : 'El número correlativo SENIAT de retención IVA se asignará automáticamente al registrar el pago.'}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className={labelClass}>
                                            Retención ISLR (-)
                                            {autoIslrRetention && providerIslrConcept && subtotalIslrBaseOrig > 0 && (
                                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[9px] font-black">
                                                    {Number(providerIslrConcept.retention_percentage)}% POR CONCEPTO
                                                </span>
                                            )}
                                        </label>
                                        <input
                                            type="number"
                                            step="any"
                                            className={inputClass}
                                            value={formData.islr_retention}
                                            onChange={e => {
                                                setAutoIslrRetention(false);
                                                setFormData({ ...formData, islr_retention: e.target.value === '' ? 0 : parseFloat(e.target.value) });
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className={labelClass}>
                                            Retención IVA (-)
                                            {isSpecialTaxpayer && displayIvaPct > 0 && formData.iva_retention > 0 && (
                                                <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[9px] font-black">
                                                    {displayIvaPct}%
                                                </span>
                                            )}
                                            {!isSpecialTaxpayer && (
                                                <span className="px-1.5 py-0.5 rounded bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 text-[9px] font-bold">
                                                    NO APLICA
                                                </span>
                                            )}
                                        </label>
                                        <input
                                            type="number"
                                            step="any"
                                            disabled={!isSpecialTaxpayer}
                                            className={inputClass + (!isSpecialTaxpayer ? ' opacity-50 cursor-not-allowed' : '')}
                                            value={formData.iva_retention}
                                            onChange={e => {
                                                setIvaRetOverridePct(null);
                                                setAutoIvaRetention(false);
                                                const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                                setFormData({
                                                    ...formData,
                                                    iva_retention: val,
                                                    iva_retention_percentage: val > 0 && taxAmountOrig > 0 ? Number(((val / taxAmountOrig) * 100).toFixed(2)) : 0,
                                                });
                                            }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className={labelClass}>Observaciones</label>
                                    <textarea
                                        className={inputClass + ' h-16 resize-none'}
                                        placeholder="Notas internas de esta factura..."
                                        value={formData.notes}
                                        onChange={e => setFormData({ ...formData, notes: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Cash / Immediate Payment Toggle + Fiscal Breakdown */}
                            <div className="bg-gray-50/60 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 space-y-4">
                                {!isEditMode && (
                                <div className="flex items-center justify-between">
                                    <label htmlFor="markAsPaidToggle" className="flex items-center gap-2.5 cursor-pointer select-none">
                                        <input
                                            id="markAsPaidToggle"
                                            type="checkbox"
                                            className="w-4 h-4 rounded text-green-600 focus:ring-green-500 cursor-pointer"
                                            checked={formData.mark_as_paid}
                                            onChange={e => setFormData({ ...formData, mark_as_paid: e.target.checked })}
                                        />
                                        <span className="text-xs font-black uppercase tracking-wider text-gray-900 dark:text-white flex items-center gap-1.5">
                                            <CreditCard size={14} className="text-green-600" />
                                            Factura ya pagada (Contado / Débito)
                                        </span>
                                    </label>
                                    {formData.mark_as_paid && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                                            Se guardará Pagada
                                        </span>
                                    )}
                                </div>
                                )}

                                {!isEditMode && formData.mark_as_paid && (
                                    <div className="grid grid-cols-2 gap-3 pt-1">
                                        <div>
                                            <label className={labelClass}>Método de Pago</label>
                                            <select
                                                className={inputClass}
                                                value={formData.payment_method}
                                                onChange={e => setFormData({ ...formData, payment_method: e.target.value })}
                                            >
                                                {paymentMethods.length > 0
                                                    ? paymentMethods.map(pm => <option key={pm.id} value={pm.name}>{pm.name}</option>)
                                                    : <>
                                                        <option value="Tarjeta">Tarjeta</option>
                                                        <option value="Transferencia">Transferencia</option>
                                                        <option value="Efectivo">Efectivo</option>
                                                    </>}
                                            </select>
                                        </div>
                                        <div>
                                            <label className={labelClass}>Referencia (opcional)</label>
                                            <input
                                                className={inputClass}
                                                placeholder="Ej: Suiche / Ref."
                                                value={formData.payment_reference}
                                                onChange={e => setFormData({ ...formData, payment_reference: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* Mini Fiscal Summary */}
                                <div className="border-t border-gray-200 dark:border-gray-700 pt-3 space-y-1.5 text-xs">
                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                        <span>Monto Exento (0%):</span>
                                        <span className="font-semibold">{fmtOrig(subtotalExemptOrig)}</span>
                                    </div>
                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                        <span>Base Imponible:</span>
                                        <span className="font-semibold">{fmtOrig(subtotalTaxableOrig)}</span>
                                    </div>
                                    <div className="flex justify-between text-gray-600 dark:text-gray-400">
                                        <span>IVA:</span>
                                        <span className="font-semibold">{fmtOrig(taxAmountOrig)}</span>
                                    </div>
                                    {formData.iva_retention > 0 && (
                                        <div className="flex justify-between text-red-600 dark:text-red-400">
                                            <span>
                                                Retención IVA{displayIvaPct > 0 ? ` (${displayIvaPct}%)` : ''}:
                                            </span>
                                            <span className="font-bold">-{fmtOrig(formData.iva_retention)}</span>
                                        </div>
                                    )}
                                    {formData.islr_retention > 0 && (
                                        <div className="flex justify-between text-red-600 dark:text-red-400">
                                            <span>
                                                Retención ISLR
                                                {displayIslrPct > 0
                                                    ? subtotalIslrBaseOrig > 0
                                                        ? ` (${displayIslrPct}% sobre ${fmtOrig(subtotalIslrBaseOrig)})`
                                                        : ` (${displayIslrPct}%)`
                                                    : ''}
                                                :
                                            </span>
                                            <span className="font-bold">-{fmtOrig(formData.islr_retention)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-gray-200 dark:border-gray-700 text-sm">
                                        <span className="font-black text-gray-900 dark:text-white">Neto a Pagar:</span>
                                        <span className="font-black text-indigo-600 dark:text-indigo-400">{fmtOrig(netToPayOrig)}</span>
                                    </div>
                                    {formData.currency === 'USD' && refRate > 0 && (
                                        <div className="mt-2 pt-2 border-t border-blue-100 dark:border-blue-900/40 bg-blue-50/60 dark:bg-blue-950/20 -mx-2 px-2.5 py-2 rounded-lg space-y-1 text-[11px] text-blue-900 dark:text-blue-200">
                                            <div className="font-black text-blue-800 dark:text-blue-300 uppercase text-[10px]">
                                                Ref. SENIAT en Bs. (BCV {refRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })})
                                            </div>
                                            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                                <span>Exento: <strong>{fmtVesRef(subtotalExemptOrig * refRate)}</strong></span>
                                                <span>Base Imp.: <strong>{fmtVesRef(subtotalTaxableOrig * refRate)}</strong></span>
                                                <span>IVA: <strong>{fmtVesRef(taxAmountOrig * refRate)}</strong></span>
                                                <span>Total Bs.: <strong>{fmtVesRef(grossTotalOrig * refRate)}</strong></span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </section>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
                        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
                        <div className="text-xs text-gray-500 flex items-center gap-2">
                            <CheckCircle2 size={15} className="text-indigo-500 shrink-0" />
                            <span>Esta factura se guardará únicamente en <strong>Facturas</strong> sin modificar el inventario.</span>
                        </div>
                        <div className="flex items-center gap-6 shrink-0">
                            <div className="text-right">
                                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                                    Neto a Pagar ({formData.currency === 'VES' ? 'Bs.' : 'USD'}):
                                </div>
                                <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 leading-tight whitespace-nowrap">
                                    {fmtOrig(netToPayOrig)}
                                </div>
                                {formData.currency === 'VES' && refRate > 0 && (
                                    <div className="text-[11px] font-semibold text-gray-500">
                                        Ref. aprox: ${refUsdEquiv.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD (Tasa {refRate.toFixed(2)})
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-2.5">
                                <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-bold text-gray-500 hover:text-gray-700">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading || parsing || uploadingAttachment}
                                    className="px-7 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl shadow-lg active:scale-95 disabled:opacity-50 flex items-center gap-2"
                                >
                                    {loading && <Loader2 className="animate-spin" size={17} />}
                                    {isEditMode ? 'Guardar Cambios' : 'Guardar Factura'}
                                </button>
                            </div>
                        </div>
                        </div>
                    </div>
                </form>
            </div>

            {/* Image Preview Modal */}
            {showPreviewModal && previewUrls.length > 0 && (
                <div className="fixed inset-0 bg-black/80 z-[75] flex items-center justify-center p-4" onClick={() => setShowPreviewModal(false)}>
                    <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                            <h4 className="font-bold text-sm text-gray-900 dark:text-white">Vista Previa de Factura</h4>
                            <button type="button" onClick={() => setShowPreviewModal(false)} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
                        </div>
                        <div className="flex-1 overflow-y-scroll custom-scrollbar p-6 space-y-6 bg-gray-100 dark:bg-gray-950">
                            {previewUrls.map((p, idx) => (
                                <div key={idx} className="bg-white dark:bg-gray-900 p-3 rounded-xl shadow">
                                    {p.isPdf
                                        ? <iframe src={p.url} title={p.name} className="w-full h-[72vh] rounded-lg" />
                                        : <img src={p.url} alt={p.name} className="w-full h-auto rounded-lg" />}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Quick-Create Provider Modal */}
            {showQuickProvider && (
                <div className="fixed inset-0 bg-black/60 z-[75] flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4">
                        <div className="flex items-center justify-between">
                            <h4 className="font-bold text-gray-900 dark:text-white">Crear Proveedor Rápido</h4>
                            <button type="button" onClick={() => setShowQuickProvider(false)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
                        </div>
                        <form onSubmit={handleCreateQuickProvider} className="space-y-4">
                            <div>
                                <label className={labelClass}>Nombre / Razón Social *</label>
                                <input
                                    required
                                    className={inputClass}
                                    value={quickProviderForm.name}
                                    onChange={e => setQuickProviderForm({ ...quickProviderForm, name: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>RIF / C.I.</label>
                                <input
                                    className={inputClass}
                                    placeholder="Ej: J-00327444-5 / V-06979528-1"
                                    value={quickProviderForm.ruc}
                                    onChange={e => setQuickProviderForm({ ...quickProviderForm, ruc: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Teléfono</label>
                                <input
                                    className={inputClass}
                                    value={quickProviderForm.phone}
                                    onChange={e => setQuickProviderForm({ ...quickProviderForm, phone: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Dirección Fiscal</label>
                                <textarea
                                    rows={3}
                                    placeholder="Dirección fiscal del proveedor (extraída automáticamente si aparece en la factura)"
                                    className={inputClass + ' resize-y min-h-[68px]'}
                                    value={quickProviderForm.address}
                                    onChange={e => setQuickProviderForm({ ...quickProviderForm, address: e.target.value })}
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setShowQuickProvider(false)} className="px-4 py-2 text-xs font-bold text-gray-500">Cancelar</button>
                                <button type="submit" disabled={quickProviderSaving} className="px-5 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl flex items-center gap-2 disabled:opacity-50">
                                    {quickProviderSaving && <Loader2 size={14} className="animate-spin" />}
                                    Guardar Proveedor
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
