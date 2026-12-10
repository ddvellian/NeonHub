import {
  auth,
  subscribeToHubData,
  saveHubData,
  mapAuthError,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from './firebase.js';
import { APP_VERSION, GITHUB_REPO, getPlatformLabel, checkAppUpdate } from './updater.js';

const LOCAL_STORAGE_KEY = 'neonhub_local_state_v1';

// ----------------- Utilities -----------------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysUntil(dateStr) {
  if (!dateStr) return 999;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  return Math.round((target - startToday) / 86400000);
}

function formatDateRu(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function advanceDate(dateStr, cycle) {
  const [y, m, d] = (dateStr || todayISO()).split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  if (cycle === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else if (cycle === 'weekly') date.setDate(date.getDate() + 7);
  else date.setMonth(date.getMonth() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function monthlyEquivalent(sub) {
  const amt = Number(sub.amount) || 0;
  if (sub.cycle === 'yearly') return amt / 12;
  if (sub.cycle === 'weekly') return (amt * 52) / 12;
  return amt;
}

function formatMoney(num) {
  const val = Math.round(Number(num) || 0);
  const curr = state.settings?.currency || '₽';
  return `${val.toLocaleString('ru-RU')} ${curr}`;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// ----------------- Default / Demo State -----------------
function createEmptyState() {
  return {
    settings: {
      currency: '₽',
      alertDays: 3,
      accent: 'purple',
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash'
    },
    subscriptions: [],
    incomes: [],
    envelopes: [],
    goals: [],
    habits: [],
    tasks: [],
    links: [],
    accounts: [],
    notes: []
  };
}

function createDemoState() {
  return {
    settings: {
      currency: '₽',
      alertDays: 3,
      accent: 'purple',
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash'
    },
    subscriptions: [
      { id: uid(), name: 'Яндекс Плюс', category: 'Подписки', amount: 399, cycle: 'monthly', nextDate: addDaysISO(4), status: 'active', card: 'Основная', cancelUrl: 'https://plus.yandex.ru', notes: '' },
      { id: uid(), name: 'Домашний интернет', category: 'ЖКХ и связь', amount: 750, cycle: 'monthly', nextDate: addDaysISO(9), status: 'active', card: 'Основная', cancelUrl: '', notes: 'Лицевой счёт в квитанции' },
      { id: uid(), name: 'ЖКХ / Коммуналка', category: 'ЖКХ и связь', amount: 4600, cycle: 'monthly', nextDate: addDaysISO(14), status: 'active', card: 'Основная', cancelUrl: '', notes: 'По счётчикам' },
      { id: uid(), name: 'Облачный сервис (Триал)', category: 'Сервисы', amount: 990, cycle: 'monthly', nextDate: addDaysISO(2), status: 'trial', card: 'Виртуальная', cancelUrl: '', notes: 'Отменить до списания, если не пригодится' },
      { id: uid(), name: 'Мобильная связь', category: 'ЖКХ и связь', amount: 650, cycle: 'monthly', nextDate: addDaysISO(18), status: 'active', card: 'Основная', cancelUrl: '', notes: '' }
    ],
    incomes: [
      { id: uid(), name: 'Основной доход', amount: 75000 }
    ],
    envelopes: [
      { id: uid(), name: 'Продукты и кофе', limit: 22000, spent: 9400 },
      { id: uid(), name: 'Транспорт', limit: 4500, spent: 1850 },
      { id: uid(), name: 'Личные траты', limit: 10000, spent: 3200 }
    ],
    goals: [
      { id: uid(), name: 'Финансовая подушка', saved: 85000, target: 200000, deadline: addDaysISO(240), isMain: true },
      { id: uid(), name: 'Апгрейд рабочего места', saved: 18000, target: 60000, deadline: addDaysISO(120), isMain: false }
    ],
    habits: [
      { id: uid(), name: 'Вода с утра', streak: 6, lastDone: '' },
      { id: uid(), name: '30 минут обучения / практики', streak: 4, lastDone: '' },
      { id: uid(), name: 'Прогулка без телефона', streak: 2, lastDone: '' }
    ],
    tasks: [
      { id: uid(), text: 'Проверить пробную подписку до списания', done: false },
      { id: uid(), text: 'Внести показания счётчиков', done: false }
    ],
    links: [
      { id: uid(), title: 'GitHub', url: `https://github.com/${GITHUB_REPO}`, note: 'Репозиторий хаба' },
      { id: uid(), title: 'Firebase Console', url: 'https://console.firebase.google.com', note: 'Облачная база' }
    ],
    accounts: [
      { id: uid(), service: 'Яндекс', login: 'example@yandex.ru', plan: 'Плюс', card: 'Мир •• 4242', url: 'https://plus.yandex.ru' }
    ],
    notes: [
      { id: uid(), title: 'Добро пожаловать в NeonHub', body: 'На главной всегда минимум информации. Используй «Умный импорт» в разделе Подписки для быстрого добавления из SMS, QR-чеков и скриншотов.', updatedAt: Date.now() }
    ]
  };
}

// ----------------- App State & Sync -----------------
let state = createDemoState();
let currentUser = null;
let isLocalMode = false;
let unsubscribeFirestore = null;
let saveTimer = null;

let activeTab = 'home';
let subsView = 'list'; // list | calendar | analytics
let subsFilter = 'all';
let selectedCalDay = new Date().getDate();
let calMonthOffset = 0;
let noteSearch = '';

function setSyncStatus(mode, label) {
  const dot = document.getElementById('sync-dot');
  const text = document.getElementById('sync-text');
  if (!dot || !text) return;
  dot.className = `sync-dot ${mode}`;
  text.textContent = label;
}

function applyAccent() {
  document.body.dataset.accent = state.settings?.accent || 'purple';
}

function normalizeState(raw) {
  const base = createEmptyState();
  return {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw?.settings || {}) },
    subscriptions: Array.isArray(raw?.subscriptions) ? raw.subscriptions : [],
    incomes: Array.isArray(raw?.incomes) ? raw.incomes : [],
    envelopes: Array.isArray(raw?.envelopes) ? raw.envelopes : [],
    goals: Array.isArray(raw?.goals) ? raw.goals : [],
    habits: Array.isArray(raw?.habits) ? raw.habits : [],
    tasks: Array.isArray(raw?.tasks) ? raw.tasks : [],
    links: Array.isArray(raw?.links) ? raw.links : [],
    accounts: Array.isArray(raw?.accounts) ? raw.accounts : [],
    notes: Array.isArray(raw?.notes) ? raw.notes : []
  };
}

function persistState(immediate = false) {
  applyAccent();
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));

  if (!currentUser || isLocalMode) {
    setSyncStatus('local', 'Локально');
    return;
  }

  setSyncStatus('syncing', 'Сохранение...');
  clearTimeout(saveTimer);
  const doSave = async () => {
    try {
      await saveHubData(currentUser.uid, state);
      setSyncStatus('', 'Синхр.');
    } catch (e) {
      console.error(e);
      setSyncStatus('error', 'Офлайн-кэш');
    }
  };
  if (immediate) doSave();
  else saveTimer = setTimeout(doSave, 450);
}

// ----------------- Finance Computations -----------------
function computeSummary() {
  const activeSubs = state.subscriptions.filter((s) => s.status === 'active' || s.status === 'trial');
  const monthlySubs = activeSubs.reduce((acc, s) => acc + monthlyEquivalent(s), 0);
  const yearlySubs = monthlySubs * 12;
  const totalIncome = state.incomes.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
  const totalSpent = state.envelopes.reduce((acc, e) => acc + (Number(e.spent) || 0), 0);
  const freeBalance = totalIncome - monthlySubs - totalSpent;

  const sortedUpcoming = [...activeSubs]
    .filter((s) => s.nextDate)
    .sort((a, b) => daysUntil(a.nextDate) - daysUntil(b.nextDate));

  const nextPayment = sortedUpcoming[0] || null;
  const alertDays = Number(state.settings?.alertDays ?? 3);
  const urgentAlerts = sortedUpcoming.filter((s) => {
    const d = daysUntil(s.nextDate);
    return d <= alertDays;
  });

  const mainGoal = state.goals.find((g) => g.isMain) || state.goals[0] || null;
  const today = todayISO();
  const habitsDone = state.habits.filter((h) => h.lastDone === today).length;
  const tasksDone = state.tasks.filter((t) => t.done).length;

  return {
    monthlySubs,
    yearlySubs,
    totalIncome,
    totalSpent,
    freeBalance,
    nextPayment,
    urgentAlerts,
    mainGoal,
    habitsDone,
    habitsTotal: state.habits.length,
    tasksDone,
    tasksTotal: state.tasks.length
  };
}

// ----------------- Smart Parsers (SMS, QR, Gemini AI) -----------------
function parseSmsText(rawText) {
  const text = (rawText || '').trim();
  if (!text) return null;

  // Сумма: 399 ₽, 1 490.50 RUB, 9.99$, сумма 750р
  const amountMatch = text.match(/(\d[\d\s]{0,9}(?:[.,]\d{1,2})?)\s*(₽|руб\.?|RUB|р\.?|\$|USD|€|EUR|₸)/i)
    || text.match(/(?:сумма|оплата|списание|покупка|итого)[^\d]{0,12}(\d[\d\s]{0,9}(?:[.,]\d{1,2})?)/i);

  let amount = '';
  if (amountMatch) {
    amount = parseFloat(amountMatch[1].replace(/\s+/g, '').replace(',', '.')) || '';
  }

  // Дата: DD.MM.YYYY или DD.MM
  let nextDate = advanceDate(todayISO(), 'monthly');
  const dateMatch = text.match(/(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/);
  if (dateMatch) {
    const day = String(dateMatch[1]).padStart(2, '0');
    const month = String(dateMatch[2]).padStart(2, '0');
    const nowY = new Date().getFullYear();
    const yr = dateMatch[3] ? (dateMatch[3].length === 2 ? `20${dateMatch[3]}` : dateMatch[3]) : String(nowY);
    const parsed = `${yr}-${month}-${day}`;
    nextDate = daysUntil(parsed) < 0 ? advanceDate(parsed, 'monthly') : parsed;
  }

  // Определяем известные сервисы
  const known = [
    [/yandex\.?plus|яндекс\.?\s*плюс/i, 'Яндекс Плюс', 'Подписки'],
    [/spotify/i, 'Spotify', 'Подписки'],
    [/netflix/i, 'Netflix', 'Подписки'],
    [/youtube|google\s*one|google\s*play/i, 'Google / YouTube', 'Подписки'],
    [/telegram/i, 'Telegram Premium', 'Подписки'],
    [/mts|мтс|megafon|мегафон|beeline|билайн|tele2|t2|yota|йота/i, 'Мобильная связь', 'ЖКХ и связь'],
    [/rostelecom|ростелеком|dom\.?ru|дом\.?ру|планета|интернет/i, 'Домашний интернет', 'ЖКХ и связь'],
    [/жкх|ерц|энерго|водоканал|квартплата|газ/i, 'ЖКХ / Коммуналка', 'ЖКХ и связь'],
    [/chatgpt|openai|claude|gemini|midjourney/i, 'ИИ-сервис', 'Сервисы'],
    [/vk|вк\s*музыка|sber|сберпрайм|tinkoff|т-банк|ozon|озон/i, 'Подписка сервиса', 'Подписки']
  ];

  let name = '';
  let category = 'Подписки';
  for (const [rx, label, cat] of known) {
    if (rx.test(text)) {
      name = label;
      category = cat;
      break;
    }
  }

  if (!name) {
    const merchantMatch = text.match(/(?:в|at|to|merchant|сервис)\s+([A-Za-zА-Яа-я0-9._-]{3,28})/i)
      || text.match(/([A-Z][A-Z0-9.*_-]{3,24})/);
    name = merchantMatch ? merchantMatch[1].replace(/[._*]+/g, ' ').trim() : 'Новый платёж';
  }

  const isTrial = /триал|trial|пробн/i.test(text);
  const cycle = /год|year|annual/i.test(text) ? 'yearly' : 'monthly';

  return { name, amount, category, cycle, nextDate, status: isTrial ? 'trial' : 'active', notes: text.slice(0, 120) };
}

function parseQrString(qrText) {
  const raw = (qrText || '').trim();
  if (!raw) return null;

  // Формат платёжного QR ЖКХ / ГОСТ ST00012|Name=...|Sum=12345|...
  if (raw.startsWith('ST000')) {
    const parts = raw.split('|').slice(1);
    const map = {};
    for (const p of parts) {
      const idx = p.indexOf('=');
      if (idx > 0) map[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
    }
    const sumKop = Number(map.Sum || 0);
    return {
      name: map.Name || map.Purpose || 'Квитанция ЖКХ',
      amount: sumKop ? Math.round(sumKop) / 100 : '',
      category: 'ЖКХ и связь',
      cycle: 'monthly',
      nextDate: advanceDate(todayISO(), 'monthly'),
      status: 'active',
      notes: map.Purpose ? map.Purpose.slice(0, 120) : 'Импорт из QR-квитанции'
    };
  }

  // Формат кассового чека ФНС: t=20261210T1530&s=499.00&fn=...
  if (raw.includes('s=') && (raw.includes('fn=') || raw.includes('t='))) {
    const params = new URLSearchParams(raw);
    const amount = parseFloat(params.get('s') || '') || '';
    const t = params.get('t') || '';
    let nextDate = advanceDate(todayISO(), 'monthly');
    if (t.length >= 8) {
      const parsed = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
      nextDate = advanceDate(parsed, 'monthly');
    }
    return {
      name: 'Чек (уточните название)',
      amount,
      category: 'Подписки',
      cycle: 'monthly',
      nextDate,
      status: 'active',
      notes: 'Импорт из QR-чека ФНС'
    };
  }

  return parseSmsText(raw);
}

async function decodeQrFromImageFile(file) {
  if (!('BarcodeDetector' in window)) {
    throw new Error('Браузер не поддерживает встроенный QR-сканер. Используйте вкладку «ИИ-разбор чека» или вставьте текст QR вручную.');
  }
  const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
  const bitmap = await createImageBitmap(file);
  const codes = await detector.detect(bitmap);
  if (!codes.length) {
    throw new Error('QR-код на изображении не найден. Попробуйте более чёткое фото или вкладку «ИИ-разбор».');
  }
  return codes[0].rawValue;
}

async function analyzeReceiptWithGemini(file) {
  const apiKey = (state.settings?.geminiApiKey || '').trim();
  const model = (state.settings?.geminiModel || 'gemini-2.5-flash').trim();
  if (!apiKey) {
    throw new Error('NO_KEY');
  }

  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const prompt = `Проанализируй это изображение/документ (чек, квитанция ЖКХ, скриншот подписки или списания) и верни СТРОГО валидный JSON без markdown-обёртки со следующими полями:
{
  "name": "краткое название сервиса или получателя платежа",
  "amount": число (сумма платежа),
  "category": "Подписки" | "ЖКХ и связь" | "Сервисы" | "Другое",
  "cycle": "monthly" | "yearly" | "weekly",
  "nextDate": "YYYY-MM-DD (дата следующего списания; если в чеке прошлая дата — прибавь 1 месяц)",
  "status": "trial" (если указан пробный период) или "active",
  "notes": "краткое примечание (номер счёта, период или тариф)"
}
Сегодняшняя дата: ${todayISO()}.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inlineData: { mimeType: file.type || 'image/jpeg', data: base64 } }
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Ошибка Gemini API (HTTP ${res.status})`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  return JSON.parse(cleaned);
}

// ----------------- Export .ics Calendar -----------------
function exportIcsCalendar() {
  const active = state.subscriptions.filter((s) => (s.status === 'active' || s.status === 'trial') && s.nextDate);
  if (!active.length) {
    toast('Нет активных подписок с датой списания');
    return;
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NeonHub//Subscriptions//RU',
    'CALSCALE:GREGORIAN'
  ];

  for (const s of active) {
    const dt = s.nextDate.replace(/-/g, '');
    const freq = s.cycle === 'yearly' ? 'YEARLY' : s.cycle === 'weekly' ? 'WEEKLY' : 'MONTHLY';
    const prefix = s.status === 'trial' ? '[ТРИАЛ] ' : '';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@neonhub.app`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${prefix}${s.name} — ${formatMoney(s.amount)}`,
      `DESCRIPTION:Категория: ${s.category}. Карта: ${s.card || 'не указана'}. ${s.notes || ''}`,
      ...(s.status === 'trial' ? [] : [`RRULE:FREQ=${freq}`]),
      'BEGIN:VALARM',
      'TRIGGER:-P3D',
      'ACTION:DISPLAY',
      `DESCRIPTION:Через 3 дня списание: ${s.name} (${formatMoney(s.amount)})`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:Завтра списание: ${s.name} (${formatMoney(s.amount)})`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'neonhub-payments.ics';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Файл календаря .ics скачан — откройте его на ПК или телефоне');
}

// ----------------- Modal Helpers -----------------
function openModal(title, htmlContent, onMount) {
  document.getElementById('modal-title').textContent = title;
  const body = document.getElementById('modal-body');
  body.innerHTML = htmlContent;
  document.getElementById('modal-overlay').classList.remove('hidden');
  if (onMount) onMount(body);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

// ----------------- Navigation -----------------
function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.nav-btn, .dock-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ----------------- Renderers -----------------
function render() {
  const root = document.getElementById('main-content');
  if (!root) return;

  if (activeTab === 'home') renderHome(root);
  else if (activeTab === 'subs') renderSubs(root);
  else if (activeTab === 'budget') renderBudget(root);
  else if (activeTab === 'space') renderSpace(root);
  else if (activeTab === 'settings') renderSettings(root);
}

// 1. ГЛАВНАЯ — только одна чистая минималистичная карточка
function renderHome(root) {
  const s = computeSummary();
  const todayLabel = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  let nextText = 'Нет платежей';
  let nextSub = 'Всё спокойно';
  if (s.nextPayment) {
    const d = daysUntil(s.nextPayment.nextDate);
    nextText = formatMoney(s.nextPayment.amount);
    const when = d < 0 ? 'просрочено' : d === 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} дн.`;
    nextSub = `${s.nextPayment.name} · ${when}`;
  }

  let alertHtml = '';
  if (s.urgentAlerts.length > 0) {
    const first = s.urgentAlerts[0];
    const d = daysUntil(first.nextDate);
    const when = d <= 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} дн.`;
    const extra = s.urgentAlerts.length > 1 ? ` (+ ещё ${s.urgentAlerts.length - 1})` : '';
    alertHtml = `
      <div class="hero-alert" data-goto="subs">
        <div>
          <strong>${first.status === 'trial' ? '⏳ Конец триала' : '⚡ Скорое списание'}: ${esc(first.name)}</strong>
          <div style="font-size:0.8rem;opacity:0.85">${formatMoney(first.amount)} · ${when}${extra}</div>
        </div>
        <span>→</span>
      </div>
    `;
  }

  let goalHtml = '';
  if (s.mainGoal) {
    const pct = Math.min(100, Math.round(((Number(s.mainGoal.saved) || 0) / Math.max(1, Number(s.mainGoal.target) || 1)) * 100));
    goalHtml = `
      <div class="hero-goal" data-goto="budget">
        <div class="hero-goal-head">
          <span>★ ${esc(s.mainGoal.name)}</span>
          <strong style="color:var(--emerald)">${pct}%</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill emerald" style="width:${pct}%"></div>
        </div>
        <div class="item-meta" style="margin-top:7px;display:flex;justify-content:space-between">
          <span>${formatMoney(s.mainGoal.saved)}</span>
          <span>цель ${formatMoney(s.mainGoal.target)}</span>
        </div>
      </div>
    `;
  }

  root.innerHTML = `
    <section class="home-stage">
      <div class="glass-card hero-card">
        <div class="hero-top" data-goto="budget">
          <div>
            <div class="hero-eyebrow">Свободный остаток</div>
            <div class="hero-balance ${s.freeBalance < 0 ? 'negative' : ''}">${formatMoney(s.freeBalance)}</div>
          </div>
          <span class="hero-date">${todayLabel}</span>
        </div>

        <div class="hero-metrics">
          <div class="metric-tile" data-goto="subs">
            <div class="metric-label">В месяц</div>
            <div class="metric-val">${formatMoney(s.monthlySubs)}</div>
            <div class="metric-sub">подписки и ЖКХ</div>
          </div>
          <div class="metric-tile" data-goto="subs">
            <div class="metric-label">Прогноз в год</div>
            <div class="metric-val">${formatMoney(s.yearlySubs)}</div>
            <div class="metric-sub">регулярные траты</div>
          </div>
          <div class="metric-tile" data-goto="subs">
            <div class="metric-label">Ближайший</div>
            <div class="metric-val">${nextText}</div>
            <div class="metric-sub" title="${esc(nextSub)}">${esc(nextSub)}</div>
          </div>
        </div>

        ${alertHtml}
        ${goalHtml}

        <div class="hero-pulse" data-goto="space">
          <span>Привычки: <strong style="color:var(--text)">${s.habitsDone}/${s.habitsTotal}</strong></span>
          <span>Фокус-задачи: <strong style="color:var(--text)">${s.tasksDone}/${s.tasksTotal}</strong></span>
        </div>
      </div>
    </section>
  `;

  root.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => switchTab(el.dataset.goto));
  });
}

// 2. ПОДПИСКИ И ЖКХ
function renderSubs(root) {
  const s = computeSummary();

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Подписки и ЖКХ</h2>
        <p class="muted">${formatMoney(s.monthlySubs)} / мес · ${formatMoney(s.yearlySubs)} / год</p>
      </div>
      <div class="actions-row">
        <button class="btn btn-primary" id="btn-smart-import">⚡ Умный импорт</button>
        <button class="btn" id="btn-add-sub">+ Вручную</button>
        <button class="btn btn-ghost" id="btn-export-ics">📅 .ics</button>
      </div>
    </div>

    <div class="segmented">
      <button class="seg-btn ${subsView === 'list' ? 'active' : ''}" data-sview="list">Список</button>
      <button class="seg-btn ${subsView === 'calendar' ? 'active' : ''}" data-sview="calendar">Календарь</button>
      <button class="seg-btn ${subsView === 'analytics' ? 'active' : ''}" data-sview="analytics">Аналитика</button>
    </div>

    <div id="subs-subview"></div>
  `;

  root.querySelector('#btn-add-sub').addEventListener('click', () => openSubModal());
  root.querySelector('#btn-smart-import').addEventListener('click', openSmartImportModal);
  root.querySelector('#btn-export-ics').addEventListener('click', exportIcsCalendar);
  root.querySelectorAll('[data-sview]').forEach((b) => {
    b.addEventListener('click', () => { subsView = b.dataset.sview; renderSubs(root); });
  });

  const subview = root.querySelector('#subs-subview');
  if (subsView === 'list') renderSubsList(subview);
  else if (subsView === 'calendar') renderSubsCalendar(subview);
  else renderSubsAnalytics(subview);
}

function renderSubsList(container) {
  const filters = [
    ['all', 'Все'],
    ['Подписки', 'Подписки'],
    ['ЖКХ и связь', 'ЖКХ и связь'],
    ['trial', 'Триалы'],
    ['paused', 'На паузе']
  ];

  const items = state.subscriptions.filter((item) => {
    if (subsFilter === 'all') return true;
    if (subsFilter === 'trial') return item.status === 'trial';
    if (subsFilter === 'paused') return item.status === 'paused';
    return item.category === subsFilter;
  }).sort((a, b) => daysUntil(a.nextDate) - daysUntil(b.nextDate));

  container.innerHTML = `
    <div class="chips-row">
      ${filters.map(([k, lbl]) => `<button class="chip ${subsFilter === k ? 'active' : ''}" data-filter="${k}">${lbl}</button>`).join('')}
    </div>
    <div class="list-stack">
      ${items.length ? items.map((item) => {
        const d = daysUntil(item.nextDate);
        const when = d < 0 ? `просрочено (${formatDateRu(item.nextDate)})` : d === 0 ? 'сегодня' : d === 1 ? 'завтра' : `${formatDateRu(item.nextDate)} (через ${d} дн.)`;
        const avatarClass = item.status === 'trial' ? 'trial' : item.category === 'ЖКХ и связь' ? 'utility' : '';
        const cycleLabel = item.cycle === 'yearly' ? 'год' : item.cycle === 'weekly' ? 'нед.' : 'мес.';
        return `
          <div class="item-card ${item.status === 'trial' ? 'trial' : ''} ${item.status === 'paused' ? 'paused' : ''}">
            <div class="item-left">
              <div class="item-avatar ${avatarClass}">${esc(item.name.slice(0, 1).toUpperCase())}</div>
              <div>
                <div class="item-title">
                  ${esc(item.name)}
                  ${item.status === 'trial' ? '<span class="badge badge-amber">ТРИАЛ</span>' : ''}
                  ${item.status === 'paused' ? '<span class="badge badge-purple">ПАУЗА</span>' : ''}
                </div>
                <div class="item-meta">${esc(item.category)} · ${when}${item.card ? ` · ${esc(item.card)}` : ''}</div>
              </div>
            </div>
            <div class="item-right">
              <div class="price-col">
                <div class="price-main">${formatMoney(item.amount)}</div>
                <div class="price-sub">/ ${cycleLabel}</div>
              </div>
              ${item.status === 'trial' ? `
                <button class="btn btn-sm btn-emerald" data-action="activate" data-id="${item.id}">В активную</button>
                <button class="btn btn-sm btn-danger" data-action="pause" data-id="${item.id}">Отменил</button>
              ` : item.status === 'active' ? `
                <button class="btn btn-sm btn-emerald" data-action="paid" data-id="${item.id}">✓ Оплачено</button>
              ` : `
                <button class="btn btn-sm" data-action="activate" data-id="${item.id}">Возобновить</button>
              `}
              ${item.cancelUrl ? `<a class="btn btn-sm btn-ghost" href="${esc(item.cancelUrl)}" target="_blank" rel="noopener">↗</a>` : ''}
              <button class="icon-btn" data-action="edit" data-id="${item.id}" title="Редактировать">✎</button>
              <button class="icon-btn" data-action="delete" data-id="${item.id}" title="Удалить">🗑</button>
            </div>
          </div>
        `;
      }).join('') : '<div class="glass-card panel muted">В этой категории пока нет платежей. Нажмите «⚡ Умный импорт» или «+ Вручную».</div>'}
    </div>
  `;

  container.querySelectorAll('[data-filter]').forEach((b) => {
    b.addEventListener('click', () => { subsFilter = b.dataset.filter; renderSubsList(container); });
  });

  container.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const sub = state.subscriptions.find((x) => x.id === id);
      if (!sub) return;

      if (action === 'paid') {
        sub.nextDate = advanceDate(sub.nextDate, sub.cycle);
        toast(`Оплачено! Следующая дата: ${formatDateRu(sub.nextDate)}`);
      } else if (action === 'activate') {
        sub.status = 'active';
        toast(`${sub.name} переведена в активные`);
      } else if (action === 'pause') {
        sub.status = 'paused';
        toast(`${sub.name} поставлена на паузу / отменена`);
      } else if (action === 'edit') {
        openSubModal(sub);
        return;
      } else if (action === 'delete') {
        state.subscriptions = state.subscriptions.filter((x) => x.id !== id);
        toast('Платёж удалён');
      }
      persistState();
      render();
    });
  });
}

