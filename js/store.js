// Talks to the Google Sheet (through Apps Script), or to throwaway sample data.
import { CATEGORIES, FLOW, sameCustomer, sameName, mergeSizes } from './logic.js';
import { addMonths, today, isoDate } from './calendar.js';

const KEY = 'vastrakala.connection';
const CACHE = 'vastrakala.cache';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

const EMPTY = () => ({ orders: [], purchases: [], customers: [], vendors: [], syncedAt: null, noCustomers: false, noVendors: false, noSizes: false });
export const db = EMPTY();
/** An older Google script does not know customers, vendors, or order photos and sizes. */
const accept = data => Object.assign(db, { customers: [], vendors: [] }, data, { syncedAt: Date.now(), noCustomers: !data.customers, noVendors: !data.vendors, noSizes: !(data.version >= 2) });
export let connection = read(KEY);
export let demo = false;

export const validUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(u);

function keep() {
  if (demo) return;
  try { localStorage.setItem(CACHE, JSON.stringify(db)); } catch { /* storage full: only the offline copy is lost */ }
}

export function loadCache() {
  if (connection) Object.assign(db, read(CACHE) || {});
}

async function call(body, to = connection) {
  let res;
  try {
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    res = await fetch(to.url, { method: 'POST', body: JSON.stringify({ ...body, passcode: to.passcode }), signal: AbortSignal.timeout(45000) });
  } catch {
    throw new Error('Could not reach the Google Sheet. Check your internet and try again.');
  }
  let out;
  try { out = await res.json(); } catch {
    throw new Error('The Google script did not answer properly. Check that it is deployed with access set to "Anyone".');
  }
  if (!out.ok) throw Object.assign(new Error(out.error || 'The Google script reported a problem.'), { code: out.code });
  return out.data;
}

export async function connect(url, passcode) {
  const data = await call({ action: 'list' }, { url, passcode });
  connection = { url, passcode };
  demo = false;
  localStorage.setItem(KEY, JSON.stringify(connection));
  accept(data);
  keep();
}

export function disconnect() {
  connection = null; demo = false;
  localStorage.removeItem(KEY); localStorage.removeItem(CACHE);
  photos.clear();
  globalThis.caches?.delete(PHOTOS);
  Object.assign(db, EMPTY());
}

export async function refresh() {
  if (demo || !connection) return;
  accept(await call({ action: 'list' }));
  keep();
}

function put(table, rec) {
  const at = db[table].findIndex(x => x.id === rec.id);
  if (at < 0) db[table].push(rec); else db[table][at] = rec;
}

export async function save(table, record) {
  const { customer, vendor, ...saved } = demo ? demoSave(table, record) : await call({ action: 'save', table, record });
  put(table, saved);
  if (customer) put('customers', customer); // saving an order can create or update its customer
  if (vendor) put('vendors', vendor); // and a purchase its vendor
  keep();
  return saved;
}

export async function remove(table, id) {
  if (!demo) await call({ action: 'delete', table, id });
  db[table] = db[table].filter(x => x.id !== id);
  keep();
}

/* ---------- Photos ---------- */

const PHOTOS = 'vk-photos'; // photos already seen, so they open without internet
const photos = new Map();
const photoKey = id => new URL('photo/' + id, location.href).href;

async function keepPhoto(id, src) {
  photos.set(id, src);
  if (demo) return;
  try { await (await caches.open(PHOTOS)).put(photoKey(id), new Response(src)); } catch { /* only the offline copy is lost */ }
}

export async function photo(id) {
  if (photos.has(id)) return photos.get(id);
  if (demo) throw new Error('No photo');
  let src = null;
  try { src = await (await (await caches.open(PHOTOS)).match(photoKey(id)))?.text(); } catch { /* fetch it instead */ }
  if (!src) src = await call({ action: 'photo', id });
  await keepPhoto(id, src);
  return src;
}

export async function addPhoto(src) {
  const id = demo ? 'sample-photo-' + crypto.randomUUID() : (await call({ action: 'addPhoto', data: src })).id;
  await keepPhoto(id, src);
  return id;
}

/* ---------- Sample data ---------- */

function demoCustomer(o, isNew) {
  const contact = Object.fromEntries(['name', 'phone', 'altPhone', 'social', 'age', 'address', 'deliveryType'].map(f => [f, o[f] || '']));
  const known = db.customers.find(c => c.customerNo === o.customerNo) || db.customers.find(c => sameCustomer(c, o));
  if (!known) return { id: crypto.randomUUID(), customerNo: demoNo(), notes: '', ...contact };
  return isNew ? { ...known, ...Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) } : known;
}
const demoNo = () => 'VC-' + String(db.customers.length + 1).padStart(4, '0');

