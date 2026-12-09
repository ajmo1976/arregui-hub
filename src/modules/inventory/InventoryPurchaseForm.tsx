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
    Package,
    Sparkles,
    Upload,
    Eye,
    AlertTriangle,
    CheckCircle2,
    RefreshCw,
    Layers,
    DollarSign,
    PlusCircle,
    Paperclip,
    ArrowLeft
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';
import ProductSearchSelect from '../../components/ProductSearchSelect';
import BulkProductManager, { normalizeProductName, getUnmatchedGroupKey } from './BulkProductManager';

interface Props {
    onClose: () => void;
    onSuccess: (savedPurchase?: any) => void;
    initialDocumentType?: 'Factura' | 'Nota de Entrega';
    editPurchase?: any;
}

type MatchConfidence = 'exact' | 'high' | 'medium' | 'unmatched' | 'manual';

interface PurchaseItem {
    id: string;
    product_id: string;
    warehouse_id: string;
    quantity: number;
    cost_price: number;
    tax_percentage: number;
    lot_number?: string;
    expiration_date?: string;
    product_name?: string;
    unit_name?: string;
    // AI scan metadata
    provider_code?: string | null;
    raw_description?: string | null;
    section_category?: string | null;
    delivery_date?: string | null;
    raw_uom?: string | null;
    units_per_pack?: number;
    base_quantity?: number;
    base_cost_price?: number;
    pack_expanded?: boolean;
    pack_factor?: number;
    match_confidence?: MatchConfidence;
    match_reason?: string | null;
    item_warning?: string | null;
}

interface ParsedMeta {
    currency: 'USD' | 'VES';
    convertedToUsd: boolean;
    exchangeRate: number;
    providerName: string | null;
    providerRuc: string | null;
    providerAddress: string | null;
    providerConfidence: string;
    extractedSubtotal: number | null;
    extractedExempt: number | null;
    extractedTaxable: number | null;
    extractedTax: number | null;
    extractedTotal: number | null;
    invoiceImageUrl: string | null;
    totalPdfPages: number | null;
    parsedPageRange: string | null;
    warnings: string[];
}

