/**
 * Vastrakala: Google Sheets backend.
 * Paste this whole file into Extensions > Apps Script of your Google Sheet.
 * Setup steps are in README.md.
 */

const STATUSES = ['New', 'Preparing', 'Dispatched', 'Delivered', 'Cancelled', 'Returned'];

// [field used by the app, column heading in the sheet, type]
const TABLES = {
  orders: {
    sheet: 'Orders',
    cols: [
      ['orderNo', 'Order no', 'text'],
      ['orderDate', 'Order date', 'date'],
      ['media', 'Ordered via', 'text'],
      ['name', 'Full name', 'text'],
      ['social', 'Social media username', 'text'],
      ['phone', 'Phone number', 'text'],
      ['altPhone', 'Alternative phone', 'text'],
      ['age', 'Age', 'text'],
      ['address', 'Full address', 'text'],
      ['product', 'Product name', 'text'],
      ['description', 'Description', 'text'],
      ['deliveryType', 'Delivery type', 'text'],
      ['dispatchDate', 'Dispatch date', 'date'],
      ['trackingNo', 'Courier / tracking no', 'text'],
      ['status', 'Status', 'text'],
      ['total', 'Total amount', 'number'],
      ['deliveryCharge', 'Delivery charge', 'number'],
      ['advance', 'Paid (advance)', 'number'],
      ['received', 'Balance received', 'number'],
      ['balance', 'Balance due', 'formula'],
      ['history', 'Status history', 'system'],
      ['id', 'ID (do not edit)', 'system'],
      ['customerNo', 'Customer ID', 'text'],
    ],
  },
  customers: {
    sheet: 'Customers',
    cols: [
      ['customerNo', 'Customer ID', 'text'],
      ['name', 'Full name', 'text'],
      ['phone', 'Phone number', 'text'],
      ['altPhone', 'Alternative phone', 'text'],
      ['social', 'Social media username', 'text'],
      ['age', 'Age', 'text'],
      ['address', 'Full address', 'text'],
      ['deliveryType', 'Delivery type', 'text'],
      ['notes', 'Notes', 'text'],
      ['id', 'ID (do not edit)', 'system'],
    ],
  },
  purchases: {
    sheet: 'Purchases',
    cols: [
      ['date', 'Date', 'date'],
      ['item', 'Item', 'text'],
      ['category', 'Category', 'text'],
      ['supplier', 'Supplier', 'text'],
      ['amount', 'Amount', 'number'],
      ['note', 'Note', 'text'],
      ['id', 'ID (do not edit)', 'system'],
    ],
  },
};

// Tables whose rows get a running number: [field, prefix]
const NUMBERED = { orders: ['orderNo', 'VK-'], customers: ['customerNo', 'VC-'] };

// Customer details that are copied from an order
const CONTACT = ['name', 'phone', 'altPhone', 'social', 'age', 'address', 'deliveryType'];

/* ---------- Menu inside the Google Sheet ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Vastrakala')
    .addItem('Set up / change passcode', 'setup')
    .addToUi();
}

function setup() {
  Object.keys(TABLES).forEach(openTable_);
  const ui = SpreadsheetApp.getUi();
  const answer = ui.prompt('Vastrakala passcode',
    'Choose a passcode of at least 8 characters. You will type it once on each phone.',
    ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  const code = answer.getResponseText().trim();
  if (code.length < 8) {
    ui.alert('That passcode is too short, so nothing was changed. Run this again with 8 or more characters.');
    return;
  }
  PropertiesService.getScriptProperties().setProperty('PASSCODE', code);
  ui.alert('Passcode saved. The Orders, Customers and Purchases tabs are ready.');
}

/* ---------- Web app ---------- */

function doGet() {
  return ContentService.createTextOutput('Vastrakala backend is running. Paste this page\'s address into the app.');
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const saved = PropertiesService.getScriptProperties().getProperty('PASSCODE');
    if (!saved) return reply_({ ok: false, code: 'setup', error: 'No passcode is set yet. In the Google Sheet, use the menu Vastrakala > Set up.' });
    if (String(req.passcode || '') !== saved) {
      Utilities.sleep(1500); // slows down guessing
      return reply_({ ok: false, code: 'passcode', error: 'Wrong passcode.' });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const result = handle_(req);
      SpreadsheetApp.flush();
      return reply_({ ok: true, data: result });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply_({ ok: false, code: 'error', error: String(err && err.message || err) });
  }
}

