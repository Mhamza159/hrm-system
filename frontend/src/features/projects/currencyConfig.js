/**
 * @file currencyConfig.js
 * @description Supported project & client currency definitions matching backend enum ['PKR', 'USD', 'EUR', 'GBP', 'AED'].
 */

export const SUPPORTED_CURRENCIES = [
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED' }
];

export const CURRENCY_MAP = Object.fromEntries(SUPPORTED_CURRENCIES.map((c) => [c.code, c]));

export const getCurrencyMeta = (code = 'PKR') => CURRENCY_MAP[code] || CURRENCY_MAP.PKR;
