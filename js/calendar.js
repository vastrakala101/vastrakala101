// AD and Bikram Sambat (BS) dates. Everything is stored as AD "yyyy-mm-dd"; BS is worked out from it.

// Days in each BS month, Baisakh to Chaitra. BS month lengths follow no formula, so they must be listed.
// When an official calendar differs from a line below, correct that line.
const FIRST_YEAR = 2070; // 1 Baisakh 2070 = 14 April 2013
const EPOCH = Date.UTC(2013, 3, 14);
const YEARS = [
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], // 2070
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2071
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], // 2072
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], // 2073
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2074
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2075
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2076
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2077
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2078
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2079
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2081
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2082
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2083
  // Published tables disagree from here on: check against the official calendar each new year.
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 2084
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2086
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], // 2087
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2088
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2089
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2090
];
export const BS_MONTHS = ['Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Asoj', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
export const BS_YEARS = YEARS.map((_, i) => FIRST_YEAR + i);

const pad = n => String(n).padStart(2, '0');
const parts = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m && m.slice(1).map(Number);
};

export const bsMonthDays = (y, m) => YEARS[y - FIRST_YEAR]?.[m - 1] ?? 32;

/** AD "yyyy-mm-dd" to { y, m, d } in BS, or null outside 2070-2090 BS. */
export function toBs(iso) {
  const p = parts(iso);
  if (!p) return null;
  let left = Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - EPOCH) / 864e5);
  if (left < 0) return null;
  for (let i = 0; i < YEARS.length; i++) {
    for (let m = 0; m < 12; m++) {
      if (left < YEARS[i][m]) return { y: FIRST_YEAR + i, m: m + 1, d: left + 1 };
      left -= YEARS[i][m];
    }
  }
  return null;
}

/** BS year, month, day to AD "yyyy-mm-dd", or '' if there is no such day. */
export function toAd(y, m, d) {
  const at = y - FIRST_YEAR;
  if (!YEARS[at] || !(m >= 1 && m <= 12) || !(d >= 1 && d <= YEARS[at][m - 1])) return '';
  let days = d - 1;
  for (let i = 0; i < at; i++) days += YEARS[i].reduce((a, b) => a + b);
  for (let i = 0; i < m - 1; i++) days += YEARS[at][i];
  return new Date(EPOCH + days * 864e5).toISOString().slice(0, 10);
}

export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());

/** "yyyy-mm" in the chosen calendar. */
export function monthOf(iso, cal = 'AD') {
  if (cal === 'AD') return String(iso || '').slice(0, 7);
  const b = toBs(iso);
  return b ? `${b.y}-${pad(b.m)}` : '';
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const at = y * 12 + m - 1 + n;
  return `${Math.floor(at / 12)}-${pad(at % 12 + 1)}`;
}

export function monthName(ym, style = 'long', cal = 'AD') {
  const [y, m] = ym.split('-').map(Number);
  if (cal === 'BS') return style === 'long' ? `${BS_MONTHS[m - 1]} ${y}` : BS_MONTHS[m - 1].slice(0, 3);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' });
}

/** First and last AD day of a month in the chosen calendar. */
function monthEnds(ym, cal) {
  const [y, m] = ym.split('-').map(Number);
  return cal === 'BS'
    ? [toAd(y, m, 1), toAd(y, m, bsMonthDays(y, m))]
    : [`${ym}-01`, isoDate(new Date(y, m, 0))];
}

/** The same month described in the other calendar, e.g. "16 Dec 2026 to 14 Jan 2027". */
export function otherRange(ym, cal) {
  const other = cal === 'BS' ? 'AD' : 'BS';
  const [a, b] = monthEnds(ym, cal);
  return a && b && (other === 'AD' || (toBs(a) && toBs(b))) ? `${dayName(a, other)} to ${dayName(b, other)}` : '';
}

/** The month to show after switching calendars: the current one stays current, others go by their middle. */
export function convertMonth(ym, from, to) {
  if (ym === monthOf(today(), from)) return monthOf(today(), to);
  const [y, m] = ym.split('-').map(Number);
  return monthOf(from === 'BS' ? toAd(y, m, 15) : `${ym}-15`, to) || monthOf(today(), to);
}

export function dayName(iso, cal = 'AD') {
  const p = parts(iso);
  if (!p) return 'No date';
  const b = cal === 'BS' && toBs(iso);
  if (b) return `${b.d} ${BS_MONTHS[b.m - 1]} ${b.y}`;
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Both calendars, the chosen one first. */
export function dayBoth(iso, cal) {
  if (!toBs(iso)) return dayName(iso);
  return `${dayName(iso, cal)} (${dayName(iso, cal === 'BS' ? 'AD' : 'BS')})`;
}
