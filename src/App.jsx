import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  LayoutDashboard, ArrowLeftRight, CreditCard, PiggyBank, Target,
  PieChart as PieChartIcon, Calendar as CalendarIcon, ShieldCheck,
  Settings, Sun, Moon, Plus, Trash2, Edit3, Download, Upload,
  Lock, Unlock, AlertTriangle, TrendingUp, TrendingDown, Wallet,
  CheckCircle2, Info, Search, Filter, ChevronRight, X, Calculator,
  Landmark, Repeat, FileSpreadsheet, FileJson, FileText, RefreshCw,
  Menu, Sparkles, HelpCircle
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  LineChart, Line
} from 'recharts';

// ============================================================================
// 1. ФИНАНСОВАЯ МАТЕМАТИКА В КОПЕЙКАХ (БЕЗ ОШИБОК FLOAT)
// ============================================================================

const toKopecks = (val) => {
  if (typeof val === 'number') return Math.round(val * 100);
  if (!val) return 0;
  const cleaned = String(val).replace(/\s/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
};

const fromKopecks = (kop) => (kop || 0) / 100;

const fmtMoney = (kop, showSign = false) => {
  const num = fromKopecks(kop);
  const absFormatted = new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(num));
  if (num < 0) return `−${absFormatted}`;
  if (showSign && num > 0) return `+${absFormatted}`;
  return absFormatted;
};

const fmtShort = (kop) => {
  const n = fromKopecks(kop);
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} млн`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000)} тыс`;
  return String(Math.round(n));
};

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

const todayISO = () => new Date().toISOString().slice(0, 10);

const addMonthsISO = (dateStr, months) => {
  const d = new Date(dateStr + 'T12:00:00');
  const targetDay = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < targetDay) d.setDate(0);
  return d.toISOString().slice(0, 10);
};

const monthsDiff = (d1, d2) => {
  const a = new Date(d1 + 'T12:00:00');
  const b = new Date(d2 + 'T12:00:00');
  return Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()));
};

const formatDateRU = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};

// Расчет графика кредита (аннуитет / дифференцированный) с поддержкой досрочного погашения
const calculateLoanSchedule = ({
  principalKop,
  annualRate,
  termMonths,
  startDate,
  paymentType = 'annuity',
  extraPaymentKop = 0,
  extraStartMonth = 1,
  extraMode = 'reduce_term', // 'reduce_term' | 'reduce_payment'
  extraRecurring = true,
}) => {
  if (principalKop <= 0 || termMonths <= 0) {
    return { schedule: [], totalInterestKop: 0, totalPaidKop: 0, monthlyPaymentKop: 0, actualMonths: 0 };
  }

  const r = annualRate / 100 / 12;
  const schedule = [];
  let balance = principalKop;
  let remainingMonths = termMonths;
  let totalInterestKop = 0;
  let totalPaidKop = 0;

  const calcAnnuity = (bal, months) => {
    if (months <= 0) return 0;
    if (r === 0) return Math.round(bal / months);
    const k = (r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    return Math.round(bal * k);
  };

  let currentAnnuity = paymentType === 'annuity' ? calcAnnuity(balance, remainingMonths) : 0;
  const initialMonthlyPayment = paymentType === 'annuity'
    ? currentAnnuity
    : Math.round(principalKop / termMonths + principalKop * r);

  let month = 1;
  while (balance > 0 && month <= termMonths + 120) {
    const date = addMonthsISO(startDate, month);
    const interest = Math.round(balance * r);
    let basePrincipal = 0;
    let regularPayment = 0;

    if (paymentType === 'annuity') {
      regularPayment = currentAnnuity;
      basePrincipal = regularPayment - interest;
      if (basePrincipal >= balance) {
        basePrincipal = balance;
        regularPayment = basePrincipal + interest;
      }
    } else {
      basePrincipal = Math.round(balance / Math.max(1, remainingMonths));
      if (basePrincipal > balance) basePrincipal = balance;
      regularPayment = basePrincipal + interest;
    }

    balance -= basePrincipal;

    let extra = 0;
    if (extraPaymentKop > 0 && balance > 0) {
      const shouldApply = extraRecurring ? month >= extraStartMonth : month === extraStartMonth;
      if (shouldApply) {
        extra = Math.min(extraPaymentKop, balance);
        balance -= extra;
        if (extraMode === 'reduce_payment' && balance > 0 && paymentType === 'annuity') {
          currentAnnuity = calcAnnuity(balance, Math.max(1, remainingMonths - 1));
        }
      }
    }

    const totalPayment = regularPayment + extra;
    totalInterestKop += interest;
    totalPaidKop += totalPayment;
    remainingMonths = Math.max(0, remainingMonths - 1);

    schedule.push({
      month,
      date,
      payment: totalPayment,
      principal: basePrincipal,
      interest,
      extra,
      balance: Math.max(0, balance),
    });

    if (balance <= 0) break;
    month++;
  }

  return {
    schedule,
    totalInterestKop,
    totalPaidKop,
    monthlyPaymentKop: initialMonthlyPayment,
    actualMonths: schedule.length,
  };
};

// Расчет будущих накоплений (сложные/простые проценты)
const calculateSavingsProjection = ({
  initialKop,
  monthlyAddKop,
  annualRate,
  months,
  capitalization = 'monthly', // 'daily' | 'monthly' | 'yearly' | 'simple'
}) => {
  const points = [];
  let balance = initialKop;
  let totalContributed = initialKop;
  let accruedUncompounded = 0;

  for (let m = 1; m <= months; m++) {
    let interest = 0;
    if (capitalization === 'daily') {
      const dailyRate = annualRate / 100 / 365;
      balance = Math.round(balance * Math.pow(1 + dailyRate, 30.4167));
      interest = 0;
    } else if (capitalization === 'monthly') {
      interest = Math.round(balance * (annualRate / 100 / 12));
      balance += interest;
    } else if (capitalization === 'yearly') {
      accruedUncompounded += Math.round(balance * (annualRate / 100 / 12));
      if (m % 12 === 0) {
        balance += accruedUncompounded;
        accruedUncompounded = 0;
      }
    } else if (capitalization === 'simple') {
      accruedUncompounded += Math.round(totalContributed * (annualRate / 100 / 12));
    }

    balance += monthlyAddKop;
    totalContributed += monthlyAddKop;

    const currentTotal = capitalization === 'simple' || capitalization === 'yearly'
      ? balance + accruedUncompounded
      : balance;

    points.push({
      month: m,
      label: `${m} мес.`,
      balance: Math.round(currentTotal / 100),
      contributed: Math.round(totalContributed / 100),
      interest: Math.round((currentTotal - totalContributed) / 100),
    });
  }

  const finalBalanceKop = capitalization === 'simple' || capitalization === 'yearly'
    ? balance + accruedUncompounded
    : balance;

  return {
    finalBalanceKop,
    totalContributedKop: totalContributed,
    totalInterestKop: finalBalanceKop - totalContributed,
    points,
  };
};

// ============================================================================
// 2. ЛОКАЛЬНАЯ БАЗА ДАННЫХ (INDEXEDDB) БЕЗ СТОРОННИХ СЕРВЕРОВ
// ============================================================================

const DB_NAME = 'FinControlLocalDB';
const DB_VERSION = 1;
const STORE_NAME = 'state';

const openLocalDB = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const dbGetState = async () => {
  try {
    const db = await openLocalDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get('appData');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('IndexedDB unavailable, using fallback:', e);
    return null;
  }
};

const dbSaveState = async (data) => {
  try {
    const db = await openLocalDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(data, 'appData');
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('IndexedDB save failed:', e);
    return false;
  }
};

// ============================================================================
// 3. ШИФРОВАНИЕ РЕЗЕРВНЫХ КОПИЙ (WEB CRYPTO API AES-GCM)
// ============================================================================

async function deriveKey(password, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptBackup(jsonString, password) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(jsonString));
  return JSON.stringify({
    encrypted: true,
    version: 1,
    alg: 'AES-GCM-256',
    salt: Array.from(salt),
    iv: Array.from(iv),
    data: Array.from(new Uint8Array(cipher)),
  });
}

async function decryptBackup(payloadObj, password) {
  const salt = new Uint8Array(payloadObj.salt);
  const iv = new Uint8Array(payloadObj.iv);
  const data = new Uint8Array(payloadObj.data);
  const key = await deriveKey(password, salt);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new TextDecoder().decode(decrypted);
}

// ============================================================================
// 4. НАЧАЛЬНЫЕ КАТЕГОРИИ И ДЕМО-ДАННЫЕ (ТОЛЬКО ПО КНОПКЕ)
// ============================================================================

const DEFAULT_EXPENSE_CATEGORIES = [
  'Продукты', 'Рестораны и кафе', 'Транспорт', 'Автомобиль', 'Жилье',
  'Коммунальные услуги', 'Связь и интернет', 'Здоровье', 'Одежда',
  'Развлечения', 'Подписки', 'Образование', 'Путешествия', 'Кредиты', 'Прочее'
];

const DEFAULT_INCOME_CATEGORIES = [
  'Зарплата', 'Подработка', 'Бизнес', 'Инвестиционный доход',
  'Проценты по вкладам', 'Подарки', 'Прочие доходы'
];

const CHART_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b'];