export default function InventoryPurchaseForm({ onClose, onSuccess, initialDocumentType = 'Factura', editPurchase }: Props) {
    const isEditMode = Boolean(editPurchase?.id);
    const isConsolidatedEdit = isEditMode && (editPurchase?.linked_delivery_notes?.length || 0) > 0;
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const attachOnlyInputRef = useRef<HTMLInputElement | null>(null);

    const [loading, setLoading] = useState(false);
    const [parsing, setParsing] = useState(false);
    const [uploadingAttachment, setUploadingAttachment] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [pdfPageFrom, setPdfPageFrom] = useState('');
    const [pdfPageTo, setPdfPageTo] = useState('');

    const [providers, setProviders] = useState<any[]>([]);
    const [warehouses, setWarehouses] = useState<any[]>([]);
    const [allProducts, setAllProducts] = useState<any[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [units, setUnits] = useState<any[]>([]);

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
        document_type: (editPurchase?.document_type || initialDocumentType) as 'Factura' | 'Nota de Entrega',
        provider_id: editPurchase?.provider_id ? String(editPurchase.provider_id) : '',
        currency: editPurchase?.currency || 'USD',
        exchange_rate: (editPurchase?.exchange_rate ?? null) as number | null,
        islr_retention: Number(editPurchase?.islr_retention || 0),
        iva_retention: Number(editPurchase?.iva_retention || 0),
        iva_retention_percentage: Number(editPurchase?.iva_retention_percentage || 0),
        invoice_image_url: (editPurchase?.invoice_image_url || null) as string | null,
        notes: editPurchase?.notes || '',
    });

    const [items, setItems] = useState<PurchaseItem[]>(() => {
        if (!editPurchase?.items?.length) return [];
        return editPurchase.items.map((it: any) => ({
            id: Math.random().toString(36).slice(2, 11),
            product_id: it.product_id ? String(it.product_id) : '',
            warehouse_id: it.warehouse_id ? String(it.warehouse_id) : '',
            quantity: Number(it.quantity || 0),
            cost_price: Number(it.cost_at_time || 0),
            tax_percentage: Number(it.tax_percentage ?? 16),
            lot_number: it.lot_number || '',
            expiration_date: it.expiration_date ? String(it.expiration_date).split('T')[0] : '',
            product_name: it.product_name || undefined,
            match_confidence: 'manual' as MatchConfidence,
        }));
    });
    const [parsedMeta, setParsedMeta] = useState<ParsedMeta | null>(null);
    const [previewUrls, setPreviewUrls] = useState<{ url: string; name: string; isPdf: boolean; isRemote?: boolean }[]>(() => {
        if (!editPurchase?.invoice_image_url) return [];
        const full = editPurchase.invoice_image_url.startsWith('http')
            ? editPurchase.invoice_image_url
            : `${BACKEND_URL}${editPurchase.invoice_image_url.startsWith('/') ? '' : '/'}${editPurchase.invoice_image_url}`;
        return [{
            url: full,
            name: `Respaldo ${editPurchase.document_type || 'Factura'} #${editPurchase.invoice_number}`,
            isPdf: full.split('?')[0].toLowerCase().endsWith('.pdf'),
            isRemote: true,
        }];
    });
    const [showImagePreview, setShowImagePreview] = useState(false);
    // Fiscal regime & automatic retention flags
    const [isSpecialTaxpayer, setIsSpecialTaxpayer] = useState<boolean>(true);
    const [autoIvaRetention, setAutoIvaRetention] = useState<boolean>(!isEditMode);
    const [autoIslrRetention, setAutoIslrRetention] = useState<boolean>(!isEditMode);

    // Quick-create provider state
    const [showQuickProvider, setShowQuickProvider] = useState(false);
    const [quickProviderSaving, setQuickProviderSaving] = useState(false);
    const [quickProviderForm, setQuickProviderForm] = useState({ name: '', ruc: '', phone: '', address: '' });

    // Quick-create product state (for an unmatched invoice line)
    const [showBulkManager, setShowBulkManager] = useState(false);
    const [quickProductRowId, setQuickProductRowId] = useState<string | null>(null);
    const [quickProductSaving, setQuickProductSaving] = useState(false);
    const [quickProductForm, setQuickProductForm] = useState({
        sku: '',
        name: '',
        cost_price: 0,
        category_id: '',
        unit_id: '',
        main_warehouse_id: '',
        min_stock: 5,
        critical_stock: 2,
        is_tax_exempt: false,
    });

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [provRes, whRes, prodRes, catRes, unitRes, retRes] = await Promise.all([
                    inventoryApi.getProviders(),
                    inventoryApi.getWarehouses(),
                    inventoryApi.getProducts(),
                    inventoryApi.getCategories(),
                    inventoryApi.getUnits(),
                    inventoryApi.getRetentionConfig().catch(() => ({ data: { is_special_taxpayer: true } })),
                ]);
                setProviders(provRes.data);
                setWarehouses(whRes.data);
                setAllProducts(prodRes.data);
                setCategories(catRes.data);
                setUnits(unitRes.data);
                setIsSpecialTaxpayer(retRes.data?.is_special_taxpayer !== false);
            } catch (err) {
                console.error(err);
            }
        };
        fetchData();
    }, []);

    useEffect(() => {
        return () => {
            previewUrls.forEach(p => {
                if (!p.isRemote) URL.revokeObjectURL(p.url);
            });
        };
    }, [previewUrls]);

    const handleAttachOnlyFiles = async (fileList: FileList | File[]) => {
        const selectedFiles = Array.from(fileList).slice(0, 8);
        if (selectedFiles.length === 0) return;

        const fd = new FormData();
        selectedFiles.forEach(f => fd.append('files', f));
        fd.append('prefix', 'uploads/purchases');

        setUploadingAttachment(true);
        try {
            const res = await inventoryApi.uploadStandaloneAttachment(fd);
            const savedUrl: string = res.data.url;
            setFormData(prev => ({ ...prev, invoice_image_url: savedUrl }));
            previewUrls.forEach(p => { if (!p.isRemote) URL.revokeObjectURL(p.url); });
            const fullUrl = resolveUrl(savedUrl);
            setPreviewUrls([{
                url: fullUrl,
                name: selectedFiles.length > 1 ? `Documento adjunto (${selectedFiles.length} págs.)` : selectedFiles[0].name,
                isPdf: fullUrl.split('?')[0].toLowerCase().endsWith('.pdf'),
                isRemote: true,
            }]);
            toast.success(
                selectedFiles.length > 1
                    ? `${selectedFiles.length} páginas guardadas en un PDF adjunto.`
                    : 'Imagen / PDF adjuntado y almacenado correctamente.'
            );
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir archivo adjunto');
        } finally {
            setUploadingAttachment(false);
            if (attachOnlyInputRef.current) attachOnlyInputRef.current.value = '';
        }
    };

    const handleInvoiceFiles = async (fileList: FileList | File[]) => {
        const selectedFiles = Array.from(fileList).slice(0, 5);
        if (selectedFiles.length === 0) return;

        // Prepare local previews
        previewUrls.forEach(p => URL.revokeObjectURL(p.url));
        const nextPreviews = selectedFiles.map(f => ({
            url: URL.createObjectURL(f),
            name: f.name,
            isPdf: f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
        }));
        setPreviewUrls(nextPreviews);

        const payload = new FormData();
        selectedFiles.forEach(f => payload.append('files', f));
        if (pdfPageFrom.trim()) payload.append('page_from', pdfPageFrom.trim());
        if (pdfPageTo.trim()) payload.append('page_to', pdfPageTo.trim());

        setParsing(true);
        try {
            const res = await inventoryApi.parseInvoice(payload);
            const data = res.data;

            const defaultWh = warehouses[0]?.id?.toString() || '';
            const detectedRate = data.detected_exchange_rate || data.bcv_exchange_rate || 0;

            if (data.matched_provider_id) {
                setAutoIvaRetention(true);
                setAutoIslrRetention(true);
            }
            setFormData(prev => ({
                ...prev,
                document_type: data.document_type || prev.document_type,
                invoice_date: data.invoice_date || prev.invoice_date,
                invoice_number: data.invoice_number || prev.invoice_number,
                control_number: data.control_number || prev.control_number,
                provider_id: data.matched_provider_id ? data.matched_provider_id.toString() : prev.provider_id,
                currency: data.currency || 'USD',
                exchange_rate: detectedRate || null,
                invoice_image_url: data.invoice_image_url || null,
            }));

            setParsedMeta({
                currency: data.currency === 'VES' ? 'VES' : 'USD',
                convertedToUsd: false,
                exchangeRate: detectedRate,
                providerName: data.provider_name || null,
                providerRuc: data.provider_ruc || null,
                providerAddress: data.provider_address || null,
                providerConfidence: data.provider_match_confidence || 'unmatched',
                extractedSubtotal: data.extracted_subtotal ?? null,
                extractedExempt: data.extracted_exempt ?? null,
                extractedTaxable: data.extracted_taxable ?? null,
                extractedTax: data.extracted_tax ?? null,
                extractedTotal: data.extracted_total ?? null,
                invoiceImageUrl: data.invoice_image_url || null,
                totalPdfPages: data.total_pdf_pages ?? null,
                parsedPageRange: data.parsed_page_range ?? null,
                warnings: data.warnings || [],
            });

            if (data.items && data.items.length > 0) {
                const mappedItems: PurchaseItem[] = data.items.map((it: any) => {
                    const packFactor = Number(it.suggested_pack_factor || 1);
                    const unitsPerPack = Number(it.units_per_pack || 1);
                    const baseQty = Number(it.quantity || 0);
                    const baseCost = Number(it.unit_cost || 0);
                    const expanded = packFactor > 1 && unitsPerPack > 1;

                    return {
                        id: Math.random().toString(36).slice(2, 11),
                        product_id: it.matched_product_id ? it.matched_product_id.toString() : '',
                        warehouse_id: defaultWh,
                        quantity: expanded ? Number((baseQty * packFactor).toFixed(4)) : baseQty,
                        cost_price: expanded ? Number((baseCost / packFactor).toFixed(4)) : baseCost,
                        tax_percentage: Number(it.tax_percentage ?? (it.is_exempt ? 0 : 16)),
                        lot_number: '',
                        expiration_date: '',
                        product_name: it.matched_product_name || undefined,
                        provider_code: it.provider_code || null,
                        raw_description: it.raw_description || null,
                        section_category: it.section_category || null,
                        delivery_date: it.delivery_date || null,
                        raw_uom: it.raw_uom || null,
                        units_per_pack: unitsPerPack,
                        base_quantity: baseQty,
                        base_cost_price: baseCost,
                        pack_expanded: expanded,
                        pack_factor: expanded ? packFactor : 1,
                        match_confidence: (it.match_confidence || 'unmatched') as MatchConfidence,
                        match_reason: it.match_reason || null,
                        item_warning: it.warning || null,
                    };
                });
                setItems(mappedItems);
                const matchedCount = mappedItems.filter(i => i.product_id).length;
                toast.success(`Factura analizada: ${mappedItems.length} líneas detectadas (${matchedCount} vinculadas automáticamente).`);
            } else {
                toast.warning('No se detectaron líneas de productos legibles en la imagen. Puedes agregarlas manualmente.');
            }
        } catch (err: any) {
            const msg = err?.response?.data?.detail || 'Error al analizar la factura con IA';
            toast.error(msg);
        } finally {
            setParsing(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleConvertVesToUsd = () => {
        if (!parsedMeta || parsedMeta.currency !== 'VES') return;
        const rate = parsedMeta.exchangeRate;
        if (!rate || rate <= 0) {
            toast.error('Ingresa una tasa de cambio válida para convertir a USD.');
            return;
        }
        if (!parsedMeta.convertedToUsd) {
            setItems(prev => prev.map(i => ({
                ...i,
                cost_price: Number((i.cost_price / rate).toFixed(4)),
                base_cost_price: i.base_cost_price !== undefined ? Number((i.base_cost_price / rate).toFixed(4)) : undefined,
            })));
            setParsedMeta(prev => prev ? { ...prev, convertedToUsd: true } : prev);
            setFormData(prev => ({ ...prev, currency: 'USD', exchange_rate: rate }));
            toast.success(`Costos convertidos de VES a USD usando tasa ${rate.toFixed(2)}.`);
        } else {
            setItems(prev => prev.map(i => ({
                ...i,
                cost_price: Number((i.cost_price * rate).toFixed(4)),
                base_cost_price: i.base_cost_price !== undefined ? Number((i.base_cost_price * rate).toFixed(4)) : undefined,
            })));
            setParsedMeta(prev => prev ? { ...prev, convertedToUsd: false } : prev);
            setFormData(prev => ({ ...prev, currency: 'VES', exchange_rate: rate }));
            toast.info('Costos restaurados a moneda original (VES).');
        }
    };

    const togglePackBreakdown = (id: string) => {
        setItems(prev => prev.map(item => {
            if (item.id !== id) return item;
            const factor = item.units_per_pack || 1;
            if (factor <= 1) return item;

            if (!item.pack_expanded) {
                const baseQty = item.base_quantity ?? item.quantity;
                const baseCost = item.base_cost_price ?? item.cost_price;
                return {
                    ...item,
                    base_quantity: baseQty,
                    base_cost_price: baseCost,
                    quantity: Number((baseQty * factor).toFixed(4)),
                    cost_price: Number((baseCost / factor).toFixed(4)),
                    pack_expanded: true,
                    pack_factor: factor,
                };
            } else {
                const baseQty = item.base_quantity ?? (item.quantity / factor);
                const baseCost = item.base_cost_price ?? (item.cost_price * factor);
                return {
                    ...item,
                    quantity: Number(baseQty.toFixed(4)),
                    cost_price: Number(baseCost.toFixed(4)),
                    pack_expanded: false,
                    pack_factor: 1,
                };
            }
        }));
    };

    const addItem = () => {
        const newItem: PurchaseItem = {
            id: Math.random().toString(36).slice(2, 11),
            product_id: '',
            warehouse_id: warehouses[0]?.id?.toString() || '',
            quantity: 0,
            cost_price: 0,
            tax_percentage: 16,
            lot_number: '',
            expiration_date: '',
            match_confidence: 'manual',
        };
        setItems([...items, newItem]);
    };

    const removeItem = (id: string) => {
        setItems(items.filter(i => i.id !== id));
    };

    const updateItem = (id: string, field: keyof PurchaseItem, value: any) => {
        if (field === 'product_id' && value) {
            const prod = allProducts.find(p => p.id.toString() === value);
            const targetRow = items.find(r => r.id === id);
            const targetNorm = targetRow?.raw_description ? normalizeProductName(targetRow.raw_description) : '';
            const targetGroup = targetRow?.raw_description ? getUnmatchedGroupKey(targetRow.raw_description, targetRow.provider_code) : '';

            let propagatedCount = 0;
            setItems(prev => prev.map(i => {
                const isDirectTarget = i.id === id;
                const isSameUnmatchedSibling =
                    !isDirectTarget &&
                    !i.product_id &&
                    Boolean(i.raw_description) &&
                    Boolean(targetNorm) &&
                    (getUnmatchedGroupKey(i.raw_description, i.provider_code) === targetGroup ||
                        normalizeProductName(i.raw_description) === targetNorm);

                if (isDirectTarget || isSameUnmatchedSibling) {
                    if (isSameUnmatchedSibling) propagatedCount++;
                    const updated: PurchaseItem = {
                        ...i,
                        product_id: value,
                        product_name: prod?.name,
                        unit_name: prod?.unit?.name,
                        match_confidence: 'exact',
                        match_reason: isSameUnmatchedSibling ? 'Vinculado automáticamente (mismo artículo)' : i.match_reason,
                    };
                    if (!i.raw_description || i.cost_price === 0) {
                        updated.cost_price = prod?.cost_price || i.cost_price || 0;
                    }
                    if (prod && (!i.raw_description || formData.document_type === 'Nota de Entrega')) {
                        updated.tax_percentage = prod.is_tax_exempt ? 0 : (formData.document_type === 'Nota de Entrega' ? 0 : 16);
                    }
                    return updated;
                }
                return i;
            }));

            if (propagatedCount > 0 && prod) {
                toast.success(`"${prod.name}" vinculado automáticamente en ${propagatedCount + 1} líneas iguales de este documento.`);
            }
            return;
        }

        setItems(items.map(i => (i.id === id ? { ...i, [field]: value } : i)));
    };

    const openQuickProviderModal = () => {
        setQuickProviderForm({
            name: parsedMeta?.providerName || '',
            ruc: parsedMeta?.providerRuc || '',
            phone: '',
            address: parsedMeta?.providerAddress || '',
        });
        setShowQuickProvider(true);
    };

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
                is_active: true,
            });
            const created = res.data;
            setProviders(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
            setFormData(prev => ({ ...prev, provider_id: created.id.toString() }));
            setParsedMeta(prev => prev ? { ...prev, providerConfidence: 'exact' } : prev);
            setShowQuickProvider(false);
            toast.success(`Proveedor "${created.name}" creado y seleccionado.`);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al crear proveedor');
        } finally {
            setQuickProviderSaving(false);
        }
    };

    const openQuickProductModal = (item: PurchaseItem) => {
        const cleanSku = item.provider_code
            ? item.provider_code.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase()
            : `INV-${Math.floor(1000 + Math.random() * 9000)}`;
        setQuickProductForm({
            sku: cleanSku,
            name: item.raw_description || '',
            cost_price: Number(item.cost_price || 0),
            category_id: categories[0]?.id?.toString() || '',
            unit_id: units[0]?.id?.toString() || '',
            main_warehouse_id: item.warehouse_id || warehouses[0]?.id?.toString() || '',
            min_stock: 5,
            critical_stock: 2,
            is_tax_exempt: item.tax_percentage === 0,
        });
        setQuickProductRowId(item.id);
    };

    const handleCreateQuickProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!quickProductForm.name.trim() || !quickProductForm.sku.trim()) {
            toast.error('Nombre y SKU son obligatorios');
            return;
        }

        // Prevent duplicates client-side before hitting backend: if product with same normalized name already exists, link it to all matching rows!
        const normWanted = normalizeProductName(quickProductForm.name);
        const existingDup = allProducts.find(p => normalizeProductName(p.name) === normWanted);
        const linkProductAcrossMatchingRows = (prod: any, reasonLabel: string) => {
            const originRow = items.find(r => r.id === quickProductRowId);
            const originNorm = originRow?.raw_description ? normalizeProductName(originRow.raw_description) : normWanted;
            const originGroup = originRow?.raw_description ? getUnmatchedGroupKey(originRow.raw_description, originRow.provider_code) : '';
            let linkedTotal = 0;
            setItems(prev => prev.map(row => {
                const isOrigin = row.id === quickProductRowId;
                const isSibling =
                    !isOrigin &&
                    !row.product_id &&
                    Boolean(row.raw_description) &&
                    (getUnmatchedGroupKey(row.raw_description, row.provider_code) === originGroup ||
                        normalizeProductName(row.raw_description) === originNorm);
                if (isOrigin || isSibling) {
                    linkedTotal++;
                    return {
                        ...row,
                        product_id: prod.id.toString(),
                        product_name: prod.name,
                        unit_name: prod.unit?.name,
                        tax_percentage: prod.is_tax_exempt ? 0 : row.tax_percentage,
                        match_confidence: 'exact',
                        match_reason: reasonLabel,
                    };
                }
                return row;
            }));
            return linkedTotal;
        };

        if (existingDup) {
            const linkedTotal = linkProductAcrossMatchingRows(existingDup, 'Vinculado a producto existente');
            setQuickProductRowId(null);
            toast.info(`"${existingDup.name}" ([${existingDup.sku}]) ya existía en el catálogo. Vinculado en ${linkedTotal} línea${linkedTotal === 1 ? '' : 's'} sin duplicar.`);
            return;
        }

        setQuickProductSaving(true);
        try {
            const res = await inventoryApi.createProduct({
                sku: quickProductForm.sku.trim(),
                name: quickProductForm.name.trim(),
                cost_price: Number(quickProductForm.cost_price || 0),
                selling_price: 0,
                category_id: quickProductForm.category_id ? parseInt(quickProductForm.category_id) : null,
                unit_id: quickProductForm.unit_id ? parseInt(quickProductForm.unit_id) : null,
                main_warehouse_id: quickProductForm.main_warehouse_id ? parseInt(quickProductForm.main_warehouse_id) : null,
                min_stock: Number(quickProductForm.min_stock || 0),
                critical_stock: Number(quickProductForm.critical_stock || 0),
                is_tax_exempt: quickProductForm.is_tax_exempt,
                is_active: true,
            });
            const created = res.data;
            setAllProducts(prev => [created, ...prev]);
            const linkedTotal = quickProductRowId
                ? linkProductAcrossMatchingRows(created, 'Artículo recién creado')
                : 0;
            setQuickProductRowId(null);
            toast.success(
                linkedTotal > 1
                    ? `Producto "${created.name}" creado y vinculado en ${linkedTotal} líneas iguales.`
                    : `Producto "${created.name}" creado y vinculado.`
            );
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al crear producto (verifica que el nombre o SKU no estén duplicados)');
        } finally {
            setQuickProductSaving(false);
        }
    };

    const handleBulkResolved = (resolvedByGroupKey: Record<string, any>, newlyCreatedProducts: any[]) => {
        if (newlyCreatedProducts.length > 0) {
            setAllProducts(prev => {
                const existingIds = new Set(prev.map(p => p.id));
                const fresh = newlyCreatedProducts.filter(p => !existingIds.has(p.id));
                return [...fresh, ...prev];
            });
        }
        setItems(prev => prev.map(row => {
            if (row.product_id || !row.raw_description) return row;
            const gKey = getUnmatchedGroupKey(row.raw_description, row.provider_code);
            const prod = resolvedByGroupKey[gKey];
            if (!prod) return row;
            return {
                ...row,
                product_id: String(prod.id),
                product_name: prod.name,
                unit_name: prod.unit?.name,
                tax_percentage: prod.is_tax_exempt ? 0 : (formData.document_type === 'Nota de Entrega' ? 0 : row.tax_percentage),
                match_confidence: 'exact',
                match_reason: 'Vinculado en lote',
            };
        }));
        setShowBulkManager(false);
    };

    const fiscalBreakdown = items.reduce(
        (acc, i) => {
            const base = (i.quantity || 0) * (i.cost_price || 0);
            const taxPct = i.tax_percentage || 0;
            if (taxPct <= 0) {
                acc.exempt += base;
            } else {
                acc.taxable += base;
                acc.tax += base * (taxPct / 100);
            }
            return acc;
        },
        { exempt: 0, taxable: 0, tax: 0 }
    );
    const subtotalExempt = Math.round(fiscalBreakdown.exempt * 100) / 100;
    const subtotalTaxable = Math.round(fiscalBreakdown.taxable * 100) / 100;
    const subtotalGeneral = Math.round((subtotalExempt + subtotalTaxable) * 100) / 100;
    const totalTax = Math.round(fiscalBreakdown.tax * 100) / 100;
    const selectedProviderObj = providers.find(p => String(p.id) === String(formData.provider_id));
    const providerIvaPct = Number(selectedProviderObj?.iva_retention_percentage || 0);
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
        const isInvoiceDoc = formData.document_type === 'Factura';
        const effectiveTax = isConsolidatedEdit && items.length === 0
            ? Number(editPurchase?.tax_amount || 0)
            : totalTax;
        const nextIvaRet = isInvoiceDoc && providerIvaPct > 0 && effectiveTax > 0
            ? Number((effectiveTax * (providerIvaPct / 100)).toFixed(2))
            : 0;
        const nextPct = nextIvaRet > 0 ? providerIvaPct : 0;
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
    }, [isSpecialTaxpayer, isEditMode, autoIvaRetention, formData.document_type, formData.provider_id, providerIvaPct, totalTax, isConsolidatedEdit, items.length, editPurchase?.tax_amount]);

    // Automatically recalculate ISLR retention (Decreto 1.808) when provider has ISLR concept
    useEffect(() => {
        if (!autoIslrRetention) return;
        const isInvoiceDoc = formData.document_type === 'Factura';
        const effectiveBase = isConsolidatedEdit && items.length === 0
            ? Number(editPurchase?.subtotal_taxable || 0) + Number(editPurchase?.subtotal_exempt || 0)
            : (subtotalTaxable + subtotalExempt);
        let nextIslr = 0;
        if (isInvoiceDoc && providerIslrConcept && effectiveBase > 0) {
            const pct = Number(providerIslrConcept.retention_percentage || 0);
            const sustBs = Number(providerIslrConcept.sustraendo || 0);
            const rate = Number(formData.exchange_rate || 0);
            const sust = formData.currency === 'VES' ? sustBs : (rate > 0 ? sustBs / rate : 0);
            nextIslr = Number(Math.max(0, (effectiveBase * (pct / 100)) - sust).toFixed(2));
        }
        setFormData(prev => (prev.islr_retention === nextIslr ? prev : { ...prev, islr_retention: nextIslr }));
    }, [autoIslrRetention, formData.document_type, formData.provider_id, providerIslrConcept, subtotalTaxable, subtotalExempt, formData.currency, formData.exchange_rate, isConsolidatedEdit, items.length, editPurchase?.subtotal_taxable, editPurchase?.subtotal_exempt]);
    const grossTotalDoc = Math.round((subtotalGeneral + totalTax) * 100) / 100;
    const islrRetVal = formData.document_type === 'Factura' ? Math.max(0, Number(formData.islr_retention || 0)) : 0;
    const ivaRetVal = formData.document_type === 'Factura' ? Math.max(0, Number(formData.iva_retention || 0)) : 0;
    const totalRetentions = Math.round((islrRetVal + ivaRetVal) * 100) / 100;
    const totalDoc = Math.round(Math.max(0, grossTotalDoc - totalRetentions) * 100) / 100;
    const bcvRefRate = Number(formData.exchange_rate || 0);
    const parsedTargetTotal = parsedMeta?.extractedTotal != null
        ? (parsedMeta.convertedToUsd && parsedMeta.exchangeRate > 0
            ? Math.round((parsedMeta.extractedTotal / parsedMeta.exchangeRate) * 100) / 100
            : parsedMeta.extractedTotal)
        : null;
    const totalDiffVsInvoice = parsedTargetTotal != null
        ? Math.round((grossTotalDoc - parsedTargetTotal) * 100) / 100
        : null;

    const isVes = formData.currency === 'VES';
    const currencySymbol = isVes ? 'Bs.' : '$';
    const formatDocMoney = (val: number, cur: string = formData.currency) =>
        cur === 'VES'
            ? `Bs. ${(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : `$${(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const unmatchedCount = items.filter(i => !i.product_id).length;
    const unmatchedScannedItems = items.filter(i => !i.product_id && Boolean(i.raw_description?.trim()));
    const uniqueUnmatchedCount = new Set(
        unmatchedScannedItems.map(i => getUnmatchedGroupKey(i.raw_description, i.provider_code))
    ).size;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.provider_id) {
            toast.error('Debe seleccionar un proveedor');
            return;
        }
        if (!isConsolidatedEdit && items.length === 0) {
            toast.error('Debe agregar al menos un producto');
            return;
        }
        if (!isConsolidatedEdit && items.some(i => !i.product_id || i.quantity <= 0)) {
            toast.error('Verifique que todas las líneas tengan producto vinculado y cantidad válida');
            return;
        }

        setLoading(true);
        try {
            const basePayload = {
                invoice_date: formData.invoice_date,
                invoice_number: formData.invoice_number,
                control_number: formData.control_number || null,
                document_type: formData.document_type,
                provider_id: parseInt(formData.provider_id),
                currency: formData.currency || 'USD',
                exchange_rate: formData.exchange_rate && formData.exchange_rate > 0 ? formData.exchange_rate : null,
                islr_retention: formData.document_type === 'Factura' ? Number((formData.islr_retention || 0).toFixed(2)) : 0,
                iva_retention: formData.document_type === 'Factura' ? Number((formData.iva_retention || 0).toFixed(2)) : 0,
                iva_retention_percentage: formData.document_type === 'Factura' && (formData.iva_retention || 0) > 0
                    ? Number((formData.iva_retention_percentage || providerIvaPct || (totalTax > 0 ? (formData.iva_retention / totalTax) * 100 : 0)).toFixed(2))
                    : 0,
                invoice_image_url: formData.invoice_image_url,
                notes: formData.notes || null,
                ...(isConsolidatedEdit ? {} : {
                    items: items.map(i => ({
                        product_id: parseInt(i.product_id),
                        warehouse_id: parseInt(i.warehouse_id),
                        quantity: i.quantity,
                        cost_price: i.cost_price,
                        tax_percentage: i.tax_percentage,
                        lot_number: i.lot_number || null,
                        expiration_date: i.expiration_date ? new Date(i.expiration_date).toISOString() : null,
                        provider_code: i.provider_code || null,
                        provider_description: i.raw_description || null,
                        pack_factor: i.pack_factor || 1,
                    }))
                })
            };

            if (isEditMode) {
                const res = await inventoryApi.fullUpdatePurchase(editPurchase.id, basePayload);
                toast.success('Documento actualizado y movimientos sincronizados correctamente');
                onSuccess(res.data);
            } else {
                const res = await inventoryApi.createPurchase(basePayload);
                toast.success('Compra registrada exitosamente');
                onSuccess(res.data);
            }
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || (isEditMode ? 'Error al actualizar documento' : 'Error al registrar compra'));
        } finally {
            setLoading(false);
        }
    };

    const inputClass = "w-full px-3.5 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all dark:text-white placeholder:text-gray-400 text-xs";
    const labelClass = "text-[12px] font-bold text-gray-700 dark:text-gray-300 uppercase tracking-tight flex items-center gap-2 mb-1.5";
    const sectionHeaderClass = "text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2 mb-4 border-b border-gray-100 dark:border-gray-800 pb-2";

    const renderConfidenceBadge = (item: PurchaseItem) => {
        if (!item.raw_description) return null;
        switch (item.match_confidence) {
            case 'exact':
                return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                        <CheckCircle2 size={10} /> Vinculado
                    </span>
                );
            case 'high':
                return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                        <Sparkles size={10} /> IA Alta
                    </span>
                );
            case 'medium':
                return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                        <AlertTriangle size={10} /> Revisar
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                        <AlertTriangle size={10} /> Sin vincular
                    </span>
                );
        }
    };

    return (
        <>
        {showBulkManager && (
            <BulkProductManager
                unmatchedItems={unmatchedScannedItems}
                allProducts={allProducts}
                categories={categories}
                units={units}
                warehouses={warehouses}
                documentType={formData.document_type}
                currencySymbol={currencySymbol}
                onClose={() => setShowBulkManager(false)}
                onResolved={handleBulkResolved}
            />
        )}
        <div className={showBulkManager ? 'hidden' : 'w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200'}>
            <div className="w-full h-full flex flex-col overflow-hidden">

                {/* Sticky Full-Screen Header */}
                <div className="px-6 md:px-8 py-4 flex items-center justify-between bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shrink-0 shadow-sm">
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
                        <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center text-primary shrink-0">
                            <FileText size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg md:text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                {isEditMode ? `Editar ${formData.document_type} #${editPurchase.invoice_number}` : 'Carga de Inventario (Compra / Nota de Entrega)'}
                            </h3>
                            <p className="text-xs text-gray-500">
                                {isEditMode
                                    ? 'Modifica los datos o productos del documento. Las entradas de inventario y el total se actualizarán automáticamente.'
                                    : 'Escanea una factura o nota de entrega (foto o PDF) con IA o registra los datos manualmente.'}
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} type="button" className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl transition-colors text-gray-400" title="Cerrar">
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
                    <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                        <div className="max-w-7xl mx-auto space-y-6 pb-4">

                        {/* AI INVOICE SCANNER ZONE */}
                        <section
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={(e) => {
                                e.preventDefault();
                                setIsDragging(false);
                                if (e.dataTransfer.files?.length) {
                                    handleInvoiceFiles(e.dataTransfer.files);
                                }
                            }}
                            className={`rounded-2xl border-2 border-dashed p-5 transition-all ${isDragging
                                ? 'border-primary bg-primary/10'
                                : parsedMeta
                                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-900/10'
                                    : 'border-primary/30 bg-primary/5 dark:bg-primary/10 hover:border-primary/60'
                                }`}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                    if (e.target.files?.length) {
                                        handleInvoiceFiles(e.target.files);
                                    }
                                }}
                            />
                            <input
                                ref={attachOnlyInputRef}
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                    if (e.target.files?.length) {
                                        handleAttachOnlyFiles(e.target.files);
                                    }
                                }}
                            />

                            {parsing ? (
                                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 py-3">
                                    <Loader2 className="animate-spin text-primary" size={28} />
                                    <div className="text-center sm:text-left">
                                        <div className="text-sm font-bold text-gray-900 dark:text-white">Analizando factura con Inteligencia Artificial...</div>
                                        <div className="text-xs text-gray-500">Extrayendo encabezado, líneas, exentos (E), descuentos y validando contra tus proveedores y catálogo.</div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                            <Sparkles size={24} />
                                        </div>
                                        <div>
                                            <div className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2 flex-wrap">
                                                <span>{parsedMeta ? 'Factura escaneada con IA' : 'Cargar Factura desde Imagen o PDF'}</span>
                                                {parsedMeta && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                                                        {items.length} línea{items.length === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                                {parsedMeta && parsedMeta.totalPdfPages && parsedMeta.totalPdfPages > 1 && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                                                        PDF págs. {parsedMeta.parsedPageRange} de {parsedMeta.totalPdfPages}
                                                    </span>
                                                )}
                                                {parsedMeta && unmatchedCount > 0 && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                                                        {unmatchedCount} sin vincular
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                Arrastra aquí o selecciona fotos o PDF (Facturas o Notas de Entrega multipágina). Siempre podrás revisar antes de guardar.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                        <div className="flex items-center gap-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-2.5 py-1.5 text-[11px] text-gray-500" title="Opcional: limitar qué páginas extraer de un PDF largo">
                                            <span className="font-bold">Págs. PDF:</span>
                                            <input
                                                type="number"
                                                min={1}
                                                placeholder="1"
                                                className="w-11 px-1.5 py-0.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded text-center text-xs dark:text-white outline-none"
                                                value={pdfPageFrom}
                                                onChange={e => setPdfPageFrom(e.target.value)}
                                            />
                                            <span>a</span>
                                            <input
                                                type="number"
                                                min={1}
                                                placeholder="Fin"
                                                className="w-12 px-1.5 py-0.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded text-center text-xs dark:text-white outline-none"
                                                value={pdfPageTo}
                                                onChange={e => setPdfPageTo(e.target.value)}
                                            />
                                        </div>
                                        {previewUrls.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setShowImagePreview(true)}
                                                className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold hover:bg-gray-50 dark:hover:bg-gray-700 transition-all"
                                            >
                                                <Eye size={16} className="text-primary" />
                                                Ver Factura ({previewUrls.length})
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            disabled={uploadingAttachment}
                                            onClick={() => attachOnlyInputRef.current?.click()}
                                            className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold hover:bg-gray-50 dark:hover:bg-gray-700 transition-all disabled:opacity-50"
                                            title="Guardar foto(s) o PDF como respaldo para la carpeta contable sin alterar los campos"
                                        >
                                            {uploadingAttachment ? <Loader2 size={15} className="animate-spin text-primary" /> : <Paperclip size={15} className="text-primary" />}
                                            {formData.invoice_image_url ? 'Cambiar Respaldo' : 'Adjuntar sin IA'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-md shadow-green-900/10 transition-all active:scale-95"
                                        >
                                            {parsedMeta ? <RefreshCw size={15} /> : <Upload size={15} />}
                                            {parsedMeta ? 'Escanear otra' : 'Escanear con IA'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Warnings from AI/Math check */}
                            {parsedMeta && parsedMeta.warnings.length > 0 && (
                                <div className="mt-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 space-y-1">
                                    {parsedMeta.warnings.map((w, idx) => (
                                        <div key={idx} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                                            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                            <span>{w}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Optional VES -> USD Currency Conversion Helper */}
                            {parsedMeta && parsedMeta.currency === 'VES' && (
                                <div className="mt-4 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                                        <DollarSign size={16} className="text-blue-600 shrink-0" />
                                        <span>
                                            Factura en <strong>Bolívares (VES)</strong>.
                                            {parsedMeta.convertedToUsd
                                                ? ' Costos convertidos opcionalmente a USD.'
                                                : ' Se guardarán los montos exactos en Bs. (opcionalmente puedes convertir a USD):'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="number"
                                            step="0.01"
                                            className="w-28 px-2.5 py-1.5 bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-700 rounded-lg text-xs font-bold text-gray-800 dark:text-white outline-none"
                                            value={parsedMeta.exchangeRate || ''}
                                            disabled={parsedMeta.convertedToUsd}
                                            onChange={e => setParsedMeta(prev => prev ? { ...prev, exchangeRate: parseFloat(e.target.value) || 0 } : prev)}
                                            placeholder="Tasa BCV"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleConvertVesToUsd}
                                            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap"
                                        >
                                            {parsedMeta.convertedToUsd ? 'Restaurar Bs.' : 'Convertir a USD'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* DATOS DEL DOCUMENTO */}
                        <section className="bg-gray-50/40 dark:bg-gray-800/30 p-6 rounded-2xl border border-gray-100 dark:border-gray-700">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-gray-100 dark:border-gray-800 pb-2">
                                <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                                    <FileText size={16} /> Datos del Documento
                                </h4>
                                <div className="flex flex-wrap items-center gap-2">
                                    {/* Currency Selector ($ / Bs.) */}
                                    <div className="flex items-center bg-gray-100 dark:bg-gray-800 p-1 rounded-xl" title="Moneda exacta de la factura">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, currency: 'USD' })}
                                            className={`px-3.5 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${formData.currency === 'USD' ? 'bg-white dark:bg-gray-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                        >
                                            USD ($)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, currency: 'VES' })}
                                            className={`px-3.5 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${formData.currency === 'VES' ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                        >
                                            Bs. (VES)
                                        </button>
                                    </div>

                                    {/* Optional BCV Reference Rate (for SENIAT Bs. fiscal equivalent) */}
                                    <div
                                        className="flex items-center gap-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-2.5 py-1 text-[11px]"
                                        title="Tasa BCV impresa en la factura (referencia fiscal SENIAT en Bolívares, no modifica los montos en USD)"
                                    >
                                        <span className="font-bold text-gray-500 whitespace-nowrap">Tasa BCV:</span>
                                        <input
                                            type="number"
                                            step="any"
                                            placeholder="Ej: 924.35"
                                            className="w-24 bg-transparent text-xs font-bold text-gray-800 dark:text-white outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                            value={formData.exchange_rate ?? ''}
                                            onChange={e => setFormData({
                                                ...formData,
                                                exchange_rate: e.target.value === '' ? null : parseFloat(e.target.value)
                                            })}
                                        />
                                    </div>

                                    {/* Document Type Selector */}
                                    <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, document_type: 'Factura' })}
                                            className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${formData.document_type === 'Factura' ? 'bg-white dark:bg-gray-700 text-primary shadow-sm' : 'text-gray-400'}`}
                                        >
                                            Factura
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, document_type: 'Nota de Entrega' })}
                                            className={`px-4 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${formData.document_type === 'Nota de Entrega' ? 'bg-white dark:bg-gray-700 text-primary shadow-sm' : 'text-gray-400'}`}
                                        >
                                            Nota de Entrega
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                                <div className="space-y-0.5">
                                    <label className={labelClass}><Calendar size={14} /> Fecha de Factura</label>
                                    <input
                                        type="date"
                                        required
                                        className={inputClass}
                                        value={formData.invoice_date}
                                        onChange={e => setFormData({ ...formData, invoice_date: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-0.5">
                                    <label className={labelClass}>
                                        <Hash size={14} /> N° {formData.document_type === 'Factura' ? 'Factura' : 'Nota'}
                                    </label>
                                    <input
                                        required
                                        className={inputClass}
                                        placeholder="Ej: F-0001234"
                                        value={formData.invoice_number}
                                        onChange={e => setFormData({ ...formData, invoice_number: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-0.5">
                                    <label className={labelClass}><Hash size={14} /> N° Control</label>
                                    <input
                                        className={inputClass}
                                        placeholder="Ej: 00-12345"
                                        value={formData.control_number}
                                        onChange={e => setFormData({ ...formData, control_number: e.target.value })}
                                    />
                                </div>
                                <div className="space-y-0.5">
                                    <label className={labelClass}><Truck size={14} /> Proveedor</label>
                                    <select
                                        required
                                        className={inputClass}
                                        value={formData.provider_id}
                                        onChange={e => {
                                            setAutoIvaRetention(true);
                                            setAutoIslrRetention(true);
                                            setFormData({ ...formData, provider_id: e.target.value });
                                        }}
                                    >
                                        <option value="">Seleccionar...</option>
                                        {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                    </select>
                                </div>
                            </div>

                            {/* Unmatched provider quick-create helper */}
                            {parsedMeta && !formData.provider_id && (parsedMeta.providerName || parsedMeta.providerRuc) && (
                                <div className="mt-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div className="text-xs text-amber-800 dark:text-amber-300">
                                        <strong>Proveedor detectado en factura (no registrado):</strong>{' '}
                                        {parsedMeta.providerName || 'Sin nombre'}
                                        {parsedMeta.providerRuc ? ` · RIF: ${parsedMeta.providerRuc}` : ''}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={openQuickProviderModal}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-colors shrink-0"
                                    >
                                        <PlusCircle size={14} />
                                        Crear proveedor
                                    </button>
                                </div>
                            )}
                        </section>

                        {/* DETALLE DE PRODUCTOS */}
                        <section>
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b border-gray-100 dark:border-gray-800 pb-2">
                                <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                                    <Package size={16} /> Detalle de Productos ({items.length})
                                </h4>
                                {uniqueUnmatchedCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowBulkManager(true)}
                                        className="inline-flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black shadow-md shadow-amber-500/20 transition-all active:scale-95"
                                    >
                                        <Layers size={15} />
                                        Gestionar Productos Nuevos ({uniqueUnmatchedCount} único{uniqueUnmatchedCount === 1 ? '' : 's'} · {unmatchedScannedItems.length} línea{unmatchedScannedItems.length === 1 ? '' : 's'})
                                    </button>
                                )}
                            </div>
                            {uniqueUnmatchedCount > 0 && (
                                <div className="mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                                        <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                                        <span>
                                            Hay <strong>{uniqueUnmatchedCount} producto{uniqueUnmatchedCount === 1 ? '' : 's'} único{uniqueUnmatchedCount === 1 ? '' : 's'} sin vincular</strong> (en {unmatchedScannedItems.length} línea{unmatchedScannedItems.length === 1 ? '' : 's'}).
                                            Usa el gestor masivo para crearlos o vincularlos todos de una vez sin duplicar.
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowBulkManager(true)}
                                        className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                                    >
                                        Vincular y Gestionar Todos
                                    </button>
                                </div>
                            )}
                            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-x-auto">
                                <table className="w-full text-left min-w-[900px]">
                                    <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                                        <tr>
                                            <th className="px-4 py-3 w-[28%]">Producto</th>
                                            <th className="px-4 py-3 w-[14%]">Almacén</th>
                                            <th className="px-4 py-3 w-28">Lote / Venc.</th>
                                            <th className="px-4 py-3 w-24 text-center">Cant.</th>
                                            <th className="px-4 py-3 w-32">Costo Unit. ({currencySymbol})</th>
                                            <th className="px-4 py-3 w-16 text-center">IVA %</th>
                                            <th className="px-4 py-3 w-28 text-right">Neto ({currencySymbol})</th>
                                            <th className="px-4 py-3 w-28 text-right">Total c/IVA</th>
                                            <th className="px-4 py-3 w-10"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                        {items.map((item) => {
                                            const isUnmatched = !!item.raw_description && !item.product_id;
                                            return (
                                                <tr
                                                    key={item.id}
                                                    className={`transition-colors ${isUnmatched
                                                        ? 'bg-amber-50/40 dark:bg-amber-900/10 hover:bg-amber-50/70'
                                                        : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/30'
                                                        }`}
                                                >
                                                    <td className="px-4 py-3 align-top">
                                                        <ProductSearchSelect
                                                            products={allProducts}
                                                            selectedId={item.product_id}
                                                            onSelect={(p) => updateItem(item.id, 'product_id', p.id.toString())}
                                                            placeholder="Buscar producto..."
                                                        />
                                                        {item.raw_description && (
                                                            <div className="mt-1.5 space-y-1">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    {renderConfidenceBadge(item)}
                                                                    {item.provider_code && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-mono text-gray-600 dark:text-gray-300">
                                                                            {item.provider_code}
                                                                        </span>
                                                                    )}
                                                                    {item.raw_uom && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/20 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                                                            {item.raw_uom}
                                                                        </span>
                                                                    )}
                                                                    {item.section_category && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-900/20 text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase">
                                                                            {item.section_category}
                                                                        </span>
                                                                    )}
                                                                    {item.delivery_date && (
                                                                        <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-medium text-gray-500 dark:text-gray-400">
                                                                            {item.delivery_date}
                                                                        </span>
                                                                    )}
                                                                    {!item.product_id && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openQuickProductModal(item)}
                                                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors"
                                                                        >
                                                                            <Plus size={10} /> Crear artículo
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-tight" title={item.raw_description}>
                                                                    Factura: {item.raw_description}
                                                                </div>
                                                                {(item.units_per_pack ?? 1) > 1 && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => togglePackBreakdown(item.id)}
                                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${item.pack_expanded
                                                                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300'
                                                                            : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 hover:bg-purple-50 hover:text-purple-700'
                                                                            }`}
                                                                    >
                                                                        <Layers size={10} />
                                                                        {item.pack_expanded
                                                                            ? `Desglosado ×${item.units_per_pack} (Volver a ${item.raw_uom || 'empaque'})`
                                                                            : `Desglosar ×${item.units_per_pack} Und`}
                                                                    </button>
                                                                )}
                                                                {item.item_warning && (
                                                                    <div className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                                                                        {item.item_warning}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <select
                                                            className={inputClass}
                                                            value={item.warehouse_id}
                                                            onChange={e => updateItem(item.id, 'warehouse_id', e.target.value)}
                                                        >
                                                            {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                                                        </select>
                                                    </td>
                                                    <td className="px-4 py-3 space-y-1 align-top">
                                                        <input
                                                            placeholder="Lote"
                                                            className={inputClass}
                                                            value={item.lot_number || ''}
                                                            onChange={e => updateItem(item.id, 'lot_number', e.target.value)}
                                                        />
                                                        <input
                                                            type="date"
                                                            className={inputClass + " h-8"}
                                                            value={item.expiration_date || ''}
                                                            onChange={e => updateItem(item.id, 'expiration_date', e.target.value)}
                                                        />
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <input
                                                            type="number" step="any"
                                                            className="w-full px-1 py-2 bg-green-50/30 dark:bg-green-900/10 border-2 border-green-500/50 rounded-xl text-center font-black text-base outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-all dark:text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                            value={item.quantity}
                                                            onChange={e => updateItem(item.id, 'quantity', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                                                        />
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <div className="relative">
                                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-[10px] font-bold">{currencySymbol}</span>
                                                            <input
                                                                type="number"
                                                                step="any"
                                                                className={`${inputClass} ${isVes ? 'pl-7' : 'pl-5'} [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                                                                value={item.cost_price}
                                                                onChange={e => updateItem(item.id, 'cost_price', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                                                            />
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            className="w-full px-1 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-center outline-none focus:ring-2 focus:ring-primary transition-all dark:text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-xs"
                                                            value={item.tax_percentage}
                                                            onChange={e => updateItem(item.id, 'tax_percentage', e.target.value === '' ? 0 : parseFloat(e.target.value))}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => updateItem(item.id, 'tax_percentage', item.tax_percentage === 0 ? 16 : 0)}
                                                            className={`w-full mt-1 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider transition-colors ${item.tax_percentage === 0
                                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 hover:bg-emerald-200'
                                                                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200'
                                                                }`}
                                                            title="Haz clic para alternar entre Exento (0%) y Gravado (16%)"
                                                        >
                                                            {item.tax_percentage === 0 ? 'EXENTO' : 'IVA 16%'}
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-semibold text-gray-700 dark:text-gray-300 text-xs align-top pt-5 whitespace-nowrap">
                                                        {formatDocMoney((item.quantity || 0) * (item.cost_price || 0))}
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white text-xs align-top pt-4 whitespace-nowrap">
                                                        <div>{formatDocMoney((item.quantity || 0) * (item.cost_price || 0) * (1 + ((item.tax_percentage || 0) / 100)))}</div>
                                                        {(item.tax_percentage || 0) > 0 && (
                                                            <div className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                                                                +IVA {formatDocMoney((item.quantity || 0) * (item.cost_price || 0) * ((item.tax_percentage || 0) / 100))}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 align-top pt-3.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => removeItem(item.id)}
                                                            className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                <button
                                    type="button"
                                    onClick={addItem}
                                    className="w-full py-4 text-sm font-bold text-gray-400 hover:text-primary hover:bg-gray-50 dark:hover:bg-gray-800 transition-all flex items-center justify-center gap-2 border-t border-dashed border-gray-200 dark:border-gray-700"
                                >
                                    <Plus size={16} />
                                    Agregar línea de producto
                                </button>
                            </div>

                            {/* RESUMEN FISCAL FIEL A LA FACTURA (Subtotal, Exento, Base Imponible, IVA, Retenciones, Total y Ref. Bs. BCV) */}
                            {items.length > 0 && (
                                <div className="mt-4 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-4">
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                                        {/* Left Column: Reconciliation + Retentions (for Factura) */}
                                        <div className="lg:col-span-7 space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="text-xs font-black text-gray-700 dark:text-gray-200 uppercase tracking-wider">
                                                    Desglose Fiscal y Retenciones ({isVes ? 'Bs. VES' : 'USD $'})
                                                </div>
                                                {formData.document_type === 'Factura' && (() => {
                                                    const selProv = providers.find(p => String(p.id) === String(formData.provider_id));
                                                    const concept = selProv?.islr_concept;
                                                    const ivaPct = Number(selProv?.iva_retention_percentage || 0);
                                                    const applyProviderRet = () => {
                                                        const baseForIslr = subtotalTaxable + subtotalExempt;
                                                        let calcIslr = formData.islr_retention;
                                                        if (concept) {
                                                            const pct = Number(concept.retention_percentage || 0);
                                                            const sustBs = Number(concept.sustraendo || 0);
                                                            const rate = Number(formData.exchange_rate || 0);
                                                            const sust = formData.currency === 'VES' ? sustBs : (rate > 0 ? sustBs / rate : 0);
                                                            calcIslr = Number(Math.max(0, (baseForIslr * (pct / 100)) - sust).toFixed(2));
                                                            setAutoIslrRetention(true);
                                                        }
                                                        let calcIvaRet = isSpecialTaxpayer ? formData.iva_retention : 0;
                                                        if (isSpecialTaxpayer && ivaPct > 0) {
                                                            calcIvaRet = Number((totalTax * (ivaPct / 100)).toFixed(2));
                                                            setAutoIvaRetention(true);
                                                        }
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            islr_retention: calcIslr,
                                                            iva_retention: calcIvaRet,
                                                            iva_retention_percentage: isSpecialTaxpayer && ivaPct > 0 ? ivaPct : (isSpecialTaxpayer ? prev.iva_retention_percentage : 0),
                                                        }));
                                                        toast.success('Retención recalculada según clasificación fiscal del proveedor.');
                                                    };
                                                    return (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {isSpecialTaxpayer && ivaPct > 0 && (
                                                                <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-purple-700 dark:text-purple-300 cursor-pointer select-none">
                                                                    <input
                                                                        type="checkbox"
                                                                        className="rounded text-purple-600 focus:ring-purple-500"
                                                                        checked={autoIvaRetention}
                                                                        onChange={e => setAutoIvaRetention(e.target.checked)}
                                                                    />
                                                                    Auto IVA ({ivaPct}%)
                                                                </label>
                                                            )}
                                                            {concept && (
                                                                <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer select-none">
                                                                    <input
                                                                        type="checkbox"
                                                                        className="rounded text-indigo-600 focus:ring-indigo-500"
                                                                        checked={autoIslrRetention}
                                                                        onChange={e => setAutoIslrRetention(e.target.checked)}
                                                                    />
                                                                    Auto ISLR ({Number(concept.retention_percentage).toFixed(0)}%)
                                                                </label>
                                                            )}
                                                            {(concept || (isSpecialTaxpayer && ivaPct > 0)) && (
                                                                <button
                                                                    type="button"
                                                                    onClick={applyProviderRet}
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-100 hover:bg-purple-200 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[10px] font-black transition-colors"
                                                                    title="Recalcular % de Retención configurado en la ficha del proveedor"
                                                                >
                                                                    <Sparkles size={11} />
                                                                    Recalcular
                                                                </button>
                                                            )}
                                                            {isSpecialTaxpayer && totalTax > 0 && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setAutoIvaRetention(false);
                                                                            setFormData(prev => ({ ...prev, iva_retention: Number((totalTax * 0.75).toFixed(2)), iva_retention_percentage: 75 }));
                                                                        }}
                                                                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[10px] font-bold transition-colors"
                                                                        title="Calcular 75% de Retención sobre el IVA"
                                                                    >
                                                                        IVA 75%
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setAutoIvaRetention(false);
                                                                            setFormData(prev => ({ ...prev, iva_retention: Number(totalTax.toFixed(2)), iva_retention_percentage: 100 }));
                                                                        }}
                                                                        className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[10px] font-bold transition-colors"
                                                                        title="Calcular 100% de Retención sobre el IVA"
                                                                    >
                                                                        IVA 100%
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            {parsedMeta && parsedTargetTotal != null && totalDiffVsInvoice != null && (
                                                <div className={`inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border ${Math.abs(totalDiffVsInvoice) <= 0.02
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800'
                                                    : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-700'
                                                    }`}>
                                                    {Math.abs(totalDiffVsInvoice) <= 0.02 ? (
                                                        <>
                                                            <CheckCircle2 size={14} />
                                                            <span>Cuadra exacto con la factura escaneada ({formatDocMoney(parsedTargetTotal)})</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <AlertTriangle size={14} />
                                                            <span>
                                                                Diferencia vs factura: {totalDiffVsInvoice > 0 ? '+' : ''}{formatDocMoney(totalDiffVsInvoice)}
                                                                {' · '}Leído en factura:
                                                                {parsedMeta.extractedSubtotal != null && ` Sub ${formatDocMoney(parsedMeta.extractedSubtotal, parsedMeta.currency)}`}
                                                                {parsedMeta.extractedTax != null && ` · IVA ${formatDocMoney(parsedMeta.extractedTax, parsedMeta.currency)}`}
                                                                {` · Total ${formatDocMoney(parsedMeta.extractedTotal || 0, parsedMeta.currency)}`}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            )}

                                            {formData.document_type === 'Factura' && (
                                                <div className="p-3.5 rounded-xl bg-gray-50/80 dark:bg-gray-900/50 border border-gray-200/80 dark:border-gray-700 space-y-3">
                                                    {!isSpecialTaxpayer && (
                                                        <div className="px-3 py-2 rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[11px] text-gray-700 dark:text-gray-300">
                                                            <strong>Contribuyente Ordinario:</strong> la empresa no retiene IVA (solo aplica ISLR según Decreto 1.808). Configurable en <em>Configuración → Retenciones SENIAT</em>.
                                                        </div>
                                                    )}
                                                    {(() => {
                                                        const selProv = providers.find(p => String(p.id) === String(formData.provider_id));
                                                        const concept = selProv?.islr_concept;
                                                        const ivaPct = Number(selProv?.iva_retention_percentage || 0);
                                                        if (selProv && isSpecialTaxpayer && ivaPct <= 0 && !concept && totalTax > 0) {
                                                            return (
                                                                <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                                                                    <strong>{selProv.name}</strong> tiene <strong>0% Retención IVA</strong> configurado en Proveedores. Usa los botones <strong>IVA 75% / 100%</strong> si corresponde retener o configúralo en su ficha.
                                                                </div>
                                                            );
                                                        }
                                                        if (!concept && (!isSpecialTaxpayer || ivaPct <= 0)) return null;
                                                        return (
                                                            <div className="text-[11px] text-purple-800 dark:text-purple-300 space-y-1">
                                                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                                                    {isSpecialTaxpayer && ivaPct > 0 && (
                                                                        <span>
                                                                            Proveedor Ret. IVA: <strong>{ivaPct}%</strong>{' '}
                                                                            {autoIvaRetention ? '· Automática activa' : '· Ajuste manual'}
                                                                        </span>
                                                                    )}
                                                                    {concept && (
                                                                        <span>
                                                                            ISLR: <strong>[{concept.code}] {concept.description}</strong> ({Number(concept.retention_percentage).toFixed(2)}%)
                                                                        </span>
                                                                    )}
                                                                </div>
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
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                                                        <div>
                                                            <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1.5 mb-1">
                                                                Retención IVA ({currencySymbol})
                                                                {isSpecialTaxpayer && autoIvaRetention && providerIvaPct > 0 && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[9px] font-black">
                                                                        AUTO {providerIvaPct}%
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
                                                                min={0}
                                                                disabled={!isSpecialTaxpayer}
                                                                className={inputClass + (!isSpecialTaxpayer ? ' opacity-50 cursor-not-allowed' : '')}
                                                                value={formData.iva_retention}
                                                                onChange={e => {
                                                                    setAutoIvaRetention(false);
                                                                    const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                                                    setFormData({
                                                                        ...formData,
                                                                        iva_retention: val,
                                                                        iva_retention_percentage: val > 0 && totalTax > 0 ? Number(((val / totalTax) * 100).toFixed(2)) : 0,
                                                                    });
                                                                }}
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1.5 mb-1">
                                                                Retención ISLR ({currencySymbol})
                                                                {autoIslrRetention && providerIslrConcept && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[9px] font-black">
                                                                        AUTO {Number(providerIslrConcept.retention_percentage).toFixed(0)}%
                                                                    </span>
                                                                )}
                                                            </label>
                                                            <input
                                                                type="number"
                                                                step="any"
                                                                min={0}
                                                                className={inputClass}
                                                                value={formData.islr_retention}
                                                                onChange={e => {
                                                                    setAutoIslrRetention(false);
                                                                    setFormData({ ...formData, islr_retention: e.target.value === '' ? 0 : parseFloat(e.target.value) });
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Right Column: Faithful Fiscal Breakdown */}
                                        <div className="lg:col-span-5 space-y-1.5 text-xs bg-gray-50/70 dark:bg-gray-900/40 p-4 rounded-xl border border-gray-200/70 dark:border-gray-700">
                                            <div className="flex items-center justify-between text-gray-600 dark:text-gray-300">
                                                <span>Subtotal (sin impuestos):</span>
                                                <span className="font-bold text-gray-900 dark:text-white">{formatDocMoney(subtotalGeneral)}</span>
                                            </div>
                                            {subtotalExempt > 0 && (
                                                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 pl-3 text-[11px]">
                                                    <span>• Monto Exento IVA (0%):</span>
                                                    <span className="font-semibold">{formatDocMoney(subtotalExempt)}</span>
                                                </div>
                                            )}
                                            {subtotalTaxable > 0 && (
                                                <div className="flex items-center justify-between text-gray-500 dark:text-gray-400 pl-3 text-[11px]">
                                                    <span>• Base Imponible (Gravado):</span>
                                                    <span className="font-semibold">{formatDocMoney(subtotalTaxable)}</span>
                                                </div>
                                            )}
                                            <div className="flex items-center justify-between text-blue-700 dark:text-blue-400">
                                                <span className="font-semibold">IVA:</span>
                                                <span className="font-bold">{formatDocMoney(totalTax)}</span>
                                            </div>
                                            <div className={`flex items-center justify-between pt-2 mt-1 border-t border-gray-200 dark:border-gray-700 ${totalRetentions > 0 ? 'text-xs' : 'text-sm'}`}>
                                                <span className="font-black text-gray-900 dark:text-white uppercase">Total {formData.document_type}:</span>
                                                <span className={`font-black ${totalRetentions > 0 ? 'text-gray-900 dark:text-white' : 'text-primary text-base'}`}>
                                                    {formatDocMoney(grossTotalDoc)}
                                                </span>
                                            </div>
                                            {ivaRetVal > 0 && (
                                                <div className="flex items-center justify-between text-red-600 dark:text-red-400">
                                                    <span>Menos: Retención IVA:</span>
                                                    <span className="font-bold">-{formatDocMoney(ivaRetVal)}</span>
                                                </div>
                                            )}
                                            {islrRetVal > 0 && (
                                                <div className="flex items-center justify-between text-red-600 dark:text-red-400">
                                                    <span>Menos: Retención ISLR:</span>
                                                    <span className="font-bold">-{formatDocMoney(islrRetVal)}</span>
                                                </div>
                                            )}
                                            {totalRetentions > 0 && (
                                                <div className="flex items-center justify-between pt-2 mt-1 border-t border-dashed border-gray-300 dark:border-gray-600 text-sm">
                                                    <span className="font-black text-gray-900 dark:text-white uppercase">Neto a Pagar:</span>
                                                    <span className="font-black text-primary text-base">{formatDocMoney(totalDoc)}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* SENIAT Bolívares Equivalent Reference Strip for USD Invoices with BCV Rate */}
                                    {!isVes && bcvRefRate > 0 && (
                                        <div className="pt-3 border-t border-blue-100 dark:border-blue-900/40 bg-blue-50/50 dark:bg-blue-950/20 -mx-5 -mb-5 px-5 py-3 rounded-b-2xl flex flex-wrap items-center justify-between gap-3 text-[11px]">
                                            <div className="font-black text-blue-800 dark:text-blue-300 uppercase tracking-wider">
                                                Referencia Fiscal SENIAT en Bs. (Tasa BCV: Bs. {bcvRefRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / $)
                                            </div>
                                            <div className="flex flex-wrap items-center gap-4 text-blue-900 dark:text-blue-200">
                                                <span>Exento: <strong>{formatDocMoney(subtotalExempt * bcvRefRate, 'VES')}</strong></span>
                                                <span>Base Imponible: <strong>{formatDocMoney(subtotalTaxable * bcvRefRate, 'VES')}</strong></span>
                                                <span>IVA: <strong>{formatDocMoney(totalTax * bcvRefRate, 'VES')}</strong></span>
                                                {totalRetentions > 0 && (
                                                    <span className="text-red-700 dark:text-red-400">Retenciones: <strong>-{formatDocMoney(totalRetentions * bcvRefRate, 'VES')}</strong></span>
                                                )}
                                                <span className="font-black text-blue-950 dark:text-white">
                                                    Total Bs.: {formatDocMoney(grossTotalDoc * bcvRefRate, 'VES')}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </section>
                        </div>
                    </div>

                    {/* Footer / Total Section */}
                    <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
                        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-3 flex-wrap text-xs">
                            <div className="px-3 py-1.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                                <span className="text-gray-400 font-bold uppercase text-[10px] block">Subtotal</span>
                                <span className="font-bold text-gray-900 dark:text-white">{formatDocMoney(subtotalGeneral)}</span>
                            </div>
                            {subtotalExempt > 0 && (
                                <div className="px-3 py-1.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200/70 dark:border-emerald-800">
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold uppercase text-[10px] block">Exento (0%)</span>
                                    <span className="font-bold text-emerald-700 dark:text-emerald-300">{formatDocMoney(subtotalExempt)}</span>
                                </div>
                            )}
                            <div className="px-3 py-1.5 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200/70 dark:border-blue-800">
                                <span className="text-blue-600 dark:text-blue-400 font-bold uppercase text-[10px] block">IVA</span>
                                <span className="font-bold text-blue-700 dark:text-blue-300">{formatDocMoney(totalTax)}</span>
                            </div>
                            {totalRetentions > 0 && (
                                <div className="px-3 py-1.5 rounded-xl bg-red-50/70 dark:bg-red-900/20 border border-red-200/70 dark:border-red-800">
                                    <span className="text-red-600 dark:text-red-400 font-bold uppercase text-[10px] block">Retenciones</span>
                                    <span className="font-bold text-red-700 dark:text-red-300">-{formatDocMoney(totalRetentions)}</span>
                                </div>
                            )}
                        </div>
                        <div className="flex items-center gap-6 md:gap-8 shrink-0">
                            <div className="text-right">
                                <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                                    {totalRetentions > 0 ? 'Neto a Pagar' : 'Total Documento'} ({isVes ? 'Bs.' : 'USD'}):
                                </div>
                                <div className="text-2xl md:text-3xl font-bold text-primary tracking-tight whitespace-nowrap">
                                    {formatDocMoney(totalDoc)}
                                </div>
                                {parsedMeta?.extractedTotal != null && (
                                    <div className={`text-[11px] font-semibold ${totalDiffVsInvoice != null && Math.abs(totalDiffVsInvoice) > 0.02 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                        Factura: {formatDocMoney(parsedMeta.extractedTotal, parsedMeta.currency)}
                                        {totalDiffVsInvoice != null && Math.abs(totalDiffVsInvoice) > 0.02
                                            ? ` (Dif: ${totalDiffVsInvoice > 0 ? '+' : ''}${formatDocMoney(totalDiffVsInvoice)})`
                                            : ' · Cuadra ✓'}
                                    </div>
                                )}
                            </div>
                            <div className="flex gap-3">
                                <button
                                    type="button" onClick={onClose}
                                    className="px-5 py-3 text-sm font-bold text-gray-500 hover:text-gray-700 dark:text-gray-400 transition-colors"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading || parsing || uploadingAttachment || (!isConsolidatedEdit && items.length === 0)}
                                    className="px-8 py-3 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-lg shadow-green-900/10 active:scale-95 disabled:opacity-50 flex items-center gap-2"
                                >
                                    {loading && <Loader2 className="animate-spin" size={18} />}
                                    {isEditMode ? 'Guardar Cambios' : 'Registrar Compra'}
                                </button>
                            </div>
                        </div>
                        </div>
                    </div>
                </form>
            </div>

            {/* Invoice Image Preview Modal */}
            {showImagePreview && previewUrls.length > 0 && (
                <div className="fixed inset-0 bg-black/80 z-[70] flex items-center justify-center p-4" onClick={() => setShowImagePreview(false)}>
                    <div
                        className="bg-white dark:bg-gray-900 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
                            <h4 className="font-bold text-gray-900 dark:text-white text-sm">Vista Previa de Factura ({previewUrls.length})</h4>
                            <button
                                type="button"
                                onClick={() => setShowImagePreview(false)}
                                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-scroll custom-scrollbar p-6 space-y-6 bg-gray-100 dark:bg-gray-950">
                            {previewUrls.map((p, idx) => (
                                <div key={idx} className="bg-white dark:bg-gray-900 p-3 rounded-xl shadow">
                                    <div className="text-xs font-bold text-gray-500 mb-2">{p.name}</div>
                                    {p.isPdf ? (
                                        <iframe src={p.url} title={p.name} className="w-full h-[70vh] rounded-lg border border-gray-200" />
                                    ) : (
                                        <img src={p.url} alt={p.name} className="w-full h-auto rounded-lg" />
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Quick-Create Provider Modal */}
            {showQuickProvider && (
                <div className="fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4">
                        <div className="flex items-center justify-between">
                            <h4 className="font-bold text-gray-900 dark:text-white">Crear Proveedor Rápido</h4>
                            <button type="button" onClick={() => setShowQuickProvider(false)} className="text-gray-400 hover:text-gray-600">
                                <X size={18} />
                            </button>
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
                                <label className={labelClass}>RIF / RUC</label>
                                <input
                                    className={inputClass}
                                    placeholder="Ej: J-00041312-6"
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
                                <button type="button" onClick={() => setShowQuickProvider(false)} className="px-4 py-2 text-xs font-bold text-gray-500">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={quickProviderSaving}
                                    className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl flex items-center gap-2 disabled:opacity-50"
                                >
                                    {quickProviderSaving && <Loader2 size={14} className="animate-spin" />}
                                    Guardar Proveedor
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Quick-Create Product Modal */}
            {quickProductRowId && (
                <div className="fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-gray-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto custom-scrollbar p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h4 className="font-bold text-gray-900 dark:text-white">Crear Artículo Rápido</h4>
                                <p className="text-xs text-gray-500">Se agregará al catálogo y se vinculará automáticamente a esta línea.</p>
                            </div>
                            <button type="button" onClick={() => setQuickProductRowId(null)} className="text-gray-400 hover:text-gray-600">
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleCreateQuickProduct} className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div className="col-span-2">
                                    <label className={labelClass}>Nombre del Producto *</label>
                                    <input
                                        required
                                        className={inputClass}
                                        value={quickProductForm.name}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, name: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}>SKU *</label>
                                    <input
                                        required
                                        className={inputClass}
                                        value={quickProductForm.sku}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, sku: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}>Costo Unit. ({currencySymbol})</label>
                                    <input
                                        type="number"
                                        step="any"
                                        className={inputClass}
                                        value={quickProductForm.cost_price}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, cost_price: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}>Categoría</label>
                                    <select
                                        className={inputClass}
                                        value={quickProductForm.category_id}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, category_id: e.target.value })}
                                    >
                                        <option value="">Seleccionar...</option>
                                        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>Unidad de Medida</label>
                                    <select
                                        className={inputClass}
                                        value={quickProductForm.unit_id}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, unit_id: e.target.value })}
                                    >
                                        <option value="">Seleccionar...</option>
                                        {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelClass}>Stock Mínimo</label>
                                    <input
                                        type="number"
                                        step="any"
                                        className={inputClass}
                                        value={quickProductForm.min_stock}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, min_stock: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}>Stock Crítico</label>
                                    <input
                                        type="number"
                                        step="any"
                                        className={inputClass}
                                        value={quickProductForm.critical_stock}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, critical_stock: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                    />
                                </div>
                                <div className="col-span-2 flex items-center gap-2.5 p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700">
                                    <input
                                        type="checkbox"
                                        id="quickTaxExempt"
                                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                        checked={quickProductForm.is_tax_exempt}
                                        onChange={e => setQuickProductForm({ ...quickProductForm, is_tax_exempt: e.target.checked })}
                                    />
                                    <label htmlFor="quickTaxExempt" className="text-xs font-bold text-gray-700 dark:text-gray-300 cursor-pointer select-none">
                                        Exento de IVA (0%)
                                    </label>
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setQuickProductRowId(null)} className="px-4 py-2 text-xs font-bold text-gray-500">
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={quickProductSaving}
                                    className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl flex items-center gap-2 disabled:opacity-50"
                                >
                                    {quickProductSaving && <Loader2 size={14} className="animate-spin" />}
                                    Crear y Vincular
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
        </>
    );
}

function Info({ size }: { size: number }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
    );
}
