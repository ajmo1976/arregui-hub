import React, { useState, useEffect } from 'react';
import {
    X,
    Plus,
    Pencil,
    Trash2,
    Check,
    Loader2,
    Search,
    Percent,
    ShieldCheck,
    ArrowLeft
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

export interface IslrConcept {
    id: number;
    code: string;
    description: string;
    retention_percentage: number;
    sustraendo: number;
    is_active: boolean;
}

interface Props {
    onClose: () => void;
    onChanged?: (concepts: IslrConcept[]) => void;
}

export default function IslrConceptsModal({ onClose, onChanged }: Props) {
    const [concepts, setConcepts] = useState<IslrConcept[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState('');

    // New concept form
    const [newForm, setNewForm] = useState({
        code: '',
        description: '',
        retention_percentage: 0,
        sustraendo: 0,
    });

    // Inline editing state
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editForm, setEditForm] = useState({
        code: '',
        description: '',
        retention_percentage: 0,
        sustraendo: 0,
    });

    const loadConcepts = async () => {
        setLoading(true);
        try {
            const res = await inventoryApi.getIslrConcepts();
            setConcepts(res.data);
            onChanged?.(res.data);
        } catch {
            toast.error('Error al cargar conceptos de retención ISLR');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadConcepts();
    }, []);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newForm.code.trim() || !newForm.description.trim()) {
            toast.error('Ingresa el código y la descripción del concepto');
            return;
        }
        setSaving(true);
        try {
            await inventoryApi.createIslrConcept({
                code: newForm.code.trim(),
                description: newForm.description.trim(),
                retention_percentage: Number(newForm.retention_percentage || 0),
                sustraendo: Number(newForm.sustraendo || 0),
                is_active: true,
            });
            setNewForm({ code: '', description: '', retention_percentage: 0, sustraendo: 0 });
            toast.success('Concepto de retención ISLR agregado.');
            await loadConcepts();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al crear concepto');
        } finally {
            setSaving(false);
        }
    };

    const startEdit = (c: IslrConcept) => {
        setEditingId(c.id);
        setEditForm({
            code: c.code,
            description: c.description,
            retention_percentage: Number(c.retention_percentage || 0),
            sustraendo: Number(c.sustraendo || 0),
        });
    };

    const handleSaveEdit = async (id: number) => {
        if (!editForm.code.trim() || !editForm.description.trim()) {
            toast.error('El código y la descripción no pueden estar vacíos');
            return;
        }
        setSaving(true);
        try {
            await inventoryApi.updateIslrConcept(id, {
                code: editForm.code.trim(),
                description: editForm.description.trim(),
                retention_percentage: Number(editForm.retention_percentage || 0),
                sustraendo: Number(editForm.sustraendo || 0),
            });
            setEditingId(null);
            toast.success('Concepto actualizado.');
            await loadConcepts();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al actualizar concepto');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (c: IslrConcept) => {
        if (!window.confirm(`¿Eliminar el concepto [${c.code}] ${c.description}?`)) return;
        setSaving(true);
        try {
            await inventoryApi.deleteIslrConcept(c.id);
            toast.success(`Concepto ${c.code} eliminado.`);
            await loadConcepts();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'No se pudo eliminar el concepto');
        } finally {
            setSaving(false);
        }
    };

    const filtered = concepts.filter(c => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return c.code.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
    });

    const inputClass = "w-full px-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs dark:text-white outline-none focus:ring-2 focus:ring-primary";

    return (
        <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="w-full h-full flex flex-col overflow-hidden">
                {/* Sticky Inline Header */}
                <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between shrink-0 shadow-sm">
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
                        <div className="w-10 h-10 rounded-xl bg-purple-600/15 text-purple-700 dark:text-purple-400 flex items-center justify-center shrink-0">
                            <ShieldCheck size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg md:text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                Impuestos — Conceptos de Retención ISLR
                            </h3>
                            <p className="text-xs text-gray-500">
                                Catálogo editable de códigos SENIAT, porcentaje de retención y sustraendo asignables a cada proveedor.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                    <div className="max-w-6xl mx-auto space-y-6 pb-4">
                        {/* Add New Concept Form */}
                        <form
                            onSubmit={handleCreate}
                            className="p-5 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm"
                        >
                    <div className="text-[11px] font-black uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2.5 flex items-center gap-1.5">
                        <Plus size={13} className="text-primary" /> Agregar Nuevo Concepto de Retención
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-2">
                            <label className="text-[10px] font-bold text-gray-500 uppercase">Código *</label>
                            <input
                                required
                                placeholder="Ej: 075"
                                className={inputClass + ' mt-1 font-mono font-bold'}
                                value={newForm.code}
                                onChange={e => setNewForm({ ...newForm, code: e.target.value })}
                            />
                        </div>
                        <div className="sm:col-span-5">
                            <label className="text-[10px] font-bold text-gray-500 uppercase">Descripción *</label>
                            <input
                                required
                                placeholder="Ej: HONORARIOS PROFESIONALES (PJD)"
                                className={inputClass + ' mt-1'}
                                value={newForm.description}
                                onChange={e => setNewForm({ ...newForm, description: e.target.value })}
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="text-[10px] font-bold text-gray-500 uppercase">% Retención</label>
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={100}
                                className={inputClass + ' mt-1 text-right font-bold'}
                                value={newForm.retention_percentage}
                                onChange={e => setNewForm({ ...newForm, retention_percentage: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="text-[10px] font-bold text-gray-500 uppercase">Sustraendo (Bs.)</label>
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                className={inputClass + ' mt-1 text-right font-bold'}
                                value={newForm.sustraendo}
                                onChange={e => setNewForm({ ...newForm, sustraendo: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                            />
                        </div>
                        <div className="sm:col-span-1">
                            <button
                                type="submit"
                                disabled={saving}
                                className="w-full py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow flex items-center justify-center gap-1 disabled:opacity-50"
                                title="Agregar concepto"
                            >
                                {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={15} />}
                            </button>
                        </div>
                    </div>
                </form>

                {/* Search + Table */}
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between gap-3">
                        <div className="relative flex-1 max-w-md">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Buscar por código o descripción..."
                                className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-xs dark:text-white outline-none focus:ring-2 focus:ring-primary"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                            />
                        </div>
                        <span className="text-xs font-bold text-gray-500">
                            {filtered.length} concepto{filtered.length === 1 ? '' : 's'}
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        {loading ? (
                            <div className="py-16 flex justify-center">
                                <Loader2 className="animate-spin text-primary" size={28} />
                            </div>
                        ) : (
                            <table className="w-full text-left text-xs">
                                <thead className="bg-gray-50 dark:bg-gray-800 text-[10px] font-bold text-gray-500 uppercase sticky top-0 z-10">
                                    <tr>
                                        <th className="px-4 py-3 w-24">Código</th>
                                        <th className="px-4 py-3">Descripción</th>
                                        <th className="px-4 py-3 w-28 text-right">% Retención</th>
                                        <th className="px-4 py-3 w-32 text-right">Sustraendo</th>
                                        <th className="px-4 py-3 w-24 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                    {filtered.map(c => {
                                        const isEditing = editingId === c.id;
                                        return (
                                            <tr key={c.id} className={isEditing ? 'bg-purple-50/60 dark:bg-purple-900/15' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'}>
                                                <td className="px-4 py-2.5 font-mono font-bold text-gray-900 dark:text-white">
                                                    {isEditing ? (
                                                        <input
                                                            className={inputClass + ' font-mono font-bold'}
                                                            value={editForm.code}
                                                            onChange={e => setEditForm({ ...editForm, code: e.target.value })}
                                                        />
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800">{c.code}</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-gray-800 dark:text-gray-200">
                                                    {isEditing ? (
                                                        <input
                                                            className={inputClass}
                                                            value={editForm.description}
                                                            onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                                                        />
                                                    ) : (
                                                        <span className="font-medium">{c.description}</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-right font-bold text-purple-700 dark:text-purple-300">
                                                    {isEditing ? (
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            min={0}
                                                            max={100}
                                                            className={inputClass + ' text-right font-bold'}
                                                            value={editForm.retention_percentage}
                                                            onChange={e => setEditForm({ ...editForm, retention_percentage: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                                        />
                                                    ) : (
                                                        <span className="inline-flex items-center gap-0.5">
                                                            {Number(c.retention_percentage || 0).toFixed(2)}<Percent size={10} />
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-right font-mono font-semibold text-gray-700 dark:text-gray-300">
                                                    {isEditing ? (
                                                        <input
                                                            type="number"
                                                            step="0.01"
                                                            min={0}
                                                            className={inputClass + ' text-right font-mono'}
                                                            value={editForm.sustraendo}
                                                            onChange={e => setEditForm({ ...editForm, sustraendo: e.target.value === '' ? 0 : parseFloat(e.target.value) })}
                                                        />
                                                    ) : (
                                                        Number(c.sustraendo || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                                    {isEditing ? (
                                                        <div className="inline-flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                disabled={saving}
                                                                onClick={() => handleSaveEdit(c.id)}
                                                                className="p-1.5 bg-primary text-white rounded-lg hover:bg-primary-hover"
                                                                title="Guardar cambios"
                                                            >
                                                                <Check size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingId(null)}
                                                                className="p-1.5 bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-lg"
                                                                title="Cancelar"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="inline-flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => startEdit(c)}
                                                                className="p-1.5 text-gray-400 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
                                                                title="Editar concepto"
                                                            >
                                                                <Pencil size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={saving}
                                                                onClick={() => handleDelete(c)}
                                                                className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                                                                title="Eliminar concepto"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {filtered.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-10 text-center text-gray-400">
                                                No se encontraron conceptos de retención.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 md:px-8 py-3.5 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0">
                    <div className="max-w-6xl mx-auto flex items-center justify-between text-[11px] text-gray-500">
                        <span>Fórmula SENIAT (PNR/PJD): <strong>Retención ISLR = (Base Imponible × % Ret.) − Sustraendo</strong></span>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-5 py-2 bg-gray-900 dark:bg-gray-700 text-white rounded-xl text-xs font-bold hover:opacity-90"
                        >
                            Volver a Proveedores
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
