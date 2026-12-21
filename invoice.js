/* ============================================================
   QuickDoc tools — Invoicing engine
   Region-aware tax (GST / VAT / sales tax), totals, ageing,
   bank reconciliation and A4 invoice rendering.

   This module is deliberately self-contained: it keeps its own
   store under its own localStorage key and never touches the
   document workspace in app.js.
   ============================================================ */
'use strict';

const InvoiceEngine = (function () {
  /* ---------------- primitives ---------------- */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const round = (n, d = 2) => {
    const f = Math.pow(10, d);
    return Math.round((n + Number.EPSILON) * f) / f;
  };
  const uid = (p = 'id') => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = () => isoLocal(new Date());
  const addDays = (iso, n) => {
    const d = new Date(String(iso) + 'T00:00:00');
    if (isNaN(d)) return iso;
    d.setDate(d.getDate() + n);
    return isoLocal(d);
  };
  const daysBetween = (a, b) => {
    const da = new Date(String(a) + 'T00:00:00');
    const db = new Date(String(b) + 'T00:00:00');
    if (isNaN(da) || isNaN(db)) return 0;
    return Math.round((db - da) / 86400000);
  };

  /* ============================================================
     Currencies
     ============================================================ */
  const CURRENCIES = {
    INR: { locale: 'en-IN', name: ['Rupee', 'Rupees'], sub: ['Paise', 'Paise'], symbol: '₹' },
    USD: { locale: 'en-US', name: ['Dollar', 'Dollars'], sub: ['Cent', 'Cents'], symbol: '$' },
    GBP: { locale: 'en-GB', name: ['Pound', 'Pounds'], sub: ['Penny', 'Pence'], symbol: '£' },
    EUR: { locale: 'de-DE', name: ['Euro', 'Euros'], sub: ['Cent', 'Cents'], symbol: '€' },
    AED: { locale: 'en-AE', name: ['Dirham', 'Dirhams'], sub: ['Fils', 'Fils'], symbol: 'AED' },
    AUD: { locale: 'en-AU', name: ['Australian Dollar', 'Australian Dollars'], sub: ['Cent', 'Cents'], symbol: 'A$' },
    CAD: { locale: 'en-CA', name: ['Canadian Dollar', 'Canadian Dollars'], sub: ['Cent', 'Cents'], symbol: 'C$' },
    SGD: { locale: 'en-SG', name: ['Singapore Dollar', 'Singapore Dollars'], sub: ['Cent', 'Cents'], symbol: 'S$' },
    NZD: { locale: 'en-NZ', name: ['New Zealand Dollar', 'New Zealand Dollars'], sub: ['Cent', 'Cents'], symbol: 'NZ$' },
    JPY: { locale: 'ja-JP', name: ['Yen', 'Yen'], sub: ['Sen', 'Sen'], symbol: '¥', decimals: 0 },
    SAR: { locale: 'en-SA', name: ['Riyal', 'Riyals'], sub: ['Halala', 'Halalas'], symbol: 'SAR' },
    ZAR: { locale: 'en-ZA', name: ['Rand', 'Rand'], sub: ['Cent', 'Cents'], symbol: 'R' },
    CHF: { locale: 'de-CH', name: ['Franc', 'Francs'], sub: ['Rappen', 'Rappen'], symbol: 'CHF' },
    SEK: { locale: 'sv-SE', name: ['Krona', 'Kronor'], sub: ['Öre', 'Öre'], symbol: 'kr' },
    NOK: { locale: 'nb-NO', name: ['Krone', 'Kroner'], sub: ['Øre', 'Øre'], symbol: 'kr' },
    DKK: { locale: 'da-DK', name: ['Krone', 'Kroner'], sub: ['Øre', 'Øre'], symbol: 'kr' },
    PLN: { locale: 'pl-PL', name: ['Złoty', 'Złote'], sub: ['Grosz', 'Grosze'], symbol: 'zł' },
    CZK: { locale: 'cs-CZ', name: ['Koruna', 'Koruny'], sub: ['Haléř', 'Haléře'], symbol: 'Kč' },
    HUF: { locale: 'hu-HU', name: ['Forint', 'Forint'], sub: ['Fillér', 'Fillér'], symbol: 'Ft' },
    RON: { locale: 'ro-RO', name: ['Leu', 'Lei'], sub: ['Ban', 'Bani'], symbol: 'lei' },
    BGN: { locale: 'bg-BG', name: ['Lev', 'Leva'], sub: ['Stotinka', 'Stotinki'], symbol: 'лв' },
    BRL: { locale: 'pt-BR', name: ['Real', 'Reais'], sub: ['Centavo', 'Centavos'], symbol: 'R$' },
    MXN: { locale: 'es-MX', name: ['Peso', 'Pesos'], sub: ['Centavo', 'Centavos'], symbol: 'MX$' },
    NGN: { locale: 'en-NG', name: ['Naira', 'Naira'], sub: ['Kobo', 'Kobo'], symbol: '₦' },
    KES: { locale: 'en-KE', name: ['Shilling', 'Shillings'], sub: ['Cent', 'Cents'], symbol: 'KSh' },
    PKR: { locale: 'en-PK', name: ['Rupee', 'Rupees'], sub: ['Paisa', 'Paisa'], symbol: '₨' },
    BDT: { locale: 'bn-BD', name: ['Taka', 'Taka'], sub: ['Paisa', 'Paisa'], symbol: '৳' },
    LKR: { locale: 'en-LK', name: ['Rupee', 'Rupees'], sub: ['Cent', 'Cents'], symbol: 'Rs' },
    NPR: { locale: 'ne-NP', name: ['Rupee', 'Rupees'], sub: ['Paisa', 'Paisa'], symbol: 'Rs' },
  };
  const currencyDef = (code) => CURRENCIES[code] || CURRENCIES.INR;

  /* ============================================================
     Jurisdictions
     ============================================================ */
  const IN_STATES = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
    '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
    '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
    '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
    '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
    '97': 'Other Territory',
  };

  const US_STATES = {
    AL: ['Alabama', 4], AK: ['Alaska', 0], AZ: ['Arizona', 5.6], AR: ['Arkansas', 6.5],
    CA: ['California', 7.25], CO: ['Colorado', 2.9], CT: ['Connecticut', 6.35], DE: ['Delaware', 0],
    DC: ['District of Columbia', 6], FL: ['Florida', 6], GA: ['Georgia', 4], HI: ['Hawaii', 4],
    ID: ['Idaho', 6], IL: ['Illinois', 6.25], IN: ['Indiana', 7], IA: ['Iowa', 6],
    KS: ['Kansas', 6.5], KY: ['Kentucky', 6], LA: ['Louisiana', 4.45], ME: ['Maine', 5.5],
    MD: ['Maryland', 6], MA: ['Massachusetts', 6.25], MI: ['Michigan', 6], MN: ['Minnesota', 6.875],
    MS: ['Mississippi', 7], MO: ['Missouri', 4.225], MT: ['Montana', 0], NE: ['Nebraska', 5.5],
    NV: ['Nevada', 6.85], NH: ['New Hampshire', 0], NJ: ['New Jersey 6.625', 6.625],
    NM: ['New Mexico', 4.875], NY: ['New York', 4], NC: ['North Carolina', 4.75], ND: ['North Dakota', 5],
    OH: ['Ohio', 5.75], OK: ['Oklahoma', 4.5], OR: ['Oregon', 0], PA: ['Pennsylvania', 6],
    RI: ['Rhode Island', 7], SC: ['South Carolina', 6], SD: ['South Dakota', 4.2], TN: ['Tennessee', 7],
    TX: ['Texas', 6.25], UT: ['Utah', 6.1], VT: ['Vermont', 6], VA: ['Virginia', 5.3],
    WA: ['Washington', 6.5], WV: ['West Virginia', 6], WI: ['Wisconsin', 5], WY: ['Wyoming', 4],
  };
  US_STATES.NJ = ['New Jersey', 6.625];

  const CA_PROVINCES = {
    AB: ['Alberta', [{ code: 'GST', rate: 5 }]],
    BC: ['British Columbia', [{ code: 'GST', rate: 5 }, { code: 'PST', rate: 7 }]],
    MB: ['Manitoba', [{ code: 'GST', rate: 5 }, { code: 'RST', rate: 7 }]],
    NB: ['New Brunswick', [{ code: 'HST', rate: 15 }]],
    NL: ['Newfoundland and Labrador', [{ code: 'HST', rate: 15 }]],
    NS: ['Nova Scotia', [{ code: 'HST', rate: 15 }]],
    NT: ['Northwest Territories', [{ code: 'GST', rate: 5 }]],
    NU: ['Nunavut', [{ code: 'GST', rate: 5 }]],
    ON: ['Ontario', [{ code: 'HST', rate: 13 }]],
    PE: ['Prince Edward Island', [{ code: 'HST', rate: 15 }]],
    QC: ['Quebec', [{ code: 'GST', rate: 5 }, { code: 'QST', rate: 9.975 }]],
    SK: ['Saskatchewan', [{ code: 'GST', rate: 5 }, { code: 'PST', rate: 6 }]],
    YT: ['Yukon', [{ code: 'GST', rate: 5 }]],
  };

  /* names[country] used for the picker; entries are generated below */
  const REGIONS = {
    IN: {
      id: 'IN', country: 'India', currency: 'INR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'gst', taxLabel: 'GST', taxIdLabel: 'GSTIN',
      taxIdPlaceholder: '24AAAAA0000A1Z5', taxIdPattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/,
      numberPrefix: 'INV', numberStyle: 'fy', fyStartMonth: 4, roundOff: true,
      inclusiveByDefault: false, defaultRate: 18, rates: [0, 5, 12, 18, 28],
      states: IN_STATES, stateLabel: 'State / place of supply',
      note: 'Same state → CGST + SGST. Different state, or export → IGST. Amounts round off to the nearest rupee.',
      tdsSections: [
        ['194C', 'Contractor — individual / HUF', 1],
        ['194C', 'Contractor — company / firm', 2],
        ['194J', 'Professional fees', 10],
        ['194J', 'Technical services', 2],
        ['194I', 'Rent — plant & machinery', 2],
        ['194I', 'Rent — land & building', 10],
        ['194H', 'Commission or brokerage', 5],
        ['194Q', 'Purchase of goods (TCS)', 0.1],
      ],
    },
    US: {
      id: 'US', country: 'United States', currency: 'USD', decimals: 2, dateOrder: 'mdy',
      taxSystem: 'sales_tax', taxLabel: 'Sales Tax', taxIdLabel: 'EIN',
      taxIdPlaceholder: '12-3456789',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 7, rates: [0, 4, 5, 6, 6.25, 7, 7.25, 8, 8.25, 8.875, 10],
      states: US_STATES, stateLabel: 'State (sales tax jurisdiction)',
      note: 'State base rates are a starting point — add county and city levies to get the combined rate.',
    },
    CA: {
      id: 'CA', country: 'Canada', currency: 'CAD', decimals: 2, dateOrder: 'ymd',
      taxSystem: 'ca_tax', taxLabel: 'GST/HST', taxIdLabel: 'GST/HST No.',
      taxIdPlaceholder: '123456789RT0001',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 5, rates: [0, 5, 13, 15],
      states: Object.fromEntries(Object.entries(CA_PROVINCES).map(([k, v]) => [k, v[0]])),
      stateLabel: 'Province / territory',
      note: 'GST is federal; HST combines federal and provincial; Quebec and the Maritimes differ.',
    },
    GB: {
      id: 'GB', country: 'United Kingdom', currency: 'GBP', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT No.',
      taxIdPlaceholder: 'GB123456789', taxIdPattern: /^GB[0-9]{9}$/,
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 20, rates: [0, 5, 20],
      vatGroups: [['Standard', 20], ['Reduced', 5], ['Zero-rated', 0], ['Exempt', 0]],
      note: 'Reverse charge applies to most B2B services supplied to a VAT-registered EU business; zero-rate exports.',
    },
    AE: {
      id: 'AE', country: 'United Arab Emirates', currency: 'AED', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'TRN',
      taxIdPlaceholder: '100123456700003',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 5, rates: [0, 5],
      note: 'Tax invoices must show the TRN of both supplier and customer for B2B supplies.',
    },
    AU: {
      id: 'AU', country: 'Australia', currency: 'AUD', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'GST', taxIdLabel: 'ABN',
      taxIdPlaceholder: '51 824 753 556',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: true, defaultRate: 10, rates: [0, 10],
      note: 'Australian prices are normally quoted GST-inclusive; the GST is extracted from the total.',
    },
    NZ: {
      id: 'NZ', country: 'New Zealand', currency: 'NZD', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'GST', taxIdLabel: 'GST No.',
      taxIdPlaceholder: '123-456-789',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: true, defaultRate: 15, rates: [0, 15],
      note: 'Prices are GST-inclusive. A tax invoice is required above NZ$1,000.',
    },
    SG: {
      id: 'SG', country: 'Singapore', currency: 'SGD', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'GST', taxIdLabel: 'GST Reg. No.',
      taxIdPlaceholder: 'M90312345X',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 9, rates: [0, 9],
      note: 'Zero-rate exports; domestic standard-rated supplies carry GST at the prevailing rate.',
    },
    JP: {
      id: 'JP', country: 'Japan', currency: 'JPY', decimals: 0, dateOrder: 'ymd',
      taxSystem: 'vat', taxLabel: 'Consumption Tax', taxIdLabel: 'Registration No.',
      taxIdPlaceholder: 'T1234567890123',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 10, rates: [0, 8, 10],
      note: 'Qualified invoice system requires the issuer registration number; 8% applies to food and newspapers.',
    },
    SA: {
      id: 'SA', country: 'Saudi Arabia', currency: 'SAR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT No.',
      taxIdPlaceholder: '300123456700003',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 15, rates: [0, 15],
      note: 'ZATCA e-invoicing requires a UUID, QR code and the seller VAT number on every invoice.',
    },
    ZA: {
      id: 'ZA', country: 'South Africa', currency: 'ZAR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT No.',
      taxIdPlaceholder: '4123456789',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 15, rates: [0, 15],
      note: 'Zero-rated supplies include exports and certain basic foodstuffs.',
    },
    CH: {
      id: 'CH', country: 'Switzerland', currency: 'CHF', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT No.',
      taxIdPlaceholder: 'CHE-123.456.789 MWST',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 8.1, rates: [0, 2.6, 3.8, 8.1],
      note: 'Standard rate 8.1%; reduced rates apply to food, books and accommodation.',
    },
    BR: {
      id: 'BR', country: 'Brazil', currency: 'BRL', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'ICMS/ISS', taxIdLabel: 'CNPJ',
      taxIdPlaceholder: '12.345.678/0001-95',
      numberPrefix: 'NF', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: true, defaultRate: 18, rates: [0, 7, 12, 17, 18, 19, 20],
      note: 'ICMS is state-level and normally embedded in the price; ISS applies to services. Rates vary by state.',
    },
    MX: {
      id: 'MX', country: 'Mexico', currency: 'MXN', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'IVA', taxIdLabel: 'RFC',
      taxIdPlaceholder: 'ABC010101AAA',
      numberPrefix: 'FAC', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 16, rates: [0, 8, 16],
      note: 'IVA 16% nationally, 8% in the northern border region. CFDI stamping is mandatory for tax purposes.',
    },
    NG: {
      id: 'NG', country: 'Nigeria', currency: 'NGN', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'TIN',
      taxIdPlaceholder: '12345678-0001',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 7.5, rates: [0, 7.5],
      note: 'VAT is 7.5%; exports and certain essentials are zero-rated or exempt.',
    },
    KE: {
      id: 'KE', country: 'Kenya', currency: 'KES', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'KRA PIN',
      taxIdPlaceholder: 'P051234567X',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 16, rates: [0, 8, 16],
      note: 'Standard rate 16%; exports zero-rated. eTIMS integration is required for deductible input VAT.',
    },
    PK: {
      id: 'PK', country: 'Pakistan', currency: 'PKR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'Sales Tax', taxIdLabel: 'NTN',
      taxIdPlaceholder: '1234567-8',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 18, rates: [0, 1, 18, 25],
      note: 'Standard sales tax is 18%; further tax and withholding may apply depending on the buyer.',
    },
    BD: {
      id: 'BD', country: 'Bangladesh', currency: 'BDT', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'BIN',
      taxIdPlaceholder: '001234567-0101',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 15, rates: [0, 5, 7.5, 10, 15],
      note: 'VAT is 15% standard with reduced rates for specific sectors; prices are usually VAT-inclusive at retail.',
    },
    LK: {
      id: 'LK', country: 'Sri Lanka', currency: 'LKR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT Reg. No.',
      taxIdPlaceholder: '123456789-7000',
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: 18, rates: [0, 18],
      note: 'Standard rate 18%; exports and specified essentials are zero-rated.',
    },
    NP: {
      id: 'NP', country: 'Nepal', currency: 'NPR', decimals: 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'PAN/VAT No.',
      taxIdPlaceholder: '301234567',
      numberPrefix: 'INV', numberStyle: 'fy', fyStartMonth: 7, roundOff: false,
      inclusiveByDefault: false, defaultRate: 13, rates: [0, 13],
      note: 'VAT is 13%; the fiscal year runs from Shrawan (mid-July).',
    },
  };

  /* EU member states — generated so the table stays short and consistent */
  const EU = {
    AT: ['Austria', 'EUR', 20], BE: ['Belgium', 'EUR', 21], BG: ['Bulgaria', 'BGN', 20],
    HR: ['Croatia', 'EUR', 25], CY: ['Cyprus', 'EUR', 19], CZ: ['Czechia', 'CZK', 21],
    DK: ['Denmark', 'DKK', 25], EE: ['Estonia', 'EUR', 22], FI: ['Finland', 'EUR', 25.5],
    FR: ['France', 'EUR', 20], DE: ['Germany', 'EUR', 19], GR: ['Greece', 'EUR', 24],
    HU: ['Hungary', 'HUF', 27], IE: ['Ireland', 'EUR', 23], IT: ['Italy', 'EUR', 22],
    LV: ['Latvia', 'EUR', 21], LT: ['Lithuania', 'EUR', 21], LU: ['Luxembourg', 'EUR', 17],
    MT: ['Malta', 'EUR', 18], NL: ['Netherlands', 'EUR', 21], PL: ['Poland', 'PLN', 23],
    PT: ['Portugal', 'EUR', 23], RO: ['Romania', 'RON', 21], SK: ['Slovakia', 'EUR', 23],
    SI: ['Slovenia', 'EUR', 22], ES: ['Spain', 'EUR', 21], SE: ['Sweden', 'SEK', 25],
  };
  Object.entries(EU).forEach(([code, [name, currency, rate]]) => {
    REGIONS[code] = {
      id: code, country: name, currency, decimals: currency === 'HUF' ? 0 : 2, dateOrder: 'dmy',
      taxSystem: 'vat', taxLabel: 'VAT', taxIdLabel: 'VAT No.',
      taxIdPlaceholder: `${code}123456789`,
      numberPrefix: 'INV', numberStyle: 'year', roundOff: false,
      inclusiveByDefault: false, defaultRate: rate, rates: [0, rate, Math.round(rate / 2 * 10) / 10],
      eu: true,
      note: 'EU B2B cross-border services: reverse charge, quote both VAT numbers and zero-rate the supply. B2C cross-border: OSS.',
    };
  });
  Object.keys(REGIONS)
    .filter((k) => REGIONS[k].currency === 'HUF' && k !== 'HU')
    .forEach((k) => { REGIONS[k].decimals = 0; });
  REGIONS.HU.decimals = 0;

  const REGION_ORDER = ['IN', 'US', 'CA', 'GB', 'AE', 'AU', 'NZ', 'SG', 'JP', 'SA', 'ZA', 'CH',
    'DE', 'FR', 'NL', 'IE', 'IT', 'ES', 'AT', 'BE', 'PL', 'SE', 'PT', 'FI', 'DK', 'CZ', 'GR',
    'HU', 'RO', 'BG', 'HR', 'SK', 'SI', 'LT', 'LV', 'EE', 'LU', 'MT', 'CY',
    'MX', 'BR', 'ZA', 'NG', 'KE', 'PK', 'BD', 'LK', 'NP', 'GB'];
  const regionIds = () => [...new Set(REGION_ORDER)].filter((id) => REGIONS[id]);
  const region = (id) => REGIONS[id] || REGIONS.IN;
  const currencyOf = (id) => currencyDef(region(id).currency);

  /* ============================================================
     Money, dates and words
     ============================================================ */
  function money(n, currency, decimals) {
    const def = currencyDef(currency);
    const d = decimals == null ? (CURRENCIES[currency] && CURRENCIES[currency].decimals != null
      ? CURRENCIES[currency].decimals : 2) : decimals;
    const v = round(n, d);
    try {
      return new Intl.NumberFormat(def.locale, {
        style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d,
      }).format(v);
    } catch (err) {
      return (def.symbol || currency) + ' ' + v.toFixed(d);
    }
  }

  function plain(n, decimals = 2) {
    return round(n, decimals).toLocaleString('en-US', {
      minimumFractionDigits: decimals, maximumFractionDigits: decimals,
    });
  }

  function qtyFmt(n) {
    const v = num(n);
    return Number.isInteger(v) ? String(v) : v.toLocaleString('en-US', { maximumFractionDigits: 3 });
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso, order = 'dmy') {
    const d = new Date(String(iso || '') + 'T00:00:00');
    if (!iso || isNaN(d)) return '—';
    const day = pad(d.getDate());
    const mon = pad(d.getMonth() + 1);
    const yr = d.getFullYear();
    if (order === 'mdy') return `${mon}/${day}/${yr}`;
    if (order === 'ymd') return `${yr}/${mon}/${day}`;
    return `${day}/${mon}/${yr}`;
  }
  function longDate(iso, order = 'dmy') {
    const d = new Date(String(iso || '') + 'T00:00:00');
    if (!iso || isNaN(d)) return '—';
    const m = MONTHS[d.getMonth()];
    if (order === 'mdy') return `${m} ${d.getDate()}, ${d.getFullYear()}`;
    return `${d.getDate()} ${m} ${d.getFullYear()}`;
  }

  /* ---------------- amount in words ---------------- */
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const SHORT_SCALE = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

  function two(n) {
    if (n < 20) return ONES[n];
    return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  }
  function three(n) {
    let s = '';
    if (n > 99) {
      s += ONES[Math.floor(n / 100)] + ' Hundred';
      n %= 100;
      if (n) s += ' ';
    }
    if (n) s += two(n);
    return s;
  }
  function shortWords(n) {
    n = Math.floor(Math.abs(num(n)));
    if (!n) return 'Zero';
    const parts = [];
    let i = 0;
    while (n > 0) {
      const chunk = n % 1000;
      if (chunk) parts.unshift(three(chunk) + (SHORT_SCALE[i] ? ' ' + SHORT_SCALE[i] : ''));
      n = Math.floor(n / 1000);
      i++;
    }
    return parts.join(' ').trim();
  }
  function indianWords(n) {
    n = Math.floor(Math.abs(num(n)));
    if (!n) return 'Zero';
    let out = '';
    const cr = Math.floor(n / 10000000); n %= 10000000;
    const lk = Math.floor(n / 100000); n %= 100000;
    const th = Math.floor(n / 1000); n %= 1000;
    if (cr) out += shortWords(cr) + ' Crore ';
    if (lk) out += two(lk) + ' Lakh ';
    if (th) out += two(th) + ' Thousand ';
    if (n) out += three(n);
    return out.trim();
  }
  function words(amount, currency) {
    const def = currencyDef(currency);
    const d = CURRENCIES[currency] && CURRENCIES[currency].decimals != null ? CURRENCIES[currency].decimals : 2;
    const total = round(Math.abs(num(amount)), d);
    const whole = Math.floor(total);
    const frac = Math.round((total - whole) * Math.pow(10, d));
    const fn = currency === 'INR' ? indianWords : shortWords;
    const unit = def.name[whole === 1 ? 0 : 1];
    let out = `${fn(whole)} ${unit}`;
    if (frac) {
      out += ` and ${fn(frac)} ${def.sub[frac === 1 ? 0 : 1]}`;
    }
    return out.replace(/\s+/g, ' ').trim() + ' Only';
  }

  /* ============================================================
     Region helpers
     ============================================================ */
  function taxIdValid(reg, value) {
    const v = String(value || '').replace(/\s+/g, '');
    if (!v) return null;
    if (reg.id === 'IN') return (reg.taxIdPattern || /^$/).test(v.toUpperCase());
    if (reg.id === 'GB') return /^GB[0-9]{9}$/.test(v.toUpperCase());
    return true;
  }

  function stateOptions(reg) {
    if (!reg.states) return [];
    return Object.entries(reg.states).map(([code, name]) => {
      const label = Array.isArray(name) ? name[0] : name;
      return { code, name: label };
    });
  }

  function stateRate(reg, code) {
    if (!reg.states || !reg.states[code]) return null;
    const v = reg.states[code];
    if (Array.isArray(v)) return v[1];
    return null;
  }

  function isIntraState(inv) {
    const reg = region(inv.regionId);
    if (reg.taxSystem !== 'gst') return true;
    const pos = String(inv.placeOfSupply || '');
    const sup = String(inv.supplierStateCode || '');
    if (!pos || !sup) return true;
    return pos === sup;
  }

  /* ============================================================
     Store
     ============================================================ */
  const STORE_KEY = 'quickdoc-invoicing-v1';

  function blankSettings() {
    let brand = null;
    try {
      if (typeof ws !== 'undefined' && ws && ws.brand) brand = ws.brand;
    } catch (err) { /* app shell not loaded yet */ }
    return {
      name: (brand && brand.name) || 'Your Company',
      legalName: (brand && brand.legalName) || (brand && brand.name) || 'Your Company Private Limited',
      address: (brand && brand.address) || '',
      city: (brand && brand.city) || '',
      state: (brand && brand.state) || '',
      stateCode: (brand && brand.stateCode) || '',
      postal: (brand && brand.postal) || '',
      country: (brand && brand.country) || 'India',
      gstin: (brand && brand.gstin) || '',
      pan: (brand && brand.pan) || '',
      cin: (brand && brand.cin) || '',
      email: (brand && brand.email) || '',
      phone: (brand && brand.phone) || '',
      website: (brand && brand.website) || '',
      logo: (brand && brand.logo) || '',
      signature: (brand && brand.signature) || '',
      accent: (brand && brand.accent) || '#14315c',
      bankName: '', bankAccount: '', ifsc: '', swift: '', iban: '', upi: '',
      defaultTerms: 'Payment due within 15 days of the invoice date.',
      defaultNotes: '',
      showSignature: true,
      showBank: true,
    };
  }

  function newStore() {
    return {
      v: 1,
      settings: blankSettings(),
      defaultRegion: 'IN',
      customers: [],
      catalogue: [],
      invoices: [],
      payments: [],
      accounts: [],
      statementLines: [],
      counters: {},
      updatedAt: new Date().toISOString(),
    };
  }

  function normalizeStore(raw) {
    const base = newStore();
    const out = { ...base, ...(raw || {}) };
    out.settings = { ...base.settings, ...((raw && raw.settings) || {}) };
    out.customers = Array.isArray(raw && raw.customers) ? raw.customers : [];
    out.catalogue = Array.isArray(raw && raw.catalogue) ? raw.catalogue : [];
    out.invoices = Array.isArray(raw && raw.invoices) ? raw.invoices : [];
    out.payments = Array.isArray(raw && raw.payments) ? raw.payments : [];
    out.accounts = Array.isArray(raw && raw.accounts) ? raw.accounts : [];
    out.statementLines = Array.isArray(raw && raw.statementLines) ? raw.statementLines : [];
    out.counters = (raw && raw.counters) || {};
    out.invoices = out.invoices.filter((i) => i && i.id).map((i) => ({
      kind: 'invoice',
      items: [],
      discountPct: 0,
      shipping: 0,
      pricesIncludeTax: region(i.regionId).inclusiveByDefault,
      rounding: 'nearest',
      ...i,
      items: Array.isArray(i.items) ? i.items : [],
    }));
    if (!REGIONS[out.defaultRegion]) out.defaultRegion = 'IN';
    return out;
  }

  let store = null;
  function load() {
    if (store) return store;
    try {
      const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem('ream-invoicing-v1');
      if (raw) store = normalizeStore(JSON.parse(raw));
    } catch (err) { console.warn('Could not read invoicing store', err); }
    if (!store) store = newStore();
    return store;
  }
  function persist() {
    if (!store) return;
    store.updatedAt = new Date().toISOString();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
    catch (err) { console.warn('Could not save invoicing store', err); }
  }
  const get = () => load();

  /* ============================================================
     Invoice model
     ============================================================ */
  function fiscalYearLabel(dateISO, startMonth) {
    const d = new Date(String(dateISO || todayISO()) + 'T00:00:00');
    const fyStart = Number(startMonth) || 1;
    let startYear = d.getFullYear();
    if (fyStart > 1 && d.getMonth() + 1 < fyStart) startYear -= 1;
    const endYear = startYear + 1;
    return `${startYear}-${String(endYear).slice(-2)}`;
  }

  function nextNumber(st, inv) {
    const reg = region(inv.regionId);
    const prefix = inv.kind === 'bill' ? 'BILL' : (reg.numberPrefix || 'INV');
    const year = String(inv.date || todayISO()).slice(0, 4);
    let bucket;
    let head;
    if (reg.numberStyle === 'fy') {
      bucket = fiscalYearLabel(inv.date, reg.fyStartMonth);
      head = `${prefix}/${bucket}/`;
    } else {
      bucket = year;
      head = `${prefix}-${year}-`;
    }
    const key = `${reg.id}:${inv.kind || 'invoice'}:${bucket}`;
    const used = (st.invoices || [])
      .filter((i) => i.kind === inv.kind && i.regionId === reg.id && String(i.number || '').startsWith(head))
      .map((i) => parseInt(String(i.number).slice(head.length), 10) || 0);
    const counter = Math.max(0, ...used);
    const seq = Math.max(counter, Number(st.counters[key] || 0)) + 1;
    st.counters[key] = seq;
    return head + pad(seq, 4);
  }

  function makeInvoice(st, opts = {}) {
    const reg = region(opts.regionId || st.defaultRegion);
    const kind = opts.kind === 'bill' ? 'bill' : 'invoice';
    const date = opts.date || todayISO();
    const inv = {
      id: uid(kind),
      kind,
      number: '',
      date,
      dueDate: addDays(date, 15),
      regionId: reg.id,
      currency: reg.currency,
      customerId: '',
      placeOfSupply: st.settings.stateCode || '',
      supplierStateCode: st.settings.stateCode || '',
      province: reg.id === 'CA' ? 'ON' : '',
      usState: reg.id === 'US' ? 'CA' : '',
      poNumber: '',
      ref: '',
      terms: st.settings.defaultTerms,
      notes: st.settings.defaultNotes,
      items: [],
      discountPct: 0,
      shipping: 0,
      shippingTaxable: false,
      pricesIncludeTax: !!reg.inclusiveByDefault,
      rounding: 'nearest',
      reverseCharge: false,
      withholding: { enabled: false, code: 'TDS', section: '194J', rate: 10, base: 'taxable' },
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    inv.number = nextNumber(st, inv);
    return inv;
  }

  function blankItem(reg) {
    return {
      id: uid('it'), description: '', hsn: '', qty: 1, unit: 'Nos',
      rate: 0, discount: 0, taxRate: reg.defaultRate, taxCode: reg.taxLabel,
    };
  }

  const invoiceById = (st, id) => (st.invoices || []).find((i) => i.id === id) || null;
  const customerById = (st, id) => (st.customers || []).find((c) => c.id === id) || null;

  function partyLabel(st, inv) {
    const c = customerById(st, inv.customerId);
    return (c && c.name) || (inv.kind === 'bill' ? 'Unassigned vendor' : 'Unassigned customer');
  }

  /* ============================================================
     Tax engine
     ============================================================ */
  function defaultComponents(inv) {
    const reg = region(inv.regionId);
    if (reg.taxSystem === 'ca_tax') {
      const prov = CA_PROVINCES[inv.province || 'ON'] || CA_PROVINCES.ON;
      return prov[1].map((c) => ({ code: c.code, rate: c.rate }));
    }
    if (reg.taxSystem === 'sales_tax') {
      const state = inv.usState || '';
      const base = stateRate(reg, state);
      const rate = inv.taxRate != null && inv.taxRate !== '' ? num(inv.taxRate) : (base == null ? reg.defaultRate : base);
      return rate ? [{ code: 'Sales Tax', rate }] : [];
    }
    return [];
  }

  function componentsFor(inv, item) {
    const reg = region(inv.regionId);
    const rate = num(item.taxRate);
    if (!rate) return [];
    if (reg.taxSystem === 'gst') {
      return isIntraState(inv)
        ? [{ code: 'CGST', rate: rate / 2 }, { code: 'SGST', rate: rate / 2 }]
        : [{ code: 'IGST', rate }];
    }
    if (reg.taxSystem === 'ca_tax') {
      return defaultComponents(inv).map((c) => ({ code: c.code, rate: c.rate }));
    }
    if (reg.taxSystem === 'sales_tax') {
      const comps = defaultComponents(inv);
      return comps.length ? comps : [{ code: reg.taxLabel, rate }];
    }
    return [{ code: reg.taxLabel, rate }];
  }

  function effectiveRate(inv, item) {
    return componentsFor(inv, item).reduce((s, c) => s + num(c.rate), 0);
  }

  function totals(inv, st) {
    st = st || load();
    const reg = region(inv.regionId);
    const dec = reg.decimals;
    const inclusive = !!inv.pricesIncludeTax;
    const gdisc = clamp(num(inv.discountPct), 0, 100) / 100;
    const buckets = new Map();
    const addBucket = (code, rate, base, amount) => {
      const key = `${code}|${round(rate, 4)}`;
      const b = buckets.get(key) || { code, rate: round(rate, 4), base: 0, amount: 0 };
      b.base += base;
      b.amount += amount;
      buckets.set(key, b);
    };

    let subtotal = 0;
    let discount = 0;
    let taxable = 0;
    const lines = [];

    const items = (inv.items || []).filter((it) =>
      String(it.description || '').trim() || num(it.rate) > 0);

    items.forEach((it) => {
      const qty = num(it.qty);
      const rate = num(it.rate);
      const gross = qty * rate;
      const lineDisc = gross * clamp(num(it.discount), 0, 100) / 100;
      let net = gross - lineDisc;
      const globalCut = net * gdisc;
      net -= globalCut;
      subtotal += gross;
      discount += lineDisc + globalCut;

      const comps = componentsFor(inv, it);
      const totalRate = comps.reduce((s, c) => s + num(c.rate), 0);
      let lineTaxable;
      let lineTax;
      if (inclusive && totalRate) {
        lineTaxable = net / (1 + totalRate / 100);
        lineTax = net - lineTaxable;
      } else {
        lineTaxable = net;
        lineTax = net * totalRate / 100;
      }
      comps.forEach((c) => {
        const share = totalRate ? c.rate / totalRate : 0;
        const base = inclusive ? lineTaxable : net;
        const amount = inclusive ? lineTax * share : net * c.rate / 100;
        addBucket(c.code, c.rate, base, amount);
      });
      taxable += lineTaxable;
      lines.push({
        ...it,
        gross: round(gross, dec),
        discount: round(lineDisc + globalCut, dec),
        taxable: round(lineTaxable, dec),
        tax: round(lineTax, dec),
        total: round(lineTaxable + lineTax, dec),
        components: comps,
        ratePct: round(componentsFor(inv, it).reduce((s, c) => s + c.rate, 0), 4),
        totalRate,
      });
    });

    /* shipping / handling */
    const shipping = num(inv.shipping);
    if (shipping) {
      const taxRate = inv.shippingTaxable
        ? Math.max(0, ...items.map((it) => num(it.taxRate)))
        : 0;
      const comps = taxRate
        ? (reg.taxSystem === 'gst'
          ? (isIntraState(inv)
            ? [{ code: 'CGST', rate: taxRate / 2 }, { code: 'SGST', rate: taxRate / 2 }]
            : [{ code: 'IGST', rate: taxRate }])
          : [{ code: reg.taxLabel, rate: taxRate }])
        : [];
      let lineTaxable = shipping;
      if (inclusive && taxRate) lineTaxable = shipping / (1 + taxRate / 100);
      const shareBase = inclusive ? lineTaxable : shipping;
      comps.forEach((c) => addBucket(c.code, c.rate, shareBase, shareBase * c.rate / 100));
      taxable += lineTaxable;
    }

    const taxGroups = [...buckets.values()].map((b) => ({
      code: b.code,
      rate: b.rate,
      base: round(b.base, dec),
      amount: round(b.amount, dec),
    }));
    const taxTotal = round(taxGroups.reduce((s, g) => s + g.amount, 0), dec);

    let grossTotal = taxable + taxTotal;
    /* shipping is either inside the taxable base (taxed) or added on top */
    if (shipping && !inv.shippingTaxable) grossTotal += shipping;

    let roundOff = 0;
    let total;
    if (reg.roundOff) {
      const target = Math.round(grossTotal);
      roundOff = round(target - grossTotal, dec);
      total = target;
    } else {
      total = round(grossTotal, dec);
    }

    /* withholding — TDS reduces what the buyer pays; TCS adds to it */
    const wh = inv.withholding || {};
    let withholding = null;
    if (wh.enabled && num(wh.rate)) {
      const base = wh.base === 'total' ? total : taxable;
      withholding = {
        code: wh.code || 'TDS',
        section: wh.section || '',
        rate: num(wh.rate),
        base: round(base, dec),
        amount: round(base * num(wh.rate) / 100, dec),
      };
    }
    const tds = withholding && withholding.code === 'TDS' ? withholding : null;
    const tcs = withholding && withholding.code === 'TCS' ? withholding : null;

    const netPayable = round(total - (tds ? tds.amount : 0) + (tcs ? tcs.amount : 0), dec);

    return {
      currency: inv.currency || reg.currency,
      decimals: dec,
      inclusive,
      subtotal: round(subtotal, dec),
      discount: round(discount, dec),
      taxable: round(taxable, dec),
      shipping: round(shipping, dec),
      lines,
      taxGroups,
      taxTotal,
      roundOff,
      total: round(total, dec),
      withholding,
      tds,
      tcs,
      netPayable,
      words: words(netPayable, inv.currency || reg.currency),
    };
  }

  /* ============================================================
     Payments, status and ageing
     ============================================================ */
  function paymentsFor(st, invId) {
    return (st.payments || []).filter((p) => p.invoiceId === invId);
  }
  function paidFor(st, invId) {
    return round(paymentsFor(st, invId).reduce((s, p) => s + num(p.amount), 0), 2);
  }

  function statusOf(st, inv, t) {
    if (inv.status === 'void') return 'void';
    const total = t || totals(inv, st);
    const paid = paidFor(st, inv.id);
    if (paid >= total.netPayable - 0.01 && total.netPayable > 0) return 'paid';
    if (paid > 0) return 'partial';
    if (inv.status === 'draft') return 'draft';
    if (inv.dueDate && inv.dueDate < todayISO()) return 'overdue';
    return 'sent';
  }

  const STATUS_LABEL = {
    draft: 'Draft', sent: 'Sent', partial: 'Partly paid', paid: 'Paid', overdue: 'Overdue', void: 'Void',
  };

  function ageing(st, kind, asOf) {
    const asOfDate = asOf || todayISO();
    const rows = (st.invoices || [])
      .filter((i) => (i.kind || 'invoice') === kind && i.status !== 'void')
      .map((i) => {
        const t = totals(i, st);
        const paid = paidFor(st, i.id);
        const due = t.netPayable - paid;
        const days = daysBetween(i.dueDate, asOfDate);
        return { inv: i, totals: t, paid, due: round(due, 2), daysOverdue: days, status: statusOf(st, i, t) };
      })
      .filter((r) => r.due > 0.004);

    const bucket = (d) => (d <= 0 ? 'current' : d <= 30 ? 'b1' : d <= 60 ? 'b2' : d <= 90 ? 'b3' : 'b4');
    const sums = { current: 0, b1: 0, b2: 0, b3: 0, b4: 0, total: 0 };
    rows.forEach((r) => {
      const b = bucket(r.daysOverdue);
      sums[b] += r.due;
      sums.total += r.due;
      r.bucket = b;
    });
    return { rows, sums, asOf: asOfDate };
  }

  /* ============================================================
     Statement import + reconciliation
     ============================================================ */
  function detectDelimiter(text) {
    const line = text.split(/\r?\n/).find((l) => l.trim()) || '';
    const counts = { ',': 0, ';': 0, '\t': 0, '|': 0 };
    let inQ = false;
    for (const ch of line) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && counts[ch] != null) counts[ch]++;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || ',';
  }

  function parseCsv(text, delimiter) {
    const d = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [];
    let field = '';
    let inQ = false;
    const src = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQ) {
        if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') inQ = false;
        else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === d) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (ch !== '\r') field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  }

  const HEADER_HINTS = {
    date: /^(txn\s*date|transaction\s*date|value\s*date|posting\s*date|date)$/i,
    description: /(description|narration|particulars|details|memo|remarks|payee)/i,
    debit: /(debit|withdrawal|withdrawals|paid\s*out|payment|dr\b)/i,
    credit: /(credit|deposit|deposits|paid\s*in|receipt|cr\b)/i,
    balance: /(balance|running\s*balance|closing\s*balance)/i,
    ref: /(ref|chq|cheque|utr|transaction\s*id|txn\s*id|instrument)/i,
  };

  function mapHeaders(headerRow) {
    const map = {};
    headerRow.forEach((h, idx) => {
      const name = String(h || '').trim();
      Object.entries(HEADER_HINTS).forEach(([key, re]) => {
        if (map[key] == null && re.test(name)) map[key] = idx;
      });
    });
    return map;
  }

  function parseAmount(raw) {
    let s = String(raw ?? '').trim();
    if (!s) return null;
    let negative = false;
    if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
    if (/(\bdr\b|debit)$/i.test(s) && !/cr/i.test(s)) negative = true;
    s = s.replace(/(cr|dr)\b/gi, '').replace(/[^0-9.\-]/g, '');
    if (!s || s === '-' || s === '.') return null;
    const n = parseFloat(s);
    if (!Number.isFinite(n)) return null;
    return negative ? -Math.abs(n) : n;
  }

  function parseDateCell(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      let [, a, b, c] = m;
      if (c.length === 2) c = (Number(c) > 50 ? '19' : '20') + c;
      const dayFirst = Number(a) > 12 || Number(b) <= 12;
      const day = dayFirst ? a : b;
      const mon = dayFirst ? b : a;
      return `${c}-${pad(mon)}-${pad(day)}`;
    }
    const d = new Date(s);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }

  function importStatement(text, accountId) {
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error('The file needs a header row and at least one transaction.');
    const headerIdx = rows.findIndex((r) => {
      const map = mapHeaders(r);
      return map.date != null && (map.debit != null || map.credit != null || map.balance != null);
    });
    if (headerIdx < 0) throw new Error('Could not find date / debit / credit columns in the header.');
    const map = mapHeaders(rows[headerIdx]);
    const body = rows.slice(headerIdx + 1);
    let running = 0;
    let lastBalance = null;

    const lines = body.map((r) => {
      const cell = (k) => (map[k] != null ? r[map[k]] : '');
      const debit = parseAmount(cell('debit'));
      const credit = parseAmount(cell('credit'));
      const balanceRaw = parseAmount(cell('balance'));
      const amount = credit != null && credit > 0 ? credit : debit != null ? -Math.abs(debit) : null;
      if (amount == null && !parseDateCell(cell('date'))) return null;
      const amt = amount == null ? 0 : amount;
      running = round(running + amt, 2);
      if (balanceRaw != null) lastBalance = balanceRaw;
      return {
        id: uid('sl'),
        accountId: accountId || '',
        date: parseDateCell(cell('date')),
        description: String(cell('description') || '').trim(),
        ref: String(cell('ref') || '').trim(),
        debit: amt < 0 ? Math.abs(amt) : 0,
        credit: amt > 0 ? amt : 0,
        amount: amt,
        balance: balanceRaw != null ? balanceRaw : round(running, 2),
        matchedPaymentId: '',
        importedAt: new Date().toISOString(),
      };
    }).filter(Boolean);

    return { lines, closingBalance: lastBalance };
  }

  function scoreMatch(line, inv, t) {
    const outstanding = round(t.netPayable - 0, 2);
    const amount = num(line.amount);
    let score = 0;
    if (amount <= 0) return 0;
    const diff = Math.abs(amount - outstanding);
    if (diff <= 0.02 * Math.max(1, outstanding) + 0.5) score += 60;
    else if (diff <= outstanding * 0.05) score += 25;
    else return 0;

    const hay = `${line.description} ${line.ref}`.toLowerCase();
    if (hay.includes(String(inv.number || '').toLowerCase())) score += 40;
    const last4 = String(inv.number || '').slice(-4);
    if (last4 && hay.includes(last4)) score += 10;
    const name = (partyLabel(load(), inv) || '').toLowerCase().split(/\s+/)[0];
    if (name && name.length > 2 && hay.includes(name)) score += 20;
    const dd = Math.abs(daysBetween(inv.date, line.date));
    if (dd <= 7) score += 12;
    else if (dd <= 30) score += 6;
    return score;
  }

  function autoMatch(st) {
    const matches = [];
    const openLines = (st.statementLines || []).filter((l) => !l.matchedPaymentId && num(l.credit) > 0);
    const openInvoices = (st.invoices || []).filter((i) => {
      if (i.kind === 'bill' || i.status === 'void') return false;
      const t = totals(i, st);
      return t.netPayable - paidFor(st, i.id) > 0.004;
    });

    const proposals = [];
    openInvoices.forEach((inv) => {
      const t = totals(inv, st);
      const outstanding = round(t.netPayable - paidFor(st, inv.id), 2);
      openLines.forEach((line) => {
        const candidate = { ...inv };
        const s = scoreMatch(line, candidate, { netPayable: outstanding });
        if (s >= 55) proposals.push({ inv, line, score: s, amount: outstanding });
      });
    });

    proposals.sort((a, b) => b.score - a.score);
    const usedInv = new Set();
    const usedLine = new Set();
    proposals.forEach((p) => {
      if (usedInv.has(p.inv.id) || usedLine.has(p.line.id)) return;
      usedInv.add(p.inv.id);
      usedLine.add(p.line.id);
      const payment = {
        id: uid('pay'),
        invoiceId: p.inv.id,
        date: p.line.date || todayISO(),
        amount: p.amount,
        method: 'Bank transfer',
        ref: p.line.ref || p.line.description.slice(0, 40),
        bankLineId: p.line.id,
      };
      st.payments.push(payment);
      p.line.matchedPaymentId = payment.id;
      matches.push({ invoiceNumber: p.inv.number, amount: p.amount, date: payment.date });
    });
    return matches;
  }

  /* ============================================================
     Validation
     ============================================================ */
  function issues(inv, st) {
    st = st || load();
    const reg = region(inv.regionId);
    const out = [];
    const cust = customerById(st, inv.customerId);
    if (!cust) out.push('No customer or vendor is selected.');
    if (!String(inv.number || '').trim()) out.push('This document has no number yet.');
    if (!(inv.items || []).some((i) => String(i.description || '').trim())) out.push('Add at least one line item.');
    (inv.items || []).forEach((it, idx) => {
      if (!String(it.description || '').trim()) return;
      if (num(it.qty) <= 0) out.push(`Line ${idx + 1}: quantity must be greater than zero.`);
      if (num(it.rate) < 0) out.push(`Line ${idx + 1}: rate cannot be negative.`);
      if (reg.taxSystem === 'gst' && !String(it.hsn || '').trim()) {
        out.push(`Line ${idx + 1}: HSN / SAC code is expected on a GST invoice.`);
      }
    });
    if (reg.id === 'IN' && cust && cust.taxId) {
      const ok = taxIdValid(reg, cust.taxId);
      if (ok === false) out.push('The customer GSTIN does not look valid — check the 15-character format.');
    }
    if (reg.id === 'IN' && st.settings.gstin && taxIdValid(reg, st.settings.gstin) === false) {
      out.push('Your own GSTIN does not look valid.');
    }
    if (inv.dueDate && inv.date && inv.dueDate < inv.date) out.push('The due date is before the invoice date.');
    if (reg.eu && inv.reverseCharge && cust && !cust.taxId) {
      out.push('Reverse charge needs the customer VAT number.');
    }
    if (reg.roundOff && Math.abs((totals(inv, st).roundOff || 0)) >= 1) {
      out.push('Round-off is larger than expected — check the tax rates.');
    }
    return out;
  }

  /* ============================================================
     A4 rendering
     ============================================================ */
  function issuerBlock(st, reg) {
    const s = st.settings;
    const has = (needle) => needle && String(s.address || '').toLowerCase().includes(String(needle).toLowerCase());
    const cityLine = [s.city, s.state, s.postal].filter(Boolean).join(', ');
    const lines = [s.address];
    if (cityLine && !has(s.city)) lines.push(cityLine);
    if (s.country && !has(s.country)) lines.push(s.country);
    const body = lines.filter((x) => String(x || '').trim());
    const ids = [];
    if (s.gstin) ids.push(`${reg && reg.id === 'IN' ? 'GSTIN' : (reg ? reg.taxIdLabel : 'Tax ID')} ${esc(s.gstin)}`);
    if (!reg || reg.id === 'IN') {
      if (s.pan) ids.push(`PAN ${esc(s.pan)}`);
      if (s.cin) ids.push(`CIN ${esc(s.cin)}`);
    }
    return `
      <div class="inv-issuer">
        ${s.logo ? `<img class="inv-logo" src="${esc(s.logo)}" alt="" />`
    : `<div class="inv-logo inv-logo-mono">${esc((s.name || 'R').slice(0, 1).toUpperCase())}</div>`}
        <div class="inv-issuer-text">
          <h1>${esc(s.legalName || s.name)}</h1>
          ${body.map((l) => `<p>${esc(l)}</p>`).join('')}
          <p class="inv-issuer-ids">${ids.filter(Boolean).join(' &nbsp;·&nbsp; ')}</p>
          <p class="inv-issuer-ids">${[s.phone, s.email, s.website].filter(Boolean).map(esc).join(' · ')}</p>
        </div>
      </div>`;
  }

  function invHeaderHtml(st, reg, rightHtml) {
    const s = st.settings || {};
    const b = (typeof ws !== 'undefined' && ws && ws.brand) ? ws.brand : null;
    if (typeof renderBrandLetterhead === 'function' && b && b.useBrandLetterhead !== false) {
      const has = (needle) => needle && String(s.address || '').toLowerCase().includes(String(needle).toLowerCase());
      const cityLine = [s.city, s.state, s.postal].filter(Boolean).join(', ');
      const lines = [s.address];
      if (cityLine && !has(s.city)) lines.push(cityLine);
      if (s.country && !has(s.country)) lines.push(s.country);
      const addr = lines.filter((x) => String(x || '').trim()).join(', ');
      const merged = {
        ...b,
        name: s.legalName || s.name || b.name,
        address: addr || b.address,
        phone: s.phone || b.phone,
        email: s.email || b.email,
        website: s.website || b.website,
        gstin: s.gstin || b.gstin,
        cin: s.cin || b.cin,
        logo: s.logo || b.logo,
      };
      return renderBrandLetterhead(merged, { dense: true, ids: true, class: 'qd-lh-inv', right: rightHtml });
    }
    return `<header class="inv-head">${issuerBlock(st, reg)}${rightHtml}</header>`;
  }

  function partyBlock(title, p, reg) {
    if (!p) {
      return `<div class="inv-party"><h3>${esc(title)}</h3><p class="inv-empty">Not selected</p></div>`;
    }
    const has = (needle) => needle && String(p.address || '').toLowerCase().includes(String(needle).toLowerCase());
    const cityLine = [p.city, p.state, p.postal].filter(Boolean).join(', ');
    const addr = [p.address];
    if (cityLine && !has(p.city)) addr.push(cityLine);
    if (p.country && !has(p.country)) addr.push(p.country);
    return `
      <div class="inv-party">
        <h3>${esc(title)}</h3>
        <p class="inv-party-name">${esc(p.name || '—')}</p>
        ${p.attn ? `<p>Attn: ${esc(p.attn)}</p>` : ''}
        ${addr.map((l) => `<p>${esc(l)}</p>`).join('')}
        ${p.taxId ? `<p class="inv-party-tax">${esc(reg.taxIdLabel)}: ${esc(p.taxId)}</p>` : ''}
        ${p.email ? `<p>${esc(p.email)}</p>` : ''}
      </div>`;
  }

  function indiaStateName(code) {
    return IN_STATES[code] || '';
  }

  function itemTable(inv, t, reg, st) {
    const isIndia = reg.taxSystem === 'gst';
    const currency = t.currency;
    const d = t.decimals;
    const hasDisc = t.lines.some((l) => l.discount > 0);

    if (isIndia) {
      const showsIgst = t.taxGroups.some((g) => g.code === 'IGST');
      return `
      <table class="inv-table inv-table-in">
        <thead>
          <tr>
            <th class="c-idx">#</th>
            <th class="c-desc">Description of goods / services</th>
            <th class="c-hsn">HSN / SAC</th>
            <th class="c-qty">Qty</th>
            <th class="c-rate">Rate</th>
            ${hasDisc ? '<th class="c-disc">Disc.</th>' : ''}
            <th class="c-amt">Taxable value</th>
            ${showsIgst
    ? '<th class="c-tax">IGST</th>'
    : '<th class="c-tax">CGST</th><th class="c-tax">SGST</th>'}
            <th class="c-amt">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${t.lines.map((l, i) => {
    const cgst = l.components.find((c) => c.code === 'CGST');
    const sgst = l.components.find((c) => c.code === 'SGST');
    const igst = l.components.find((c) => c.code === 'IGST');
    const cell = (c) => (c
      ? `<span class="inv-tax-cell"><b>${money(l.taxable * c.rate / 100, currency, d)}</b><i>${plain(c.rate, 2)}%</i></span>`
      : '—');
    return `<tr>
              <td class="c-idx">${i + 1}</td>
              <td class="c-desc">${esc(l.description || '—')}</td>
              <td class="c-hsn">${esc(l.hsn || '—')}</td>
              <td class="c-qty">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td>
              <td class="c-rate">${money(l.rate, currency, d)}</td>
              ${hasDisc ? `<td class="c-disc">${l.discount ? money(l.discount, currency, d) : '—'}</td>` : ''}
              <td class="c-amt">${money(l.taxable, currency, d)}</td>
              ${showsIgst ? `<td class="c-tax">${cell(igst)}</td>`
    : `<td class="c-tax">${cell(cgst)}</td><td class="c-tax">${cell(sgst)}</td>`}
              <td class="c-amt">${money(l.total, currency, d)}</td>
            </tr>`;
  }).join('')}
        </tbody>
      </table>`;
    }

    return `
      <table class="inv-table">
        <thead>
          <tr>
            <th class="c-idx">#</th>
            <th class="c-desc">Description</th>
            <th class="c-qty">Qty</th>
            <th class="c-rate">Unit price</th>
            ${hasDisc ? '<th class="c-disc">Disc.</th>' : ''}
            <th class="c-amt">Net</th>
            <th class="c-tax">${esc(reg.taxLabel)}</th>
            <th class="c-amt">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${t.lines.map((l, i) => `<tr>
            <td class="c-idx">${i + 1}</td>
            <td class="c-desc">${esc(l.description || '—')}${l.hsn ? `<span class="inv-hsn">${esc(l.hsn)}</span>` : ''}</td>
            <td class="c-qty">${qtyFmt(l.qty)}${l.unit ? ' ' + esc(l.unit) : ''}</td>
            <td class="c-rate">${money(l.rate, currency, d)}</td>
            ${hasDisc ? `<td class="c-disc">${l.discount ? money(l.discount, currency, d) : '—'}</td>` : ''}
            <td class="c-amt">${money(l.taxable, currency, d)}</td>
            <td class="c-tax"><span class="inv-tax-cell"><b>${money(l.tax, currency, d)}</b><i>${plain(l.ratePct, 2)}%</i></span></td>
            <td class="c-amt">${money(l.total, currency, d)}</td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  }

  function totalsBlock(inv, t, reg) {
    const c = t.currency;
    const d = t.decimals;
    const row = (label, value, cls = '') => `<tr class="${cls}"><th>${esc(label)}</th><td>${value}</td></tr>`;
    const rows = [];
    rows.push(row('Subtotal', money(t.subtotal, c, d)));
    if (t.discount > 0) rows.push(row('Discount', '− ' + money(t.discount, c, d)));
    if (t.discount > 0 || t.shipping) rows.push(row('Taxable value', money(t.taxable, c, d)));
    if (t.shipping && !inv.shippingTaxable) rows.push(row('Shipping / handling', money(t.shipping, c, d)));
    t.taxGroups.forEach((g) => {
      rows.push(row(`${g.code} @ ${plain(g.rate, 2)}%`, money(g.amount, c, d)));
    });
    if (t.roundOff) rows.push(row('Round off', (t.roundOff > 0 ? '+ ' : '− ') + money(Math.abs(t.roundOff), c, d)));
    rows.push(row(inv.kind === 'bill' ? 'Bill total' : 'Invoice total', money(t.total, c, d), 'inv-total-row'));
    if (t.withholding) {
      const label = t.withholding.code === 'TDS'
        ? `Less: TDS ${t.withholding.section ? 'u/s ' + t.withholding.section : ''} @ ${plain(t.withholding.rate, 2)}%`
        : `Add: TCS @ ${plain(t.withholding.rate, 2)}%`;
      rows.push(row(label, (t.withholding.code === 'TDS' ? '− ' : '+ ') + money(t.withholding.amount, c, d)));
      rows.push(row('Net payable', money(t.netPayable, c, d), 'inv-net-row'));
    }
    return `<table class="inv-totals">${rows.join('')}</table>`;
  }

  function invoiceHTML(inv, st) {
    st = st || load();
    const reg = region(inv.regionId);
    const t = totals(inv, st);
    const cust = customerById(st, inv.customerId);
    const s = st.settings;
    const status = statusOf(st, inv, t);
    const kindLabel = inv.headerTitle || (inv.kind === 'bill' ? 'BILL' : (reg.taxSystem === 'gst' ? 'TAX INVOICE' : 'INVOICE'));
    const hfCls = `${inv.showHeader === false ? ' doc-no-header' : ''}${inv.showFooter === false ? ' doc-no-footer' : ''}${inv.tone ? ' tone-' + esc(inv.tone) : ''}${inv.density === 'compact' ? ' density-compact' : ''}`;
    const pos = inv.placeOfSupply && reg.taxSystem === 'gst'
      ? `${inv.placeOfSupply} — ${indiaStateName(inv.placeOfSupply)}` : '';
    const meta = [
      [inv.kind === 'bill' ? 'Bill No.' : 'Invoice No.', inv.number],
      ['Date', fmtDate(inv.date, reg.dateOrder)],
      ['Due date', fmtDate(inv.dueDate, reg.dateOrder)],
      ['Currency', inv.currency],
    ];
    if (inv.poNumber) meta.push(['PO / reference', inv.poNumber]);
    if (pos) meta.push(['Place of supply', pos]);

    const bankRows = [
      s.bankName ? ['Bank', s.bankName] : null,
      s.bankAccount ? ['Account no.', s.bankAccount] : null,
      s.ifsc ? ['IFSC', s.ifsc] : null,
      s.iban ? ['IBAN', s.iban] : null,
      s.swift ? ['SWIFT', s.swift] : null,
      s.upi ? ['UPI', s.upi] : null,
    ].filter(Boolean);

    return `
    <article class="slip inv-sheet${status === 'draft' ? ' is-draft' : ''}${hfCls}" data-inv-doc="${esc(inv.id)}">
      <div class="inv-inner">
        <div class="inv-accent"></div>

        ${inv.showHeader === false ? '' : invHeaderHtml(st, reg, `<div class="inv-head-right">
            <div class="inv-kind">${esc(kindLabel)}</div>
            <table class="inv-meta">
              ${meta.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || '—')}</td></tr>`).join('')}
            </table>
          </div>`)}

        <section class="inv-parties">
          ${partyBlock(reg.id === 'US' ? 'Bill to' : (inv.kind === 'bill' ? 'Vendor' : 'Bill to'), cust, reg)}
          <div class="inv-party inv-terms">
            <h3>Terms</h3>
            <p>${esc(inv.terms || '—')}</p>
            ${inv.ref ? `<p><b>Reference:</b> ${esc(inv.ref)}</p>` : ''}
            ${inv.reverseCharge ? '<p class="inv-flag">Reverse charge — tax payable by the recipient.</p>' : ''}
            ${inv.kind === 'bill' ? '<p class="inv-flag">Received bill</p>' : ''}
          </div>
        </section>

        <div class="inv-table-wrap">
          ${itemTable(inv, t, reg, st)}
        </div>

        <section class="inv-summary">
          <div class="inv-words">
            <h3>Amount in words</h3>
            <p>${esc(t.words)}</p>
            ${inv.notes ? `<h3>Notes</h3><p class="inv-notes">${esc(inv.notes)}</p>` : ''}
            ${inv.reverseCharge ? '<p class="inv-flag">Supply attracts reverse charge under the applicable GST law.</p>' : ''}
            ${reg.taxSystem === 'gst' && cust && cust.taxId ? '<p class="inv-small">Customer GSTIN quoted above for input tax credit.</p>' : ''}
          </div>
          ${totalsBlock(inv, t, reg)}
        </section>

        ${s.showBank && bankRows.length ? `<section class="inv-pay">
          <h3>Payment details</h3>
          <div class="inv-pay-grid">
            ${bankRows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
          </div>
          ${cust && cust.terms ? `<p class="inv-small">Customer terms: ${esc(cust.terms)}</p>` : ''}
        </section>` : ''}

        ${inv.showFooter === false ? '' : `<footer class="inv-foot">
          ${((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.footerStyle === 'none') ? '<div class="inv-foot-note"></div>' : `<div class="inv-foot-note">
            <p>${esc((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.footerNote) || 'This is a computer-generated document. Please quote the document number on every payment.')}</p>
            <p class="inv-small">${esc((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.footerShowIds !== false && (s.cin || s.gstin)) ? [s.cin ? 'CIN: ' + s.cin : '', s.gstin ? 'GSTIN: ' + s.gstin : ''].filter(Boolean).join(' · ') : 'Generated with QuikTools. This document is a tax record of the issuing business.')}</p>
          </div>`)}
          ${s.showSignature ? `<div class="inv-sign">
            ${s.signature ? `<img src="${esc(s.signature)}" alt="" />` : ''}
            <div class="inv-sign-line"></div>
            <b>For ${esc(s.legalName || s.name)}</b>
            <span>${esc((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.signatoryName) ? `${ws.brand.signatoryName}${ws.brand.signatoryRole ? ' · ' + ws.brand.signatoryRole : ''}` : 'Authorised signatory')}</span>
          </div>` : ''}
        </footer>`}

        ${status === 'draft' ? '<div class="inv-draft-mark">DRAFT</div>' : ''}
        <div class="inv-page-no">${esc(inv.number || '')} · ${esc(partyLabel(st, inv))}</div>
      </div>
      ${(typeof stampLayer === 'function' && typeof ws !== 'undefined') ? stampLayer(ws, inv) : ''}
      ${(typeof signatureLayer === 'function') ? signatureLayer(inv) : ''}
    </article>`;
  }

  /* ============================================================
     Statement parsing — shared by CSV and PDF imports
     ============================================================ */
  const MONTH_INDEX = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  };

  const DATE_RE = /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-\/.]?[A-Za-z]{3,9}[\s\-\/.]?\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4})\b/;

  function parseStatementDate(raw) {
    const s = String(raw || '').trim().replace(/,/g, '').replace(/\s+/g, ' ');
    let m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      let [, a, b, c] = m;
      if (c.length === 2) c = (Number(c) > 50 ? '19' : '20') + c;
      const dayFirst = Number(a) > 12 || Number(b) <= 12;
      return `${c}-${pad(dayFirst ? b : a)}-${pad(dayFirst ? a : b)}`;
    }
    m = s.match(/^(\d{1,2})[\s\-\/.]?([A-Za-z]{3,9})[\s\-\/.]?(\d{2,4})$/);
    if (m) {
      const mon = MONTH_INDEX[m[2].toLowerCase().slice(0, 4)] || MONTH_INDEX[m[2].toLowerCase().slice(0, 3)];
      if (mon) {
        const y = m[3].length === 2 ? (Number(m[3]) > 50 ? '19' : '20') + m[3] : m[3];
        return `${y}-${pad(mon)}-${pad(m[1])}`;
      }
    }
    m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2})\s+(\d{2,4})$/);
    if (m) {
      const mon = MONTH_INDEX[m[1].toLowerCase().slice(0, 3)];
      if (mon) {
        const y = m[3].length === 2 ? (Number(m[3]) > 50 ? '19' : '20') + m[3] : m[3];
        return `${y}-${pad(mon)}-${pad(m[2])}`;
      }
    }
    return '';
  }

  function moneyToken(raw) {
    let t = String(raw ?? '').trim().replace(/[₹$£€]/g, '').replace(/\.$/, '');
    if (!t) return null;
    if (!/^\(?-?\d[\d,]*(?:\.\d{1,2})?\)?\s*(?:cr|dr)?$/i.test(t)) return null;
    /* a bare integer is far more likely to be part of the description */
    if (!/[,.]/.test(t) && !/(cr|dr)$/i.test(t)) return null;
    return t;
  }

  function moneyValue(raw) {
    let s = String(raw ?? '').trim();
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/cr$/i.test(s)) { neg = false; s = s.replace(/cr$/i, ''); }
    else if (/dr$/i.test(s)) { neg = true; s = s.replace(/dr$/i, ''); }
    s = s.replace(/[^0-9.\-]/g, '');
    const n = parseFloat(s);
    if (!Number.isFinite(n)) return null;
    return neg ? -Math.abs(n) : n;
  }

  /* figure out where the debit / credit / balance columns sit on the page */
  function detectColumns(lines) {
    for (const line of (lines || []).slice(0, 80)) {
      const t = String(line.text || '').toLowerCase();
      if (!/date|particular|description|narration|txn|transaction/.test(t)) continue;
      const cells = line.cells || [];
      if (!cells.length) continue;
      const centre = (re) => {
        const c = cells.find((x) => re.test(String(x.str || '').trim()));
        return c ? c.x + (c.w || 0) / 2 : null;
      };
      const debit = centre(/^(withdrawals?|debits?|dr\.?|paid out|payments?)$/i);
      const credit = centre(/^(deposits?|credits?|cr\.?|paid in|receipts?)$/i);
      const balance = centre(/balance/i);
      if (debit != null || credit != null || balance != null) return { debit, credit, balance };
    }
    return null;
  }

  function nearestColumn(x, cols) {
    if (!cols) return null;
    let best = null;
    let dist = Infinity;
    ['debit', 'credit', 'balance'].forEach((key) => {
      if (cols[key] == null) return;
      const d = Math.abs(x - cols[key]);
      if (d < dist) { dist = d; best = key; }
    });
    return dist <= 90 ? best : null;
  }

  const SKIP_LINE = /page\s*\d+|statement of|opening balance|closing balance|brought forward|carried forward|generated on|this is a system|ifsc|branch|account no|customer id|nomination|specimen|sample|duplicate|watermark/i;
  /* applied to lines that start with a date — a narration may legitimately
     contain "sample" or "branch", so those words only filter header noise */
  const SKIP_ROW = /opening balance|closing balance|brought forward|carried forward|statement of account/i;

  /* Parse rows that look like: <date> <description> <debit?> <credit?> <balance> */
  function parseStatementLines(lines, accountId) {
    const rows = [];
    const cols = detectColumns(lines);
    let prevBalance = null;
    let lastRow = null;

    (lines || []).forEach((line) => {
      if (line.pageBreak) { lastRow = null; return; }
      const text = String(line.text || '').replace(/\s+/g, ' ').trim();
      if (!text) return;

      const dm = text.match(DATE_RE);
      if (!dm) {
        /* a wrapped description belongs to the previous transaction */
        if (lastRow && !SKIP_LINE.test(text) && !moneyToken(text) && text.length < 120) {
          lastRow.description = `${lastRow.description} ${text}`.trim();
        }
        return;
      }

      const date = parseStatementDate(dm[0]);
      if (!date) return;
      if (SKIP_ROW.test(text)) return;

      let rest = text.slice(dm[0].length).trim();

      /* money cells: use coordinates when the PDF gave them to us */
      let monies = [];
      if (line.cells && line.cells.length) {
        monies = line.cells
          .filter((c) => moneyToken(c.str))
          .map((c) => ({ raw: moneyToken(c.str), x: c.x + (c.w || 0) / 2 }));
      }
      if (!monies.length) {
        const re = /[₹$£€]?\(?-?\d[\d,]*(?:\.\d{1,2})?\)?\s*(?:Cr|Dr)?/gi;
        let m;
        while ((m = re.exec(rest)) !== null) {
          const tok = moneyToken(m[0]);
          if (tok) monies.push({ raw: tok, x: null });
        }
      }

      const vals = monies
        .map((m) => ({ v: moneyValue(m.raw), raw: m.raw, x: m.x }))
        .filter((x) => x.v != null);
      if (!vals.length) return;

      let balance = null;
      if (cols && cols.balance != null) {
        let best = -1;
        let dist = Infinity;
        vals.forEach((x, i) => {
          const d = Math.abs((x.x == null ? -Infinity : x.x) - cols.balance);
          if (x.x != null && d < dist) { dist = d; best = i; }
        });
        if (best >= 0) { balance = Math.abs(vals[best].v); vals.splice(best, 1); }
      }
      if (balance == null && vals.length >= 2) balance = Math.abs(vals.pop().v);

      let debit = null;
      let credit = null;
      const unknown = [];
      vals.forEach((x) => {
        const col = x.x == null ? null : nearestColumn(x.x, cols);
        const v = Math.abs(x.v);
        if (col === 'debit') debit = (debit || 0) + v;
        else if (col === 'credit') credit = (credit || 0) + v;
        else if (col === 'balance') return;
        else if (x.v < 0 || /dr$/i.test(x.raw)) debit = (debit || 0) + v;
        else if (/cr$/i.test(x.raw)) credit = (credit || 0) + v;
        else unknown.push(v);
      });

      const delta = balance != null && prevBalance != null ? round(balance - prevBalance, 2) : null;

      if (debit == null && credit == null) {
        if (unknown.length === 1) {
          const v = unknown[0];
          if (delta != null && delta !== 0 && Math.abs(Math.abs(delta) - v) < 0.05) {
            if (delta > 0) credit = v; else debit = v;
          } else if (delta != null && delta < 0) debit = v;
          else credit = v;
        } else if (unknown.length >= 2) {
          debit = unknown[0];
          credit = unknown[1];
        }
      }

      let amount = round((credit || 0) - (debit || 0), 2);
      if (!amount && delta != null) amount = delta;
      if (!amount && !debit && !credit && balance == null) return;

      let desc = rest;
      for (let i = 0; i < 6; i++) {
        const tail = desc.match(/[\s]+([₹$£€]?\(?-?\d[\d,]*(?:\.\d{1,2})?\)?\s*(?:Cr|Dr)?)\s*$/i);
        if (!tail || !moneyToken(tail[1])) break;
        desc = desc.slice(0, tail.index);
      }
      desc = desc.replace(/\s+/g, ' ').trim();

      if (/opening balance/i.test(desc) || /opening balance/i.test(text)) {
        prevBalance = balance != null ? balance : prevBalance;
        return;
      }

      /* a reference is only useful when it carries digits — "UPI SWIGGY" is not one */
      const refRe = /\b(?:UTR|REF|CHQ|CHEQUE|NEFT|IMPS|RTGS|UPI|TXN)[\/\-:# ]*([A-Z0-9]{4,})\b/gi;
      let refValue = '';
      let refRaw = '';
      for (const mm of desc.matchAll(refRe)) {
        if (/\d/.test(mm[1])) { refValue = mm[1]; refRaw = mm[0]; break; }
      }
      if (refValue) desc = desc.replace(refRaw, ' ').replace(/\s+/g, ' ').trim();

      const row = {
        id: uid('sl'),
        accountId: accountId || '',
        date,
        description: desc || '(no narration)',
        ref: refValue,
        debit: debit || 0,
        credit: credit || 0,
        amount,
        balance: balance != null ? balance : (prevBalance != null ? round(prevBalance + amount, 2) : null),
        matchedPaymentId: '',
        importedAt: new Date().toISOString(),
      };
      if (row.balance != null) prevBalance = row.balance;
      rows.push(row);
      lastRow = row;
    });

    /* Verify the running balance. If the signs are systematically wrong the
       statement was printed newest-first; reverse it and rebuild each movement
       from the balance column, which is exact. */
    let ok = 0;
    let bad = 0;
    let run = null;
    rows.forEach((r) => {
      if (r.balance == null) return;
      if (run != null) {
        if (Math.abs(round(run + r.amount, 2) - r.balance) < 0.05) ok++;
        else bad++;
      }
      run = r.balance;
    });
    if (ok + bad > 2 && bad > ok) {
      rows.reverse();
      /* in ascending order a row's movement is its balance minus the
         balance of the row above it */
      rows.forEach((row, i) => {
        if (row.balance == null) return;
        let prev = null;
        for (let j = i - 1; j >= 0; j--) {
          if (rows[j].balance != null) { prev = rows[j].balance; break; }
        }
        if (prev == null) return;
        const d = round(row.balance - prev, 2);
        row.amount = d;
        row.debit = d < 0 ? Math.abs(d) : 0;
        row.credit = d > 0 ? d : 0;
      });
    }

    return { lines: rows, closingBalance: prevBalance, columns: cols };
  }

  /* ---------------- PDF text extraction ---------------- */
  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error('The PDF reader could not be downloaded — it needs internet access the first time.'));
      document.head.appendChild(el);
    });
  }

  function groupPdfItems(items) {
    const byLine = new Map();
    (items || []).forEach((it) => {
      const str = String(it.str || '');
      if (!str.trim()) return;
      const y = Math.round(it.transform[5]);
      if (!byLine.has(y)) byLine.set(y, []);
      byLine.get(y).push({ str, x: it.transform[4], w: it.width || 0 });
    });
    return [...byLine.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, cells]) => {
        cells.sort((a, b) => a.x - b.x);
        let text = '';
        let end = null;
        cells.forEach((c) => {
          if (end != null) {
            const gap = c.x - end;
            text += ' '.repeat(Math.min(8, Math.max(1, Math.round(gap / 4))));
          }
          text += c.str;
          end = c.x + c.w;
        });
        return { text: text.replace(/\s+$/, ''), cells };
      });
  }

  async function pdfToLines(arrayBuffer) {
    if (!window.pdfjsLib) {
      await loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
    }
    const lib = window.pdfjsLib;
    if (!lib) throw new Error('The PDF reader failed to start.');
    lib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';

    const doc = await lib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
    const lines = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        lines.push(...groupPdfItems(content.items));
        if (i < doc.numPages) lines.push({ text: '', pageBreak: true });
      }
    } finally {
      if (doc.destroy) doc.destroy();
    }
    return lines;
  }

  async function importPdfStatement(arrayBuffer, accountId) {
    const lines = await pdfToLines(arrayBuffer);
    const plain = lines.map((l) => l.text).join('\n');
    if (!lines.length || plain.replace(/\s/g, '').length < 30) {
      throw new Error('This PDF has no text layer — it is probably a scan. Export a CSV from your bank, or run it through Scan & OCR.');
    }
    const parsed = parseStatementLines(lines, accountId);
    if (!parsed.lines.length) {
      throw new Error('No dated transactions were found. The layout may not be a standard statement table — try the CSV export instead.');
    }
    return parsed;
  }

  /* ============================================================
     Statement of account — the user's own ledger, bank-style columns
     ============================================================ */
  function partyMovements(st, scope, partyId) {
    const kind = scope === 'vendor' ? 'bill' : 'invoice';
    const docs = (st.invoices || []).filter((i) =>
      (i.kind || 'invoice') === kind && i.customerId === partyId && i.status !== 'void');
    const ids = new Set(docs.map((d) => d.id));

    const rows = docs.map((d) => {
      const t = totals(d, st);
      const first = (d.items || []).find((it) => String(it.description || '').trim());
      return {
        date: d.date,
        kind: 'doc',
        ref: d.number || '',
        particulars: first ? first.description : (kind === 'bill' ? 'Bill received' : 'Tax invoice'),
        amount: t.netPayable,
        id: d.id,
        sort: d.createdAt || d.date || '',
      };
    });

    (st.payments || []).forEach((p) => {
      if (!ids.has(p.invoiceId)) return;
      rows.push({
        date: p.date,
        kind: 'pay',
        ref: p.ref || '',
        particulars: p.method || 'Payment',
        amount: num(p.amount),
        id: p.id,
        sort: p.createdAt || p.date || '',
      });
    });

    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.sort).localeCompare(String(b.sort)));
    return rows;
  }

  function statementFor(st, opts) {
    st = st || load();
    const o = opts || {};
    const scope = o.scope === 'vendor' ? 'vendor' : 'customer';
    const partyId = o.partyId || '';
    const party = partyId ? customerById(st, partyId) : null;
    const all = partyId ? partyMovements(st, scope, partyId) : [];
    const kind = scope === 'vendor' ? 'bill' : 'invoice';
    const firstDoc = (st.invoices || []).find((i) =>
      i.customerId === partyId && (i.kind || 'invoice') === kind);
    const reg = region((firstDoc && firstDoc.regionId) || st.defaultRegion);
    const cur = (firstDoc && firstDoc.currency) || reg.currency;

    const to = o.to || todayISO();
    const fallbackFrom = String(to).slice(0, 8) + '01';
    const from = o.from || (all.length ? all[0].date : fallbackFrom);

    const delta = (r) => (r.kind === 'doc' ? r.amount : -r.amount);
    const before = all.filter((r) => r.date < from);
    const period = all.filter((r) => r.date >= from && r.date <= to);

    const autoOpening = round(before.reduce((s, r) => s + delta(r), 0), reg.decimals);
    const manualRaw = o.opening;
    const manual = manualRaw != null && String(manualRaw).trim() !== '' && Number.isFinite(num(manualRaw));
    const opening = manual ? round(num(manualRaw), reg.decimals) : autoOpening;

    let run = opening;
    const rows = period.map((r) => {
      const charge = r.kind === 'doc';
      run = round(run + delta(r), reg.decimals);
      const isDebit = scope === 'customer' ? charge : !charge;
      return {
        ...r,
        debit: isDebit ? r.amount : 0,
        credit: isDebit ? 0 : r.amount,
        balance: run,
      };
    });

    const closing = round(run, reg.decimals);
    const ledgerClosing = round(autoOpening + period.reduce((s, r) => s + delta(r), 0), reg.decimals);
    const totalDebit = round(rows.reduce((s, r) => s + r.debit, 0), reg.decimals);
    const totalCredit = round(rows.reduce((s, r) => s + r.credit, 0), reg.decimals);

    return {
      scope, party, partyId,
      kindLabel: scope === 'vendor' ? 'Vendor' : 'Customer',
      from, to, opening, autoOpening, manual,
      rows, totalDebit, totalCredit,
      closing, ledgerClosing,
      difference: round(closing - ledgerClosing, reg.decimals),
      agrees: Math.abs(closing - ledgerClosing) < 0.005,
      currency: cur, decimals: reg.decimals, regionId: reg.id, dateOrder: reg.dateOrder,
      count: rows.length,
    };
  }

  function statementHTML(st, opts) {
    st = st || load();
    const s = statementFor(st, opts);
    const reg = region(s.regionId);
    const c = s.currency;
    const d = s.decimals;
    const m = (v) => money(v, c, d);
    const party = s.party;
    const partyName = (party && party.name) || (s.scope === 'vendor' ? 'No vendor selected' : 'No customer selected');
    const period = `${longDate(s.from, s.dateOrder)} — ${longDate(s.to, s.dateOrder)}`;
    const settings = st.settings;

    const rowsHtml = s.rows.length ? s.rows.map((r) => `<tr>
        <td class="s-date">${esc(fmtDate(r.date, s.dateOrder))}</td>
        <td class="s-part">${esc(r.particulars || '—')}</td>
        <td class="s-ref">${esc(r.ref || '—')}</td>
        <td class="s-amt">${r.debit ? m(r.debit) : '—'}</td>
        <td class="s-amt">${r.credit ? m(r.credit) : '—'}</td>
        <td class="s-amt s-bal">${m(r.balance)}</td>
      </tr>`).join('')
      : '<tr><td colspan="6" class="s-empty">No activity in this period.</td></tr>';

    return `
    <article class="slip inv-sheet stmt-sheet" data-stmt="${esc(s.partyId || 'none')}">
      <div class="inv-inner">
        <div class="inv-accent"></div>

        ${invHeaderHtml(st, reg, `<div class="inv-head-right">
            <div class="inv-kind">STATEMENT OF ACCOUNT</div>
            <table class="inv-meta">
              <tr><th>Date</th><td>${esc(fmtDate(todayISO(), s.dateOrder))}</td></tr>
              <tr><th>Period</th><td>${esc(period)}</td></tr>
              <tr><th>Currency</th><td>${esc(c)}</td></tr>
              <tr><th>Entries</th><td>${s.count}</td></tr>
            </table>
          </div>`)}

        <section class="inv-parties">
          ${partyBlock(s.scope === 'vendor' ? 'Vendor' : 'Customer', party, reg)}
          <div class="inv-party inv-terms">
            <h3>Balance summary</h3>
            <table class="stmt-summary">
              <tr><th>Opening balance b/f</th><td>${m(s.opening)}</td></tr>
              <tr><th>Total debits</th><td>${m(s.totalDebit)}</td></tr>
              <tr><th>Total credits</th><td>${m(s.totalCredit)}</td></tr>
              <tr class="stmt-sum-close"><th>Closing balance c/f</th><td>${m(s.closing)}</td></tr>
            </table>
          </div>
        </section>

        <div class="inv-table-wrap">
          <table class="stmt-table">
            <thead>
              <tr>
                <th class="s-date">Date</th>
                <th class="s-part">Particulars</th>
                <th class="s-ref">Reference</th>
                <th class="s-amt">Debit</th>
                <th class="s-amt">Credit</th>
                <th class="s-amt">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr class="stmt-open">
                <td class="s-date"></td>
                <td class="s-part" colspan="2">Opening balance brought forward</td>
                <td class="s-amt">—</td>
                <td class="s-amt">—</td>
                <td class="s-amt s-bal">${m(s.opening)}</td>
              </tr>
              ${rowsHtml}
              <tr class="stmt-close">
                <td class="s-date"></td>
                <td class="s-part" colspan="2">Closing balance carried forward</td>
                <td class="s-amt">${m(s.totalDebit)}</td>
                <td class="s-amt">${m(s.totalCredit)}</td>
                <td class="s-amt s-bal">${m(s.closing)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <section class="stmt-note ${s.agrees ? 'ok' : 'warn'}">
          ${s.agrees
    ? `<b>Reconciled.</b> Opening balance plus the movements above equals the closing balance, and that agrees with the ${s.scope === 'vendor' ? 'payables' : 'receivables'} ledger for ${esc(partyName)}.`
    : `<b>Opening balance differs from the books.</b> The ledger implies ${m(s.autoOpening)} brought forward, so this statement is out by ${m(Math.abs(s.difference))}. Adjust the opening figure if it came from a previous system.`}
        </section>

        <footer class="inv-foot">
          ${((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.footerStyle === 'none') ? '<div class="inv-foot-note"></div>' : `<div class="inv-foot-note">
            <p>${esc((typeof ws !== 'undefined' && ws && ws.brand && ws.brand.footerNote) || `This statement lists documents and payments recorded in ${settings.name || 'our books'} for the period shown. It is not a bank statement and carries no bank guarantee.`)}</p>
            <p class="inv-small">Prepared ${esc(longDate(todayISO(), s.dateOrder))} · ${s.count} entr${s.count === 1 ? 'y' : 'ies'} · currency ${esc(c)}.</p>
          </div>`)}
          ${settings.showSignature ? `<div class="inv-sign">
            ${settings.signature ? `<img src="${esc(settings.signature)}" alt="" />` : ''}
            <div class="inv-sign-line"></div>
            <b>For ${esc(settings.legalName || settings.name)}</b>
            <span>Authorised signatory</span>
          </div>` : ''}
        </footer>

        <div class="inv-page-no">${esc(partyName)} · ${esc(c)}</div>
      </div>
    </article>`;
  }

  /* ============================================================
     Sample statement generator — fictional bank, for testing only
     ============================================================ */
  const SAMPLE_BANK = {
    name: 'QuickDoc Test Bank',
    branch: 'Sample Branch, Pune',
    ifsc: 'QDTB0000001',
    address: '1 Test Plaza, Pune 411001, Maharashtra',
  };

  function mulberry32(seed) {
    let a = Number(seed) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const SAMPLE_IN = [
    'NEFT CR MERIDIAN SYSTEMS RETAINER',
    'IMPS INWARD ACME RETAIL LLP',
    'UPI RECEIPT NORTHWIND TRADERS',
    'RTGS CRENTRY BLUEPEAK CONSULTING',
    'CHQ DEPOSIT LOCAL CLEARING',
    'INTEREST CREDIT SAVINGS ACCOUNT',
  ];
  const SAMPLE_OUT = [
    'UPI SWIGGY ORDER',
    'POS PURCHASE BIGBAZAAR',
    'IMPS RENT PAYMENT',
    'NEFT SALARY PAYOUT',
    'UPI ELECTRICITY BILL PAYMENT',
    'ATM CASH WITHDRAWAL',
    'RTGS VENDOR PAYMENT',
    'UPI FUEL STATION',
  ];

  /* Build the statement from explicit rows when the caller supplies them —
     otherwise fall back to generated transactions. The closing balance and
     every running balance are always recomputed from opening + movements. */
  function sampleModel(opts) {
    const o = opts || {};
    const opening = round(num(o.opening), 2);
    const source = Array.isArray(o.rows) ? o.rows : sampleTransactions(o).rows;

    let run = opening;
    let totalDebit = 0;
    let totalCredit = 0;
    const rows = source.map((r) => {
      const debit = round(num(r.debit), 2);
      const credit = round(num(r.credit), 2);
      totalDebit = round(totalDebit + debit, 2);
      totalCredit = round(totalCredit + credit, 2);
      run = round(run + credit - debit, 2);
      return {
        date: r.date || '',
        particulars: r.particulars || '',
        ref: r.ref || '',
        debit,
        credit,
        balance: run,
      };
    });

    const dates = rows.map((r) => r.date).filter(Boolean).sort();
    const from = o.from || dates[0] || todayISO();
    const to = o.to || dates[dates.length - 1] || todayISO();

    return {
      rows, opening,
      closing: run,
      totalDebit, totalCredit,
      movements: round(totalCredit - totalDebit, 2),
      from, to, count: rows.length,
    };
  }

  /* Live HTML preview — same data the PDF writer uses */
  function sampleStatementHTML(opts) {
    const o = opts || {};
    const m = sampleModel(o);
    const accName = String(o.accountName || 'Current Account');
    const accNo = String(o.accountNumber || 'XXXX XXXX 4821');
    const n = (v) => plain(v, 2);

    const rows = m.rows.length ? m.rows.map((r) => `<tr>
        <td class="smp-date">${esc(fmtDate(r.date, 'dmy'))}</td>
        <td class="smp-part">${esc(r.particulars || '—')}</td>
        <td class="smp-ref">${esc(r.ref || '—')}</td>
        <td class="smp-amt">${r.debit ? n(r.debit) : '—'}</td>
        <td class="smp-amt">${r.credit ? n(r.credit) : '—'}</td>
        <td class="smp-amt smp-bal">${n(r.balance)}</td>
      </tr>`).join('')
      : '<tr><td colspan="6" class="smp-empty">No transactions yet — add one, generate a set, or upload a CSV.</td></tr>';

    return `
    <article class="smp-sheet">
      <div class="smp-watermark" aria-hidden="true">SAMPLE</div>
      <header class="smp-head">
        <div>
          <h2>${esc(SAMPLE_BANK.name)}</h2>
          <p>${esc(SAMPLE_BANK.branch)} · IFSC ${esc(SAMPLE_BANK.ifsc)}</p>
          <p>${esc(SAMPLE_BANK.address)}</p>
        </div>
        <div class="smp-head-right">
          <b>STATEMENT OF ACCOUNT</b>
          <span>Test document</span>
        </div>
      </header>

      <div class="smp-meta">
        <div><span>Account Number</span><b>${esc(accNo)}</b></div>
        <div><span>Account Type</span><b>${esc(accName)}</b></div>
        <div><span>Statement Period</span><b>${esc(fmtDate(m.from, 'dmy'))} to ${esc(fmtDate(m.to, 'dmy'))}</b></div>
        <div><span>Currency</span><b>INR</b></div>
      </div>

      <div class="smp-opening">
        <div><span>Opening Balance</span><b>${n(m.opening)}</b></div>
        <div><span>Closing Balance</span><b>${n(m.closing)}</b></div>
      </div>

      <table class="smp-table">
        <thead>
          <tr>
            <th class="smp-date">DATE</th>
            <th class="smp-part">PARTICULARS</th>
            <th class="smp-ref">REFERENCE</th>
            <th class="smp-amt">WITHDRAWAL</th>
            <th class="smp-amt">DEPOSIT</th>
            <th class="smp-amt">BALANCE</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr>
            <td colspan="3">Closing balance carried forward</td>
            <td class="smp-amt">${n(m.totalDebit)}</td>
            <td class="smp-amt">${n(m.totalCredit)}</td>
            <td class="smp-amt smp-bal">${n(m.closing)}</td>
          </tr>
        </tfoot>
      </table>

      <footer class="smp-foot">
        <p>Sample document generated by QuickDoc tools to test statement import. It is not a bank statement and has no monetary value.</p>
        <span>${m.count} entr${m.count === 1 ? 'y' : 'ies'}</span>
      </footer>
    </article>`;
  }

  function sampleTransactions(opts) {
    const o = opts || {};
    const rand = mulberry32(num(o.seed) || 7);
    const count = clamp(Math.round(num(o.count) || 20), 3, 200);
    const opening = round(num(o.opening), 2);
    const to = o.to || todayISO();
    const from = o.from || addDays(to, -45);
    const span = Math.max(1, daysBetween(from, to));

    const offsets = [];
    for (let i = 0; i < count; i++) offsets.push(Math.floor(rand() * (span + 1)));
    offsets.sort((a, b) => a - b);

    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const pad8 = () => String(Math.floor(rand() * 90000000) + 10000000);
    let balance = opening;
    const rows = [];

    offsets.forEach((off) => {
      const date = addDays(from, off);
      const wantsCredit = rand() < 0.38;
      let amount = wantsCredit
        ? Math.round((2000 + rand() * 58000) / 100) * 100
        : Math.round((250 + rand() * 24000) / 50) * 50;
      let isCredit = wantsCredit;
      /* never let the sample account go overdrawn — flip to a receipt instead */
      if (!isCredit && amount > balance * 0.75) {
        isCredit = true;
        amount = Math.round((5000 + rand() * 25000) / 100) * 100;
      }
      if (balance <= 0 && !isCredit) { isCredit = true; amount = 10000; }
      balance = round(balance + (isCredit ? amount : -amount), 2);
      rows.push({
        date,
        valueDate: date,
        particulars: isCredit ? pick(SAMPLE_IN) : pick(SAMPLE_OUT),
        ref: (isCredit ? 'NEFT' : 'UPI') + pad8(),
        debit: isCredit ? 0 : amount,
        credit: isCredit ? amount : 0,
        balance,
      });
    });

    return { rows, opening, closing: round(balance, 2), from, to, count };
  }

  /* ---------------- minimal PDF writer ---------------- */
  function pdfEscape(str) {
    return String(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  /* Helvetica advance widths (1/1000 em) — enough of the AFM to measure a line */
  const PDF_WIDTHS = (() => {
    const w = {
      ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191,
      '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278,
      ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015,
      '[': 278, '\\': 278, ']': 278, '^': 469, _: 556, '`': 333,
      '{': 334, '|': 260, '}': 334, '~': 584, '·': 278, '—': 1000, '…': 1000,
    };
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const upperW = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const lowerW = [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500];
    upper.split('').forEach((ch, i) => { if (w[ch] == null) w[ch] = upperW[i]; });
    lower.split('').forEach((ch, i) => { if (w[ch] == null) w[ch] = lowerW[i]; });
    for (let i = 0; i <= 9; i++) w[String(i)] = 556;
    return w;
  })();

  function pdfWidth(str, size, bold) {
    let w = 0;
    for (const ch of String(str)) {
      const cw = PDF_WIDTHS[ch] != null ? PDF_WIDTHS[ch] : 556;
      w += bold ? cw * 1.04 : cw;
    }
    return (w * size) / 1000;
  }

  /* shorten until it measures within maxW, then add an ellipsis */
  function fitText(str, size, maxW) {
    let s = String(str == null ? '' : str);
    if (pdfWidth(s, size) <= maxW) return s;
    while (s.length > 1 && pdfWidth(s + '..', size) > maxW) s = s.slice(0, -1);
    return s.replace(/[\s·]+$/, '') + '..';
  }

  function pdfBytes(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    return bytes;
  }

  function buildPdf(pageContents) {
    const objs = [];
    const pageNums = [];
    let next = 5;
    pageContents.forEach(() => { pageNums.push(next); next += 2; });

    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Kids [${pageNums.map((n) => n + ' 0 R').join(' ')}] /Count ${pageContents.length} >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    pageContents.forEach((content, i) => {
      const p = pageNums[i];
      objs[p] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
        + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${p + 1} 0 R >>`;
      objs[p + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    });

    let out = '%PDF-1.4\n';
    const offsets = [];
    for (let i = 1; i < objs.length; i++) {
      if (!objs[i]) continue;
      offsets[i] = out.length;
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) {
      out += `${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return pdfBytes(out);
  }

  function samplePageContent(opts, model, chunk, pageIdx, pageCount) {
    const o = opts || {};
    const accName = String(o.accountName || 'Current Account');
    const accNo = String(o.accountNumber || 'XXXX XXXX 4821');
    const ops = [];
    const text = (x, y, size, str, bold, grey) => {
      const safe = String(str).replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
      ops.push(`BT ${grey != null ? grey : 0} g ${bold ? '/F2' : '/F1'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfEscape(safe)}) Tj ET`);
    };
    const right = (xRight, y, size, str, bold, grey) => {
      text(xRight - pdfWidth(str, size, bold), y, size, str, bold, grey);
    };
    const rule = (x1, x2, y, w, grey) => {
      ops.push(`${grey != null ? grey : 0.55} G ${w || 0.6} w ${x1} ${y} m ${x2} ${y} l S 0 G`);
    };
    const fill = (x, y, w, h, grey) => ops.push(`${grey} g ${x} ${y} ${w} ${h} re f 0 g`);

    /* watermark first so it sits under the text */
    ops.push(`q ${0.866} ${0.5} ${-0.5} ${0.866} 105 307 cm BT 0.93 g /F2 74 Tf 1 0 0 1 0 0 Tm (SAMPLE) Tj ET Q`);

    text(40, 795, 15, SAMPLE_BANK.name, true);
    text(40, 780, 8, `${SAMPLE_BANK.branch}  ·  IFSC ${SAMPLE_BANK.ifsc}`, false, 0.35);
    text(40, 769, 8, SAMPLE_BANK.address, false, 0.35);
    right(557, 792, 11, 'STATEMENT OF ACCOUNT', true);
    right(557, 780, 8, pageIdx > 0 ? `Continued — page ${pageIdx + 1} of ${pageCount}` : 'Original for recipient', false, 0.4);
    rule(40, 557, 758, 1.1, 0.2);

    text(40, 742, 8, 'Account Number', false, 0.45);
    text(120, 742, 9, accNo, true);
    text(330, 742, 8, 'Account Type', false, 0.45);
    text(410, 742, 9, accName, true);
    text(40, 728, 8, 'Statement Period', false, 0.45);
    text(120, 728, 9, `${fmtDate(model.from, 'dmy')} to ${fmtDate(model.to, 'dmy')}`, true);
    text(330, 728, 8, 'Currency', false, 0.45);
    text(410, 728, 9, 'INR', true);
    rule(40, 557, 716, 0.6, 0.6);

    text(40, 700, 8, 'Opening Balance', false, 0.45);
    text(40, 689, 11, plain(model.opening, 2), true);
    right(557, 700, 8, 'Closing Balance', false, 0.45);
    right(557, 689, 11, plain(model.closing, 2), true);

    /* table header */
    fill(40, 664, 517, 15, 0.9);
    text(44, 669, 7.5, 'DATE', true, 0.2);
    text(92, 669, 7.5, 'PARTICULARS', true, 0.2);
    text(300, 669, 7.5, 'REFERENCE', true, 0.2);
    right(425, 669, 7.5, 'WITHDRAWAL', true, 0.2);
    right(495, 669, 7.5, 'DEPOSIT', true, 0.2);
    right(553, 669, 7.5, 'BALANCE', true, 0.2);

    let y = 650;
    chunk.forEach((r) => {
      text(44, y, 8, fmtDate(r.date, 'dmy'), false, 0.15);
      text(92, y, 8, fitText(r.particulars, 8, 200), false, 0.15);
      text(300, y, 8, fitText(r.ref, 8, 108), false, 0.35);
      if (r.debit) right(425, y, 8, plain(r.debit, 2), false, 0.15);
      if (r.credit) right(495, y, 8, plain(r.credit, 2), false, 0.15);
      right(553, y, 8, plain(r.balance, 2), false, 0.15);
      rule(40, 557, y - 4, 0.4, 0.82);
      y -= 14;
    });

    if (pageIdx === pageCount - 1) {
      y -= 4;
      rule(40, 557, y + 8, 0.8, 0.3);
      text(44, y - 2, 8, 'Closing balance carried forward', true, 0.15);
      right(425, y - 2, 8, plain(model.totalDebit, 2), true, 0.15);
      right(495, y - 2, 8, plain(model.totalCredit, 2), true, 0.15);
      right(553, y - 2, 9, plain(model.closing, 2), true, 0.15);
    }

    ops.push(`BT 0.5 g /F1 7 Tf 1 0 0 1 40 34 Tm (${pdfEscape('Sample document generated by QuickDoc tools to test statement import. It is not a bank statement and has no monetary value.')}) Tj ET`);
    right(557, 34, 7, `Page ${pageIdx + 1} of ${pageCount}`, false, 0.5);

    return ops.join('\n');
  }

  function sampleStatementPDF(opts) {
    const o = opts || {};
    const model = sampleModel(o);
    const perPage = 30;
    const chunks = [];
    for (let i = 0; i < model.rows.length; i += perPage) chunks.push(model.rows.slice(i, i + perPage));
    if (!chunks.length) chunks.push([]);
    const pages = chunks.map((chunk, i) => samplePageContent(o, model, chunk, i, chunks.length));
    return buildPdf(pages);
  }

  /* ============================================================
     Public API
     ============================================================ */
  return {
    CURRENCIES, REGIONS, REGION_ORDER, EU,
    regionIds, region, currencyOf, stateOptions, stateRate, taxIdValid,
    IN_STATES, US_STATES, CA_PROVINCES,
    money, plain, qtyFmt, words, fmtDate, longDate,
    todayISO, addDays, daysBetween, round, num, uid, esc,
    load, persist, get, newStore, normalizeStore,
    makeInvoice, blankItem, nextNumber, fiscalYearLabel,
    invoiceById, customerById, partyLabel,
    totals, componentsFor, effectiveRate, isIntraState,
    paymentsFor, paidFor, statusOf, STATUS_LABEL, ageing,
    parseCsv, importStatement, autoMatch,
    partyMovements, statementFor, statementHTML,
    sampleTransactions, sampleStatementPDF, sampleModel, sampleStatementHTML, SAMPLE_BANK,
    parseStatementLines, parseStatementDate, importPdfStatement, pdfToLines,
    issues, invoiceHTML,
    STORE_KEY,
  };
})();

if (typeof window !== 'undefined') window.InvoiceEngine = InvoiceEngine;
