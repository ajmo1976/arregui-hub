import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    Receipt,
    DollarSign,
    CheckCircle2,
    AlertCircle,
    Search,
    SlidersHorizontal,
    Download,
    Plus,
    Loader2,
    Calendar,
    RotateCcw,
    X,
    Eye,
    ArrowLeft,
    Truck,
    Package,
    Warehouse,
    CreditCard,
    FileText,
    Image as ImageIcon,
    ExternalLink,
    ClipboardCheck,
    ArrowRightLeft,
    Upload,
    Paperclip,
    Briefcase,
    Pencil,
    Trash2,
    Printer,
    Sparkles,
    FolderArchive,
    AlertTriangle,
    ShieldCheck,
    FileDown
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';
import { useCurrency } from '../../contexts/CurrencyContext';
import { matchesAnyField } from '../../utils/search';
import InventoryPurchaseForm from '../inventory/InventoryPurchaseForm';
import ExpenseInvoiceForm from './ExpenseInvoiceForm';

type MainTab = 'invoices' | 'delivery_notes';

interface ConsolidateItemRow {
    movement_id: number;
    note_number: string;
    product_name: string;
    product_sku: string;
    quantity: number;
    cost_at_time: number;
    tax_percentage: number;
    product_is_tax_exempt: boolean;
}

interface InvoicesViewProps {
    initialSelectedPurchaseId?: number | null;
    onClearRoute?: () => void;
}

