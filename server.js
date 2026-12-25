const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { exec } = require('node:child_process');
const { db, BACKUP_DIR, DB_PATH } = require('./db');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function getSystemPartyId(nameLike) {
  const row = db.prepare('SELECT id FROM parties WHERE name = ? LIMIT 1').get(nameLike);
  return row ? row.id : null;
}

function padNo(n, len) {
  return String(n).padStart(Number(len) || 4, '0');
}

function postInvoiceToLedger(invId, inv, partyName) {
  db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(inv.doc_type, invId);

  const isSaleSide = inv.doc_type === 'SAL' || inv.doc_type === 'RETPUR';
  const signParty = isSaleSide ? 1 : -1; // +ve = Debit Party (SAL/RETPUR), -ve = Credit Party (PUR/RETSAL)

  const ins = db.prepare(`INSERT INTO acc_ledger (ref_type, ref_id, vou_no, vou_date, party_id, contra_name, amount, bill_no, narration)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const basePartyId = (inv.doc_type === 'SAL' || inv.doc_type === 'RETSAL')
    ? getSystemPartyId('GST Sales A/c')
    : getSystemPartyId('GST Purchase A/c');
  const cgstId = getSystemPartyId('CGST Output / Input A/c');
  const sgstId = getSystemPartyId('SGST Output / Input A/c');
  const igstId = getSystemPartyId('IGST Output / Input A/c');
  const roundId = getSystemPartyId('Round Off A/c');
  const freightId = getSystemPartyId('Freight & Cartage A/c');
  const discId = getSystemPartyId('Discount A/c');

  // 1. Party A/c
  ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, inv.party_id,
    isSaleSide ? 'GST Sales' : 'GST Purchase',
    Number((signParty * inv.net_amt).toFixed(2)), inv.inv_no, inv.remark || '');

  // 2. Taxable Sales / Purchase A/c (Gross - Discount + OtherAdd - OtherLess)
  const goodsBase = Number((inv.gross_amt + inv.other_add_amt - inv.other_less_amt).toFixed(2));
  if (basePartyId && goodsBase !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, basePartyId, partyName,
      Number((-signParty * goodsBase).toFixed(2)), inv.inv_no, inv.remark || '');
  }
  if (discId && inv.discount_amt !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, discId, partyName,
      Number((signParty * inv.discount_amt).toFixed(2)), inv.inv_no, 'Invoice Discount');
  }
  if (freightId && inv.freight_amt !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, freightId, partyName,
      Number((-signParty * inv.freight_amt).toFixed(2)), inv.inv_no, 'Freight');
  }
  if (cgstId && inv.cgst_amt !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, cgstId, partyName,
      Number((-signParty * inv.cgst_amt).toFixed(2)), inv.inv_no, 'CGST');
  }
  if (sgstId && inv.sgst_amt !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, sgstId, partyName,
      Number((-signParty * inv.sgst_amt).toFixed(2)), inv.inv_no, 'SGST');
  }
  if (igstId && inv.igst_amt !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, igstId, partyName,
      Number((-signParty * inv.igst_amt).toFixed(2)), inv.inv_no, 'IGST');
  }
  if (roundId && inv.round_off !== 0) {
    ins.run(inv.doc_type, invId, inv.inv_no, inv.inv_date, roundId, partyName,
      Number((-signParty * inv.round_off).toFixed(2)), inv.inv_no, 'Round Off');
  }
}

function postVoucherToLedger(vId, v, lines) {
  db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(v.v_type, vId);
  const ins = db.prepare(`INSERT INTO acc_ledger (ref_type, ref_id, vou_no, vou_date, party_id, contra_name, amount, cheque_no, bill_no, narration)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  if (['BNKRCT', 'CASRCT', 'BNKPMT', 'CASPMT'].includes(v.v_type)) {
    const isReceipt = v.v_type.endsWith('RCT');
    const cbParty = db.prepare('SELECT name FROM parties WHERE id = ?').get(v.cash_bank_party_id);
    const cbName = cbParty ? cbParty.name : 'Cash/Bank';
    // Cash/Bank is Debited on Receipt (+), Credited on Payment (-)
    const cbAmt = isReceipt ? v.total_amt : -v.total_amt;
    ins.run(v.v_type, vId, v.v_no, v.v_date, v.cash_bank_party_id, `${lines.length} Party(s)`, Number(cbAmt.toFixed(2)), v.cheque_no || '', v.ref_bill_no || '', v.narration || '');
    for (const ln of lines) {
      const pAmt = isReceipt ? -Math.abs(ln.amount) : Math.abs(ln.amount);
      ins.run(v.v_type, vId, v.v_no, v.v_date, ln.party_id, cbName, Number(pAmt.toFixed(2)), ln.cheque_no || v.cheque_no || '', ln.ref_bill_no || '', ln.remark || v.narration || '');
    }
  } else {
    // JOURNL / DBNOTE / CRNOTE: explicit D/C lines
    for (const ln of lines) {
      const amt = ln.drcr === 'D' ? Math.abs(ln.amount) : -Math.abs(ln.amount);
      ins.run(v.v_type, vId, v.v_no, v.v_date, ln.party_id, v.v_type, Number(amt.toFixed(2)), ln.cheque_no || '', ln.ref_bill_no || '', ln.remark || v.narration || '');
    }
  }
}

function recalcInvoicePaid(invoiceId) {
  const row = db.prepare('SELECT COALESCE(SUM(adj_amt), 0) AS paid FROM bill_adjustments WHERE invoice_id = ?').get(invoiceId);
  const inv = db.prepare('SELECT net_amt FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return;
  const paid = Number((row.paid || 0).toFixed(2));
  const isPaid = paid >= Math.abs(inv.net_amt) - 0.5 ? 1 : 0;
  db.prepare('UPDATE invoices SET paid_amt = ?, is_paid = ? WHERE id = ?').run(paid, isPaid, invoiceId);
}

async function handleApi(req, res, urlObj) {
  const p = urlObj.pathname;
  const q = urlObj.searchParams;
  const method = req.method;

  try {
    // 1. Bootstrap
    if (p === '/api/bootstrap' && method === 'GET') {
      const company = db.prepare('SELECT * FROM company LIMIT 1').get();
      const settingsRows = db.prepare('SELECT * FROM app_settings ORDER BY category, key').all();
      const settings = {};
      for (const r of settingsRows) settings[r.key] = r.value;
      return sendJson(res, 200, {
        company,
        settings,
        settingsList: settingsRows,
        states: db.prepare('SELECT * FROM states ORDER BY code').all(),
        gstSlabs: db.prepare('SELECT * FROM gst_slabs ORDER BY rate').all(),
        accountGroups: db.prepare('SELECT * FROM account_groups ORDER BY id').all(),
        units: db.prepare('SELECT * FROM units ORDER BY id').all(),
        categories: db.prepare('SELECT * FROM categories ORDER BY id').all(),
        bookSeries: db.prepare('SELECT * FROM book_series ORDER BY module, id').all(),
        brokers: db.prepare('SELECT * FROM brokers ORDER BY name').all(),
        khatas: db.prepare('SELECT * FROM khatas ORDER BY name').all(),
        karigars: db.prepare('SELECT * FROM karigars ORDER BY name').all(),
        banks: db.prepare('SELECT * FROM banks ORDER BY name').all(),
        transports: db.prepare('SELECT * FROM transports ORDER BY name').all()
      });
    }

    // 2. Company & Settings
    if (p === '/api/company' && method === 'PUT') {
      const b = await readBody(req);
      db.prepare(`UPDATE company SET name=?, slogan=?, address1=?, address2=?, city=?, pincode=?, state_code=?, state_name=?, gstin=?, pan=?, phone=?, email=?, bank_name=?, bank_ac_no=?, bank_ifsc=?, bank_branch=?, fy_from=?, fy_to=?, terms=? WHERE id=?`)
        .run(b.name, b.slogan || '', b.address1 || '', b.address2 || '', b.city || '', b.pincode || '', b.state_code || '24', b.state_name || 'Gujarat', (b.gstin || '').toUpperCase(), (b.pan || '').toUpperCase(), b.phone || '', b.email || '', b.bank_name || '', b.bank_ac_no || '', (b.bank_ifsc || '').toUpperCase(), b.bank_branch || '', b.fy_from, b.fy_to, b.terms || '', b.id || 1);
      return sendJson(res, 200, { ok: true, company: db.prepare('SELECT * FROM company LIMIT 1').get() });
    }

    if (p === '/api/settings' && method === 'PUT') {
      const b = await readBody(req);
      const stmt = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
      for (const [k, v] of Object.entries(b)) stmt.run(k, String(v));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/gst-slabs' && method === 'POST') {
      const b = await readBody(req);
      const rate = Number(b.rate);
      const half = Number((rate / 2).toFixed(2));
      db.prepare('INSERT INTO gst_slabs (name, rate, cgst_rate, sgst_rate, igst_rate) VALUES (?, ?, ?, ?, ?)')
        .run(b.name || `GST ${rate}%`, rate, half, half, rate);
      return sendJson(res, 200, { ok: true, gstSlabs: db.prepare('SELECT * FROM gst_slabs ORDER BY rate').all() });
    }

    if (p.startsWith('/api/gst-slabs/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      db.prepare('DELETE FROM gst_slabs WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/book-series' && method === 'POST') {
      const b = await readBody(req);
      db.prepare(`INSERT INTO book_series (book_code, book_name, module, prefix, suffix, pad_length, next_no, is_gst)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(book_code) DO UPDATE SET book_name=excluded.book_name, prefix=excluded.prefix, suffix=excluded.suffix, pad_length=excluded.pad_length, next_no=excluded.next_no, is_gst=excluded.is_gst`)
        .run(b.book_code, b.book_name, b.module, b.prefix || '', b.suffix || '', Number(b.pad_length || 4), Number(b.next_no || 1), b.is_gst ? 1 : 0);
      return sendJson(res, 200, { ok: true, bookSeries: db.prepare('SELECT * FROM book_series ORDER BY module, id').all() });
    }

    // 3. Parties
    if (p === '/api/parties' && method === 'GET') {
      const rows = db.prepare(`SELECT p.*, g.name AS group_name, b.name AS broker_name
        FROM parties p
        LEFT JOIN account_groups g ON p.group_id = g.id
        LEFT JOIN brokers b ON p.broker_id = b.id
        ORDER BY p.name`).all();
      return sendJson(res, 200, rows);
    }

    if (p === '/api/parties' && method === 'POST') {
      const b = await readBody(req);
      const st = db.prepare('SELECT name FROM states WHERE code = ?').get(b.state_code || '24');
      const r = db.prepare(`INSERT INTO parties (name, group_id, gstin, pan, state_code, state_name, registration_type, address1, address2, city, pincode, contact_person, phone, mobile, whatsapp_no, email, broker_id, credit_days, credit_limit, default_discount_pct, interest_pct, opening_bal, opening_drcr)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.name.trim(), Number(b.group_id), (b.gstin || '').toUpperCase().trim(), (b.pan || '').toUpperCase().trim(), b.state_code || '24', st ? st.name : (b.state_name || 'Gujarat'), b.registration_type || 'Regular', b.address1 || '', b.address2 || '', b.city || '', b.pincode || '', b.contact_person || '', b.phone || '', b.mobile || '', b.whatsapp_no || b.mobile || '', b.email || '', b.broker_id || null, Number(b.credit_days || 0), Number(b.credit_limit || 0), Number(b.default_discount_pct || 0), Number(b.interest_pct || 0), Number(b.opening_bal || 0), b.opening_drcr || 'D');
      return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }

    if (p.startsWith('/api/parties/') && method === 'PUT') {
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const st = db.prepare('SELECT name FROM states WHERE code = ?').get(b.state_code || '24');
      db.prepare(`UPDATE parties SET name=?, group_id=?, gstin=?, pan=?, state_code=?, state_name=?, registration_type=?, address1=?, address2=?, city=?, pincode=?, contact_person=?, phone=?, mobile=?, whatsapp_no=?, email=?, broker_id=?, credit_days=?, credit_limit=?, default_discount_pct=?, interest_pct=?, opening_bal=?, opening_drcr=? WHERE id=?`)
        .run(b.name.trim(), Number(b.group_id), (b.gstin || '').toUpperCase().trim(), (b.pan || '').toUpperCase().trim(), b.state_code || '24', st ? st.name : (b.state_name || 'Gujarat'), b.registration_type || 'Regular', b.address1 || '', b.address2 || '', b.city || '', b.pincode || '', b.contact_person || '', b.phone || '', b.mobile || '', b.whatsapp_no || b.mobile || '', b.email || '', b.broker_id || null, Number(b.credit_days || 0), Number(b.credit_limit || 0), Number(b.default_discount_pct || 0), Number(b.interest_pct || 0), Number(b.opening_bal || 0), b.opening_drcr || 'D', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/parties/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      db.prepare('DELETE FROM parties WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }

    // 4. Items
    if (p === '/api/items' && method === 'GET') {
      const rows = db.prepare(`SELECT i.*, u.name AS unit_name, c.name AS category_name
        FROM items i
        LEFT JOIN units u ON i.unit_id = u.id
        LEFT JOIN categories c ON i.category_id = c.id
        ORDER BY i.name`).all();
      return sendJson(res, 200, rows);
    }

    if (p === '/api/items' && method === 'POST') {
      const b = await readBody(req);
      const r = db.prepare(`INSERT INTO items (code, name, hsn_code, gst_rate, unit_id, category_id, sale_rate, purchase_rate, mrp, net_weight, opening_qty, reorder_level, is_non_stock, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.code.trim(), b.name.trim(), (b.hsn_code || '').trim(), Number(b.gst_rate ?? 5), b.unit_id || null, b.category_id || null, Number(b.sale_rate || 0), Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.net_weight || 0), Number(b.opening_qty || 0), Number(b.reorder_level || 0), b.is_non_stock ? 1 : 0, b.remark || '');
      return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }

    if (p.startsWith('/api/items/') && method === 'PUT') {
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      db.prepare(`UPDATE items SET code=?, name=?, hsn_code=?, gst_rate=?, unit_id=?, category_id=?, sale_rate=?, purchase_rate=?, mrp=?, net_weight=?, opening_qty=?, reorder_level=?, is_non_stock=?, remark=? WHERE id=?`)
        .run(b.code.trim(), b.name.trim(), (b.hsn_code || '').trim(), Number(b.gst_rate ?? 5), b.unit_id || null, b.category_id || null, Number(b.sale_rate || 0), Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.net_weight || 0), Number(b.opening_qty || 0), Number(b.reorder_level || 0), b.is_non_stock ? 1 : 0, b.remark || '', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/items/') && method === 'DELETE') {
      db.prepare('DELETE FROM items WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // 5. Simple Masters (Brokers, Khatas, Karigars, Banks, Transports, Units, Categories)
    const simpleMasters = {
      '/api/brokers': { table: 'brokers', cols: ['name', 'phone', 'address', 'commission_pct', 'remark'] },
      '/api/khatas': { table: 'khatas', cols: ['name', 'loom_from', 'loom_to', 'address'] },
      '/api/karigars': { table: 'karigars', cols: ['name', 'phone', 'mobile', 'per_day', 'salary', 'opening_bal', 'join_date', 'address'] },
      '/api/banks': { table: 'banks', cols: ['name', 'ac_no', 'ifsc', 'branch'] },
      '/api/transports': { table: 'transports', cols: ['name', 'city', 'contact', 'phone'] },
      '/api/units': { table: 'units', cols: ['name'] },
      '/api/categories': { table: 'categories', cols: ['name', 'short_name'] }
    };
    for (const [ep, cfg] of Object.entries(simpleMasters)) {
      if (p === ep && method === 'GET') {
        return sendJson(res, 200, db.prepare(`SELECT * FROM ${cfg.table} ORDER BY id DESC`).all());
      }
      if (p === ep && method === 'POST') {
        const b = await readBody(req);
        const vals = cfg.cols.map(c => b[c] ?? '');
        const ph = cfg.cols.map(() => '?').join(',');
        const r = db.prepare(`INSERT INTO ${cfg.table} (${cfg.cols.join(',')}) VALUES (${ph})`).run(...vals);
        return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
      }
      if (p.startsWith(ep + '/') && method === 'DELETE') {
        db.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`).run(Number(p.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }
    }

    // 6. Next Voucher / Invoice No
    if (p === '/api/next-no' && method === 'GET') {
      const module = q.get('module') || 'SAL';
      const bookCode = q.get('book_code');
      const bk = bookCode
        ? db.prepare('SELECT * FROM book_series WHERE book_code = ?').get(bookCode)
        : db.prepare('SELECT * FROM book_series WHERE module = ? LIMIT 1').get(module);
      if (bk) {
        return sendJson(res, 200, {
          book_code: bk.book_code,
          next_no_str: `${bk.prefix || ''}${padNo(bk.next_no, bk.pad_length)}${bk.suffix || ''}`,
          next_no: bk.next_no
        });
      }
      const cnt = db.prepare('SELECT COUNT(*) AS c FROM vouchers WHERE v_type = ?').get(module).c;
      return sendJson(res, 200, { book_code: module, next_no_str: `${module}/${padNo(cnt + 1, 4)}`, next_no: cnt + 1 });
    }

    // 7. Invoices (SAL, RETSAL, PUR, RETPUR)
    if (p === '/api/invoices' && method === 'GET') {
      const docType = q.get('doc_type');
      const from = q.get('from');
      const to = q.get('to');
      let sql = `SELECT i.*, p.name AS party_name, p.gstin AS party_gstin, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.address1 AS party_address1, b.name AS broker_name
        FROM invoices i
        JOIN parties p ON i.party_id = p.id
        LEFT JOIN brokers b ON i.broker_id = b.id
        WHERE 1=1`;
      const params = [];
      if (docType) { sql += ' AND i.doc_type = ?'; params.push(docType); }
      if (from) { sql += ' AND i.inv_date >= ?'; params.push(from); }
      if (to) { sql += ' AND i.inv_date <= ?'; params.push(to); }
      sql += ' ORDER BY i.inv_date DESC, i.id DESC';
      const rows = db.prepare(sql).all(...params);
      return sendJson(res, 200, rows);
    }

    if (p.startsWith('/api/invoices/') && method === 'GET') {
      const id = Number(p.split('/').pop());
      const inv = db.prepare(`SELECT i.*, p.name AS party_name, p.gstin AS party_gstin, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.address1 AS party_address1, p.city AS party_city, p.state_code AS party_state_code, p.state_name AS party_state_name, b.name AS broker_name
        FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN brokers b ON i.broker_id = b.id WHERE i.id = ?`).get(id);
      if (!inv) return sendJson(res, 404, { error: 'Invoice not found' });
      inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sr_no').all(id);
      return sendJson(res, 200, inv);
    }

    if (p === '/api/invoices' && method === 'POST') {
      const b = await readBody(req);
      const company = db.prepare('SELECT * FROM company LIMIT 1').get();
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      if (!Array.isArray(b.items) || b.items.length === 0) return sendJson(res, 400, { error: 'At least one item is required' });

      const posCode = b.place_of_supply_code || party.state_code || company.state_code;
      const stRow = db.prepare('SELECT name FROM states WHERE code = ?').get(posCode);
      const supplyType = posCode === company.state_code ? 'INTRA' : 'INTER';

      let totPcs = 0, totQty = 0, totWeight = 0, grossAmt = 0, totCgst = 0, totSgst = 0, totIgst = 0;
      const computedItems = b.items.map((it, idx) => {
        const pcs = Number(it.pcs || 0);
        const cutMtr = Number(it.cut_mtr || 0);
        const qty = Number(it.qty || 0);
        const rate = Number(it.rate || 0);
        const discPct = Number(it.disc_pct || 0);
        const baseAmt = Number((qty * rate).toFixed(2));
        const discAmt = Number((baseAmt * discPct / 100).toFixed(2));
        const taxableAmt = Number((baseAmt - discAmt).toFixed(2));
        const gstRate = Number(it.gst_rate ?? 0);
        let cgstRate = 0, sgstRate = 0, igstRate = 0, cgstAmt = 0, sgstAmt = 0, igstAmt = 0;
        if (supplyType === 'INTRA') {
          cgstRate = gstRate / 2;
          sgstRate = gstRate / 2;
          cgstAmt = Number((taxableAmt * cgstRate / 100).toFixed(2));
          sgstAmt = Number((taxableAmt * sgstRate / 100).toFixed(2));
        } else {
          igstRate = gstRate;
          igstAmt = Number((taxableAmt * igstRate / 100).toFixed(2));
        }
        const totalAmt = Number((taxableAmt + cgstAmt + sgstAmt + igstAmt).toFixed(2));
        totPcs += pcs;
        totQty += qty;
        totWeight += Number(it.weight || 0);
        grossAmt += taxableAmt;
        totCgst += cgstAmt;
        totSgst += sgstAmt;
        totIgst += igstAmt;
        return { ...it, sr_no: idx + 1, pcs, cut_mtr: cutMtr, qty, rate, disc_pct: discPct, disc_amt: discAmt, taxable_amt: taxableAmt, gst_rate: gstRate, cgst_rate: cgstRate, cgst_amt: cgstAmt, sgst_rate: sgstRate, sgst_amt: sgstAmt, igst_rate: igstRate, igst_amt: igstAmt, total_amt: totalAmt };
      });

      const discountPct = Number(b.discount_pct || 0);
      const discountAmt = b.discount_amt !== undefined ? Number(b.discount_amt) : Number((grossAmt * discountPct / 100).toFixed(2));
      const freightAmt = Number(b.freight_amt || 0);
      const otherAddAmt = Number(b.other_add_amt || 0);
      const otherLessAmt = Number(b.other_less_amt || 0);
      const taxableAmt = Number((grossAmt - discountAmt + freightAmt + otherAddAmt - otherLessAmt).toFixed(2));
      const rawNet = Number((taxableAmt + totCgst + totSgst + totIgst).toFixed(2));
      const doRound = getSetting('gst_round_off', '1') === '1';
      const roundedNet = doRound ? Math.round(rawNet) : rawNet;
      const roundOff = Number((roundedNet - rawNet).toFixed(2));

      let invId;
      db.exec('BEGIN');
      try {
        const resInv = db.prepare(`INSERT INTO invoices (doc_type, book_code, inv_no, inv_date, party_id, consignee_name, consignee_address, consignee_gstin, place_of_supply_code, place_of_supply_name, supply_type, reverse_charge, challan_no, challan_date, lr_no, vehicle_no, transport_name, broker_id, credit_days, due_date, tot_pcs, tot_qty, tot_weight, gross_amt, discount_pct, discount_amt, freight_amt, other_add_amt, other_less_amt, taxable_amt, cgst_amt, sgst_amt, igst_amt, round_off, net_amt, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(b.doc_type, b.book_code || 'SAL1', b.inv_no.trim(), b.inv_date, Number(b.party_id), b.consignee_name || '', b.consignee_address || '', b.consignee_gstin || '', posCode, stRow ? stRow.name : 'Gujarat', supplyType, b.reverse_charge ? 1 : 0, b.challan_no || '', b.challan_date || '', b.lr_no || '', b.vehicle_no || '', b.transport_name || '', b.broker_id || null, Number(b.credit_days || 0), b.due_date || '', totPcs, totQty, totWeight, Number(grossAmt.toFixed(2)), discountPct, discountAmt, freightAmt, otherAddAmt, otherLessAmt, taxableAmt, Number(totCgst.toFixed(2)), Number(totSgst.toFixed(2)), Number(totIgst.toFixed(2)), roundOff, roundedNet, b.remark || '');
        invId = Number(resInv.lastInsertRowid);

        const insIt = db.prepare(`INSERT INTO invoice_items (invoice_id, sr_no, item_id, item_name, hsn_code, pcs, cut_mtr, qty, unit_name, rate, disc_pct, disc_amt, taxable_amt, gst_rate, cgst_rate, cgst_amt, sgst_rate, sgst_amt, igst_rate, igst_amt, total_amt, lot_no, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const it of computedItems) {
          insIt.run(invId, it.sr_no, Number(it.item_id), it.item_name, it.hsn_code || '', it.pcs, it.cut_mtr, it.qty, it.unit_name || '', it.rate, it.disc_pct, it.disc_amt, it.taxable_amt, it.gst_rate, it.cgst_rate, it.cgst_amt, it.sgst_rate, it.sgst_amt, it.igst_rate, it.igst_amt, it.total_amt, it.lot_no || '', it.remark || '');
        }

        const savedInv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId);
        postInvoiceToLedger(invId, savedInv, party.name);

        // Increment book serial
        db.prepare('UPDATE book_series SET next_no = next_no + 1 WHERE book_code = ?').run(b.book_code || 'SAL1');
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return sendJson(res, 200, { ok: true, id: invId });
    }

    if (p.startsWith('/api/invoices/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      const inv = db.prepare('SELECT doc_type FROM invoices WHERE id = ?').get(id);
      if (inv) {
        db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(inv.doc_type, id);
        db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
      }
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/invoices/') && method === 'PUT') {
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const company = db.prepare('SELECT * FROM company LIMIT 1').get();
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      const posCode = b.place_of_supply_code || party.state_code || company.state_code;
      const stRow = db.prepare('SELECT name FROM states WHERE code = ?').get(posCode);
      const supplyType = posCode === company.state_code ? 'INTRA' : 'INTER';

      let totPcs = 0, totQty = 0, totWeight = 0, grossAmt = 0, totCgst = 0, totSgst = 0, totIgst = 0;
      const computedItems = (b.items || []).map((it, idx) => {
        const pcs = Number(it.pcs || 0), qty = Number(it.qty || 0), rate = Number(it.rate || 0), discPct = Number(it.disc_pct || 0);
        const baseAmt = Number((qty * rate).toFixed(2));
        const discAmt = Number((baseAmt * discPct / 100).toFixed(2));
        const taxableAmt = Number((baseAmt - discAmt).toFixed(2));
        const gstRate = Number(it.gst_rate ?? 0);
        let cgstRate = 0, sgstRate = 0, igstRate = 0, cgstAmt = 0, sgstAmt = 0, igstAmt = 0;
        if (supplyType === 'INTRA') {
          cgstRate = gstRate / 2; sgstRate = gstRate / 2;
          cgstAmt = Number((taxableAmt * cgstRate / 100).toFixed(2));
          sgstAmt = Number((taxableAmt * sgstRate / 100).toFixed(2));
        } else {
          igstRate = gstRate;
          igstAmt = Number((taxableAmt * igstRate / 100).toFixed(2));
        }
        const totalAmt = Number((taxableAmt + cgstAmt + sgstAmt + igstAmt).toFixed(2));
        totPcs += pcs; totQty += qty; grossAmt += taxableAmt; totCgst += cgstAmt; totSgst += sgstAmt; totIgst += igstAmt;
        return { ...it, sr_no: idx + 1, pcs, cut_mtr: Number(it.cut_mtr || 0), qty, rate, disc_pct: discPct, disc_amt: discAmt, taxable_amt: taxableAmt, gst_rate: gstRate, cgst_rate: cgstRate, cgst_amt: cgstAmt, sgst_rate: sgstRate, sgst_amt: sgstAmt, igst_rate: igstRate, igst_amt: igstAmt, total_amt: totalAmt };
      });
      const discountAmt = Number(b.discount_amt || 0), freightAmt = Number(b.freight_amt || 0);
      const taxableAmt = Number((grossAmt - discountAmt + freightAmt).toFixed(2));
      const rawNet = Number((taxableAmt + totCgst + totSgst + totIgst).toFixed(2));
      const doRound = getSetting('gst_round_off', '1') === '1';
      const roundedNet = doRound ? Math.round(rawNet) : rawNet;
      const roundOff = Number((roundedNet - rawNet).toFixed(2));

      db.exec('BEGIN');
      try {
        db.prepare(`UPDATE invoices SET inv_no=?, inv_date=?, party_id=?, place_of_supply_code=?, place_of_supply_name=?, supply_type=?, challan_no=?, lr_no=?, vehicle_no=?, transport_name=?, broker_id=?, credit_days=?, due_date=?, tot_pcs=?, tot_qty=?, gross_amt=?, discount_amt=?, freight_amt=?, taxable_amt=?, cgst_amt=?, sgst_amt=?, igst_amt=?, round_off=?, net_amt=?, remark=? WHERE id=?`)
          .run(b.inv_no.trim(), b.inv_date, Number(b.party_id), posCode, stRow ? stRow.name : 'Gujarat', supplyType, b.challan_no || '', b.lr_no || '', b.vehicle_no || '', b.transport_name || '', b.broker_id || null, Number(b.credit_days || 0), b.due_date || '', totPcs, totQty, Number(grossAmt.toFixed(2)), discountAmt, freightAmt, taxableAmt, Number(totCgst.toFixed(2)), Number(totSgst.toFixed(2)), Number(totIgst.toFixed(2)), roundOff, roundedNet, b.remark || '', id);
        db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);
        const insIt = db.prepare(`INSERT INTO invoice_items (invoice_id, sr_no, item_id, item_name, hsn_code, pcs, cut_mtr, qty, unit_name, rate, disc_pct, disc_amt, taxable_amt, gst_rate, cgst_rate, cgst_amt, sgst_rate, sgst_amt, igst_rate, igst_amt, total_amt, lot_no, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const it of computedItems) {
          insIt.run(id, it.sr_no, Number(it.item_id), it.item_name, it.hsn_code || '', it.pcs, it.cut_mtr, it.qty, it.unit_name || '', it.rate, it.disc_pct, it.disc_amt, it.taxable_amt, it.gst_rate, it.cgst_rate, it.cgst_amt, it.sgst_rate, it.sgst_amt, it.igst_rate, it.igst_amt, it.total_amt, it.lot_no || '', it.remark || '');
        }
        const savedInv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
        postInvoiceToLedger(id, savedInv, party.name);
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); throw err; }
      return sendJson(res, 200, { ok: true, id });
    }

    // 8. Delivery Challans
    if (p === '/api/challans' && method === 'GET') {
      const rows = db.prepare(`SELECT c.*, p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.gstin AS party_gstin, p.address1 AS party_address1
        FROM challans c JOIN parties p ON c.party_id = p.id ORDER BY c.ch_date DESC, c.id DESC`).all();
      return sendJson(res, 200, rows);
    }

    if (p.startsWith('/api/challans/') && method === 'GET') {
      const id = Number(p.split('/').pop());
      const ch = db.prepare(`SELECT c.*, p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.address1 AS party_address1, p.city AS party_city, p.gstin AS party_gstin
        FROM challans c JOIN parties p ON c.party_id = p.id WHERE c.id = ?`).get(id);
      if (!ch) return sendJson(res, 404, { error: 'Challan not found' });
      ch.items = db.prepare('SELECT * FROM challan_items WHERE challan_id = ? ORDER BY sr_no').all(id);
      return sendJson(res, 200, ch);
    }

    if (p === '/api/challans' && method === 'POST') {
      const b = await readBody(req);
      let chId;
      db.exec('BEGIN');
      try {
        let totPcs = 0, totQty = 0, totWt = 0, estAmt = 0;
        for (const it of (b.items || [])) {
          totPcs += Number(it.pcs || 0);
          totQty += Number(it.qty || 0);
          totWt += Number(it.weight || 0);
          estAmt += Number(it.qty || 0) * Number(it.rate || 0);
        }
        const r = db.prepare(`INSERT INTO challans (ch_type, ch_no, ch_date, party_id, broker_id, transport_name, lr_no, vehicle_no, order_no, tot_pcs, tot_qty, tot_weight, est_amt, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(b.ch_type || 'SAL', b.ch_no.trim(), b.ch_date, Number(b.party_id), b.broker_id || null, b.transport_name || '', b.lr_no || '', b.vehicle_no || '', b.order_no || '', totPcs, totQty, totWt, Number(estAmt.toFixed(2)), b.remark || '');
        chId = Number(r.lastInsertRowid);
        const ins = db.prepare(`INSERT INTO challan_items (challan_id, sr_no, item_id, item_name, hsn_code, taka_no, pcs, qty, weight, rate, amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        (b.items || []).forEach((it, idx) => {
          const amt = Number((Number(it.qty || 0) * Number(it.rate || 0)).toFixed(2));
          ins.run(chId, idx + 1, Number(it.item_id), it.item_name, it.hsn_code || '', it.taka_no || '', Number(it.pcs || 0), Number(it.qty || 0), Number(it.weight || 0), Number(it.rate || 0), amt, it.remark || '');
        });
        db.prepare('UPDATE book_series SET next_no = next_no + 1 WHERE module = ?').run('CHLN');
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return sendJson(res, 200, { ok: true, id: chId });
    }

    if (p.startsWith('/api/challans/') && method === 'DELETE') {
      db.prepare('DELETE FROM challans WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // 9. Vouchers (Cash/Bank Receipt/Payment, JV, DB/CR Note)
    if (p === '/api/vouchers' && method === 'GET') {
      const vType = q.get('v_type');
      let sql = `SELECT v.*, p.name AS cash_bank_name FROM vouchers v LEFT JOIN parties p ON v.cash_bank_party_id = p.id WHERE 1=1`;
      const params = [];
      if (vType) { sql += ' AND v.v_type = ?'; params.push(vType); }
      sql += ' ORDER BY v.v_date DESC, v.id DESC';
      const rows = db.prepare(sql).all(...params);
      for (const r of rows) {
        r.lines = db.prepare('SELECT vl.*, p.name AS party_name FROM voucher_lines vl JOIN parties p ON vl.party_id = p.id WHERE vl.voucher_id = ? ORDER BY vl.sr_no').all(r.id);
      }
      return sendJson(res, 200, rows);
    }

    if (p === '/api/vouchers' && method === 'POST') {
      const b = await readBody(req);
      if (!Array.isArray(b.lines) || b.lines.length === 0) return sendJson(res, 400, { error: 'At least one line is required' });

      if (['JOURNL', 'DBNOTE', 'CRNOTE'].includes(b.v_type)) {
        const dbSum = b.lines.filter(l => l.drcr === 'D').reduce((s, l) => s + Number(l.amount || 0), 0);
        const crSum = b.lines.filter(l => l.drcr === 'C').reduce((s, l) => s + Number(l.amount || 0), 0);
        if (Math.abs(dbSum - crSum) > 0.01) {
          return sendJson(res, 400, { error: `Debit (${dbSum.toFixed(2)}) and Credit (${crSum.toFixed(2)}) must be equal!` });
        }
      }

      const totalAmt = b.lines.reduce((s, l) => s + (['BNKRCT', 'CASRCT', 'BNKPMT', 'CASPMT'].includes(b.v_type) ? Number(l.amount || 0) : (l.drcr === 'D' ? Number(l.amount || 0) : 0)), 0);

      let vId;
      db.exec('BEGIN');
      try {
        const r = db.prepare(`INSERT INTO vouchers (v_type, v_no, v_date, cash_bank_party_id, total_amt, cheque_no, cheque_date, is_cleared, ref_bill_no, narration)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(b.v_type, b.v_no.trim(), b.v_date, b.cash_bank_party_id || null, Number(totalAmt.toFixed(2)), b.cheque_no || '', b.cheque_date || '', b.is_cleared === false ? 0 : 1, b.ref_bill_no || '', b.narration || '');
        vId = Number(r.lastInsertRowid);

        const insLn = db.prepare(`INSERT INTO voucher_lines (voucher_id, sr_no, party_id, drcr, amount, cheque_no, ref_bill_no, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        b.lines.forEach((ln, idx) => {
          insLn.run(vId, idx + 1, Number(ln.party_id), ln.drcr || 'C', Number(ln.amount || 0), ln.cheque_no || '', ln.ref_bill_no || '', ln.remark || '');
        });

        const savedV = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(vId);
        postVoucherToLedger(vId, savedV, b.lines);

        // Optional bill-to-bill adjustments
        if (Array.isArray(b.adjustments)) {
          const insAdj = db.prepare('INSERT INTO bill_adjustments (invoice_id, voucher_id, adj_date, party_id, adj_amt, remark) VALUES (?, ?, ?, ?, ?, ?)');
          for (const adj of b.adjustments) {
            if (Number(adj.adj_amt) > 0) {
              insAdj.run(Number(adj.invoice_id), vId, b.v_date, Number(adj.party_id), Number(adj.adj_amt), b.v_no);
              recalcInvoicePaid(Number(adj.invoice_id));
            }
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return sendJson(res, 200, { ok: true, id: vId });
    }

    if (p.startsWith('/api/vouchers/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      const v = db.prepare('SELECT v_type FROM vouchers WHERE id = ?').get(id);
      const affectedInvs = db.prepare('SELECT DISTINCT invoice_id FROM bill_adjustments WHERE voucher_id = ?').all(id);
      if (v) {
        db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(v.v_type, id);
        db.prepare('DELETE FROM vouchers WHERE id = ?').run(id);
        for (const row of affectedInvs) recalcInvoicePaid(row.invoice_id);
      }
      return sendJson(res, 200, { ok: true });
    }

    // 10. Textile Production: Beams & Patia
    if (p === '/api/beams' && method === 'GET') {
      return sendJson(res, 200, db.prepare(`SELECT b.*, k.name AS khata_name, p.name AS party_name, i.name AS item_name
        FROM beams b LEFT JOIN khatas k ON b.khata_id = k.id LEFT JOIN parties p ON b.party_id = p.id LEFT JOIN items i ON b.item_id = i.id ORDER BY b.id DESC`).all());
    }
    if (p === '/api/beams' && method === 'POST') {
      const b = await readBody(req);
      const totMtr = Number(b.tot_mtr || 0), recMtr = Number(b.rec_mtr || 0);
      const shortagePct = totMtr > 0 ? Number((((totMtr - recMtr) / totMtr) * 100).toFixed(2)) : 0;
      db.prepare(`INSERT INTO beams (beam_no, load_date, khata_id, party_id, item_id, loom_no, ends, net_weight, tot_mtr, rec_mtr, tot_taka, rec_taka, shortage_pct, bhidan_date, is_over, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.beam_no.trim(), b.load_date, b.khata_id || null, b.party_id || null, b.item_id || null, b.loom_no || '', Number(b.ends || 0), Number(b.net_weight || 0), totMtr, recMtr, Number(b.tot_taka || 0), Number(b.rec_taka || 0), shortagePct, b.bhidan_date || '', b.is_over ? 1 : 0, b.remark || '');
      return sendJson(res, 200, { ok: true });
    }
    if (p.startsWith('/api/beams/') && method === 'DELETE') {
      db.prepare('DELETE FROM beams WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/patia' && method === 'GET') {
      return sendJson(res, 200, db.prepare(`SELECT pe.*, k.name AS karigar_name, i.name AS item_name
        FROM patia_entries pe LEFT JOIN karigars k ON pe.karigar_id = k.id LEFT JOIN items i ON pe.item_id = i.id ORDER BY pe.entry_date DESC, pe.id DESC`).all());
    }
    if (p === '/api/patia' && method === 'POST') {
      const b = await readBody(req);
      const mtr = Number(b.mtr || 0), bmtr = Number(b.bmtr || 0), rate = Number(b.rate || 0);
      const wage = Number(((mtr + bmtr) * rate).toFixed(2));
      db.prepare(`INSERT INTO patia_entries (entry_date, karigar_id, loom_no, item_id, mtr, bmtr, rate, wage_amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.entry_date, b.karigar_id || null, b.loom_no || '', b.item_id || null, mtr, bmtr, rate, wage, b.remark || '');
      return sendJson(res, 200, { ok: true });
    }
    if (p.startsWith('/api/patia/') && method === 'DELETE') {
      db.prepare('DELETE FROM patia_entries WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // 11. Reports
    if (p === '/api/reports/party-ledger' && method === 'GET') {
      const partyId = Number(q.get('party_id'));
      const from = q.get('from') || '2000-01-01';
      const to = q.get('to') || '2099-12-31';
      const party = db.prepare(`SELECT p.*, g.name AS group_name FROM parties p LEFT JOIN account_groups g ON p.group_id = g.id WHERE p.id = ?`).get(partyId);
      if (!party) return sendJson(res, 404, { error: 'Party not found' });

      const baseOp = party.opening_drcr === 'D' ? party.opening_bal : -party.opening_bal;
      const priorSum = db.prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM acc_ledger WHERE party_id = ? AND vou_date < ?').get(partyId, from).s;
      const opening = Number((baseOp + priorSum).toFixed(2));

      const entries = db.prepare('SELECT * FROM acc_ledger WHERE party_id = ? AND vou_date >= ? AND vou_date <= ? ORDER BY vou_date, id').all(partyId, from, to);
      let running = opening;
      const rows = entries.map(e => {
        running = Number((running + e.amount).toFixed(2));
        return {
          ...e,
          debit: e.amount > 0 ? e.amount : 0,
          credit: e.amount < 0 ? Math.abs(e.amount) : 0,
          balance: Math.abs(running),
          drcr: running < 0 ? 'CR' : 'DB'
        };
      });
      return sendJson(res, 200, { party, opening, closing: running, rows });
    }

    if (p === '/api/reports/outstanding' && method === 'GET') {
      const docType = q.get('doc_type') || 'SAL'; // SAL or PUR
      const partyId = q.get('party_id');
      const onlyUnpaid = q.get('only_unpaid') !== '0';
      const intPct = Number(q.get('interest_pct') || getSetting('default_interest_pct', '24'));
      const asOf = q.get('as_of') || new Date().toISOString().slice(0, 10);

      let sql = `SELECT i.*, p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.gstin AS party_gstin, b.name AS broker_name
        FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN brokers b ON i.broker_id = b.id
        WHERE i.doc_type = ?`;
      const params = [docType];
      if (partyId) { sql += ' AND i.party_id = ?'; params.push(Number(partyId)); }
      if (onlyUnpaid) { sql += ' AND i.is_paid = 0'; }
      sql += ' ORDER BY i.inv_date, i.id';

      const rows = db.prepare(sql).all(...params).map(r => {
        const pending = Number((Math.abs(r.net_amt) - r.paid_amt).toFixed(2));
        const d1 = new Date(r.due_date || r.inv_date);
        const d2 = new Date(asOf);
        const overdueDays = Math.max(0, Math.floor((d2 - d1) / 86400000));
        const interest = overdueDays > 0 ? Number((pending * (intPct / 100) * (overdueDays / 365)).toFixed(2)) : 0;
        return { ...r, pending_amt: pending, overdue_days: overdueDays, interest_amt: interest };
      });
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/daybook' && method === 'GET') {
      const from = q.get('from') || new Date().toISOString().slice(0, 10);
      const to = q.get('to') || new Date().toISOString().slice(0, 10);
      const rows = db.prepare(`SELECT l.*, p.name AS party_name
        FROM acc_ledger l JOIN parties p ON l.party_id = p.id
        WHERE l.vou_date >= ? AND l.vou_date <= ?
        ORDER BY l.vou_date, l.ref_type, l.ref_id, l.id`).all(from, to);
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/stock-status' && method === 'GET') {
      const rows = db.prepare(`
        SELECT i.id, i.code, i.name, i.hsn_code, i.gst_rate, i.sale_rate, i.purchase_rate, i.opening_qty, u.name AS unit_name, c.name AS category_name,
          COALESCE((SELECT SUM(ii.qty) FROM invoice_items ii JOIN invoices inv ON ii.invoice_id = inv.id WHERE ii.item_id = i.id AND inv.doc_type IN ('PUR','RETSAL')), 0) AS in_qty,
          COALESCE((SELECT SUM(ii.qty) FROM invoice_items ii JOIN invoices inv ON ii.invoice_id = inv.id WHERE ii.item_id = i.id AND inv.doc_type IN ('SAL','RETPUR')), 0) AS out_qty
        FROM items i
        LEFT JOIN units u ON i.unit_id = u.id
        LEFT JOIN categories c ON i.category_id = c.id
        WHERE i.is_non_stock = 0
        ORDER BY i.name
      `).all().map(r => {
        const closing = Number((r.opening_qty + r.in_qty - r.out_qty).toFixed(3));
        return { ...r, closing_qty: closing, stock_value: Number((closing * r.purchase_rate).toFixed(2)) };
      });
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/trial-balance' && method === 'GET') {
      const to = q.get('to') || '2099-12-31';
      const rows = db.prepare(`
        SELECT p.id, p.name, g.name AS group_name, g.id AS group_id,
          (CASE WHEN p.opening_drcr = 'D' THEN p.opening_bal ELSE -p.opening_bal END) +
          COALESCE((SELECT SUM(l.amount) FROM acc_ledger l WHERE l.party_id = p.id AND l.vou_date <= ?), 0) AS net_bal
        FROM parties p
        JOIN account_groups g ON p.group_id = g.id
        ORDER BY g.id, p.name
      `).all(to).filter(r => Math.abs(r.net_bal) > 0.005).map(r => ({
        ...r,
        debit: r.net_bal > 0 ? Number(r.net_bal.toFixed(2)) : 0,
        credit: r.net_bal < 0 ? Number(Math.abs(r.net_bal).toFixed(2)) : 0
      }));
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/gst' && method === 'GET') {
      const from = q.get('from') || '2000-01-01';
      const to = q.get('to') || '2099-12-31';
      const kind = q.get('kind') || 'gstr1';

      if (kind === 'gstr1' || kind === 'gstr2') {
        const dt = kind === 'gstr1' ? 'SAL' : 'PUR';
        const rows = db.prepare(`SELECT i.*, p.name AS party_name, p.gstin AS party_gstin, p.registration_type
          FROM invoices i JOIN parties p ON i.party_id = p.id
          WHERE i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?
          ORDER BY i.inv_date, i.id`).all(dt, from, to);
        return sendJson(res, 200, rows);
      }

      if (kind === 'hsn') {
        const dt = q.get('doc_type') || 'SAL';
        const rows = db.prepare(`SELECT COALESCE(NULLIF(ii.hsn_code,''), 'UNSPECIFIED') AS hsn_code, ii.unit_name, ii.gst_rate,
            SUM(ii.qty) AS tot_qty, SUM(ii.taxable_amt) AS tot_taxable,
            SUM(ii.cgst_amt) AS tot_cgst, SUM(ii.sgst_amt) AS tot_sgst, SUM(ii.igst_amt) AS tot_igst, SUM(ii.total_amt) AS tot_val
          FROM invoice_items ii JOIN invoices i ON ii.invoice_id = i.id
          WHERE i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?
          GROUP BY ii.hsn_code, ii.unit_name, ii.gst_rate
          ORDER BY hsn_code, ii.gst_rate`).all(dt, from, to);
        return sendJson(res, 200, rows);
      }

      if (kind === 'gstr3b') {
        const sumBy = dt => db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(taxable_amt),0) AS taxable, COALESCE(SUM(cgst_amt),0) AS cgst, COALESCE(SUM(sgst_amt),0) AS sgst, COALESCE(SUM(igst_amt),0) AS igst, COALESCE(SUM(net_amt),0) AS net
          FROM invoices WHERE doc_type = ? AND inv_date >= ? AND inv_date <= ?`).get(dt, from, to);
        return sendJson(res, 200, {
          outward_sal: sumBy('SAL'),
          outward_ret: sumBy('RETSAL'),
          inward_pur: sumBy('PUR'),
          inward_ret: sumBy('RETPUR')
        });
      }
    }

    // 12. WhatsApp Desktop Launcher
    if (p === '/api/whatsapp/send' && method === 'POST') {
      const b = await readBody(req);
      let phone = String(b.phone || '').replace(/\D/g, '');
      const cc = getSetting('wa_country_code', '91');
      if (phone.length === 10) phone = cc + phone;
      if (!phone) return sendJson(res, 400, { error: 'Valid mobile/WhatsApp number is required on Party Master.' });

      const text = b.message || '';
      db.prepare('INSERT INTO whatsapp_logs (party_id, phone, doc_type, doc_no, message) VALUES (?, ?, ?, ?, ?)')
        .run(b.party_id || null, phone, b.doc_type || 'GENERAL', b.doc_no || '', text);

      const waUrl = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}`;
      exec(`cmd /c start "" "${waUrl}"`, err => {
        if (err) console.error('WhatsApp launch error:', err.message);
      });
      return sendJson(res, 200, { ok: true, phone, waUrl });
    }

    // 13. Database Backup
    if (p === '/api/backup' && method === 'POST') {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const dest = path.join(BACKUP_DIR, `newtech_gst_${stamp}.db`);
      fs.copyFileSync(DB_PATH, dest);
      return sendJson(res, 200, { ok: true, file: path.basename(dest), path: dest });
    }

    if (p === '/api/backups' && method === 'GET') {
      const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db')).sort().reverse();
      return sendJson(res, 200, files);
    }

    return sendJson(res, 404, { error: 'Unknown API endpoint' });
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, 500, { error: err.message });
  }
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }
  let rel = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`NEWTECH GST ERP running at http://localhost:${PORT}`);
});
