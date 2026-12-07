import React, { useState, useEffect } from 'react';
import {
    X,
    Save,
    Building2,
    Phone,
    Mail,
    MapPin,
    CheckCircle2,
    CreditCard,
    ShieldCheck,
    ArrowLeft,
    Plus,
    Trash2,
    Loader2,
    Landmark,
    AlertTriangle,
    User,
} from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { toast } from 'sonner';

interface BankAccountRow {
    id?: number;
    bank_platform: string;
    account_identifier: string;
    account_holder: string;
    currency: 'VES' | 'USD';
    notes?: string;
}

interface CustomerFormProps {
    customer?: any;
    onClose: () => void;
    onSuccess: () => void;
}

const BANK_PLATFORMS = [
    'Banesco',
    'Mercantil',
    'BBVA Provincial',
    'Bancamiga',
    'Banco de Venezuela',
    'BNC',
    'Banco del Tesoro',
    'Zelle',
    'Banesco Panamá',
    'Binance',
    'Facebank',
    'Otro',
];

const USD_PLATFORMS = new Set(['Zelle', 'Banesco Panamá', 'Binance', 'Facebank']);

const PAYMENT_CONDITIONS = [
    { label: 'Contado', days: 0 },
    { label: 'Crédito 7 días', days: 7 },
    { label: 'Crédito 15 días', days: 15 },
    { label: 'Crédito 30 días', days: 30 },
    { label: 'Personalizado', days: null },
];

