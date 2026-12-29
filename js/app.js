import * as L from './logic.js';
import * as C from './calendar.js';
import * as store from './store.js';

const { db } = store;
const main = document.querySelector('main');
const toastBox = document.querySelector('#toast');
const CAL = 'vastrakala.calendar';
const cal0 = localStorage.getItem(CAL) === 'BS' ? 'BS' : 'AD';
const ui = { cal: cal0, month: C.monthOf(C.today(), cal0), span: 6, table: false, q: '', status: 'All', shown: 40, cq: '', group: 'All', vq: '', vsort: 'Most spent' };
const DRAFT = 'vastrakala.draft';
const OLD_SCRIPT = '<p class="notice">This needs the newer Google script. Paste the new Code.gs and deploy a new version. README.md explains how.</p>';
const viewer = document.querySelector('#viewer');
viewer.addEventListener('click', () => viewer.close());

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const go = hash => { location.hash = hash; };
const newId = () => crypto.randomUUID();
const thisMonth = () => C.monthOf(C.today(), ui.cal);
const monthName = (ym, style) => C.monthName(ym, style, ui.cal);
const dayName = iso => C.dayName(iso, ui.cal);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

let toastTimer;
function toast(text, bad = false) {
  toastBox.textContent = text;
  toastBox.className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.className = ''; }, bad ? 7000 : 2800);
}

/** Runs a save with its button locked, so a double tap cannot send twice. */
async function busy(button, label, work) {
  const old = button.textContent;
  button.disabled = true; button.textContent = label;
  try { await work(); return true; }
  catch (e) { toast(e.message, true); return false; }
  finally { button.disabled = false; button.textContent = old; }
}

/* ---------- Dashboard ---------- */

function chart() {
  const data = L.series(db.orders, db.purchases, chartEnd(), ui.span, ui.cal);
  const max = L.niceMax(Math.max(...data.map(d => Math.max(d.sales, d.spent))));
  const legend = `<p class="legend"><span><i class="sales"></i>Sales</span><span><i class="spent"></i>Purchases</span></p>`;
  if (ui.table) {
    return `<table><thead><tr><th scope="col">Month</th><th scope="col">Sales</th><th scope="col">Purchases</th><th scope="col">Left over</th></tr></thead><tbody>
      ${data.map(d => `<tr><th scope="row">${monthName(d.ym, 'short')} ${d.ym.slice(0, 4)}</th><td>${L.rs(d.sales)}</td><td>${L.rs(d.spent)}</td><td>${L.rs(d.left)}</td></tr>`).join('')}</tbody></table>`;
  }
  const pct = v => (v / max * 100).toFixed(2);
  return `${legend}<div class="plot">
    <div class="grid" aria-hidden="true">${[1, .5, 0].map(f => `<span style="bottom:${f * 100}%">${f ? L.shortRs(max * f) : '0'}</span>`).join('')}</div>
    <div class="cols">${data.map(d => `<button type="button" data-act="month" data-month="${d.ym}" aria-pressed="${d.ym === ui.month}"
        aria-label="${monthName(d.ym)}: sales ${L.rs(d.sales)}, purchases ${L.rs(d.spent)}">
        <span class="bars"><i class="sales" style="height:${pct(d.sales)}%"></i><i class="spent" style="height:${pct(d.spent)}%"></i></span>
        <span class="tick">${monthName(d.ym, 'short')}</span>
        <span class="tip"><b>${monthName(d.ym)}</b><br>Sales ${L.rs(d.sales)}<br>Purchases ${L.rs(d.spent)}</span></button>`).join('')}</div></div>`;
}

/** The chart ends at this month unless an older month outside its range is chosen. */
function chartEnd() {
  const now = thisMonth();
  return ui.month > now || ui.month < C.addMonths(now, 1 - ui.span) ? ui.month : now;
}

function rankList(items, format, empty) {
  if (!items.length) return `<p class="empty">${empty}</p>`;
  const top = items.slice(0, 5), rest = items.slice(5);
  if (rest.length) top.push({ label: `${rest.length} more`, value: rest.reduce((t, x) => t + x.value, 0) });
  const max = Math.max(...top.map(x => x.value)) || 1;
  return `<ul class="rank">${top.map(x => `<li><span>${esc(x.label)}</span><b>${format(x.value)}</b><i style="width:${x.value / max * 100}%"></i></li>`).join('')}</ul>`;
}

function home() {
  const m = L.monthSummary(db.orders, db.purchases, ui.month, ui.cal);
  const due = db.orders.filter(o => L.isWaiting(o) && o.dispatchDate && o.dispatchDate <= C.today());
  const count = s => db.orders.filter(o => L.statusOf(o) === s).length;
  const collect = db.orders.filter(o => L.balance(o) > 0);
  const last = ui.month >= thisMonth();
  return `
  <div class="month">
    <button type="button" class="icon" data-act="step" data-n="-1" aria-label="Previous month">‹</button>
    <h1>${monthName(ui.month)}<small>${C.otherRange(ui.month, ui.cal)}</small></h1>
    <button type="button" class="icon" data-act="step" data-n="1" aria-label="Next month" ${last ? 'disabled' : ''}>›</button>
  </div>
  <div class="board">
  <section class="ledger" aria-label="Month account">
    <dl>
      <div class="main"><dt>Total sales</dt><dd>${L.rs(m.sales)}</dd></div>
      <div><dt>Total purchases</dt><dd>${L.rs(m.spent)}</dd></div>
      <div><dt>${m.left < 0 ? 'Overspent' : 'Left over'}</dt><dd>${L.rs(m.left)}</dd></div>
    </dl>
    <p>${plural(m.placed, 'order')} placed${m.lost ? `, ${m.lost} cancelled or returned` : ''}. ${m.toCollect > 0 ? `${L.rs(m.toCollect)} still to collect from this month.` : m.placed ? 'Everything is collected.' : ''}</p>
  </section>

  <section>
    <h2>Orders right now</h2>
    ${due.length ? `<div class="due"><b>${plural(due.length, 'order')} due for dispatch</b>${due.slice(0, 4).map(o => `<a href="#/order/${esc(o.id)}">${esc(o.name || o.orderNo)}<span>${esc(dayName(o.dispatchDate))}</span></a>`).join('')}</div>` : ''}
    <div class="now">
      ${['New', 'Preparing', 'Dispatched'].map(s => `<button type="button" data-act="open-status" data-status="${s}"><b>${count(s)}</b>${s}</button>`).join('')}
    </div>
    <button type="button" class="row" data-act="open-status" data-status="To collect"><span>To collect from ${plural(collect.length, 'order')}</span><b>${L.rs(collect.reduce((t, o) => t + L.balance(o), 0))}</b></button>
  </section>

  <section class="wide">
    <div class="head"><h2>Sales and purchases</h2>
      <div class="seg" role="group" aria-label="Chart range">${[6, 12].map(n => `<button type="button" data-act="span" data-n="${n}" aria-pressed="${ui.span === n}">${n} months</button>`).join('')}</div></div>
    ${chart()}
    <button type="button" class="link" data-act="table">${ui.table ? 'Show as chart' : 'Show as table'}</button>
  </section>

  <section><h2>Best sellers</h2>${rankList(m.products, L.rs, 'No sales this month yet.')}</section>
  <section><h2>Where orders came from</h2>${rankList(m.media, n => plural(n, 'order'), 'No orders this month yet.')}</section>
  <section><h2>What you spent on</h2>${rankList(m.categories, L.rs, 'No purchases recorded this month.')}</section>
  <section><h2>Where you bought from</h2>${rankList(L.group(m.bought, vendorName, p => p.amount), L.rs, 'No purchases recorded this month.')}</section>
  </div>`;
}

