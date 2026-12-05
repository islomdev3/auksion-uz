export function formatUZS(amount) {
  return new Intl.NumberFormat('ru-RU').format(amount) + " so'm";
}

export function formatPrice(amount) {
  return new Intl.NumberFormat('ru-RU').format(amount);
}

// Rus va ingliz tillarida birlik/ko'plik shakli raqamga bog'liq.
export function formatBidCount(count, lang = 'uz') {
  const n = Number(count) || 0;
  if (lang === 'ru') {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return `${n} ставка`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} ставки`;
    return `${n} ставок`;
  }
  if (lang === 'en') return `${n} ${n === 1 ? 'bid' : 'bids'}`;
  return `${n} stavka`;
}

export function formatImageCount(count, lang = 'uz') {
  const n = Number(count) || 0;
  if (lang === 'ru') {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word = mod10 === 1 && mod100 !== 11
      ? 'изображение'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'изображения'
        : 'изображений';
    return `${n} ${word}`;
  }
  if (lang === 'en') return `${n} ${n === 1 ? 'photo' : 'photos'}`;
  return `${n} rasm`;
}

export function formatReviewCount(count, lang = 'uz') {
  const n = Number(count) || 0;
  if (lang === 'ru') {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word = mod10 === 1 && mod100 !== 11
      ? 'отзыв'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'отзыва'
        : 'отзывов';
    return `${n} ${word}`;
  }
  if (lang === 'en') return `${n} ${n === 1 ? 'review' : 'reviews'}`;
  return `${n} sharh`;
}

export function formatDateTime(date) {
  const d = new Date(date);
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const MONTHS = {
  uz: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktyabr', 'Noyabr', 'Dekabr'],
  ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  ruGenitive: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

// "Oktyabr 2026" — oy va yil, vaqtsiz.
export function formatMonthYear(date, lang = 'uz') {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const months = MONTHS[lang] || MONTHS.uz;
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
}

// "Oktyabr 2026 dan beri" — profilda a'zolik sanasi uchun.
export function formatMemberSince(date, lang = 'uz') {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const months = MONTHS[lang] || MONTHS.uz;
  const month = lang === 'ru' ? MONTHS.ruGenitive[d.getMonth()] : months[d.getMonth()];
  if (lang === 'en') return `Since ${month} ${d.getFullYear()}`;
  if (lang === 'ru') return `с ${month} ${d.getFullYear()}`;
  return `${month} ${d.getFullYear()} dan beri`;
}

export function timeLeft(endTime, nowMs = Date.now()) {
  const end = new Date(endTime).getTime();
  const now = nowMs;
  const diff = end - now;

  if (diff <= 0) {
    return { ended: true, days: 0, hours: 0, minutes: 0, seconds: 0, text: '00:00:00' };
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  parts.push(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);

  return { ended: false, days, hours, minutes, seconds, text: parts.join(' ') };
}

export function getConditionLabel(condition, lang) {
  const labels = {
    new: { uz: 'Yangi', ru: 'Новый', en: 'New' },
    used: { uz: 'Ishlatilgan', ru: 'Б/у', en: 'Used' },
    repair: { uz: "Ta'mirtalab", ru: 'Требует ремонта', en: 'Needs repair' },
  };
  return labels[condition]?.[lang] || condition;
}

export function getStatusLabel(status, lang) {
  const labels = {
    active: { uz: 'Faol', ru: 'Активен', en: 'Active' },
    sold: { uz: 'Sotildi', ru: 'Продано', en: 'Sold' },
    unsold: { uz: 'Sotilmadi', ru: 'Не продано', en: 'Not sold' },
    cancelled: { uz: 'Bekor qilingan', ru: 'Отменён', en: 'Cancelled' },
  };
  return labels[status]?.[lang] || status;
}

export function getCategoryName(category, lang) {
  if (lang === 'en') return category.name_en || category.name_uz;
  if (lang === 'ru') return category.name_ru;
  return category.name_uz;
}

export const FUEL_OPTIONS = ['petrol', 'diesel', 'gas', 'electric', 'hybrid'];
export const TRANSMISSION_OPTIONS = ['automatic', 'manual', 'variator', 'robot'];

export function getFuelLabel(code, lang) {
  const labels = {
    petrol: { uz: 'Benzin', ru: 'Бензин', en: 'Petrol' },
    diesel: { uz: 'Dizel', ru: 'Дизель', en: 'Diesel' },
    gas: { uz: 'Gaz', ru: 'Газ', en: 'Gas' },
    electric: { uz: 'Elektr', ru: 'Электро', en: 'Electric' },
    hybrid: { uz: 'Gibrid', ru: 'Гибрид', en: 'Hybrid' },
  };
  return labels[code]?.[lang] || code;
}

export function getTransmissionLabel(code, lang) {
  const labels = {
    automatic: { uz: 'Avtomat', ru: 'Автомат', en: 'Automatic' },
    manual: { uz: 'Mexanika', ru: 'Механика', en: 'Manual' },
    variator: { uz: 'Variator', ru: 'Вариатор', en: 'CVT' },
    robot: { uz: 'Robot', ru: 'Робот', en: 'Robotized' },
  };
  return labels[code]?.[lang] || code;
}

// Javob tezligi uchun: daqiqalarni o'qishga qulay matnga aylantiradi.
export function formatDuration(minutes, lang) {
  if (!Number.isFinite(minutes) || minutes < 0) return '';
  if (minutes < 60) {
    const m = Math.max(1, Math.round(minutes));
    if (lang === 'en') return `${m} min`;
    if (lang === 'ru') return `${m} мин`;
    return `${m} daqiqa`;
  }
  if (minutes < 60 * 24) {
    const h = Math.round(minutes / 60);
    if (lang === 'en') return `${h} h`;
    if (lang === 'ru') return `${h} ч`;
    return `${h} soat`;
  }
  const d = Math.round(minutes / (60 * 24));
  if (lang === 'en') return `${d} d`;
  if (lang === 'ru') return `${d} дн`;
  return `${d} kun`;
}