export default function CustomerForm({ customer, onClose, onSuccess }: CustomerFormProps) {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        rif_prefix: 'J',
        rif_number: '',
        legal_name: '',
        trade_name: '',
        fiscal_address: '',
        phone: '',
        billing_email: '',
        collections_email: '',
        contact_person: '',
        iva_condition: 'Contribuyente Ordinario',
        iva_retention_percentage: 0,
        applies_islr_retention: false,
        islr_retention_percentage: 0,
        payment_condition: 'Contado',
        credit_days: 0,
        credit_limit_usd: 0,
        credit_control_policy: 'warn',
        preferred_currency: 'USD',
        notes: '',
        is_active: true,
    });

    const [bankAccounts, setBankAccounts] = useState<BankAccountRow[]>([]);

    useEffect(() => {
        if (customer) {
            setFormData({
                rif_prefix: customer.rif_prefix || 'J',
                rif_number: customer.rif_number || '',
                legal_name: customer.legal_name || '',
                trade_name: customer.trade_name || '',
                fiscal_address: customer.fiscal_address || '',
                phone: customer.phone || '',
                billing_email: customer.billing_email || '',
                collections_email: customer.collections_email || '',
                contact_person: customer.contact_person || '',
                iva_condition: customer.iva_condition || 'Contribuyente Ordinario',
                iva_retention_percentage: Number(customer.iva_retention_percentage || 0),
                applies_islr_retention: Boolean(customer.applies_islr_retention),
                islr_retention_percentage: Number(customer.islr_retention_percentage || 0),
                payment_condition: customer.payment_condition || 'Contado',
                credit_days: Number(customer.credit_days || 0),
                credit_limit_usd: Number(customer.credit_limit_usd || 0),
                credit_control_policy: customer.credit_control_policy || 'warn',
                preferred_currency: customer.preferred_currency || 'USD',
                notes: customer.notes || '',
                is_active: customer.is_active ?? true,
            });
            setBankAccounts(
                (customer.bank_accounts || []).map((b: any) => ({
                    id: b.id,
                    bank_platform: b.bank_platform || 'Banesco',
                    account_identifier: b.account_identifier || '',
                    account_holder: b.account_holder || '',
                    currency: b.currency === 'USD' ? 'USD' : 'VES',
                    notes: b.notes || '',
                }))
            );
        }
    }, [customer]);

    const handlePaymentConditionChange = (cond: string) => {
        const found = PAYMENT_CONDITIONS.find((p) => p.label === cond);
        setFormData((prev) => ({
            ...prev,
            payment_condition: cond,
            credit_days: found && found.days !== null ? found.days : prev.credit_days,
        }));
    };

    const handleIvaConditionChange = (cond: string) => {
        setFormData((prev) => ({
            ...prev,
            iva_condition: cond,
            iva_retention_percentage:
                cond === 'Contribuyente Ordinario'
                    ? 0
                    : prev.iva_retention_percentage > 0
                    ? prev.iva_retention_percentage
                    : 75,
        }));
    };

    const addBankRow = () => {
        setBankAccounts((prev) => [
            ...prev,
            {
                bank_platform: 'Banesco',
                account_identifier: '',
                account_holder: formData.legal_name || '',
                currency: 'VES',
                notes: '',
            },
        ]);
    };

    const updateBankRow = (idx: number, field: keyof BankAccountRow, value: any) => {
        setBankAccounts((prev) =>
            prev.map((row, i) => {
                if (i !== idx) return row;
                const next = { ...row, [field]: value };
                if (field === 'bank_platform') {
                    next.currency = USD_PLATFORMS.has(value) ? 'USD' : 'VES';
                }
                return next;
            })
        );
    };

    const removeBankRow = (idx: number) => {
        setBankAccounts((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.legal_name.trim()) {
            toast.error('La Razón Social / Nombre Fiscal es obligatoria.');
            return;
        }
        if (!formData.rif_number.trim()) {
            toast.error('Ingresa el número de RIF o Cédula.');
            return;
        }
        if (!formData.fiscal_address.trim()) {
            toast.error('La Dirección Fiscal completa es obligatoria (Providencia SNAT/2011/0071).');
            return;
        }

        const cleanedAccounts = bankAccounts
            .filter((b) => b.bank_platform.trim() && b.account_identifier.trim())
            .map((b) => ({
                bank_platform: b.bank_platform.trim(),
                account_identifier: b.account_identifier.trim(),
                account_holder: (b.account_holder || formData.legal_name).trim(),
                currency: b.currency,
                notes: b.notes?.trim() || null,
            }));

        setLoading(true);
        try {
            const payload = {
                ...formData,
                credit_days: Number(formData.credit_days || 0),
                credit_limit_usd: Number(formData.credit_limit_usd || 0),
                iva_retention_percentage:
                    formData.iva_condition === 'Contribuyente Ordinario'
                        ? 0
                        : Number(formData.iva_retention_percentage || 0),
                islr_retention_percentage: formData.applies_islr_retention
                    ? Number(formData.islr_retention_percentage || 0)
                    : 0,
                bank_accounts: cleanedAccounts,
            };

            if (customer?.id) {
                await inventoryApi.updateCustomer(customer.id, payload);
                toast.success('Cliente actualizado correctamente.');
            } else {
                await inventoryApi.createCustomer(payload);
                toast.success('Cliente registrado correctamente.');
            }
            onSuccess();
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al guardar cliente');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="w-full h-[calc(100vh-73px)] bg-gray-50 dark:bg-gray-900 flex flex-col overflow-hidden animate-in fade-in duration-200">
            <div className="w-full h-full flex flex-col overflow-hidden">
                {/* Sticky Full-Screen Header */}
                <div className="px-6 md:px-8 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between bg-white dark:bg-gray-800 shrink-0 shadow-sm">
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
                            <Building2 size={20} strokeWidth={2.5} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">
                                {customer ? 'Editar Cliente' : 'Nuevo Cliente'}
                            </h2>
                            <p className="text-xs font-medium text-gray-500 mt-0.5">
                                Maestro Comercial, Fiscal (SNAT/2011/0071), Control de Crédito y Cuentas Bancarias
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        type="button"
                        className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl transition-all text-gray-400"
                    >
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                    <div className="flex-1 min-h-0 overflow-y-scroll custom-scrollbar p-6 md:p-8">
                        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 pb-6">
                            {/* Columna Izquierda: 1. Identificación y Datos Fiscales */}
                            <div className="space-y-6 bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                                        <Building2 size={18} className="text-blue-500" strokeWidth={2.5} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black text-gray-700 dark:text-gray-200 uppercase tracking-widest">
                                            1. Identificación y Datos Fiscales
                                        </h3>
                                        <p className="text-[11px] text-gray-400">Requeridos por Providencia SNAT/2011/0071</p>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                            RIF / Cédula de Identidad *
                                        </label>
                                        <div className="flex gap-2">
                                            <select
                                                className="w-24 px-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none font-black text-sm dark:text-white"
                                                value={formData.rif_prefix}
                                                onChange={(e) => setFormData({ ...formData, rif_prefix: e.target.value })}
                                            >
                                                <option value="J">J-</option>
                                                <option value="V">V-</option>
                                                <option value="E">E-</option>
                                                <option value="G">G-</option>
                                                <option value="P">P-</option>
                                            </select>
                                            <input
                                                required
                                                type="text"
                                                placeholder="Ej. 30123456-7"
                                                className="flex-1 px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm font-mono font-bold"
                                                value={formData.rif_number}
                                                onChange={(e) => setFormData({ ...formData, rif_number: e.target.value })}
                                            />
                                        </div>
                                        <p className="text-[11px] text-gray-400 ml-1">
                                            RIF formateado: <strong className="font-mono text-gray-600 dark:text-gray-300">{formData.rif_prefix}-{formData.rif_number || 'XXXXXXXX-X'}</strong>
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                            Razón Social / Nombre Fiscal *
                                        </label>
                                        <input
                                            required
                                            type="text"
                                            placeholder="Ej. Inversiones Ejemplo, C.A."
                                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm font-semibold"
                                            value={formData.legal_name}
                                            onChange={(e) => setFormData({ ...formData, legal_name: e.target.value })}
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                Nombre Comercial / Alias
                                            </label>
                                            <input
                                                type="text"
                                                placeholder="Opcional"
                                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm font-medium"
                                                value={formData.trade_name}
                                                onChange={(e) => setFormData({ ...formData, trade_name: e.target.value })}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                Persona de Contacto
                                            </label>
                                            <div className="relative">
                                                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                                <input
                                                    type="text"
                                                    placeholder="Representante"
                                                    className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm font-medium"
                                                    value={formData.contact_person}
                                                    onChange={(e) => setFormData({ ...formData, contact_person: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                            Dirección Fiscal Completa *
                                        </label>
                                        <div className="relative">
                                            <MapPin className="absolute left-3.5 top-3.5 text-gray-400" size={16} />
                                            <textarea
                                                required
                                                rows={3}
                                                placeholder="Av., Calle, Edificio, Piso, Oficina, Urbanización, Municipio, Estado..."
                                                className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none transition-all dark:text-white text-sm font-medium resize-y"
                                                value={formData.fiscal_address}
                                                onChange={(e) => setFormData({ ...formData, fiscal_address: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">Teléfono</label>
                                            <div className="relative">
                                                <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                                                <input
                                                    type="text"
                                                    placeholder="0212-..."
                                                    className="w-full pl-10 pr-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-medium"
                                                    value={formData.phone}
                                                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">Correo Facturación</label>
                                            <div className="relative">
                                                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                                                <input
                                                    type="email"
                                                    placeholder="facturacion@..."
                                                    className="w-full pl-10 pr-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-medium"
                                                    value={formData.billing_email}
                                                    onChange={(e) => setFormData({ ...formData, billing_email: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">Correo Cobranzas / Ret.</label>
                                            <div className="relative">
                                                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                                                <input
                                                    type="email"
                                                    placeholder="retenciones@..."
                                                    className="w-full pl-10 pr-3 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-medium"
                                                    value={formData.collections_email}
                                                    onChange={(e) => setFormData({ ...formData, collections_email: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 2. Perfil Tributario */}
                                <div className="pt-4 border-t border-gray-100 dark:border-gray-700 space-y-4">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-purple-50 dark:bg-purple-900/20 rounded-xl">
                                            <ShieldCheck size={18} className="text-purple-600 dark:text-purple-400" strokeWidth={2.5} />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-black text-gray-700 dark:text-gray-200 uppercase tracking-widest">
                                                2. Perfil Tributario (Agente de Retención)
                                            </h3>
                                            <p className="text-[11px] text-gray-400">Prellena automáticamente las retenciones esperadas al cobrar</p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                Condición ante el IVA
                                            </label>
                                            <select
                                                className="w-full px-3.5 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-semibold"
                                                value={formData.iva_condition}
                                                onChange={(e) => handleIvaConditionChange(e.target.value)}
                                            >
                                                <option value="Contribuyente Ordinario">Contribuyente Ordinario</option>
                                                <option value="Contribuyente Especial / Ente Público">
                                                    Contribuyente Especial / Ente Público
                                                </option>
                                            </select>
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                % Retención de IVA Habitual
                                            </label>
                                            <select
                                                disabled={formData.iva_condition === 'Contribuyente Ordinario'}
                                                className="w-full px-3.5 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-semibold disabled:opacity-50"
                                                value={formData.iva_retention_percentage}
                                                onChange={(e) =>
                                                    setFormData({ ...formData, iva_retention_percentage: parseFloat(e.target.value) || 0 })
                                                }
                                            >
                                                <option value={0}>0% No aplica</option>
                                                <option value={75}>75% (Estándar Especial)</option>
                                                <option value={100}>100% (Ente Público / 100%)</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="p-4 rounded-2xl bg-purple-50/50 dark:bg-purple-900/15 border border-purple-100 dark:border-purple-800/50 flex flex-wrap items-center justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        applies_islr_retention: !prev.applies_islr_retention,
                                                        islr_retention_percentage: !prev.applies_islr_retention
                                                            ? prev.islr_retention_percentage || 2
                                                            : 0,
                                                    }))
                                                }
                                                className={`w-12 h-6 rounded-full transition-all relative ${
                                                    formData.applies_islr_retention ? 'bg-purple-600' : 'bg-gray-300 dark:bg-gray-600'
                                                }`}
                                            >
                                                <div
                                                    className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${
                                                        formData.applies_islr_retention ? 'translate-x-6' : 'translate-x-0'
                                                    }`}
                                                />
                                            </button>
                                            <div>
                                                <div className="text-xs font-black text-gray-800 dark:text-gray-200 uppercase">
                                                    Aplica Retención de ISLR
                                                </div>
                                                <div className="text-[11px] text-gray-500">
                                                    {formData.applies_islr_retention ? 'Sí retiene ISLR en pagos' : 'No aplica retención ISLR'}
                                                </div>
                                            </div>
                                        </div>

                                        {formData.applies_islr_retention && (
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold text-purple-800 dark:text-purple-300">% ISLR estimado:</span>
                                                <select
                                                    className="px-3 py-2 bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-700 rounded-xl text-sm font-black text-purple-700 dark:text-purple-300 outline-none"
                                                    value={formData.islr_retention_percentage}
                                                    onChange={(e) =>
                                                        setFormData({ ...formData, islr_retention_percentage: parseFloat(e.target.value) || 0 })
                                                    }
                                                >
                                                    <option value={1}>1%</option>
                                                    <option value={2}>2%</option>
                                                    <option value={3}>3%</option>
                                                    <option value={5}>5%</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Columna Derecha: 3. Condiciones Comerciales + 4. Cuentas Bancarias */}
                            <div className="space-y-6">
                                {/* 3. Condiciones Comerciales y Control de Crédito */}
                                <div className="space-y-5 bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl">
                                            <CreditCard size={18} className="text-emerald-600" strokeWidth={2.5} />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-black text-gray-700 dark:text-gray-200 uppercase tracking-widest">
                                                3. Condiciones Comerciales y Control de Crédito
                                            </h3>
                                            <p className="text-[11px] text-gray-400">Calcula vencimientos y valida cupo al facturar</p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">Condición de Pago</label>
                                            <select
                                                className="w-full px-3.5 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-semibold"
                                                value={formData.payment_condition}
                                                onChange={(e) => handlePaymentConditionChange(e.target.value)}
                                            >
                                                {PAYMENT_CONDITIONS.map((pc) => (
                                                    <option key={pc.label} value={pc.label}>
                                                        {pc.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                Días de Vencimiento (dias_credito)
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-bold"
                                                value={formData.credit_days}
                                                onChange={(e) => {
                                                    const d = Math.max(0, parseInt(e.target.value) || 0);
                                                    setFormData({
                                                        ...formData,
                                                        credit_days: d,
                                                        payment_condition:
                                                            d === 0
                                                                ? 'Contado'
                                                                : d === 7
                                                                ? 'Crédito 7 días'
                                                                : d === 15
                                                                ? 'Crédito 15 días'
                                                                : d === 30
                                                                ? 'Crédito 30 días'
                                                                : 'Personalizado',
                                                    });
                                                }}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                                Límite de Crédito en USD ($)
                                            </label>
                                            <div className="relative">
                                                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-black">$</span>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min={0}
                                                    placeholder="0.00"
                                                    className="w-full pl-9 pr-4 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-bold"
                                                    value={formData.credit_limit_usd}
                                                    onChange={(e) =>
                                                        setFormData({ ...formData, credit_limit_usd: parseFloat(e.target.value) || 0 })
                                                    }
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">Moneda Preferida</label>
                                            <select
                                                className="w-full px-3.5 py-3 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-primary outline-none dark:text-white text-sm font-semibold"
                                                value={formData.preferred_currency}
                                                onChange={(e) => setFormData({ ...formData, preferred_currency: e.target.value })}
                                            >
                                                <option value="USD">Dólares (USD $)</option>
                                                <option value="VES">Bolívares (VES Bs.)</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 ml-1">
                                            Política de Control de Crédito
                                        </label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, credit_control_policy: 'warn' })}
                                                className={`p-3.5 rounded-2xl border text-left transition-all ${
                                                    formData.credit_control_policy === 'warn'
                                                        ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-400 text-amber-900 dark:text-amber-200 shadow-sm'
                                                        : 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-500'
                                                }`}
                                            >
                                                <div className="text-xs font-black flex items-center gap-1.5">
                                                    <AlertTriangle size={14} /> Solo Advertir
                                                </div>
                                                <div className="text-[11px] opacity-80 mt-0.5">
                                                    Muestra alerta si excede cupo o tiene mora, pero permite emitir
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData({ ...formData, credit_control_policy: 'block' })}
                                                className={`p-3.5 rounded-2xl border text-left transition-all ${
                                                    formData.credit_control_policy === 'block'
                                                        ? 'bg-red-50 dark:bg-red-900/20 border-red-400 text-red-900 dark:text-red-200 shadow-sm'
                                                        : 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-500'
                                                }`}
                                            >
                                                <div className="text-xs font-black flex items-center gap-1.5">
                                                    <ShieldCheck size={14} /> Bloquear Crédito
                                                </div>
                                                <div className="text-[11px] opacity-80 mt-0.5">
                                                    Bloquea ventas a crédito si excede cupo o tiene facturas vencidas
                                                </div>
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* 4. Cuentas Bancarias del Cliente (1 a muchos) */}
                                <div className="space-y-4 bg-white dark:bg-gray-800 p-6 rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl">
                                                <Landmark size={18} className="text-indigo-500" strokeWidth={2.5} />
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-black text-gray-700 dark:text-gray-200 uppercase tracking-widest">
                                                    4. Cuentas Bancarias del Cliente
                                                </h3>
                                                <p className="text-[11px] text-gray-400">
                                                    Bancos / plataformas desde donde paga habitualmente
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={addBankRow}
                                            className="flex items-center gap-1.5 px-3.5 py-2 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-xl transition-all text-xs font-bold"
                                        >
                                            <Plus size={14} /> Agregar Cuenta
                                        </button>
                                    </div>

                                    {bankAccounts.length === 0 ? (
                                        <div className="py-6 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-2xl flex flex-col items-center justify-center text-gray-400 gap-1.5">
                                            <Landmark size={24} className="opacity-40" />
                                            <span className="text-xs font-medium">Sin cuentas bancarias registradas</span>
                                            <span className="text-[11px]">Agrega Banesco, Mercantil, Zelle, Binance, etc.</span>
                                        </div>
                                    ) : (
                                        <div className="space-y-3 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                                            {bankAccounts.map((acc, idx) => (
                                                <div
                                                    key={idx}
                                                    className="p-3.5 bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700 rounded-2xl space-y-2.5"
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <select
                                                            className="w-44 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold dark:text-white outline-none"
                                                            value={acc.bank_platform}
                                                            onChange={(e) => updateBankRow(idx, 'bank_platform', e.target.value)}
                                                        >
                                                            {BANK_PLATFORMS.map((bp) => (
                                                                <option key={bp} value={bp}>
                                                                    {bp}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <select
                                                            className="w-20 px-2 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-black dark:text-white outline-none"
                                                            value={acc.currency}
                                                            onChange={(e) => updateBankRow(idx, 'currency', e.target.value)}
                                                        >
                                                            <option value="VES">VES</option>
                                                            <option value="USD">USD</option>
                                                        </select>
                                                        <input
                                                            type="text"
                                                            placeholder="N° Cuenta / Correo Zelle / Teléf. Pago Móvil"
                                                            className="flex-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-medium dark:text-white outline-none"
                                                            value={acc.account_identifier}
                                                            onChange={(e) => updateBankRow(idx, 'account_identifier', e.target.value)}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => removeBankRow(idx)}
                                                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-white dark:hover:bg-gray-800 rounded-xl transition-all"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                    <input
                                                        type="text"
                                                        placeholder="Titular / RIF de la cuenta"
                                                        className="w-full px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-medium dark:text-white outline-none"
                                                        value={acc.account_holder}
                                                        onChange={(e) => updateBankRow(idx, 'account_holder', e.target.value)}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* Estado Toggle */}
                                    <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700 rounded-2xl">
                                        <div className="flex items-center gap-3">
                                            <div
                                                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                                    formData.is_active
                                                        ? 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                                                        : 'bg-gray-200 text-gray-500 dark:bg-gray-700'
                                                }`}
                                            >
                                                {formData.is_active ? <CheckCircle2 size={18} /> : <X size={18} />}
                                            </div>
                                            <div>
                                                <div className="text-xs font-black text-gray-900 dark:text-white uppercase">
                                                    Estado del Cliente
                                                </div>
                                                <div className="text-[11px] text-gray-500">
                                                    {formData.is_active ? 'Habilitado para facturación' : 'Cliente deshabilitado'}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, is_active: !formData.is_active })}
                                            className={`w-12 h-6 rounded-full transition-all relative ${
                                                formData.is_active ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'
                                            }`}
                                        >
                                            <div
                                                className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${
                                                    formData.is_active ? 'translate-x-6' : 'translate-x-0'
                                                }`}
                                            />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Sticky Footer */}
                    <div className="px-6 md:px-8 py-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.03)]">
                        <div className="max-w-6xl mx-auto flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-6 py-3 text-sm font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl transition-all"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={loading}
                                className="bg-primary hover:bg-primary-hover text-white px-8 py-3 rounded-xl flex items-center gap-2 shadow-lg shadow-primary/20 transition-all active:scale-95 text-sm font-black uppercase tracking-widest disabled:opacity-50"
                            >
                                {loading ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                                <span>{customer ? 'Actualizar Cliente' : 'Guardar Cliente'}</span>
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
