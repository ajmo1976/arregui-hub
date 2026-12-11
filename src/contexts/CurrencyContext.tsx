import React, { createContext, useContext, useState, useEffect } from 'react';
import { inventoryApi } from '../services/api';

import { useAuthStore } from '../hooks/useAuth';

export type Currency = 'USD' | 'VES';

interface CurrencyContextType {
    currency: Currency;
    exchangeRate: number;
    setCurrency: (currency: Currency) => void;
    formatPrice: (amountUSD: number, forceDisplay?: Currency) => string;
    convertPrice: (amountUSD: number) => number;
    convertDocAmount: (
        amount: number,
        docCurrency?: string | null,
        docRate?: number | null,
        targetCurrency?: Currency
    ) => number;
    formatDocAmount: (
        amount: number,
        docCurrency?: string | null,
        docRate?: number | null,
        targetCurrency?: Currency
    ) => string;
    formatCurrencyValue: (amount: number, targetCurrency?: Currency) => string;
    isLoading: boolean;
    canShowPrices: boolean;
    refreshRate: () => Promise<void>;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [currency, setCurrencyState] = useState<Currency>(
        (localStorage.getItem('preferred_currency') as Currency) || 'USD'
    );
    const [exchangeRate, setExchangeRate] = useState<number>(0);
    const [isLoading, setIsLoading] = useState(true);
    const { user } = useAuthStore();

    // Determine if the user can see prices (Basic role cannot)
    const canShowPrices = user?.is_superuser || (user?.role_name?.toLowerCase() !== 'básico' && user?.role_name?.toLowerCase() !== 'basico');

    const refreshRate = async () => {
        try {
            const res = await inventoryApi.getSystemConfig();
            setExchangeRate(res.data.exchange_rate);
        } catch (err) {
            console.error('Error fetching exchange rate:', err);
        }
    };

    useEffect(() => {
        if (!user) {
            setIsLoading(false);
            return;
        }
        const fetchConfig = async () => {
            await refreshRate();
            setIsLoading(false);
        };
        fetchConfig();
    }, [user]);

    const setCurrency = (newCurrency: Currency) => {
        setCurrencyState(newCurrency);
        localStorage.setItem('preferred_currency', newCurrency);
    };

    const convertPrice = (amountUSD: number) => {
        if (!canShowPrices) return 0;
        if (currency === 'USD') return amountUSD;
        return amountUSD * exchangeRate;
    };

    const formatPrice = (amountUSD: number, forceDisplay?: Currency) => {
        if (!canShowPrices) return '***';

        const displayCurrency = forceDisplay || currency;

        if (displayCurrency === 'USD') {
            return new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }).format(amountUSD);
        } else {
            const amountVES = amountUSD * exchangeRate;
            return new Intl.NumberFormat('es-VE', {
                style: 'decimal',
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }).format(amountVES) + ' VES';
        }
    };

    const formatCurrencyValue = (amount: number, targetCurrency?: Currency) => {
        if (!canShowPrices) return '***';
        const cur = targetCurrency || currency;
        const val = Number(amount || 0);
        if (cur === 'VES') {
            return `Bs. ${val.toLocaleString('es-VE', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            })}`;
        }
        return `$${val.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;
    };

    const convertDocAmount = (
        amount: number,
        docCurrency?: string | null,
        docRate?: number | null,
        targetCurrency?: Currency
    ) => {
        if (!canShowPrices) return 0;
        const val = Number(amount || 0);
        const src: Currency = (docCurrency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD';
        const dst: Currency = targetCurrency || currency;
        if (src === dst) return val;

        const effectiveRate = Number(docRate || 0) > 0 ? Number(docRate) : Number(exchangeRate || 0);
        if (effectiveRate <= 0) return 0;

        return src === 'USD' ? val * effectiveRate : val / effectiveRate;
    };

    const formatDocAmount = (
        amount: number,
        docCurrency?: string | null,
        docRate?: number | null,
        targetCurrency?: Currency
    ) => {
        if (!canShowPrices) return '***';
        const val = Number(amount || 0);
        const src: Currency = (docCurrency || 'USD').toUpperCase() === 'VES' ? 'VES' : 'USD';
        const dst: Currency = targetCurrency || currency;
        if (src === dst) {
            return formatCurrencyValue(val, src);
        }

        const effectiveRate = Number(docRate || 0) > 0 ? Number(docRate) : Number(exchangeRate || 0);
        if (effectiveRate <= 0) {
            return formatCurrencyValue(val, src);
        }

        const converted = src === 'USD' ? val * effectiveRate : val / effectiveRate;
        return formatCurrencyValue(converted, dst);
    };

    return (
        <CurrencyContext.Provider value={{
            currency,
            exchangeRate,
            setCurrency,
            formatPrice,
            convertPrice,
            convertDocAmount,
            formatDocAmount,
            formatCurrencyValue,
            isLoading,
            canShowPrices,
            refreshRate
        }}>
            {children}
        </CurrencyContext.Provider>
    );
};

export const useCurrency = () => {
    const context = useContext(CurrencyContext);
    if (context === undefined) {
        throw new Error('useCurrency must be used within a CurrencyProvider');
    }
    return context;
};