const EMPTY_STATE = {
  version: 1,
  isDemo: false,
  accounts: [
    { id: 'acc-main', name: 'Основная карта', type: 'card', bank: 'Мой банк', balanceKop: 0 },
    { id: 'acc-cash', name: 'Наличные', type: 'cash', bank: 'Кошелёк', balanceKop: 0 },
  ],
  categories: {
    expense: [...DEFAULT_EXPENSE_CATEGORIES],
    income: [...DEFAULT_INCOME_CATEGORIES],
  },
  transactions: [],
  loans: [],
  savings: [],
  budgets: [],
  goals: [],
};

const createDemoState = () => {
  const now = new Date();
  const ym = (offsetMonths = 0) => {
    const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const m0 = ym(0);
  const m1 = ym(-1);
  const m2 = ym(-2);

  return {
    version: 1,
    isDemo: true,
    accounts: [
      { id: 'acc-1', name: 'Дебетовая карта', type: 'card', bank: 'Т-Банк', balanceKop: toKopecks(145000) },
      { id: 'acc-2', name: 'Зарплатная карта', type: 'card', bank: 'Сбер', balanceKop: toKopecks(62000) },
      { id: 'acc-3', name: 'Наличные', type: 'cash', bank: 'Кошелёк', balanceKop: toKopecks(18500) },
    ],
    categories: {
      expense: [...DEFAULT_EXPENSE_CATEGORIES],
      income: [...DEFAULT_INCOME_CATEGORIES],
    },
    transactions: [
      { id: 't1', type: 'income', amountKop: toKopecks(165000), date: `${m0}-05`, category: 'Зарплата', accountId: 'acc-2', comment: 'Аванс + основная часть', tags: 'работа', recurring: true },
      { id: 't2', type: 'income', amountKop: toKopecks(32000), date: `${m0}-12`, category: 'Подработка', accountId: 'acc-1', comment: 'Консультация по проекту', tags: 'фриланс', recurring: false },
      { id: 't3', type: 'expense', amountKop: toKopecks(28400), date: `${m0}-06`, category: 'Продукты', accountId: 'acc-1', comment: 'Супермаркеты за неделю', tags: 'еда', recurring: false },
      { id: 't4', type: 'expense', amountKop: toKopecks(45000), date: `${m0}-07`, category: 'Жилье', accountId: 'acc-2', comment: 'Аренда квартиры', tags: 'обязательное', recurring: true },
      { id: 't5', type: 'expense', amountKop: toKopecks(6800), date: `${m0}-08`, category: 'Коммунальные услуги', accountId: 'acc-2', comment: 'ЖКХ и электричество', tags: 'дом', recurring: true },
      { id: 't6', type: 'expense', amountKop: toKopecks(12400), date: `${m0}-10`, category: 'Рестораны и кафе', accountId: 'acc-1', comment: 'Ужины и кофе', tags: 'отдых', recurring: false },
      { id: 't7', type: 'expense', amountKop: toKopecks(4200), date: `${m0}-11`, category: 'Подписки', accountId: 'acc-1', comment: 'Сервисы и облако', tags: 'регулярное', recurring: true },
      { id: 't8', type: 'expense', amountKop: toKopecks(8900), date: `${m0}-14`, category: 'Автомобиль', accountId: 'acc-1', comment: 'Бензин и мойка', tags: 'авто', recurring: false },
      { id: 't9', type: 'transfer', amountKop: toKopecks(30000), date: `${m0}-06`, category: 'Перевод', accountId: 'acc-2', toAccountId: 'acc-1', comment: 'Пополнение основной карты', tags: '', recurring: false },
      // Прошлый месяц
      { id: 't10', type: 'income', amountKop: toKopecks(165000), date: `${m1}-05`, category: 'Зарплата', accountId: 'acc-2', comment: 'Зарплата', tags: 'работа', recurring: true },
      { id: 't11', type: 'expense', amountKop: toKopecks(26000), date: `${m1}-09`, category: 'Продукты', accountId: 'acc-1', comment: 'Продукты', tags: 'еда', recurring: false },
      { id: 't12', type: 'expense', amountKop: toKopecks(45000), date: `${m1}-07`, category: 'Жилье', accountId: 'acc-2', comment: 'Аренда', tags: 'обязательное', recurring: true },
      { id: 't13', type: 'expense', amountKop: toKopecks(7500), date: `${m1}-15`, category: 'Рестораны и кафе', accountId: 'acc-1', comment: 'Кафе', tags: 'отдых', recurring: false },
      { id: 't14', type: 'expense', amountKop: toKopecks(11000), date: `${m1}-20`, category: 'Одежда', accountId: 'acc-1', comment: 'Осенняя куртка', tags: 'вещи', recurring: false },
      // Позапрошлый месяц
      { id: 't15', type: 'income', amountKop: toKopecks(158000), date: `${m2}-05`, category: 'Зарплата', accountId: 'acc-2', comment: 'Зарплата', tags: 'работа', recurring: true },
      { id: 't16', type: 'expense', amountKop: toKopecks(92000), date: `${m2}-15`, category: 'Продукты', accountId: 'acc-1', comment: 'Расходы за месяц', tags: '', recurring: false },
    ],
    loans: [
      {
        id: 'loan-1',
        name: 'Автокредит',
        bank: 'ВТБ',
        type: 'Автокредит',
        initialAmountKop: toKopecks(1200000),
        balanceKop: toKopecks(780000),
        annualRate: 14.9,
        termMonths: 48,
        startDate: `${m2}-01`,
        nextPaymentDate: `${m0}-25`,
        paymentType: 'annuity',
        feesKop: 0,
      }
    ],
    savings: [
      {
        id: 'sav-1',
        name: 'Финансовая подушка',
        bank: 'Т-Банк',
        type: 'Накопительный счёт',
        balanceKop: toKopecks(420000),
        annualRate: 16.5,
        openDate: `${m2}-01`,
        endDate: '',
        capitalization: 'monthly',
        canDeposit: true,
        canWithdraw: true,
      },
      {
        id: 'sav-2',
        name: 'Вклад на отпуск',
        bank: 'Сбер',
        type: 'Вклад',
        balanceKop: toKopecks(180000),
        annualRate: 18.0,
        openDate: `${m1}-01`,
        endDate: addMonthsISO(`${m1}-01`, 6),
        capitalization: 'monthly',
        canDeposit: false,
        canWithdraw: false,
      }
    ],
    budgets: [
      { id: 'b-1', category: 'Продукты', limitKop: toKopecks(35000) },
      { id: 'b-2', category: 'Рестораны и кафе', limitKop: toKopecks(12000) },
      { id: 'b-3', category: 'Автомобиль', limitKop: toKopecks(15000) },
      { id: 'b-4', category: 'Подписки', limitKop: toKopecks(5000) },
    ],
    goals: [
      { id: 'g-1', name: 'Резервный фонд (6 мес.)', targetKop: toKopecks(600000), currentKop: toKopecks(420000), targetDate: addMonthsISO(todayISO(), 8), monthlyAddKop: toKopecks(25000) },
      { id: 'g-2', name: 'Отпуск у моря', targetKop: toKopecks(250000), currentKop: toKopecks(180000), targetDate: addMonthsISO(todayISO(), 5), monthlyAddKop: toKopecks(15000) },
    ],
  };
};

// ============================================================================
// 5. ВСПОМОГАТЕЛЬНЫЕ UI-КОМПОНЕНТЫ
// ============================================================================

const Card = ({ children, className = '' }) => (
  <div className={`bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm ${className}`}>
    {children}
  </div>
);

const Badge = ({ children, variant = 'neutral' }) => {
  const styles = {
    neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400',
    danger: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400',
    warning: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
    info: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400',
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${styles[variant]}`}>
      {children}
    </span>
  );
};

const Button = ({ children, onClick, variant = 'primary', size = 'md', className = '', type = 'button', disabled = false }) => {
  const variants = {
    primary: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm',
    secondary: 'bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white',
    ghost: 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300',
    outline: 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-base',
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
};

const Input = ({ label, ...props }) => (
  <div className="flex flex-col gap-1">
    {label && <label className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</label>}
    <input
      {...props}
      className={`w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 ${props.className || ''}`}
    />
  </div>
);

const Select = ({ label, children, ...props }) => (
  <div className="flex flex-col gap-1">
    {label && <label className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</label>}
    <select
      {...props}
      className={`w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 ${props.className || ''}`}
    >
      {children}
    </select>
  </div>
);

const Modal = ({ open, onClose, title, children, maxWidth = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
      <div className={`w-full ${maxWidth} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. ГЛАВНОЕ ПРИЛОЖЕНИЕ
// ============================================================================

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Обзор', icon: LayoutDashboard },
  { id: 'transactions', label: 'Операции', icon: ArrowLeftRight },
  { id: 'loans', label: 'Кредиты', icon: CreditCard },
  { id: 'savings', label: 'Накопления', icon: PiggyBank },
  { id: 'budgets', label: 'Бюджеты', icon: PieChartIcon },
  { id: 'goals', label: 'Цели', icon: Target },
  { id: 'analytics', label: 'Аналитика', icon: Sparkles },
  { id: 'calendar', label: 'Календарь', icon: CalendarIcon },
  { id: 'privacy', label: 'Данные и защита', icon: ShieldCheck },
];

export default function App() {
  const [data, setData] = useState(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem('fc_theme') === 'dark'; } catch { return false; }
  });
  const [toast, setToast] = useState(null);
  const [period, setPeriod] = useState('month'); // week, month, quarter, halfyear, year, all

  const notify = useCallback((text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Загрузка из IndexedDB
  useEffect(() => {
    (async () => {
      const saved = await dbGetState();
      if (saved && saved.version) {
        setData(saved);
      }
      setLoaded(true);
    })();
  }, []);

  // Автосохранение в IndexedDB
  useEffect(() => {
    if (!loaded) return;
    dbSaveState(data);
  }, [data, loaded]);

  // Тема
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try { localStorage.setItem('fc_theme', darkMode ? 'dark' : 'light'); } catch {}
  }, [darkMode]);

  // ============================================================================
  // РАСЧЕТЫ КЛЮЧЕВЫХ ФИНАНСОВЫХ МЕТРИК
  // ============================================================================

  const metrics = useMemo(() => {
    const accountsTotal = data.accounts.reduce((s, a) => s + a.balanceKop, 0);
    const savingsTotal = data.savings.reduce((s, a) => s + a.balanceKop, 0);
    const totalAssets = accountsTotal + savingsTotal;
    const totalDebt = data.loans.reduce((s, l) => s + l.balanceKop, 0);
    const netWorth = totalAssets - totalDebt;

    const currentMonth = todayISO().slice(0, 7);
    const prevDate = new Date();
    prevDate.setMonth(prevDate.getMonth() - 1);
    const prevMonth = prevDate.toISOString().slice(0, 7);

    // Фильтр по выбранному периоду
    const now = new Date();
    const startOfPeriod = new Date(now);
    if (period === 'week') startOfPeriod.setDate(now.getDate() - 7);
    else if (period === 'month') startOfPeriod.setDate(1);
    else if (period === 'quarter') startOfPeriod.setMonth(now.getMonth() - 3);
    else if (period === 'halfyear') startOfPeriod.setMonth(now.getMonth() - 6);
    else if (period === 'year') startOfPeriod.setFullYear(now.getFullYear() - 1);
    else startOfPeriod.setFullYear(2000);
    const startISO = startOfPeriod.toISOString().slice(0, 10);

    const periodTx = data.transactions.filter(t => t.date >= startISO && t.type !== 'transfer');
    const periodIncome = periodTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amountKop, 0);
    const periodExpense = periodTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amountKop, 0);

    const monthIncome = data.transactions
      .filter(t => t.date.startsWith(currentMonth) && t.type === 'income')
      .reduce((s, t) => s + t.amountKop, 0);
    const monthExpense = data.transactions
      .filter(t => t.date.startsWith(currentMonth) && t.type === 'expense')
      .reduce((s, t) => s + t.amountKop, 0);

    const prevMonthExpense = data.transactions
      .filter(t => t.date.startsWith(prevMonth) && t.type === 'expense')
      .reduce((s, t) => s + t.amountKop, 0);

    const freeCashFlow = monthIncome - monthExpense;
    const savingsRate = monthIncome > 0 ? Math.round(((monthIncome - monthExpense) / monthIncome) * 100) : 0;

    // Расходы по категориям (за текущий период)
    const expenseByCategoryMap = {};
    periodTx.filter(t => t.type === 'expense').forEach(t => {
      expenseByCategoryMap[t.category] = (expenseByCategoryMap[t.category] || 0) + t.amountKop;
    });
    const expenseByCategory = Object.entries(expenseByCategoryMap)
      .map(([name, kop]) => ({ name, value: Math.round(kop / 100), kop }))
      .sort((a, b) => b.kop - a.kop);

    // Помесячная динамика (последние 6 мес)
    const monthlySeries = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('ru-RU', { month: 'short' });
      const inc = data.transactions.filter(t => t.date.startsWith(key) && t.type === 'income').reduce((s, t) => s + t.amountKop, 0);
      const exp = data.transactions.filter(t => t.date.startsWith(key) && t.type === 'expense').reduce((s, t) => s + t.amountKop, 0);
      monthlySeries.push({
        month: label,
        key,
        Доходы: Math.round(inc / 100),
        Расходы: Math.round(exp / 100),
        Поток: Math.round((inc - exp) / 100),
      });
    }

    // Подушка безопасности в месяцах
    const avgMonthlyExp = monthExpense || prevMonthExpense || 0;
    const emergencyMonths = avgMonthlyExp > 0 ? (savingsTotal / avgMonthlyExp).toFixed(1) : '—';

    // Ежемесячная нагрузка по кредитам
    const monthlyLoanPayment = data.loans.reduce((s, l) => {
      const calc = calculateLoanSchedule({
        principalKop: l.balanceKop,
        annualRate: l.annualRate,
        termMonths: l.termMonths,
        startDate: l.startDate,
        paymentType: l.paymentType,
      });
      return s + calc.monthlyPaymentKop;
    }, 0);

    return {
      accountsTotal,
      savingsTotal,
      totalAssets,
      totalDebt,
      netWorth,
      periodIncome,
      periodExpense,
      monthIncome,
      monthExpense,
      prevMonthExpense,
      freeCashFlow,
      savingsRate,
      expenseByCategory,
      monthlySeries,
      emergencyMonths,
      monthlyLoanPayment,
      currentMonth,
      prevMonth,
    };
  }, [data, period]);

  // ============================================================================
  // ЛОКАЛЬНЫЙ АНАЛИТИЧЕСКИЙ МОДУЛЬ (БЕЗ НЕЙРОСЕТЕЙ И API)
  // ============================================================================

  const recommendations = useMemo(() => {
    const list = [];
    if (data.transactions.length === 0) {
      return [{
        level: 'info',
        title: 'Недостаточно данных для анализа',
        text: 'Добавьте доходы и расходы за текущий и прошлый месяцы или загрузите демо-режим, чтобы алгоритм рассчитал финансовые показатели.',
        basis: 'Пустая локальная база операций',
        formula: 'Проверка наличия записей > 0',
        action: 'Добавьте первую операцию в разделе «Операции».',
      }];
    }

    // 1. Денежный поток
    if (metrics.freeCashFlow < 0) {
      list.push({
        level: 'danger',
        title: 'Отрицательный денежный поток в этом месяце',
        text: `Вы тратите больше, чем зарабатываете. Дефицит составляет ${fmtMoney(Math.abs(metrics.freeCashFlow))}.`,
        basis: `Доходы (${fmtMoney(metrics.monthIncome)}) и расходы (${fmtMoney(metrics.monthExpense)}) за ${metrics.currentMonth}.`,
        formula: 'Денежный поток = Доходы − Расходы',
        action: 'Пересмотрите необязательные расходы (рестораны, подписки, развлечения).',
      });
    } else if (metrics.monthIncome > 0) {
      list.push({
        level: metrics.savingsRate >= 20 ? 'success' : 'warning',
        title: `Норма сбережений: ${metrics.savingsRate}%`,
        text: metrics.savingsRate >= 20
          ? 'Отличный темп! Вы откладываете не менее 20% дохода.'
          : 'Рекомендуемый ориентир финансовой устойчивости — от 20% дохода в накопления.',
        basis: `Текущий месяц (${metrics.currentMonth}).`,
        formula: '((Доход − Расход) / Доход) × 100%',
        action: metrics.savingsRate < 20 ? 'Попробуйте настроить регулярный перевод в накопления в день зарплаты.' : 'Направьте часть свободного потока на цели или досрочное погашение кредитов.',
      });
    }

    // 2. Подушка безопасности
    if (metrics.emergencyMonths !== '—') {
      const mVal = parseFloat(metrics.emergencyMonths);
      list.push({
        level: mVal >= 6 ? 'success' : mVal >= 3 ? 'info' : 'warning',
        title: `Финансовая подушка: ${metrics.emergencyMonths} мес.`,
        text: `При текущем уровне расходов ваших накоплений (${fmtMoney(metrics.savingsTotal)}) хватит примерно на ${metrics.emergencyMonths} мес. без доходов.`,
        basis: `Сумма всех накоплений / расходы за месяц (${fmtMoney(metrics.monthExpense || metrics.prevMonthExpense)}).`,
        formula: 'Подушка (мес.) = Накопления / Средние расходы',
        action: mVal < 6 ? 'Цель для стабильности — сформировать резерв на 3–6 месяцев жизни.' : 'Резерв сформирован. Излишки можно направлять на более доходные инструменты.',
      });
    }

    // 3. Рост расходов в категориях
    const curCats = {};
    const prevCats = {};
    data.transactions.filter(t => t.type === 'expense').forEach(t => {
      if (t.date.startsWith(metrics.currentMonth)) curCats[t.category] = (curCats[t.category] || 0) + t.amountKop;
      if (t.date.startsWith(metrics.prevMonth)) prevCats[t.category] = (prevCats[t.category] || 0) + t.amountKop;
    });
    Object.entries(curCats).forEach(([cat, val]) => {
      const prev = prevCats[cat];
      if (prev && prev > 0) {
        const growth = Math.round(((val - prev) / prev) * 100);
        if (growth >= 20) {
          list.push({
            level: 'warning',
            title: `Рост расходов: «${cat}» +${growth}%`,
            text: `Траты в категории выросли с ${fmtMoney(prev)} до ${fmtMoney(val)} по сравнению с прошлым месяцем.`,
            basis: `Сравнение ${metrics.currentMonth} и ${metrics.prevMonth}.`,
            formula: '((Текущий − Прошлый) / Прошлый) × 100%',
            action: `Установите месячный лимит на категорию «${cat}» в разделе «Бюджеты».`,
          });
        }
      }
    });

    // 4. Кредитная нагрузка
    if (metrics.totalDebt > 0 && metrics.monthIncome > 0) {
      const dti = Math.round((metrics.monthlyLoanPayment / metrics.monthIncome) * 100);
      list.push({
        level: dti > 35 ? 'danger' : dti > 20 ? 'warning' : 'info',
        title: `Кредитная нагрузка (DTI): ${dti}% от дохода`,
        text: `Ежемесячные платежи по кредитам составляют примерно ${fmtMoney(metrics.monthlyLoanPayment)}.`,
        basis: `Общая задолженность ${fmtMoney(metrics.totalDebt)}.`,
        formula: '(Сумма платежей по кредитам / Доход) × 100%',
        action: 'Используйте калькулятор досрочного погашения в разделе «Кредиты», чтобы оценить экономию на процентах.',
      });
    }

    // 5. Подписки
    if (curCats['Подписки'] && metrics.monthExpense > 0) {
      const subShare = Math.round((curCats['Подписки'] / metrics.monthExpense) * 100);
      if (subShare >= 4) {
        list.push({
          level: 'info',
          title: `На подписки приходится ${subShare}% расходов`,
          text: `В этом месяце вы потратили ${fmtMoney(curCats['Подписки'])} на подписки и регулярные сервисы.`,
          basis: `Расходы категории «Подписки» за ${metrics.currentMonth}.`,
          formula: '(Подписки / Все расходы) × 100%',
          action: 'Проверьте список активных подписок и отключите неиспользуемые.',
        });
      }
    }

    return list;
  }, [data, metrics]);

  // ============================================================================
  // ЭКСПОРТ / ИМПОРТ
  // ============================================================================

  const downloadFile = (content, filename, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJSON = () => {
    downloadFile(JSON.stringify(data, null, 2), `fincontrol-backup-${todayISO()}.json`, 'application/json');
    notify('JSON резервная копия сохранена');
  };

  const exportCSV = () => {
    const header = ['Дата', 'Тип', 'Категория', 'Сумма (руб)', 'Счет', 'Комментарий', 'Теги'];
    const rows = data.transactions.map(t => {
      const acc = data.accounts.find(a => a.id === t.accountId)?.name || '';
      const typeLabel = t.type === 'income' ? 'Доход' : t.type === 'expense' ? 'Расход' : 'Перевод';
      return [t.date, typeLabel, t.category, fromKopecks(t.amountKop).toFixed(2), acc, `"${(t.comment || '').replace(/"/g, '""')}"`, `"${t.tags || ''}"`].join(';');
    });
    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    downloadFile(csv, `fincontrol-operations-${todayISO()}.csv`, 'text/csv;charset=utf-8;');
    notify('CSV-файл операций выгружен (совместим с Excel)');
  };

  // ============================================================================
  // РЕНДЕР РАЗДЕЛОВ
  // ============================================================================

  const renderDashboard = () => (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white break-words">Финансовый обзор</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Все данные рассчитываются локально на вашем устройстве</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-0.5">
            {[
              { id: 'week', l: 'Неделя' },
              { id: 'month', l: 'Месяц' },
              { id: 'quarter', l: 'Квартал' },
              { id: 'year', l: 'Год' },
              { id: 'all', l: 'Всё' },
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  period === p.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                {p.l}
              </button>
            ))}
          </div>
          {data.transactions.length === 0 && (
            <Button size="sm" variant="secondary" onClick={() => { setData(createDemoState()); notify('Загружены демонстрационные данные'); }}>
              <Sparkles className="w-4 h-4" /> Демо-режим
            </Button>
          )}
        </div>
      </div>

      {/* KPI карточки */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium mb-2">
            <span>Чистый капитал</span>
            <Wallet className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className={`text-xl sm:text-2xl font-bold break-words ${metrics.netWorth >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'}`}>
            {fmtMoney(metrics.netWorth)}
          </div>
          <div className="mt-2 text-xs text-slate-500">Активы − Обязательства</div>
        </Card>

        <Card className="p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium mb-2">
            <span>Все активы</span>
            <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 break-words">{fmtMoney(metrics.totalAssets)}</div>
          <div className="mt-2 text-xs text-slate-500">Накопления: {fmtMoney(metrics.savingsTotal)}</div>
        </Card>

        <Card className="p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium mb-2">
            <span>Все долги</span>
            <TrendingDown className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 break-words">{fmtMoney(metrics.totalDebt)}</div>
          <div className="mt-2 text-xs text-slate-500">Платёж/мес: {fmtMoney(metrics.monthlyLoanPayment)}</div>
        </Card>

        <Card className="p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium mb-2">
            <span>Свободный поток (мес.)</span>
            <Landmark className="w-4 h-4 text-blue-500 shrink-0" />
          </div>
          <div className={`text-xl sm:text-2xl font-bold break-words ${metrics.freeCashFlow >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'}`}>
            {fmtMoney(metrics.freeCashFlow, true)}
          </div>
          <div className="mt-2 text-xs text-slate-500">Сбережения: {metrics.savingsRate}% от дохода</div>
        </Card>
      </div>

      {/* Вторая строка KPI */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Доходы за месяц</div>
            <div className="text-lg font-bold text-emerald-600">{fmtMoney(metrics.monthIncome)}</div>
          </div>
          <Badge variant="success">Приток</Badge>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Расходы за месяц</div>
            <div className="text-lg font-bold text-rose-600">{fmtMoney(metrics.monthExpense)}</div>
          </div>
          <Badge variant="danger">Отток</Badge>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Подушка безопасности</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">{metrics.emergencyMonths} мес.</div>
          </div>
          <Badge variant="info">Резерв</Badge>
        </Card>
      </div>

      {/* Графики */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 lg:col-span-2">
          <h3 className="font-semibold text-slate-900 dark:text-white mb-4">Доходы, расходы и денежный поток</h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={v => `${Math.round(v / 1000)}к`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#0f172a' : '#fff',
                    borderColor: darkMode ? '#1e293b' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend />
                <Bar dataKey="Доходы" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Расходы" fill="#ef4444" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-slate-900 dark:text-white mb-4">Структура расходов</h3>
          {metrics.expenseByCategory.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-slate-400">Нет расходов за период</div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={metrics.expenseByCategory.slice(0, 7)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {metrics.expenseByCategory.slice(0, 7).map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => `${v.toLocaleString('ru-RU')} ₽`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Ближайшие платежи и цели */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-900 dark:text-white">Ближайшие обязательные платежи</h3>
            <button onClick={() => setActiveTab('loans')} className="text-xs text-emerald-600 hover:underline">Все кредиты</button>
          </div>
          {data.loans.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">Кредиты не добавлены.</p>
          ) : (
            <div className="space-y-3">
              {data.loans.map(l => {
                const calc = calculateLoanSchedule({ principalKop: l.balanceKop, annualRate: l.annualRate, termMonths: l.termMonths, startDate: l.startDate, paymentType: l.paymentType });
                return (
                  <div key={l.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                    <div>
                      <div className="font-medium text-sm text-slate-900 dark:text-white">{l.name}</div>
                      <div className="text-xs text-slate-500">{l.bank} • платёж {formatDateRU(l.nextPaymentDate)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-sm text-rose-600">{fmtMoney(calc.monthlyPaymentKop)}</div>
                      <div className="text-xs text-slate-500">ост. {fmtMoney(l.balanceKop)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-slate-900 dark:text-white">Прогресс финансовых целей</h3>
            <button onClick={() => setActiveTab('goals')} className="text-xs text-emerald-600 hover:underline">Все цели</button>
          </div>
          {data.goals.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">Цели пока не поставлены.</p>
          ) : (
            <div className="space-y-4">
              {data.goals.map(g => {
                const pct = Math.min(100, Math.round((g.currentKop / Math.max(1, g.targetKop)) * 100));
                return (
                  <div key={g.id}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-900 dark:text-white">{g.name}</span>
                      <span className="text-slate-500">{pct}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 mt-1">
                      <span>{fmtMoney(g.currentKop)}</span>
                      <span>из {fmtMoney(g.targetKop)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ ОПЕРАЦИИ
  // ============================================================================

  const [txModal, setTxModal] = useState(false);
  const [txSearch, setTxSearch] = useState('');
  const [txFilterType, setTxFilterType] = useState('all');
  const [txForm, setTxForm] = useState({
    type: 'expense', amount: '', date: todayISO(), category: 'Продукты',
    accountId: data.accounts[0]?.id || '', toAccountId: data.accounts[1]?.id || '',
    comment: '', tags: '', recurring: false,
  });

  const handleAddTransaction = (e) => {
    e.preventDefault();
    const amountKop = toKopecks(txForm.amount);
    if (amountKop <= 0) return notify('Введите корректную сумму', 'danger');
    const newTx = {
      id: uid(),
      type: txForm.type,
      amountKop,
      date: txForm.date,
      category: txForm.type === 'transfer' ? 'Перевод' : txForm.category,
      accountId: txForm.accountId || data.accounts[0]?.id,
      toAccountId: txForm.type === 'transfer' ? txForm.toAccountId : null,
      comment: txForm.comment,
      tags: txForm.tags,
      recurring: txForm.recurring,
    };

    const nextAccounts = data.accounts.map(acc => {
      if (txForm.type === 'income' && acc.id === newTx.accountId) return { ...acc, balanceKop: acc.balanceKop + amountKop };
      if (txForm.type === 'expense' && acc.id === newTx.accountId) return { ...acc, balanceKop: acc.balanceKop - amountKop };
      if (txForm.type === 'transfer') {
        if (acc.id === newTx.accountId) return { ...acc, balanceKop: acc.balanceKop - amountKop };
        if (acc.id === newTx.toAccountId) return { ...acc, balanceKop: acc.balanceKop + amountKop };
      }
      return acc;
    });

    setData(prev => ({ ...prev, transactions: [newTx, ...prev.transactions], accounts: nextAccounts }));
    setTxModal(false);
    setTxForm({ ...txForm, amount: '', comment: '', tags: '' });
    notify('Операция добавлена');
  };

  const handleDeleteTx = (tx) => {
    const nextAccounts = data.accounts.map(acc => {
      if (tx.type === 'income' && acc.id === tx.accountId) return { ...acc, balanceKop: acc.balanceKop - tx.amountKop };
      if (tx.type === 'expense' && acc.id === tx.accountId) return { ...acc, balanceKop: acc.balanceKop + tx.amountKop };
      if (tx.type === 'transfer') {
        if (acc.id === tx.accountId) return { ...acc, balanceKop: acc.balanceKop + tx.amountKop };
        if (acc.id === tx.toAccountId) return { ...acc, balanceKop: acc.balanceKop - tx.amountKop };
      }
      return acc;
    });
    setData(prev => ({ ...prev, transactions: prev.transactions.filter(t => t.id !== tx.id), accounts: nextAccounts }));
    notify('Операция удалена');
  };

  const filteredTx = useMemo(() => {
    return data.transactions
      .filter(t => txFilterType === 'all' || t.type === txFilterType)
      .filter(t => {
        if (!txSearch.trim()) return true;
        const q = txSearch.toLowerCase();
        return (t.category || '').toLowerCase().includes(q) || (t.comment || '').toLowerCase().includes(q) || (t.tags || '').toLowerCase().includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.transactions, txFilterType, txSearch]);

  const renderTransactions = () => (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Доходы, расходы и переводы</h1>
          <p className="text-sm text-slate-500">Переводы между счетами не искажают статистику доходов и расходов</p>
        </div>
        <Button onClick={() => setTxModal(true)}>
          <Plus className="w-4 h-4" /> Добавить операцию
        </Button>
      </div>

      {/* Счета */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {data.accounts.map(acc => (
          <Card key={acc.id} className="p-4">
            <div className="text-xs text-slate-500">{acc.bank}</div>
            <div className="font-semibold text-slate-900 dark:text-white">{acc.name}</div>
            <div className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{fmtMoney(acc.balanceKop)}</div>
          </Card>
        ))}
      </div>

      {/* Поиск и фильтры */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={txSearch}
              onChange={e => setTxSearch(e.target.value)}
              placeholder="Поиск по категории, комментарию или тегу..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {[
              { id: 'all', l: 'Все' },
              { id: 'income', l: 'Доходы' },
              { id: 'expense', l: 'Расходы' },
              { id: 'transfer', l: 'Переводы' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setTxFilterType(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  txFilterType === f.id ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500'
                }`}
              >
                {f.l}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Таблица операций (адаптивная: карточки на мобильных, таблица на десктопе) */}
      <Card className="overflow-hidden">
        {/* Мобильный вид */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredTx.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-400">Операций пока нет</div>
          ) : filteredTx.map(tx => {
            const acc = data.accounts.find(a => a.id === tx.accountId)?.name || '—';
            const toAcc = tx.toAccountId ? data.accounts.find(a => a.id === tx.toAccountId)?.name : null;
            return (
              <div key={tx.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                    <span className="break-words">{tx.category}</span>
                    {tx.recurring && <Repeat className="w-3.5 h-3.5 text-blue-500 shrink-0" title="Регулярная" />}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{formatDateRU(tx.date)} • {toAcc ? `${acc} → ${toAcc}` : acc}</div>
                  {tx.comment && <div className="text-xs text-slate-400 mt-1 break-words">{tx.comment}</div>}
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <div className={`font-semibold text-sm whitespace-nowrap ${
                    tx.type === 'income' ? 'text-emerald-600' : tx.type === 'expense' ? 'text-rose-600' : 'text-blue-600'
                  }`}>
                    {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : '⇄'} {fmtMoney(tx.amountKop)}
                  </div>
                  <button onClick={() => handleDeleteTx(tx)} className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Десктопный вид */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 text-xs uppercase">
              <tr>
                <th className="px-4 py-3 text-left">Дата</th>
                <th className="px-4 py-3 text-left">Категория</th>
                <th className="px-4 py-3 text-left">Счет</th>
                <th className="px-4 py-3 text-left">Комментарий</th>
                <th className="px-4 py-3 text-right">Сумма</th>
                <th className="px-4 py-3 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">Операций пока нет</td>
                </tr>
              ) : filteredTx.map(tx => {
                const acc = data.accounts.find(a => a.id === tx.accountId)?.name || '—';
                const toAcc = tx.toAccountId ? data.accounts.find(a => a.id === tx.toAccountId)?.name : null;
                return (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">{formatDateRU(tx.date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-1.5">
                        {tx.category}
                        {tx.recurring && <Repeat className="w-3.5 h-3.5 text-blue-500" title="Регулярная" />}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{toAcc ? `${acc} → ${toAcc}` : acc}</td>
                    <td className="px-4 py-3 text-slate-500 max-w-xs truncate">{tx.comment || '—'}</td>
                    <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${
                      tx.type === 'income' ? 'text-emerald-600' : tx.type === 'expense' ? 'text-rose-600' : 'text-blue-600'
                    }`}>
                      {tx.type === 'income' ? '+' : tx.type === 'expense' ? '−' : '⇄'} {fmtMoney(tx.amountKop)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => handleDeleteTx(tx)} className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={txModal} onClose={() => setTxModal(false)} title="Новая операция">
        <form onSubmit={handleAddTransaction} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'expense', l: 'Расход' },
              { id: 'income', l: 'Доход' },
              { id: 'transfer', l: 'Перевод' },
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTxForm({
                  ...txForm,
                  type: t.id,
                  category: t.id === 'income' ? data.categories.income[0] : data.categories.expense[0],
                })}
                className={`py-2 rounded-xl text-sm font-medium border transition-colors ${
                  txForm.type === t.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.l}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Сумма (₽)" type="number" step="0.01" required value={txForm.amount} onChange={e => setTxForm({ ...txForm, amount: e.target.value })} placeholder="0" />
            <Input label="Дата" type="date" required value={txForm.date} onChange={e => setTxForm({ ...txForm, date: e.target.value })} />
          </div>
          {txForm.type !== 'transfer' ? (
            <Select label="Категория" value={txForm.category} onChange={e => setTxForm({ ...txForm, category: e.target.value })}>
              {(txForm.type === 'income' ? data.categories.income : data.categories.expense).map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label={txForm.type === 'transfer' ? 'Со счета' : 'Счет'} value={txForm.accountId} onChange={e => setTxForm({ ...txForm, accountId: e.target.value })}>
              {data.accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({fmtMoney(a.balanceKop)})</option>)}
            </Select>
            {txForm.type === 'transfer' && (
              <Select label="На счет" value={txForm.toAccountId} onChange={e => setTxForm({ ...txForm, toAccountId: e.target.value })}>
                {data.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            )}
          </div>
          <Input label="Комментарий" value={txForm.comment} onChange={e => setTxForm({ ...txForm, comment: e.target.value })} placeholder="Например, супермаркет" />
          <Input label="Теги (через запятую)" value={txForm.tags} onChange={e => setTxForm({ ...txForm, tags: e.target.value })} placeholder="еда, дом" />
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={txForm.recurring} onChange={e => setTxForm({ ...txForm, recurring: e.target.checked })} className="rounded" />
            Регулярная операция
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setTxModal(false)}>Отмена</Button>
            <Button type="submit">Сохранить</Button>
          </div>
        </form>
      </Modal>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ КРЕДИТЫ + КАЛЬКУЛЯТОР ДОСРОЧНОГО ПОГАШЕНИЯ
  // ============================================================================

  const [loanModal, setLoanModal] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState(null);
  const [extraAmount, setExtraAmount] = useState('10000');
  const [extraRecurring, setExtraRecurring] = useState(true);
  const [loanForm, setLoanForm] = useState({
    name: '', bank: '', initialAmount: '', balance: '', annualRate: '15',
    termMonths: '36', startDate: todayISO(), nextPaymentDate: addMonthsISO(todayISO(), 1), paymentType: 'annuity',
  });

  const handleAddLoan = (e) => {
    e.preventDefault();
    const newLoan = {
      id: uid(),
      name: loanForm.name,
      bank: loanForm.bank || 'Банк',
      type: 'Кредит',
      initialAmountKop: toKopecks(loanForm.initialAmount || loanForm.balance),
      balanceKop: toKopecks(loanForm.balance),
      annualRate: parseFloat(loanForm.annualRate) || 0,
      termMonths: parseInt(loanForm.termMonths, 10) || 12,
      startDate: loanForm.startDate,
      nextPaymentDate: loanForm.nextPaymentDate,
      paymentType: loanForm.paymentType,
      feesKop: 0,
    };
    setData(prev => ({ ...prev, loans: [...prev.loans, newLoan] }));
    setSelectedLoanId(newLoan.id);
    setLoanModal(false);
    notify('Кредит добавлен');
  };

  const activeLoan = data.loans.find(l => l.id === selectedLoanId) || data.loans[0] || null;

  const loanComparison = useMemo(() => {
    if (!activeLoan) return null;
    const base = calculateLoanSchedule({
      principalKop: activeLoan.balanceKop,
      annualRate: activeLoan.annualRate,
      termMonths: activeLoan.termMonths,
      startDate: activeLoan.startDate,
      paymentType: activeLoan.paymentType,
    });
    const extraKop = toKopecks(extraAmount);
    const reduceTerm = calculateLoanSchedule({
      principalKop: activeLoan.balanceKop,
      annualRate: activeLoan.annualRate,
      termMonths: activeLoan.termMonths,
      startDate: activeLoan.startDate,
      paymentType: activeLoan.paymentType,
      extraPaymentKop: extraKop,
      extraMode: 'reduce_term',
      extraRecurring,
    });
    const reducePay = calculateLoanSchedule({
      principalKop: activeLoan.balanceKop,
      annualRate: activeLoan.annualRate,
      termMonths: activeLoan.termMonths,
      startDate: activeLoan.startDate,
      paymentType: activeLoan.paymentType,
      extraPaymentKop: extraKop,
      extraMode: 'reduce_payment',
      extraRecurring,
    });

    const chartData = base.schedule.map((row, idx) => ({
      month: row.month,
      Базовый: Math.round(row.balance / 100),
      'Уменьшение срока': Math.round((reduceTerm.schedule[idx]?.balance || 0) / 100),
      'Уменьшение платежа': Math.round((reducePay.schedule[idx]?.balance || 0) / 100),
    }));

    return { base, reduceTerm, reducePay, chartData };
  }, [activeLoan, extraAmount, extraRecurring]);

  const renderLoans = () => (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Кредиты и досрочное погашение</h1>
          <p className="text-sm text-slate-500">Сравнение сценариев уменьшения срока и уменьшения платежа</p>
        </div>
        <Button onClick={() => setLoanModal(true)}>
          <Plus className="w-4 h-4" /> Добавить кредит
        </Button>
      </div>

      {data.loans.length === 0 ? (
        <Card className="p-10 text-center">
          <CreditCard className="w-10 h-10 mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 mb-4">У вас пока нет добавленных кредитов.</p>
          <Button onClick={() => setLoanModal(true)}>Добавить первый кредит</Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            {data.loans.map(l => {
              const paidPct = Math.min(100, Math.round(((l.initialAmountKop - l.balanceKop) / Math.max(1, l.initialAmountKop)) * 100));
              const active = activeLoan?.id === l.id;
              return (
                <Card
                  key={l.id}
                  className={`p-4 cursor-pointer transition-all ${active ? 'ring-2 ring-emerald-500' : ''}`}
                >
                  <div onClick={() => setSelectedLoanId(l.id)}>
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{l.name}</div>
                        <div className="text-xs text-slate-500">{l.bank} • {l.annualRate}% • {l.paymentType === 'annuity' ? 'Аннуитет' : 'Дифф.'}</div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setData(prev => ({ ...prev, loans: prev.loans.filter(x => x.id !== l.id) }));
                          notify('Кредит удалён');
                        }}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="mt-3 text-lg font-bold text-rose-600">{fmtMoney(l.balanceKop)}</div>
                    <div className="mt-2 w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${paidPct}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-slate-500">Погашено {paidPct}% от {fmtMoney(l.initialAmountKop)}</div>
                  </div>
                </Card>
              );
            })}
          </div>

          {activeLoan && loanComparison && (
            <div className="lg:col-span-2 space-y-6">
              <Card className="p-5">
                <h3 className="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-emerald-500" />
                  Калькулятор досрочного погашения: {activeLoan.name}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                  <Input
                    label="Дополнительный платёж (₽)"
                    type="number"
                    value={extraAmount}
                    onChange={e => setExtraAmount(e.target.value)}
                  />
                  <div className="flex items-end">
                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 pb-2">
                      <input type="checkbox" checked={extraRecurring} onChange={e => setExtraRecurring(e.target.checked)} className="rounded" />
                      Повторять каждый месяц
                    </label>
                  </div>
                </div>

                {/* Сравнительная таблица */}
                <div className="mb-6">
                  <table className="w-full text-xs sm:text-sm table-fixed">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-[11px] sm:text-xs text-slate-500">
                      <tr>
                        <th className="px-2 sm:px-3 py-2 text-left">Параметр</th>
                        <th className="px-2 sm:px-3 py-2 text-right">Базовый</th>
                        <th className="px-2 sm:px-3 py-2 text-right text-emerald-600">Срок −</th>
                        <th className="px-2 sm:px-3 py-2 text-right text-blue-600">Платёж −</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      <tr>
                        <td className="px-2 sm:px-3 py-2.5 text-slate-600 dark:text-slate-300 break-words">Срок (мес.)</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right">{loanComparison.base.actualMonths}</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right font-semibold text-emerald-600">
                          {loanComparison.reduceTerm.actualMonths} (−{loanComparison.base.actualMonths - loanComparison.reduceTerm.actualMonths})
                        </td>
                        <td className="px-2 sm:px-3 py-2.5 text-right">{loanComparison.reducePay.actualMonths}</td>
                      </tr>
                      <tr>
                        <td className="px-2 sm:px-3 py-2.5 text-slate-600 dark:text-slate-300 break-words">Переплата %</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right break-words">{fmtMoney(loanComparison.base.totalInterestKop)}</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right font-semibold text-emerald-600 break-words">{fmtMoney(loanComparison.reduceTerm.totalInterestKop)}</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right text-blue-600 break-words">{fmtMoney(loanComparison.reducePay.totalInterestKop)}</td>
                      </tr>
                      <tr>
                        <td className="px-2 sm:px-3 py-2.5 text-slate-600 dark:text-slate-300 break-words">Экономия %</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right">—</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right font-bold text-emerald-600 break-words">
                          {fmtMoney(loanComparison.base.totalInterestKop - loanComparison.reduceTerm.totalInterestKop)}
                        </td>
                        <td className="px-2 sm:px-3 py-2.5 text-right font-bold text-blue-600 break-words">
                          {fmtMoney(loanComparison.base.totalInterestKop - loanComparison.reducePay.totalInterestKop)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2 sm:px-3 py-2.5 text-slate-600 dark:text-slate-300 break-words">Всего выплат</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right break-words">{fmtMoney(loanComparison.base.totalPaidKop)}</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right break-words">{fmtMoney(loanComparison.reduceTerm.totalPaidKop)}</td>
                        <td className="px-2 sm:px-3 py-2.5 text-right break-words">{fmtMoney(loanComparison.reducePay.totalPaidKop)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* График остатка долга */}
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={loanComparison.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
                      <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={v => `${Math.round(v / 1000)}к`} />
                      <Tooltip formatter={v => `${v.toLocaleString('ru-RU')} ₽`} />
                      <Legend />
                      <Line type="monotone" dataKey="Базовый" stroke="#94a3b8" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="Уменьшение срока" stroke="#10b981" strokeWidth={2.5} dot={false} />
                      <Line type="monotone" dataKey="Уменьшение платежа" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      <Modal open={loanModal} onClose={() => setLoanModal(false)} title="Добавить кредит">
        <form onSubmit={handleAddLoan} className="space-y-4">
          <Input label="Название кредита" required value={loanForm.name} onChange={e => setLoanForm({ ...loanForm, name: e.target.value })} placeholder="Например, Ипотека" />
          <Input label="Банк" value={loanForm.bank} onChange={e => setLoanForm({ ...loanForm, bank: e.target.value })} placeholder="Название банка" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Первоначальная сумма (₽)" type="number" required value={loanForm.initialAmount} onChange={e => setLoanForm({ ...loanForm, initialAmount: e.target.value })} />
            <Input label="Текущий остаток (₽)" type="number" required value={loanForm.balance} onChange={e => setLoanForm({ ...loanForm, balance: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ставка (% годовых)" type="number" step="0.1" required value={loanForm.annualRate} onChange={e => setLoanForm({ ...loanForm, annualRate: e.target.value })} />
            <Input label="Оставшийся срок (мес.)" type="number" required value={loanForm.termMonths} onChange={e => setLoanForm({ ...loanForm, termMonths: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Тип платежей" value={loanForm.paymentType} onChange={e => setLoanForm({ ...loanForm, paymentType: e.target.value })}>
              <option value="annuity">Аннуитетные</option>
              <option value="differentiated">Дифференцированные</option>
            </Select>
            <Input label="Дата следующего платежа" type="date" value={loanForm.nextPaymentDate} onChange={e => setLoanForm({ ...loanForm, nextPaymentDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLoanModal(false)}>Отмена</Button>
            <Button type="submit">Сохранить</Button>
          </div>
        </form>
      </Modal>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ НАКОПЛЕНИЯ + КАЛЬКУЛЯТОР СЛОЖНОГО ПРОЦЕНТА
  // ============================================================================

  const [savModal, setSavModal] = useState(false);
  const [savForm, setSavForm] = useState({ name: '', bank: '', balance: '', annualRate: '16', capitalization: 'monthly' });
  const [calcInit, setCalcInit] = useState('100000');
  const [calcMonthly, setCalcMonthly] = useState('20000');
  const [calcRate, setCalcRate] = useState('16');
  const [calcMonths, setCalcMonths] = useState('24');
  const [calcCap, setCalcCap] = useState('monthly');

  const savingsProj = useMemo(() => calculateSavingsProjection({
    initialKop: toKopecks(calcInit),
    monthlyAddKop: toKopecks(calcMonthly),
    annualRate: parseFloat(calcRate) || 0,
    months: Math.max(1, parseInt(calcMonths, 10) || 12),
    capitalization: calcCap,
  }), [calcInit, calcMonthly, calcRate, calcMonths, calcCap]);

  const handleAddSaving = (e) => {
    e.preventDefault();
    setData(prev => ({
      ...prev,
      savings: [...prev.savings, {
        id: uid(),
        name: savForm.name,
        bank: savForm.bank || 'Банк',
        type: 'Накопительный счёт',
        balanceKop: toKopecks(savForm.balance),
        annualRate: parseFloat(savForm.annualRate) || 0,
        openDate: todayISO(),
        capitalization: savForm.capitalization,
      }],
    }));
    setSavModal(false);
    setSavForm({ name: '', bank: '', balance: '', annualRate: '16', capitalization: 'monthly' });
    notify('Накопительный счёт добавлен');
  };

  const renderSavings = () => (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Накопления и вклады</h1>
          <p className="text-sm text-slate-500">Общая сумма накоплений: <strong className="text-emerald-600">{fmtMoney(metrics.savingsTotal)}</strong></p>
        </div>
        <Button onClick={() => setSavModal(true)}>
          <Plus className="w-4 h-4" /> Добавить счёт
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.savings.map(s => (
          <Card key={s.id} className="p-5">
            <div className="flex justify-between items-start">
              <div>
                <div className="text-xs text-slate-500">{s.bank}</div>
                <div className="font-semibold text-slate-900 dark:text-white">{s.name}</div>
              </div>
              <button onClick={() => setData(prev => ({ ...prev, savings: prev.savings.filter(x => x.id !== s.id) }))} className="text-slate-400 hover:text-rose-500">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 text-2xl font-bold text-emerald-600">{fmtMoney(s.balanceKop)}</div>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant="success">{s.annualRate}% годовых</Badge>
              <Badge variant="neutral">{s.capitalization === 'monthly' ? 'Ежемес. кап.' : s.capitalization === 'daily' ? 'Ежедн.' : 'Простые'}</Badge>
            </div>
          </Card>
        ))}
      </div>

      {/* Калькулятор будущих накоплений */}
      <Card className="p-5">
        <h3 className="font-semibold text-slate-900 dark:text-white mb-4">Калькулятор будущих накоплений</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
          <Input label="Начальная сумма (₽)" type="number" value={calcInit} onChange={e => setCalcInit(e.target.value)} />
          <Input label="Пополнение / мес (₽)" type="number" value={calcMonthly} onChange={e => setCalcMonthly(e.target.value)} />
          <Input label="Ставка (%)" type="number" step="0.1" value={calcRate} onChange={e => setCalcRate(e.target.value)} />
          <Input label="Срок (мес.)" type="number" value={calcMonths} onChange={e => setCalcMonths(e.target.value)} />
          <Select label="Капитализация" value={calcCap} onChange={e => setCalcCap(e.target.value)}>
            <option value="monthly">Ежемесячная</option>
            <option value="daily">Ежедневная</option>
            <option value="yearly">Ежегодная</option>
            <option value="simple">Простые %</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">Итоговая сумма</div>
            <div className="text-xl font-bold text-slate-900 dark:text-white">{fmtMoney(savingsProj.finalBalanceKop)}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">Сумма пополнений</div>
            <div className="text-xl font-bold text-blue-600">{fmtMoney(savingsProj.totalContributedKop)}</div>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
            <div className="text-xs text-emerald-700 dark:text-emerald-400">Начисленные проценты</div>
            <div className="text-xl font-bold text-emerald-600">+{fmtMoney(savingsProj.totalInterestKop)}</div>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={savingsProj.points}>
              <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
              <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={v => `${Math.round(v / 1000)}к`} />
              <Tooltip formatter={v => `${v.toLocaleString('ru-RU')} ₽`} />
              <Legend />
              <Area type="monotone" dataKey="balance" name="Итого" stroke="#10b981" fill="#10b981" fillOpacity={0.18} />
              <Area type="monotone" dataKey="contributed" name="Вложения" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Modal open={savModal} onClose={() => setSavModal(false)} title="Новый накопительный счёт">
        <form onSubmit={handleAddSaving} className="space-y-4">
          <Input label="Название счёта" required value={savForm.name} onChange={e => setSavForm({ ...savForm, name: e.target.value })} placeholder="Например, Подушка безопасности" />
          <Input label="Банк" value={savForm.bank} onChange={e => setSavForm({ ...savForm, bank: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Баланс (₽)" type="number" required value={savForm.balance} onChange={e => setSavForm({ ...savForm, balance: e.target.value })} />
            <Input label="Ставка (% годовых)" type="number" step="0.1" required value={savForm.annualRate} onChange={e => setSavForm({ ...savForm, annualRate: e.target.value })} />
          </div>
          <Select label="Капитализация" value={savForm.capitalization} onChange={e => setSavForm({ ...savForm, capitalization: e.target.value })}>
            <option value="monthly">Ежемесячная</option>
            <option value="daily">Ежедневная</option>
            <option value="simple">Простые проценты</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSavModal(false)}>Отмена</Button>
            <Button type="submit">Сохранить</Button>
          </div>
        </form>
      </Modal>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ БЮДЖЕТЫ
  // ============================================================================

  const [bCat, setBCat] = useState('Продукты');
  const [bLimit, setBLimit] = useState('');

  const handleAddBudget = (e) => {
    e.preventDefault();
    const limitKop = toKopecks(bLimit);
    if (limitKop <= 0) return;
    setData(prev => ({
      ...prev,
      budgets: [...prev.budgets.filter(b => b.category !== bCat), { id: uid(), category: bCat, limitKop }],
    }));
    setBLimit('');
    notify('Бюджет сохранён');
  };

  const renderBudgets = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Бюджетирование</h1>
        <p className="text-sm text-slate-500">Контроль лимитов расходов по категориям за текущий месяц</p>
      </div>

      <Card className="p-5">
        <form onSubmit={handleAddBudget} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <Select label="Категория" value={bCat} onChange={e => setBCat(e.target.value)}>
            {data.categories.expense.map(c => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Input label="Лимит на месяц (₽)" type="number" required value={bLimit} onChange={e => setBLimit(e.target.value)} placeholder="20000" />
          <Button type="submit">Установить лимит</Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.budgets.map(b => {
          const spent = data.transactions
            .filter(t => t.type === 'expense' && t.category === b.category && t.date.startsWith(metrics.currentMonth))
            .reduce((s, t) => s + t.amountKop, 0);
          const pct = Math.min(100, Math.round((spent / Math.max(1, b.limitKop)) * 100));
          const over = spent > b.limitKop;
          return (
            <Card key={b.id} className="p-5">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{b.category}</div>
                  <div className="text-xs text-slate-500">Потрачено {fmtMoney(spent)} из {fmtMoney(b.limitKop)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={over ? 'danger' : pct >= 80 ? 'warning' : 'success'}>{pct}%</Badge>
                  <button onClick={() => setData(prev => ({ ...prev, budgets: prev.budgets.filter(x => x.id !== b.id) }))} className="text-slate-400 hover:text-rose-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${over ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="mt-2 text-xs text-slate-500">
                {over ? `Перерасход: ${fmtMoney(spent - b.limitKop)}` : `Остаток: ${fmtMoney(b.limitKop - spent)}`}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ ЦЕЛИ
  // ============================================================================

  const [goalForm, setGoalForm] = useState({ name: '', target: '', current: '0', targetDate: addMonthsISO(todayISO(), 12) });

  const handleAddGoal = (e) => {
    e.preventDefault();
    setData(prev => ({
      ...prev,
      goals: [...prev.goals, {
        id: uid(),
        name: goalForm.name,
        targetKop: toKopecks(goalForm.target),
        currentKop: toKopecks(goalForm.current),
        targetDate: goalForm.targetDate,
      }],
    }));
    setGoalForm({ name: '', target: '', current: '0', targetDate: addMonthsISO(todayISO(), 12) });
    notify('Цель создана');
  };

  const renderGoals = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Финансовые цели</h1>
        <p className="text-sm text-slate-500">Автоматический расчёт необходимого ежемесячного взноса</p>
      </div>

      <Card className="p-5">
        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <Input label="Название цели" required value={goalForm.name} onChange={e => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="Автомобиль" />
          <Input label="Целевая сумма (₽)" type="number" required value={goalForm.target} onChange={e => setGoalForm({ ...goalForm, target: e.target.value })} />
          <Input label="Уже накоплено (₽)" type="number" value={goalForm.current} onChange={e => setGoalForm({ ...goalForm, current: e.target.value })} />
          <Input label="Желаемая дата" type="date" value={goalForm.targetDate} onChange={e => setGoalForm({ ...goalForm, targetDate: e.target.value })} />
          <Button type="submit">Добавить цель</Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.goals.map(g => {
          const pct = Math.min(100, Math.round((g.currentKop / Math.max(1, g.targetKop)) * 100));
          const left = Math.max(0, g.targetKop - g.currentKop);
          const mLeft = monthsDiff(todayISO(), g.targetDate);
          const needPerMonth = Math.round(left / mLeft);
          return (
            <Card key={g.id} className="p-5">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{g.name}</div>
                  <div className="text-xs text-slate-500">До {formatDateRU(g.targetDate)} ({mLeft} мес.)</div>
                </div>
                <button onClick={() => setData(prev => ({ ...prev, goals: prev.goals.filter(x => x.id !== g.id) }))} className="text-slate-400 hover:text-rose-500">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="w-full h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden my-3">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between text-sm">
                <span className="font-medium text-emerald-600">{fmtMoney(g.currentKop)} ({pct}%)</span>
                <span className="text-slate-500">Цель: {fmtMoney(g.targetKop)}</span>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                Нужно откладывать: <strong className="text-slate-900 dark:text-white">{fmtMoney(needPerMonth)} / мес.</strong>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ АНАЛИТИКА И РЕКОМЕНДАЦИИ
  // ============================================================================

  const renderAnalytics = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Локальная финансовая аналитика</h1>
        <p className="text-sm text-slate-500">Собственный алгоритм на основе математических формул и статистики. Без AI и внешних API.</p>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {recommendations.map((rec, idx) => (
          <Card key={idx} className="p-5">
            <div className="flex items-start gap-3">
              <div className={`p-2 rounded-xl ${
                rec.level === 'danger' ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50'
                  : rec.level === 'warning' ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50'
                  : rec.level === 'success' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50'
                  : 'bg-blue-50 text-blue-600 dark:bg-blue-950/50'
              }`}>
                {rec.level === 'danger' || rec.level === 'warning' ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-900 dark:text-white">{rec.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{rec.text}</p>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                  <div><span className="text-slate-400 block">Основание:</span> {rec.basis}</div>
                  <div><span className="text-slate-400 block">Формула:</span> <code className="text-emerald-600 dark:text-emerald-400">{rec.formula}</code></div>
                  <div><span className="text-slate-400 block">Рекомендуемое действие:</span> {rec.action}</div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );

  // ============================================================================
  // РАЗДЕЛ КАЛЕНДАРЬ
  // ============================================================================

  const renderCalendar = () => {
    const events = [
      ...data.loans.map(l => ({ date: l.nextPaymentDate, title: `Платёж: ${l.name}`, type: 'loan', amount: l.balanceKop > 0 ? l.bank : '' })),
      ...data.transactions.filter(t => t.recurring).map(t => ({ date: t.date, title: `${t.category}: ${t.comment || 'регулярная'}`, type: t.type, amount: fmtMoney(t.amountKop) })),
      ...data.goals.map(g => ({ date: g.targetDate, title: `Цель: ${g.name}`, type: 'goal', amount: fmtMoney(g.targetKop) })),
    ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Календарь финансов</h1>
          <p className="text-sm text-slate-500">Ближайшие платежи, регулярные операции и сроки целей</p>
        </div>
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {events.length === 0 ? (
            <div className="p-8 text-center text-slate-400">Событий пока нет</div>
          ) : events.map((ev, i) => (
            <div key={i} className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {formatDateRU(ev.date)}
                </div>
                <div>
                  <div className="font-medium text-sm text-slate-900 dark:text-white">{ev.title}</div>
                  <div className="text-xs text-slate-500">
                    {ev.type === 'loan' ? 'Кредитный платёж' : ev.type === 'goal' ? 'Финансовая цель' : 'Регулярная операция'}
                  </div>
                </div>
              </div>
              <Badge variant={ev.type === 'income' ? 'success' : ev.type === 'loan' || ev.type === 'expense' ? 'danger' : 'info'}>
                {ev.amount}
              </Badge>
            </div>
          ))}
        </Card>
      </div>
    );
  };

  // ============================================================================
  // РАЗДЕЛ КОНФИДЕНЦИАЛЬНОСТЬ, ЭКСПОРТ, ИМПОРТ И ШИФРОВАНИЕ
  // ============================================================================

  const [backupPass, setBackupPass] = useState('');
  const [confirmWipeStep, setConfirmWipeStep] = useState(0);
  const fileInputRef = useRef(null);

  const handleEncryptedExport = async () => {
    if (!backupPass || backupPass.length < 4) return notify('Введите пароль не короче 4 символов', 'danger');
    try {
      const encrypted = await encryptBackup(JSON.stringify(data), backupPass);
      downloadFile(encrypted, `fincontrol-encrypted-${todayISO()}.json`, 'application/json');
      notify('Зашифрованная резервная копия (AES-GCM-256) создана');
    } catch {
      notify('Ошибка шифрования', 'danger');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.encrypted) {
        if (!backupPass) {
          notify('Введите пароль в поле выше для расшифровки файла', 'danger');
          return;
        }
        const decryptedText = await decryptBackup(parsed, backupPass);
        const restored = JSON.parse(decryptedText);
        setData(restored);
        notify('Зашифрованная база успешно восстановлена');
      } else if (parsed.version && Array.isArray(parsed.transactions)) {
        setData(parsed);
        notify('Резервная копия успешно восстановлена');
      } else {
        notify('Неверный формат файла резервной копии', 'danger');
      }
    } catch {
      notify('Не удалось прочитать или расшифровать файл', 'danger');
    }
    e.target.value = '';
  };

  const renderPrivacy = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Конфиденциальность и данные</h1>
        <p className="text-sm text-slate-500">Полный контроль над локальной базой данных IndexedDB</p>
      </div>

      <Card className="p-5 bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-700 dark:text-slate-300 space-y-1.5">
            <div className="font-semibold text-emerald-900 dark:text-emerald-300">100% автономная архитектура Local-First</div>
            <p>Ваши финансовые записи хранятся исключительно в браузере на этом устройстве (IndexedDB). Нет серверов, нет облачной синхронизации, нет регистрации, нет AI API и нет телеметрии.</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
              Важно: очистка данных браузера удалит локальную базу. Регулярно делайте резервные копии ниже.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h3 className="font-semibold text-slate-900 dark:text-white">Экспорт данных</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportJSON}><FileJson className="w-4 h-4" /> JSON архив</Button>
            <Button variant="outline" onClick={exportCSV}><FileSpreadsheet className="w-4 h-4" /> CSV (Excel)</Button>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <Input
              label="Пароль для шифрования / расшифровки (Web Crypto AES-GCM)"
              type="password"
              value={backupPass}
              onChange={e => setBackupPass(e.target.value)}
              placeholder="Минимум 4 символа"
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleEncryptedExport}><Lock className="w-4 h-4" /> Зашифрованный бэкап</Button>
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-4 h-4" /> Восстановить из файла
              </Button>
              <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <h3 className="font-semibold text-slate-900 dark:text-white">Управление базой</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { setData(createDemoState()); notify('Загружены демо-данные'); }}>
              <Sparkles className="w-4 h-4" /> Загрузить демо-данные
            </Button>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-xs text-slate-500">Полное удаление всех локальных записей (требует двойного подтверждения):</div>
            {confirmWipeStep === 0 ? (
              <Button variant="danger" onClick={() => setConfirmWipeStep(1)}>
                <Trash2 className="w-4 h-4" /> Удалить все данные
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="danger" onClick={() => { setData(EMPTY_STATE); setConfirmWipeStep(0); notify('База данных полностью очищена'); }}>
                  Подтвердить удаление
                </Button>
                <Button variant="secondary" onClick={() => setConfirmWipeStep(0)}>Отмена</Button>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );

  // ============================================================================
  // ОСНОВНОЙ КАРКАС (DESKTOP SIDEBAR + MOBILE BOTTOM NAV)
  // ============================================================================

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard': return renderDashboard();
      case 'transactions': return renderTransactions();
      case 'loans': return renderLoans();
      case 'savings': return renderSavings();
      case 'budgets': return renderBudgets();
      case 'goals': return renderGoals();
      case 'analytics': return renderAnalytics();
      case 'calendar': return renderCalendar();
      case 'privacy': return renderPrivacy();
      default: return renderDashboard();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-2 mb-6">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-sm">
            ₽
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">Финансы под контролем</div>
            <div className="text-[11px] text-emerald-600 font-medium">Local-First • Автономно</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between px-2">
          <span className="text-xs text-slate-500">Тема</span>
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 w-full">
        {/* Mobile Header */}
        <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-sm">₽</div>
            <span className="font-bold text-sm truncate">Финансы под контролем</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button onClick={() => setDarkMode(!darkMode)} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800">
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={() => setMobileMenuOpen(true)} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800" aria-label="Меню">
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Drawer Menu (все разделы доступны без скролла) */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex justify-end">
            <div className="w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full p-4 flex flex-col shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
                <span className="font-bold text-sm">Все разделы</span>
                <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto">
                {NAV_ITEMS.map(item => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => { setActiveTab(item.id); setMobileMenuOpen(false); }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                        active
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full min-w-0 mx-auto">
          {data.isDemo && (
            <div className="mb-4 px-3 sm:px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
              <span>Вы находитесь в демонстрационном режиме с тестовыми данными.</span>
              <button onClick={() => { setData(EMPTY_STATE); notify('Демо-данные очищены'); }} className="font-semibold underline text-left sm:text-right shrink-0">
                Очистить и начать с нуля
              </button>
            </div>
          )}
          {renderContent()}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 py-1.5 px-1">
        {NAV_ITEMS.slice(0, 4).map(item => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-medium truncate ${
                active ? 'text-emerald-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate w-full text-center">{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center gap-0.5 py-1 rounded-lg text-[10px] font-medium text-slate-500"
        >
          <Menu className="w-5 h-5 shrink-0" />
          <span>Ещё</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed bottom-20 lg:bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white ${
          toast.type === 'danger' ? 'bg-rose-600' : 'bg-emerald-600'
        }`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