function renderSubsCalendar(container) {
  const now = new Date();
  const viewDate = new Date(now.getFullYear(), now.getMonth() + calMonthOffset, 1);
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = (viewDate.getDay() + 6) % 7; // Понедельник = 0
  const monthLabel = viewDate.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });

  const byDay = {};
  for (const s of state.subscriptions) {
    if (s.status === 'paused' || !s.nextDate) continue;
    const [sy, sm, sd] = s.nextDate.split('-').map(Number);
    const matchExact = sy === year && (sm - 1) === month;
    const matchMonthly = s.cycle === 'monthly';
    if (matchExact || matchMonthly) {
      const dayNum = Math.min(sd, daysInMonth);
      if (!byDay[dayNum]) byDay[dayNum] = [];
      byDay[dayNum].push(s);
    }
  }

  let cells = '';
  for (let i = 0; i < firstDow; i++) cells += '<div class="cal-day empty"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = calMonthOffset === 0 && d === now.getDate();
    const isSel = d === selectedCalDay;
    const dots = (byDay[d] || []).map((x) => {
      const cls = x.status === 'trial' ? 'trial' : x.category === 'ЖКХ и связь' ? 'utility' : '';
      return `<span class="cal-dot ${cls}"></span>`;
    }).join('');
    cells += `
      <div class="cal-day ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-day="${d}">
        <span class="cal-day-num">${d}</span>
        <div class="cal-dots">${dots}</div>
      </div>
    `;
  }

  const selectedItems = byDay[selectedCalDay] || [];

  container.innerHTML = `
    <div class="glass-card panel">
      <div class="panel-head">
        <button class="btn btn-sm" id="cal-prev">←</button>
        <h3 style="text-transform:capitalize">${monthLabel}</h3>
        <button class="btn btn-sm" id="cal-next">→</button>
      </div>
      <div class="cal-grid">
        ${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}
        ${cells}
      </div>
    </div>

    <div class="glass-card panel">
      <div class="panel-head">
        <h3>Списания на ${selectedCalDay}-е число</h3>
        <span class="muted">${formatMoney(selectedItems.reduce((a, b) => a + (Number(b.amount) || 0), 0))}</span>
      </div>
      <div class="list-stack">
        ${selectedItems.length ? selectedItems.map((x) => `
          <div class="item-card">
            <div>
              <div class="item-title">${esc(x.name)} ${x.status === 'trial' ? '<span class="badge badge-amber">ТРИАЛ</span>' : ''}</div>
              <div class="item-meta">${esc(x.category)}</div>
            </div>
            <strong>${formatMoney(x.amount)}</strong>
          </div>
        `).join('') : '<p class="muted">На этот день списаний нет.</p>'}
      </div>
    </div>
  `;

  container.querySelector('#cal-prev').addEventListener('click', () => { calMonthOffset--; renderSubsCalendar(container); });
  container.querySelector('#cal-next').addEventListener('click', () => { calMonthOffset++; renderSubsCalendar(container); });
  container.querySelectorAll('.cal-day[data-day]').forEach((el) => {
    el.addEventListener('click', () => { selectedCalDay = Number(el.dataset.day); renderSubsCalendar(container); });
  });
}