function demoSave(table, { isNew, ...rec }) {
  const old = db[table].find(x => x.id === rec.id) || {};
  const out = { ...old, ...rec };
  if (table === 'customers') out.customerNo ||= demoNo();
  const vendorNo = 'VN-' + String(db.vendors.length + 1).padStart(4, '0');
  if (table === 'vendors') out.vendorNo ||= vendorNo;
  if (table === 'purchases' && out.supplier) {
    out.vendor = db.vendors.find(v => sameName(v.name, out.supplier)) || { id: crypto.randomUUID(), vendorNo, name: out.supplier };
    out.vendorNo = out.vendor.vendorNo;
  }
  if (table === 'orders') {
    if (isNew || rec.name) { 
      out.customer = demoCustomer(out, isNew);
      out.customer = { ...out.customer, measurements: mergeSizes(out.customer.measurements, out.measurements) };
      out.customerNo = out.customer.customerNo;
    }
    out.status ||= 'New';
    out.orderNo ||= 'VK-' + String(db.orders.length + 1).padStart(4, '0');
    if (out.status !== old.status) {
      const time = new Date().toTimeString().slice(0, 5);
      out.history = [old.history, `${today()} ${time} ${out.status}`].filter(Boolean).join('\n');
    }
  }
  return out;
}

export function startDemo() {
  demo = true;
  let seed = 7;
  const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  const people = ['Sample Customer A', 'Sample Customer B', 'Sample Customer C', 'Sample Customer D', 'Sample Customer E', 'Sample Customer F'];
  const goods = [['Cotton kurta set', 2400], ['Dhaka shawl', 1800], ['Linen co-ord', 3200], ['Printed saree', 4500], ['Kids kurta', 1200]];
  const places = ['Kathmandu', 'Lalitpur', 'Bhaktapur', 'Pokhara', 'Butwal'];
  const now = today(), thisMonth = now.slice(0, 7);
  const orders = [], purchases = [];
  const vendors = [['Sample Fabric House', 'Cotton and linen fabric'], ['Sample Wholesale', 'Ready-made kurtas'], ['Sample Tailor', 'Stitching'], ['Sample Packaging', 'Mailers and tags']]
    .map(([name, sells], i) => ({ id: 'demo-vendor-' + i, vendorNo: 'VN-000' + (i + 1), name, sells, contact: '', phone: '', social: '', address: places[i], notes: '', photos: '' }));
  const customers = people.map((name, i) => ({
    id: 'demo-customer-' + i, customerNo: 'VC-000' + (i + 1), name, phone: '980000000' + (i + 1), altPhone: '', social: '@sample', age: '',
    address: places[i % places.length], deliveryType: i % 2 ? 'Home' : 'Branch', notes: i ? '' : 'Prefers cotton and light colours.',
    measurements: i ? '' : `Self | ${now} | inch | Shoulder 14.5 | Bust 36 | Waist 30 | Hip 39 | Sleeve length 18 | Top length 42\nDaughter | ${now} | inch | Height 44 | Bust 24 | Waist 22 | Top length 26`,
  }));
  for (let back = 11; back >= 0; back--) {
    const ym = addMonths(thisMonth, -back);
    const maxDay = back ? 28 : Number(now.slice(8));
    const days = Array.from({ length: 5 + rnd(5) + (11 - back) }, () => 1 + rnd(maxDay)).sort((a, b) => a - b);
    for (const day of days) {
      const [product, total] = goods[rnd(goods.length)];
      const date = `${ym}-${String(day).padStart(2, '0')}`;
      const age = (Date.parse(now) - Date.parse(date)) / 864e5;
      let status = age > 12 ? 'Delivered' : FLOW[Math.min(3, Math.floor(age / 3))];
      if (age > 12 && rnd(14) === 0) status = rnd(2) ? 'Cancelled' : 'Returned';
      const i = orders.length + 1, advance = rnd(3) ? 500 : 0, deliveryCharge = rnd(2) ? 150 : 100;
      const plan = new Date(date + 'T12:00'); plan.setDate(plan.getDate() + 3);
      const c = customers[Math.min(rnd(6), rnd(6))];
      const steps = FLOW.includes(status) ? FLOW.slice(0, FLOW.indexOf(status) + 1) : ['New', status];
      orders.push({
        id: 'demo-order-' + i, orderNo: 'VK-' + String(i).padStart(4, '0'), orderDate: date,
        media: ['TikTok', 'WhatsApp', 'TikTok', 'Messenger'][rnd(4)], customerNo: c.customerNo, name: c.name, social: c.social,
        phone: c.phone, altPhone: '', age: '', address: c.address, product, description: '',
        deliveryType: c.deliveryType, dispatchDate: isoDate(plan), trackingNo: '', status, total, deliveryCharge, advance,
        received: status === 'Delivered' && (age > 20 || rnd(2)) ? total + deliveryCharge - advance : 0,
        history: steps.map(s => `${date} 10:30 ${s}`).join('\n'),
      });
    }
    for (let k = 0; k < 4; k++) {
      purchases.push({
        id: `demo-purchase-${ym}-${k}`, date: `${ym}-${String(1 + rnd(maxDay)).padStart(2, '0')}`,
        item: ['Cotton fabric', 'Kurta stock', 'Tailoring', 'Poly mailers'][k], category: CATEGORIES[k], supplier: vendors[k].name, vendorNo: vendors[k].vendorNo, photos: '',
        quantity: ['20 metres', '5 pieces', '8 pieces', '100 pieces'][k],
        amount: [6000 + rnd(5) * 1000, 4000 + rnd(6) * 500, 1500 + rnd(4) * 500, 400 + rnd(5) * 100][k], note: '',
      });
    }
  }
  Object.assign(db, { orders, purchases, customers, vendors, syncedAt: null, noCustomers: false, noVendors: false, noSizes: false });
}
