import React, { useState, useMemo } from 'react';
import {
    ArrowLeft,
    X,
    Sparkles,
    Link2,
    PlusCircle,
    CheckCircle2,
    AlertTriangle,
    Loader2,
    Package,
    Layers
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';
import ProductSearchSelect from '../../components/ProductSearchSelect';

/** Accent-insensitive, lowercase, whitespace-collapsed normalization (matches backend normalize_text) */
export function normalizeProductName(value?: string | null): string {
    if (!value) return '';
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

export function getUnmatchedGroupKey(rawDescription?: string | null, providerCode?: string | null): string {
    const cleanCode = (providerCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const normDesc = normalizeProductName(rawDescription);
    return cleanCode ? `CODE:${cleanCode}|${normDesc}` : `DESC:${normDesc}`;
}

function diceSimilarity(a: string, b: string): number {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const bigramsA = new Map<string, number>();
    for (let i = 0; i < a.length - 1; i++) {
        const bg = a.slice(i, i + 2);
        bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
    }
    let inter = 0;
    for (let i = 0; i < b.length - 1; i++) {
        const bg = b.slice(i, i + 2);
        const cnt = bigramsA.get(bg) || 0;
        if (cnt > 0) {
            bigramsA.set(bg, cnt - 1);
            inter++;
        }
    }
    return (2 * inter) / (a.length + b.length - 2);
}

export interface UnmatchedSourceItem {
    id: string;
    raw_description?: string | null;
    provider_code?: string | null;
    section_category?: string | null;
    raw_uom?: string | null;
    cost_price: number;
    tax_percentage: number;
    warehouse_id: string;
}

interface ManagedGroupRow {
    groupKey: string;
    rawDescription: string;
    providerCode: string | null;
    sectionCategory: string | null;
    lineCount: number;
    mode: 'create' | 'link';
    linkedProductId: string;
    exactMatchProduct: any | null;
    similarMatchProduct: any | null;
    // Create fields
    name: string;
    sku: string;
    cost_price: number;
    category_id: string;
    unit_id: string;
    main_warehouse_id: string;
    min_stock: number;
    critical_stock: number;
    is_tax_exempt: boolean;
}

interface Props {
    unmatchedItems: UnmatchedSourceItem[];
    allProducts: any[];
    categories: any[];
    units: any[];
    warehouses: any[];
    documentType: 'Factura' | 'Nota de Entrega';
    currencySymbol: string;
    onClose: () => void;
    onResolved: (resolvedByGroupKey: Record<string, any>, newlyCreatedProducts: any[]) => void;
}

export default function BulkProductManager({
    unmatchedItems,
    allProducts,
    categories,
    units,
    warehouses,
    documentType,
    currencySymbol,
    onClose,
    onResolved,
}: Props) {
    const [saving, setSaving] = useState(false);
    const [bulkCategoryId, setBulkCategoryId] = useState('');
    const [bulkUnitId, setBulkUnitId] = useState('');

    // Build deduplicated rows with smart category/unit/duplicate detection
    const [rows, setRows] = useState<ManagedGroupRow[]>(() => {
        const grouped = new Map<string, UnmatchedSourceItem[]>();
        for (const it of unmatchedItems) {
            const desc = (it.raw_description || '').trim();
            if (!desc) continue;
            const key = getUnmatchedGroupKey(desc, it.provider_code);
            const list = grouped.get(key) || [];
            list.push(it);
            grouped.set(key, list);
        }

        const existingByNormName = new Map<string, any>();
        const existingNormList: { norm: string; prod: any }[] = [];
        const usedSkus = new Set<string>();
        for (const p of allProducts) {
            if (p.sku) usedSkus.add(String(p.sku).trim().toUpperCase());
            const nn = normalizeProductName(p.name);
            if (nn) {
                if (!existingByNormName.has(nn)) existingByNormName.set(nn, p);
                existingNormList.push({ norm: nn, prod: p });
            }
        }

        const findBestCategory = (section?: string | null): string => {
            if (section && categories.length > 0) {
                const ns = normalizeProductName(section);
                const exact = categories.find(c => {
                    const nc = normalizeProductName(c.name);
                    return nc === ns || nc.includes(ns) || ns.includes(nc);
                });
                if (exact) return String(exact.id);
            }
            return categories[0]?.id ? String(categories[0].id) : '';
        };

        const findBestUnit = (rawUom?: string | null): string => {
            if (rawUom && units.length > 0) {
                const nu = normalizeProductName(rawUom);
                const match = units.find(u => {
                    const uname = normalizeProductName(u.name);
                    return uname === nu || uname.startsWith(nu) || nu.startsWith(uname);
                });
                if (match) return String(match.id);
            }
            // Delivery notes with fresh items are often kg
            const kgUnit = units.find(u => normalizeProductName(u.name).includes('kg') || normalizeProductName(u.name).includes('kilo'));
            if (documentType === 'Nota de Entrega' && kgUnit) return String(kgUnit.id);
            return units[0]?.id ? String(units[0].id) : '';
        };

        let seq = 1;
        const genSku = (code: string | null, section: string | null): string => {
            if (code) {
                const cleaned = code.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase();
                if (cleaned && !usedSkus.has(cleaned)) {
                    usedSkus.add(cleaned);
                    return cleaned;
                }
            }
            const prefix = section
                ? normalizeProductName(section).replace(/\s+/g, '').slice(0, 3).toUpperCase() || 'INV'
                : 'INV';
            while (true) {
                const candidate = `${prefix}-${String(1000 + seq + Math.floor(Math.random() * 8000)).slice(0, 4)}`;
                seq++;
                if (!usedSkus.has(candidate)) {
                    usedSkus.add(candidate);
                    return candidate;
                }
            }
        };

        const result: ManagedGroupRow[] = [];
        for (const [groupKey, list] of grouped.entries()) {
            const first = list[0];
            const desc = (first.raw_description || '').trim();
            const norm = normalizeProductName(desc);

            const exactMatch = existingByNormName.get(norm) || null;
            let similarMatch: any = null;
            if (!exactMatch && norm.length >= 3) {
                let bestScore = 0;
                for (const entry of existingNormList) {
                    const score = diceSimilarity(norm, entry.norm);
                    if (score > bestScore && score >= 0.72) {
                        bestScore = score;
                        similarMatch = entry.prod;
                    }
                }
            }

            const secNorm = normalizeProductName(first.section_category);
            const isFreshExempt =
                first.tax_percentage === 0 ||
                ['verdura', 'fruta', 'carne', 'pollo', 'pescado', 'hortaliza'].some(k => secNorm.includes(k));

            result.push({
                groupKey,
                rawDescription: desc,
                providerCode: first.provider_code || null,
                sectionCategory: first.section_category || null,
                lineCount: list.length,
                mode: exactMatch ? 'link' : 'create',
                linkedProductId: exactMatch ? String(exactMatch.id) : '',
                exactMatchProduct: exactMatch,
                similarMatchProduct: similarMatch,
                name: desc,
                sku: genSku(first.provider_code || null, first.section_category || null),
                cost_price: Number(first.cost_price || 0),
                category_id: findBestCategory(first.section_category),
                unit_id: findBestUnit(first.raw_uom),
                main_warehouse_id: first.warehouse_id || (warehouses[0]?.id ? String(warehouses[0].id) : ''),
                min_stock: 5,
                critical_stock: 2,
                is_tax_exempt: isFreshExempt,
            });
        }
        return result;
    });

    const updateRow = (groupKey: string, patch: Partial<ManagedGroupRow>) => {
        setRows(prev => prev.map(r => (r.groupKey === groupKey ? { ...r, ...patch } : r)));
    };

    const applyBulkCategory = () => {
        if (!bulkCategoryId) return;
        setRows(prev => prev.map(r => (r.mode === 'create' ? { ...r, category_id: bulkCategoryId } : r)));
        toast.success('Categoría aplicada a todos los productos nuevos.');
    };

    const applyBulkUnit = () => {
        if (!bulkUnitId) return;
        setRows(prev => prev.map(r => (r.mode === 'create' ? { ...r, unit_id: bulkUnitId } : r)));
        toast.success('Unidad de medida aplicada a todos los productos nuevos.');
    };

    const applyBulkTax = (exempt: boolean) => {
        setRows(prev => prev.map(r => (r.mode === 'create' ? { ...r, is_tax_exempt: exempt } : r)));
        toast.success(exempt ? 'Todos los productos nuevos marcados como Exentos (0%).' : 'Todos los productos nuevos marcados con IVA 16%.');
    };

    const summary = useMemo(() => {
        const toCreate = rows.filter(r => r.mode === 'create');
        const toLink = rows.filter(r => r.mode === 'link' && r.linkedProductId);
        const pendingLink = rows.filter(r => r.mode === 'link' && !r.linkedProductId);
        const totalLines = rows.reduce((acc, r) => acc + r.lineCount, 0);
        return { toCreate, toLink, pendingLink, totalLines };
    }, [rows]);

    const handleProcessAll = async () => {
        if (summary.pendingLink.length > 0) {
            toast.error(`Tienes ${summary.pendingLink.length} fila(s) en modo "Vincular" sin producto seleccionado.`);
            return;
        }
        if (summary.toCreate.some(r => !r.name.trim() || !r.sku.trim())) {
            toast.error('Todos los productos nuevos deben tener Nombre y SKU.');
            return;
        }

        // Prevent accidental duplicate names within the same batch before sending
        const seenNames = new Map<string, string>();
        for (const r of summary.toCreate) {
            const nn = normalizeProductName(r.name);
            if (seenNames.has(nn)) {
                toast.warning(`"${r.name}" está repetido en el lote; el servidor lo unificará automáticamente en un solo producto.`);
                break;
            }
            seenNames.set(nn, r.groupKey);
        }

        setSaving(true);
        try {
            const resolvedMap: Record<string, any> = {};
            const newlyCreated: any[] = [];

            // 1. Add already-existing linked products
            for (const r of summary.toLink) {
                const prod = allProducts.find(p => String(p.id) === r.linkedProductId);
                if (prod) {
                    resolvedMap[r.groupKey] = prod;
                }
            }

            // 2. Bulk-create new products in ONE idempotent backend transaction
            if (summary.toCreate.length > 0) {
                const payload = {
                    items: summary.toCreate.map(r => ({
                        client_key: r.groupKey,
                        sku: r.sku.trim(),
                        name: r.name.trim(),
                        cost_price: Number(r.cost_price || 0),
                        selling_price: 0,
                        category_id: r.category_id ? parseInt(r.category_id) : null,
                        unit_id: r.unit_id ? parseInt(r.unit_id) : null,
                        main_warehouse_id: r.main_warehouse_id ? parseInt(r.main_warehouse_id) : null,
                        min_stock: Number(r.min_stock || 0),
                        critical_stock: Number(r.critical_stock || 0),
                        is_tax_exempt: r.is_tax_exempt,
                    })),
                };
                const res = await inventoryApi.bulkCreateProducts(payload);
                const data = res.data;
                const seenIds = new Set<number>();
                for (const item of data.results || []) {
                    resolvedMap[item.client_key] = item.product;
                    if (item.created && !seenIds.has(item.product.id)) {
                        seenIds.add(item.product.id);
                        newlyCreated.push(item.product);
                    }
                }
                toast.success(
                    `Listo: ${data.created_count} producto(s) creado(s)${data.reused_count > 0 ? ` y ${data.reused_count} reutilizado(s) sin duplicar` : ''}. Vinculando ${summary.totalLines} línea(s)...`
                );
            } else {
                toast.success(`Vinculando ${summary.toLink.length} producto(s) existente(s) en ${summary.totalLines} línea(s)...`);
            }

            onResolved(resolvedMap, newlyCreated);
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al procesar productos nuevos');
        } finally {
            setSaving(false);
        }
    };

    const inputClass = "w-full px-2.5 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs dark:text-white outline-none focus:ring-2 focus:ring-primary";

    return (
        <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
            {/* Sticky Header */}
            <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-4 shrink-0 shadow-sm">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-bold transition-all"
                    >
                        <ArrowLeft size={18} />
                        <span>Volver al Documento</span>
                    </button>
                    <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block" />
                    <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                        <Layers size={20} />
                    </div>
                    <div>
                        <h3 className="text-lg md:text-xl font-black text-gray-900 dark:text-white tracking-tight">
                            Gestionar y Vincular Productos Nuevos ({rows.length} únicos)
                        </h3>
                        <p className="text-xs text-gray-500">
                            Agrupados automáticamente desde <strong>{summary.totalLines} líneas sin vincular</strong> — cero duplicados en el catálogo.
                        </p>
                    </div>
                </div>
                <button type="button" onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700">
                    <X size={20} />
                </button>
            </div>

            {/* Bulk Quick-Assign Toolbar */}
            <div className="px-6 md:px-8 py-3 bg-white/80 dark:bg-gray-800/80 border-b border-gray-200 dark:border-gray-700 shrink-0">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-500 uppercase text-[10px] tracking-wider">Aplicar a todos los nuevos:</span>
                        <div className="flex items-center gap-1.5">
                            <select
                                className="px-2.5 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs dark:text-white outline-none"
                                value={bulkCategoryId}
                                onChange={e => setBulkCategoryId(e.target.value)}
                            >
                                <option value="">Categoría...</option>
                                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            <button
                                type="button"
                                onClick={applyBulkCategory}
                                disabled={!bulkCategoryId}
                                className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-bold disabled:opacity-40"
                            >
                                Aplicar
                            </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <select
                                className="px-2.5 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs dark:text-white outline-none"
                                value={bulkUnitId}
                                onChange={e => setBulkUnitId(e.target.value)}
                            >
                                <option value="">Unidad...</option>
                                {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                            <button
                                type="button"
                                onClick={applyBulkUnit}
                                disabled={!bulkUnitId}
                                className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-bold disabled:opacity-40"
                            >
                                Aplicar
                            </button>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => applyBulkTax(true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 font-bold"
                        >
                            Todos Exentos (0%)
                        </button>
                        <button
                            type="button"
                            onClick={() => applyBulkTax(false)}
                            className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-bold"
                        >
                            Todos IVA 16%
                        </button>
                    </div>
                </div>
            </div>

            {/* Scrollable Table Body */}
            <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                <div className="max-w-7xl mx-auto bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-x-auto">
                    <table className="w-full text-left min-w-[1050px]">
                        <thead className="bg-gray-50 dark:bg-gray-800/90 text-[10px] font-bold text-gray-500 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700">
                            <tr>
                                <th className="px-4 py-3 w-[20%]">En Documento</th>
                                <th className="px-3 py-3 w-36 text-center">Acción</th>
                                <th className="px-3 py-3 w-[26%]">Producto en Catálogo / Nombre Nuevo</th>
                                <th className="px-3 py-3 w-28">SKU</th>
                                <th className="px-3 py-3 w-36">Categoría</th>
                                <th className="px-3 py-3 w-28">Unidad</th>
                                <th className="px-3 py-3 w-24 text-right">Costo ({currencySymbol})</th>
                                <th className="px-3 py-3 w-24 text-center">IVA</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-xs">
                            {rows.map(row => (
                                <tr
                                    key={row.groupKey}
                                    className={row.mode === 'link' ? 'bg-emerald-50/30 dark:bg-emerald-900/10' : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/40'}
                                >
                                    <td className="px-4 py-3 align-top">
                                        <div className="font-bold text-gray-900 dark:text-white leading-snug">{row.rawDescription}</div>
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                                                {row.lineCount} línea{row.lineCount === 1 ? '' : 's'}
                                            </span>
                                            {row.sectionCategory && (
                                                <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 text-[10px] font-bold uppercase">
                                                    {row.sectionCategory}
                                                </span>
                                            )}
                                            {row.providerCode && (
                                                <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 font-mono text-[10px] text-gray-600 dark:text-gray-300">
                                                    {row.providerCode}
                                                </span>
                                            )}
                                        </div>
                                        {row.exactMatchProduct && (
                                            <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                                <CheckCircle2 size={11} /> Ya existe en catálogo ([{row.exactMatchProduct.sku}])
                                            </div>
                                        )}
                                        {!row.exactMatchProduct && row.similarMatchProduct && row.mode === 'create' && (
                                            <button
                                                type="button"
                                                onClick={() => updateRow(row.groupKey, {
                                                    mode: 'link',
                                                    linkedProductId: String(row.similarMatchProduct.id),
                                                })}
                                                className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-[10px] font-bold transition-colors text-left"
                                                title="Haz clic para vincular al producto existente en lugar de crear otro"
                                            >
                                                <AlertTriangle size={10} className="shrink-0" />
                                                Similar: {row.similarMatchProduct.name} (Vincular)
                                            </button>
                                        )}
                                    </td>
                                    <td className="px-3 py-3 align-top">
                                        <div className="flex bg-gray-100 dark:bg-gray-900 p-0.5 rounded-lg">
                                            <button
                                                type="button"
                                                onClick={() => updateRow(row.groupKey, { mode: 'create' })}
                                                className={`flex-1 py-1 px-1.5 rounded-md text-[10px] font-black transition-all flex items-center justify-center gap-1 ${row.mode === 'create'
                                                    ? 'bg-white dark:bg-gray-700 text-primary shadow-sm'
                                                    : 'text-gray-400'
                                                    }`}
                                            >
                                                <PlusCircle size={11} /> Nuevo
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateRow(row.groupKey, { mode: 'link' })}
                                                className={`flex-1 py-1 px-1.5 rounded-md text-[10px] font-black transition-all flex items-center justify-center gap-1 ${row.mode === 'link'
                                                    ? 'bg-white dark:bg-gray-700 text-emerald-600 shadow-sm'
                                                    : 'text-gray-400'
                                                    }`}
                                            >
                                                <Link2 size={11} /> Exist.
                                            </button>
                                        </div>
                                    </td>
                                    {row.mode === 'link' ? (
                                        <td colSpan={6} className="px-3 py-3 align-top">
                                            <div className="max-w-lg">
                                                <ProductSearchSelect
                                                    products={allProducts}
                                                    selectedId={row.linkedProductId}
                                                    onSelect={(p) => updateRow(row.groupKey, { linkedProductId: String(p.id) })}
                                                    placeholder="Buscar producto existente en catálogo para vincular..."
                                                />
                                            </div>
                                        </td>
                                    ) : (
                                        <>
                                            <td className="px-3 py-3 align-top">
                                                <input
                                                    className={inputClass + ' font-semibold'}
                                                    value={row.name}
                                                    onChange={e => updateRow(row.groupKey, { name: e.target.value })}
                                                    placeholder="Nombre del producto..."
                                                />
                                            </td>
                                            <td className="px-3 py-3 align-top">
                                                <input
                                                    className={inputClass + ' font-mono uppercase'}
                                                    value={row.sku}
                                                    onChange={e => updateRow(row.groupKey, { sku: e.target.value })}
                                                />
                                            </td>
                                            <td className="px-3 py-3 align-top">
                                                <select
                                                    className={inputClass}
                                                    value={row.category_id}
                                                    onChange={e => updateRow(row.groupKey, { category_id: e.target.value })}
                                                >
                                                    <option value="">Sin categoría</option>
                                                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                                </select>
                                            </td>
                                            <td className="px-3 py-3 align-top">
                                                <select
                                                    className={inputClass}
                                                    value={row.unit_id}
                                                    onChange={e => updateRow(row.groupKey, { unit_id: e.target.value })}
                                                >
                                                    <option value="">Sin unidad</option>
                                                    {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                                                </select>
                                            </td>
                                            <td className="px-3 py-3 align-top">
                                                <input
                                                    type="number"
                                                    step="any"
                                                    className={inputClass + ' text-right font-semibold'}
                                                    value={row.cost_price}
                                                    onChange={e => updateRow(row.groupKey, { cost_price: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                                />
                                            </td>
                                            <td className="px-3 py-3 align-top text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => updateRow(row.groupKey, { is_tax_exempt: !row.is_tax_exempt })}
                                                    className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-black uppercase transition-colors ${row.is_tax_exempt
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                                        : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                                                        }`}
                                                >
                                                    {row.is_tax_exempt ? 'Exento 0%' : 'IVA 16%'}
                                                </button>
                                            </td>
                                        </>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600 dark:text-gray-300">
                        <span className="inline-flex items-center gap-1.5 font-bold">
                            <Package size={15} className="text-primary" />
                            {summary.toCreate.length} nuevo{summary.toCreate.length === 1 ? '' : 's'} a crear
                        </span>
                        <span className="text-gray-300">·</span>
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                            <Link2 size={15} />
                            {summary.toLink.length} existente{summary.toLink.length === 1 ? '' : 's'} a vincular
                        </span>
                        <span className="text-gray-300">·</span>
                        <span>Se vincularán <strong>{summary.totalLines} líneas</strong> automáticamente</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2.5 text-xs font-bold text-gray-500 hover:text-gray-700"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={saving || rows.length === 0}
                            onClick={handleProcessAll}
                            className="px-7 py-3 bg-primary hover:bg-primary-hover text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2 disabled:opacity-50 active:scale-95 transition-all"
                        >
                            {saving ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
                            Procesar y Vincular Todos ({rows.length})
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