/* ---------- Orders ---------- */

const badge = s => `<span class="badge s-${esc(s.toLowerCase())}">${esc(s)}</span>`;

function track(o) {
  const at = L.FLOW.indexOf(L.statusOf(o));
  return at < 0 ? '' : `<span class="track" aria-hidden="true">${L.FLOW.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</span>`;
}

function orderList() {
  const found = L.searchOrders(db.orders, ui);
  if (!found.length) {
    return db.orders.length
      ? `<p class="empty">No orders match. Try another name, phone number or status.</p>`
      : `<p class="empty">No orders yet. <a href="#/new">Take your first order</a></p>`;
  }
  return `<p class="count">${plural(found.length, 'order')}</p><ul class="tags">${found.slice(0, ui.shown).map(o => {
    const s = L.statusOf(o), due = L.balance(o);
    return `<li><a class="tag" href="#/order/${esc(o.id)}">
      <span class="top"><b>${esc(o.name || 'No name')}</b>${badge(s)}</span>
      <span class="what">${esc(o.product || 'No product')}</span>${track(o)}
      <span class="stub"><span>${esc(o.orderNo)}, ${esc(dayName(o.orderDate))}</span><b>${!L.isSale(o) ? L.rs(o.total) : due > 0 ? `${L.rs(due)} due` : 'Paid'}</b></span></a></li>`;
  }).join('')}</ul>${found.length > ui.shown ? '<button type="button" class="btn" data-act="more">Show more orders</button>' : ''}`;
}

const orders = () => `
  <h1>Orders</h1>
  <input type="search" id="q" placeholder="Name, phone, product or order no" aria-label="Search orders" value="${esc(ui.q)}">
  <div class="chips" role="group" aria-label="Filter by status">${['All', ...L.STATUSES, 'To collect'].map(s => `<button type="button" data-act="filter" data-status="${s}" aria-pressed="${ui.status === s}">${s}</button>`).join('')}</div>
  <div id="list">${orderList()}</div>`;

function order(id) {
  const o = db.orders.find(x => x.id === id);
  if (!o) return missing('order', '#/orders');
  const s = L.statusOf(o), at = L.FLOW.indexOf(s), next = at >= 0 ? L.FLOW[at + 1] : null, due = L.balance(o);
  const log = L.parseHistory(o.history);
  const steps = at >= 0 ? L.FLOW : log.map(h => h.status);
  const wa = L.waNumber(o.phone);
  const detail = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
  return `
  <a class="back" href="#/orders">Back to orders</a>
  <div class="head"><h1>${esc(o.name || 'No name')}</h1>${badge(s)}</div>
  <p class="count">${esc(o.orderNo)}, ordered ${esc(C.dayBoth(o.orderDate, ui.cal))}${o.media ? ` on ${esc(o.media)}` : ''}</p>

  <section>
    <h2>Tracking</h2>
    <ol class="steps">${steps.map((name, i) => {
      const h = at >= 0 ? log.findLast(x => x.status === name) : log[i];
      const done = at < 0 || i <= at;
      return `<li class="${done ? 'done' : ''}" ${name === s ? 'aria-current="step"' : ''}><b>${esc(name)}</b><span>${done && h ? `${esc(dayName(h.date))}, ${esc(h.time)}` : done ? '' : name === 'Dispatched' && o.dispatchDate ? `Planned for ${esc(dayName(o.dispatchDate))}` : 'Not yet'}</span></li>`;
    }).join('')}</ol>
    ${next ? `<button type="button" class="btn primary" data-act="status" data-id="${esc(id)}" data-status="${next}">Mark as ${next.toLowerCase()}</button>` : ''}
    <label class="field">Change to another status<select data-act="pick-status" data-id="${esc(id)}">${L.STATUSES.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  </section>

  <section>
    <h2>Payment</h2>
    <dl class="lines">
      <div><dt>Total amount</dt><dd>${L.rs(o.total)}</dd></div>
      <div><dt>Delivery charge</dt><dd>${L.rs(o.deliveryCharge)}</dd></div>
      <div><dt>Paid (advance)</dt><dd>${L.rs(-L.num(o.advance))}</dd></div>
      ${L.num(o.received) ? `<div><dt>Balance received</dt><dd>${L.rs(-L.num(o.received))}</dd></div>` : ''}
      <div class="sum"><dt>Balance due</dt><dd>${L.rs(due)}</dd></div>
    </dl>
    ${due > 0 ? `<button type="button" class="btn" data-act="received" data-id="${esc(id)}">Record ${L.rs(due)} received</button>` : ''}
  </section>

  <section>
    <h2>Customer and product</h2>
    ${customerLink(o)}
    ${o.phone ? `<div class="pair"><a class="btn" href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">Call</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(L.customerMessage(o))}" aria-label="Send update on WhatsApp">WhatsApp</a></div>` : ''}
    <dl class="lines">${detail('Product', o.product)}${detail('Instructions', o.description)}${detail('Phone', o.phone)}${detail('Alternative phone', o.altPhone)}${detail('Social media', o.social)}${detail('Age', o.age)}${detail('Address', o.address)}${detail('Delivery', o.deliveryType)}${detail('Dispatch date', o.dispatchDate && C.dayBoth(o.dispatchDate, ui.cal))}${detail('Courier / tracking no', o.trackingNo)}</dl>
  </section>
  ${L.sizeLines(o.measurements).length ? `<section><h2>Sizes for tailoring</h2>${L.sizeLines(o.measurements).map(sizeCard).join('')}</section>` : ''}
  ${gallery('Design and sample photos', L.photoIds(o.photos).map(x => [x, '']))}
  <div class="pair"><a class="btn" href="#/order/${esc(id)}/edit">Edit order</a><button type="button" class="btn danger" data-act="delete" data-table="orders" data-id="${esc(id)}">Delete order</button></div>`;
}

/* ---------- Customers ---------- */

const byNo = no => no ? db.customers.find(c => c.customerNo === no) : undefined;
const initial = c => `<span class="face" aria-hidden="true">${esc([...String(c.name || '?').trim()][0]?.toUpperCase() || '?')}</span>`;
const frequent = '<span class="badge s-frequent">Frequent</span>';

function customerLink(o) {
  const c = byNo(o.customerNo);
  if (!c) return '';
  const p = L.persona(c, db.orders);
  return `<a class="who" href="#/customer/${esc(c.id)}">${initial(c)}<span><b>${esc(c.name)}</b><small>${esc(c.customerNo)}, ${plural(p.count, 'order')}</small></span>${p.frequent ? frequent : ''}</a>`;
}

function customerList() {
  const rows = L.searchCustomers(db.customers, ui.cq).map(c => ({ c, p: L.persona(c, db.orders) }))
    .filter(({ p }) => ui.group === 'All' || (ui.group === 'Frequent' ? p.frequent : p.due > 0))
    .sort((a, b) => b.p.last.localeCompare(a.p.last) || String(a.c.name).localeCompare(String(b.c.name)));
  if (!rows.length) return `<p class="empty">${db.customers.length ? 'No customers match.' : 'No customers yet. Each one is added automatically with their first order.'}</p>`;
  return `<p class="count">${plural(rows.length, 'customer')}</p><ul class="people">${rows.slice(0, ui.shown).map(({ c, p }) => `<li><a class="who" href="#/customer/${esc(c.id)}">${initial(c)}
    <span><b>${esc(c.name)}</b><small>${esc(c.customerNo)}, ${esc(c.phone)}</small><small>${plural(p.count, 'order')}, ${L.rs(p.spent)}</small></span>${p.frequent ? frequent : ''}</a></li>`).join('')}</ul>
    ${rows.length > ui.shown ? '<button type="button" class="btn" data-act="more-customers">Show more customers</button>' : ''}`;
}