export default function InvoicesView({ initialSelectedPurchaseId, onClearRoute }: InvoicesViewProps = {}) {
    const { currency, exchangeRate, canShowPrices, convertDocAmount, formatDocAmount, formatCurrencyValue } = useCurrency();

    // Format exact invoice/note amount in its own native currency (USD or VES) without forced conversion
    const formatDocCurrency = (amount: number, docCurrency?: string | null) =>
        docCurrency === 'VES'
            ? `Bs. ${Number(amount || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : `$${Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const formatRefKpi = (usdVal: number, vesVal: number): { primary: string; secondary?: string } => {
        if (!canShowPrices) return { primary: '***' };
        if (currency === 'VES') {
            return {
                primary: formatCurrencyValue(vesVal, 'VES'),
                secondary: `Ref: ${formatCurrencyValue(usdVal, 'USD')}`,
            };
        }
        return {
            primary: formatCurrencyValue(usdVal, 'USD'),
            secondary: `Ref: ${formatCurrencyValue(vesVal, 'VES')}`,
        };
    };

    const [activeTab, setActiveTab] = useState<MainTab>('invoices');
    const [purchases, setPurchases] = useState<any[]>([]);
    const [providers, setProviders] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    // Filters
    const [showFilters, setShowFilters] = useState(false);
    const [providerFilter, setProviderFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [noteStatusFilter, setNoteStatusFilter] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [appliedFilters, setAppliedFilters] = useState({
        provider_id: '',
        payment_status: '',
        status: '',
        start_date: '',
        end_date: ''
    });

    // Quick card filter for unpaid invoices & origin filter
    const [onlyUnpaid, setOnlyUnpaid] = useState(false);
    const [originFilter, setOriginFilter] = useState<'all' | 'Inventario' | 'Gasto / Servicio'>('all');

    // Multi-select state for Delivery Notes -> Consolidate to Invoice
    const [selectedNoteIds, setSelectedNoteIds] = useState<number[]>([]);
    const [showConsolidateModal, setShowConsolidateModal] = useState(false);
    const [consolidating, setConsolidating] = useState(false);
    const [consolidateForm, setConsolidateForm] = useState({
        invoice_number: '',
        control_number: '',
        invoice_date: new Date().toISOString().split('T')[0],
    });
    const [consolidateItems, setConsolidateItems] = useState<ConsolidateItemRow[]>([]);
    const [consolidateNotesData, setConsolidateNotesData] = useState<any[]>([]);
    const [consolidateFile, setConsolidateFile] = useState<File | null>(null);

    // Modals / Detail View
    const [showPurchaseForm, setShowPurchaseForm] = useState(false);
    const [showExpenseForm, setShowExpenseForm] = useState(false);
    const [editingPurchase, setEditingPurchase] = useState<any>(null);
    const [purchaseFormInitialType, setPurchaseFormInitialType] = useState<'Factura' | 'Nota de Entrega'>('Factura');
    const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [previewAsset, setPreviewAsset] = useState<{ url: string; title: string } | null>(null);
    const [previewLoadError, setPreviewLoadError] = useState(false);

    useEffect(() => {
        setPreviewLoadError(false);
    }, [previewAsset?.url]);

    // Direct attachment upload ref inside Detail View
    const detailInvoiceUploadRef = useRef<HTMLInputElement | null>(null);
    const [uploadingDetailAttach, setUploadingDetailAttach] = useState<boolean>(false);
    const [retentionCertLoading, setRetentionCertLoading] = useState<boolean>(false);

    // Delete confirmation modal
    const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
    const [deletePreview, setDeletePreview] = useState<any>(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    // Accounting packet print/download modal
    const [showPacketModal, setShowPacketModal] = useState(false);
    const [packetLoading, setPacketLoading] = useState(false);
    const [packetOpts, setPacketOpts] = useState({
        include_cover: true,
        include_retention: true,
        include_notes: true,
    });
    const [batchZipLoading, setBatchZipLoading] = useState(false);
    const [voucherLoadingId, setVoucherLoadingId] = useState<number | null>(null);
    const [isSpecialTaxpayer, setIsSpecialTaxpayer] = useState<boolean>(true);

    // Quick payment modal inside detail view (create OR edit + AI scan)
    const payScanInputRef = useRef<HTMLInputElement | null>(null);
    const payAttachInputRef = useRef<HTMLInputElement | null>(null);
    const [showPayModal, setShowPayModal] = useState(false);
    const [editingPaymentId, setEditingPaymentId] = useState<number | null>(null);
    const [payLoading, setPayLoading] = useState(false);
    const [payScanning, setPayScanning] = useState(false);
    const [payUploadingProof, setPayUploadingProof] = useState(false);
    const [payScanMeta, setPayScanMeta] = useState<{
        currency: string;
        amount: number | null;
        bankRaw: string | null;
        warnings: string[];
    } | null>(null);
    const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
    const [banks, setBanks] = useState<any[]>([]);
    const [payForm, setPayForm] = useState({
        amount: 0,
        payment_method: 'Transferencia',
        bank_name: '',
        reference_number: '',
        payment_date: new Date().toISOString().split('T')[0],
        observations: '',
        proof_image_url: '' as string,
    });

    const fetchPurchases = useCallback(async (filters?: typeof appliedFilters) => {
        try {
            setLoading(true);
            const active = filters ?? appliedFilters;
            const params: Record<string, any> = { limit: 500 };
            if (active.provider_id) params.provider_id = parseInt(active.provider_id);
            if (active.payment_status) params.payment_status = active.payment_status;
            if (active.status) params.status = active.status;
            if (active.start_date) params.start_date = active.start_date;
            if (active.end_date) params.end_date = active.end_date;

            const res = await inventoryApi.getPurchases(params);
            setPurchases(res.data);
        } catch (err) {
            toast.error('Error al cargar documentos');
        } finally {
            setLoading(false);
        }
    }, [appliedFilters]);

    useEffect(() => {
        const init = async () => {
            try {
                setLoading(true);
                const [purchRes, provRes, pmRes, bankRes, retRes] = await Promise.all([
                    inventoryApi.getPurchases({ limit: 500 }),
                    inventoryApi.getProviders(),
                    inventoryApi.getParameters('payment_method'),
                    inventoryApi.getParameters('bank'),
                    inventoryApi.getRetentionConfig().catch(() => ({ data: { is_special_taxpayer: true } })),
                ]);
                setPurchases(purchRes.data);
                setProviders(provRes.data);
                setPaymentMethods(pmRes.data.filter((p: any) => p.is_active));
                setBanks(bankRes.data.filter((p: any) => p.is_active));
                setIsSpecialTaxpayer(retRes.data?.is_special_taxpayer !== false);
            } catch (err) {
                toast.error('Error al cargar el módulo de facturas');
            } finally {
                setLoading(false);
            }
        };
        init();
    }, []);

    useEffect(() => {
        if (initialSelectedPurchaseId) {
            openInvoiceDetail(initialSelectedPurchaseId);
            onClearRoute?.();
        }
    }, [initialSelectedPurchaseId, onClearRoute]);

    const handleApplyFilters = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (startDate && endDate && startDate > endDate) {
            toast.error('La fecha inicial no puede ser mayor a la fecha final.');
            return;
        }
        const next = {
            provider_id: providerFilter,
            payment_status: activeTab === 'invoices' ? statusFilter : '',
            status: activeTab === 'delivery_notes' ? noteStatusFilter : '',
            start_date: startDate,
            end_date: endDate
        };
        setOnlyUnpaid(false);
        setSelectedNoteIds([]);
        setAppliedFilters(next);
        fetchPurchases(next);
    };

    const handleClearFilters = () => {
        setProviderFilter('');
        setStatusFilter('');
        setNoteStatusFilter('');
        setStartDate('');
        setEndDate('');
        setOnlyUnpaid(false);
        setSelectedNoteIds([]);
        const empty = {
            provider_id: '',
            payment_status: '',
            status: '',
            start_date: '',
            end_date: ''
        };
        setAppliedFilters(empty);
        fetchPurchases(empty);
    };

    const openInvoiceDetail = async (invoiceId: number) => {
        try {
            setDetailLoading(true);
            const res = await inventoryApi.getPurchase(invoiceId);
            setSelectedInvoice(res.data);
        } catch (err) {
            toast.error('Error al cargar detalle del documento');
        } finally {
            setDetailLoading(false);
        }
    };

    const openCreatePayModal = (dueAmount: number) => {
        setEditingPaymentId(null);
        setPayScanMeta(null);
        setPayForm({
            amount: Number(dueAmount.toFixed(2)),
            payment_method: 'Transferencia',
            bank_name: '',
            reference_number: '',
            payment_date: new Date().toISOString().split('T')[0],
            observations: '',
            proof_image_url: '',
        });
        setShowPayModal(true);
    };

    const openEditPayModal = (pay: any) => {
        setEditingPaymentId(pay.id);
        setPayScanMeta(null);
        setPayForm({
            amount: Number(pay.amount || 0),
            payment_method: pay.payment_method || 'Transferencia',
            bank_name: pay.bank_name || '',
            reference_number: pay.reference_number || '',
            payment_date: pay.payment_date ? String(pay.payment_date).split('T')[0] : new Date().toISOString().split('T')[0],
            observations: pay.observations || '',
            proof_image_url: pay.proof_image_url || '',
        });
        setShowPayModal(true);
    };

    const handleScanPaymentProof = async (fileList: FileList | File[]) => {
        const selected = Array.from(fileList).slice(0, 3);
        if (selected.length === 0) return;

        const fd = new FormData();
        selected.forEach(f => fd.append('files', f));

        setPayScanning(true);
        try {
            const res = await inventoryApi.parsePaymentProof(fd);
            const data = res.data;
            const invCurrency = selectedInvoice?.currency || 'USD';
            const sameCurrency = (data.currency || 'VES') === invCurrency;

            setPayScanMeta({
                currency: data.currency || 'VES',
                amount: data.amount ?? null,
                bankRaw: data.bank_name || null,
                warnings: data.warnings || [],
            });

            setPayForm(prev => ({
                ...prev,
                // Auto-fill amount directly only when proof currency matches invoice currency (preventing distortion)
                amount: sameCurrency && data.amount != null ? Number(data.amount) : prev.amount,
                payment_date: data.payment_date || prev.payment_date,
                payment_method: data.payment_method || prev.payment_method,
                bank_name: data.matched_bank_name || data.bank_name || prev.bank_name,
                reference_number: data.reference_number || prev.reference_number,
                observations: data.observations
                    ? (!sameCurrency && data.amount != null
                        ? `${data.observations} (Comprobante en ${data.currency}: ${formatDocCurrency(data.amount, data.currency)})`
                        : data.observations)
                    : (!sameCurrency && data.amount != null
                        ? `Comprobante leído en ${data.currency}: ${formatDocCurrency(data.amount, data.currency)}`
                        : prev.observations),
                proof_image_url: data.proof_image_url || prev.proof_image_url,
            }));

            if (sameCurrency) {
                toast.success('Comprobante de pago leído y almacenado correctamente.');
            } else {
                toast.info(`Comprobante leído en ${data.currency}. Verifica el monto equivalente en ${invCurrency === 'VES' ? 'Bs.' : 'USD'}.`);
            }
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al analizar comprobante con IA');
        } finally {
            setPayScanning(false);
            if (payScanInputRef.current) payScanInputRef.current.value = '';
        }
    };

    const handleAttachPaymentProofOnly = async (fileList: FileList | File[]) => {
        const selected = Array.from(fileList).slice(0, 3);
        if (selected.length === 0) return;
        const fd = new FormData();
        selected.forEach(f => fd.append('files', f));
        fd.append('prefix', 'uploads/payments');
        setPayUploadingProof(true);
        try {
            const res = await inventoryApi.uploadStandaloneAttachment(fd);
            setPayForm(prev => ({ ...prev, proof_image_url: res.data.url }));
            toast.success('Comprobante adjuntado y guardado.');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al adjuntar comprobante');
        } finally {
            setPayUploadingProof(false);
            if (payAttachInputRef.current) payAttachInputRef.current.value = '';
        }
    };

    const handleRecordPayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedInvoice || payForm.amount <= 0) {
            toast.error('Ingresa un monto válido mayor a 0');
            return;
        }
        setPayLoading(true);
        try {
            const fd = new FormData();
            fd.append('amount', payForm.amount.toString());
            fd.append('payment_method', payForm.payment_method);
            fd.append('bank_name', payForm.bank_name || '');
            fd.append('reference_number', payForm.reference_number || '');
            fd.append('payment_date', payForm.payment_date);
            fd.append('observations', payForm.observations || '');
            if (payForm.proof_image_url) {
                fd.append('proof_image_url', payForm.proof_image_url);
            }

            const hadRetentionNumber = Boolean(selectedInvoice.iva_retention_number);
            if (editingPaymentId) {
                await inventoryApi.updatePayment(selectedInvoice.id, editingPaymentId, fd);
                toast.success('Pago actualizado correctamente');
            } else {
                await inventoryApi.recordPayment(selectedInvoice.id, fd);
            }
            setShowPayModal(false);
            setEditingPaymentId(null);
            const refreshedRes = await inventoryApi.getPurchase(selectedInvoice.id);
            const refreshedInv = refreshedRes.data;
            setSelectedInvoice(refreshedInv);
            if (!editingPaymentId) {
                if (!hadRetentionNumber && refreshedInv?.iva_retention_number) {
                    toast.success(`Pago registrado · N° Retención IVA (SENIAT): ${refreshedInv.iva_retention_number}`);
                } else {
                    toast.success('Pago registrado correctamente');
                }
            }
            fetchPurchases();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al guardar pago');
        } finally {
            setPayLoading(false);
        }
    };

    const handleDeletePayment = async (paymentId: number) => {
        if (!selectedInvoice) return;
        if (!window.confirm('¿Eliminar este pago/abono? El saldo de la factura se recalculará automáticamente.')) return;
        try {
            const res = await inventoryApi.deletePayment(selectedInvoice.id, paymentId);
            setSelectedInvoice(res.data);
            toast.success('Pago eliminado y saldo actualizado.');
            fetchPurchases();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al eliminar pago');
        }
    };

    // --- Edit & Delete Purchase ---
    const handleOpenEditPurchase = async (purchaseSummary: any) => {
        try {
            setDetailLoading(true);
            const detailed = purchaseSummary.items !== undefined && purchaseSummary.expense_items !== undefined
                ? purchaseSummary
                : (await inventoryApi.getPurchase(purchaseSummary.id)).data;
            setEditingPurchase(detailed);
            if (detailed.purchase_type === 'Gasto / Servicio') {
                setShowExpenseForm(true);
            } else {
                setPurchaseFormInitialType(detailed.document_type === 'Nota de Entrega' ? 'Nota de Entrega' : 'Factura');
                setShowPurchaseForm(true);
            }
        } catch (err) {
            toast.error('Error al cargar documento para edición');
        } finally {
            setDetailLoading(false);
        }
    };

    const handleRequestDeletePurchase = async (purchaseId: number) => {
        try {
            setDeleteTargetId(purchaseId);
            setDeletePreview(null);
            setDeleteLoading(true);
            const res = await inventoryApi.previewDeletePurchase(purchaseId);
            setDeletePreview(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al verificar eliminación');
            setDeleteTargetId(null);
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleConfirmDeletePurchase = async () => {
        if (!deleteTargetId) return;
        setDeleteLoading(true);
        try {
            const res = await inventoryApi.deletePurchase(deleteTargetId);
            toast.success(res.data?.message || 'Documento eliminado correctamente.');
            const deletedId = deleteTargetId;
            setDeleteTargetId(null);
            setDeletePreview(null);
            if (selectedInvoice?.id === deletedId) {
                setSelectedInvoice(null);
            }
            setSelectedNoteIds(prev => prev.filter(id => id !== deletedId));
            fetchPurchases();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al eliminar documento');
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleUploadDetailAttachment = async (fileList: FileList | File[]) => {
        if (!selectedInvoice) return;
        const selected = Array.from(fileList).slice(0, 8);
        if (selected.length === 0) return;

        const fd = new FormData();
        selected.forEach(f => fd.append('files', f));
        fd.append('target', 'invoice');

        setUploadingDetailAttach(true);
        try {
            const res = await inventoryApi.uploadExistingAttachment(selectedInvoice.id, fd);
            setSelectedInvoice(res.data);
            toast.success('Imagen / PDF de factura guardado.');
            fetchPurchases();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir archivo adjunto');
        } finally {
            setUploadingDetailAttach(false);
            if (detailInvoiceUploadRef.current) detailInvoiceUploadRef.current.value = '';
        }
    };

    // --- Official Retention Certificate PDF (IVA SNAT/2015/0049 & ISLR Decreto 1.808) ---
    const handleDownloadRetentionCertificate = async () => {
        if (!selectedInvoice) return;
        setRetentionCertLoading(true);
        try {
            const res = await inventoryApi.getRetentionCertificateBlob(selectedInvoice.id, { download: true });
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            const refCode = selectedInvoice.iva_retention_number || `Fact_${selectedInvoice.invoice_number}`;
            const provSafe = (selectedInvoice.provider?.name || 'PROVEEDOR').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 24);
            link.download = `Comprobante_Retencion_${refCode}_${provSafe}.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
            toast.success('Comprobante de Retención descargado.');

            // Refresh invoice in case correlative was assigned on first emission
            if (Number(selectedInvoice.iva_retention || 0) > 0 && !selectedInvoice.iva_retention_number) {
                try {
                    const refreshed = await inventoryApi.getPurchase(selectedInvoice.id);
                    setSelectedInvoice(refreshed.data);
                    fetchPurchases();
                } catch {
                    // non-blocking refresh
                }
            }
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al generar el Comprobante de Retención PDF');
        } finally {
            setRetentionCertLoading(false);
        }
    };

    // --- Payment Voucher PDF (Comprobante de Pago) ---
    const handleOpenPaymentVoucher = async (payment: any, mode: 'view' | 'download' = 'view') => {
        if (!selectedInvoice) return;
        setVoucherLoadingId(payment.id);
        try {
            const res = await inventoryApi.getPaymentVoucherBlob(selectedInvoice.id, payment.id, {
                download: mode === 'download',
            });
            const missingCount = Number(res.headers?.['x-missing-attachments'] || 0);
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(blob);
            if (mode === 'download') {
                const link = document.createElement('a');
                link.href = blobUrl;
                const dStr = payment.payment_date ? String(payment.payment_date).split('T')[0] : 'pago';
                link.download = `Comprobante_Pago_${dStr}_Fact_${selectedInvoice.invoice_number}_P${payment.id}.pdf`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
                if (missingCount > 0) {
                    toast.warning('Comprobante descargado, pero la evidencia bancaria adjunta no se encontró en el servidor. Vuelve a subirla desde "Editar pago".');
                } else {
                    toast.success('Comprobante de Pago descargado.');
                }
            } else {
                const printWin = window.open(blobUrl, '_blank');
                if (printWin) {
                    if (missingCount > 0) {
                        toast.warning('Comprobante abierto sin evidencia bancaria (archivo no disponible). Vuelve a subirla desde "Editar pago".');
                    } else {
                        toast.success('Comprobante de Pago abierto listo para imprimir o guardar.');
                    }
                } else {
                    setPreviewAsset({
                        url: blobUrl,
                        title: `Comprobante de Pago · Factura #${selectedInvoice.invoice_number}`,
                    });
                }
            }
        } catch (err: any) {
            toast.error('Error al generar el Comprobante de Pago PDF');
        } finally {
            setVoucherLoadingId(null);
        }
    };

    // --- Accounting Packet PDF Print / Download ---
    const handleGenerateAccountingPacket = async (mode: 'print' | 'download') => {
        if (!selectedInvoice) return;
        setPacketLoading(true);
        try {
            const res = await inventoryApi.getAccountingPacketBlob(selectedInvoice.id, {
                include_cover: packetOpts.include_cover,
                include_retention: packetOpts.include_retention,
                include_notes: packetOpts.include_notes,
                download: mode === 'download',
            });
            const missingCount = Number(res.headers?.['x-missing-attachments'] || 0);
            const blob = new Blob([res.data], { type: 'application/pdf' });
            const blobUrl = URL.createObjectURL(blob);

            if (mode === 'download') {
                const link = document.createElement('a');
                link.href = blobUrl;
                const dStr = selectedInvoice.invoice_date ? String(selectedInvoice.invoice_date).split('T')[0] : 'factura';
                link.download = `${dStr}_${(selectedInvoice.provider?.name || 'PROVEEDOR').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 24)}_${selectedInvoice.invoice_number}.pdf`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
                if (missingCount > 0) {
                    toast.warning(`Expediente descargado con ${missingCount} respaldo(s) faltante(s) en almacenamiento. Vuelve a adjuntarlos para generar el PDF completo.`);
                } else {
                    toast.success('PDF para carpeta contable descargado.');
                }
            } else {
                // Open unified PDF in new tab or hidden iframe and trigger print cleanly
                const printWin = window.open(blobUrl, '_blank');
                if (printWin) {
                    printWin.addEventListener('load', () => {
                        try { printWin.focus(); printWin.print(); } catch { /* user prints from viewer */ }
                    });
                    if (missingCount > 0) {
                        toast.warning(`Expediente abierto con ${missingCount} respaldo(s) faltante(s). Vuelve a adjuntarlos para incluir todas las páginas.`);
                    } else {
                        toast.success('Expediente PDF abierto listo para imprimir.');
                    }
                } else {
                    // Fallback if popup blocked: open inside preview modal
                    setPreviewAsset({
                        url: blobUrl,
                        title: `Carpeta Contable · ${selectedInvoice.document_type} #${selectedInvoice.invoice_number}`,
                    });
                    toast.info('Usa el botón imprimir del visor PDF.');
                }
            }
            setShowPacketModal(false);
        } catch (err: any) {
            toast.error('Error al generar el PDF para carpeta contable');
        } finally {
            setPacketLoading(false);
        }
    };

    const handleDownloadBatchZip = async () => {
        setBatchZipLoading(true);
        try {
            toast.info('Generando Carpeta Contable ZIP (PDFs + Libro de Compras)...');
            const params: Record<string, any> = { include_cover: true };
            if (appliedFilters.provider_id) params.provider_id = parseInt(appliedFilters.provider_id);
            if (appliedFilters.payment_status) params.payment_status = appliedFilters.payment_status;
            if (appliedFilters.start_date) params.start_date = appliedFilters.start_date;
            if (appliedFilters.end_date) params.end_date = appliedFilters.end_date;
            if (originFilter !== 'all') params.purchase_type = originFilter;

            await inventoryApi.downloadAccountingBatchZip(params);
            toast.success('Carpeta Contable ZIP descargada exitosamente.');
        } catch (err: any) {
            toast.error('No se pudo generar la Carpeta Contable ZIP (verifica que existan facturas en el filtro).');
        } finally {
            setBatchZipLoading(false);
        }
    };

    // --- Delivery Note Selection & Consolidation ---
    const isPendingNote = (p: any) =>
        p.document_type === 'Nota de Entrega' && !p.parent_invoice_id && p.status !== 'Facturada';

    const toggleSelectNote = (note: any) => {
        if (!isPendingNote(note)) return;
        setSelectedNoteIds(prev => {
            if (prev.includes(note.id)) {
                return prev.filter(id => id !== note.id);
            }
            // Enforce same provider and same currency across selected delivery notes
            if (prev.length > 0) {
                const firstSelected = purchases.find(p => p.id === prev[0]);
                if (firstSelected && firstSelected.provider_id !== note.provider_id) {
                    toast.error('Solo puedes consolidar Notas de Entrega del mismo proveedor en una factura.');
                    return prev;
                }
                if (firstSelected && (firstSelected.currency || 'USD') !== (note.currency || 'USD')) {
                    toast.error('Solo puedes consolidar Notas de Entrega de la misma moneda (USD o Bs.).');
                    return prev;
                }
            }
            return [...prev, note.id];
        });
    };

    const openConsolidateModalForNotes = async (noteIds: number[]) => {
        if (noteIds.length === 0) return;
        try {
            setDetailLoading(true);
            const detailedNotes = await Promise.all(
                noteIds.map(id => inventoryApi.getPurchase(id).then(r => r.data))
            );
            const rows: ConsolidateItemRow[] = [];
            for (const note of detailedNotes) {
                for (const it of (note.items || [])) {
                    const isExemptProduct = Boolean(it.product_is_tax_exempt);
                    const initialTax = isExemptProduct
                        ? 0
                        : (Number(it.tax_percentage || 0) > 0 ? Number(it.tax_percentage) : 0);
                    rows.push({
                        movement_id: it.id,
                        note_number: note.invoice_number,
                        product_name: it.product_name || 'N/A',
                        product_sku: it.product_sku || '---',
                        quantity: Number(it.quantity || 0),
                        cost_at_time: Number(it.cost_at_time || 0),
                        tax_percentage: initialTax,
                        product_is_tax_exempt: isExemptProduct,
                    });
                }
            }
            setConsolidateNotesData(detailedNotes);
            setConsolidateItems(rows);
            setConsolidateFile(null);
            setConsolidateForm({
                invoice_number: '',
                control_number: '',
                invoice_date: new Date().toISOString().split('T')[0],
            });
            setShowConsolidateModal(true);
        } catch (err) {
            toast.error('Error al preparar las Notas de Entrega para facturación');
        } finally {
            setDetailLoading(false);
        }
    };

    const toggleConsolidateItemTax = (movementId: number) => {
        setConsolidateItems(prev => prev.map(row =>
            row.movement_id === movementId
                ? { ...row, tax_percentage: row.tax_percentage === 0 ? 16 : 0 }
                : row
        ));
    };

    const setAllConsolidateItemsTax = (taxPct: number) => {
        setConsolidateItems(prev => prev.map(row => ({ ...row, tax_percentage: taxPct })));
    };

    const handleConsolidateSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!consolidateForm.invoice_number.trim()) {
            toast.error('Ingresa el número de factura fiscal');
            return;
        }
        setConsolidating(true);
        try {
            const fd = new FormData();
            fd.append('note_ids_json', JSON.stringify(consolidateNotesData.map(n => n.id)));
            fd.append('invoice_number', consolidateForm.invoice_number.trim());
            fd.append('control_number', consolidateForm.control_number.trim());
            fd.append('invoice_date', consolidateForm.invoice_date);
            fd.append(
                'item_taxes_json',
                JSON.stringify(
                    consolidateItems.map(r => ({
                        movement_id: r.movement_id,
                        tax_percentage: r.tax_percentage,
                    }))
                )
            );
            if (consolidateIvaRetention > 0) {
                fd.append('iva_retention', consolidateIvaRetention.toFixed(2));
                fd.append('iva_retention_percentage', consolidateProviderIvaPct.toString());
            }
            if (consolidateFile) {
                fd.append('invoice_file', consolidateFile);
            }

            const res = await inventoryApi.consolidateDeliveryNotes(fd);
            toast.success(`Factura #${res.data.invoice_number} generada exitosamente con ${consolidateNotesData.length} nota(s) soporte.`);
            setShowConsolidateModal(false);
            setSelectedNoteIds([]);
            setActiveTab('invoices');
            await fetchPurchases();
            setSelectedInvoice(res.data);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al convertir notas en factura');
        } finally {
            setConsolidating(false);
        }
    };

    // Split documents cleanly between Facturas and Notas de Entrega
    const allInvoices = purchases.filter(p => (p.document_type || 'Factura') === 'Factura');
    const allDeliveryNotes = purchases.filter(p => p.document_type === 'Nota de Entrega');

    const matchesSearch = (p: any) =>
        matchesAnyField(search, [
            p.invoice_number,
            p.control_number,
            p.iva_retention_number,
            p.document_type,
            p.purchase_type,
            p.expense_category,
            p.status,
            p.provider?.name,
            p.provider?.ruc
        ]);

    const searchedInvoices = allInvoices.filter(p => {
        if (!matchesSearch(p)) return false;
        const pType = p.purchase_type || 'Inventario';
        if (originFilter !== 'all' && pType !== originFilter) return false;
        return true;
    });
    const searchedNotes = allDeliveryNotes.filter(matchesSearch);

    const displayedInvoices = onlyUnpaid
        ? searchedInvoices.filter(p => (Number(p.total_amount || 0) - Number(p.amount_paid || 0)) > 0.009)
        : searchedInvoices;

    // Consolidated referential Invoice KPIs in USD & VES (using each invoice's BCV rate or active system BCV rate)
    const totalFacturadoUsd = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.total_amount || 0), p.currency, p.exchange_rate, 'USD'),
        0
    );
    const totalPagadoUsd = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.amount_paid || 0), p.currency, p.exchange_rate, 'USD'),
        0
    );
    const totalPorPagarUsd = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Math.max(0, Number(p.total_amount || 0) - Number(p.amount_paid || 0)), p.currency, p.exchange_rate, 'USD'),
        0
    );

    const totalFacturadoVes = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.total_amount || 0), p.currency, p.exchange_rate, 'VES'),
        0
    );
    const totalPagadoVes = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.amount_paid || 0), p.currency, p.exchange_rate, 'VES'),
        0
    );
    const totalPorPagarVes = searchedInvoices.reduce(
        (acc, p) => acc + convertDocAmount(Math.max(0, Number(p.total_amount || 0) - Number(p.amount_paid || 0)), p.currency, p.exchange_rate, 'VES'),
        0
    );

    const kpiFacturado = formatRefKpi(totalFacturadoUsd, totalFacturadoVes);
    const kpiPagado = formatRefKpi(totalPagadoUsd, totalPagadoVes);
    const kpiPorPagar = formatRefKpi(totalPorPagarUsd, totalPorPagarVes);

    // Consolidated referential Delivery Note KPIs
    const pendingNotes = searchedNotes.filter(isPendingNote);
    const invoicedNotes = searchedNotes.filter(p => !isPendingNote(p));
    const pendingNotesTotalUsd = pendingNotes.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.total_amount || 0), p.currency, p.exchange_rate, 'USD'),
        0
    );
    const pendingNotesTotalVes = pendingNotes.reduce(
        (acc, p) => acc + convertDocAmount(Number(p.total_amount || 0), p.currency, p.exchange_rate, 'VES'),
        0
    );
    const kpiPendingNotesAmount = formatRefKpi(pendingNotesTotalUsd, pendingNotesTotalVes);

    // Selected notes summary
    const selectedNotesObjects = allDeliveryNotes.filter(n => selectedNoteIds.includes(n.id));
    const selectedNotesTotal = selectedNotesObjects.reduce((acc, n) => acc + Number(n.total_amount || 0), 0);
    const selectedNotesCurrency = selectedNotesObjects[0]?.currency || 'USD';
    const selectedNotesRefDisplay = formatCurrencyValue(
        selectedNotesObjects.reduce(
            (acc, n) => acc + convertDocAmount(Number(n.total_amount || 0), n.currency, n.exchange_rate, currency),
            0
        ),
        currency
    );

    // Consolidation modal live fiscal totals
    const consolidateExemptTotal = consolidateItems
        .filter(r => r.tax_percentage === 0)
        .reduce((acc, r) => acc + r.quantity * r.cost_at_time, 0);
    const consolidateTaxableBase = consolidateItems
        .filter(r => r.tax_percentage > 0)
        .reduce((acc, r) => acc + r.quantity * r.cost_at_time, 0);
    const consolidateTaxAmount = consolidateItems
        .filter(r => r.tax_percentage > 0)
        .reduce((acc, r) => acc + (r.quantity * r.cost_at_time * (r.tax_percentage / 100)), 0);
    const consolidateGrandTotal = consolidateExemptTotal + consolidateTaxableBase + consolidateTaxAmount;
    const consolidateProviderIvaPct = isSpecialTaxpayer ? Number(consolidateNotesData[0]?.provider?.iva_retention_percentage || 0) : 0;
    const consolidateIvaRetention = isSpecialTaxpayer && consolidateProviderIvaPct > 0 && consolidateTaxAmount > 0
        ? Math.round((consolidateTaxAmount * (consolidateProviderIvaPct / 100)) * 100) / 100
        : 0;
    const consolidateNetToPay = Math.max(0, Math.round((consolidateGrandTotal - consolidateIvaRetention) * 100) / 100);

    const activeFilterCount = [
        appliedFilters.provider_id,
        appliedFilters.payment_status,
        appliedFilters.status,
        appliedFilters.start_date,
        appliedFilters.end_date
    ].filter(Boolean).length;

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'Pagado':
            case 'Facturada':
                return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
            case 'Parcial':
            case 'Pendiente de Facturar':
                return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';
            default:
                return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';
        }
    };

    const resolveAssetUrl = (url?: string | null) => {
        if (!url) return '';
        if (url.startsWith('http://') || url.startsWith('https://')) return url;
        return `${BACKEND_URL}${url.startsWith('/') ? '' : '/'}${url}`;
    };

    const formatDateOnly = (iso?: string) => {
        if (!iso) return '---';
        return new Date(iso).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    };

    const exportToCSV = () => {
        const list = activeTab === 'invoices' ? displayedInvoices : searchedNotes;
        if (list.length === 0) {
            toast.error('No hay registros para exportar.');
            return;
        }
        try {
            toast.info('Generando reporte...');
            const headers = activeTab === 'invoices'
                ? [
                    'Fecha Factura', 'Origen', 'Categoría Gasto', 'N° Factura', 'N° Control',
                    'Proveedor', 'RIF', 'Moneda', 'Tasa BCV', 'Notas Soporte',
                    'Monto Exento', 'Base Imponible', 'IVA', '% Ret. IVA', 'Ret. IVA', 'N° Ret. IVA (SENIAT)', 'Ret. ISLR',
                    'Total Factura', 'Neto a Pagar', 'Pagado', 'Por Pagar', 'Estado Pago',
                    'Exento Bs. (SENIAT)', 'Base Imponible Bs. (SENIAT)', 'IVA Bs. (SENIAT)',
                    'Ret. IVA Bs. (SENIAT)', 'Ret. ISLR Bs. (SENIAT)', 'Total Factura Bs. (SENIAT)'
                ]
                : ['Fecha Entrega', 'N° Nota', 'Proveedor', 'RIF', 'Moneda', 'Ítems', 'Total Nota', 'Estado'];
            const escapeCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
            const rows = list.map(p => {
                const total = Number(p.total_amount || 0);
                const paid = Number(p.amount_paid || 0);
                const due = Math.max(0, total - paid);
                const cur = (p.currency || 'USD').toUpperCase();
                if (activeTab === 'invoices') {
                    const storedEx = Number(p.subtotal_exempt || 0);
                    const storedTx = Number(p.subtotal_taxable || 0);
                    const storedIva = Number(p.tax_amount || 0);
                    let exVal = storedEx;
                    let txVal = storedTx;
                    let ivaVal = storedIva;
                    if (exVal === 0 && txVal === 0 && ivaVal === 0 && Array.isArray(p.items) && p.items.length > 0) {
                        for (const it of p.items) {
                            const base = Number(it.quantity || 0) * Number(it.cost_at_time || 0);
                            const pct = Number(it.tax_percentage || 0);
                            if (pct <= 0) exVal += base;
                            else {
                                txVal += base;
                                ivaVal += base * (pct / 100);
                            }
                        }
                    }
                    const retIva = Number(p.iva_retention || 0);
                    const retIslr = Number(p.islr_retention || 0);
                    const gross = (exVal > 0 || txVal > 0 || ivaVal > 0) ? (exVal + txVal + ivaVal) : total;
                    const rate = Number(p.exchange_rate || 0);
                    const toBs = (v: number) => {
                        if (cur === 'VES') return v.toFixed(2);
                        if (rate > 0) return (v * rate).toFixed(2);
                        return '';
                    };
                    return [
                        formatDateOnly(p.invoice_date),
                        p.purchase_type || 'Inventario',
                        p.expense_category || '---',
                        p.invoice_number || '',
                        p.control_number || '',
                        p.provider?.name || 'N/A',
                        p.provider?.ruc || 'N/A',
                        cur,
                        rate > 0 ? rate.toFixed(4) : '',
                        p.linked_delivery_notes?.length || 0,
                        exVal.toFixed(2),
                        txVal.toFixed(2),
                        ivaVal.toFixed(2),
                        Number(p.iva_retention_percentage || 0) > 0 ? `${Number(p.iva_retention_percentage)}%` : '',
                        retIva.toFixed(2),
                        p.iva_retention_number || '',
                        retIslr.toFixed(2),
                        gross.toFixed(2),
                        total.toFixed(2),
                        paid.toFixed(2),
                        due.toFixed(2),
                        p.payment_status || 'Pendiente',
                        toBs(exVal),
                        toBs(txVal),
                        toBs(ivaVal),
                        toBs(retIva),
                        toBs(retIslr),
                        toBs(gross),
                    ];
                }
                return [
                    formatDateOnly(p.invoice_date),
                    p.invoice_number || '',
                    p.provider?.name || 'N/A',
                    p.provider?.ruc || 'N/A',
                    cur,
                    p.items?.length || 0,
                    total.toFixed(2),
                    isPendingNote(p) ? 'Pendiente de Facturar' : 'Facturada'
                ];
            });
            const csvContent = '\uFEFF' + [
                headers.map(escapeCell).join(','),
                ...rows.map(r => r.map(escapeCell).join(','))
            ].join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `${activeTab === 'invoices' ? 'facturas' : 'notas_entrega'}_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            toast.success('Reporte descargado exitosamente.');
        } catch (err) {
            toast.error('Error al exportar reporte.');
        }
    };

    // --- ASSET PREVIEW MODAL (SHARED) ---
    const renderPreviewModal = () => {
        if (!previewAsset) return null;
        const cleanPath = previewAsset.url.split('?')[0].toLowerCase();
        const isPdf = cleanPath.endsWith('.pdf') || previewAsset.url.startsWith('blob:');
        return (
            <div className="fixed inset-0 bg-black/80 z-[80] flex items-center justify-center p-4" onClick={() => setPreviewAsset(null)}>
                <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                        <h4 className="font-bold text-sm text-gray-900 dark:text-white">{previewAsset.title}</h4>
                        <div className="flex items-center gap-3">
                            <a href={previewAsset.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                                <ExternalLink size={14} /> Abrir original
                            </a>
                            <button type="button" onClick={() => setPreviewAsset(null)} className="p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg">
                                <X size={18} />
                            </button>
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-scroll custom-scrollbar p-6 bg-gray-100 dark:bg-gray-950">
                        {isPdf ? (
                            <iframe src={previewAsset.url} title={previewAsset.title} className="w-full h-[75vh] rounded-xl bg-white" />
                        ) : previewLoadError ? (
                            <div className="py-12 px-6 text-center bg-white dark:bg-gray-900 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-3">
                                <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                                    <AlertTriangle size={24} />
                                </div>
                                <h5 className="font-bold text-gray-900 dark:text-white text-sm">
                                    No se pudo visualizar el archivo adjunto
                                </h5>
                                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                                    El archivo no se encontró en el servidor o el enlace temporal expiró. Si fue cargado antes de la migración a almacenamiento seguro, puedes volver a adjuntarlo usando el botón de carga.
                                </p>
                                <div className="flex items-center justify-center gap-3 pt-2">
                                    <a
                                        href={previewAsset.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1.5"
                                    >
                                        <ExternalLink size={14} /> Abrir en nueva pestaña
                                    </a>
                                    {selectedInvoice && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPreviewAsset(null);
                                                detailInvoiceUploadRef.current?.click();
                                            }}
                                            className="px-3.5 py-2 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                                        >
                                            <Upload size={14} /> Reemplazar respaldo de factura
                                        </button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <img
                                src={previewAsset.url}
                                alt={previewAsset.title}
                                onError={() => setPreviewLoadError(true)}
                                className="w-full h-auto rounded-xl shadow"
                            />
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // --- DELETE CONFIRMATION MODAL (SHARED) ---
    const renderDeleteModal = () => {
        if (!deleteTargetId) return null;
        return (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[85] flex items-center justify-center p-4">
                <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center">
                                <Trash2 size={20} />
                            </div>
                            <div>
                                <h4 className="font-black text-gray-900 dark:text-white">
                                    Eliminar {deletePreview?.document_type || 'Documento'} {deletePreview?.invoice_number ? `#${deletePreview.invoice_number}` : ''}
                                </h4>
                                <p className="text-xs text-gray-500">Esta acción quedará registrada en la auditoría del sistema.</p>
                            </div>
                        </div>
                        <button type="button" onClick={() => { setDeleteTargetId(null); setDeletePreview(null); }} className="text-gray-400 hover:text-gray-600">
                            <X size={18} />
                        </button>
                    </div>

                    {deleteLoading && !deletePreview ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-sm text-gray-500">
                            <Loader2 size={20} className="animate-spin text-primary" /> Analizando impacto en inventario y pagos...
                        </div>
                    ) : deletePreview && !deletePreview.can_delete ? (
                        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300 flex items-start gap-2.5">
                            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                            <span>{deletePreview.block_reason}</span>
                        </div>
                    ) : deletePreview ? (
                        <div className="space-y-3 text-xs">
                            <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 space-y-2 text-gray-700 dark:text-gray-300">
                                <div className="font-bold text-gray-900 dark:text-white">Resumen de lo que ocurrirá al confirmar:</div>
                                <ul className="list-disc pl-5 space-y-1">
                                    {deletePreview.movements_count > 0 && (
                                        <li>
                                            Se eliminarán <strong>{deletePreview.movements_count} movimiento{deletePreview.movements_count === 1 ? '' : 's'} de entrada de inventario</strong> (el stock en almacén se revertirá automáticamente).
                                        </li>
                                    )}
                                    {deletePreview.linked_notes_count > 0 && (
                                        <li>
                                            Se liberarán <strong>{deletePreview.linked_notes_count} Nota{deletePreview.linked_notes_count === 1 ? '' : 's'} de Entrega soporte</strong> para que vuelvan a estado <em>Pendiente de Facturar</em> (sin eliminar el inventario ya recibido).
                                        </li>
                                    )}
                                    {deletePreview.payments_count > 0 && (
                                        <li>
                                            Se eliminarán <strong>{deletePreview.payments_count} pago{deletePreview.payments_count === 1 ? '' : 's'} / abono{deletePreview.payments_count === 1 ? '' : 's'}</strong> asociados.
                                        </li>
                                    )}
                                    {deletePreview.movements_count === 0 && deletePreview.linked_notes_count === 0 && (
                                        <li>No se modificará el inventario (documento de gasto/servicio o sin movimientos directos).</li>
                                    )}
                                </ul>
                            </div>

                            {deletePreview.negative_stock_warnings?.length > 0 && (
                                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 space-y-1.5 text-amber-900 dark:text-amber-300">
                                    <div className="font-black flex items-center gap-1.5">
                                        <AlertTriangle size={14} /> Alerta de Stock Negativo
                                    </div>
                                    <p className="text-[11px]">Algunos artículos de esta factura ya registraron salidas posteriores:</p>
                                    <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                                        {deletePreview.negative_stock_warnings.map((w: string, i: number) => (
                                            <li key={i}>{w}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    ) : null}

                    <div className="flex justify-end gap-2.5 pt-2">
                        <button
                            type="button"
                            onClick={() => { setDeleteTargetId(null); setDeletePreview(null); }}
                            className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-700"
                        >
                            Cancelar
                        </button>
                        {deletePreview?.can_delete && (
                            <button
                                type="button"
                                disabled={deleteLoading}
                                onClick={handleConfirmDeletePurchase}
                                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow flex items-center gap-2 disabled:opacity-50"
                            >
                                {deleteLoading && <Loader2 size={14} className="animate-spin" />}
                                Sí, Eliminar Definitivamente
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    // --- ACCOUNTING PACKET PRINT / DOWNLOAD MODAL (SHARED) ---
    const renderPacketModal = () => {
        if (!showPacketModal || !selectedInvoice) return null;
        const proofsCount = (selectedInvoice.payments || []).filter((p: any) => p.proof_image_url).length;
        const hasNotes = (selectedInvoice.linked_delivery_notes || []).length > 0;
        const hasRet =
            (Number(selectedInvoice.iva_retention || 0) > 0 || Number(selectedInvoice.islr_retention || 0) > 0) &&
            ((selectedInvoice.payments || []).length > 0 || Boolean(selectedInvoice.iva_retention_number));

        return (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[85] flex items-center justify-center p-4">
                <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                                <Printer size={20} />
                            </div>
                            <div>
                                <h4 className="font-black text-gray-900 dark:text-white">Carpeta Contable (PDF Unificado)</h4>
                                <p className="text-xs text-gray-500">Factura #{selectedInvoice.invoice_number} + Comprobantes</p>
                            </div>
                        </div>
                        <button type="button" onClick={() => setShowPacketModal(false)} className="text-gray-400 hover:text-gray-600">
                            <X size={18} />
                        </button>
                    </div>

                    {/* Checklist of what will be merged */}
                    <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 space-y-2 text-xs">
                        <div className="font-bold text-gray-700 dark:text-gray-200 uppercase text-[10px] tracking-wider">Contenido del expediente:</div>
                        <div className="flex items-center justify-between">
                            <span className="text-gray-600 dark:text-gray-300">Factura original (foto/PDF)</span>
                            <span className={`font-bold ${selectedInvoice.invoice_image_url ? 'text-emerald-600' : 'text-amber-600'}`}>
                                {selectedInvoice.invoice_image_url ? 'Incluida ✓' : 'Sin adjuntar'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between">
                            <span className="text-gray-600 dark:text-gray-300">Comprobante(s) de pago</span>
                            <span className={`font-bold ${proofsCount > 0 ? 'text-emerald-600' : 'text-gray-400'}`}>
                                {proofsCount} adjunto{proofsCount === 1 ? '' : 's'}
                            </span>
                        </div>
                        {hasRet && (
                            <div className="flex items-center justify-between">
                                <span className="text-gray-600 dark:text-gray-300">Comprobante Retención Oficial (IVA/ISLR)</span>
                                <span className="font-bold text-purple-600 dark:text-purple-400">
                                    Auto-generado ✓
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="space-y-2.5 text-xs">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                className="w-4 h-4 rounded text-primary"
                                checked={packetOpts.include_cover}
                                onChange={e => setPacketOpts(p => ({ ...p, include_cover: e.target.checked }))}
                            />
                            <span className="font-semibold text-gray-800 dark:text-gray-200">Incluir Carátula / Resumen Contable Arregui (Pág. 1)</span>
                        </label>
                        {hasRet && (
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    className="w-4 h-4 rounded text-primary"
                                    checked={packetOpts.include_retention}
                                    onChange={e => setPacketOpts(p => ({ ...p, include_retention: e.target.checked }))}
                                />
                                <span className="font-semibold text-gray-800 dark:text-gray-200">Anexar Comprobante de Retención Oficial (IVA / ISLR)</span>
                            </label>
                        )}
                        {hasNotes && (
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    className="w-4 h-4 rounded text-primary"
                                    checked={packetOpts.include_notes}
                                    onChange={e => setPacketOpts(p => ({ ...p, include_notes: e.target.checked }))}
                                />
                                <span className="font-semibold text-gray-800 dark:text-gray-200">Incluir Notas de Entrega Soporte ({selectedInvoice.linked_delivery_notes.length})</span>
                            </label>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-2">
                        <button
                            type="button"
                            disabled={packetLoading}
                            onClick={() => handleGenerateAccountingPacket('download')}
                            className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 rounded-xl text-xs font-bold hover:bg-gray-50 disabled:opacity-50"
                        >
                            {packetLoading ? <Loader2 size={14} className="animate-spin" /> : <Download size={15} />}
                            Descargar PDF
                        </button>
                        <button
                            type="button"
                            disabled={packetLoading}
                            onClick={() => handleGenerateAccountingPacket('print')}
                            className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
                        >
                            {packetLoading ? <Loader2 size={14} className="animate-spin" /> : <Printer size={15} />}
                            Imprimir Ahora
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    // --- CONSOLIDATE DELIVERY NOTES TO INVOICE VIEW ---
    const renderConsolidateModal = () => {
        if (!showConsolidateModal) return null;
        const providerName = consolidateNotesData[0]?.provider?.name || 'Proveedor';
        const consolidateCurrency = consolidateNotesData[0]?.currency || 'USD';

        return (
            <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
                <div className="w-full h-full flex flex-col overflow-hidden">
                    {/* Sticky Full-Screen Header */}
                    <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between shrink-0 shadow-sm">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={() => setShowConsolidateModal(false)}
                                className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-bold transition-all"
                            >
                                <ArrowLeft size={18} />
                                <span>Volver</span>
                            </button>
                            <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />
                            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                <ArrowRightLeft size={20} />
                            </div>
                            <div>
                                <h3 className="text-lg font-black text-gray-900 dark:text-white">
                                    Convertir {consolidateNotesData.length} Nota{consolidateNotesData.length === 1 ? '' : 's'} de Entrega en Factura
                                </h3>
                                <p className="text-xs text-gray-500">
                                    Proveedor: <strong>{providerName}</strong> · El stock no se duplicará y las notas quedarán como soporte.
                                </p>
                            </div>
                        </div>
                        <button type="button" onClick={() => setShowConsolidateModal(false)} className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700">
                            <X size={20} />
                        </button>
                    </div>

                    <form onSubmit={handleConsolidateSubmit} className="flex-1 flex flex-col min-h-0">
                        <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                            <div className="max-w-6xl mx-auto space-y-6 pb-4">
                            {/* Selected Delivery Notes Summary */}
                            <div className="bg-indigo-50/60 dark:bg-indigo-900/15 border border-indigo-200/70 dark:border-indigo-800 rounded-2xl p-4 space-y-2.5">
                                <div className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                                    <Paperclip size={14} /> Notas de Entrega incluidas como soporte ({consolidateNotesData.length})
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {consolidateNotesData.map(n => (
                                        <div key={n.id} className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-gray-800 rounded-xl border border-indigo-200 dark:border-indigo-800 text-xs">
                                            <span className="font-mono font-bold text-gray-900 dark:text-white">{n.invoice_number}</span>
                                            <span className="text-gray-400">·</span>
                                            <span className="text-gray-500">{formatDateOnly(n.invoice_date)}</span>
                                            <span className="text-gray-400">·</span>
                                            <span className="font-bold text-indigo-600 dark:text-indigo-400">{formatDocCurrency(Number(n.total_amount || 0), n.currency || consolidateCurrency)}</span>
                                            {n.invoice_image_url && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewAsset({ url: resolveAssetUrl(n.invoice_image_url), title: `Soporte Nota ${n.invoice_number}` })}
                                                    className="text-primary hover:underline ml-1"
                                                    title="Ver soporte de nota"
                                                >
                                                    <Eye size={13} />
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Fiscal Invoice Header Fields */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">N° Factura *</label>
                                    <input
                                        required
                                        placeholder="Ej: F-0004567"
                                        className="w-full mt-1 px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={consolidateForm.invoice_number}
                                        onChange={e => setConsolidateForm({ ...consolidateForm, invoice_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">N° Control</label>
                                    <input
                                        placeholder="Ej: 00-123456"
                                        className="w-full mt-1 px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={consolidateForm.control_number}
                                        onChange={e => setConsolidateForm({ ...consolidateForm, control_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Fecha Factura *</label>
                                    <input
                                        type="date"
                                        required
                                        className="w-full mt-1 px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={consolidateForm.invoice_date}
                                        onChange={e => setConsolidateForm({ ...consolidateForm, invoice_date: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Factura Fiscal (Opcional)</label>
                                    <label className="mt-1 flex items-center justify-center gap-2 px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:border-primary hover:text-primary cursor-pointer transition-colors truncate">
                                        <Upload size={14} className="shrink-0" />
                                        <span className="truncate">{consolidateFile ? consolidateFile.name : 'Adjuntar PDF / Foto'}</span>
                                        <input
                                            type="file"
                                            accept="image/*,application/pdf"
                                            className="hidden"
                                            onChange={e => setConsolidateFile(e.target.files?.[0] || null)}
                                        />
                                    </label>
                                </div>
                            </div>

                            {/* Per-Item IVA Configuration Table */}
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-black uppercase tracking-wider text-gray-800 dark:text-white">
                                            Configurar IVA por Elemento ({consolidateItems.length} ítems)
                                        </h4>
                                        <p className="text-[11px] text-gray-500">Marca cada elemento como Exento (0%) o Gravado (16%) según corresponda en la factura fiscal.</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setAllConsolidateItemsTax(0)}
                                            className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300 transition-colors"
                                        >
                                            Todos Exentos (0%)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setAllConsolidateItemsTax(16)}
                                            className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-300 transition-colors"
                                        >
                                            Todos IVA 16%
                                        </button>
                                    </div>
                                </div>

                                <div className="border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
                                    <table className="w-full text-left text-xs">
                                        <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] font-bold text-gray-500 uppercase">
                                            <tr>
                                                <th className="px-4 py-2.5">Nota</th>
                                                <th className="px-4 py-2.5">Producto</th>
                                                <th className="px-4 py-2.5 text-right">Cant.</th>
                                                <th className="px-4 py-2.5 text-right">Costo Unit.</th>
                                                <th className="px-4 py-2.5 text-center">Condición IVA</th>
                                                <th className="px-4 py-2.5 text-right">Total Línea</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                            {consolidateItems.map(row => {
                                                const base = row.quantity * row.cost_at_time;
                                                const lineTotal = base * (1 + row.tax_percentage / 100);
                                                const isExempt = row.tax_percentage === 0;
                                                return (
                                                    <tr key={row.movement_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                                                        <td className="px-4 py-2.5 font-mono text-[11px] text-gray-500">{row.note_number}</td>
                                                        <td className="px-4 py-2.5">
                                                            <div className="font-semibold text-gray-900 dark:text-white">{row.product_name}</div>
                                                            <div className="text-[10px] font-mono text-gray-400">{row.product_sku}</div>
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right font-bold text-gray-800 dark:text-gray-200">{row.quantity}</td>
                                                        <td className="px-4 py-2.5 text-right text-gray-600 dark:text-gray-300">{formatDocCurrency(row.cost_at_time, consolidateCurrency)}</td>
                                                        <td className="px-4 py-2.5 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleConsolidateItemTax(row.movement_id)}
                                                                className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all ${isExempt
                                                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 hover:bg-emerald-200'
                                                                    : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 hover:bg-blue-200'
                                                                    }`}
                                                            >
                                                                {isExempt ? 'Exento (0%)' : `IVA ${row.tax_percentage}%`}
                                                            </button>
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right font-bold text-gray-900 dark:text-white">
                                                            {formatDocCurrency(lineTotal, consolidateCurrency)}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            </div>
                        </div>

                        {/* Footer Fiscal Totals & Submit */}
                        <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
                            <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
                            <div className="flex flex-wrap items-center gap-4 text-xs">
                                <div>
                                    <span className="text-gray-500">Exento: </span>
                                    <strong className="text-emerald-600 dark:text-emerald-400">{formatDocCurrency(consolidateExemptTotal, consolidateCurrency)}</strong>
                                </div>
                                <div>
                                    <span className="text-gray-500">Base Imponible: </span>
                                    <strong className="text-gray-900 dark:text-white">{formatDocCurrency(consolidateTaxableBase, consolidateCurrency)}</strong>
                                </div>
                                <div>
                                    <span className="text-gray-500">IVA: </span>
                                    <strong className="text-blue-600 dark:text-blue-400">{formatDocCurrency(consolidateTaxAmount, consolidateCurrency)}</strong>
                                </div>
                                {consolidateIvaRetention > 0 && (
                                    <div>
                                        <span className="text-red-600 dark:text-red-400">Ret. IVA ({consolidateProviderIvaPct}%): </span>
                                        <strong className="text-red-600 dark:text-red-400">-{formatDocCurrency(consolidateIvaRetention, consolidateCurrency)}</strong>
                                    </div>
                                )}
                                <div className="text-sm border-l border-gray-300 dark:border-gray-600 pl-4">
                                    <span className="text-gray-500 font-bold">{consolidateIvaRetention > 0 ? 'Neto a Depositar: ' : 'Total Factura: '}</span>
                                    <strong className="text-lg text-primary">{formatDocCurrency(consolidateNetToPay, consolidateCurrency)}</strong>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <button type="button" onClick={() => setShowConsolidateModal(false)} className="px-4 py-2.5 text-xs font-bold text-gray-500">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={consolidating}
                                    className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50"
                                >
                                    {consolidating && <Loader2 size={15} className="animate-spin" />}
                                    Generar Factura
                                </button>
                            </div>
                            </div>
                        </div>
                    </form>
                </div>
            </div>
        );
    };

    // --- INLINE FULL-WORKSPACE FORM VIEWS (keep sidebar + top bar visible!) ---
    if (showPurchaseForm) {
        return (
            <InventoryPurchaseForm
                initialDocumentType={purchaseFormInitialType}
                editPurchase={editingPurchase}
                onClose={() => {
                    setShowPurchaseForm(false);
                    setEditingPurchase(null);
                }}
                onSuccess={(saved) => {
                    setShowPurchaseForm(false);
                    setEditingPurchase(null);
                    if (saved?.id && selectedInvoice?.id === saved.id) {
                        setSelectedInvoice(saved);
                    }
                    fetchPurchases();
                }}
            />
        );
    }

    if (showExpenseForm) {
        return (
            <ExpenseInvoiceForm
                editPurchase={editingPurchase}
                onClose={() => {
                    setShowExpenseForm(false);
                    setEditingPurchase(null);
                }}
                onSuccess={(saved) => {
                    setShowExpenseForm(false);
                    setEditingPurchase(null);
                    setActiveTab('invoices');
                    if (saved?.id && selectedInvoice?.id === saved.id) {
                        setSelectedInvoice(saved);
                    }
                    fetchPurchases();
                }}
            />
        );
    }

    if (showConsolidateModal) {
        return (
            <>
                {renderConsolidateModal()}
                {renderPreviewModal()}
            </>
        );
    }

    // --- FULL-SCREEN DOCUMENT DETAIL VIEW ---
    if (selectedInvoice) {
        const invTotal = Number(selectedInvoice.total_amount || 0);
        const invPaid = Number(selectedInvoice.amount_paid || 0);
        const invDue = Math.max(0, invTotal - invPaid);
        const imageFullUrl = resolveAssetUrl(selectedInvoice.invoice_image_url);
        const isNote = selectedInvoice.document_type === 'Nota de Entrega';
        const isExpense = selectedInvoice.purchase_type === 'Gasto / Servicio';
        const canConvertSingleNote = isPendingNote(selectedInvoice);
        const linkedNotes: any[] = selectedInvoice.linked_delivery_notes || [];
        const expenseItems: any[] = selectedInvoice.expense_items || [];
        const invCur = (selectedInvoice.currency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD';
        const fmtOrigDetail = (val: number) => formatDocCurrency(val, invCur);
        const detailBcvRate = Number(selectedInvoice.exchange_rate || 0);
        const effectiveDetailRate = detailBcvRate > 0 ? detailBcvRate : exchangeRate;
        const isDetailConverted = invCur !== currency && effectiveDetailRate > 0;
        const fmtViewDetail = (val: number) => formatDocAmount(val, invCur, effectiveDetailRate);

        // Compute faithful fiscal breakdown (Subtotal, Exento, Base Imponible, IVA) for both Inventory & Expense invoices
        const storedExempt = Number(selectedInvoice.subtotal_exempt || 0);
        const storedTaxable = Number(selectedInvoice.subtotal_taxable || 0);
        const storedTax = Number(selectedInvoice.tax_amount || 0);
        const hasStoredBreakdown = storedExempt > 0 || storedTaxable > 0 || storedTax > 0;
        const derivedFromItems = (selectedInvoice.items || []).reduce(
            (acc: { exempt: number; taxable: number; tax: number }, it: any) => {
                const base = Number(it.quantity || 0) * Number(it.cost_at_time || 0);
                const pct = Number(it.tax_percentage || 0);
                if (pct <= 0) {
                    acc.exempt += base;
                } else {
                    acc.taxable += base;
                    acc.tax += base * (pct / 100);
                }
                return acc;
            },
            { exempt: 0, taxable: 0, tax: 0 }
        );
        const detailExempt = Math.round((hasStoredBreakdown ? storedExempt : derivedFromItems.exempt) * 100) / 100;
        const detailTaxable = Math.round((hasStoredBreakdown ? storedTaxable : derivedFromItems.taxable) * 100) / 100;
        const detailSubtotal = Math.round((detailExempt + detailTaxable) * 100) / 100;
        const detailTax = Math.round((hasStoredBreakdown ? storedTax : derivedFromItems.tax) * 100) / 100;
        const detailIslrRet = Number(selectedInvoice.islr_retention || 0);
        const detailIvaRet = Number(selectedInvoice.iva_retention || 0);
        const detailTotalRet = Math.round((detailIslrRet + detailIvaRet) * 100) / 100;
        const detailGrossTotal = (detailSubtotal > 0 || detailTax > 0)
            ? Math.round((detailSubtotal + detailTax) * 100) / 100
            : invTotal;

        return (
            <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
                {/* Sticky Header */}
                <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-4 shrink-0 shadow-sm">
                    <div className="flex items-center gap-4">
                        <button
                            type="button"
                            onClick={() => setSelectedInvoice(null)}
                            className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-bold transition-all"
                        >
                            <ArrowLeft size={18} />
                            <span>Volver</span>
                        </button>
                        <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h2 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                    {selectedInvoice.document_type || 'Factura'} #{selectedInvoice.invoice_number}
                                </h2>
                                <span className={`px-3 py-0.5 rounded-full text-xs font-bold ${getStatusBadge(isNote ? selectedInvoice.status : selectedInvoice.payment_status)}`}>
                                    {isNote ? (canConvertSingleNote ? 'Pendiente de Facturar' : 'Facturada') : selectedInvoice.payment_status}
                                </span>
                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${invCur === 'VES'
                                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                    }`}>
                                    {invCur === 'VES' ? 'Bs. (VES)' : 'USD ($)'}
                                </span>
                                {isDetailConverted && (
                                    <span
                                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                                        title={`Visualización referencial en ${currency === 'VES' ? 'Bs.' : 'USD'} con tasa BCV ${effectiveDetailRate.toFixed(4)}`}
                                    >
                                        Ref. en {currency === 'VES' ? 'Bs.' : 'USD'} · Tasa {effectiveDetailRate.toFixed(4)}
                                    </span>
                                )}
                                {isExpense && (
                                    <span className="px-3 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                                        Gasto / Servicio · {selectedInvoice.expense_category || 'General'}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">
                                Fecha: {formatDateOnly(selectedInvoice.invoice_date)}
                                {selectedInvoice.control_number ? ` · Control: ${selectedInvoice.control_number}` : ''}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        {/* Hidden upload input for direct invoice attachment / replacement */}
                        <input
                            ref={detailInvoiceUploadRef}
                            type="file"
                            accept="image/*,application/pdf"
                            multiple
                            className="hidden"
                            onChange={e => { if (e.target.files?.length) handleUploadDetailAttachment(e.target.files); }}
                        />

                        {imageFullUrl ? (
                            <div className="inline-flex items-center rounded-xl overflow-hidden border border-indigo-200 dark:border-indigo-800">
                                <button
                                    type="button"
                                    onClick={() => setPreviewAsset({
                                        url: imageFullUrl,
                                        title: `Respaldo ${selectedInvoice.document_type} #${selectedInvoice.invoice_number}`
                                    })}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-all"
                                >
                                    <ImageIcon size={15} />
                                    {isNote ? 'Ver Soporte' : 'Ver Factura'}
                                </button>
                                <button
                                    type="button"
                                    disabled={uploadingDetailAttach}
                                    onClick={() => detailInvoiceUploadRef.current?.click()}
                                    className="px-2.5 py-2 bg-indigo-100/70 hover:bg-indigo-200/70 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border-l border-indigo-200 dark:border-indigo-800"
                                    title="Reemplazar imagen / PDF de factura"
                                >
                                    {uploadingDetailAttach ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                disabled={uploadingDetailAttach}
                                onClick={() => detailInvoiceUploadRef.current?.click()}
                                className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-xl text-xs font-bold transition-all"
                                title="Subir foto o PDF de la factura para la carpeta contable"
                            >
                                {uploadingDetailAttach ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                Adjuntar Factura
                            </button>
                        )}

                        {!isNote &&
                            (detailIvaRet > 0 || detailIslrRet > 0) &&
                            ((selectedInvoice.payments || []).length > 0 || Boolean(selectedInvoice.iva_retention_number)) && (
                                <button
                                    type="button"
                                    disabled={retentionCertLoading}
                                    onClick={handleDownloadRetentionCertificate}
                                    className="flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50"
                                    title="Descargar PDF oficial del Comprobante de Retención (IVA SNAT/2015/0049 y/o ISLR Decreto 1.808)"
                                >
                                    {retentionCertLoading ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
                                    Comprobante Retención
                                </button>
                            )}

                        {!isNote && (
                            <button
                                type="button"
                                onClick={() => setShowPacketModal(true)}
                                className="flex items-center gap-1.5 px-3.5 py-2 bg-gray-900 hover:bg-gray-800 dark:bg-gray-700 dark:hover:bg-gray-600 text-white rounded-xl text-xs font-bold shadow-sm transition-all"
                                title="Generar PDF combinado (Carátula + Factura + Comprobantes de Pago + Retenciones) para la carpeta contable"
                            >
                                <Printer size={15} />
                                Carpeta Contable
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => handleOpenEditPurchase(selectedInvoice)}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 rounded-xl text-xs font-bold transition-all"
                            title="Modificar factura o productos"
                        >
                            <Pencil size={14} />
                            Editar
                        </button>

                        <button
                            type="button"
                            onClick={() => handleRequestDeletePurchase(selectedInvoice.id)}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold transition-all"
                            title="Eliminar factura y revertir entradas de inventario"
                        >
                            <Trash2 size={14} />
                            Eliminar
                        </button>

                        {canConvertSingleNote && (
                            <button
                                type="button"
                                onClick={() => openConsolidateModalForNotes([selectedInvoice.id])}
                                className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-md shadow-green-900/10 transition-all active:scale-95"
                            >
                                <ArrowRightLeft size={15} />
                                Convertir en Factura
                            </button>
                        )}
                        {!isNote && invDue > 0.009 && (
                            <button
                                type="button"
                                onClick={() => openCreatePayModal(invDue)}
                                className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-md shadow-green-900/10 transition-all active:scale-95"
                            >
                                <CreditCard size={15} />
                                Registrar Pago
                            </button>
                        )}
                    </div>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                    <div className="max-w-6xl mx-auto space-y-6 pb-8">
                        {/* Provider & Financial Summary */}
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                            <div className="md:col-span-1 bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5 flex-wrap text-xs font-bold text-gray-400 uppercase tracking-wider">
                                    <span className="flex items-center gap-1.5"><Truck size={14} className="text-primary" /> Proveedor</span>
                                    <div className="flex items-center gap-1">
                                        {isSpecialTaxpayer && Number(selectedInvoice.provider?.iva_retention_percentage || 0) > 0 && (
                                            <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[10px] font-black">
                                                IVA {Number(selectedInvoice.provider.iva_retention_percentage)}%
                                            </span>
                                        )}
                                        {selectedInvoice.provider?.islr_concept && (
                                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                                                ISLR {Number(selectedInvoice.provider.islr_concept.retention_percentage)}%
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="text-base font-bold text-gray-900 dark:text-white leading-tight">
                                    {selectedInvoice.provider?.name || 'N/A'}
                                </div>
                                <div className="text-xs font-mono text-gray-500">
                                    RIF: {selectedInvoice.provider?.ruc || 'No registrado'}
                                </div>
                                {(selectedInvoice.provider?.bank_name || selectedInvoice.provider?.account_number) && (
                                    <div className="pt-1.5 mt-1 border-t border-gray-100 dark:border-gray-700 text-[11px] text-gray-600 dark:text-gray-300 space-y-0.5">
                                        {selectedInvoice.provider?.bank_name && (
                                            <div className="font-semibold">
                                                {selectedInvoice.provider.bank_name}
                                                {selectedInvoice.provider?.account_type ? ` (${selectedInvoice.provider.account_type})` : ''}
                                            </div>
                                        )}
                                        {selectedInvoice.provider?.account_number && (
                                            <div className="font-mono text-[10px] text-gray-500 dark:text-gray-400 break-all">
                                                Cta: {selectedInvoice.provider.account_number}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-1">
                                <div className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                                    {isNote ? 'Total Nota de Entrega' : 'Total Factura'}
                                </div>
                                <div className="text-2xl font-black text-gray-900 dark:text-white">
                                    {canShowPrices ? fmtViewDetail(isNote ? invTotal : detailGrossTotal) : '***'}
                                </div>
                                {canShowPrices && isDetailConverted && (
                                    <div className="text-[11px] font-mono text-gray-400">
                                        Orig: {fmtOrigDetail(isNote ? invTotal : detailGrossTotal)}
                                    </div>
                                )}
                                {!isNote && canShowPrices && detailTotalRet > 0 && (
                                    <div className="text-[11px] font-bold text-red-600 dark:text-red-400">
                                        Menos Retención: -{fmtViewDetail(detailTotalRet)}
                                    </div>
                                )}
                                {!isNote && selectedInvoice.iva_retention_number && (
                                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-200 font-mono text-[10px] font-black">
                                        SENIAT: {selectedInvoice.iva_retention_number}
                                    </div>
                                )}
                            </div>
                            <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-1">
                                <div className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                                    {!isNote && detailTotalRet > 0 ? 'Neto a Depositar' : 'Total Pagado'}
                                </div>
                                {!isNote && detailTotalRet > 0 ? (
                                    <>
                                        <div className="text-2xl font-black text-primary">
                                            {canShowPrices ? fmtViewDetail(invTotal) : '***'}
                                        </div>
                                        {canShowPrices && isDetailConverted && (
                                            <div className="text-[11px] font-mono text-gray-400">
                                                Orig: {fmtOrigDetail(invTotal)}
                                            </div>
                                        )}
                                        <div className="text-[11px] font-semibold text-green-600 dark:text-green-400">
                                            Pagado: {canShowPrices ? fmtViewDetail(invPaid) : '***'}
                                        </div>
                                        {invCur === 'USD' && currency === 'USD' && detailBcvRate > 0 && canShowPrices && (
                                            <div className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                                                ≈ {formatDocCurrency(invTotal * detailBcvRate, 'VES')} (BCV)
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        <div className="text-2xl font-black text-green-600 dark:text-green-400">
                                            {canShowPrices ? fmtViewDetail(invPaid) : '***'}
                                        </div>
                                        {canShowPrices && isDetailConverted && invPaid > 0 && (
                                            <div className="text-[11px] font-mono text-gray-400">
                                                Orig: {fmtOrigDetail(invPaid)}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                            <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-1">
                                <div className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                                    {invDue > 0.009 ? 'Saldo a Depositar' : 'Saldo Por Pagar'}
                                </div>
                                <div className={`text-2xl font-black ${invDue > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-gray-400'}`}>
                                    {canShowPrices ? fmtViewDetail(invDue) : '***'}
                                </div>
                                {invDue > 0.009 && isDetailConverted && canShowPrices && (
                                    <div className="text-[11px] font-mono text-gray-400">
                                        Orig: {fmtOrigDetail(invDue)}
                                    </div>
                                )}
                                {invDue > 0.009 && invCur === 'USD' && currency === 'USD' && detailBcvRate > 0 && canShowPrices && (
                                    <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                                        ≈ {formatDocCurrency(invDue * detailBcvRate, 'VES')} (BCV)
                                    </div>
                                )}
                                {!isNote && detailIvaRet > 0 && !selectedInvoice.iva_retention_number && (
                                    <div className="text-[10px] font-semibold text-purple-600 dark:text-purple-400">
                                        Correlativo SENIAT se asigna al pagar
                                    </div>
                                )}
                                {!isNote && isSpecialTaxpayer && detailTax > 0 && detailIvaRet === 0 && invDue > 0.009 && (
                                    <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                        Sin Ret. IVA aplicada (prov. {Number(selectedInvoice.provider?.iva_retention_percentage || 0)}%)
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Linked Delivery Notes Support Section (for Consolidated Invoices) */}
                        {linkedNotes.length > 0 && (
                            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 shadow-sm overflow-hidden">
                                <div className="px-6 py-4 bg-indigo-50/70 dark:bg-indigo-900/20 border-b border-indigo-100 dark:border-indigo-900/40 flex items-center justify-between">
                                    <h3 className="text-sm font-black uppercase tracking-wider text-indigo-800 dark:text-indigo-300 flex items-center gap-2">
                                        <Paperclip size={16} />
                                        Notas de Entrega Soporte ({linkedNotes.length})
                                    </h3>
                                </div>
                                <div className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {linkedNotes.map(note => {
                                        const noteUrl = resolveAssetUrl(note.invoice_image_url);
                                        return (
                                            <div key={note.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-gray-50 dark:hover:bg-gray-700/20">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
                                                        <ClipboardCheck size={18} />
                                                    </div>
                                                    <div>
                                                        <div className="font-mono font-bold text-sm text-gray-900 dark:text-white">
                                                            Nota #{note.invoice_number}
                                                        </div>
                                                        <div className="text-xs text-gray-500">
                                                            Fecha entrega: {formatDateOnly(note.invoice_date)} · {note.items_count} producto{note.items_count === 1 ? '' : 's'}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-4">
                                                    {canShowPrices && (
                                                        <span className="font-bold text-sm text-gray-900 dark:text-white">
                                                            {formatDocAmount(Number(note.total_amount || 0), note.currency || invCur, note.exchange_rate || effectiveDetailRate)}
                                                        </span>
                                                    )}
                                                    {noteUrl ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPreviewAsset({ url: noteUrl, title: `Soporte Nota de Entrega #${note.invoice_number}` })}
                                                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-colors"
                                                        >
                                                            <Eye size={14} />
                                                            Ver Soporte
                                                        </button>
                                                    ) : (
                                                        <span className="text-xs text-gray-400 italic">Sin archivo adjunto</span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Fiscal Breakdown Card for ALL Fiscal Invoices (Inventory & Expense / Service) */}
                        {!isNote && canShowPrices && (
                            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-indigo-100 dark:border-indigo-900/40 shadow-sm overflow-hidden text-xs">
                                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                                    <div className="flex flex-wrap items-center gap-6">
                                        <div>
                                            <div className="text-gray-400 font-bold uppercase text-[10px]">Subtotal (sin IVA)</div>
                                            <div className="font-bold text-gray-900 dark:text-white text-sm">{fmtViewDetail(detailSubtotal)}</div>
                                        </div>
                                        <div className="h-7 w-px bg-gray-100 dark:bg-gray-700 hidden sm:block" />
                                        <div>
                                            <div className="text-gray-400 font-bold uppercase text-[10px]">Exento (0%)</div>
                                            <div className="font-bold text-emerald-700 dark:text-emerald-400">{fmtViewDetail(detailExempt)}</div>
                                        </div>
                                        <div>
                                            <div className="text-gray-400 font-bold uppercase text-[10px]">Base Imponible</div>
                                            <div className="font-bold text-gray-800 dark:text-gray-200">{fmtViewDetail(detailTaxable)}</div>
                                        </div>
                                        <div>
                                            <div className="text-gray-400 font-bold uppercase text-[10px]">IVA</div>
                                            <div className="font-bold text-blue-600 dark:text-blue-400 text-sm">{fmtViewDetail(detailTax)}</div>
                                        </div>
                                        <div className="h-7 w-px bg-gray-100 dark:bg-gray-700 hidden sm:block" />
                                        <div>
                                            <div className="text-gray-400 font-bold uppercase text-[10px]">Total Factura</div>
                                            <div className={`font-black text-sm ${detailTotalRet > 0 ? 'text-gray-900 dark:text-white' : 'text-primary'}`}>
                                                {fmtViewDetail(detailGrossTotal)}
                                            </div>
                                        </div>
                                        {detailIvaRet > 0 && (
                                            <div>
                                                <div className="text-gray-400 font-bold uppercase text-[10px]">
                                                    Retención IVA{Number(selectedInvoice.iva_retention_percentage || 0) > 0 ? ` (${Number(selectedInvoice.iva_retention_percentage)}%)` : ''}
                                                </div>
                                                <div className="font-bold text-red-600 dark:text-red-400">-{fmtViewDetail(detailIvaRet)}</div>
                                            </div>
                                        )}
                                        {detailIvaRet > 0 && (
                                            <div>
                                                <div className="text-gray-400 font-bold uppercase text-[10px]">N° Ret. IVA (SENIAT)</div>
                                                {selectedInvoice.iva_retention_number ? (
                                                    <div className="font-mono font-black text-purple-700 dark:text-purple-300">
                                                        {selectedInvoice.iva_retention_number}
                                                    </div>
                                                ) : (
                                                    <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                                        Pendiente al registrar pago
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        {detailIslrRet > 0 && (
                                            <div>
                                                <div className="text-gray-400 font-bold uppercase text-[10px]">Retención ISLR</div>
                                                <div className="font-bold text-red-600 dark:text-red-400">-{fmtViewDetail(detailIslrRet)}</div>
                                            </div>
                                        )}
                                        {detailTotalRet > 0 && (
                                            <div>
                                                <div className="text-gray-400 font-bold uppercase text-[10px]">Neto a Pagar</div>
                                                <div className="font-black text-primary text-sm">{fmtViewDetail(invTotal)}</div>
                                            </div>
                                        )}
                                        {detailBcvRate > 0 && (
                                            <div>
                                                <div className="text-gray-400 font-bold uppercase text-[10px]">Tasa Ref. BCV</div>
                                                <div className="font-semibold text-gray-600 dark:text-gray-300">
                                                    Bs. {detailBcvRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / $
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    {selectedInvoice.notes && (
                                        <div className="text-gray-500 italic">Nota: {selectedInvoice.notes}</div>
                                    )}
                                </div>

                                {/* SENIAT Bolívares Equivalent Reference Strip for USD Invoices with BCV Rate */}
                                {invCur === 'USD' && detailBcvRate > 0 && (
                                    <div className="px-5 py-3 bg-blue-50/60 dark:bg-blue-950/25 border-t border-blue-100 dark:border-blue-900/40 flex flex-wrap items-center justify-between gap-3 text-[11px]">
                                        <div className="font-black text-blue-800 dark:text-blue-300 uppercase tracking-wider">
                                            Equivalente Fiscal SENIAT en Bs. (Tasa BCV: Bs. {detailBcvRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / $)
                                        </div>
                                        <div className="flex flex-wrap items-center gap-4 text-blue-900 dark:text-blue-200">
                                            <span>Exento: <strong>{formatDocCurrency(detailExempt * detailBcvRate, 'VES')}</strong></span>
                                            <span>Base Imponible: <strong>{formatDocCurrency(detailTaxable * detailBcvRate, 'VES')}</strong></span>
                                            <span>IVA: <strong>{formatDocCurrency(detailTax * detailBcvRate, 'VES')}</strong></span>
                                            {detailTotalRet > 0 && (
                                                <span className="text-red-700 dark:text-red-400">
                                                    Retenciones: <strong>-{formatDocCurrency(detailTotalRet * detailBcvRate, 'VES')}</strong>
                                                </span>
                                            )}
                                            <span className="font-black text-blue-950 dark:text-white">
                                                Total Factura Bs.: {formatDocCurrency(detailGrossTotal * detailBcvRate, 'VES')}
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Items Table (Expense Concepts OR Inventory Products) */}
                        {isExpense ? (
                            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden">
                                <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                                    <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-white flex items-center gap-2">
                                        <Briefcase size={16} className="text-indigo-600" />
                                        Conceptos Facturados ({expenseItems.length}) · Sin impacto en Inventario
                                    </h3>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left">
                                        <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs font-semibold text-gray-500 uppercase">
                                            <tr>
                                                <th className="px-6 py-3">Descripción / Concepto</th>
                                                <th className="px-6 py-3 text-right">Cant.</th>
                                                {canShowPrices && <th className="px-6 py-3 text-right">Monto Unit.</th>}
                                                {canShowPrices && <th className="px-6 py-3 text-right">IVA</th>}
                                                {canShowPrices && <th className="px-6 py-3 text-center">Ret. ISLR</th>}
                                                {canShowPrices && <th className="px-6 py-3 text-right">Total Línea</th>}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-sm">
                                            {expenseItems.map((it: any, idx: number) => (
                                                <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                                                    <td className="px-6 py-3.5 font-semibold text-gray-900 dark:text-white">{it.description}</td>
                                                    <td className="px-6 py-3.5 text-right font-bold text-gray-800 dark:text-gray-200">{it.quantity}</td>
                                                    {canShowPrices && <td className="px-6 py-3.5 text-right text-gray-600 dark:text-gray-300">{fmtViewDetail(it.unit_price)}</td>}
                                                    {canShowPrices && (
                                                        <td className="px-6 py-3.5 text-right">
                                                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${Number(it.tax_percentage || 0) === 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'}`}>
                                                                {Number(it.tax_percentage || 0) === 0 ? 'Exento (0%)' : `${it.tax_percentage}%`}
                                                            </span>
                                                        </td>
                                                    )}
                                                    {canShowPrices && (
                                                        <td className="px-6 py-3.5 text-center">
                                                            {it.applies_islr ? (
                                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 whitespace-nowrap">
                                                                    {selectedInvoice.provider?.islr_concept
                                                                        ? `ISLR ${Number(selectedInvoice.provider.islr_concept.retention_percentage)}%`
                                                                        : 'Aplica ISLR'}
                                                                </span>
                                                            ) : (
                                                                <span className="text-xs text-gray-400">
                                                                    {it.applies_islr === false ? 'Sin ISLR' : '---'}
                                                                </span>
                                                            )}
                                                        </td>
                                                    )}
                                                    {canShowPrices && <td className="px-6 py-3.5 text-right font-bold text-gray-900 dark:text-white">{fmtViewDetail(it.total)}</td>}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : (
                        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden">
                            <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                                <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-white flex items-center gap-2">
                                    <Package size={16} className="text-primary" />
                                    Detalle de Productos ({selectedInvoice.items?.length || 0})
                                </h3>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs font-semibold text-gray-500 uppercase">
                                        <tr>
                                            <th className="px-6 py-3">SKU</th>
                                            <th className="px-6 py-3">Producto</th>
                                            <th className="px-6 py-3">Almacén</th>
                                            <th className="px-6 py-3 text-right">Cantidad</th>
                                            {canShowPrices && <th className="px-6 py-3 text-right">Costo Unit.</th>}
                                            {canShowPrices && <th className="px-6 py-3 text-right">Neto</th>}
                                            {canShowPrices && <th className="px-6 py-3 text-right">IVA</th>}
                                            {canShowPrices && <th className="px-6 py-3 text-right">Total c/IVA</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-sm">
                                        {(selectedInvoice.items || []).map((it: any) => {
                                            const sub = Number(it.quantity || 0) * Number(it.cost_at_time || 0);
                                            const pct = Number(it.tax_percentage || 0);
                                            const lineIva = sub * (pct / 100);
                                            const lineTotal = sub + lineIva;
                                            return (
                                                <tr key={it.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30">
                                                    <td className="px-6 py-3.5 font-mono text-xs text-gray-500">{it.product_sku || '---'}</td>
                                                    <td className="px-6 py-3.5 font-semibold text-gray-900 dark:text-white">{it.product_name || 'N/A'}</td>
                                                    <td className="px-6 py-3.5 text-gray-500">
                                                        <span className="inline-flex items-center gap-1.5 text-xs">
                                                            <Warehouse size={13} className="text-gray-400" />
                                                            {it.warehouse_name || 'N/A'}
                                                        </span>
                                                    </td>
                                                    <td className="px-6 py-3.5 text-right font-bold text-gray-900 dark:text-white">{it.quantity}</td>
                                                    {canShowPrices && <td className="px-6 py-3.5 text-right text-gray-600 dark:text-gray-300">{fmtViewDetail(Number(it.cost_at_time || 0))}</td>}
                                                    {canShowPrices && <td className="px-6 py-3.5 text-right font-semibold text-gray-800 dark:text-gray-200">{fmtViewDetail(sub)}</td>}
                                                    {canShowPrices && (
                                                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${pct === 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'}`}>
                                                                {pct === 0 ? 'Exento (0%)' : `${pct}%`}
                                                            </span>
                                                        </td>
                                                    )}
                                                    {canShowPrices && <td className="px-6 py-3.5 text-right font-bold text-gray-900 dark:text-white">{fmtViewDetail(lineTotal)}</td>}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    {canShowPrices && (selectedInvoice.items?.length || 0) > 0 && (
                                        <tfoot className="bg-gray-50/80 dark:bg-gray-900/50 border-t-2 border-gray-200 dark:border-gray-700 text-xs">
                                            <tr>
                                                <td colSpan={6} className="px-6 py-2 text-right font-semibold text-gray-600 dark:text-gray-300">
                                                    Subtotal (sin impuestos):
                                                </td>
                                                <td colSpan={2} className="px-6 py-2 text-right font-bold text-gray-900 dark:text-white">
                                                    {fmtViewDetail(detailSubtotal)}
                                                </td>
                                            </tr>
                                            {detailExempt > 0 && (
                                                <tr>
                                                    <td colSpan={6} className="px-6 py-1 text-right text-emerald-700 dark:text-emerald-400">
                                                        Exento IVA (0%):
                                                    </td>
                                                    <td colSpan={2} className="px-6 py-1 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                                                        {fmtViewDetail(detailExempt)}
                                                    </td>
                                                </tr>
                                            )}
                                            {detailTaxable > 0 && (
                                                <tr>
                                                    <td colSpan={6} className="px-6 py-1 text-right text-gray-500 dark:text-gray-400">
                                                        Base Imponible (Sujeto a IVA):
                                                    </td>
                                                    <td colSpan={2} className="px-6 py-1 text-right font-semibold text-gray-700 dark:text-gray-300">
                                                        {fmtViewDetail(detailTaxable)}
                                                    </td>
                                                </tr>
                                            )}
                                            <tr>
                                                <td colSpan={6} className="px-6 py-1.5 text-right font-semibold text-blue-700 dark:text-blue-400">
                                                    IVA:
                                                </td>
                                                <td colSpan={2} className="px-6 py-1.5 text-right font-bold text-blue-700 dark:text-blue-400">
                                                    {fmtViewDetail(detailTax)}
                                                </td>
                                            </tr>
                                            <tr className="border-t border-gray-200 dark:border-gray-700 text-sm">
                                                <td colSpan={6} className="px-6 py-2.5 text-right font-black text-gray-900 dark:text-white uppercase">
                                                    Total {selectedInvoice.document_type || 'Factura'}:
                                                </td>
                                                <td colSpan={2} className={`px-6 py-2.5 text-right font-black ${detailTotalRet > 0 ? 'text-gray-900 dark:text-white text-sm' : 'text-primary text-base'}`}>
                                                    {fmtViewDetail(detailGrossTotal)}
                                                </td>
                                            </tr>
                                            {detailIvaRet > 0 && (
                                                <tr>
                                                    <td colSpan={6} className="px-6 py-1 text-right text-red-600 dark:text-red-400">
                                                        Menos: Retención IVA:
                                                    </td>
                                                    <td colSpan={2} className="px-6 py-1 text-right font-bold text-red-600 dark:text-red-400">
                                                        -{fmtViewDetail(detailIvaRet)}
                                                    </td>
                                                </tr>
                                            )}
                                            {detailIslrRet > 0 && (
                                                <tr>
                                                    <td colSpan={6} className="px-6 py-1 text-right text-red-600 dark:text-red-400">
                                                        Menos: Retención ISLR:
                                                    </td>
                                                    <td colSpan={2} className="px-6 py-1 text-right font-bold text-red-600 dark:text-red-400">
                                                        -{fmtViewDetail(detailIslrRet)}
                                                    </td>
                                                </tr>
                                            )}
                                            {detailTotalRet > 0 && (
                                                <tr className="border-t border-dashed border-gray-300 dark:border-gray-600 text-sm">
                                                    <td colSpan={6} className="px-6 py-2.5 text-right font-black text-gray-900 dark:text-white uppercase">
                                                        Neto a Pagar:
                                                    </td>
                                                    <td colSpan={2} className="px-6 py-2.5 text-right font-black text-primary text-base">
                                                        {fmtViewDetail(invTotal)}
                                                    </td>
                                                </tr>
                                            )}
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                        </div>
                        )}

                        {/* Payment History (for Invoices) */}
                        {!isNote && (
                            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden">
                                <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                                    <h3 className="text-sm font-black uppercase tracking-wider text-gray-800 dark:text-white flex items-center gap-2">
                                        <CreditCard size={16} className="text-primary" />
                                        Pagos y Abonos ({selectedInvoice.payments?.length || 0})
                                    </h3>
                                </div>
                                {(!selectedInvoice.payments || selectedInvoice.payments.length === 0) ? (
                                    <div className="p-8 text-center text-sm text-gray-400">
                                        Aún no hay pagos registrados para esta factura.
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-sm">
                                            <thead className="bg-gray-50 dark:bg-gray-700/50 text-xs font-semibold text-gray-500 uppercase">
                                                <tr>
                                                    <th className="px-6 py-3">Fecha</th>
                                                    <th className="px-6 py-3">Método</th>
                                                    <th className="px-6 py-3">Banco</th>
                                                    <th className="px-6 py-3">Referencia</th>
                                                    <th className="px-6 py-3">Comprobante</th>
                                                    <th className="px-6 py-3 text-right">Monto</th>
                                                    <th className="px-6 py-3 text-right">Acciones</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                                {selectedInvoice.payments.map((pay: any) => (
                                                    <tr key={pay.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-700/20">
                                                        <td className="px-6 py-3.5 font-medium text-gray-900 dark:text-white whitespace-nowrap">{formatDateOnly(pay.payment_date)}</td>
                                                        <td className="px-6 py-3.5 text-gray-600 dark:text-gray-300">{pay.payment_method}</td>
                                                        <td className="px-6 py-3.5 text-gray-500">{pay.bank_name || '---'}</td>
                                                        <td className="px-6 py-3.5">
                                                            <div className="font-mono text-xs text-gray-700 dark:text-gray-300">{pay.reference_number || '---'}</div>
                                                            {pay.observations && <div className="text-[11px] text-gray-400 truncate max-w-[200px]" title={pay.observations}>{pay.observations}</div>}
                                                        </td>
                                                        <td className="px-6 py-3.5">
                                                            {pay.proof_image_url ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPreviewAsset({
                                                                        url: resolveAssetUrl(pay.proof_image_url),
                                                                        title: `Comprobante de Pago · Ref: ${pay.reference_number || pay.id}`
                                                                    })}
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
                                                                >
                                                                    <Eye size={13} />
                                                                    Ver Comprobante
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditPayModal(pay)}
                                                                    className="text-xs font-semibold text-amber-600 hover:underline flex items-center gap-1"
                                                                >
                                                                    <Upload size={12} /> Adjuntar
                                                                </button>
                                                            )}
                                                        </td>
                                                        <td className="px-6 py-3.5 text-right font-bold text-green-600 dark:text-green-400 whitespace-nowrap">
                                                            {(() => {
                                                                if (!canShowPrices) return '***';
                                                                const payCur = (pay.currency || invCur).toUpperCase() === 'VES' ? 'VES' : 'USD';
                                                                const payRate = Number(pay.exchange_rate || 0) || effectiveDetailRate;
                                                                const payConverted = payCur !== currency && payRate > 0;
                                                                return (
                                                                    <div>
                                                                        <div>{formatDocAmount(Number(pay.amount || 0), payCur, payRate)}</div>
                                                                        {payConverted && (
                                                                            <div className="text-[10px] font-mono font-normal text-gray-400">
                                                                                Orig: {formatDocCurrency(Number(pay.amount || 0), payCur)}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}
                                                        </td>
                                                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                                            <div className="inline-flex items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    disabled={voucherLoadingId === pay.id}
                                                                    onClick={() => handleOpenPaymentVoucher(pay, 'view')}
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition-colors disabled:opacity-50"
                                                                    title="Generar e imprimir Comprobante de Pago PDF (con desglose de retención y evidencia bancaria)"
                                                                >
                                                                    {voucherLoadingId === pay.id ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                                                                    Comprobante
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditPayModal(pay)}
                                                                    className="p-1.5 text-gray-400 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                                                                    title="Editar pago o comprobante"
                                                                >
                                                                    <Pencil size={14} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeletePayment(pay.id)}
                                                                    className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                                                                    title="Eliminar pago"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {renderPreviewModal()}
                {renderDeleteModal()}
                {renderPacketModal()}

                {/* Record / Edit Payment Modal (with AI Proof Scanner) */}
                {showPayModal && (
                    <div className="fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4 max-h-[92vh] overflow-y-auto custom-scrollbar">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h4 className="font-bold text-gray-900 dark:text-white">
                                        {editingPaymentId ? 'Editar Pago / Comprobante' : 'Registrar Pago / Abono'}
                                    </h4>
                                    <p className="text-[11px] text-gray-500">
                                        Escanea el capture/PDF bancario con IA o adjúntalo manualmente para la carpeta contable.
                                    </p>
                                </div>
                                <button type="button" onClick={() => { setShowPayModal(false); setEditingPaymentId(null); }} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
                            </div>

                            {/* Payment Liquidation Summary & Provider Bank Info */}
                            <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-gray-500">Total Factura: <strong className="text-gray-900 dark:text-white">{fmtOrigDetail(detailGrossTotal)}</strong></span>
                                    {detailIvaRet > 0 && (
                                        <span className="text-red-600 dark:text-red-400 font-bold">
                                            Ret. IVA{Number(selectedInvoice.iva_retention_percentage || 0) > 0 ? ` (${Number(selectedInvoice.iva_retention_percentage)}%)` : ''}: -{fmtOrigDetail(detailIvaRet)}
                                        </span>
                                    )}
                                    {detailIslrRet > 0 && (
                                        <span className="text-red-600 dark:text-red-400 font-bold">
                                            Ret. ISLR{selectedInvoice.provider?.islr_concept ? ` (${Number(selectedInvoice.provider.islr_concept.retention_percentage)}%)` : ''}: -{fmtOrigDetail(detailIslrRet)}
                                        </span>
                                    )}
                                    <span className="text-primary font-black">
                                        Neto a Depositar: {fmtOrigDetail(invTotal)}
                                    </span>
                                </div>
                                {(selectedInvoice.provider?.bank_name || selectedInvoice.provider?.account_number) && (
                                    <div className="pt-1.5 border-t border-gray-200 dark:border-gray-700 text-[11px] text-gray-600 dark:text-gray-300 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                        <span className="font-bold text-gray-500">Cuenta proveedor:</span>
                                        <span>{selectedInvoice.provider?.bank_name || '---'} {selectedInvoice.provider?.account_type ? `(${selectedInvoice.provider.account_type})` : ''}</span>
                                        {selectedInvoice.provider?.account_number && <span className="font-mono font-bold">{selectedInvoice.provider.account_number}</span>}
                                    </div>
                                )}
                                {!editingPaymentId && detailIvaRet > 0 && (
                                    <div className="pt-1.5 border-t border-purple-200 dark:border-purple-800/60 text-[11px] text-purple-700 dark:text-purple-300 font-semibold flex items-center gap-1.5">
                                        <ShieldCheck size={14} className="shrink-0" />
                                        {selectedInvoice.iva_retention_number
                                            ? `Comprobante Ret. IVA (SENIAT): ${selectedInvoice.iva_retention_number}`
                                            : 'Al guardar este pago se asignará automáticamente el N° correlativo SENIAT de retención IVA.'}
                                    </div>
                                )}
                            </div>

                            {/* Hidden file inputs for AI Scan vs Attach Only */}
                            <input
                                ref={payScanInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={e => { if (e.target.files?.length) handleScanPaymentProof(e.target.files); }}
                            />
                            <input
                                ref={payAttachInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={e => { if (e.target.files?.length) handleAttachPaymentProofOnly(e.target.files); }}
                            />

                            {/* AI Payment Proof Dropzone / Controls */}
                            <div className="p-3.5 rounded-xl border-2 border-dashed border-primary/35 bg-primary/5 dark:bg-primary/10 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-xs font-bold text-gray-800 dark:text-gray-100">
                                        <Sparkles size={16} className="text-primary shrink-0" />
                                        <span>Comprobante de Pago (Transferencia / Pago Móvil / Zelle / POS)</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={payScanning || payUploadingProof}
                                            onClick={() => payScanInputRef.current?.click()}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-sm disabled:opacity-50"
                                        >
                                            {payScanning ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                                            {payScanning ? 'Leyendo...' : 'Escanear con IA'}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={payScanning || payUploadingProof}
                                            onClick={() => payAttachInputRef.current?.click()}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-bold hover:bg-gray-50 disabled:opacity-50"
                                        >
                                            {payUploadingProof ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
                                            Solo Adjuntar
                                        </button>
                                    </div>
                                </div>

                                {payForm.proof_image_url && (
                                    <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs">
                                        <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                            <CheckCircle2 size={14} /> Comprobante almacenado ✓
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setPreviewAsset({
                                                    url: resolveAssetUrl(payForm.proof_image_url),
                                                    title: 'Comprobante de Pago adjunto',
                                                })}
                                                className="text-emerald-700 dark:text-emerald-300 font-bold hover:underline flex items-center gap-1"
                                            >
                                                <Eye size={13} /> Ver
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPayForm(p => ({ ...p, proof_image_url: '' }))}
                                                className="text-red-500 hover:underline font-bold"
                                            >
                                                Quitar
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {payScanMeta && payScanMeta.currency !== invCur && payScanMeta.amount != null && (
                                    <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-900 dark:text-blue-200 flex items-start gap-2">
                                        <AlertCircle size={14} className="shrink-0 mt-0.5 text-blue-600" />
                                        <span>
                                            El comprobante fue leído en <strong>{formatDocCurrency(payScanMeta.amount, payScanMeta.currency)}</strong>, pero la factura está en <strong>{invCur === 'VES' ? 'Bs.' : 'USD ($)'}</strong>. Confirma abajo el monto abonado a esta factura en {invCur === 'VES' ? 'Bs.' : 'USD'}.
                                        </span>
                                    </div>
                                )}
                            </div>

                            <form onSubmit={handleRecordPayment} className="space-y-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400">
                                            Monto ({invCur === 'VES' ? 'Bs.' : '$'}) *
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            required
                                            className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                            value={payForm.amount}
                                            onChange={e => setPayForm({ ...payForm, amount: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400">Fecha de Pago</label>
                                        <input
                                            type="date"
                                            required
                                            className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                            value={payForm.payment_date}
                                            onChange={e => setPayForm({ ...payForm, payment_date: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400">Método</label>
                                        <select
                                            className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                            value={payForm.payment_method}
                                            onChange={e => setPayForm({ ...payForm, payment_method: e.target.value })}
                                        >
                                            {paymentMethods.length > 0
                                                ? paymentMethods.map(pm => <option key={pm.id} value={pm.name}>{pm.name}</option>)
                                                : <>
                                                    <option value="Transferencia">Transferencia</option>
                                                    <option value="Pago Móvil">Pago Móvil</option>
                                                    <option value="Zelle">Zelle</option>
                                                    <option value="Efectivo">Efectivo</option>
                                                    <option value="Tarjeta">Tarjeta</option>
                                                </>}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400">Banco / Plataforma</label>
                                        <input
                                            list="arregui-banks-datalist"
                                            className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                            placeholder="Ej: Banesco, Mercantil, Zelle..."
                                            value={payForm.bank_name}
                                            onChange={e => setPayForm({ ...payForm, bank_name: e.target.value })}
                                        />
                                        <datalist id="arregui-banks-datalist">
                                            {banks.map(b => <option key={b.id} value={b.name} />)}
                                        </datalist>
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400">N° Referencia</label>
                                    <input
                                        className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white"
                                        placeholder="Ej: 00123456"
                                        value={payForm.reference_number}
                                        onChange={e => setPayForm({ ...payForm, reference_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400">Observaciones</label>
                                    <textarea
                                        className="w-full mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white h-16 resize-none"
                                        value={payForm.observations}
                                        onChange={e => setPayForm({ ...payForm, observations: e.target.value })}
                                    />
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => { setShowPayModal(false); setEditingPaymentId(null); }} className="px-4 py-2 text-xs font-bold text-gray-500">Cancelar</button>
                                    <button type="submit" disabled={payLoading || payScanning || payUploadingProof} className="px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-bold rounded-xl flex items-center gap-2 disabled:opacity-50">
                                        {payLoading && <Loader2 size={14} className="animate-spin" />}
                                        {editingPaymentId ? 'Guardar Cambios' : 'Guardar Pago'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // --- MAIN VIEW (TABS: FACTURAS + NOTAS DE ENTREGA) ---
    return (
        <div className="p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Page Title & Top Actions */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
                        <Receipt size={30} className="text-primary" />
                        Gestión de Compras y Gastos
                    </h1>
                    <p className="text-gray-500 dark:text-gray-400">
                        Control centralizado de facturas y consolidación de una o varias Notas de Entrega en Factura con sus soportes.
                    </p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                    {activeTab === 'invoices' && (
                        <button
                            type="button"
                            disabled={batchZipLoading}
                            onClick={handleDownloadBatchZip}
                            className="flex items-center gap-2 px-4 py-2.5 text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm font-bold disabled:opacity-50"
                            title="Descargar ZIP con todos los PDFs unificados (Factura + Comprobantes) y el Libro de Compras CSV"
                        >
                            {batchZipLoading ? <Loader2 size={17} className="animate-spin text-primary" /> : <FolderArchive size={17} className="text-primary" />}
                            Carpeta ZIP
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={exportToCSV}
                        className="flex items-center gap-2 px-4 py-2.5 text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                    >
                        <Download size={18} />
                        Exportar CSV
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setEditingPurchase(null);
                            setShowExpenseForm(true);
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl shadow-md transition-all active:scale-95"
                    >
                        <Briefcase size={17} />
                        Factura Gasto / Servicio
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setEditingPurchase(null);
                            setPurchaseFormInitialType(activeTab === 'delivery_notes' ? 'Nota de Entrega' : 'Factura');
                            setShowPurchaseForm(true);
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-md shadow-green-900/10 transition-all active:scale-95"
                    >
                        <Plus size={18} />
                        {activeTab === 'delivery_notes' ? 'Cargar Nota de Entrega' : 'Cargar Factura Inventario'}
                    </button>
                </div>
            </div>

            {/* Module Sub-Tabs */}
            <div className="flex gap-2 p-1 bg-gray-100 dark:bg-gray-800 rounded-2xl w-fit">
                <button
                    type="button"
                    onClick={() => { setActiveTab('invoices'); setSelectedNoteIds([]); }}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold transition-all ${activeTab === 'invoices'
                        ? 'bg-white dark:bg-gray-700 text-primary shadow-sm'
                        : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                        }`}
                >
                    <Receipt size={18} />
                    <span>Facturas</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-gray-100 dark:bg-gray-600 text-gray-600 dark:text-gray-200">
                        {allInvoices.length}
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('delivery_notes')}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold transition-all ${activeTab === 'delivery_notes'
                        ? 'bg-white dark:bg-gray-700 text-primary shadow-sm'
                        : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                        }`}
                >
                    <ClipboardCheck size={18} />
                    <span>Notas de Entrega</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${pendingNotes.length > 0
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-gray-100 dark:bg-gray-600 text-gray-600 dark:text-gray-200'
                        }`}>
                        {pendingNotes.length} pend.
                    </span>
                </button>
            </div>

            {/* KPI Summary Cards */}
            {activeTab === 'invoices' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <KpiCard
                        title="Total Facturas"
                        value={searchedInvoices.length.toString()}
                        icon={<FileText size={24} className="text-indigo-500" />}
                        bg="bg-indigo-50 dark:bg-indigo-900/15"
                    />
                    <KpiCard
                        title="Total Facturado"
                        value={kpiFacturado.primary}
                        secondaryValue={kpiFacturado.secondary}
                        icon={<DollarSign size={24} className="text-blue-500" />}
                        bg="bg-blue-50 dark:bg-blue-900/15"
                    />
                    <KpiCard
                        title="Total Pagado"
                        value={kpiPagado.primary}
                        secondaryValue={kpiPagado.secondary}
                        icon={<CheckCircle2 size={24} className="text-green-500" />}
                        bg="bg-green-50 dark:bg-green-900/15"
                        color="text-green-600 dark:text-green-400"
                    />
                    <KpiCard
                        title="Por Pagar"
                        value={kpiPorPagar.primary}
                        secondaryValue={kpiPorPagar.secondary}
                        icon={<AlertCircle size={24} className="text-red-500" />}
                        bg="bg-red-50 dark:bg-red-900/15"
                        color="text-red-600 dark:text-red-400"
                        active={onlyUnpaid}
                        onClick={() => setOnlyUnpaid(prev => !prev)}
                    />
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <KpiCard
                        title="Total Notas de Entrega"
                        value={searchedNotes.length.toString()}
                        icon={<ClipboardCheck size={24} className="text-indigo-500" />}
                        bg="bg-indigo-50 dark:bg-indigo-900/15"
                    />
                    <KpiCard
                        title="Pendientes de Facturar"
                        value={pendingNotes.length.toString()}
                        icon={<AlertCircle size={24} className="text-amber-500" />}
                        bg="bg-amber-50 dark:bg-amber-900/15"
                        color="text-amber-600 dark:text-amber-400"
                    />
                    <KpiCard
                        title="Ya Facturadas"
                        value={invoicedNotes.length.toString()}
                        icon={<CheckCircle2 size={24} className="text-green-500" />}
                        bg="bg-green-50 dark:bg-green-900/15"
                        color="text-green-600 dark:text-green-400"
                    />
                    <KpiCard
                        title="Monto Pend. Facturar"
                        value={kpiPendingNotesAmount.primary}
                        secondaryValue={kpiPendingNotesAmount.secondary}
                        icon={<DollarSign size={24} className="text-blue-500" />}
                        bg="bg-blue-50 dark:bg-blue-900/15"
                    />
                </div>
            )}

            {/* Search & Filter Toolbar */}
            <div className="space-y-4">
                <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    <div className="relative flex-1 max-w-lg">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder={activeTab === 'invoices'
                                ? 'Buscar por N° Factura, N° Control o Proveedor...'
                                : 'Buscar por N° Nota o Proveedor...'}
                            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setShowFilters(prev => !prev)}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition-all ${showFilters || activeFilterCount > 0
                                ? 'bg-primary/10 border-primary text-primary'
                                : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                                }`}
                        >
                            <SlidersHorizontal size={17} />
                            <span>Filtrar</span>
                            {activeFilterCount > 0 && (
                                <span className="ml-0.5 px-2 py-0.5 text-[11px] font-black rounded-full bg-primary text-white">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>
                        {(activeFilterCount > 0 || onlyUnpaid) && (
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-gray-500 hover:text-red-500 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl transition-colors"
                            >
                                <RotateCcw size={15} />
                                Limpiar
                            </button>
                        )}
                    </div>
                </div>

                {/* Expandable Filter Panel */}
                {showFilters && (
                    <form
                        onSubmit={handleApplyFilters}
                        className="bg-white dark:bg-gray-800 p-5 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 animate-in fade-in slide-in-from-top-2 duration-200"
                    >
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <Calendar size={18} className="text-primary" />
                                <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                                    Filtros de {activeTab === 'invoices' ? 'Facturas' : 'Notas de Entrega'}
                                </h4>
                            </div>
                            <button type="button" onClick={() => setShowFilters(false)} className="p-1 text-gray-400 hover:text-gray-600">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
                            <div className="space-y-1.5 lg:col-span-2">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Proveedor</label>
                                <select
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                    value={providerFilter}
                                    onChange={e => setProviderFilter(e.target.value)}
                                >
                                    <option value="">Todos los proveedores</option>
                                    {providers.map(p => <option key={p.id} value={p.id.toString()}>{p.name}</option>)}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Estado</label>
                                {activeTab === 'invoices' ? (
                                    <select
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={statusFilter}
                                        onChange={e => setStatusFilter(e.target.value)}
                                    >
                                        <option value="">Todos</option>
                                        <option value="Pendiente">Pendiente</option>
                                        <option value="Parcial">Parcial</option>
                                        <option value="Pagado">Pagado</option>
                                    </select>
                                ) : (
                                    <select
                                        className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                        value={noteStatusFilter}
                                        onChange={e => setNoteStatusFilter(e.target.value)}
                                    >
                                        <option value="">Todos</option>
                                        <option value="Pendiente de Facturar">Pendiente de Facturar</option>
                                        <option value="Facturada">Facturada</option>
                                    </select>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Desde</label>
                                <input
                                    type="date"
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                    value={startDate}
                                    onChange={e => setStartDate(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase">Hasta</label>
                                <input
                                    type="date"
                                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                    value={endDate}
                                    onChange={e => setEndDate(e.target.value)}
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="submit"
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-sm transition-all active:scale-95"
                                >
                                    <Search size={16} />
                                    Consultar
                                </button>
                            </div>
                        </div>
                    </form>
                )}
            </div>

            {/* Selection Action Bar for Delivery Notes */}
            {activeTab === 'delivery_notes' && selectedNoteIds.length > 0 && (
                <div className="bg-primary/10 dark:bg-primary/20 border-2 border-primary rounded-2xl px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center gap-3 text-sm">
                        <span className="w-8 h-8 rounded-full bg-primary text-white font-black flex items-center justify-center">
                            {selectedNoteIds.length}
                        </span>
                        <div>
                            <div className="font-bold text-gray-900 dark:text-white">
                                {selectedNoteIds.length} Nota{selectedNoteIds.length === 1 ? '' : 's'} de Entrega seleccionada{selectedNoteIds.length === 1 ? '' : 's'}
                            </div>
                            <div className="text-xs text-gray-600 dark:text-gray-300">
                                Proveedor: <strong>{selectedNotesObjects[0]?.provider?.name}</strong> · Subtotal notas:{' '}
                                <strong>{selectedNotesRefDisplay}</strong>
                                {selectedNotesCurrency !== currency && (
                                    <span className="text-gray-500">
                                        {' '}(Orig: {formatDocCurrency(selectedNotesTotal, selectedNotesCurrency)})
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setSelectedNoteIds([])}
                            className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-gray-300 hover:text-gray-900"
                        >
                            Cancelar selección
                        </button>
                        <button
                            type="button"
                            onClick={() => openConsolidateModalForNotes(selectedNoteIds)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-md transition-all active:scale-95"
                        >
                            <ArrowRightLeft size={16} />
                            Convertir en Factura ({selectedNoteIds.length})
                        </button>
                    </div>
                </div>
            )}

            {/* Main Table */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                        <h3 className="text-base font-bold text-gray-900 dark:text-white">
                            {activeTab === 'invoices'
                                ? `Listado de Facturas (${displayedInvoices.length})`
                                : `Listado de Notas de Entrega (${searchedNotes.length})`}
                        </h3>
                        {activeTab === 'invoices' && onlyUnpaid && (
                            <button
                                type="button"
                                onClick={() => setOnlyUnpaid(false)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                            >
                                Solo Por Pagar <X size={12} />
                            </button>
                        )}
                    </div>
                    {activeTab === 'invoices' && (
                        <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-gray-700/60 p-1 rounded-xl text-xs font-bold">
                            {(['all', 'Inventario', 'Gasto / Servicio'] as const).map(opt => (
                                <button
                                    key={opt}
                                    type="button"
                                    onClick={() => setOriginFilter(opt)}
                                    className={`px-3 py-1 rounded-lg transition-all ${originFilter === opt
                                        ? 'bg-white dark:bg-gray-800 text-primary shadow-sm'
                                        : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                                        }`}
                                >
                                    {opt === 'all' ? 'Todas' : opt}
                                </button>
                            ))}
                        </div>
                    )}
                    {activeTab === 'delivery_notes' && pendingNotes.length > 0 && (
                        <span className="text-xs text-gray-500">
                            Marca una o varias notas pendientes del mismo proveedor para consolidarlas en 1 factura.
                        </span>
                    )}
                </div>

                {loading || detailLoading ? (
                    <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={40} /></div>
                ) : activeTab === 'invoices' ? (
                    displayedInvoices.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-24 text-gray-400 space-y-3">
                            <Receipt size={60} strokeWidth={1.5} />
                            <p className="text-lg font-medium">No se encontraron facturas</p>
                            <p className="text-xs text-gray-400">Carga una factura en Inventario o convierte Notas de Entrega pendientes.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 dark:bg-gray-700/50">
                                    <tr>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Fecha</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Factura</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Proveedor</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-center">Ítems / Soportes</th>
                                        {canShowPrices && <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Total</th>}
                                        {canShowPrices && <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Pagado</th>}
                                        {canShowPrices && <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Por Pagar</th>}
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Estado</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {displayedInvoices.map(p => {
                                        const total = Number(p.total_amount || 0);
                                        const paid = Number(p.amount_paid || 0);
                                        const due = Math.max(0, total - paid);
                                        const pCur = (p.currency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD';
                                        const pRate = Number(p.exchange_rate || 0) || exchangeRate;
                                        const isRowConverted = pCur !== currency && pRate > 0;
                                        const notesCount = p.linked_delivery_notes?.length || 0;
                                        const isExpenseRow = p.purchase_type === 'Gasto / Servicio';
                                        const lineCount = isExpenseRow ? (p.expense_items?.length ?? 0) : (p.items?.length ?? 0);
                                        return (
                                            <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                                                    {formatDateOnly(p.invoice_date)}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="font-mono font-bold text-sm text-gray-900 dark:text-white">
                                                            {p.invoice_number}
                                                        </span>
                                                        {p.invoice_image_url && (
                                                            <span title="Tiene respaldo adjunto" className="text-indigo-500">
                                                                <ImageIcon size={14} />
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isExpenseRow
                                                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                                                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400'
                                                            }`}>
                                                            {isExpenseRow ? (p.expense_category || 'Gasto / Servicio') : 'Inventario'}
                                                        </span>
                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${p.currency === 'VES'
                                                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                                            : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                                            }`}>
                                                            {p.currency === 'VES' ? 'Bs.' : 'USD'}
                                                        </span>
                                                        {p.control_number && (
                                                            <span className="text-[11px] text-gray-500">Ctrl: {p.control_number}</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="font-semibold text-sm text-gray-900 dark:text-white">{p.provider?.name || 'N/A'}</div>
                                                    {p.provider?.ruc && <div className="text-[11px] font-mono text-gray-500">{p.provider.ruc}</div>}
                                                </td>
                                                <td className="px-6 py-4 text-center">
                                                    <div className="flex flex-col items-center gap-1">
                                                        <span className="px-2.5 py-0.5 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs font-bold text-gray-700 dark:text-gray-300">
                                                            {lineCount} {isExpenseRow ? 'concepto' : 'ítem'}{lineCount === 1 ? '' : 's'}
                                                        </span>
                                                        {notesCount > 0 && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                                                <Paperclip size={10} /> {notesCount} nota{notesCount === 1 ? '' : 's'}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                {canShowPrices && (
                                                    <td className="px-6 py-4 text-right whitespace-nowrap">
                                                        <div className="font-bold text-sm text-gray-900 dark:text-white">{formatDocAmount(total, pCur, pRate)}</div>
                                                        {isRowConverted && (
                                                            <div className="text-[10px] font-mono text-gray-400">
                                                                Orig: {formatDocCurrency(total, pCur)}
                                                            </div>
                                                        )}
                                                        {(Number(p.subtotal_exempt || 0) > 0 || Number(p.subtotal_taxable || 0) > 0 || Number(p.tax_amount || 0) > 0) && (
                                                            <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                                                                Sub: {formatDocAmount(Number(p.subtotal_exempt || 0) + Number(p.subtotal_taxable || 0), pCur, pRate)}
                                                                {' · '}IVA: {formatDocAmount(Number(p.tax_amount || 0), pCur, pRate)}
                                                            </div>
                                                        )}
                                                    </td>
                                                )}
                                                {canShowPrices && (
                                                    <td className="px-6 py-4 text-right text-sm font-semibold text-green-600 dark:text-green-400 whitespace-nowrap">
                                                        <div>{formatDocAmount(paid, pCur, pRate)}</div>
                                                        {isRowConverted && paid > 0 && (
                                                            <div className="text-[10px] font-mono font-normal text-gray-400">
                                                                Orig: {formatDocCurrency(paid, pCur)}
                                                            </div>
                                                        )}
                                                    </td>
                                                )}
                                                {canShowPrices && (
                                                    <td className={`px-6 py-4 text-right text-sm font-bold whitespace-nowrap ${due > 0.009 ? 'text-red-600 dark:text-red-400' : 'text-gray-400'}`}>
                                                        <div>{formatDocAmount(due, pCur, pRate)}</div>
                                                        {isRowConverted && due > 0.009 && (
                                                            <div className="text-[10px] font-mono font-normal text-gray-400">
                                                                Orig: {formatDocCurrency(due, pCur)}
                                                            </div>
                                                        )}
                                                    </td>
                                                )}
                                                <td className="px-6 py-4">
                                                    <div className="flex flex-col items-start gap-1.5">
                                                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${getStatusBadge(p.payment_status)}`}>
                                                            {p.payment_status || 'Pendiente'}
                                                        </span>
                                                        {/* Semáforo de Expediente Contable */}
                                                        {(() => {
                                                            const hasInvImg = Boolean(p.invoice_image_url);
                                                            const hasPayProof = (p.payments || []).some((pay: any) => Boolean(pay.proof_image_url));
                                                            const hasPayments = (p.payments || []).length > 0;
                                                            const needsRet = Number(p.islr_retention || 0) > 0 || Number(p.iva_retention || 0) > 0;
                                                            const hasRetReady = Boolean(p.iva_retention_number) || hasPayments;
                                                            return (
                                                                <div className="flex items-center gap-1" title="Semáforo de expediente para carpeta contable">
                                                                    <span
                                                                        title={hasInvImg ? 'Factura adjunta ✓' : 'Falta adjuntar imagen/PDF de factura'}
                                                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${hasInvImg
                                                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                                                                            : 'bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500'
                                                                            }`}
                                                                    >
                                                                        <FileText size={10} /> Fact.
                                                                    </span>
                                                                    <span
                                                                        title={hasPayProof ? 'Comprobante de pago adjunto ✓' : hasPayments ? 'Pagada sin comprobante adjunto' : 'Sin pago registrado'}
                                                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${hasPayProof
                                                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                                                                            : hasPayments
                                                                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                                                                                : 'bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500'
                                                                            }`}
                                                                    >
                                                                        <Receipt size={10} /> Comp.
                                                                    </span>
                                                                    {needsRet && (
                                                                        <span
                                                                            title={hasRetReady ? 'Comprobante de retención oficial disponible ✓' : 'Retención pendiente de registro de pago'}
                                                                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${hasRetReady
                                                                                ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300'
                                                                                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                                                                                }`}
                                                                        >
                                                                            <ShieldCheck size={10} /> Ret.
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => openInvoiceDetail(p.id)}
                                                            className="inline-flex items-center gap-1 text-primary hover:underline text-xs font-bold px-2 py-1"
                                                        >
                                                            <Eye size={14} />
                                                            Detalle
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenEditPurchase(p)}
                                                            className="p-1.5 text-gray-400 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                                                            title="Editar factura"
                                                        >
                                                            <Pencil size={14} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRequestDeletePurchase(p.id)}
                                                            className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                                                            title="Eliminar factura"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )
                ) : (
                    searchedNotes.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-24 text-gray-400 space-y-3">
                            <ClipboardCheck size={60} strokeWidth={1.5} />
                            <p className="text-lg font-medium">No se encontraron Notas de Entrega</p>
                            <p className="text-xs text-gray-400">Carga una Nota de Entrega desde Inventario o con el botón superior.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 dark:bg-gray-700/50">
                                    <tr>
                                        <th className="px-4 py-4 w-10 text-center">Sel.</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Fecha</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">N° Nota</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Proveedor</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-center">Ítems</th>
                                        {canShowPrices && <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Total Nota</th>}
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Estado</th>
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                    {searchedNotes.map(n => {
                                        const pending = isPendingNote(n);
                                        const checked = selectedNoteIds.includes(n.id);
                                        return (
                                            <tr
                                                key={n.id}
                                                className={`transition-colors ${checked
                                                    ? 'bg-primary/5 dark:bg-primary/10'
                                                    : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'
                                                    }`}
                                            >
                                                <td className="px-4 py-4 text-center">
                                                    <input
                                                        type="checkbox"
                                                        disabled={!pending}
                                                        checked={checked}
                                                        onChange={() => toggleSelectNote(n)}
                                                        className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                                        title={pending ? 'Seleccionar para convertir en factura' : 'Ya fue facturada'}
                                                    />
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                                                    {formatDateOnly(n.invoice_date)}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono font-bold text-sm text-gray-900 dark:text-white">{n.invoice_number}</span>
                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${n.currency === 'VES'
                                                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                                                            : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                                            }`}>
                                                            {n.currency === 'VES' ? 'Bs.' : 'USD'}
                                                        </span>
                                                        {n.invoice_image_url && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPreviewAsset({ url: resolveAssetUrl(n.invoice_image_url), title: `Soporte Nota #${n.invoice_number}` })}
                                                                className="text-indigo-500 hover:text-indigo-700"
                                                                title="Ver PDF/imagen soporte"
                                                            >
                                                                <ImageIcon size={14} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="font-semibold text-sm text-gray-900 dark:text-white">{n.provider?.name || 'N/A'}</div>
                                                    {n.provider?.ruc && <div className="text-[11px] font-mono text-gray-500">{n.provider.ruc}</div>}
                                                </td>
                                                <td className="px-6 py-4 text-center">
                                                    <span className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 text-xs font-bold text-gray-700 dark:text-gray-300">
                                                        {n.items?.length ?? 0}
                                                    </span>
                                                </td>
                                                {canShowPrices && (() => {
                                                    const nCur = (n.currency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD';
                                                    const nRate = Number(n.exchange_rate || 0) || exchangeRate;
                                                    const isNoteConverted = nCur !== currency && nRate > 0;
                                                    return (
                                                        <td className="px-6 py-4 text-right font-bold text-sm text-gray-900 dark:text-white whitespace-nowrap">
                                                            <div>{formatDocAmount(Number(n.total_amount || 0), nCur, nRate)}</div>
                                                            {isNoteConverted && (
                                                                <div className="text-[10px] font-mono font-normal text-gray-400">
                                                                    Orig: {formatDocCurrency(Number(n.total_amount || 0), nCur)}
                                                                </div>
                                                            )}
                                                        </td>
                                                    );
                                                })()}
                                                <td className="px-6 py-4">
                                                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${getStatusBadge(pending ? 'Pendiente de Facturar' : 'Facturada')}`}>
                                                        {pending ? 'Pendiente de Facturar' : 'Facturada'}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-3">
                                                        {pending && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openConsolidateModalForNotes([n.id])}
                                                                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors"
                                                            >
                                                                Facturar
                                                            </button>
                                                        )}
                                                        {!pending && n.parent_invoice_id && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openInvoiceDetail(n.parent_invoice_id)}
                                                                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                                            >
                                                                Ver Factura
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => openInvoiceDetail(n.id)}
                                                            className="inline-flex items-center gap-1 text-gray-600 dark:text-gray-300 hover:text-primary text-xs font-bold"
                                                        >
                                                            <Eye size={14} />
                                                            Detalle
                                                        </button>
                                                        {pending && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenEditPurchase(n)}
                                                                    className="p-1.5 text-gray-400 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                                                                    title="Editar nota de entrega"
                                                                >
                                                                    <Pencil size={14} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRequestDeletePurchase(n.id)}
                                                                    className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                                                                    title="Eliminar nota de entrega y revertir stock"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )
                )}
            </div>

            {renderPreviewModal()}
            {renderDeleteModal()}
        </div>
    );
}

function KpiCard({
    title,
    value,
    secondaryValue,
    icon,
    bg,
    color,
    active,
    onClick
}: {
    title: string;
    value: string;
    secondaryValue?: string;
    icon: React.ReactNode;
    bg: string;
    color?: string;
    active?: boolean;
    onClick?: () => void;
}) {
    return (
        <div
            onClick={onClick}
            className={`bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-4 transition-all hover:shadow-md ${onClick ? 'cursor-pointer select-none' : ''} ${active ? 'ring-2 ring-red-500 border-red-300 dark:border-red-700' : ''}`}
        >
            <div className="flex items-center justify-between">
                <div className={`w-12 h-12 rounded-xl ${bg} flex items-center justify-center`}>
                    {icon}
                </div>
                {onClick && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                        {active ? 'Activo' : 'Filtrar'}
                    </span>
                )}
            </div>
            <div>
                <div className="text-sm font-medium text-gray-500 dark:text-gray-400">{title}</div>
                <div className={`text-2xl font-bold tracking-tight ${color || 'text-gray-900 dark:text-white'}`}>{value}</div>
                {secondaryValue && (
                    <div className={`text-sm font-bold tracking-tight mt-0.5 ${color || 'text-blue-600 dark:text-blue-400'}`}>
                        {secondaryValue}
                    </div>
                )}
            </div>
        </div>
    );
}