function renderSubsAnalytics(container) {
  const active = state.subscriptions.filter((s) => s.status === 'active' || s.status === 'trial');
  const totalMonth = active.reduce((a, s) => a + monthlyEquivalent(s), 0);
  const trialRisk = active.filter((s) => s.status === 'trial').reduce((a, s) => a + (Number(s.amount) || 0), 0);

  const byCat = {};
  for (const s of active) {
    const c = s.category || 'Другое';
    byCat[c] = (byCat[c] || 0) + monthlyEquivalent(s);
  }
  const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  container.innerHTML = `
    <div class="grid-3" style="margin-bottom:16px">
      <div class="glass-card panel" style="margin:0">
        <div class="metric-label">В месяц</div>
        <div class="metric-val" style="font-size:1.4rem">${formatMoney(totalMonth)}</div>
      </div>
      <div class="glass-card panel" style="margin:0">
        <div class="metric-label">В год</div>
        <div class="metric-val" style="font-size:1.4rem">${formatMoney(totalMonth * 12)}</div>
      </div>
      <div class="glass-card panel" style="margin:0">
        <div class="metric-label">В активных триалах</div>
        <div class="metric-val" style="font-size:1.4rem;color:var(--amber)">${formatMoney(trialRisk)}</div>
      </div>
    </div>

    <div class="glass-card panel">
      <div class="panel-head"><h3>Структура регулярных расходов (в месяц)</h3></div>
      <div class="list-stack">
        ${catEntries.length ? catEntries.map(([cat, val]) => {
          const pct = Math.round((val / Math.max(1, totalMonth)) * 100);
          return `
            <div>
              <div class="hero-goal-head">
                <span>${esc(cat)}</span>
                <span><strong>${formatMoney(val)}</strong> <span class="muted">(${pct}%)</span></span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('') : '<p class="muted">Добавьте подписки для отображения аналитики.</p>'}
      </div>
    </div>
  `;
}

function openSubModal(existing = null, prefill = null) {
  const data = existing || prefill || {
    name: '',
    category: 'Подписки',
    amount: '',
    cycle: 'monthly',
    nextDate: addDaysISO(30),
    status: 'active',
    card: '',
    cancelUrl: '',
    notes: ''
  };

  openModal(existing ? 'Редактировать платёж' : 'Новый регулярный платёж', `
    <form id="sub-form" class="stack-form">
      <label class="field">
        <span>Название сервиса или платежа</span>
        <input name="name" required value="${esc(data.name)}" placeholder="Например: Яндекс Плюс или ЖКХ" />
      </label>
      <div class="form-row">
        <label class="field">
          <span>Сумма (${esc(state.settings.currency)})</span>
          <input name="amount" type="number" step="0.01" required value="${esc(data.amount)}" placeholder="399" />
        </label>
        <label class="field">
          <span>Период</span>
          <select name="cycle">
            <option value="monthly" ${data.cycle === 'monthly' ? 'selected' : ''}>Ежемесячно</option>
            <option value="yearly" ${data.cycle === 'yearly' ? 'selected' : ''}>Раз в год</option>
            <option value="weekly" ${data.cycle === 'weekly' ? 'selected' : ''}>Раз в неделю</option>
          </select>
        </label>
      </div>
      <div class="form-row">
        <label class="field">
          <span>Категория</span>
          <select name="category">
            ${['Подписки', 'ЖКХ и связь', 'Сервисы', 'Другое'].map((c) => `<option value="${c}" ${data.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>Статус</span>
          <select name="status">
            <option value="active" ${data.status === 'active' ? 'selected' : ''}>Активная</option>
            <option value="trial" ${data.status === 'trial' ? 'selected' : ''}>Пробный период (Триал)</option>
            <option value="paused" ${data.status === 'paused' ? 'selected' : ''}>На паузе</option>
          </select>
        </label>
      </div>
      <div class="form-row">
        <label class="field">
          <span>Дата следующего списания</span>
          <input name="nextDate" type="date" required value="${esc(data.nextDate || todayISO())}" />
        </label>
        <label class="field">
          <span>Карта / счёт</span>
          <input name="card" value="${esc(data.card || '')}" placeholder="Например: Мир •• 4242" />
        </label>
      </div>
      <label class="field">
        <span>Ссылка на управление / отмену (необязательно)</span>
        <input name="cancelUrl" type="url" value="${esc(data.cancelUrl || '')}" placeholder="https://..." />
      </label>
      <label class="field">
        <span>Заметка</span>
        <input name="notes" value="${esc(data.notes || '')}" placeholder="Тариф, лицевой счёт и т.д." />
      </label>
      <button type="submit" class="btn btn-primary btn-full">${existing ? 'Сохранить изменения' : 'Добавить в хаб'}</button>
    </form>
  `, (body) => {
    body.querySelector('#sub-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const item = {
        id: existing ? existing.id : uid(),
        name: fd.get('name').trim(),
        amount: parseFloat(fd.get('amount')) || 0,
        cycle: fd.get('cycle'),
        category: fd.get('category'),
        status: fd.get('status'),
        nextDate: fd.get('nextDate'),
        card: fd.get('card').trim(),
        cancelUrl: fd.get('cancelUrl').trim(),
        notes: fd.get('notes').trim()
      };
      if (existing) {
        const idx = state.subscriptions.findIndex((x) => x.id === existing.id);
        if (idx >= 0) state.subscriptions[idx] = item;
      } else {
        state.subscriptions.push(item);
      }
      persistState();
      closeModal();
      render();
      toast(existing ? 'Платёж обновлён' : 'Платёж добавлен');
    });
  });
}