const customers = () => `
  <div class="head"><h1>Customers</h1><a class="btn small" href="#/customer/new">Add customer</a></div>
  ${db.noCustomers ? OLD_SCRIPT : ''}
  <input type="search" id="cq" placeholder="Name, mobile number or customer ID" aria-label="Search customers" value="${esc(ui.cq)}">
  <div class="chips" role="group" aria-label="Filter customers">${['All', 'Frequent', 'Balance due'].map(g => `<button type="button" data-act="group" data-group="${g}" aria-pressed="${ui.group === g}">${g}</button>`).join('')}</div>
  <div id="list">${customerList()}</div>`;

function customer(id) {
  const c = db.customers.find(x => x.id === id);
  if (!c) return missing('customer', '#/customers');
  const p = L.persona(c, db.orders);
  const line = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
  return `
  <a class="back" href="#/customers">Back to customers</a>
  <div class="who big">${initial(c)}<span><h1>${esc(c.name)}</h1><small>Customer ID ${esc(c.customerNo)}</small></span>${p.frequent ? frequent : ''}</div>
  <div class="trio"><a class="btn primary" href="#/new/${esc(id)}">New order</a><a class="btn" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">Call</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${L.waNumber(c.phone)}">WhatsApp</a></div>
  <section><h2>At a glance</h2>
    <div class="facts">
      <div><b>${p.count}</b>Orders</div><div><b>${L.rs(p.spent)}</b>Total spent</div>
      <div><b>${L.rs(p.average)}</b>Average order</div><div><b>${L.rs(p.due)}</b>Balance due</div>
    </div>
    <dl class="lines">
      ${line('Usually buys', p.products.slice(0, 2).map(x => x.label).join(', '))}
      ${line('Usually orders on', p.media[0]?.label)}
      ${line('Prefers delivery to', c.deliveryType)}
      ${line('Last order', p.last && C.dayBoth(p.last, ui.cal))}
      ${line('Customer since', p.first && dayName(p.first))}
    </dl></section>
  <section><h2>Sizes for tailoring</h2>${L.sizeLines(c.measurements).map(sizeCard).join('') || '<p>No sizes yet. Add them with Edit customer, or while taking an order.</p>'}</section>
  <section><h2>Notes</h2><p>${c.notes ? esc(c.notes) : 'Nothing noted yet. Favourite colours and fabrics are useful here.'}</p></section>
  ${gallery('Design and sample photos', p.orders.flatMap(o => L.photoIds(o.photos).map(x => [x, o.product])))}
  <section><h2>Contact</h2><dl class="lines">${line('Phone', c.phone)}${line('Alternative phone', c.altPhone)}${line('Social media', c.social)}${line('Age', c.age)}${line('Address', c.address)}</dl></section>
  ${p.orders.length ? `<section><h2>Order history</h2><ul class="plain">${p.orders.map(o => `<li><a href="#/order/${esc(o.id)}"><span><b>${esc(o.product || 'No product')}</b><small>${esc(o.orderNo)}, ${esc(dayName(o.orderDate))}, ${esc(L.statusOf(o))}</small></span><b>${L.rs(o.total)}</b></a></li>`).join('')}</ul></section>` : ''}
  <div class="pair"><a class="btn" href="#/customer/${esc(id)}/edit">Edit customer</a>${p.orders.length ? '' : `<button type="button" class="btn danger" data-act="delete" data-table="customers" data-id="${esc(id)}">Delete customer</button>`}</div>`;
}

function customerForm(id) {
  const old = id && db.customers.find(x => x.id === id);
  if (id && !old) return missing('customer', '#/customers');
  const c = old || {};
  return `
  <a class="back" href="#/customer${old ? '/' + esc(id) : 's'}">Back</a>
  <h1>${old ? `Edit ${esc(c.customerNo)}` : 'Add customer'}</h1>
  <form id="customer-form" data-id="${esc(c.id || newId())}" ${old ? '' : 'data-new'}>
    ${field('Full name', 'name', c.name, 'autocomplete="off" autocapitalize="words" required')}
    ${field('Phone number', 'phone', c.phone, 'type="tel" autocomplete="off" required')}
    ${field('Social media username / details', 'social', c.social, 'autocomplete="off" autocapitalize="none"')}
    <div class="pair">${field('Alternative phone', 'altPhone', c.altPhone, 'type="tel" autocomplete="off"')}${field('Age', 'age', c.age, 'inputmode="numeric" autocomplete="off"')}</div>
    <label class="field">Full address<textarea name="address" rows="2">${esc(c.address)}</textarea></label>
    ${radios('Preferred delivery', 'deliveryType', withValue(L.DELIVERY, c.deliveryType), c.deliveryType)}
    <label class="field">Notes<textarea name="notes" rows="3" placeholder="Favourite colours and fabrics">${esc(c.notes)}</textarea></label>
    ${db.noSizes ? '' : `<h2>Sizes for tailoring</h2>${(L.sizeLines(c.measurements).length ? L.sizeLines(c.measurements) : ['']).map(l => sizeFold(l, l ? L.parseSizes(l).person : 'Enter sizes', false)).join('')}
    <button type="button" class="link" data-act="add-sizes">Add sizes for another person</button>`}
    <button class="btn primary">${old ? 'Save changes' : 'Save customer'}</button>
  </form>`;
}

/** The customer part of the order form: either who the order is for, or matches to choose from. */
function linkedBox(no) {
  const c = byNo(no);
  if (!c) return '';
  const p = L.persona(c, db.orders);
  return `<div class="who linked">${initial(c)}<span><b>${esc(c.name)}</b><small>${esc(c.customerNo)}, ${plural(p.count, 'order')}</small>${c.notes ? `<small>${esc(c.notes)}</small>` : ''}</span><button type="button" class="link" data-act="unlink">Change</button></div>`;
}
const matchBox = (list, title) => list.length ? `<p class="count">${title}</p>${list.slice(0, 5).map(c => `<button type="button" class="who" data-act="pick" data-no="${esc(c.customerNo)}">${initial(c)}<span><b>${esc(c.name)}</b><small>${esc(c.customerNo)}, ${esc(c.phone)}</small></span></button>`).join('')}` : '';

function showLinked(form) {
  const no = form.elements.customerNo.value;
  form.querySelector('#who').innerHTML = linkedBox(no);
  form.querySelector('#find-box').hidden = Boolean(byNo(no));
}

const PERSON = ['name', 'phone', 'social', 'altPhone', 'age', 'address'];
function pick(form, c) {
  const f = form.elements;
  f.customerNo.value = c.customerNo;
  PERSON.forEach(k => { if (c[k]) f[k].value = c[k]; });
  const way = [...form.querySelectorAll('[name=deliveryType]')];
  if (!way.some(r => r.checked)) way.forEach(r => { r.checked = r.value === c.deliveryType; });
  form.querySelector('#find').value = '';
  showLinked(form);
  showSaved(form, c);
  const lines = L.sizeLines(c.measurements);
  // Several people on file: the right one has to be tapped, never guessed.
  if (form.querySelector('.sizes') && !readSizes(form.querySelector('.sizes')) && lines.length === 1) useSizes(form, lines[0]);
  keepDraft(form);
}

/* ---------- Photos ---------- */