function handle_(req) {
  if (req.action === 'list') {
    const orders = readTable_('orders');
    return { orders: orders, purchases: readTable_('purchases'), customers: linkOldOrders_(orders) };
  }
  if (!Object.prototype.hasOwnProperty.call(TABLES, req.table)) throw new Error('Unknown table.');
  if (req.action === 'save') return saveRecord_(req.table, req.record || {});
  if (req.action === 'delete') return deleteRecord_(req.table, req.id);
  throw new Error('Unknown action.');
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Sheet access ---------- */

/** Opens a tab, creating it or any missing column. Columns are found by heading, so they can be reordered. */
function openTable_(name) {
  const def = TABLES[name];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(def.sheet);
  if (!sheet) sheet = ss.insertSheet(def.sheet);

  const width = sheet.getLastColumn();
  const headers = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
  const col = {};
  def.cols.forEach(function (c) {
    let at = headers.indexOf(c[1]);
    if (at < 0) {
      headers.push(c[1]);
      at = headers.length - 1;
      if (at + 1 > sheet.getMaxColumns()) sheet.insertColumnAfter(sheet.getMaxColumns());
      sheet.getRange(1, at + 1).setValue(c[1]).setFontWeight('bold');
      const body = sheet.getRange(2, at + 1, sheet.getMaxRows() - 1, 1);
      if (c[2] === 'date') body.setNumberFormat('yyyy-mm-dd');
      if (c[2] === 'number' || c[2] === 'formula') body.setNumberFormat('#,##0.##');
      if (c[0] === 'status') {
        body.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(true).build());
      }
      sheet.setFrozenRows(1);
    }
    col[c[0]] = at;
  });
  return { sheet: sheet, def: def, col: col, width: headers.length, tz: ss.getSpreadsheetTimeZone() };
}

function rows_(t) {
  const last = t.sheet.getLastRow();
  return last < 2 ? [] : t.sheet.getRange(2, 1, last - 1, t.width).getValues();
}

function readTable_(name) {
  const t = openTable_(name);
  const rows = rows_(t);
  const numbered = NUMBERED[name];
  let next = numbered ? nextNo_(t, rows, numbered) : 0;
  const out = [];
  rows.forEach(function (row, i) {
    const typed = t.def.cols.some(function (c) { return c[2] !== 'formula' && row[t.col[c[0]]] !== ''; });
    if (!typed) return;
    // Rows typed or pasted straight into the sheet get their ID here.
    if (!row[t.col.id]) {
      row[t.col.id] = Utilities.getUuid();
      writeCell_(t, i + 2, 'id', row[t.col.id]);
      if (numbered && !row[t.col[numbered[0]]]) {
        row[t.col[numbered[0]]] = formatNo_(numbered[1], next++);
        writeCell_(t, i + 2, numbered[0], row[t.col[numbered[0]]]);
      }
      if (name === 'orders') writeBalance_(t, i + 2);
    }
    out.push(toRecord_(t, row));
  });
  return out;
}

function toRecord_(t, row) {
  const rec = {};
  t.def.cols.forEach(function (c) {
    const v = row[t.col[c[0]]];
    if (c[2] === 'formula') return; // the app works this out itself
    if (c[2] === 'number') rec[c[0]] = toNumber_(v);
    else if (v instanceof Date) rec[c[0]] = Utilities.formatDate(v, t.tz, 'yyyy-MM-dd');
    else rec[c[0]] = String(v);
  });
  return rec;
}

