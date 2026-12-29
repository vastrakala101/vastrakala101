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
      ['photos', 'Photos', 'text'],
      ['measurements', 'Sizes', 'text'],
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
      ['measurements', 'Sizes', 'text'],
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
      ['quantity', 'Quantity', 'text'],
      ['photos', 'Photos', 'text'],
      ['vendorNo', 'Vendor ID', 'text'],
    ],
  },
  vendors: {
    sheet: 'Vendors',
    cols: [
      ['vendorNo', 'Vendor ID', 'text'],
      ['name', 'Vendor name', 'text'],
      ['contact', 'Contact person', 'text'],
      ['phone', 'Phone number', 'text'],
      ['social', 'Social media username', 'text'],
      ['address', 'Full address', 'text'],
      ['sells', 'What they sell', 'text'],
      ['notes', 'Notes', 'text'],
      ['photos', 'Photos', 'text'],
      ['id', 'ID (do not edit)', 'system'],
    ],
  },
};

// Tables whose rows get a running number: [field, prefix]
const NUMBERED = { orders: ['orderNo', 'VK-'], customers: ['customerNo', 'VC-'], vendors: ['vendorNo', 'VN-'] };

const MAX_PHOTOS = 5;

// Tells the app what this script can store. 2: order photos and sizes.
const VERSION = 2;

// Customer details that are copied from an order
const CONTACT = ['name', 'phone', 'altPhone', 'social', 'age', 'address', 'deliveryType'];

/* ---------- Menu inside the Google Sheet ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Vastrakala')
    .addItem('Set up / change passcode', 'setup')
    .addItem('Allow photos', 'allowPhotos')
    .addToUi();
}

/** Running this once from the menu makes Google ask for permission to keep photos in Drive. */
function allowPhotos() {
  const folder = photoFolder_();
  SpreadsheetApp.getUi().alert('Photos are ready. They are kept in the Google Drive folder "' + folder.getName() + '".');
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
  ui.alert('Passcode saved. The Orders, Customers, Purchases and Vendors tabs are ready.');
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

    // Photos are slow to move, so they do not hold up other phones.
    if (req.action === 'photo') return reply_({ ok: true, data: readPhoto_(req.id) });
    if (req.action === 'addPhoto') return reply_({ ok: true, data: addPhoto_(req.data) });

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
    const purchases = readTable_('purchases');
    return {
      version: VERSION,
      orders: orders, customers: linkOld_('orders', orders, 'customers', linkCustomer_),
      purchases: purchases, vendors: linkOld_('purchases', purchases, 'vendors', linkVendor_),
    };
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
    if (c[2] === 'system' || c[2] === 'formula' || f === 'orderNo' || f === 'customerNo' || f === 'vendorNo' || input[f] === undefined) return;
    if (c[2] === 'number') {
      const n = input[f] === '' ? 0 : Number(input[f]);
      if (!isFinite(n) || n < 0) throw new Error(c[1] + ' must be a number of 0 or more.');
      change[f] = n;
    } else if (c[2] === 'date') {
      const d = String(input[f] || '');
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(c[1] + ' is not a valid date.');
      change[f] = d;
    } else if (f === 'photos') {
      const ids = photoIds_(input[f]);
      if (ids.length > MAX_PHOTOS) throw new Error('Up to ' + MAX_PHOTOS + ' photos can be kept here.');
      change[f] = ids.map(function (x) { return 'https://drive.google.com/file/d/' + x + '/view'; }).join('\n');
    } else {
      change[f] = String(input[f] === null ? '' : input[f]).slice(0, f === 'measurements' ? 10000 : 2000);
    }
  });

  let customer = null;
  let vendor = null;
  if (name === 'vendors') {
    const key = nameKey_(change.name !== undefined ? change.name : old.name);
    if (!key) throw new Error('A vendor needs a name.');
    const twin = rows.map(function (r) { return toRecord_(t, r); }).find(function (v) { return v.id !== id && nameKey_(v.name) === key; });
    if (twin) throw new Error('This vendor already exists as ' + twin.vendorNo + '.');
  }
  if (name === 'purchases' && (isNew || change.supplier !== undefined)) {
    vendor = linkVendor_(openBook_('vendors'), Object.assign({}, old, change));
    change.vendorNo = vendor ? vendor.vendorNo : '';
  }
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
      const book = openBook_('customers');
      customer = linkCustomer_(book, Object.assign({}, old, change), chosen, isNew);
      if (customer && change.measurements) keepSizes_(book, customer, change.measurements);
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
  if (vendor) saved.vendor = vendor;
  if (change.photos !== undefined) {
    const kept = photoIds_(change.photos);
    trashPhotos_(photoIds_(old.photos).filter(function (x) { return kept.indexOf(x) < 0; }));
  }
  return saved;
}

function deleteRecord_(name, id) {
  const t = openTable_(name);
  const index = rows_(t).findIndex(function (r) { return id && String(r[t.col.id]) === String(id); });
  if (index >= 0) {
    const record = toRecord_(t, rows_(t)[index]);
    const used = function (table, field) {
      const o = openTable_(table);
      return rows_(o).some(function (r) { return String(r[o.col[field]]) === record[field]; });
    };
    if (name === 'customers' && used('orders', 'customerNo')) throw new Error('This customer has orders, so the record is kept.');
    if (name === 'vendors' && used('purchases', 'vendorNo')) throw new Error('This vendor has purchases, so the record is kept.');
    trashPhotos_(photoIds_(record.photos));
    // Google Sheets refuses to delete the only unfrozen row.
    if (t.sheet.getMaxRows() <= 2) t.sheet.insertRowAfter(t.sheet.getMaxRows());
    t.sheet.deleteRow(index + 2);
  }
  return { id: id };
}