const gallery = (title, shots) => shots.length ? `<section><h2>${title}</h2><div class="gallery">${shots.slice(0, 30).map(([x, text]) => `<figure>${photoImg(x, text || 'Photo')}${text ? `<figcaption>${esc(text)}</figcaption>` : ''}</figure>`).join('')}</div></section>` : '';

const photoImg = (id, text = 'Sample photo') => `<button type="button" class="photo" data-act="view"><img data-photo="${esc(id)}" alt="${esc(text)}"></button>`;

/** Photos are fetched only when they come near the screen. */
const watcher = new IntersectionObserver(entries => entries.forEach(async ({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  watcher.unobserve(target);
  try { target.src = await store.photo(target.dataset.photo); } catch { target.closest('.photo')?.classList.add('lost'); }
}), { rootMargin: '200px' });
const loadPhotos = () => main.querySelectorAll('img[data-photo]:not([src])').forEach(i => watcher.observe(i));

const MAX_PHOTOS = 5;
let picked = []; // photos of the open form: { id } when saved, { src } when new

const photoField = (text, label = 'Sample photos', off = db.noVendors) => {
  picked = L.photoIds(text).map(id => ({ id }));
  return off ? '' : `<div class="field">${label}<div id="photos">${photoBox()}</div></div>`;
};
const photoBox = () => `${picked.map((p, i) => `<span class="shot"><button type="button" class="photo" data-act="view"><img ${p.src ? `src="${esc(p.src)}"` : `data-photo="${esc(p.id)}"`} alt="Sample photo ${i + 1}"></button><button type="button" class="cross" data-act="drop-photo" data-n="${i}" aria-label="Remove photo ${i + 1}">×</button></span>`).join('')}
  ${picked.length < MAX_PHOTOS ? '<label class="add-photo"><input type="file" id="photo-file" accept="image/*" multiple aria-label="Add photos"><span aria-hidden="true">+</span>Add photo</label>' : ''}`;
function showPhotos() { main.querySelector('#photos').innerHTML = photoBox(); loadPhotos(); }

/** Phone photos are several MB; about 1100 px is plenty to recognise a fabric. */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * scale); c.height = Math.round(bitmap.height * scale);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c.toDataURL('image/jpeg', .75);
}

async function addFiles(files) {
  const room = MAX_PHOTOS - picked.length;
  if (files.length > room) toast(`Up to ${MAX_PHOTOS} photos can be added here.`, true);
  for (const f of files.slice(0, room)) {
    try { picked.push({ src: await shrink(f) }); } catch { toast('That file could not be opened as a photo.', true); }
  }
  if (main.querySelector('#photos')) showPhotos();
}

/* ---------- Sizes for tailoring ---------- */

