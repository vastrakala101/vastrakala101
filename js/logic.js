// Pure calculations: no page or network access here.
import { addMonths, monthOf } from './calendar.js';

export const FLOW = ['New', 'Preparing', 'Dispatched', 'Delivered'];
export const STATUSES = [...FLOW, 'Cancelled', 'Returned'];
export const MEDIA = ['WhatsApp', 'TikTok', 'Messenger'];
export const DELIVERY = ['Home', 'Branch'];
export const CATEGORIES = ['Fabric', 'Ready-made stock', 'Stitching', 'Packaging', 'Delivery', 'Advertising', 'Other'];

export const SIZES = ['Height', 'Shoulder', 'Bust', 'Waist', 'Hip', 'Front neck', 'Back neck', 'Armhole', 'Sleeve length', 'Sleeve round', 'Cuff round', 'Top length', 'Bottom length', 'Thigh', 'Bottom round'];
export const UNITS = ['inch', 'cm'];

export const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const sum = (list, f) => list.reduce((t, x) => t + num(f(x)), 0);

export const statusOf = o => o.status || 'New';
/** Cancelled and returned orders never count as sales. */
export const isSale = o => !['Cancelled', 'Returned'].includes(statusOf(o));
/** Still waiting to leave the house. */
export const isWaiting = o => ['New', 'Preparing'].includes(statusOf(o));

export const payable = o => num(o.total) + num(o.deliveryCharge);
export const balance = o => isSale(o)
  ? Math.round((payable(o) - num(o.advance) - num(o.received)) * 100) / 100
  : 0;

const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const rs = n => (n < 0 ? '−' : '') + 'Rs ' + plain.format(Math.abs(num(n)));
export const shortRs = n => {
  const trim = x => String(Math.round(x * 10) / 10);
  if (n >= 1e7) return trim(n / 1e7) + ' cr';
  if (n >= 1e5) return trim(n / 1e5) + ' lakh';
  if (n >= 1e3) return trim(n / 1e3) + 'k';
  return trim(n);
};

export function group(list, key, value) {
  const totals = new Map();
  for (const x of list) {
    const k = String(key(x) || '').trim() || 'Not set';
    totals.set(k, (totals.get(k) || 0) + num(value(x)));
  }
  return [...totals].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

export function monthSummary(orders, purchases, ym, cal = 'AD') {
  const placed = orders.filter(o => monthOf(o.orderDate, cal) === ym);
  const sold = placed.filter(isSale);
  const bought = purchases.filter(p => monthOf(p.date, cal) === ym);
  const sales = sum(sold, o => o.total);
  const spent = sum(bought, p => p.amount);
  return {
    ym, bought, sales, spent, left: sales - spent,
    placed: placed.length,
    lost: placed.length - sold.length,
    toCollect: sum(sold, balance),
    products: group(sold, o => o.product, o => o.total),
    media: group(sold, o => o.media, () => 1),
    categories: group(bought, p => p.category, p => p.amount),
  };
}

export const series = (orders, purchases, lastYm, count, cal) =>
  Array.from({ length: count }, (_, i) => monthSummary(orders, purchases, addMonths(lastYm, i - count + 1), cal));

export function niceMax(n) {
  if (n <= 0) return 1000;
  const step = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 4, 5, 6, 8, 10].map(k => k * step).find(k => k >= n);
}

export function searchOrders(orders, { q = '', status = 'All' } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return orders
    .filter(o => status === 'All' || (status === 'To collect' ? balance(o) > 0 : statusOf(o) === status))
    .filter(o => {
      const text = [o.orderNo, o.customerNo, o.name, o.social, o.phone, o.altPhone, o.product, o.address, o.trackingNo].join(' ').toLowerCase();
      return words.every(w => text.includes(w));
    })
    .sort((a, b) => String(b.orderDate).localeCompare(String(a.orderDate)) || String(b.orderNo).localeCompare(String(a.orderNo), 'en', { numeric: true }));
}

/** Digits for a wa.me link; ten-digit Nepali mobile numbers get the 977 country code. */
export function waNumber(phone) {
  const d = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  return /^9\d{9}$/.test(d) ? '977' + d : d;
}

const nameKey = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const hasPhone = (c, phone) => {
  const key = waNumber(phone);
  return key.length >= 10 && (waNumber(c.phone) === key || waNumber(c.altPhone) === key);
};
export const sameCustomer = (c, o) => hasPhone(c, o.phone) && nameKey(c.name) === nameKey(o.name);

/** Orders that went through before someone counts as a frequent customer. */
export const FREQUENT = 3;

