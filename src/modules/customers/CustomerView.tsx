import React, { useState, useEffect } from 'react';
import {
    Search,
    Download,
    Plus,
    Building2,
    Phone,
    Edit2,
    Trash2,
    CheckCircle2,
    XCircle,
    Eye,
    ShieldCheck,
    CreditCard,
    AlertTriangle,
    Wallet,
    Sparkles,
    Landmark,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';
import { matchesAnyField } from '../../utils/search';
import CustomerForm from './CustomerForm';
import CustomerDetail from './CustomerDetail';

const fmtUsd = (v: number) =>
    `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtBs = (v: number) =>
    `Bs. ${Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerView() {
    const [customers, setCustomers] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [ivaFilter, setIvaFilter] = useState<'all' | 'special' | 'ordinary'>('all');
    const [onlyOverdue, setOnlyOverdue] = useState(false);

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
    const [detailCustomer, setDetailCustomer] = useState<any>(null);

    const fetchCustomers = async () => {
        setLoading(true);
        try {
            const res = await inventoryApi.getCustomers({ include_kpis: true });
            setCustomers(res.data || []);
        } catch (err) {
            toast.error('Error al cargar el maestro de clientes');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchCustomers();
    }, []);

    const filteredCustomers = customers.filter((c) => {
        const matchesSearch = matchesAnyField(searchQuery, [
            c.legal_name,
            c.trade_name,
            c.rif,
            c.billing_email,
            c.collections_email,
            c.phone,
            c.contact_person,
        ]);
        if (!matchesSearch) return false;
        if (ivaFilter === 'special' && c.iva_condition === 'Contribuyente Ordinario') return false;
        if (ivaFilter === 'ordinary' && c.iva_condition !== 'Contribuyente Ordinario') return false;
        if (onlyOverdue && Number(c.kpis?.overdue_balance_usd || 0) <= 0.009) return false;
        return true;
    });

    // Global KPIs
    const totalPorCobrarUsd = customers.reduce((acc, c) => acc + Number(c.kpis?.total_receivable_usd || 0), 0);
    const totalPorCobrarVes = customers.reduce((acc, c) => acc + Number(c.kpis?.total_receivable_ves || 0), 0);
    const totalVencidoUsd = customers.reduce((acc, c) => acc + Number(c.kpis?.overdue_balance_usd || 0), 0);
    const totalSaldoFavorUsd = customers.reduce((acc, c) => acc + Number(c.kpis?.credit_balance_usd || 0), 0);
    const overdueClientsCount = customers.filter((c) => Number(c.kpis?.overdue_balance_usd || 0) > 0.009).length;

    const handleToggle = async (id: number) => {
        try {
            await inventoryApi.toggleCustomer(id);
            fetchCustomers();
        } catch (err) {
            toast.error('Error al cambiar estado del cliente');
        }
    };

    const handleDelete = async (c: any) => {
        if (!window.confirm(`¿Eliminar definitivamente el cliente "${c.legal_name}"?`)) return;
        try {
            await inventoryApi.deleteCustomer(c.id);
            toast.success('Cliente eliminado');
            fetchCustomers();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'No se pudo eliminar el cliente');
        }
    };

    const handleExportCsv = () => {
        if (filteredCustomers.length === 0) {
            toast.error('No hay clientes para exportar');
            return;
        }
        const headers = [
            'RIF', 'Razón Social', 'Nombre Comercial', 'Dirección Fiscal', 'Teléfono',
            'Correo Facturación', 'Correo Cobranzas', 'Condición IVA', '% Ret. IVA',
            'Aplica ISLR', '% ISLR', 'Condición Pago', 'Días Crédito', 'Límite Crédito USD',
            'Política Crédito', 'Moneda Preferida', 'Saldo Por Cobrar USD', 'Saldo Vencido USD',
            'Saldo a Favor USD', 'Estado'
        ];
        const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const rows = filteredCustomers.map((c) => [
            c.rif,
            c.legal_name,
            c.trade_name || '',
            c.fiscal_address,
            c.phone || '',
            c.billing_email || '',
            c.collections_email || '',
            c.iva_condition,
            c.iva_retention_percentage || 0,
            c.applies_islr_retention ? 'Sí' : 'No',
            c.islr_retention_percentage || 0,
            c.payment_condition,
            c.credit_days,
            Number(c.credit_limit_usd || 0).toFixed(2),
            c.credit_control_policy === 'block' ? 'Bloquear' : 'Advertir',
            c.preferred_currency,
            Number(c.kpis?.total_receivable_usd || 0).toFixed(2),
            Number(c.kpis?.overdue_balance_usd || 0).toFixed(2),
            Number(c.kpis?.credit_balance_usd || 0).toFixed(2),
            c.is_active ? 'Activo' : 'Inactivo',
        ]);
        const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `clientes_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success('Listado de clientes exportado.');
    };

    if (isFormOpen) {
        return (
            <CustomerForm
                customer={selectedCustomer}
                onClose={() => setIsFormOpen(false)}
                onSuccess={() => {
                    setIsFormOpen(false);
                    fetchCustomers();
                }}
            />
        );
    }

    return (
        <div className="p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Page Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1">
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-3">
                        <Building2 size={30} className="text-primary" />
                        Clientes
                    </h1>
                    <p className="text-gray-500 dark:text-gray-400">
                        Maestro comercial, perfil tributario SENIAT, control de crédito y cuentas bancarias de clientes.
                    </p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    <button
                        onClick={handleExportCsv}
                        className="flex items-center gap-2 px-5 py-2.5 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 rounded-xl font-bold hover:bg-gray-50 dark:hover:bg-gray-700 transition-all shadow-sm text-sm"
                    >
                        <Download size={17} />
                        Exportar CSV
                    </button>
                    <button
                        onClick={() => {
                            setSelectedCustomer(null);
                            setIsFormOpen(true);
                        }}
                        className="flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold shadow-lg shadow-green-900/20 transition-all active:scale-95 text-sm"
                    >
                        <Plus size={18} />
                        Nuevo Cliente
                    </button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-3">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-900/15 flex items-center justify-center">
                        <Building2 size={24} className="text-indigo-500" />
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Clientes Registrados</div>
                        <div className="text-2xl font-bold text-gray-900 dark:text-white">{customers.length}</div>
                        <div className="text-xs text-gray-400 mt-0.5">
                            {customers.filter((c) => c.iva_condition !== 'Contribuyente Ordinario').length} Contribuyentes Especiales
                        </div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-3">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/15 flex items-center justify-center">
                        <Wallet size={24} className="text-blue-500" />
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Cartera Por Cobrar</div>
                        <div className="text-2xl font-bold text-gray-900 dark:text-white">{fmtUsd(totalPorCobrarUsd)}</div>
                        <div className="text-xs font-bold text-blue-600 dark:text-blue-400 mt-0.5">{fmtBs(totalPorCobrarVes)}</div>
                    </div>
                </div>

                <div
                    onClick={() => setOnlyOverdue((p) => !p)}
                    className={`bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border transition-all cursor-pointer select-none space-y-3 hover:shadow-md ${
                        onlyOverdue
                            ? 'ring-2 ring-red-500 border-red-300 dark:border-red-700'
                            : 'border-gray-100 dark:border-gray-700'
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/15 flex items-center justify-center">
                            <AlertTriangle size={24} className="text-red-500" />
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                            {onlyOverdue ? 'Activo' : 'Filtrar'}
                        </span>
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Saldo Vencido (Mora)</div>
                        <div className="text-2xl font-bold text-red-600 dark:text-red-400">{fmtUsd(totalVencidoUsd)}</div>
                        <div className="text-xs text-gray-400 mt-0.5">{overdueClientsCount} cliente(s) en mora</div>
                    </div>
                </div>

                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 space-y-3">
                    <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-900/15 flex items-center justify-center">
                        <Sparkles size={24} className="text-teal-500" />
                    </div>
                    <div>
                        <div className="text-sm font-medium text-gray-500 dark:text-gray-400">Anticipos / Saldo a Favor</div>
                        <div className="text-2xl font-bold text-teal-600 dark:text-teal-400">{fmtUsd(totalSaldoFavorUsd)}</div>
                        <div className="text-xs text-gray-400 mt-0.5">Excedentes disponibles</div>
                    </div>
                </div>
            </div>

            {/* Search & Quick Filters */}
            <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-wrap items-center gap-4">
                <div className="relative flex-1 min-w-[260px]">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                        type="text"
                        placeholder="Buscar por Razón Social, alias, RIF, correo o teléfono..."
                        className="w-full pl-11 pr-4 py-2.5 bg-gray-50 dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-gray-700/60 p-1 rounded-xl text-xs font-bold">
                    {[
                        { id: 'all', label: 'Todos' },
                        { id: 'special', label: 'Contrib. Especial' },
                        { id: 'ordinary', label: 'Ordinario' },
                    ].map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setIvaFilter(opt.id as any)}
                            className={`px-3 py-1.5 rounded-lg transition-all ${
                                ivaFilter === opt.id
                                    ? 'bg-white dark:bg-gray-800 text-primary shadow-sm'
                                    : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Table */}
            <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="border-b border-gray-100 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/60">
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase">Cliente / RIF</th>
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase">Perfil Tributario</th>
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase">Crédito / Condición</th>
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase text-right">Por Cobrar</th>
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase text-center">Estado</th>
                                <th className="px-6 py-4 text-[10px] font-black tracking-widest text-gray-400 uppercase text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                            {loading ? (
                                Array.from({ length: 3 }).map((_, i) => (
                                    <tr key={i} className="animate-pulse">
                                        <td colSpan={6} className="px-6 py-10 text-center text-gray-400">
                                            Cargando clientes...
                                        </td>
                                    </tr>
                                ))
                            ) : filteredCustomers.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-6 py-16 text-center text-gray-400">
                                        <Building2 size={44} className="mx-auto mb-3 opacity-20" />
                                        <p className="font-bold">No se encontraron clientes</p>
                                        <p className="text-xs mt-1">Registra un cliente para comenzar a emitir facturas de venta.</p>
                                    </td>
                                </tr>
                            ) : (
                                filteredCustomers.map((c) => {
                                    const kpis = c.kpis || {};
                                    const hasOverdue = Number(kpis.overdue_balance_usd || 0) > 0.009;
                                    const hasCreditBal = Number(kpis.credit_balance_usd || 0) > 0.009;
                                    return (
                                        <motion.tr
                                            layout
                                            key={c.id}
                                            className="group hover:bg-gray-50/80 dark:hover:bg-gray-700/30 transition-colors"
                                        >
                                            <td className="px-6 py-5">
                                                <div className="flex flex-col gap-1">
                                                    <span
                                                        onClick={() => setDetailCustomer(c)}
                                                        className="font-bold text-gray-900 dark:text-white group-hover:text-primary transition-colors cursor-pointer"
                                                    >
                                                        {c.legal_name}
                                                    </span>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                                                            {c.rif}
                                                        </span>
                                                        {c.trade_name && (
                                                            <span className="text-xs text-gray-400">{c.trade_name}</span>
                                                        )}
                                                        {c.phone && (
                                                            <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                                                                <Phone size={10} /> {c.phone}
                                                            </span>
                                                        )}
                                                        {(c.bank_accounts?.length || 0) > 0 && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                                                                <Landmark size={10} /> {c.bank_accounts.length} cta(s)
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-5">
                                                <div className="flex flex-col gap-1">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black w-fit ${
                                                            c.iva_condition !== 'Contribuyente Ordinario'
                                                                ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300'
                                                                : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                                        }`}
                                                    >
                                                        <ShieldCheck size={10} />
                                                        {c.iva_condition !== 'Contribuyente Ordinario' ? 'Especial / Ente Púb.' : 'Ordinario'}
                                                    </span>
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {Number(c.iva_retention_percentage || 0) > 0 && (
                                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300">
                                                                Ret. IVA {Number(c.iva_retention_percentage)}%
                                                            </span>
                                                        )}
                                                        {c.applies_islr_retention && (
                                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300">
                                                                ISLR {Number(c.islr_retention_percentage || 0)}%
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-5">
                                                <div className="flex flex-col gap-1">
                                                    <span className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                                                        <CreditCard size={12} className="text-primary" />
                                                        {c.payment_condition} ({c.credit_days}d)
                                                    </span>
                                                    <div className="text-[11px] text-gray-500">
                                                        Cupo: <strong>{fmtUsd(c.credit_limit_usd)}</strong> ·{' '}
                                                        <span className={c.credit_control_policy === 'block' ? 'text-red-500 font-bold' : 'text-amber-600'}>
                                                            {c.credit_control_policy === 'block' ? 'Bloqueo' : 'Advertir'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-5 text-right whitespace-nowrap">
                                                <div className="font-black text-sm text-gray-900 dark:text-white">
                                                    {fmtUsd(kpis.total_receivable_usd)}
                                                </div>
                                                <div className="flex items-center justify-end gap-1.5 mt-0.5">
                                                    {hasOverdue && (
                                                        <span className="text-[10px] font-black text-red-600 bg-red-50 dark:bg-red-900/20 px-1.5 py-0.5 rounded">
                                                            Mora: {fmtUsd(kpis.overdue_balance_usd)}
                                                        </span>
                                                    )}
                                                    {hasCreditBal && (
                                                        <span className="text-[10px] font-black text-teal-600 bg-teal-50 dark:bg-teal-900/20 px-1.5 py-0.5 rounded">
                                                            Favor: {fmtUsd(kpis.credit_balance_usd)}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-6 py-5 text-center">
                                                <button
                                                    onClick={() => handleToggle(c.id)}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                                                        c.is_active
                                                            ? 'bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 border border-green-100 dark:border-green-800'
                                                            : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-800'
                                                    }`}
                                                >
                                                    {c.is_active ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                                                    {c.is_active ? 'Activo' : 'Inactivo'}
                                                </button>
                                            </td>
                                            <td className="px-6 py-5 text-right">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        onClick={() => setDetailCustomer(c)}
                                                        className="p-2 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-primary hover:text-white transition-all"
                                                        title="Ver Perfil y Estado de Cuenta"
                                                    >
                                                        <Eye size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => {
                                                            setSelectedCustomer(c);
                                                            setIsFormOpen(true);
                                                        }}
                                                        className="p-2 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-blue-500 hover:text-white transition-all"
                                                        title="Editar Cliente"
                                                    >
                                                        <Edit2 size={15} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(c)}
                                                        className="p-2 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-red-500 hover:text-white transition-all"
                                                        title="Eliminar Cliente"
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </motion.tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <AnimatePresence>
                {detailCustomer && (
                    <CustomerDetail
                        customer={detailCustomer}
                        onClose={() => setDetailCustomer(null)}
                        onEdit={(c) => {
                            setDetailCustomer(null);
                            setSelectedCustomer(c);
                            setIsFormOpen(true);
                        }}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}