/** The inputs for one person. They have no names: readSizes collects them into one line. */
function sizeInputs(line) {
  const s = L.parseSizes(line) || { person: 'Self', unit: 'inch', values: {}, other: '' };
  return `<div class="sizes" data-was="${esc(line)}">
    <div class="pair"><label class="field">Sizes for<input data-part="person" value="${esc(s.person)}" autocomplete="off" autocapitalize="words" placeholder="Self, or a name"></label>
    <label class="field">Measured in<select data-part="unit">${L.UNITS.map(u => `<option ${u === s.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
    <div class="size-grid">${L.SIZES.map(k => `<label class="field">${k}<input data-size="${k}" value="${esc(s.values[k])}" inputmode="decimal" autocomplete="off" maxlength="12"></label>`).join('')}</div>
    <label class="field">Other sizes or fit<input data-part="other" value="${esc(s.other)}" autocomplete="off" maxlength="300" placeholder="Loose fit, slit length"></label></div>`;
}

/** One line of text for the sheet. The date only moves when something was changed. */
function readSizes(box) {
  const part = k => box.querySelector(`[data-part=${k}]`).value;
  const was = box.dataset.was, before = L.parseSizes(was);
  const values = Object.fromEntries([...box.querySelectorAll('[data-size]')].map(i => [i.dataset.size, i.value]));
  const line = date => L.formatSizes({ person: part('person'), date, unit: part('unit'), values, other: part('other') });
  return before && line(before.date) === L.formatSizes(before) ? was : line(C.today());
}

const sizeFold = (line, title, open) => `<details class="fold" ${open ? 'open' : ''}><summary>${esc(title)}</summary>${sizeInputs(line)}</details>`;

function sizeCard(line) {
  const s = L.parseSizes(line);
  const cells = Object.entries(s.values).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  return `<div class="size-card"><p><b>${esc(s.person)}</b><small>In ${s.unit}${s.date ? `, measured ${esc(dayName(s.date))}` : ''}</small></p><dl>${cells}</dl>${s.other ? `<p class="other">${esc(s.other)}</p>` : ''}</div>`;
}

/** Buttons that fill the order with sizes already on file for this customer. */
const savedSizes = c => L.sizeLines(c?.measurements).map((l, i) => `<button type="button" data-act="use-sizes" data-n="${i}">${esc(L.parseSizes(l).person)}</button>`).join('');

function useSizes(form, line) {
  const box = form.querySelector('#size-box');
  if (box) box.innerHTML = sizeFold(line, 'Sizes', Boolean(line));
}

function showSaved(form, c) {
  const el = form.querySelector('#size-saved');
  if (!el) return;
  const buttons = savedSizes(c);
  el.innerHTML = buttons ? `<p class="count">Use saved sizes for</p><div class="chips wrap">${buttons}</div>` : '';
}

const sizeSection = o => db.noSizes ? `<h2>Photos and sizes</h2>${OLD_SCRIPT}` : `<h2>Sizes for tailoring</h2>
    <div id="size-saved"></div><div id="size-box">${sizeFold(o.measurements || '', o.measurements ? 'Sizes' : 'Enter sizes', Boolean(o.measurements))}</div>`;

/* ---------- Vendors ---------- */

const vendorByNo = no => no ? db.vendors.find(v => v.vendorNo === no) : undefined;
const vendorName = p => vendorByNo(p.vendorNo)?.name || p.supplier || '';
const buyTabs = now => `<div class="seg wide-seg" role="group" aria-label="Purchases or vendors">${[['purchases', 'Purchases'], ['vendors', 'Vendors']].map(([k, t]) => `<button type="button" data-act="tab" data-to="${k}" aria-pressed="${k === now}">${t}</button>`).join('')}</div>`;

function vendorList() {
  const rows = L.searchVendors(db.vendors, ui.vq).map(v => ({ v, p: L.vendorProfile(v, db.purchases) }))
    .sort((a, b) => (ui.vsort === 'Most spent' ? b.p.spent - a.p.spent : b.p.last.localeCompare(a.p.last)) || String(a.v.name).localeCompare(String(b.v.name)));
  if (!rows.length) return `<p class="empty">${db.vendors.length ? 'No vendors match.' : 'No vendors yet. Each one is added automatically with the first purchase from them.'}</p>`;
  return `<p class="count">${plural(rows.length, 'vendor')}</p><ul class="people">${rows.slice(0, ui.shown).map(({ v, p }) => `<li><a class="who" href="#/vendor/${esc(v.id)}">${initial(v)}
    <span><b>${esc(v.name)}</b><small>${esc(v.vendorNo)}${v.sells ? `, ${esc(v.sells)}` : ''}</small><small>${plural(p.count, 'purchase')}${p.last ? `, last ${esc(dayName(p.last))}` : ''}</small></span><span class="end"><b>${L.rs(p.spent)}</b><small>${p.share}% of all</small></span></a></li>`).join('')}</ul>
    ${rows.length > ui.shown ? '<button type="button" class="btn" data-act="more-vendors">Show more vendors</button>' : ''}`;
}

const vendors = () => `
  <div class="head"><h1>Vendors</h1><a class="btn small" href="#/vendor/new">Add vendor</a></div>
  ${buyTabs('vendors')}
  ${db.noVendors ? OLD_SCRIPT : ''}
  <input type="search" id="vq" placeholder="Name, phone or what they sell" aria-label="Search vendors" value="${esc(ui.vq)}">
  <div class="chips" role="group" aria-label="Sort vendors">${['Most spent', 'Most recent'].map(s => `<button type="button" data-act="vsort" data-sort="${s}" aria-pressed="${ui.vsort === s}">${s}</button>`).join('')}</div>
  <div id="list">${vendorList()}</div>`;

const purchaseRow = (p, showVendor) => {
  const shot = L.photoIds(p.photos)[0];
  return `<li><a href="#/purchase/${esc(p.id)}">${shot ? `<span class="photo mini"><img data-photo="${esc(shot)}" alt=""></span>` : ''}<span class="grow"><b>${esc(p.item || 'No item name')}</b><small>${esc([p.quantity, showVendor && vendorName(p), showVendor && p.category, dayName(p.date)].filter(Boolean).join(', '))}</small></span><b>${L.rs(p.amount)}</b></a></li>`;
};

function vendor(id) {
  const v = db.vendors.find(x => x.id === id);
  if (!v) return missing('vendor', '#/vendors');
  const p = L.vendorProfile(v, db.purchases);
  const line = (k, text) => text ? `<div><dt>${k}</dt><dd>${esc(text)}</dd></div>` : '';
  const shots = [...L.photoIds(v.photos).map(x => [x, v.name]), ...p.purchases.flatMap(b => L.photoIds(b.photos).map(x => [x, b.item]))];
  const wa = L.waNumber(v.phone);
  const contact = line('Contact person', v.contact) + line('Phone', v.phone) + line('Social media', v.social) + line('Address', v.address);
  return `
  <a class="back" href="#/vendors">Back to vendors</a>
  <div class="who big">${initial(v)}<span><h1>${esc(v.name)}</h1><small>Vendor ID ${esc(v.vendorNo)}</small></span></div>
  <div class="trio"><a class="btn primary" href="#/purchase/new/${esc(id)}">Add purchase</a>${v.phone ? `<a class="btn" href="tel:${esc(v.phone.replace(/[^\d+]/g, ''))}">Call</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${wa}">WhatsApp</a>` : ''}</div>
  <section><h2>At a glance</h2>
    <div class="facts">
      <div><b>${p.count}</b>Purchases</div><div><b>${L.rs(p.spent)}</b>Total spent</div>
      <div><b>${L.rs(p.average)}</b>Average purchase</div><div><b>${p.share}%</b>Of all your purchases</div>
    </div>
    <dl class="lines">${line('What they sell', v.sells)}${line('Last purchase', p.last && C.dayBoth(p.last, ui.cal))}${line('Buying since', p.first && dayName(p.first))}</dl></section>
  <section><h2>What you bought</h2>${rankList(p.items, L.rs, 'Nothing bought from this vendor yet.')}</section>
  <section><h2>Sample photos</h2>${shots.length ? `<div class="gallery">${shots.slice(0, 30).map(([x, text]) => `<figure>${photoImg(x, text || 'Sample photo')}<figcaption>${esc(text)}</figcaption></figure>`).join('')}</div>` : '<p>No photos yet. Add them to a purchase, or to this vendor with Edit vendor.</p>'}</section>
  ${v.notes ? `<section><h2>Notes</h2><p>${esc(v.notes)}</p></section>` : ''}
  ${contact ? `<section><h2>Contact</h2><dl class="lines">${contact}</dl></section>` : ''}
  ${p.count ? `<section><h2>Purchase history</h2><ul class="plain">${p.purchases.map(x => purchaseRow(x, false)).join('')}</ul></section>` : ''}
  <div class="pair"><a class="btn" href="#/vendor/${esc(id)}/edit">Edit vendor</a>${p.count ? '' : `<button type="button" class="btn danger" data-act="delete" data-table="vendors" data-id="${esc(id)}">Delete vendor</button>`}</div>`;
}

function vendorForm(id) {
  const old = id && db.vendors.find(x => x.id === id);
  if (id && !old) return missing('vendor', '#/vendors');
  const v = old || {};
  return `
  <a class="back" href="#/vendor${old ? '/' + esc(id) : 's'}">Back</a>
  <h1>${old ? `Edit ${esc(v.vendorNo)}` : 'Add vendor'}</h1>
  <form id="vendor-form" data-id="${esc(v.id || newId())}" ${old ? '' : 'data-new'}>
    ${field('Vendor or shop name', 'name', v.name, 'autocomplete="off" autocapitalize="words" required')}
    ${field('What they sell', 'sells', v.sells, 'autocomplete="off"')}
    ${field('Contact person', 'contact', v.contact, 'autocomplete="off" autocapitalize="words"')}
    ${field('Phone number', 'phone', v.phone, 'type="tel" autocomplete="off"')}
    ${field('Social media username / details', 'social', v.social, 'autocomplete="off" autocapitalize="none"')}
    <label class="field">Full address<textarea name="address" rows="2">${esc(v.address)}</textarea></label>
    ${photoField(v.photos)}
    <label class="field">Notes<textarea name="notes" rows="3" placeholder="Rates, credit terms, quality">${esc(v.notes)}</textarea></label>
    <button class="btn primary">${old ? 'Save changes' : 'Save vendor'}</button>
  </form>`;
}

const vendorMatches = q => L.searchVendors(db.vendors, q).filter(v => !L.sameName(v.name, q)).slice(0, 4)
  .map(v => `<button type="button" class="who" data-act="pick-vendor" data-no="${esc(v.vendorNo)}">${initial(v)}<span><b>${esc(v.name)}</b><small>${esc(v.vendorNo)}${v.sells ? `, ${esc(v.sells)}` : ''}</small></span></button>`).join('');

const missing = (what, back) => `<h1>Not found</h1><p class="empty">This ${what} is no longer in the Google Sheet. <a href="${back}">Go back</a></p>`;

/* ---------- Forms ---------- */

const field = (label, name, value, attrs = '') => `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const money = (label, name, value, attrs = '') => field(label, name, value || '', `type="number" inputmode="decimal" min="0" step="any" placeholder="0" ${attrs}`);
const options = (list, chosen, blank) => `<option value="">${blank}</option>` + list.map(([v, text]) => `<option value="${v}" ${v === chosen ? 'selected' : ''}>${text}</option>`).join('');
const dayOptions = (y, m, chosen) => options(Array.from({ length: C.bsMonthDays(y, m) }, (_, i) => [i + 1, i + 1]), chosen, 'Day');
/** One date shown in both calendars. Only the AD input has a name, so only AD is saved. */
function dateField(label, name, iso, attrs = '') {
  const b = C.toBs(iso) || {};
  return `<div class="date" data-date>${field(label + ' (AD)', name, iso, `type="date" ${attrs}`)}
    <div class="bs" role="group" aria-label="${label} (BS)"><b>BS</b>
      <select data-bs="d" aria-label="BS day">${dayOptions(b.y, b.m, b.d)}</select>
      <select data-bs="m" aria-label="BS month">${options(C.BS_MONTHS.map((n, i) => [i + 1, n]), b.m, 'Month')}</select>
      <select data-bs="y" aria-label="BS year">${options(C.BS_YEARS.map(n => [n, n]), b.y, 'Year')}</select></div></div>`;
}

/** Keeps the AD input and the BS selects of one date in step. */
function syncDate(box, from) {
  const ad = box.querySelector('input'), [d, m, y] = ['d', 'm', 'y'].map(k => box.querySelector(`[data-bs=${k}]`));
  if (from === ad) {
    const b = C.toBs(ad.value);
    y.value = b?.y ?? ''; m.value = b?.m ?? '';
    d.innerHTML = dayOptions(b?.y, b?.m, b?.d);
  } else if (!from.value) {
    ad.value = y.value = m.value = d.value = '';
  } else {
    const now = C.toBs(C.today());
    if (!y.value && now) y.value = now.y;
    if (!m.value && now) m.value = now.m;
    const last = C.bsMonthDays(+y.value, +m.value);
    d.innerHTML = dayOptions(+y.value, +m.value, Math.min(+d.value, last));
    ad.value = C.toAd(+y.value, +m.value, +d.value);
  }
  d.required = Boolean(y.value && !d.value); // a half-chosen BS date cannot be saved
}

const radios = (label, name, options, value) => `<fieldset><legend>${label}</legend><div class="chips wrap">${options.map(x => `<label><input type="radio" name="${name}" value="${esc(x)}" ${x === value ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div></fieldset>`;
/** Keeps a value typed straight into the sheet selectable even if it is not a standard option. */
const withValue = (list, v) => v && !list.includes(v) ? [...list, v] : list;

function orderForm(id, forCustomer) {
  const old = id && db.orders.find(x => x.id === id);
  if (id && !old) return missing('order', '#/orders');
  let draft = null;
  if (!id) { try { draft = JSON.parse(sessionStorage.getItem(DRAFT)); } catch { /* start clean */ } }
  const c = !id && db.customers.find(x => x.id === forCustomer);
  if (c && draft?.customerNo !== c.customerNo) {
    draft = { orderDate: C.today(), status: 'New', customerNo: c.customerNo, deliveryType: c.deliveryType, measurements: L.sizeLines(c.measurements).length === 1 ? L.sizeLines(c.measurements)[0] : '', ...Object.fromEntries(PERSON.map(k => [k, c[k]])) };
  }
  const o = old || draft || { orderDate: C.today(), status: 'New' };
  const products = [...new Set(db.orders.map(x => x.product).filter(Boolean))].slice(-100);
  return `
  ${old ? `<a class="back" href="#/order/${esc(id)}">Back to order</a>` : ''}
  <h1>${old ? `Edit ${esc(o.orderNo)}` : 'New order'}</h1>
  <form id="order-form" data-id="${esc(o.id || newId())}" ${old ? '' : 'data-new'}>
    ${dateField('Order date', 'orderDate', o.orderDate, 'required')}
    ${radios('Ordered via', 'media', withValue(L.MEDIA, o.media), o.media)}
    <h2>Customer information</h2>
    <input type="hidden" name="customerNo" value="${esc(o.customerNo)}">
    <div id="find-box" ${byNo(o.customerNo) || !db.customers.length ? 'hidden' : ''}><label class="field">Find an existing customer<input type="search" id="find" placeholder="Name, mobile number or customer ID" autocomplete="off"></label></div>
    <div id="who" aria-live="polite">${linkedBox(o.customerNo)}</div>
    ${field('Phone number', 'phone', o.phone, 'type="tel" autocomplete="off" required')}
    ${field('Full name', 'name', o.name, 'autocomplete="off" autocapitalize="words" required')}
    ${field('Social media username / details', 'social', o.social, 'autocomplete="off" autocapitalize="none"')}
    <div class="pair">${field('Alternative phone', 'altPhone', o.altPhone, 'type="tel" autocomplete="off"')}${field('Age', 'age', o.age, 'inputmode="numeric" autocomplete="off"')}</div>
    <label class="field">Full address<textarea name="address" rows="2">${esc(o.address)}</textarea></label>
    <h2>Order and product details</h2>
    ${field('Product name', 'product', o.product, 'list="products" autocomplete="off" required')}
    <datalist id="products">${products.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <label class="field">Description / special instructions<textarea name="description" rows="3" placeholder="Colour, style, special requests">${esc(o.description)}</textarea></label>
    ${photoField(o.photos, 'Design or sample photos', db.noSizes)}
    ${sizeSection(o)}
    <h2>Delivery and dispatch</h2>
    ${radios('Delivery type', 'deliveryType', withValue(L.DELIVERY, o.deliveryType), o.deliveryType)}
    ${dateField('Dispatch date', 'dispatchDate', o.dispatchDate)}
    <label class="field">Status<select name="status">${L.STATUSES.map(s => `<option ${s === L.statusOf(o) ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    ${field('Courier / tracking no', 'trackingNo', o.trackingNo, 'autocomplete="off"')}
    <h2>Payment breakdown</h2>
    <div class="pair">${money('Total amount', 'total', o.total, 'required')}${money('Delivery charge', 'deliveryCharge', o.deliveryCharge)}</div>
    <div class="pair">${money('Paid (advance)', 'advance', o.advance)}${old ? money('Balance received', 'received', o.received) : ''}</div>
    <p class="due-line"><span>Balance due</span><output id="due">${L.rs(L.balance(o))}</output></p>
    <button class="btn primary">${old ? 'Save changes' : 'Save order'}</button>
    ${old ? '' : '<button type="button" class="link" data-act="clear">Clear form</button>'}
  </form>`;
}

function purchases() {
  const list = db.purchases.filter(p => C.monthOf(p.date, ui.cal) === ui.month).sort((a, b) => b.date.localeCompare(a.date));
  const last = ui.month >= thisMonth();
  return `
  <div class="head"><h1>Purchases</h1><a class="btn small" href="#/purchase/new">Add purchase</a></div>
  ${buyTabs('purchases')}
  <div class="month">
    <button type="button" class="icon" data-act="step" data-n="-1" aria-label="Previous month">‹</button>
    <h2>${monthName(ui.month)}<small>${C.otherRange(ui.month, ui.cal)}</small></h2>
    <button type="button" class="icon" data-act="step" data-n="1" aria-label="Next month" ${last ? 'disabled' : ''}>›</button>
  </div>
  ${list.length ? `<section><p class="due-line"><span>Total purchases</span><output>${L.rs(list.reduce((t, p) => t + L.num(p.amount), 0))}</output></p>
  <ul class="plain">${list.map(p => purchaseRow(p, true)).join('')}</ul></section>`
    : `<p class="empty">Nothing bought in ${monthName(ui.month)}. Add fabric, stock, packaging and other business costs here.</p>`}`;
}

function purchaseForm(id, forVendor) {
  const old = id !== 'new' && db.purchases.find(x => x.id === id);
  if (id !== 'new' && !old) return missing('purchase', '#/purchases');
  const from = db.vendors.find(v => v.id === forVendor);
  const p = old || { date: C.today(), supplier: from?.name, vendorNo: from?.vendorNo };
  const known = vendorByNo(p.vendorNo);
  return `
  <a class="back" href="#/purchases">Back to purchases</a>
  <h1>${old ? 'Edit purchase' : 'Add purchase'}</h1>
  <form id="purchase-form" data-id="${esc(p.id || newId())}" ${old ? '' : 'data-new'}>
    ${dateField('Date', 'date', p.date, 'required')}
    ${field('What did you buy?', 'item', p.item, 'autocomplete="off" required')}
    <div class="pair">${money('Amount', 'amount', p.amount, 'required')}${field('Quantity', 'quantity', p.quantity, 'autocomplete="off" placeholder="5 metres"')}</div>
    ${radios('Category', 'category', withValue(L.CATEGORIES, p.category), p.category)}
    ${field('Vendor or shop name', 'supplier', vendorName(p), 'autocomplete="off" autocapitalize="words"')}
    <div id="vendor-matches" aria-live="polite">${old && known ? `<a href="#/vendor/${esc(known.id)}">See everything from ${esc(known.name)}</a>` : ''}</div>
    ${photoField(p.photos)}
    <label class="field">Note<textarea name="note" rows="2">${esc(p.note)}</textarea></label>
    <button class="btn primary">${old ? 'Save changes' : 'Save purchase'}</button>
    ${old ? `<button type="button" class="btn danger" data-act="delete" data-table="purchases" data-id="${esc(id)}">Delete purchase</button>` : ''}
  </form>`;
}

/* ---------- Settings ---------- */

function settings() {
  const c = store.connection;
  if (c && !store.demo) {
    return `<h1>Settings</h1><section><h2>Google Sheet</h2>
      <p>Connected. ${db.syncedAt ? `Last updated ${new Date(db.syncedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
      <p>Everything is stored in your Google Sheet. This phone keeps a copy so you can look things up without internet.</p>
      <button type="button" class="btn" data-act="refresh">Refresh now</button>
      <button type="button" class="btn danger" data-act="disconnect">Disconnect this phone</button></section>`;
  }
  return `<h1>Connect your Google Sheet</h1>
  <form id="connect-form">
    <p>You do this once on each phone. The README explains where to find both.</p>
    <label class="field">Web app address<input name="url" type="url" required autocomplete="off" placeholder="https://script.google.com/macros/s/.../exec"></label>
    <label class="field">Passcode<input name="passcode" type="password" required autocomplete="current-password"></label>
    <button class="btn primary">Connect</button>
    ${store.demo ? '' : '<button type="button" class="btn" data-act="demo">Look around with sample data</button>'}
  </form>`;
}

/* ---------- Routing ---------- */

const editing = () => Boolean(main.querySelector('form'));

const markCalendar = () => document.querySelectorAll('[data-act=cal]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cal === ui.cal));

function render(keepScroll = false) {
  const y = scrollY;
  const ready = store.connection || store.demo;
  const [, page = 'home', id, sub] = (location.hash || '#/home').split('/');
  const views = {
    home, orders, customers, purchases, settings,
    new: () => orderForm(null, id),
    customer: () => id === 'new' ? customerForm() : sub === 'edit' ? customerForm(id) : customer(id),
    order: () => sub === 'edit' ? orderForm(id) : order(id),
    vendors,
    vendor: () => id === 'new' ? vendorForm() : sub === 'edit' ? vendorForm(id) : vendor(id),
    purchase: () => purchaseForm(id || 'new', sub),
  };
  main.innerHTML = ready ? (Object.hasOwn(views, page) ? views[page]() : home()) : settings();
  const tab = { order: 'orders', customer: 'customers', purchase: 'purchases', vendor: 'purchases', vendors: 'purchases' }[page] || page;
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#/' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const orderEl = main.querySelector('#order-form');
  if (orderEl) showSaved(orderEl, byNo(orderEl.elements.customerNo.value));
  loadPhotos();
  markCalendar();
  document.body.classList.toggle('locked', !ready);
  document.querySelector('#demo').hidden = !store.demo;
  scrollTo(0, keepScroll ? y : 0);
}

async function sync(loud) {
  if (!store.connection || store.demo) { if (loud) toast('This is sample data, so there is nothing to refresh.'); return; }
  const b = document.querySelector('#refresh');
  b.classList.add('spin'); b.disabled = true;
  try {
    await store.refresh();
    if (!editing()) render(true);
    if (loud) toast('Up to date');
  } catch (e) {
    toast(e.message + (db.syncedAt ? ' Showing the last saved copy.' : ''), true);
  } finally { b.classList.remove('spin'); b.disabled = false; }
}

async function setStatus(button, id, status) {
  const change = { id, status };
  if (status === 'Dispatched') change.dispatchDate = C.today();
  if (await busy(button, 'Saving', () => store.save('orders', change))) toast(`Marked as ${status.toLowerCase()}`);
  render(true);
}

const actions = {
  month: b => { ui.month = b.dataset.month; render(true); main.querySelector(`[data-month="${ui.month}"]`)?.focus({ preventScroll: true }); },
  step: b => { ui.month = C.addMonths(ui.month, Number(b.dataset.n)); render(true); },
  cal: b => {
    if (b.dataset.cal === ui.cal) return;
    ui.month = C.convertMonth(ui.month, ui.cal, b.dataset.cal);
    ui.cal = b.dataset.cal;
    localStorage.setItem(CAL, ui.cal);
    if (editing()) markCalendar(); else render(true); // a form shows both calendars already, so typed text stays put
  },
  span: b => { ui.span = Number(b.dataset.n); render(true); },
  table: () => { ui.table = !ui.table; render(true); },
  'open-status': b => { ui.status = b.dataset.status; ui.q = ''; ui.shown = 40; go('#/orders'); },
  filter: b => {
    ui.status = b.dataset.status; ui.shown = 40;
    main.querySelectorAll('[data-act=filter]').forEach(x => x.setAttribute('aria-pressed', x === b));
    main.querySelector('#list').innerHTML = orderList();
  },
  more: () => { ui.shown += 40; main.querySelector('#list').innerHTML = orderList(); },
  group: b => {
    ui.group = b.dataset.group; ui.shown = 40;
    main.querySelectorAll('[data-act=group]').forEach(x => x.setAttribute('aria-pressed', x === b));
    main.querySelector('#list').innerHTML = customerList();
  },
  'more-customers': () => { ui.shown += 40; main.querySelector('#list').innerHTML = customerList(); },
  pick: b => pick(b.closest('form'), byNo(b.dataset.no)),
  unlink: b => {
    const form = b.closest('form');
    form.elements.customerNo.value = '';
    if ('new' in form.dataset) { PERSON.forEach(k => { form.elements[k].value = ''; }); useSizes(form, ''); }
    showSaved(form, null);
    showLinked(form);
    form.querySelector('#find-box').hidden = false;
    form.querySelector('#find').focus();
    keepDraft(form);
  },
  tab: b => go('#/' + b.dataset.to),
  vsort: b => {
    ui.vsort = b.dataset.sort; ui.shown = 40;
    main.querySelectorAll('[data-act=vsort]').forEach(x => x.setAttribute('aria-pressed', x === b));
    main.querySelector('#list').innerHTML = vendorList();
  },
  'more-vendors': () => { ui.shown += 40; main.querySelector('#list').innerHTML = vendorList(); },
  'pick-vendor': b => { b.closest('form').elements.supplier.value = vendorByNo(b.dataset.no).name; main.querySelector('#vendor-matches').innerHTML = ''; },
  'use-sizes': b => {
    const form = b.closest('form');
    useSizes(form, L.sizeLines(byNo(form.elements.customerNo.value)?.measurements)[Number(b.dataset.n)]);
    keepDraft(form);
  },
  'add-sizes': b => {
    b.insertAdjacentHTML('beforebegin', sizeFold('', 'Another person', true));
    const name = b.previousElementSibling.querySelector('[data-part=person]');
    name.value = ''; name.focus();
  },
  'drop-photo': b => { picked.splice(Number(b.dataset.n), 1); showPhotos(); },
  view: b => {
    const src = b.querySelector('img').src;
    if (!src) return;
    viewer.querySelector('img').src = src;
    viewer.showModal();
  },
  status: b => setStatus(b, b.dataset.id, b.dataset.status),
  received: async b => {
    const o = db.orders.find(x => x.id === b.dataset.id);
    if (await busy(b, 'Saving', () => store.save('orders', { id: o.id, received: L.num(o.received) + L.balance(o) }))) { toast('Payment recorded'); render(true); }
  },
  delete: async b => {
    const { table, id } = b.dataset, what = { orders: 'order', customers: 'customer', purchases: 'purchase', vendors: 'vendor' }[table];
    if (!confirm(`Delete this ${what}? It is removed from the Google Sheet too.${what === 'order' ? ' To keep a record, set it to Cancelled instead.' : ''}`)) return;
    if (await busy(b, 'Deleting', () => store.remove(table, id))) { toast(`${what[0].toUpperCase()}${what.slice(1)} deleted`); go('#/' + table); }
  },
  clear: () => { sessionStorage.removeItem(DRAFT); render(); },
  refresh: () => sync(true),
  demo: () => { store.startDemo(); go('#/home'); render(); },
  disconnect: () => {
    if (confirm('Disconnect this phone? Your Google Sheet keeps all its data.')) { store.disconnect(); sessionStorage.removeItem(DRAFT); render(); }
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (b) actions[b.dataset.act]?.(b);
});

function keepDraft(form) {
  if ('new' in form.dataset) sessionStorage.setItem(DRAFT, JSON.stringify(values(form)));
}

function values(form) {
  const v = { ...Object.fromEntries(new FormData(form)), id: form.dataset.id };
  const boxes = [...form.querySelectorAll('.sizes')];
  if (boxes.length) v.measurements = boxes.reduce((text, b) => L.mergeSizes(text, readSizes(b)), '');
  return v;
}

main.addEventListener('input', e => {
  if (e.target.id === 'q') { ui.q = e.target.value; ui.shown = 40; main.querySelector('#list').innerHTML = orderList(); return; }
  if (e.target.id === 'cq') { ui.cq = e.target.value; ui.shown = 40; main.querySelector('#list').innerHTML = customerList(); return; }
  if (e.target.id === 'vq') { ui.vq = e.target.value; ui.shown = 40; main.querySelector('#list').innerHTML = vendorList(); return; }
  if (e.target.name === 'supplier') { main.querySelector('#vendor-matches').innerHTML = e.target.value.trim() ? vendorMatches(e.target.value) : ''; return; }
  const box = e.target.closest('[data-date]');
  if (box) syncDate(box, e.target);
  const form = e.target.form;
  if (form?.id !== 'order-form') return;
  if (e.target.id === 'find') {
    const q = e.target.value.trim();
    form.querySelector('#who').innerHTML = q ? matchBox(L.searchCustomers(db.customers, q), 'Tap to choose') || '<p class="count">No customer found. Fill in the details to add a new one.</p>' : '';
    return;
  }
  if (e.target.name === 'phone' && !byNo(form.elements.customerNo.value)) {
    form.querySelector('#who').innerHTML = matchBox(db.customers.filter(c => L.hasPhone(c, e.target.value)), 'This number is already used by');
  }
  const v = values(form);
  form.querySelector('#due').textContent = L.rs(L.balance(v));
  keepDraft(form);
});

main.addEventListener('keydown', e => {
  if (e.target.id !== 'find' || e.key !== 'Enter') return;
  e.preventDefault(); // Enter chooses the first match instead of saving the order
  main.querySelector('#who [data-act=pick]')?.click();
});

main.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'photo-file') { addFiles([...t.files]); return; }
  // A new order for somebody else: never carry over the sizes that were filled in for the first person.
  if (t.dataset.part === 'person' && t.form.id === 'order-form' && 'new' in t.form.dataset) {
    const form = t.form, box = t.closest('.sizes'); // loading other sizes replaces this field
    const before = L.parseSizes(box.dataset.was);
    if (!before || L.sameName(before.person, t.value)) return;
    const own = L.sizeLines(byNo(form.elements.customerNo.value)?.measurements).find(l => L.sameName(L.parseSizes(l).person, t.value));
    if (own) useSizes(form, own);
    else {
      box.querySelectorAll('[data-size]').forEach(i => { if (i.value === (before.values[i.dataset.size] || '')) i.value = ''; });
      const other = box.querySelector('[data-part=other]');
      if (other.value === before.other) other.value = '';
      box.dataset.was = '';
    }
    keepDraft(form);
    return;
  }
  if (t.dataset.act === 'pick-status') { setStatus(t, t.dataset.id, t.value); return; }
  // A known number with no name typed yet: choose that customer straight away.
  if (t.name === 'phone' && t.form.id === 'order-form' && 'new' in t.form.dataset && !t.form.elements.name.value && !t.form.elements.customerNo.value) {
    const known = db.customers.filter(c => L.hasPhone(c, t.value));
    if (known.length === 1) { pick(t.form, known[0]); toast(`Returning customer ${known[0].customerNo}`); }
  }
});

main.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('.primary');
  if (button.disabled) return;
  if (form.id === 'connect-form') {
    const url = form.elements.url.value.trim(), pass = form.elements.passcode.value.trim();
    if (!store.validUrl(url)) { toast('That address is not right. It starts with https://script.google.com/ and ends with /exec.', true); return; }
    if (await busy(button, 'Connecting', () => store.connect(url, pass))) { toast('Connected'); go('#/home'); render(); }
    return;
  }
  const rec = values(form), isNew = 'new' in form.dataset;
  for (const f of ['total', 'deliveryCharge', 'advance', 'received', 'amount']) if (f in rec) rec[f] = L.num(rec[f]);
  if (isNew) rec.isNew = true;
  const table = { 'order-form': 'orders', 'customer-form': 'customers', 'purchase-form': 'purchases', 'vendor-form': 'vendors' }[form.id];
  const before = db.customers.length, vendorsBefore = db.vendors.length;
  const shots = form.querySelector('#photos') ? picked : null;
  let saved;
  if (!await busy(button, 'Saving', async () => {
    if (shots) {
      const fresh = shots.filter(p => !p.id);
      for (const [i, p] of fresh.entries()) {
        button.textContent = `Uploading photo ${i + 1} of ${fresh.length}`;
        p.id = await store.addPhoto(p.src); // kept, so trying again does not upload it twice
      }
      button.textContent = 'Saving';
      rec.photos = shots.map(p => p.id).join('\n');
    }
    saved = await store.save(table, rec);
  })) return;
  if (table === 'orders') {
    if (isNew) sessionStorage.removeItem(DRAFT);
    toast(isNew ? `Order ${saved.orderNo} saved${db.customers.length > before ? `. New customer ${saved.customerNo}` : ''}` : 'Changes saved');
    go('#/order/' + saved.id);
  } else if (table === 'customers') {
    toast(isNew ? `Customer ${saved.customerNo} saved` : 'Changes saved');
    go('#/customer/' + saved.id);
  } else if (table === 'vendors') {
    toast(isNew ? `Vendor ${saved.vendorNo} saved` : 'Changes saved');
    go('#/vendor/' + saved.id);
  } else {
    ui.month = C.monthOf(saved.date, ui.cal) || ui.month;
    toast(`${isNew ? 'Purchase saved' : 'Changes saved'}${db.vendors.length > vendorsBefore ? `. New vendor ${saved.vendorNo}` : ''}`);
    go('#/purchases');
  }
});

addEventListener('hashchange', () => render());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - (db.syncedAt || 0) > 60000) sync(false);
});

store.loadCache();
render();
sync(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the app works without it */ });