/** What the order history says about one customer. */
export function persona(c, orders) {
  const all = orders.filter(o => c.customerNo && o.customerNo === c.customerNo)
    .sort((a, b) => String(b.orderDate).localeCompare(String(a.orderDate)) || String(b.orderNo).localeCompare(String(a.orderNo), 'en', { numeric: true }));
  const kept = all.filter(isSale);
  const spent = sum(kept, o => o.total);
  return {
    orders: all, count: kept.length, spent, frequent: kept.length >= FREQUENT,
    average: kept.length ? Math.round(spent / kept.length) : 0,
    due: sum(kept, balance),
    products: group(kept.filter(o => o.product), o => o.product, () => 1),
    media: group(kept.filter(o => o.media), o => o.media, () => 1),
    last: all[0]?.orderDate || '', first: all.at(-1)?.orderDate || '',
  };
}

/** What the purchases say about one vendor. */
export function vendorProfile(v, purchases) {
  const all = purchases.filter(p => v.vendorNo && p.vendorNo === v.vendorNo).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const spent = sum(all, p => p.amount), everything = sum(purchases, p => p.amount);
  return {
    purchases: all, count: all.length, spent,
    average: all.length ? Math.round(spent / all.length) : 0,
    share: everything ? Math.round(spent / everything * 100) : 0,
    items: group(all, p => p.item, p => p.amount),
    last: all[0]?.date || '', first: all.at(-1)?.date || '',
  };
}

export const sameName = (a, b) => nameKey(a) !== '' && nameKey(a) === nameKey(b);
export function searchVendors(vendors, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return vendors.filter(v => {
    const text = [v.vendorNo, v.name, v.contact, v.phone, v.social, v.sells, v.address].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
  });
}

/** Photos are kept as Drive links in the sheet; the app only needs their IDs. */
export const photoIds = text => String(text || '').match(/[\w-]{20,}/g) || [];

/* Sizes are kept as readable text in the sheet, one line per person:
   "Self | 2026-12-30 | inch | Bust 34 | Waist 28 | Other: loose fit" */
const clean = v => String(v ?? '').replace(/[|\r\n]+/g, ' ').trim();

export function parseSizes(line) {
  const [person, date, unit, ...rest] = String(line || '').split('|').map(x => x.trim());
  if (!person) return null;
  const set = { person, date: date || '', unit: UNITS.includes(unit) ? unit : 'inch', values: {}, other: '' };
  for (const part of rest) {
    if (part.startsWith('Other: ')) { set.other = part.slice(7); continue; }
    const label = SIZES.find(s => part.startsWith(s + ' '));
    if (label) set.values[label] = part.slice(label.length + 1);
  }
  return set;
}

/** Back to one line, or '' when no size was filled in. */
export function formatSizes({ person, date, unit, values, other }) {
  const parts = SIZES.filter(s => clean(values[s])).map(s => `${s} ${clean(values[s])}`);
  if (clean(other)) parts.push('Other: ' + clean(other));
  return parts.length ? [clean(person) || 'Self', date, unit, ...parts].join(' | ') : '';
}

export const sizeLines = text => String(text || '').split('\n').map(l => l.trim()).filter(l => parseSizes(l));

/** Puts one person's line into a customer's sizes, unless a more recent one is there. */
export function mergeSizes(text, line) {
  const lines = sizeLines(text), one = parseSizes(line);
  if (!one) return lines.join('\n');
  const at = lines.findIndex(l => sameName(parseSizes(l).person, one.person));
  if (at < 0) lines.push(line);
  else if (parseSizes(lines[at]).date <= one.date) lines[at] = line;
  return lines.join('\n');
}

/** Customers matching every word typed: name, any phone, social name or ID. */
export function searchCustomers(customers, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return customers.filter(c => {
    const text = [c.customerNo, c.name, c.social, c.phone, c.altPhone, waNumber(c.phone)].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
  });
}

export function customerMessage(o) {
  const first = String(o.name || '').trim().split(/\s+/)[0];
  const what = `your order ${o.orderNo}${o.product ? ` (${o.product})` : ''}`;
  const line = {
    New: `we have received ${what}.`,
    Preparing: `we are preparing ${what}.`,
    Dispatched: `${what} has been dispatched${o.trackingNo ? `. Courier / tracking no: ${o.trackingNo}` : ''}.`,
    Delivered: `${what} has been delivered. Thank you for shopping with us!`,
    Cancelled: `${what} has been cancelled.`,
    Returned: `we have received the return of ${what}.`,
  }[statusOf(o)] || `here is an update on ${what}.`;
  const due = balance(o);
  return `Namaste${first ? ' ' + first : ''}, ${line}${due > 0 ? ` Balance due: ${rs(due)}.` : ''} - Vastrakala`;
}

export const parseHistory = text => String(text || '').split('\n').map(l => {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (.+)$/.exec(l.trim());
  return m && { date: m[1], time: m[2], status: m[3] };
}).filter(Boolean);
