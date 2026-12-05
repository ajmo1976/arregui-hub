import React, { useState, useEffect, useRef } from 'react';
import {
    Bell,
    Home,
    Layers,
    TrendingUp,
    DollarSign,
    Plus,
    Calendar,
    Trash2,
    X,
    Mail,
    Save,
    CreditCard,
    Activity,
    Landmark,
    Percent,
    ShieldCheck,
    Building2,
    Upload,
    Image as ImageIcon,
    Phone,
    MapPin,
    Loader2
} from 'lucide-react';
import { inventoryApi, BACKEND_URL } from '../../services/api';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { useCurrency } from '../../contexts/CurrencyContext';

const MAIN_CATEGORIES = [
    { id: 'empresa', label: 'Empresa / Datos Fiscales', icon: Building2 },
    { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
    { id: 'restaurante', label: 'Restaurante', icon: Home },
];

const PARAMETER_GROUPS = [
    { id: 'prices', label: 'Precios Plato', icon: DollarSign, active: true },
    { id: 'tasa', label: 'Tasa BCV', icon: TrendingUp },
    { id: 'bank', label: 'Lista de Bancos', icon: Landmark },
    { id: 'account_type', label: 'Tipos de Cuenta', icon: Layers },
    { id: 'payment_method', label: 'Métodos de Pago', icon: CreditCard },
    { id: 'event_status', label: 'Estados de Evento', icon: Activity },
    { id: 'tax_rate', label: 'Impuestos (IVA)', icon: Percent },
    { id: 'retenciones', label: 'Retenciones SENIAT', icon: ShieldCheck },
];

const MEAL_TYPES_MAP: Record<string, string> = {
    'almuerzo_comedor': 'Almuerzos Comedor',
    'cenas_choferes': 'Cenas (Choferes)',
    'cenas_quintas': 'Cenas (Quintas)',
    'almuerzos_pilotos': 'Almuerzos (Pilotos)',
    'sistemas_cep': 'Sist. CEP (Sistemas CEP)',
    'seguridad_plc': 'Seg. PLC (Seguridad PLC)',
    'seguridad_ruices': 'Seguridad AG. PCV Los Ruices',
    'seguridad_central': 'Seguridad Central Operaciones CEP',
    'plc': 'PLC',
    'sm_almuerzos': 'SM (Almuerzos)',
    'sm_cenas': 'SM (Cenas)',
    'sm_sobre_cenas': 'SM (Sobre Cenas)',
    'col_norte': 'Col Norte',
    'concentrados': 'Concentrados',
    'col_norte_ext': 'Col Norte (EXT)',
    'col_sur': 'Col Sur',
    'ESTANDAR': 'Estándar (Legacy)',
    'SOBRE_CENA': 'Sobre Cena (Legacy)',
};

export default function SystemSettings() {
    const { refreshRate } = useCurrency();
    const [loading, setLoading] = useState(false);
    const [activeMainTab, setActiveMainTab] = useState('empresa');
    const [activeParamTab, setActiveParamTab] = useState('prices');
    const stampInputRef = useRef<HTMLInputElement | null>(null);

    const [companyFiscal, setCompanyFiscal] = useState({
        legal_name: 'INVERSIONES ARREGUI, C.A.',
        rif: 'J-00206701-2',
        fiscal_address: 'Avenida Los Palos Grandes 3ra, entre tercera y cuarta transversal, quinta Naranjal N° 27, Sector Los Palos Grandes, Municipio Chacao, Estado Miranda, Caracas, Venezuela.',
        fiscal_phone: '(0212) 202.37.60',
        signature_stamp_url: '' as string,
    });
    const [savingCompany, setSavingCompany] = useState(false);
    const [uploadingStamp, setUploadingStamp] = useState(false);

    const [prices, setPrices] = useState<any[]>([]);
    const [config, setConfig] = useState({
        smtp_server: '',
        smtp_port: 587,
        smtp_user: '',
        smtp_password: '',
        smtp_from_email: '',
        admin_emails: ''
    });

    const [newPrice, setNewPrice] = useState({
        type: 'almuerzo_comedor',
        price: 0,
        effective_date: new Date().toISOString().split('T')[0]
    });
    const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
    const [selectedConceptOption, setSelectedConceptOption] = useState('almuerzo_comedor');

    const [rates, setRates] = useState<any[]>([]);
    const [lastSync, setLastSync] = useState<string | null>(null);
    const [retentionConfig, setRetentionConfig] = useState({
        is_special_taxpayer: true,
        iva_last_correlative: 0,
        tax_unit_value: 43.0,
        next_preview: '',
    });
    const [savingRetention, setSavingRetention] = useState(false);

    const [sysParams, setSysParams] = useState<any[]>([]);
    const [isParamModalOpen, setIsParamModalOpen] = useState(false);
    const [editingParam, setEditingParam] = useState<any>(null);
    const [paramFormData, setParamFormData] = useState({
        name: '',
        value: '',
        description: '',
        is_active: true
    });

    useEffect(() => {
        if (activeParamTab === 'prices') fetchPrices();
        else if (activeParamTab === 'tasa') fetchRates();
        else if (activeParamTab === 'retenciones') fetchRetentionConfig();
        else fetchParams(activeParamTab);
        fetchConfig();
        fetchCompanyFiscal();
    }, [activeParamTab]);

    const resolveAssetUrl = (url?: string | null) => {
        if (!url) return '';
        if (url.startsWith('http://') || url.startsWith('https://')) return url;
        return `${BACKEND_URL}${url.startsWith('/') ? '' : '/'}${url}`;
    };

    const fetchCompanyFiscal = async () => {
        try {
            const res = await inventoryApi.getCompanyFiscalConfig();
            if (res.data) {
                setCompanyFiscal({
                    legal_name: res.data.legal_name || '',
                    rif: res.data.rif || '',
                    fiscal_address: res.data.fiscal_address || '',
                    fiscal_phone: res.data.fiscal_phone || '',
                    signature_stamp_url: res.data.signature_stamp_url || '',
                });
            }
        } catch (error) {
            console.error('Error cargando datos fiscales de empresa:', error);
        }
    };

    const handleSaveCompanyFiscal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!companyFiscal.legal_name.trim() || !companyFiscal.rif.trim() || !companyFiscal.fiscal_address.trim()) {
            toast.error('Razón Social, RIF y Dirección Fiscal son obligatorios.');
            return;
        }
        try {
            setSavingCompany(true);
            const res = await inventoryApi.updateCompanyFiscalConfig({
                legal_name: companyFiscal.legal_name.trim(),
                rif: companyFiscal.rif.trim().toUpperCase(),
                fiscal_address: companyFiscal.fiscal_address.trim(),
                fiscal_phone: companyFiscal.fiscal_phone.trim(),
            });
            setCompanyFiscal({
                legal_name: res.data.legal_name || '',
                rif: res.data.rif || '',
                fiscal_address: res.data.fiscal_address || '',
                fiscal_phone: res.data.fiscal_phone || '',
                signature_stamp_url: res.data.signature_stamp_url || '',
            });
            toast.success('Datos fiscales de la empresa actualizados correctamente');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al guardar datos fiscales de la empresa');
        } finally {
            setSavingCompany(false);
        }
    };

    const handleUploadSignatureStamp = async (file: File | null) => {
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            setUploadingStamp(true);
            const res = await inventoryApi.uploadCompanySignatureStamp(fd);
            setCompanyFiscal(prev => ({
                ...prev,
                signature_stamp_url: res.data?.signature_stamp_url || '',
            }));
            toast.success('Firma y sello digital cargados correctamente');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al subir la firma y sello digital');
        } finally {
            setUploadingStamp(false);
            if (stampInputRef.current) stampInputRef.current.value = '';
        }
    };

    const handleDeleteSignatureStamp = async () => {
        if (!window.confirm('¿Eliminar la imagen de firma y sello digital configurada?')) return;
        try {
            setUploadingStamp(true);
            await inventoryApi.deleteCompanySignatureStamp();
            setCompanyFiscal(prev => ({ ...prev, signature_stamp_url: '' }));
            toast.success('Firma y sello digital eliminados');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al eliminar la firma y sello digital');
        } finally {
            setUploadingStamp(false);
        }
    };

    const fetchRetentionConfig = async () => {
        try {
            setLoading(true);
            const res = await inventoryApi.getRetentionConfig();
            setRetentionConfig({
                is_special_taxpayer: res.data?.is_special_taxpayer !== false,
                iva_last_correlative: Number(res.data?.iva_last_correlative || 0),
                tax_unit_value: Number(res.data?.tax_unit_value || 43.0),
                next_preview: res.data?.next_preview || '',
            });
        } catch (error) {
            toast.error('Error al cargar configuración de retenciones');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveRetentionConfig = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setSavingRetention(true);
            const res = await inventoryApi.updateRetentionConfig({
                is_special_taxpayer: retentionConfig.is_special_taxpayer,
                iva_last_correlative: Math.max(0, Math.floor(Number(retentionConfig.iva_last_correlative || 0))),
                tax_unit_value: Math.max(0.01, Number(retentionConfig.tax_unit_value || 43.0)),
            });
            setRetentionConfig({
                is_special_taxpayer: res.data?.is_special_taxpayer !== false,
                iva_last_correlative: Number(res.data?.iva_last_correlative || 0),
                tax_unit_value: Number(res.data?.tax_unit_value || 43.0),
                next_preview: res.data?.next_preview || '',
            });
            toast.success('Configuración fiscal SENIAT actualizada correctamente');
        } catch (err: any) {
            toast.error(err?.response?.data?.detail || 'Error al guardar configuración fiscal SENIAT');
        } finally {
            setSavingRetention(false);
        }
    };

    const fetchParams = async (category: string) => {
        try {
            setLoading(true);
            const res = await inventoryApi.getParameters(category);
            setSysParams(res.data);
        } catch (error) {
            toast.error('Error al cargar parámetros');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveParam = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setLoading(true);
            if (editingParam) {
                await inventoryApi.updateParameter(editingParam.id, paramFormData);
                toast.success('Parámetro actualizado');
            } else {
                await inventoryApi.createParameter({ ...paramFormData, category: activeParamTab });
                toast.success('Parámetro creado');
            }
            setIsParamModalOpen(false);
            fetchParams(activeParamTab);
        } catch (error) {
            toast.error('Error al guardar parámetro');
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteParam = async (id: number) => {
        if (!window.confirm('¿Eliminar este parámetro?')) return;
        try {
            await inventoryApi.deleteParameter(id);
            toast.success('Parámetro eliminado');
            fetchParams(activeParamTab);
        } catch (error) {
            toast.error('Error al eliminar');
        }
    };

    const fetchRates = async () => {
        try {
            setLoading(true);
            const response = await inventoryApi.getExchangeRates();
            setRates(response.data);
            if (response.data.length > 0) {
                setLastSync(new Date(response.data[0].updated_at).toLocaleTimeString());
            }
        } catch (error) {
            toast.error('Error al cargar tasas de cambio');
        } finally {
            setLoading(false);
        }
    };

    const handleSyncRate = async () => {
        try {
            setLoading(true);
            toast.promise(inventoryApi.syncExchangeRate(), {
                loading: 'Consultando BCV...',
                success: (res) => {
                    fetchRates();
                    refreshRate();
                    return `Tasa actualizada: ${res.data.rate_value} VES`;
                },
                error: 'No se pudo conectar con el BCV'
            });
        } finally {
            setLoading(false);
        }
    };

    const fetchPrices = async () => {
        try {
            setLoading(true);
            const response = await inventoryApi.getMealPrices();
            setPrices(response.data);
        } catch (error) {
            toast.error('Error al cargar precios');
        } finally {
            setLoading(false);
        }
    };

    const fetchConfig = async () => {
        try {
            setLoading(true);
            const response = await inventoryApi.getEmailConfig();
            setConfig(response.data);
        } catch (error) {
            console.error('Error fetching config:', error);
            toast.error('No se pudo cargar la configuración');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setLoading(true);
            await inventoryApi.updateEmailConfig(config);
            toast.success('Configuración guardada correctamente');
        } catch (error) {
            toast.error('Error al guardar los cambios');
        } finally {
            setLoading(false);
        }
    };

    const handleSavePrice = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            setLoading(true);
            await inventoryApi.createMealPrice(newPrice);
            toast.success('Precio guardado');
            setIsPriceModalOpen(false);
            fetchPrices();
        } catch (error) {
            toast.error('Error al guardar el precio');
        } finally {
            setLoading(false);
        }
    };

    const handleDeletePrice = async (id: number) => {
        if (!window.confirm('¿Eliminar este registro de precio?')) return;
        try {
            await inventoryApi.deleteMealPrice(id);
            toast.success('Precio eliminado');
            fetchPrices();
        } catch (error) {
            toast.error('Error al eliminar');
        }
    };

    const getLatestPrices = () => {
        const latest: Record<string, any> = {};
        [...prices].sort((a, b) => a.effective_date.localeCompare(b.effective_date)).forEach(p => {
            latest[p.type] = p;
        });
        return Object.values(latest);
    };
    const latestPrices = getLatestPrices();

    const openPriceModal = () => {
        setNewPrice({
            type: 'almuerzo_comedor',
            price: 0,
            effective_date: new Date().toISOString().split('T')[0]
        });
        setSelectedConceptOption('almuerzo_comedor');
        setIsPriceModalOpen(true);
    };

    return (
        <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0B0E14] font-inter antialiased">
            <div className="max-w-[1200px] mx-auto px-6 py-12">

                {/* Minimalist Header */}
                <div className="mb-10 ml-2">
                    <h1 className="text-3xl font-black text-gray-900 dark:text-white mb-1">Configuración</h1>
                    <p className="text-gray-500 text-sm font-medium">Personaliza la plataforma y la operación</p>
                </div>

                <div className="flex flex-col lg:flex-row gap-8">
                    {/* Compact Sidebar */}
                    <aside className="lg:w-64 space-y-4">
                        <div className="bg-white dark:bg-[#151921] rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 p-3 space-y-1">
                            {MAIN_CATEGORIES.map((cat) => (
                                <button
                                    key={cat.id}
                                    onClick={() => setActiveMainTab(cat.id)}
                                    className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl transition-all duration-200 font-bold text-sm ${activeMainTab === cat.id
                                        ? 'bg-[#4CAF50] text-white shadow-xl shadow-green-500/20'
                                        : 'text-gray-400 hover:bg-gray-50 dark:hover:bg-[#1C222C] hover:text-gray-900'
                                        }`}
                                >
                                    <cat.icon size={18} />
                                    {cat.label}
                                </button>
                            ))}
                        </div>
                    </aside>

                    {/* Main Card Content */}
                    <main className="flex-1">
                        <div className="bg-white dark:bg-[#151921] rounded-[2.5rem] shadow-sm border border-gray-100 dark:border-gray-800 p-10 min-h-[600px] relative overflow-hidden">
                            {activeMainTab === 'empresa' ? (
                                <div className="max-w-3xl mx-auto py-4 space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                                    <div>
                                        <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-2 flex items-center gap-3">
                                            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl">
                                                <Building2 size={24} className="text-[#4CAF50]" />
                                            </div>
                                            Datos Fiscales de la Empresa
                                        </h2>
                                        <p className="text-gray-500 text-sm font-medium ml-1">
                                            Información oficial del Agente de Retención utilizada automáticamente en los Comprobantes de Retención (IVA SNAT/2015/0049 e ISLR Decreto 1.808), Comprobantes de Pago y Carpetas Contables.
                                        </p>
                                    </div>

                                    <form onSubmit={handleSaveCompanyFiscal} className="space-y-6 bg-gray-50/50 dark:bg-gray-900/20 p-6 md:p-8 rounded-[2rem] border border-gray-100 dark:border-gray-800">
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 ml-1">
                                                Razón Social *
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                placeholder="Ej. INVERSIONES ARREGUI, C.A."
                                                value={companyFiscal.legal_name}
                                                onChange={(e) => setCompanyFiscal({ ...companyFiscal, legal_name: e.target.value })}
                                                className="w-full bg-white dark:bg-[#1C222C] border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm font-bold text-gray-900 dark:text-white shadow-sm outline-none focus:ring-2 focus:ring-green-500/30"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 ml-1">
                                                    RIF *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="Ej. J-00206701-2"
                                                    value={companyFiscal.rif}
                                                    onChange={(e) => setCompanyFiscal({ ...companyFiscal, rif: e.target.value })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm font-mono font-bold text-gray-900 dark:text-white shadow-sm outline-none focus:ring-2 focus:ring-green-500/30"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 ml-1 flex items-center gap-1.5">
                                                    <Phone size={12} /> Teléfono Fiscal
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder="Ej. (0212) 202.37.60"
                                                    value={companyFiscal.fiscal_phone}
                                                    onChange={(e) => setCompanyFiscal({ ...companyFiscal, fiscal_phone: e.target.value })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm font-bold text-gray-900 dark:text-white shadow-sm outline-none focus:ring-2 focus:ring-green-500/30"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 ml-1 flex items-center gap-1.5">
                                                <MapPin size={12} /> Dirección Fiscal Completa *
                                            </label>
                                            <textarea
                                                required
                                                rows={3}
                                                placeholder="Avenida, calle, edificio/quinta, sector, municipio, estado, ciudad, país..."
                                                value={companyFiscal.fiscal_address}
                                                onChange={(e) => setCompanyFiscal({ ...companyFiscal, fiscal_address: e.target.value })}
                                                className="w-full bg-white dark:bg-[#1C222C] border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm font-medium text-gray-900 dark:text-white shadow-sm outline-none focus:ring-2 focus:ring-green-500/30 resize-y"
                                            />
                                        </div>

                                        {/* Firma y Sello Digital (Opcional) */}
                                        <div className="pt-2 border-t border-gray-200 dark:border-gray-800 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400 ml-1 flex items-center gap-1.5">
                                                        <ImageIcon size={12} /> Firma y Sello Digital (Opcional)
                                                    </label>
                                                    <p className="text-xs text-gray-500 ml-1 mt-0.5">
                                                        Sube una imagen PNG con fondo transparente para estampar automáticamente en los Comprobantes de Retención emitidos.
                                                    </p>
                                                </div>
                                            </div>

                                            <input
                                                ref={stampInputRef}
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                className="hidden"
                                                onChange={(e) => handleUploadSignatureStamp(e.target.files?.[0] || null)}
                                            />

                                            {companyFiscal.signature_stamp_url ? (
                                                <div className="p-4 bg-white dark:bg-[#1C222C] rounded-2xl border border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row items-center justify-between gap-4">
                                                    <div className="flex items-center gap-4">
                                                        <div
                                                            className="w-44 h-24 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center p-2 overflow-hidden"
                                                            style={{
                                                                backgroundImage:
                                                                    'linear-gradient(45deg, #f3f4f6 25%, transparent 25%), linear-gradient(-45deg, #f3f4f6 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f3f4f6 75%), linear-gradient(-45deg, transparent 75%, #f3f4f6 75%)',
                                                                backgroundSize: '14px 14px',
                                                                backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0px',
                                                            }}
                                                        >
                                                            <img
                                                                src={resolveAssetUrl(companyFiscal.signature_stamp_url)}
                                                                alt="Firma y Sello Digital"
                                                                className="max-h-full max-w-full object-contain"
                                                            />
                                                        </div>
                                                        <div>
                                                            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                                                Firma y sello configurados ✓
                                                            </div>
                                                            <div className="text-[11px] text-gray-500 mt-0.5">
                                                                Se estampará en el pie de firma del Agente de Retención.
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <button
                                                            type="button"
                                                            disabled={uploadingStamp}
                                                            onClick={() => stampInputRef.current?.click()}
                                                            className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                                                        >
                                                            {uploadingStamp ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                                            Cambiar
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={uploadingStamp}
                                                            onClick={handleDeleteSignatureStamp}
                                                            className="px-3 py-2 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                                                            title="Eliminar firma y sello"
                                                        >
                                                            <Trash2 size={14} />
                                                            Quitar
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={uploadingStamp}
                                                    onClick={() => stampInputRef.current?.click()}
                                                    className="w-full py-6 px-4 bg-white dark:bg-[#1C222C] border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-[#4CAF50] rounded-2xl flex flex-col items-center justify-center gap-2 text-gray-500 hover:text-[#4CAF50] transition-all cursor-pointer disabled:opacity-50"
                                                >
                                                    {uploadingStamp ? (
                                                        <Loader2 size={24} className="animate-spin text-[#4CAF50]" />
                                                    ) : (
                                                        <Upload size={24} />
                                                    )}
                                                    <span className="text-xs font-bold">
                                                        {uploadingStamp ? 'Subiendo imagen...' : 'Cargar Firma y Sello Digital (PNG transparente)'}
                                                    </span>
                                                    <span className="text-[11px] text-gray-400">
                                                        Opcional · Si no se carga, el PDF mostrará la línea para firma y sello manual
                                                    </span>
                                                </button>
                                            )}
                                        </div>

                                        <div className="pt-2">
                                            <button
                                                type="submit"
                                                disabled={savingCompany}
                                                className="w-full bg-[#4CAF50] text-white py-4 rounded-xl font-bold text-sm shadow-xl shadow-green-500/20 flex items-center justify-center gap-2 hover:bg-[#43a047] transition-all active:scale-95 disabled:opacity-50"
                                            >
                                                {savingCompany ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                                                {savingCompany ? 'Guardando...' : 'Guardar Datos Fiscales'}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            ) : activeMainTab === 'restaurante' ? (
                                <div className="space-y-10">
                                    {/* Section Heading */}
                                    <div>
                                        <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-1">Parámetros del Sistema</h2>
                                        <p className="text-gray-400 text-sm font-medium">Gestiona las tablas auxiliares y valores globales</p>
                                    </div>

                                    {/* Parameter Groups Grid */}
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-gray-50/50 dark:bg-gray-900/30 p-2 rounded-3xl border border-gray-100 dark:border-gray-800">
                                        {PARAMETER_GROUPS.map((group) => (
                                            <button
                                                key={group.id}
                                                onClick={() => setActiveParamTab(group.id)}
                                                className={`flex items-center gap-2.5 px-4 py-3 rounded-xl font-bold text-[10px] uppercase tracking-wider transition-all ${activeParamTab === group.id
                                                    ? 'bg-[#4CAF50] text-white shadow-lg shadow-green-500/10'
                                                    : 'text-gray-500 hover:bg-white dark:hover:bg-gray-800 hover:text-gray-900'
                                                    }`}
                                            >
                                                <group.icon size={14} />
                                                {group.label}
                                            </button>
                                        ))}
                                    </div>

                                    {activeParamTab === 'prices' && (
                                        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                                            {/* Header and Add Button */}
                                            <div className="flex justify-between items-center">
                                                <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-4">Precios de Platos Vigentes</h4>
                                                <button
                                                    onClick={openPriceModal}
                                                    className="bg-[#4CAF50] hover:bg-[#43a047] text-white px-6 py-4 rounded-2xl font-bold text-sm shadow-xl shadow-green-500/20 flex items-center gap-2 transition-transform active:scale-95"
                                                >
                                                    <Plus size={20} />
                                                    Nuevo Precio
                                                </button>
                                            </div>

                                            {/* Grid of active prices */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                                {latestPrices.map((p) => {
                                                    const label = MEAL_TYPES_MAP[p.type] || p.type;
                                                    const isLow = p.type === 'almuerzo_comedor' || p.type === 'sm_sobre_cenas';
                                                    return (
                                                        <div key={p.id} className={`p-5 rounded-[1.5rem] border transition-transform hover:scale-[1.02] ${
                                                            isLow
                                                                ? 'bg-green-50/40 dark:bg-green-900/10 border-green-100 dark:border-green-900/20'
                                                                : 'bg-indigo-50/40 dark:bg-indigo-900/10 border-indigo-100 dark:border-indigo-900/20'
                                                        }`}>
                                                            <p className={`text-[9px] font-black uppercase tracking-wider mb-2 ${
                                                                isLow ? 'text-green-500' : 'text-indigo-500'
                                                            }`}>{label}</p>
                                                            <div className="flex items-baseline gap-1.5">
                                                                <h3 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">${p.price.toFixed(2)}</h3>
                                                                <span className="text-[10px] text-gray-400 font-bold">USD</span>
                                                            </div>
                                                            <p className="text-[9px] text-gray-400 font-medium mt-1">Desde: {p.effective_date}</p>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Historical Table */}
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-4">Historial de Cambios</h4>
                                                <div className="border border-gray-100 dark:border-gray-800 rounded-3xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
                                                    <table className="w-full text-left">
                                                        <thead>
                                                            <tr className="bg-gray-50/50 dark:bg-gray-900/50 text-gray-400 font-bold text-[10px] uppercase tracking-widest">
                                                                <th className="px-8 py-5">Fecha</th>
                                                                <th className="px-8 py-5">Tipo / Plato</th>
                                                                <th className="px-8 py-5">Precio</th>
                                                                <th className="px-8 py-5">Registrado Por</th>
                                                                <th className="px-8 py-5 sr-only">Acciones</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                                                            {prices.sort((a, b) => b.id - a.id).map((p) => (
                                                                <tr key={p.id} className="group hover:bg-gray-50/20 dark:hover:bg-gray-800/20 transition-colors">
                                                                    <td className="px-8 py-5">
                                                                        <div className="flex items-center gap-3">
                                                                            <Calendar size={16} className="text-gray-300" />
                                                                            <span className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                                                                                {new Date(p.effective_date).toISOString().split('T')[0]}
                                                                            </span>
                                                                        </div>
                                                                    </td>
                                                                    <td className="px-8 py-5">
                                                                        <span className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                                                                            {MEAL_TYPES_MAP[p.type] || p.type}
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-8 py-5 font-black text-gray-900 dark:text-white text-sm">${p.price.toFixed(2)}</td>
                                                                    <td className="px-8 py-5 text-sm font-medium text-gray-500">Admin</td>
                                                                    <td className="px-8 py-5 text-right opacity-0 group-hover:opacity-100">
                                                                        <button onClick={() => handleDeletePrice(p.id)} className="text-gray-300 hover:text-red-500 p-2">
                                                                            <Trash2 size={16} />
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {activeParamTab === 'tasa' && (
                                        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                                            {/* Exchange Rate Hero */}
                                            <div className="flex flex-wrap items-center gap-6">
                                                <div className="bg-indigo-50/50 dark:bg-indigo-900/10 p-8 rounded-[2rem] border border-indigo-100 dark:border-indigo-900/20 flex-1 min-w-[300px] relative overflow-hidden group">
                                                    <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:scale-110 transition-transform">
                                                        <TrendingUp size={100} />
                                                    </div>
                                                    <div className="relative z-10">
                                                        <p className="text-indigo-500 text-[10px] font-black uppercase tracking-widest mb-2 flex items-center gap-2">
                                                            Tasa Oficial BCV (USD/VES)
                                                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                                                        </p>
                                                        <div className="flex items-baseline gap-3">
                                                            <h3 className="text-5xl font-black text-gray-900 dark:text-white tracking-tighter">
                                                                {rates[0]?.rate_value?.toFixed(4) || '0.0000'}
                                                            </h3>
                                                            <span className="text-xl font-bold text-gray-400">VES</span>
                                                        </div>
                                                        <p className="text-xs font-medium text-gray-400 mt-2 italic">
                                                            {rates[0] ? `Actualizado: ${new Date(rates[0].rate_date).toLocaleDateString()}` : 'Sin datos recientes'}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <button
                                                        onClick={handleSyncRate}
                                                        className="w-full bg-white dark:bg-gray-800 border-2 border-indigo-100 dark:border-indigo-900/40 text-indigo-600 dark:text-indigo-400 px-8 py-5 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center gap-3 transition-all hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:border-indigo-200 active:scale-95 shadow-sm"
                                                    >
                                                        <TrendingUp size={18} />
                                                        Sincronizar BCV Ahora
                                                    </button>
                                                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest text-center">
                                                        Auto-sync: 11:30 PM Diaria
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Historical Table */}
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-4">Registro Histórico</h4>
                                                <div className="border border-gray-100 dark:border-gray-800 rounded-3xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
                                                    <table className="w-full text-left">
                                                        <thead>
                                                            <tr className="bg-gray-50/50 dark:bg-gray-900/50 text-gray-400 font-bold text-[10px] uppercase tracking-widest">
                                                                <th className="px-8 py-5">Fecha</th>
                                                                <th className="px-8 py-5 text-center">Tasa (VES)</th>
                                                                <th className="px-8 py-5 text-center">Fuente</th>
                                                                <th className="px-8 py-5 text-right">Estado</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                                                            {rates.map((r, i) => (
                                                                <tr key={r.id} className="group transition-colors hover:bg-gray-50/30 dark:hover:bg-gray-800/30">
                                                                    <td className="px-8 py-5">
                                                                        <div className="flex items-center gap-3">
                                                                            <Calendar size={16} className="text-gray-300" />
                                                                            <span className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                                                                                {new Date(r.rate_date).toLocaleDateString('es-VE', {
                                                                                    weekday: 'short',
                                                                                    day: '2-digit',
                                                                                    month: 'short',
                                                                                    year: 'numeric'
                                                                                })}
                                                                            </span>
                                                                        </div>
                                                                    </td>
                                                                    <td className="px-8 py-5 text-center font-black text-indigo-600 dark:text-indigo-400">
                                                                        {r.rate_value.toFixed(4)}
                                                                    </td>
                                                                    <td className="px-8 py-5 text-center">
                                                                        <span className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-500 rounded-lg text-[10px] font-black uppercase tracking-tighter">
                                                                            {r.source}
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-8 py-5 text-right">
                                                                        {i === 0 ? (
                                                                            <span className="text-[10px] font-black text-green-500 uppercase tracking-widest flex items-center justify-end gap-1.5">
                                                                                <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                                                                                Vigente
                                                                            </span>
                                                                        ) : (
                                                                            <span className="text-[10px] font-black text-gray-300 uppercase tracking-widest">Histórico</span>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                            {rates.length === 0 && (
                                                                <tr>
                                                                    <td colSpan={4} className="px-8 py-20 text-center text-gray-400 italic">
                                                                        No hay registros históricos disponibles. Presione sincronizar para empezar.
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {activeParamTab === 'retenciones' && (
                                        <form onSubmit={handleSaveRetentionConfig} className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
                                            {/* Contribuyente Especial Toggle Card */}
                                            <div className={`p-6 md:p-8 rounded-[2rem] border-2 transition-all ${retentionConfig.is_special_taxpayer
                                                ? 'bg-purple-50/60 dark:bg-purple-900/15 border-purple-200 dark:border-purple-800'
                                                : 'bg-gray-50 dark:bg-gray-900/40 border-gray-200 dark:border-gray-700'
                                                }`}>
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                                    <div className="space-y-1.5">
                                                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-purple-700 dark:text-purple-300">
                                                            <ShieldCheck size={17} />
                                                            Condición Fiscal ante el SENIAT (Inversiones Arregui, C.A.)
                                                        </div>
                                                        <h3 className="text-lg font-black text-gray-900 dark:text-white">
                                                            {retentionConfig.is_special_taxpayer
                                                                ? 'Sujeto Pasivo Especial (Contribuyente Especial)'
                                                                : 'Contribuyente Ordinario'}
                                                        </h3>
                                                        <p className="text-xs text-gray-600 dark:text-gray-400 max-w-2xl leading-relaxed">
                                                            {retentionConfig.is_special_taxpayer
                                                                ? 'Actúa como Agente de Retención de IVA (Providencia SNAT/2015/0049: 75% o 100% sobre IVA, con correlativo SENIAT de 14 dígitos al pagar) y de ISLR (Decreto 1.808).'
                                                                : 'NO actúa como Agente de Retención de IVA (las facturas no descontarán IVA ni generarán correlativo de retención IVA). Solo aplica Retención de ISLR (Decreto 1.808) a los proveedores con concepto ISLR configurado.'}
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center gap-3 shrink-0">
                                                        <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
                                                            {retentionConfig.is_special_taxpayer ? 'Especial' : 'Ordinario'}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setRetentionConfig(prev => ({ ...prev, is_special_taxpayer: !prev.is_special_taxpayer }))}
                                                            className={`w-14 h-7 rounded-full transition-all relative ${retentionConfig.is_special_taxpayer ? 'bg-purple-600' : 'bg-gray-300 dark:bg-gray-600'}`}
                                                            title="Alternar condición de Contribuyente Especial"
                                                        >
                                                            <div className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-all shadow-sm ${retentionConfig.is_special_taxpayer ? 'translate-x-7' : 'translate-x-0'}`} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                                {/* Correlativo SENIAT Preview & Input */}
                                                <div className={`p-8 rounded-[2rem] border shadow-sm space-y-5 transition-opacity ${retentionConfig.is_special_taxpayer
                                                    ? 'bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800'
                                                    : 'bg-gray-50/70 dark:bg-gray-900/30 border-gray-200 dark:border-gray-800 opacity-60'
                                                    }`}>
                                                    <div>
                                                        <div className="text-[10px] font-black uppercase tracking-widest text-purple-600 dark:text-purple-400">
                                                            Correlativo Comprobante Retención IVA (SENIAT)
                                                        </div>
                                                        <div className="text-3xl font-mono font-black text-gray-900 dark:text-white tracking-wider mt-2">
                                                            {retentionConfig.is_special_taxpayer ? (() => {
                                                                const now = new Date();
                                                                const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
                                                                const nextNum = Math.max(0, Math.floor(Number(retentionConfig.iva_last_correlative || 0))) + 1;
                                                                return `${ym}${String(nextNum).padStart(8, '0')}`;
                                                            })() : 'NO APLICA'}
                                                        </div>
                                                        <p className="text-[11px] text-gray-500 mt-1">
                                                            Próximo número de 14 dígitos (<strong>AAAAMM + 8 dígitos</strong>) que se asignará al registrar el pago de una factura con retención de IVA.
                                                        </p>
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                                                            Último Correlativo Emitido (0 = inicia en 00000001)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            step={1}
                                                            disabled={!retentionConfig.is_special_taxpayer}
                                                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-base font-mono font-bold dark:text-white focus:ring-2 focus:ring-purple-500 outline-none disabled:cursor-not-allowed"
                                                            value={retentionConfig.iva_last_correlative}
                                                            onChange={e => setRetentionConfig(prev => ({
                                                                ...prev,
                                                                iva_last_correlative: e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0),
                                                            }))}
                                                        />
                                                    </div>
                                                </div>

                                                {/* Unidad Tributaria & ISLR Reference */}
                                                <div className="bg-white dark:bg-gray-900 p-8 rounded-[2rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-5 flex flex-col justify-between">
                                                    <div className="space-y-4">
                                                        <div>
                                                            <div className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                                                                Parámetros Legales ISLR (Decreto 1.808)
                                                            </div>
                                                            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                                                Aplica a <strong>toda empresa</strong> (Contribuyente Especial u Ordinario) en honorarios profesionales y servicios regulados según el concepto asignado a cada proveedor.
                                                            </p>
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            <label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                                                                Valor Unidad Tributaria (UT) en Bs.
                                                            </label>
                                                            <input
                                                                type="number"
                                                                min={0.01}
                                                                step="0.01"
                                                                required
                                                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-base font-mono font-bold dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                                                value={retentionConfig.tax_unit_value}
                                                                onChange={e => setRetentionConfig(prev => ({
                                                                    ...prev,
                                                                    tax_unit_value: e.target.value === '' ? 0 : parseFloat(e.target.value),
                                                                }))}
                                                            />
                                                            <p className="text-[11px] text-gray-400">
                                                                Referencia sustraendo PNR 3%: <strong>Bs. {(Number(retentionConfig.tax_unit_value || 0) * 83.3334 * 0.03).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> · PNR 1%: <strong>Bs. {(Number(retentionConfig.tax_unit_value || 0) * 83.3334 * 0.01).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="submit"
                                                        disabled={savingRetention}
                                                        className="w-full py-3.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-md transition-all active:scale-95 disabled:opacity-50"
                                                    >
                                                        <Save size={16} />
                                                        {savingRetention ? 'Guardando...' : 'Guardar Configuración Fiscal SENIAT'}
                                                    </button>
                                                </div>
                                            </div>
                                        </form>
                                    )}

                                    {['account_type', 'payment_method', 'event_status', 'bank', 'tax_rate'].includes(activeParamTab) && (
                                        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                                            <div className="flex justify-between items-center">
                                                <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-4">Registros Disponibles</h4>
                                                <button
                                                    onClick={() => {
                                                        setEditingParam(null);
                                                        setParamFormData({ name: '', value: '', description: '', is_active: true });
                                                        setIsParamModalOpen(true);
                                                    }}
                                                    className="bg-[#4CAF50] hover:bg-[#43a047] text-white px-5 py-3 rounded-xl font-bold text-[10px] uppercase tracking-widest flex items-center gap-2 transition-transform active:scale-95 shadow-lg shadow-green-500/10"
                                                >
                                                    <Plus size={14} />
                                                    Añadir Nuevo
                                                </button>
                                            </div>

                                            <div className="border border-gray-100 dark:border-gray-800 rounded-3xl overflow-hidden shadow-sm bg-white dark:bg-gray-900">
                                                <table className="w-full text-left">
                                                    <thead>
                                                        <tr className="bg-gray-50/50 dark:bg-gray-900/50 text-gray-400 font-bold text-[10px] uppercase tracking-widest">
                                                            <th className="px-8 py-5">Nombre</th>
                                                            <th className="px-8 py-5">Valor</th>
                                                            <th className="px-8 py-5">Descripción</th>
                                                            <th className="px-8 py-5">Estado</th>
                                                            <th className="px-8 py-5 sr-only">Acciones</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                                                        {sysParams.map((p) => (
                                                            <tr key={p.id} className="group hover:bg-gray-50/20 dark:hover:bg-gray-800/20 transition-colors">
                                                                <td className="px-8 py-5 font-bold text-gray-900 dark:text-white text-sm">{p.name}</td>
                                                                <td className="px-8 py-5 text-gray-500 text-sm font-medium">{p.value}</td>
                                                                <td className="px-8 py-5 text-gray-400 text-xs">{p.description || '-'}</td>
                                                                <td className="px-8 py-5">
                                                                    <span className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest ${p.is_active ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                                                                        {p.is_active ? 'Activo' : 'Inactivo'}
                                                                    </span>
                                                                </td>
                                                                <td className="px-8 py-5 text-right opacity-0 group-hover:opacity-100 flex items-center justify-end gap-2">
                                                                    <button
                                                                        onClick={() => {
                                                                            setEditingParam(p);
                                                                            setParamFormData({ ...p });
                                                                            setIsParamModalOpen(true);
                                                                        }}
                                                                        className="text-gray-300 hover:text-primary p-2"
                                                                    >
                                                                        <Layers size={16} />
                                                                    </button>
                                                                    <button onClick={() => handleDeleteParam(p.id)} className="text-gray-300 hover:text-red-500 p-2">
                                                                        <Trash2 size={16} />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                        {sysParams.length === 0 && (
                                                            <tr>
                                                                <td colSpan={5} className="px-8 py-20 text-center text-gray-400 italic">
                                                                    No hay parámetros definidos para esta categoría.
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>

                            ) : activeMainTab === 'notificaciones' ? (
                                <div className="max-w-xl mx-auto py-6">
                                    <div className="mb-10">
                                        <h2 className="text-2xl font-black text-gray-900 dark:text-white mb-2 flex items-center gap-3">
                                            <div className="p-2 bg-green-50 dark:bg-green-900/20 rounded-xl">
                                                <Mail size={24} className="text-[#4CAF50]" />
                                            </div>
                                            Configuración SMTP
                                        </h2>
                                        <p className="text-gray-500 text-sm font-medium ml-1">Configura el servidor para envíos automáticos</p>
                                    </div>
                                    <form onSubmit={handleSaveEmail} className="space-y-6 bg-gray-50/50 dark:bg-gray-900/20 p-8 rounded-[2.5rem] border border-gray-100 dark:border-gray-800">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Host Servidor</label>
                                                <input
                                                    type="text"
                                                    value={config.smtp_server}
                                                    onChange={(e) => setConfig({ ...config, smtp_server: e.target.value })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border-none rounded-xl px-4 py-3 text-sm font-bold shadow-sm outline-none focus:ring-2 focus:ring-green-500/20"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Puerto</label>
                                                <input
                                                    type="number"
                                                    value={config.smtp_port}
                                                    onChange={(e) => setConfig({ ...config, smtp_port: parseInt(e.target.value) })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border-none rounded-xl px-4 py-3 text-sm font-bold shadow-sm outline-none focus:ring-2 focus:ring-green-500/20"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 ml-1">Usuario / Password</label>
                                            <div className="grid grid-cols-2 gap-4">
                                                <input
                                                    type="email"
                                                    value={config.smtp_user}
                                                    onChange={(e) => setConfig({ ...config, smtp_user: e.target.value })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border-none rounded-xl px-4 py-3 text-sm font-bold shadow-sm outline-none focus:ring-2 focus:ring-green-500/20"
                                                />
                                                <input
                                                    type="password"
                                                    value={config.smtp_password}
                                                    onChange={(e) => setConfig({ ...config, smtp_password: e.target.value })}
                                                    className="w-full bg-white dark:bg-[#1C222C] border-none rounded-xl px-4 py-3 text-sm font-bold shadow-sm outline-none focus:ring-2 focus:ring-green-500/20"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1.5 pt-4">
                                            <button type="submit" className="w-full bg-[#4CAF50] text-white py-4 rounded-xl font-bold text-sm shadow-xl shadow-green-500/20 flex items-center justify-center gap-2 hover:bg-[#43a047] transition-all">
                                                <Save size={18} />
                                                Guardar Cambios
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full text-gray-300">
                                    <h3 className="text-lg font-bold">Próximamente</h3>
                                    <p className="text-sm">Esta sección está en desarrollo</p>
                                </div>
                            )}
                        </div>
                    </main>
                </div>
            </div>

            {/* Compact Modal for New Price */}
            <AnimatePresence>
                {isPriceModalOpen && (
                    <div className="fixed inset-0 bg-gray-900/80 backdrop-blur-md flex items-center justify-center z-[110] p-4">
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-white dark:bg-[#151921] w-full max-w-sm rounded-[2.5rem] shadow-2xl overflow-hidden"
                        >
                            <div className="p-8 pb-4 flex items-center justify-between">
                                <h3 className="text-xl font-black text-gray-900 dark:text-white uppercase tracking-tighter">Nuevo Ajuste</h3>
                                <button onClick={() => setIsPriceModalOpen(false)} className="text-gray-400 hover:text-gray-900 transition-colors">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleSavePrice} className="p-8 pt-0 space-y-8">
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Plato / Concepto</label>
                                        <select
                                            className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-2xl px-5 py-4 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20"
                                            value={selectedConceptOption}
                                            onChange={e => {
                                                const val = e.target.value;
                                                setSelectedConceptOption(val);
                                                if (val !== 'custom') {
                                                    setNewPrice({ ...newPrice, type: val });
                                                } else {
                                                    setNewPrice({ ...newPrice, type: '' });
                                                }
                                            }}
                                        >
                                            <option value="" disabled>Seleccione un concepto...</option>
                                             {Object.entries(MEAL_TYPES_MAP).map(([key, label]) => (
                                                 <option key={key} value={key}>{label}</option>
                                             ))}
                                             <option value="custom">+ Crear nuevo concepto...</option>
                                        </select>
                                    </div>

                                    {selectedConceptOption === 'custom' && (
                                         <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-300">
                                             <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Nombre del Nuevo Concepto</label>
                                             <input
                                                 type="text"
                                                 required
                                                 className="w-full bg-gray-50 dark:bg-gray-900 border-none rounded-2xl px-5 py-4 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20"
                                                 placeholder="Ej. Almuerzo Especial Feriado"
                                                 value={newPrice.type}
                                                 onChange={e => setNewPrice({ ...newPrice, type: e.target.value })}
                                             />
                                         </div>
                                    )}
                                </div>

                                <div className="space-y-6">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Monto Sugerido</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            required
                                            className="w-full bg-gray-50/50 dark:bg-gray-900/50 border-none rounded-2xl px-6 py-5 text-4xl font-black text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20 tracking-tighter"
                                            value={newPrice.price}
                                            onChange={e => setNewPrice({ ...newPrice, price: parseFloat(e.target.value) || 0 })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Entrada en Vigor</label>
                                        <input
                                            type="date"
                                            required
                                            className="w-full bg-gray-50/50 dark:bg-gray-900/50 border-none rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:ring-2 focus:ring-green-500/20"
                                            value={newPrice.effective_date}
                                            onChange={e => setNewPrice({ ...newPrice, effective_date: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-[#4CAF50] text-white py-5 rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-[#43a047] transition-all shadow-xl shadow-green-500/20 active:scale-95"
                                >
                                    Confirmar Cambio
                                </button>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Modal for System Parameters */}
            <AnimatePresence>
                {isParamModalOpen && (
                    <div className="fixed inset-0 bg-gray-900/80 backdrop-blur-md flex items-center justify-center z-[110] p-4 font-inter">
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            className="bg-white dark:bg-[#151921] w-full max-w-sm rounded-[2.5rem] shadow-2xl overflow-hidden"
                        >
                            <div className="p-8 pb-4 flex items-center justify-between">
                                <h4 className="text-xl font-black text-gray-900 dark:text-white uppercase tracking-tighter">
                                    {editingParam ? 'Editar' : 'Nuevo'} Parámetro
                                </h4>
                                <button onClick={() => setIsParamModalOpen(false)} className="text-gray-400 hover:text-gray-900 transition-colors">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleSaveParam} className="p-8 pt-0 space-y-6">
                                <div className="space-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Nombre a Mostrar</label>
                                        <input
                                            type="text"
                                            required
                                            className="w-full bg-gray-50/50 dark:bg-gray-900/50 border-none rounded-2xl px-5 py-4 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20"
                                            placeholder="Ej. Transferencia"
                                            value={paramFormData.name}
                                            onChange={e => setParamFormData({ ...paramFormData, name: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Valor Interno / Slug</label>
                                        <input
                                            type="text"
                                            required
                                            className="w-full bg-gray-50/50 dark:bg-gray-900/50 border-none rounded-2xl px-5 py-4 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20"
                                            placeholder="ej_valor_corto"
                                            value={paramFormData.value}
                                            onChange={e => setParamFormData({ ...paramFormData, value: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1 tracking-widest">Descripción</label>
                                        <textarea
                                            className="w-full bg-gray-50/50 dark:bg-gray-900/50 border-none rounded-2xl px-5 py-4 text-sm font-medium text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-green-500/20 h-20 resize-none"
                                            placeholder="..."
                                            value={paramFormData.description}
                                            onChange={e => setParamFormData({ ...paramFormData, description: e.target.value })}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between p-4 bg-gray-100/50 dark:bg-gray-900/50 rounded-2xl">
                                        <span className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Estado Activo</span>
                                        <button
                                            type="button"
                                            onClick={() => setParamFormData({ ...paramFormData, is_active: !paramFormData.is_active })}
                                            className={`relative w-10 h-5 rounded-full transition-colors ${paramFormData.is_active ? 'bg-green-500' : 'bg-gray-300'}`}
                                        >
                                            <div className={`absolute left-1 top-1 w-3 h-3 bg-white rounded-full transition-transform ${paramFormData.is_active ? 'translate-x-5' : 'translate-x-0'}`} />
                                        </button>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-[#4CAF50] text-white py-5 rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-[#43a047] transition-all shadow-xl shadow-green-500/20 active:scale-95 disabled:opacity-50"
                                >
                                    {loading ? 'Guardando...' : 'Confirmar Registro'}
                                </button>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>

    );
}