/* ---------- Customers and vendors ---------- */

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

/** Everything needed to look up and add people in the Customers or Vendors tab. */
function openBook_(name) {
  const list = readTable_(name); // also numbers rows typed straight into the sheet
  const t = openTable_(name);
  const rows = rows_(t);
  const rowOf = {};
  rows.forEach(function (r, i) { rowOf[r[t.col.id]] = i + 2; });
  return { t: t, list: list, rowOf: rowOf, nextRow: t.sheet.getLastRow() + 1, numbered: NUMBERED[name], nextNo: nextNo_(t, rows, NUMBERED[name]) };
}

/** Adds one row in a single write, so linking many old records stays quick. */
function addToBook_(book, details) {
  const c = {};
  book.t.def.cols.forEach(function (col) { c[col[0]] = details[col[0]] || ''; });
  c.id = Utilities.getUuid();
  c[book.numbered[0]] = formatNo_(book.numbered[1], book.nextNo++);
  const row = new Array(book.t.width).fill('');
  Object.keys(c).forEach(function (f) { row[book.t.col[f]] = c[f] === '' ? '' : "'" + c[f]; });
  const sheet = book.t.sheet;
  if (book.nextRow > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
  sheet.getRange(book.nextRow, 1, 1, book.t.width).setValues([row]);
  book.rowOf[c.id] = book.nextRow++;
  book.list.push(c);
  return c;
}

/** A vendor is recognised by name alone, because purchases rarely come with a phone number. */
function linkVendor_(book, purchase) {
  const key = nameKey_(purchase.supplier);
  if (!key) return null;
  return book.list.find(function (v) { return nameKey_(v.name) === key; }) || addToBook_(book, { name: String(purchase.supplier).trim() });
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

  const details = {};
  CONTACT.forEach(function (f) { details[f] = order[f]; });
  return addToBook_(book, details);
}

/**
 * Copies the sizes of an order to its customer. One line per person:
 * "Self | 2026-12-30 | inch | Bust 34 | Waist 28". A line never replaces a more recent one.
 */
function keepSizes_(book, customer, line) {
  const part = function (text, i) { return String(text.split('|')[i] || '').trim(); };
  const lines = String(customer.measurements || '').split('\n').filter(Boolean);
  const at = lines.findIndex(function (l) { return nameKey_(part(l, 0)) === nameKey_(part(line, 0)); });
  if (at >= 0 && part(lines[at], 1) > part(line, 1)) return;
  if (at >= 0) lines[at] = line; else lines.push(line);
  const text = lines.join('\n');
  if (text === customer.measurements) return;
  customer.measurements = text;
  writeCell_(book.t, book.rowOf[customer.id], 'measurements', text);
}

/** Gives records from before customers and vendors existed, or typed into the sheet, their ID. */
function linkOld_(table, records, bookName, link) {
  const book = openBook_(bookName);
  const field = book.numbered[0];
  const todo = records.filter(function (o) {
    return !o[field] && (table === 'orders' ? phoneKey_(o.phone) && nameKey_(o.name) : nameKey_(o.supplier));
  });
  if (todo.length) {
    const t = openTable_(table);
    const rowOf = {};
    rows_(t).forEach(function (r, i) { rowOf[r[t.col.id]] = i + 2; });
    todo.forEach(function (o) {
      o[field] = link(book, o, '', false)[field];
      writeCell_(t, rowOf[o.id], field, o[field]);
    });
  }
  return book.list;
}

/* ---------- Photos, kept in one private Google Drive folder ---------- */

function photoIds_(text) {
  return String(text || '').match(/[\w-]{20,}/g) || [];
}

function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const known = props.getProperty('PHOTO_FOLDER');
  if (known) {
    try {
      const folder = DriveApp.getFolderById(known);
      if (!folder.isTrashed()) return folder;
    } catch (err) { /* deleted: make a new one below */ }
  }
  const made = DriveApp.createFolder('Vastrakala photos');
  props.setProperty('PHOTO_FOLDER', made.getId());
  return made;
}

/** Only files in the photo folder can be reached, never the rest of the Drive. */
function photoFile_(id) {
  const folderId = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER');
  const file = DriveApp.getFileById(String(id));
  const parents = file.getParents();
  while (parents.hasNext()) if (folderId && parents.next().getId() === folderId) return file;
  throw new Error('This photo is not available.');
}

function addPhoto_(data) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(String(data || ''));
  if (!m || m[1].length > 3000000) throw new Error('This photo could not be read.');
  const name = 'photo-' + Utilities.formatDate(new Date(), 'Etc/UTC', 'yyyy-MM-dd') + '-' + Utilities.getUuid().slice(0, 8) + '.jpg';
  return { id: photoFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', name)).getId() };
}

function readPhoto_(id) {
  return 'data:image/jpeg;base64,' + Utilities.base64Encode(photoFile_(id).getBlob().getBytes());
}

/** Removed photos go to the Drive bin, where they can be restored for 30 days. */
function trashPhotos_(ids) {
  ids.forEach(function (id) {
    try { photoFile_(id).setTrashed(true); } catch (err) { /* already gone */ }
  });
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