function saveRecord_(name, input) {
  const id = String(input.id || '');
  if (!/^[\w-]{8,64}$/.test(id)) throw new Error('This record has no valid ID.');
  const t = openTable_(name);
  const rows = rows_(t);
  const index = rows.findIndex(function (r) { return String(r[t.col.id]) === id; });
  const isNew = index < 0;
  if (isNew && !input.isNew) throw new Error('This entry is no longer in the Google Sheet. Refresh the app.');
  const old = isNew ? {} : toRecord_(t, rows[index]);

  // Only fields that were sent are changed.
  const change = {};
  t.def.cols.forEach(function (c) {
    const f = c[0];
    if (c[2] === 'system' || c[2] === 'formula' || f === 'orderNo' || f === 'customerNo' || input[f] === undefined) return;
    if (c[2] === 'number') {
      const n = input[f] === '' ? 0 : Number(input[f]);
      if (!isFinite(n) || n < 0) throw new Error(c[1] + ' must be a number of 0 or more.');
      change[f] = n;
    } else if (c[2] === 'date') {
      const d = String(input[f] || '');
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(c[1] + ' is not a valid date.');
      change[f] = d;
    } else {
      change[f] = String(input[f] === null ? '' : input[f]).slice(0, 2000);
    }
  });

  let customer = null;
  if (name === 'customers') {
    const now = Object.assign({}, old, change);
    if (!phoneKey_(now.phone) || !nameKey_(now.name)) throw new Error('A customer needs a name and a phone number.');
    const twin = rows.map(function (r) { return toRecord_(t, r); })
      .find(function (c) { return c.id !== id && sameCustomer_(c, now); });
    if (twin) throw new Error('This customer already exists as ' + twin.customerNo + '.');
  }
  if (name === 'orders') {
    if (change.status !== undefined && STATUSES.indexOf(change.status) < 0) throw new Error('Unknown status.');
    if (isNew && !change.status) change.status = 'New';
    if (change.status && change.status !== old.status) {
      const line = Utilities.formatDate(new Date(), t.tz, 'yyyy-MM-dd HH:mm') + ' ' + change.status;
      change.history = old.history ? old.history + '\n' + line : line;
    }
    // A plain status or payment update never touches the customer.
    if (isNew || change.name !== undefined || change.phone !== undefined) {
      const chosen = input.customerNo !== undefined ? String(input.customerNo) : old.customerNo;
      customer = linkCustomer_(openCustomers_(), Object.assign({}, old, change), chosen, isNew);
      change.customerNo = customer ? customer.customerNo : '';
    }
  }
  if (isNew && NUMBERED[name]) change[NUMBERED[name][0]] = formatNo_(NUMBERED[name][1], nextNo_(t, rows, NUMBERED[name]));
  if (isNew) change.id = id;

  const rowNo = isNew ? t.sheet.getLastRow() + 1 : index + 2;
  if (rowNo > t.sheet.getMaxRows()) t.sheet.insertRowAfter(t.sheet.getMaxRows());
  Object.keys(change).forEach(function (f) {
    if (isNew || change[f] !== old[f]) writeCell_(t, rowNo, f, change[f]);
  });
  if (name === 'orders' && isNew) writeBalance_(t, rowNo);

  const saved = toRecord_(t, t.sheet.getRange(rowNo, 1, 1, t.width).getValues()[0]);
  if (customer) saved.customer = customer;
  return saved;
}

function deleteRecord_(name, id) {
  const t = openTable_(name);
  const index = rows_(t).findIndex(function (r) { return id && String(r[t.col.id]) === String(id); });
  if (index >= 0) {
    if (name === 'customers') {
      const no = String(rows_(t)[index][t.col.customerNo]);
      const o = openTable_('orders');
      if (rows_(o).some(function (r) { return String(r[o.col.customerNo]) === no; })) throw new Error('This customer has orders, so the record is kept.');
    }
    // Google Sheets refuses to delete the only unfrozen row.
    if (t.sheet.getMaxRows() <= 2) t.sheet.insertRowAfter(t.sheet.getMaxRows());
    t.sheet.deleteRow(index + 2);
  }
  return { id: id };
}

/* ---------- Customers ---------- */

/** Digits only, without the 977 country code, so +977 98... and 98... are the same number. */
function phoneKey_(v) {
  return String(v || '').replace(/\D/g, '').replace(/^00/, '').replace(/^977(?=9\d{9}$)/, '');
}

