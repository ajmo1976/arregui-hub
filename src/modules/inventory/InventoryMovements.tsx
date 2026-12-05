import React, { useState, useEffect, useCallback } from 'react';
import {
    Plus,
    ArrowDownCircle,
    ArrowUpCircle,
    History,
    Filter,
    Loader2,
    Warehouse,
    User,
    Search,
    Download,
    Calendar,
    SlidersHorizontal,
    X,
    RotateCcw,
    DollarSign
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';
import StockAdjustmentModal from './StockAdjustmentModal';
import { matchesAnyField } from '../../utils/search';
import { useCurrency } from '../../contexts/CurrencyContext';

export default function InventoryMovements() {
    const { formatPrice, canShowPrices } = useCurrency();
    const [movements, setMovements] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [categories, setCategories] = useState<any[]>([]);
    const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);

    // Filter panel & query states (Tipo de movimiento & Fecha)
    const [showFilters, setShowFilters] = useState(false);
    const [movementType, setMovementType] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [appliedFilters, setAppliedFilters] = useState({
        movement_type: '',
        start_date: '',
        end_date: ''
    });

    const fetchMovements = useCallback(async (filters?: { movement_type?: string; start_date?: string; end_date?: string }) => {
        try {
            setLoading(true);
            const active = filters ?? appliedFilters;
            const params: Record<string, any> = { limit: 1000 };
            if (active.movement_type) params.movement_type = active.movement_type;
            if (active.start_date) params.start_date = active.start_date;
            if (active.end_date) params.end_date = active.end_date;

            const movRes = await inventoryApi.getMovements(params);
            setMovements(movRes.data);
        } catch (err) {
            toast.error('Error al cargar movimientos');
        } finally {
            setLoading(false);
        }
    }, [appliedFilters]);

    useEffect(() => {
        const init = async () => {
            try {
                setLoading(true);
                const [movRes, catRes] = await Promise.all([
                    inventoryApi.getMovements({ limit: 1000 }),
                    inventoryApi.getCategories()
                ]);
                setMovements(movRes.data);
                setCategories(catRes.data);
            } catch (err) {
                toast.error('Error al cargar datos');
            } finally {
                setLoading(false);
            }
        };
        init();
    }, []);

    const handleApplyFilters = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (startDate && endDate && startDate > endDate) {
            toast.error('La fecha inicial no puede ser mayor a la fecha final.');
            return;
        }
        const nextFilters = {
            movement_type: movementType,
            start_date: startDate,
            end_date: endDate
        };
        setAppliedFilters(nextFilters);
        fetchMovements(nextFilters);
    };

    const handleClearFilters = () => {
        setMovementType('');
        setStartDate('');
        setEndDate('');
        const emptyFilters = { movement_type: '', start_date: '', end_date: '' };
        setAppliedFilters(emptyFilters);
        fetchMovements(emptyFilters);
    };

    const activeFilterCount = [
        appliedFilters.movement_type,
        appliedFilters.start_date,
        appliedFilters.end_date
    ].filter(Boolean).length;

    const filteredMovements = movements.filter(m => {
        const matchesSearch = matchesAnyField(search, [
            m.product_name,
            m.product_sku,
            m.product_barcode,
            m.source,
            m.reason?.name,
            m.observations
        ]);

        const prodCatId = m.product_category_id ?? m.product?.category_id;
        const matchesCategory = categoryFilter === '' || prodCatId?.toString() === categoryFilter;

        return matchesSearch && matchesCategory;
    });

    const getMovementUnitCost = (m: any) => Number(m.cost_at_time ?? 0);
    const getMovementTotalCost = (m: any) => {
        if (m.total_cost !== undefined && m.total_cost !== null) {
            return Number(m.total_cost);
        }
        return Number(m.quantity ?? 0) * getMovementUnitCost(m);
    };

    const totalEntradasCost = filteredMovements
        .filter(m => m.type === 'Entrada')
        .reduce((acc, m) => acc + getMovementTotalCost(m), 0);

    const totalSalidasCost = filteredMovements
        .filter(m => m.type === 'Salida')
        .reduce((acc, m) => acc + getMovementTotalCost(m), 0);

    const exportToCSV = () => {
        if (filteredMovements.length === 0) {
            toast.error("No hay movimientos para exportar.");
            return;
        }
        try {
            toast.info("Generando reporte...");
            const headers = canShowPrices
                ? ["Fecha", "Tipo", "Origen/Motivo", "Producto", "Depósito", "Cantidad", "Costo Unit.", "Costo Total", "Usuario"]
                : ["Fecha", "Tipo", "Origen/Motivo", "Producto", "Depósito", "Cantidad", "Usuario"];
            const escapeCell = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
            const rows = filteredMovements.map((m: any) => {
                const catName = m.product_category_name
                    || (m.product?.category
                        ? (m.product.category.parent ? `${m.product.category.parent.name} > ${m.product.category.name}` : m.product.category.name)
                        : '---');
                const dateStr = m.timestamp ? new Date(m.timestamp).toLocaleString('es-ES') : '';
                const sign = m.type === 'Entrada' ? '+' : '-';
                const unitCost = getMovementUnitCost(m);
                const totalCost = getMovementTotalCost(m);

                const baseRow = [
                    dateStr,
                    m.type || '',
                    m.reason?.name || m.source || '',
                    `[${catName}] ${m.product_name || 'N/A'}`,
                    m.warehouse_name || 'N/A',
                    `${sign}${m.quantity ?? 0}`,
                ];
                if (canShowPrices) {
                    baseRow.push(unitCost.toFixed(2), `${sign}${totalCost.toFixed(2)}`);
                }
                baseRow.push(m.user_name || 'Admin');
                return baseRow;
            });
            const csvContent = '\uFEFF' + [
                headers.map(escapeCell).join(','),
                ...rows.map(r => r.map(escapeCell).join(','))
            ].join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `movimientos_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            toast.success("Reporte descargado exitosamente.");
        } catch (err) {
            console.error(err);
            toast.error("Error al exportar reporte.");
        }
    };

    return (
        <div className="space-y-6">
            {/* Actions */}
            <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
                <div className="flex gap-4 items-center">
                    <h3 className="text-xl font-bold flex items-center gap-2 text-gray-900 dark:text-white whitespace-nowrap">
                        <History size={24} className="text-primary" />
                        Historial de Movimientos
                    </h3>
                </div>

                <div className="flex flex-wrap flex-1 gap-3 w-full lg:w-auto">
                    <div className="relative flex-1 min-w-[200px] max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                        <input
                            type="text"
                            placeholder="Buscar movimientos..."
                            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3">
                        <Filter size={18} className="text-gray-400" />
                        <select
                            className="bg-transparent py-2.5 text-sm outline-none text-gray-700 dark:text-gray-300"
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                        >
                            <option value="">Categorías</option>
                            {categories.map(c => <option key={c.id} value={c.id.toString()}>{c.name}</option>)}
                        </select>
                    </div>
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
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <button
                        onClick={exportToCSV}
                        className="flex items-center gap-2 px-4 py-2.5 text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                    >
                        <Download size={18} />
                        Exportar
                    </button>
                    <button
                        onClick={() => setShowAdjustmentModal(true)}
                        className="flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-full shadow-md shadow-green-900/10 transition-all hover:shadow-lg active:scale-95"
                    >
                        <Plus size={18} />
                        Registrar Movimiento
                    </button>
                </div>
            </div>

            {/* Filter Panel (Tipo de Movimiento & Fecha) */}
            {showFilters && (
                <form
                    onSubmit={handleApplyFilters}
                    className="bg-white dark:bg-gray-800 p-5 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 animate-in fade-in slide-in-from-top-2 duration-200"
                >
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <Calendar size={18} className="text-primary" />
                            <h4 className="text-sm font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                                Consulta por Tipo de Movimiento y Fecha
                            </h4>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowFilters(false)}
                            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg transition-colors"
                            title="Ocultar filtros"
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-tight">
                                Tipo de Movimiento
                            </label>
                            <select
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                value={movementType}
                                onChange={(e) => setMovementType(e.target.value)}
                            >
                                <option value="">Todos (Entradas y Salidas)</option>
                                <option value="Entrada">Entrada</option>
                                <option value="Salida">Salida</option>
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-tight">
                                Fecha Desde
                            </label>
                            <input
                                type="date"
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-tight">
                                Fecha Hasta
                            </label>
                            <input
                                type="date"
                                className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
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
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 text-sm font-bold rounded-xl transition-all"
                                title="Limpiar filtros"
                            >
                                <RotateCcw size={16} />
                                Limpiar
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* Active Filter Badges & Cost Summary */}
            {!loading && (canShowPrices || activeFilterCount > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-gray-800 px-5 py-3.5 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-gray-500 dark:text-gray-400">
                            {filteredMovements.length} movimiento{filteredMovements.length === 1 ? '' : 's'}
                        </span>
                        {appliedFilters.movement_type && (
                            <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-bold">
                                Tipo: {appliedFilters.movement_type}
                            </span>
                        )}
                        {appliedFilters.start_date && (
                            <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-bold">
                                Desde: {appliedFilters.start_date}
                            </span>
                        )}
                        {appliedFilters.end_date && (
                            <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-bold">
                                Hasta: {appliedFilters.end_date}
                            </span>
                        )}
                        {activeFilterCount > 0 && (
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className="inline-flex items-center gap-1 text-gray-400 hover:text-red-500 font-bold ml-1 transition-colors"
                            >
                                <X size={14} />
                                Quitar filtros
                            </button>
                        )}
                    </div>

                    {canShowPrices && (
                        <div className="flex flex-wrap items-center gap-5 text-sm">
                            <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Costo Entradas:</span>
                                <span className="font-bold text-green-600 dark:text-green-400">+{formatPrice(totalEntradasCost)}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Costo Salidas:</span>
                                <span className="font-bold text-orange-600 dark:text-orange-400">-{formatPrice(totalSalidasCost)}</span>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Movements List */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                {loading ? (
                    <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" size={40} /></div>
                ) : filteredMovements.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-gray-400 space-y-4">
                        <History size={64} strokeWidth={1.5} />
                        <p className="text-lg">No se encontraron movimientos</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-gray-50 dark:bg-gray-700/50">
                                <tr>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Fecha & Hora</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Tipo</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Origen/Motivo</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Producto</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Depósito</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Cantidad</th>
                                    {canShowPrices && (
                                        <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">
                                            <span className="inline-flex items-center gap-1 justify-end">
                                                <DollarSign size={13} />
                                                Costo
                                            </span>
                                        </th>
                                    )}
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Usuario</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                {filteredMovements.map(m => {
                                    const unitCost = getMovementUnitCost(m);
                                    const totalCost = getMovementTotalCost(m);
                                    const isEntrada = m.type === 'Entrada';
                                    return (
                                        <tr key={m.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="text-sm font-medium text-gray-900 dark:text-white">{new Date(m.timestamp).toLocaleDateString()}</div>
                                                <div className="text-xs text-gray-500">{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold w-fit ${isEntrada ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'
                                                    }`}>
                                                    {isEntrada ? <ArrowDownCircle size={14} /> : <ArrowUpCircle size={14} />}
                                                    {m.type}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="text-sm text-gray-600 dark:text-gray-400 font-bold uppercase tracking-tight">
                                                    {m.reason?.name || m.source}
                                                </div>
                                                <div className="text-xs text-gray-500 truncate max-w-[200px] italic">{m.observations || 'Sin observaciones'}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="font-semibold text-gray-900 dark:text-white capitalize truncate max-w-[200px]">{m.product_name}</div>
                                                <div className="text-[10px] text-gray-500 font-mono">{m.product_sku}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                                                    <Warehouse size={14} className="text-gray-400" />
                                                    {m.warehouse_name}
                                                </div>
                                            </td>
                                            <td className={`px-6 py-4 text-right font-bold text-lg whitespace-nowrap ${isEntrada ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`}>
                                                {isEntrada ? '+' : '-'}{m.quantity}
                                            </td>
                                            {canShowPrices && (
                                                <td className="px-6 py-4 text-right whitespace-nowrap">
                                                    <div className={`font-bold text-sm ${isEntrada ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`}>
                                                        {isEntrada ? '+' : '-'}{formatPrice(totalCost)}
                                                    </div>
                                                    <div className="text-[11px] text-gray-500">
                                                        c/u: {formatPrice(unitCost)}
                                                    </div>
                                                </td>
                                            )}
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                                                    <User size={14} className="text-gray-400" />
                                                    {m.user_name}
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

            {showAdjustmentModal && (
                <StockAdjustmentModal
                    onClose={() => setShowAdjustmentModal(false)}
                    onSuccess={() => {
                        setShowAdjustmentModal(false);
                        fetchMovements();
                    }}
                />
            )}
        </div>
    );
}