function openSmartImportModal() {
  openModal('⚡ Умный импорт платежа', `
    <div class="segmented" id="import-tabs">
      <button type="button" class="seg-btn active" data-itab="sms">SMS / Текст</button>
      <button type="button" class="seg-btn" data-itab="qr">QR-код</button>
      <button type="button" class="seg-btn" data-itab="ai">ИИ-чек (Gemini)</button>
    </div>

    <div id="itab-sms" class="stack-form">
      <p class="muted">Вставьте текст из банковского SMS, пуш-уведомления или письма — сумма, сервис и дата определятся локально.</p>
      <label class="field">
        <span>Текст уведомления</span>
        <textarea id="sms-input" rows="4" placeholder="Например: Покупка 399 ₽ YANDEX.PLUS 10.12"></textarea>
      </label>
      <button type="button" id="btn-parse-sms" class="btn btn-primary btn-full">Распознать и заполнить</button>
    </div>

    <div id="itab-qr" class="stack-form hidden">
      <p class="muted">Загрузите фото QR-кода с квитанции ЖКХ или кассового чека, либо вставьте отсканированную QR-строку.</p>
      <label class="field">
        <span>Фото / скриншот с QR-кодом</span>
        <input type="file" id="qr-file-input" accept="image/*" capture="environment" />
      </label>
      <label class="field">
        <span>Или вставьте текст QR (ST00012|... или t=...&s=...)</span>
        <textarea id="qr-text-input" rows="3" placeholder="ST00012|Name=ЕРЦ|Sum=460000..."></textarea>
      </label>
      <div id="qr-error" class="alert-box danger hidden"></div>
      <button type="button" id="btn-parse-qr" class="btn btn-primary btn-full">Разобрать QR</button>
    </div>

    <div id="itab-ai" class="stack-form hidden">
      <p class="muted">Загрузите скриншот из банка, фото бумажного чека или PDF-квитанцию — Gemini извлечёт сервис, сумму и дату.</p>
      ${!state.settings.geminiApiKey ? `
        <div class="alert-box warn">
          API-ключ Google AI Studio ещё не задан. Добавьте его в разделе <strong>Настройки</strong> (ключ хранится приватно в вашем аккаунте).
        </div>
      ` : ''}
      <label class="field">
        <span>Скриншот, фото чека или PDF</span>
        <input type="file" id="ai-file-input" accept="image/*,application/pdf" />
      </label>
      <div id="ai-error" class="alert-box danger hidden"></div>
      <button type="button" id="btn-parse-ai" class="btn btn-primary btn-full">Распознать через Gemini</button>
    </div>
  `, (body) => {
    const showPane = (name) => {
      body.querySelectorAll('[data-itab]').forEach((b) => b.classList.toggle('active', b.dataset.itab === name));
      ['sms', 'qr', 'ai'].forEach((k) => body.querySelector(`#itab-${k}`).classList.toggle('hidden', k !== name));
    };
    body.querySelectorAll('[data-itab]').forEach((b) => b.addEventListener('click', () => showPane(b.dataset.itab)));

    body.querySelector('#btn-parse-sms').addEventListener('click', () => {
      const parsed = parseSmsText(body.querySelector('#sms-input').value);
      if (!parsed) { toast('Вставьте текст уведомления'); return; }
      openSubModal(null, parsed);
    });

    body.querySelector('#btn-parse-qr').addEventListener('click', async () => {
      const errBox = body.querySelector('#qr-error');
      errBox.classList.add('hidden');
      const file = body.querySelector('#qr-file-input').files[0];
      let qrText = body.querySelector('#qr-text-input').value.trim();

      try {
        if (file) {
          qrText = await decodeQrFromImageFile(file);
        }
        if (!qrText) throw new Error('Выберите фото QR-кода или вставьте его текст.');
        const parsed = parseQrString(qrText);
        if (!parsed) throw new Error('Не удалось распознать данные в QR.');
        openSubModal(null, parsed);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    body.querySelector('#btn-parse-ai').addEventListener('click', async () => {
      const errBox = body.querySelector('#ai-error');
      errBox.classList.add('hidden');
      const btn = body.querySelector('#btn-parse-ai');
      const file = body.querySelector('#ai-file-input').files[0];
      if (!file) {
        errBox.textContent = 'Выберите изображение или PDF-файл.';
        errBox.classList.remove('hidden');
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Анализируем чек...';
      try {
        const parsed = await analyzeReceiptWithGemini(file);
        openSubModal(null, parsed);
      } catch (err) {
        if (err.message === 'NO_KEY') {
          closeModal();
          switchTab('settings');
          toast('Введите API-ключ Google AI Studio в настройках');
          return;
        }
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Распознать через Gemini';
      }
    });
  });
}

// 3. БЮДЖЕТ И ЦЕЛИ
function renderBudget(root) {
  const s = computeSummary();

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Бюджет и Цели</h2>
        <p class="muted">Доход ${formatMoney(s.totalIncome)} · Свободно ${formatMoney(s.freeBalance)}</p>
      </div>
    </div>

    <div class="grid-2">
      <!-- Доходы -->
      <div class="glass-card panel">
        <div class="panel-head">
          <h3>Доходы в месяц</h3>
          <button class="btn btn-sm btn-primary" id="btn-add-income">+ Доход</button>
        </div>
        <div class="list-stack">
          ${state.incomes.length ? state.incomes.map((inc) => `
            <div class="item-card">
              <strong>${esc(inc.name)}</strong>
              <div class="item-right">
                <span style="color:var(--emerald);font-weight:700">+ ${formatMoney(inc.amount)}</span>
                <button class="icon-btn" data-del-income="${inc.id}">🗑</button>
              </div>
            </div>
          `).join('') : '<p class="muted">Добавьте источники дохода для расчёта свободного остатка.</p>'}
        </div>
      </div>

      <!-- Лимиты / Конверты -->
      <div class="glass-card panel">
        <div class="panel-head">
          <h3>Лимиты трат</h3>
          <button class="btn btn-sm btn-primary" id="btn-add-env">+ Лимит</button>
        </div>
        <div class="list-stack">
          ${state.envelopes.length ? state.envelopes.map((env) => {
            const pct = Math.min(100, Math.round(((Number(env.spent) || 0) / Math.max(1, Number(env.limit) || 1)) * 100));
            const over = Number(env.spent) > Number(env.limit);
            return `
              <div class="item-card" style="flex-direction:column;align-items:stretch;gap:8px">
                <div class="hero-goal-head" style="margin:0">
                  <strong>${esc(env.name)} ${over ? '<span class="badge badge-coral">ПРЕВЫШЕН</span>' : ''}</strong>
                  <span>${formatMoney(env.spent)} / ${formatMoney(env.limit)}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${over ? 'coral' : ''}" style="width:${pct}%"></div>
                </div>
                <div class="actions-row" style="justify-content:flex-end">
                  <button class="btn btn-sm" data-spend-env="${env.id}">+ Трата</button>
                  <button class="btn btn-sm btn-ghost" data-reset-env="${env.id}">Сброс</button>
                  <button class="icon-btn" data-del-env="${env.id}">🗑</button>
                </div>
              </div>
            `;
          }).join('') : '<p class="muted">Создайте 3–4 базовых конверта (еда, транспорт, личное).</p>'}
        </div>
      </div>
    </div>

    <!-- Финансовые цели -->
    <div class="glass-card panel">
      <div class="panel-head">
        <h3>Накопления и цели</h3>
        <button class="btn btn-sm btn-primary" id="btn-add-goal">+ Цель</button>
      </div>
      <div class="grid-2">
        ${state.goals.length ? state.goals.map((g) => {
          const left = Math.max(0, (Number(g.target) || 0) - (Number(g.saved) || 0));
          const pct = Math.min(100, Math.round(((Number(g.saved) || 0) / Math.max(1, Number(g.target) || 1)) * 100));
          const monthsLeft = Math.max(1, Math.ceil(daysUntil(g.deadline) / 30));
          const perMonth = g.deadline ? Math.ceil(left / monthsLeft) : null;
          return `
            <div class="item-card" style="flex-direction:column;align-items:stretch;gap:10px">
              <div class="hero-goal-head" style="margin:0">
                <strong>${g.isMain ? '★ ' : ''}${esc(g.name)}</strong>
                <span style="color:var(--emerald);font-weight:700">${pct}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill emerald" style="width:${pct}%"></div>
              </div>
              <div class="item-meta">
                Накоплено ${formatMoney(g.saved)} из ${formatMoney(g.target)}
                ${perMonth && left > 0 ? `<br/>Нужно откладывать ~<strong>${formatMoney(perMonth)}/мес.</strong>` : ''}
              </div>
              <div class="actions-row" style="justify-content:space-between">
                <button class="btn btn-sm btn-emerald" data-topup-goal="${g.id}">+ Пополнить</button>
                <div class="actions-row">
                  <button class="btn btn-sm btn-ghost" data-star-goal="${g.id}" title="Показать на Главной">${g.isMain ? '★ Главная' : '☆ На главную'}</button>
                  <button class="icon-btn" data-del-goal="${g.id}">🗑</button>
                </div>
              </div>
            </div>
          `;
        }).join('') : '<p class="muted">Добавьте финансовую цель — главная цель (★) появится на Главной карточке.</p>'}
      </div>
    </div>
  `;

  root.querySelector('#btn-add-income').addEventListener('click', () => {
    openModal('Новый доход', `
      <form id="inc-form" class="stack-form">
        <label class="field"><span>Источник</span><input name="name" required placeholder="Зарплата / Фриланс" /></label>
        <label class="field"><span>Сумма в месяц</span><input name="amount" type="number" required placeholder="75000" /></label>
        <button type="submit" class="btn btn-primary btn-full">Добавить</button>
      </form>
    `, (b) => b.querySelector('#inc-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.incomes.push({ id: uid(), name: fd.get('name').trim(), amount: parseFloat(fd.get('amount')) || 0 });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-env').addEventListener('click', () => {
    openModal('Новый лимит трат', `
      <form id="env-form" class="stack-form">
        <label class="field"><span>Категория</span><input name="name" required placeholder="Продукты, транспорт..." /></label>
        <label class="field"><span>Лимит на месяц</span><input name="limit" type="number" required placeholder="15000" /></label>
        <button type="submit" class="btn btn-primary btn-full">Создать</button>
      </form>
    `, (b) => b.querySelector('#env-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.envelopes.push({ id: uid(), name: fd.get('name').trim(), limit: parseFloat(fd.get('limit')) || 0, spent: 0 });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-goal').addEventListener('click', () => {
    openModal('Новая финансовая цель', `
      <form id="goal-form" class="stack-form">
        <label class="field"><span>Название цели</span><input name="name" required placeholder="Финансовая подушка" /></label>
        <div class="form-row">
          <label class="field"><span>Уже накоплено</span><input name="saved" type="number" value="0" /></label>
          <label class="field"><span>Целевая сумма</span><input name="target" type="number" required placeholder="150000" /></label>
        </div>
        <label class="field"><span>Желаемая дата (необязательно)</span><input name="deadline" type="date" /></label>
        <button type="submit" class="btn btn-primary btn-full">Создать цель</button>
      </form>
    `, (b) => b.querySelector('#goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.goals.push({
        id: uid(),
        name: fd.get('name').trim(),
        saved: parseFloat(fd.get('saved')) || 0,
        target: parseFloat(fd.get('target')) || 1,
        deadline: fd.get('deadline') || '',
        isMain: state.goals.length === 0
      });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelectorAll('[data-del-income]').forEach((b) => b.addEventListener('click', () => {
    state.incomes = state.incomes.filter((x) => x.id !== b.dataset.delIncome);
    persistState(); render();
  }));

  root.querySelectorAll('[data-spend-env]').forEach((b) => b.addEventListener('click', () => {
    const env = state.envelopes.find((x) => x.id === b.dataset.spendEnv);
    if (!env) return;
    openModal(`Добавить трату — ${env.name}`, `
      <form id="sp-form" class="stack-form">
        <label class="field"><span>Сумма траты</span><input name="val" type="number" required autofocus placeholder="500" /></label>
        <button type="submit" class="btn btn-primary btn-full">Прибавить</button>
      </form>
    `, (body) => body.querySelector('#sp-form').addEventListener('submit', (e) => {
      e.preventDefault();
      env.spent = (Number(env.spent) || 0) + (parseFloat(new FormData(e.target).get('val')) || 0);
      persistState(); closeModal(); render();
    }));
  }));

  root.querySelectorAll('[data-reset-env]').forEach((b) => b.addEventListener('click', () => {
    const env = state.envelopes.find((x) => x.id === b.dataset.resetEnv);
    if (env) { env.spent = 0; persistState(); render(); toast('Счётчик сброшен'); }
  }));

  root.querySelectorAll('[data-del-env]').forEach((b) => b.addEventListener('click', () => {
    state.envelopes = state.envelopes.filter((x) => x.id !== b.dataset.delEnv);
    persistState(); render();
  }));

  root.querySelectorAll('[data-topup-goal]').forEach((b) => b.addEventListener('click', () => {
    const g = state.goals.find((x) => x.id === b.dataset.topupGoal);
    if (!g) return;
    openModal(`Пополнить — ${g.name}`, `
      <form id="tu-form" class="stack-form">
        <label class="field"><span>Сумма пополнения</span><input name="val" type="number" required autofocus placeholder="5000" /></label>
        <button type="submit" class="btn btn-primary btn-full">Пополнить</button>
      </form>
    `, (body) => body.querySelector('#tu-form').addEventListener('submit', (e) => {
      e.preventDefault();
      g.saved = (Number(g.saved) || 0) + (parseFloat(new FormData(e.target).get('val')) || 0);
      persistState(); closeModal(); render();
    }));
  }));

  root.querySelectorAll('[data-star-goal]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.starGoal;
    state.goals.forEach((g) => { g.isMain = g.id === id; });
    persistState(); render(); toast('Главная цель обновлена');
  }));

  root.querySelectorAll('[data-del-goal]').forEach((b) => b.addEventListener('click', () => {
    state.goals = state.goals.filter((x) => x.id !== b.dataset.delGoal);
    persistState(); render();
  }));
}

// 4. ПРОСТРАНСТВО (Привычки, Задачи, Ссылки, Аккаунты, Заметки)
function renderSpace(root) {
  const today = todayISO();
  const filteredNotes = state.notes.filter((n) => {
    const q = noteSearch.toLowerCase();
    return !q || (n.title || '').toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q);
  });

  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Пространство</h2>
        <p class="muted">Ежедневные привычки, фокус, быстрые ссылки, аккаунты и заметки</p>
      </div>
    </div>

    <div class="grid-2">
      <!-- Привычки -->
      <div class="glass-card panel">
        <div class="panel-head">
          <h3>Привычки на сегодня</h3>
          <button class="btn btn-sm btn-primary" id="btn-add-habit">+ Привычка</button>
        </div>
        <div class="list-stack">
          ${state.habits.length ? state.habits.map((h) => {
            const done = h.lastDone === today;
            return `
              <div class="habit-row">
                <div class="habit-check" data-toggle-habit="${h.id}">
                  <span class="check-circle ${done ? 'done' : ''}">${done ? '✓' : ''}</span>
                  <span style="${done ? 'text-decoration:line-through;opacity:0.65' : ''}">${esc(h.name)}</span>
                </div>
                <div class="item-right">
                  <span class="badge badge-amber">🔥 ${h.streak || 0}</span>
                  <button class="icon-btn" data-del-habit="${h.id}">🗑</button>
                </div>
              </div>
            `;
          }).join('') : '<p class="muted">Добавьте 3–5 ежедневных привычек.</p>'}
        </div>
      </div>

      <!-- Задачи фокуса -->
      <div class="glass-card panel">
        <div class="panel-head">
          <h3>Задачи фокуса</h3>
          <button class="btn btn-sm btn-primary" id="btn-add-task">+ Задача</button>
        </div>
        <div class="list-stack">
          ${state.tasks.length ? state.tasks.map((t) => `
            <div class="habit-row">
              <div class="habit-check" data-toggle-task="${t.id}">
                <span class="check-circle ${t.done ? 'done' : ''}">${t.done ? '✓' : ''}</span>
                <span style="${t.done ? 'text-decoration:line-through;opacity:0.65' : ''}">${esc(t.text)}</span>
              </div>
              <button class="icon-btn" data-del-task="${t.id}">🗑</button>
            </div>
          `).join('') : '<p class="muted">Список задач пуст.</p>'}
        </div>
      </div>
    </div>

    <!-- Быстрые ссылки -->
    <div class="glass-card panel">
      <div class="panel-head">
        <h3>Быстрые ссылки</h3>
        <button class="btn btn-sm btn-primary" id="btn-add-link">+ Ссылка</button>
      </div>
      <div class="grid-3">
        ${state.links.length ? state.links.map((l) => `
          <div class="link-tile">
            <a href="${esc(l.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">
              <strong>${esc(l.title)} ↗</strong>
              <div class="item-meta">${esc(l.note || l.url)}</div>
            </a>
            <button class="icon-btn" data-del-link="${l.id}" style="position:absolute;top:10px;right:10px">✕</button>
          </div>
        `).join('') : '<p class="muted">Добавьте частые сайты и личные кабинеты.</p>'}
      </div>
    </div>

    <!-- Аккаунты (без паролей) -->
    <div class="glass-card panel">
      <div class="panel-head">
        <h3>Каталог аккаунтов</h3>
        <button class="btn btn-sm btn-primary" id="btn-add-acc">+ Аккаунт</button>
      </div>
      <div class="alert-box info" style="margin-bottom:12px">
        Для безопасности храните здесь только логин, тариф и привязанную карту — пароли держите в менеджере паролей.
      </div>
      <div class="list-stack">
        ${state.accounts.length ? state.accounts.map((a) => `
          <div class="item-card">
            <div>
              <div class="item-title">${esc(a.service)} <span class="badge badge-purple">${esc(a.plan || 'Базовый')}</span></div>
              <div class="item-meta">${esc(a.login)}${a.card ? ` · ${esc(a.card)}` : ''}</div>
            </div>
            <div class="item-right">
              ${a.url ? `<a class="btn btn-sm" href="${esc(a.url)}" target="_blank" rel="noopener">Открыть ↗</a>` : ''}
              <button class="icon-btn" data-del-acc="${a.id}">🗑</button>
            </div>
          </div>
        `).join('') : '<p class="muted">Список аккаунтов пуст.</p>'}
      </div>
    </div>

    <!-- Заметки -->
    <div class="glass-card panel">
      <div class="panel-head">
        <h3>Заметки</h3>
        <button class="btn btn-sm btn-primary" id="btn-add-note">+ Заметка</button>
      </div>
      <label class="field" style="margin-bottom:12px">
        <input type="search" id="note-search-input" value="${esc(noteSearch)}" placeholder="Поиск по заметкам..." />
      </label>
      <div class="grid-2">
        ${filteredNotes.length ? filteredNotes.map((n) => `
          <div class="item-card" style="flex-direction:column;align-items:stretch">
            <div class="panel-head" style="margin:0">
              <strong>${esc(n.title)}</strong>
              <button class="icon-btn" data-del-note="${n.id}">🗑</button>
            </div>
            <p class="muted" style="white-space:pre-wrap;color:var(--text);opacity:0.85">${esc(n.body)}</p>
          </div>
        `).join('') : '<p class="muted">Заметок не найдено.</p>'}
      </div>
    </div>
  `;

  root.querySelector('#note-search-input').addEventListener('input', (e) => {
    noteSearch = e.target.value;
    renderSpace(root);
    const inp = root.querySelector('#note-search-input');
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  });

  root.querySelectorAll('[data-toggle-habit]').forEach((el) => el.addEventListener('click', () => {
    const h = state.habits.find((x) => x.id === el.dataset.toggleHabit);
    if (!h) return;
    if (h.lastDone === today) {
      h.lastDone = '';
      h.streak = Math.max(0, (h.streak || 1) - 1);
    } else {
      h.lastDone = today;
      h.streak = (h.streak || 0) + 1;
    }
    persistState(); render();
  }));

  root.querySelectorAll('[data-del-habit]').forEach((b) => b.addEventListener('click', () => {
    state.habits = state.habits.filter((x) => x.id !== b.dataset.delHabit);
    persistState(); render();
  }));

  root.querySelectorAll('[data-toggle-task]').forEach((el) => el.addEventListener('click', () => {
    const t = state.tasks.find((x) => x.id === el.dataset.toggleTask);
    if (t) { t.done = !t.done; persistState(); render(); }
  }));

  root.querySelectorAll('[data-del-task]').forEach((b) => b.addEventListener('click', () => {
    state.tasks = state.tasks.filter((x) => x.id !== b.dataset.delTask);
    persistState(); render();
  }));

  root.querySelector('#btn-add-habit').addEventListener('click', () => {
    openModal('Новая привычка', `
      <form id="hf" class="stack-form">
        <label class="field"><span>Название</span><input name="name" required placeholder="Например: Читать 20 минут" /></label>
        <button class="btn btn-primary btn-full">Добавить</button>
      </form>
    `, (b) => b.querySelector('#hf').addEventListener('submit', (e) => {
      e.preventDefault();
      state.habits.push({ id: uid(), name: new FormData(e.target).get('name').trim(), streak: 0, lastDone: '' });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-task').addEventListener('click', () => {
    openModal('Новая задача', `
      <form id="tf" class="stack-form">
        <label class="field"><span>Задача</span><input name="text" required placeholder="Что важно сделать сегодня?" /></label>
        <button class="btn btn-primary btn-full">Добавить</button>
      </form>
    `, (b) => b.querySelector('#tf').addEventListener('submit', (e) => {
      e.preventDefault();
      state.tasks.push({ id: uid(), text: new FormData(e.target).get('text').trim(), done: false });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-link').addEventListener('click', () => {
    openModal('Быстрая ссылка', `
      <form id="lf" class="stack-form">
        <label class="field"><span>Название</span><input name="title" required placeholder="Личный кабинет ЖКХ" /></label>
        <label class="field"><span>URL</span><input name="url" type="url" required placeholder="https://..." /></label>
        <label class="field"><span>Описание</span><input name="note" placeholder="Короткая пометка" /></label>
        <button class="btn btn-primary btn-full">Сохранить</button>
      </form>
    `, (b) => b.querySelector('#lf').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.links.push({ id: uid(), title: fd.get('title').trim(), url: fd.get('url').trim(), note: fd.get('note').trim() });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-acc').addEventListener('click', () => {
    openModal('Добавить аккаунт', `
      <form id="af" class="stack-form">
        <label class="field"><span>Сервис</span><input name="service" required placeholder="Google / Steam / Банк" /></label>
        <label class="field"><span>Логин или почта</span><input name="login" required placeholder="mail@example.com" /></label>
        <div class="form-row">
          <label class="field"><span>Тариф</span><input name="plan" placeholder="Pro / Free" /></label>
          <label class="field"><span>Привязанная карта</span><input name="card" placeholder="•• 1234" /></label>
        </div>
        <label class="field"><span>Ссылка на кабинет</span><input name="url" type="url" placeholder="https://..." /></label>
        <button class="btn btn-primary btn-full">Сохранить</button>
      </form>
    `, (b) => b.querySelector('#af').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.accounts.push({
        id: uid(),
        service: fd.get('service').trim(),
        login: fd.get('login').trim(),
        plan: fd.get('plan').trim(),
        card: fd.get('card').trim(),
        url: fd.get('url').trim()
      });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelector('#btn-add-note').addEventListener('click', () => {
    openModal('Новая заметка', `
      <form id="nf" class="stack-form">
        <label class="field"><span>Заголовок</span><input name="title" required placeholder="Идея или памятка" /></label>
        <label class="field"><span>Текст</span><textarea name="body" rows="5" required placeholder="Текст заметки..."></textarea></label>
        <button class="btn btn-primary btn-full">Сохранить</button>
      </form>
    `, (b) => b.querySelector('#nf').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.notes.unshift({ id: uid(), title: fd.get('title').trim(), body: fd.get('body').trim(), updatedAt: Date.now() });
      persistState(); closeModal(); render();
    }));
  });

  root.querySelectorAll('[data-del-link]').forEach((b) => b.addEventListener('click', () => {
    state.links = state.links.filter((x) => x.id !== b.dataset.delLink); persistState(); render();
  }));
  root.querySelectorAll('[data-del-acc]').forEach((b) => b.addEventListener('click', () => {
    state.accounts = state.accounts.filter((x) => x.id !== b.dataset.delAcc); persistState(); render();
  }));
  root.querySelectorAll('[data-del-note]').forEach((b) => b.addEventListener('click', () => {
    state.notes = state.notes.filter((x) => x.id !== b.dataset.delNote); persistState(); render();
  }));
}

// 5. НАСТРОЙКИ
function renderSettings(root) {
  const s = state.settings;
  root.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Настройки</h2>
        <p class="muted">Аккаунт, синхронизация, ИИ-парсер чеков и оформление</p>
      </div>
    </div>

    <div class="grid-2">
      <!-- Облако и аккаунт -->
      <div class="glass-card panel">
        <div class="panel-head"><h3>Аккаунт и облако</h3></div>
        <div class="stack-form">
          <p class="muted">
            ${currentUser
              ? `Вы вошли как <strong style="color:var(--text)">${esc(currentUser.email)}</strong>. Все изменения автоматически синхронизируются через Firebase.`
              : 'Вы в локальном режиме. Войдите в аккаунт для синхронизации между ПК и Android.'}
          </p>
          <div class="actions-row">
            ${currentUser ? `
              <button class="btn btn-primary" id="btn-force-sync">↻ Синхронизировать</button>
              <button class="btn btn-danger" id="btn-logout">Выйти</button>
            ` : `
              <button class="btn btn-primary" id="btn-go-login">Войти в облако</button>
            `}
          </div>
        </div>
      </div>

      <!-- Оформление -->
      <div class="glass-card panel">
        <div class="panel-head"><h3>Интерфейс и напоминания</h3></div>
        <div class="stack-form">
          <div class="form-row">
            <label class="field">
              <span>Валюта</span>
              <select id="set-currency">
                ${['₽', '$', '€', '₸'].map((c) => `<option value="${c}" ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </label>
            <label class="field">
              <span>Предупреждать за (дней)</span>
              <input id="set-alert-days" type="number" min="1" max="30" value="${Number(s.alertDays) || 3}" />
            </label>
          </div>
          <div class="field">
            <span>Неоновый акцент</span>
            <div class="swatches">
              <button type="button" class="swatch ${s.accent === 'purple' ? 'active' : ''}" data-acc="purple" style="background:linear-gradient(135deg,#a855f7,#22d3ee)"></button>
              <button type="button" class="swatch ${s.accent === 'cyan' ? 'active' : ''}" data-acc="cyan" style="background:linear-gradient(135deg,#22d3ee,#6366f1)"></button>
              <button type="button" class="swatch ${s.accent === 'rose' ? 'active' : ''}" data-acc="rose" style="background:linear-gradient(135deg,#f43f5e,#a855f7)"></button>
              <button type="button" class="swatch ${s.accent === 'emerald' ? 'active' : ''}" data-acc="emerald" style="background:linear-gradient(135deg,#10b981,#22d3ee)"></button>
            </div>
          </div>
        </div>
      </div>

      <!-- Gemini API Key -->
      <div class="glass-card panel">
        <div class="panel-head"><h3>ИИ-разбор чеков (Google AI Studio)</h3></div>
        <form id="ai-settings-form" class="stack-form">
          <p class="muted">Ключ хранится только внутри вашего закрытого аккаунта Firebase и никогда не попадает в публичный код.</p>
          <label class="field">
            <span>API-ключ Gemini</span>
            <input type="password" id="set-gemini-key" value="${esc(s.geminiApiKey || '')}" placeholder="AIza..." autocomplete="off" />
          </label>
          <label class="field">
            <span>Модель</span>
            <select id="set-gemini-model">
              <option value="gemini-2.5-flash" ${s.geminiModel === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash (быстрая, рекомендуемая)</option>
              <option value="gemini-2.5-pro" ${s.geminiModel === 'gemini-2.5-pro' ? 'selected' : ''}>gemini-2.5-pro</option>
            </select>
          </label>
          <button type="submit" class="btn btn-primary">Сохранить настройки ИИ</button>
        </form>
      </div>

      <!-- Резервные копии и версия -->
      <div class="glass-card panel">
        <div class="panel-head"><h3>Данные и обновления</h3></div>
        <div class="stack-form">
          <div class="actions-row">
            <button class="btn" id="btn-export-json">⬇ Экспорт JSON</button>
            <label class="btn" style="cursor:pointer">
              ⬆ Импорт JSON
              <input type="file" id="import-json-input" accept="application/json" hidden />
            </label>
            <button class="btn" id="btn-load-demo">Демо-данные</button>
            <button class="btn btn-danger" id="btn-reset-all">Очистить всё</button>
          </div>
          <div class="item-meta" style="padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <span>NeonHub v${APP_VERSION} · ${getPlatformLabel()}</span>
            <button class="btn btn-sm" id="btn-check-update">Проверить обновления</button>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#set-currency').addEventListener('change', (e) => {
    state.settings.currency = e.target.value; persistState(); render();
  });
  root.querySelector('#set-alert-days').addEventListener('change', (e) => {
    state.settings.alertDays = Math.max(1, Math.min(30, Number(e.target.value) || 3));
    persistState(); toast('Порог напоминаний сохранён');
  });
  root.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', () => {
    state.settings.accent = b.dataset.acc; persistState(); render();
  }));

  root.querySelector('#ai-settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.settings.geminiApiKey = root.querySelector('#set-gemini-key').value.trim();
    state.settings.geminiModel = root.querySelector('#set-gemini-model').value;
    persistState(true);
    toast('Настройки ИИ сохранены');
  });

  root.querySelector('#btn-force-sync')?.addEventListener('click', () => {
    persistState(true);
    toast('Отправлено в облако');
  });

  root.querySelector('#btn-logout')?.addEventListener('click', async () => {
    if (unsubscribeFirestore) { unsubscribeFirestore(); unsubscribeFirestore = null; }
    await signOut(auth);
    currentUser = null;
    isLocalMode = false;
    showAuthScreen();
  });

  root.querySelector('#btn-go-login')?.addEventListener('click', () => {
    isLocalMode = false;
    showAuthScreen();
  });

  root.querySelector('#btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `neonhub-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  root.querySelector('#import-json-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      state = normalizeState(parsed);
      persistState(true);
      render();
      toast('Данные успешно импортированы');
    } catch {
      toast('Ошибка чтения JSON-файла');
    }
  });

  root.querySelector('#btn-load-demo').addEventListener('click', () => {
    const key = state.settings.geminiApiKey;
    state = createDemoState();
    state.settings.geminiApiKey = key;
    persistState(true);
    render();
    toast('Загружены демо-данные');
  });

  root.querySelector('#btn-reset-all').addEventListener('click', () => {
    if (!confirm('Удалить все данные из хаба?')) return;
    const key = state.settings.geminiApiKey;
    state = createEmptyState();
    state.settings.geminiApiKey = key;
    persistState(true);
    render();
    toast('Все данные очищены');
  });

  root.querySelector('#btn-check-update').addEventListener('click', async () => {
    toast('Проверяем GitHub Releases...');
    const upd = await checkAppUpdate(true);
    if (!upd) {
      toast('Не удалось проверить обновления (проверьте интернет или релизы).');
    } else if (upd.upToDate) {
      toast(`Установлена актуальная версия v${upd.version}`);
    } else {
      showUpdateBanner(upd);
      toast(`Доступна версия v${upd.version}!`);
    }
  });
}

// ----------------- Auth & Bootstrapping -----------------
function showAuthScreen() {
  document.getElementById('splash-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

function showAppShell() {
  document.getElementById('splash-screen').classList.add('hidden');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  applyAccent();
  render();
}

function showUpdateBanner(info) {
  const banner = document.getElementById('update-banner');
  document.getElementById('update-banner-text').textContent = `Доступна новая версия NeonHub v${info.version}`;
  document.getElementById('update-download-link').href = info.url;
  banner.classList.remove('hidden');
}

function initUIListeners() {
  document.querySelectorAll('.nav-btn, .dock-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('brand-home-btn').addEventListener('click', () => switchTab('home'));
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
  document.getElementById('update-dismiss-btn').addEventListener('click', () => {
    document.getElementById('update-banner').classList.add('hidden');
  });

  // Auth form logic
  let authMode = 'login';
  const errBox = document.getElementById('auth-error');
  const submitBtn = document.getElementById('auth-submit-btn');

  document.querySelectorAll('#auth-mode-tabs .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      authMode = btn.dataset.mode;
      document.querySelectorAll('#auth-mode-tabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      submitBtn.textContent = authMode === 'login' ? 'Войти в хаб' : 'Создать аккаунт';
      errBox.classList.add('hidden');
    });
  });

  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.classList.add('hidden');
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    submitBtn.disabled = true;

    try {
      if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      errBox.textContent = mapAuthError(err.code);
      errBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById('local-mode-btn').addEventListener('click', () => {
    isLocalMode = true;
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    state = saved ? normalizeState(JSON.parse(saved)) : createDemoState();
    setSyncStatus('local', 'Локально');
    showAppShell();
  });
}

function bootstrap() {
  initUIListeners();

  onAuthStateChanged(auth, (user) => {
    if (unsubscribeFirestore) {
      unsubscribeFirestore();
      unsubscribeFirestore = null;
    }

    if (!user) {
      currentUser = null;
      if (!isLocalMode) showAuthScreen();
      return;
    }

    currentUser = user;
    isLocalMode = false;
    setSyncStatus('syncing', 'Загрузка...');

    let firstLoad = true;
    unsubscribeFirestore = subscribeToHubData(
      user.uid,
      (cloudData) => {
        if (cloudData) {
          state = normalizeState(cloudData);
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
        } else if (firstLoad) {
          const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
          state = cached ? normalizeState(JSON.parse(cached)) : createDemoState();
          saveHubData(user.uid, state).catch(() => {});
        }
        firstLoad = false;
        setSyncStatus('', 'Синхр.');
        showAppShell();
      },
      (err) => {
        console.error(err);
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) state = normalizeState(JSON.parse(cached));
        setSyncStatus('error', 'Офлайн');
        showAppShell();
      }
    );
  });

  // Автопроверка обновлений для Android
  checkAppUpdate(false).then((upd) => {
    if (upd && !upd.upToDate) showUpdateBanner(upd);
  });
}

bootstrap();