function nameKey_(v) {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasPhone_(c, phone) {
  const key = phoneKey_(phone);
  return Boolean(key) && (phoneKey_(c.phone) === key || phoneKey_(c.altPhone) === key);
}

function sameCustomer_(c, other) {
  return hasPhone_(c, other.phone) && nameKey_(c.name) === nameKey_(other.name);
}

function openCustomers_() {
  const list = readTable_('customers'); // also numbers rows typed straight into the sheet
  const t = openTable_('customers');
  const rows = rows_(t);
  const rowOf = {};
  rows.forEach(function (r, i) { rowOf[r[t.col.id]] = i + 2; });
  return { t: t, list: list, rowOf: rowOf, nextRow: t.sheet.getLastRow() + 1, nextNo: nextNo_(t, rows, NUMBERED.customers) };
}

/** Finds the customer an order belongs to, or creates one. Returns null if the name or phone is missing. */
function linkCustomer_(book, order, chosenNo, isNew) {
  let c = chosenNo ? book.list.find(function (x) { return x.customerNo === chosenNo; }) : null;
  if (!phoneKey_(order.phone) || !nameKey_(order.name)) return c || null;
  // Both name and number were replaced, so this is somebody else.
  if (c && !hasPhone_(c, order.phone) && nameKey_(c.name) !== nameKey_(order.name)) c = null;
  if (!c) c = book.list.find(function (x) { return sameCustomer_(x, order); });

  if (c) {
    // A new order brings the latest details; older ones only fill gaps.
    CONTACT.forEach(function (f) {
      if (!order[f] || order[f] === c[f] || (c[f] && !isNew)) return;
      if (f === 'phone' && hasPhone_(c, order.phone)) return;
      c[f] = order[f];
      writeCell_(book.t, book.rowOf[c.id], f, c[f]);
    });
    return c;
  }

  c = { id: Utilities.getUuid(), customerNo: formatNo_(NUMBERED.customers[1], book.nextNo++), notes: '' };
  CONTACT.forEach(function (f) { c[f] = order[f] || ''; });
  const row = new Array(book.t.width).fill('');
  Object.keys(c).forEach(function (f) { row[book.t.col[f]] = c[f] === '' ? '' : "'" + c[f]; });
  const sheet = book.t.sheet;
  if (book.nextRow > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
  sheet.getRange(book.nextRow, 1, 1, book.t.width).setValues([row]);
  book.rowOf[c.id] = book.nextRow++;
  book.list.push(c);
  return c;
}

/** Gives orders saved before customers existed, or typed into the sheet, their customer ID. */
function linkOldOrders_(orders) {
  const book = openCustomers_();
  const todo = orders.filter(function (o) { return !o.customerNo && phoneKey_(o.phone) && nameKey_(o.name); });
  if (todo.length) {
    const t = openTable_('orders');
    const rowOf = {};
    rows_(t).forEach(function (r, i) { rowOf[r[t.col.id]] = i + 2; });
    todo.forEach(function (o) {
      o.customerNo = linkCustomer_(book, o, '', false).customerNo;
      writeCell_(t, rowOf[o.id], 'customerNo', o.customerNo);
    });
  }
  return book.list;
}

/* ---------- Cells ---------- */

function writeCell_(t, rowNo, field, value) {
  const type = t.def.cols.find(function (c) { return c[0] === field; })[2];
  // The leading ' keeps text as text: phone numbers keep their zeros and "=..." never runs as a formula.
  const cell = (type === 'text' || type === 'system') && value !== '' ? "'" + value : value;
  t.sheet.getRange(rowNo, t.col[field] + 1).setValue(cell);
}

function writeBalance_(t, rowNo) {
  const at = t.col.balance;
  const ref = function (f) { return 'RC[' + (t.col[f] - at) + ']'; };
  t.sheet.getRange(rowNo, at + 1).setFormulaR1C1(
    '=IF(OR(' + ref('status') + '="Cancelled",' + ref('status') + '="Returned"),0,' +
    ref('total') + '+' + ref('deliveryCharge') + '-' + ref('advance') + '-' + ref('received') + ')');
}

function nextNo_(t, rows, numbered) {
  return rows.reduce(function (max, r) {
    const text = String(r[t.col[numbered[0]]]);
    const n = text.indexOf(numbered[1]) === 0 ? Number(text.slice(numbered[1].length)) : 0;
    return n > max ? n : max;
  }, 0) + 1;
}

function formatNo_(prefix, n) {
  return prefix + ('000' + n).slice(-Math.max(4, String(n).length));
}

function toNumber_(v) {
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? n : 0;
}
