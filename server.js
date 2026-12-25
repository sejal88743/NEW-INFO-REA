const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const { exec } = require('node:child_process');
const { db, DATA_DIR, BACKUP_DIR, DB_PATH, ensureCompanyBooks } = require('./db');
const { scanEntryImage, lookupGstinViaWeb, ALLOWED_MODELS } = require('./scanner');
const {
  sanitizeBaseName,
  resolveSafeServerFolder,
  scanFolderFiles,
  buildAccessXml,
  buildAccessSql,
  buildAccessManifest,
  buildAccessVbs,
  buildAccessBat,
  writeAccessKitToFolder
} = require('./access-bridge');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// ---------------- Security: Password Hashing & In-Memory Sessions ----------------
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map(); // token -> { userId, username, full_name, role, permissions, expiresAt }

const DEFAULT_ROLE_PERMS = {
  ADMIN: {
    masters: { view: true, add: true, edit: true, delete: true, print: true },
    production: { view: true, add: true, edit: true, delete: true, print: true },
    sales: { view: true, add: true, edit: true, delete: true, print: true },
    purchase: { view: true, add: true, edit: true, delete: true, print: true },
    accounts: { view: true, add: true, edit: true, delete: true, print: true },
    reports: { view: true, export: true, print: true },
    gst: { view: true, export: true, print: true },
    settings: true,
    user_mgmt: true,
    company_switch: true,
    scanner: true,
    whatsapp: true
  },
  ACCOUNTANT: {
    masters: { view: true, add: true, edit: true, delete: false, print: true },
    production: { view: true, add: false, edit: false, delete: false, print: true },
    sales: { view: true, add: true, edit: true, delete: false, print: true },
    purchase: { view: true, add: true, edit: true, delete: false, print: true },
    accounts: { view: true, add: true, edit: true, delete: false, print: true },
    reports: { view: true, export: true, print: true },
    gst: { view: true, export: true, print: true },
    settings: false,
    user_mgmt: false,
    company_switch: true,
    scanner: true,
    whatsapp: true
  },
  OPERATOR: {
    masters: { view: true, add: true, edit: false, delete: false, print: true },
    production: { view: true, add: true, edit: true, delete: false, print: true },
    sales: { view: true, add: true, edit: false, delete: false, print: true },
    purchase: { view: true, add: true, edit: false, delete: false, print: true },
    accounts: { view: true, add: true, edit: false, delete: false, print: true },
    reports: { view: true, export: true, print: true },
    gst: { view: true, export: false, print: true },
    settings: false,
    user_mgmt: false,
    company_switch: true,
    scanner: true,
    whatsapp: true
  },
  VIEWER: {
    masters: { view: true, add: false, edit: false, delete: false, print: true },
    production: { view: true, add: false, edit: false, delete: false, print: true },
    sales: { view: true, add: false, edit: false, delete: false, print: true },
    purchase: { view: true, add: false, edit: false, delete: false, print: true },
    accounts: { view: true, add: false, edit: false, delete: false, print: true },
    reports: { view: true, export: true, print: true },
    gst: { view: true, export: true, print: true },
    settings: false,
    user_mgmt: false,
    company_switch: true,
    scanner: false,
    whatsapp: false
  }
};

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function parsePerms(userRow) {
  if (!userRow) return DEFAULT_ROLE_PERMS.VIEWER;
  if (userRow.role === 'ADMIN') return DEFAULT_ROLE_PERMS.ADMIN;
  try {
    const p = JSON.parse(userRow.permissions_json || '{}');
    if (p && Object.keys(p).length) return p;
  } catch {}
  return DEFAULT_ROLE_PERMS[userRow.role] || DEFAULT_ROLE_PERMS.OPERATOR;
}

function sanitizeUser(u) {
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    is_active: u.is_active,
    last_login_at: u.last_login_at,
    created_at: u.created_at,
    permissions: parsePerms(u)
  };
}

function createSession(userObj) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    ...userObj,
    expiresAt: Date.now() + SESSION_TTL_MS
  });
  return token;
}

function getSessionFromReq(req) {
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+([a-f0-9]+)$/i);
  if (!m) return null;
  const sess = sessions.get(m[1]);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(m[1]);
    return null;
  }
  sess.expiresAt = Date.now() + SESSION_TTL_MS;
  return { token: m[1], user: sess };
}

function hasPerm(user, mod, action) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const p = user.permissions || {};
  if (!action) return Boolean(p[mod]);
  return Boolean(p[mod] && p[mod][action]);
}

// ---------------- Helpers ----------------
function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 20 * 1024 * 1024) reject(new Error('Body too large (max 20MB)'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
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

function getCompany(id) {
  return db.prepare('SELECT * FROM company WHERE id = ?').get(Number(id) || 1)
    || db.prepare('SELECT * FROM company ORDER BY id LIMIT 1').get();
}

function parseCompanyIds(q) {
  const rawMulti = q.get('company_ids');
  if (rawMulti === 'ALL') {
    return db.prepare('SELECT id FROM company ORDER BY id').all().map(r => r.id);
  }
  if (rawMulti) {
    const ids = rawMulti.split(',').map(x => Number(x.trim())).filter(n => Number.isFinite(n) && n > 0);
    if (ids.length) return ids;
  }
  const single = Number(q.get('company_id'));
  if (Number.isFinite(single) && single > 0) return [single];
  const first = db.prepare('SELECT id FROM company ORDER BY id LIMIT 1').get();
  return [first ? first.id : 1];
}

function inClause(col, ids) {
  return { sql: `${col} IN (${ids.map(() => '?').join(',')})`, params: ids };
}

function getSystemPartyId(nameLike) {
  const row = db.prepare('SELECT id FROM parties WHERE name = ? LIMIT 1').get(nameLike);
  return row ? row.id : null;
}

function padNo(n, len) {
  return String(n).padStart(Number(len) || 4, '0');
}

// Smart Indian Name & Address Capitalization
const UPPER_TOKENS = new Set(['GST', 'GSTIN', 'PAN', 'LLP', 'HUF', 'GIDC', 'MIDC', 'SEZ', 'OPC', 'AC', 'A/C', 'ID', 'NO', 'ST', 'RD', 'NR', 'OPP', 'IND', 'LTD', 'PVT', 'CO', 'PO', 'PIN', 'NH', 'SH', 'IFSC', 'NEFT', 'RTGS', 'UPI', 'B/H', 'S/O', 'D/O', 'W/O', 'C/O', 'II', 'III', 'IV']);
const SMALL_WORDS = new Set(['of', 'and', 'the', 'in', 'at', 'to', 'for', 'by', 'on', 'with']);

function smartCap(text, isCode = false) {
  const s = String(text ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  if (isCode) return s.toUpperCase();
  const mode = getSetting('auto_cap_mode', 'SMART_INDIAN');
  if (mode === 'OFF') return s;
  if (mode === 'UPPER_CASE') return s.toUpperCase();
  const words = s.toLowerCase().split(' ');
  return words.map((w, idx) => {
    const clean = w.replace(/[.,()]/g, '').toUpperCase();
    if (mode === 'SMART_INDIAN') {
      if (clean === 'PVT') return w.includes('.') ? 'Pvt.' : 'Pvt';
      if (clean === 'LTD') return w.includes('.') ? 'Ltd.' : 'Ltd';
      if (clean === 'MS' || w === 'm/s') return 'M/s';
      if (UPPER_TOKENS.has(clean) && clean.length >= 2 && ['GIDC', 'MIDC', 'LLP', 'HUF', 'SEZ', 'GST', 'IFSC', 'NEFT', 'RTGS', 'UPI', 'B/H', 'S/O', 'D/O', 'W/O', 'C/O', 'A/C', 'OPC', 'II', 'III', 'IV'].includes(clean)) {
        return w.toUpperCase();
      }
      if (idx > 0 && SMALL_WORDS.has(w)) return w;
    }
    return w.replace(/^[a-z]/, c => c.toUpperCase()).replace(/(-|\/)([a-z])/g, (_, sep, c) => sep + c.toUpperCase());
  }).join(' ');
}

// SSRF Protection for Remote Sync URL
async function assertSafeRemoteUrl(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error('Invalid Sync Server URL'); }
  if (!['https:', 'http:'].includes(u.protocol)) throw new Error('Sync URL must use http:// or https://');
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) {
    throw new Error('Sync URL cannot point to a private/loopback address.');
  }
  const addrs = await dns.lookup(host, { all: true }).catch(() => []);
  for (const a of addrs) {
    const ip = a.address;
    if (
      ip.startsWith('10.') || ip.startsWith('127.') || ip.startsWith('169.254.') ||
      ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
      ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')
    ) {
      throw new Error('Sync URL resolves to a blocked private network address.');
    }
  }
  return u.toString();
}

function xmlEsc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function postInvoiceToLedger(invId, inv, partyName) {
  const cid = inv.company_id || 1;
  db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(inv.doc_type, invId);

  const isSaleSide = inv.doc_type === 'SAL' || inv.doc_type === 'RETPUR';
  const signParty = isSaleSide ? 1 : -1;

  const ins = db.prepare(`INSERT INTO acc_ledger (company_id, ref_type, ref_id, vou_no, vou_date, party_id, contra_name, amount, bill_no, narration)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const basePartyId = (inv.doc_type === 'SAL' || inv.doc_type === 'RETSAL')
    ? getSystemPartyId('GST Sales A/c')
    : getSystemPartyId('GST Purchase A/c');
  const cgstId = getSystemPartyId('CGST Output / Input A/c');
  const sgstId = getSystemPartyId('SGST Output / Input A/c');
  const igstId = getSystemPartyId('IGST Output / Input A/c');
  const roundId = getSystemPartyId('Round Off A/c');
  const freightId = getSystemPartyId('Freight & Cartage A/c');
  const discId = getSystemPartyId('Discount A/c');

  ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, inv.party_id,
    isSaleSide ? 'GST Sales' : 'GST Purchase',
    Number((signParty * inv.net_amt).toFixed(2)), inv.inv_no, inv.remark || '');

  const goodsBase = Number((inv.gross_amt + inv.other_add_amt - inv.other_less_amt).toFixed(2));
  if (basePartyId && goodsBase !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, basePartyId, partyName,
      Number((-signParty * goodsBase).toFixed(2)), inv.inv_no, inv.remark || '');
  }
  if (discId && inv.discount_amt !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, discId, partyName,
      Number((signParty * inv.discount_amt).toFixed(2)), inv.inv_no, 'Invoice Discount');
  }
  if (freightId && inv.freight_amt !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, freightId, partyName,
      Number((-signParty * inv.freight_amt).toFixed(2)), inv.inv_no, 'Freight');
  }
  if (cgstId && inv.cgst_amt !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, cgstId, partyName,
      Number((-signParty * inv.cgst_amt).toFixed(2)), inv.inv_no, 'CGST');
  }
  if (sgstId && inv.sgst_amt !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, sgstId, partyName,
      Number((-signParty * inv.sgst_amt).toFixed(2)), inv.inv_no, 'SGST');
  }
  if (igstId && inv.igst_amt !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, igstId, partyName,
      Number((-signParty * inv.igst_amt).toFixed(2)), inv.inv_no, 'IGST');
  }
  if (roundId && inv.round_off !== 0) {
    ins.run(cid, inv.doc_type, invId, inv.inv_no, inv.inv_date, roundId, partyName,
      Number((-signParty * inv.round_off).toFixed(2)), inv.inv_no, 'Round Off');
  }
}

function postVoucherToLedger(vId, v, lines) {
  const cid = v.company_id || 1;
  db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(v.v_type, vId);
  const ins = db.prepare(`INSERT INTO acc_ledger (company_id, ref_type, ref_id, vou_no, vou_date, party_id, contra_name, amount, cheque_no, bill_no, narration)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  if (['BNKRCT', 'CASRCT', 'BNKPMT', 'CASPMT'].includes(v.v_type)) {
    const isReceipt = v.v_type.endsWith('RCT');
    const cbParty = db.prepare('SELECT name FROM parties WHERE id = ?').get(v.cash_bank_party_id);
    const cbName = cbParty ? cbParty.name : 'Cash/Bank';
    const cbAmt = isReceipt ? v.total_amt : -v.total_amt;
    const contraLabel = lines.length === 1
      ? (db.prepare('SELECT name FROM parties WHERE id = ?').get(lines[0].party_id)?.name || 'Party')
      : `${lines.length} Party(s)`;
    ins.run(cid, v.v_type, vId, v.v_no, v.v_date, v.cash_bank_party_id, contraLabel, Number(cbAmt.toFixed(2)), v.cheque_no || '', v.ref_bill_no || '', v.narration || '');
    for (const ln of lines) {
      const pAmt = isReceipt ? -Math.abs(ln.amount) : Math.abs(ln.amount);
      ins.run(cid, v.v_type, vId, v.v_no, v.v_date, ln.party_id, cbName, Number(pAmt.toFixed(2)), ln.cheque_no || v.cheque_no || '', ln.ref_bill_no || '', ln.remark || v.narration || '');
    }
  } else {
    for (const ln of lines) {
      const amt = ln.drcr === 'D' ? Math.abs(ln.amount) : -Math.abs(ln.amount);
      ins.run(cid, v.v_type, vId, v.v_no, v.v_date, ln.party_id, v.v_type, Number(amt.toFixed(2)), ln.cheque_no || '', ln.ref_bill_no || '', ln.remark || v.narration || '');
    }
  }
}

function recalcInvoicePaid(invoiceId) {
  const row = db.prepare('SELECT COALESCE(SUM(adj_amt + diff_amt), 0) AS paid FROM bill_adjustments WHERE invoice_id = ?').get(invoiceId);
  const inv = db.prepare('SELECT net_amt FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return;
  const paid = Number((row.paid || 0).toFixed(2));
  const isPaid = paid >= Math.abs(inv.net_amt) - 0.5 ? 1 : 0;
  db.prepare('UPDATE invoices SET paid_amt = ?, is_paid = ? WHERE id = ?').run(paid, isPaid, invoiceId);
}

function calcQtyForLine(it) {
  const per = String(it.unit_per || 'M').toUpperCase();
  if (per === 'W' && Number(it.weight || 0) > 0) return Number(it.weight);
  if (per === 'P' && Number(it.pcs || 0) > 0) return Number(it.pcs);
  return Number(it.qty || 0);
}

function computeInvoiceLines(b, company, party) {
  const posCode = b.place_of_supply_code || party.state_code || company.state_code;
  const stRow = db.prepare('SELECT name FROM states WHERE code = ?').get(posCode);
  const supplyType = posCode === company.state_code ? 'INTRA' : 'INTER';

  let totPcs = 0, totQty = 0, totWeight = 0, grossAmt = 0, totCgst = 0, totSgst = 0, totIgst = 0;
  const computedItems = b.items.map((it, idx) => {
    const pcs = Number(it.pcs || 0);
    const qty = Number(it.qty || 0);
    const weight = Number(it.weight || 0);
    const unitPer = String(it.unit_per || 'M').toUpperCase();
    const billQty = calcQtyForLine({ ...it, pcs, qty, weight, unit_per: unitPer });
    const rate = Number(it.rate || 0);
    const discPct = Number(it.disc_pct || 0);
    const baseAmt = Number((billQty * rate).toFixed(2));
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
    totPcs += pcs; totQty += qty; totWeight += weight; grossAmt += taxableAmt;
    totCgst += cgstAmt; totSgst += sgstAmt; totIgst += igstAmt;
    return { ...it, sr_no: idx + 1, pcs, cut_mtr: Number(it.cut_mtr || 0), qty, weight, unit_per: unitPer, rate, disc_pct: discPct, disc_amt: discAmt, taxable_amt: taxableAmt, gst_rate: gstRate, cgst_rate: cgstRate, cgst_amt: cgstAmt, sgst_rate: sgstRate, sgst_amt: sgstAmt, igst_rate: igstRate, igst_amt: igstAmt, total_amt: totalAmt };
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

  return {
    posCode, posName: stRow ? stRow.name : 'Gujarat', supplyType,
    computedItems, totPcs, totQty, totWeight,
    grossAmt: Number(grossAmt.toFixed(2)), discountPct, discountAmt,
    freightAmt, otherAddAmt, otherLessAmt, taxableAmt,
    totCgst: Number(totCgst.toFixed(2)), totSgst: Number(totSgst.toFixed(2)), totIgst: Number(totIgst.toFixed(2)),
    roundOff, roundedNet
  };
}

const PAN_ENTITY_TYPES = {
  P: 'Proprietorship (Individual)',
  C: 'Private / Public Company',
  F: 'Partnership Firm / LLP',
  H: 'HUF (Hindu Undivided Family)',
  T: 'Trust',
  A: 'Association of Persons',
  B: 'Body of Individuals',
  G: 'Government',
  L: 'Local Authority',
  J: 'Artificial Juridical Person'
};

async function handleApi(req, res, urlObj) {
  const p = urlObj.pathname;
  const q = urlObj.searchParams;
  const method = req.method;

  try {
    // ================= 0. AUTHENTICATION (PUBLIC ROUTES) =================
    if (p === '/api/auth/status' && method === 'GET') {
      const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
      const envPassSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
      const sessInfo = getSessionFromReq(req);
      return sendJson(res, 200, {
        needsSetup: userCount === 0 && !envPassSet,
        envPasscodeActive: envPassSet,
        authenticated: Boolean(sessInfo),
        user: sessInfo ? {
          id: sessInfo.user.userId,
          username: sessInfo.user.username,
          full_name: sessInfo.user.full_name,
          role: sessInfo.user.role,
          permissions: sessInfo.user.permissions
        } : null
      });
    }

    // One-time first-run Admin setup (locks itself permanently once any user exists)
    if (p === '/api/auth/setup' && method === 'POST') {
      const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
      const envPassSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
      if (userCount > 0 || envPassSet) {
        return sendJson(res, 403, { error: 'Admin setup is already completed.' });
      }
      const b = await readBody(req);
      const username = String(b.username || '').trim().toLowerCase();
      const fullName = smartCap(b.full_name || 'Administrator');
      const password = String(b.password || '');
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        return sendJson(res, 400, { error: 'Username must be 3-32 characters (letters, numbers, ., _, -).' });
      }
      if (password.length < 4) {
        return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      }
      const pwHash = hashPassword(password);
      const r = db.prepare(`INSERT INTO users (username, full_name, password_hash, role, permissions_json, is_active, last_login_at)
        VALUES (?, ?, ?, 'ADMIN', ?, 1, datetime('now','localtime'))`)
        .run(username, fullName, pwHash, JSON.stringify(DEFAULT_ROLE_PERMS.ADMIN));
      const userObj = { userId: Number(r.lastInsertRowid), username, full_name: fullName, role: 'ADMIN', permissions: DEFAULT_ROLE_PERMS.ADMIN };
      const token = createSession(userObj);
      return sendJson(res, 200, { ok: true, token, user: { id: userObj.userId, username, full_name: fullName, role: 'ADMIN', permissions: DEFAULT_ROLE_PERMS.ADMIN } });
    }

    if (p === '/api/auth/login' && method === 'POST') {
      const b = await readBody(req);
      const username = String(b.username || '').trim().toLowerCase();
      const password = String(b.password || '');
      if (!username || !password) return sendJson(res, 400, { error: 'Username and password are required.' });

      // Optional process.env.ADMIN_PASSCODE always overrides for 'admin'
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPass && username === 'admin') {
        const a = Buffer.from(password);
        const c = Buffer.from(envPass);
        if (a.length === c.length && crypto.timingSafeEqual(a, c)) {
          const userObj = { userId: 0, username: 'admin', full_name: 'Admin (Env)', role: 'ADMIN', permissions: DEFAULT_ROLE_PERMS.ADMIN };
          const token = createSession(userObj);
          return sendJson(res, 200, { ok: true, token, user: { id: 0, username: 'admin', full_name: 'Admin (Env)', role: 'ADMIN', permissions: DEFAULT_ROLE_PERMS.ADMIN } });
        }
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }

      const row = db.prepare('SELECT * FROM users WHERE LOWER(username) = ?').get(username);
      if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      db.prepare("UPDATE users SET last_login_at = datetime('now','localtime') WHERE id = ?").run(row.id);
      const perms = parsePerms(row);
      const userObj = { userId: row.id, username: row.username, full_name: row.full_name, role: row.role, permissions: perms };
      const token = createSession(userObj);
      return sendJson(res, 200, { ok: true, token, user: { id: row.id, username: row.username, full_name: row.full_name, role: row.role, permissions: perms } });
    }

    if (p === '/api/auth/logout' && method === 'POST') {
      const s = getSessionFromReq(req);
      if (s) sessions.delete(s.token);
      return sendJson(res, 200, { ok: true });
    }

    // ================= AUTH GUARD FOR ALL PROTECTED ROUTES =================
    const sess = getSessionFromReq(req);
    if (!sess) {
      return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
    }
    const curUser = sess.user;

    if (p === '/api/auth/change-password' && method === 'POST') {
      const b = await readBody(req);
      if (curUser.userId === 0) return sendJson(res, 400, { error: 'Admin password is managed by ADMIN_PASSCODE environment secret.' });
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(curUser.userId);
      if (!row || !verifyPassword(b.old_password || '', row.password_hash)) {
        return sendJson(res, 400, { error: 'Current password is incorrect.' });
      }
      if (String(b.new_password || '').length < 4) return sendJson(res, 400, { error: 'New password must be at least 4 characters.' });
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.new_password), curUser.userId);
      return sendJson(res, 200, { ok: true });
    }

    // ================= 0b. USER MANAGEMENT (ADMIN ONLY) =================
    if (p === '/api/users' && method === 'GET') {
      if (!hasPerm(curUser, 'user_mgmt')) return sendJson(res, 403, { error: 'Admin permission required.' });
      return sendJson(res, 200, db.prepare('SELECT * FROM users ORDER BY id').all().map(sanitizeUser));
    }

    if (p === '/api/users' && method === 'POST') {
      if (!hasPerm(curUser, 'user_mgmt')) return sendJson(res, 403, { error: 'Admin permission required.' });
      const b = await readBody(req);
      const username = String(b.username || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) return sendJson(res, 400, { error: 'Username must be 3-32 valid chars.' });
      if (String(b.password || '').length < 4) return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      const role = ['ADMIN', 'ACCOUNTANT', 'OPERATOR', 'VIEWER', 'CUSTOM'].includes(b.role) ? b.role : 'OPERATOR';
      const perms = b.permissions || DEFAULT_ROLE_PERMS[role] || DEFAULT_ROLE_PERMS.OPERATOR;
      const r = db.prepare(`INSERT INTO users (username, full_name, password_hash, role, permissions_json, is_active)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run(username, smartCap(b.full_name || username), hashPassword(b.password), role, JSON.stringify(perms), b.is_active === 0 ? 0 : 1);
      return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }

    if (p.startsWith('/api/users/') && method === 'PUT') {
      if (!hasPerm(curUser, 'user_mgmt')) return sendJson(res, 403, { error: 'Admin permission required.' });
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'User not found' });
      const role = ['ADMIN', 'ACCOUNTANT', 'OPERATOR', 'VIEWER', 'CUSTOM'].includes(b.role) ? b.role : existing.role;
      const perms = b.permissions || parsePerms(existing);
      const isActive = b.is_active === undefined ? existing.is_active : (b.is_active ? 1 : 0);
      if (b.password && String(b.password).length >= 4) {
        db.prepare('UPDATE users SET full_name=?, role=?, permissions_json=?, is_active=?, password_hash=? WHERE id=?')
          .run(smartCap(b.full_name || existing.full_name), role, JSON.stringify(perms), isActive, hashPassword(b.password), id);
      } else {
        db.prepare('UPDATE users SET full_name=?, role=?, permissions_json=?, is_active=? WHERE id=?')
          .run(smartCap(b.full_name || existing.full_name), role, JSON.stringify(perms), isActive, id);
      }
      // Refresh active sessions for updated user
      for (const [tk, sv] of sessions.entries()) {
        if (sv.userId === id) {
          if (!isActive) sessions.delete(tk);
          else { sv.role = role; sv.permissions = perms; sv.full_name = smartCap(b.full_name || existing.full_name); }
        }
      }
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/users/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'user_mgmt')) return sendJson(res, 403, { error: 'Admin permission required.' });
      const id = Number(p.split('/').pop());
      if (id === curUser.userId) return sendJson(res, 400, { error: 'Cannot delete the currently logged-in user.' });
      const target = db.prepare('SELECT role FROM users WHERE id = ?').get(id);
      if (target?.role === 'ADMIN') {
        const admins = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'ADMIN' AND is_active = 1").get().c;
        if (admins <= 1) return sendJson(res, 400, { error: 'Cannot delete the last remaining Admin user.' });
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
      for (const [tk, sv] of sessions.entries()) { if (sv.userId === id) sessions.delete(tk); }
      return sendJson(res, 200, { ok: true });
    }

    // ================= 1. BOOTSTRAP =================
    if (p === '/api/bootstrap' && method === 'GET') {
      const companies = db.prepare('SELECT * FROM company ORDER BY id').all();
      const reqCid = Number(q.get('company_id'));
      const company = companies.find(c => c.id === reqCid) || companies[0];
      const settingsRows = db.prepare('SELECT * FROM app_settings ORDER BY category, key').all();
      const settings = {};
      for (const r of settingsRows) settings[r.key] = r.value;
      const books = db.prepare('SELECT * FROM book_series WHERE company_id = ? ORDER BY module, id').all(company.id);
      if (books.length === 0) ensureCompanyBooks(company.id, company.code);
      return sendJson(res, 200, {
        company,
        companies,
        settings,
        settingsList: settingsRows,
        allowedModels: ALLOWED_MODELS,
        user: { id: curUser.userId, username: curUser.username, full_name: curUser.full_name, role: curUser.role, permissions: curUser.permissions },
        states: db.prepare('SELECT * FROM states ORDER BY code').all(),
        gstSlabs: db.prepare('SELECT * FROM gst_slabs ORDER BY rate').all(),
        accountGroups: db.prepare('SELECT * FROM account_groups ORDER BY id').all(),
        units: db.prepare('SELECT * FROM units ORDER BY id').all(),
        categories: db.prepare('SELECT * FROM categories ORDER BY id').all(),
        bookSeries: db.prepare('SELECT * FROM book_series WHERE company_id = ? ORDER BY module, id').all(company.id),
        allBookSeries: db.prepare('SELECT * FROM book_series ORDER BY company_id, module, id').all(),
        brokers: db.prepare('SELECT * FROM brokers ORDER BY name').all(),
        khatas: db.prepare('SELECT * FROM khatas ORDER BY name').all(),
        karigars: db.prepare('SELECT * FROM karigars ORDER BY name').all(),
        banks: db.prepare('SELECT * FROM banks ORDER BY name').all(),
        transports: db.prepare('SELECT * FROM transports ORDER BY name').all()
      });
    }

    // ================= 1b. GSTIN OPEN LOOKUP =================
    if (p === '/api/gstin-lookup' && method === 'GET') {
      const gstin = String(q.get('gstin') || '').trim().toUpperCase();
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin)) {
        return sendJson(res, 400, { error: 'Invalid 15-character GSTIN format (e.g. 24AAACN1234A1Z5).' });
      }
      const stateCode = gstin.slice(0, 2);
      const stRow = db.prepare('SELECT name FROM states WHERE code = ?').get(stateCode);
      const pan = gstin.slice(2, 12);
      const entityChar = pan[3];
      const base = {
        gstin,
        state_code: stateCode,
        state_name: stRow ? stRow.name : 'Gujarat',
        pan,
        entity_type: PAN_ENTITY_TYPES[entityChar] || 'Business Entity',
        registration_type: 'Regular',
        found: false,
        legal_name: '',
        trade_name: '',
        address1: '',
        city: '',
        pincode: '',
        status: '',
        source: 'GSTIN structure parsed'
      };

      // 1) Try open public GST check API if GSTIN_API_KEY env var is set
      if (process.env.GSTIN_API_KEY) {
        try {
          const resp = await fetch(`https://sheet.gstincheck.co.in/check/${encodeURIComponent(process.env.GSTIN_API_KEY)}/${encodeURIComponent(gstin)}`);
          if (resp.ok) {
            const j = await resp.json();
            if (j && j.flag && j.data) {
              const d = j.data;
              const adr = d.pradr?.addr || {};
              const addrLine = [adr.bno, adr.bnm, adr.flno, adr.st, adr.loc].filter(Boolean).join(', ');
              return sendJson(res, 200, {
                ...base,
                found: true,
                legal_name: smartCap(d.lgnm || ''),
                trade_name: smartCap(d.tradeNam || d.lgnm || ''),
                address1: smartCap(addrLine || d.pradr?.adr || ''),
                city: smartCap(adr.dst || adr.city || adr.loc || ''),
                pincode: String(adr.pncd || ''),
                status: d.sts || 'Active',
                registration_type: d.dty === 'Composition' ? 'Composition' : 'Regular',
                source: 'GSTINCheck Public Directory'
              });
            }
          }
        } catch (e) { console.error('GSTIN_API_KEY lookup error:', e.message); }
      }

      // 2) Try Gemini Google Search Grounding for public GST directory details (when GEMINI_API_KEY is available)
      if (process.env.GEMINI_API_KEY) {
        try {
          const w = await lookupGstinViaWeb(gstin, getSetting('gemini_model', 'gemini-helium'));
          if (w && w.found) {
            return sendJson(res, 200, {
              ...base,
              found: true,
              legal_name: smartCap(w.legal_name || ''),
              trade_name: smartCap(w.trade_name || w.legal_name || ''),
              address1: smartCap(w.address1 || ''),
              city: smartCap(w.city || ''),
              pincode: String(w.pincode || ''),
              status: w.status || '',
              registration_type: w.registration_type || 'Regular',
              source: w.source || 'Public Web GST Lookup (Gemini Search)'
            });
          }
        } catch (e) {
          return sendJson(res, 200, { ...base, warning: `Online lookup unavailable (${e.message}). State & PAN filled from GSTIN.` });
        }
      }

      return sendJson(res, 200, {
        ...base,
        warning: 'State, PAN & Entity Type auto-filled from GSTIN. For live name/address auto-fetch, set GEMINI_API_KEY or GSTIN_API_KEY in server Secrets.'
      });
    }

    // ================= 2. MULTI-COMPANY CRUD =================
    if (p === '/api/companies' && method === 'GET') {
      return sendJson(res, 200, db.prepare('SELECT * FROM company ORDER BY id').all());
    }

    if (p === '/api/companies' && method === 'POST') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings/Admin right required to create company.' });
      const b = await readBody(req);
      if (!b.name || !b.name.trim()) return sendJson(res, 400, { error: 'Company name is required' });
      const code = (b.code || b.name.replace(/[^A-Z0-9]/gi, '').slice(0, 8) + '2627').toUpperCase();
      const r = db.prepare(`INSERT INTO company (code, name, slogan, address1, address2, city, pincode, state_code, state_name, gstin, pan, phone, email, owner_name, owner_whatsapp, bank_name, bank_ac_no, bank_ifsc, bank_branch, fy_from, fy_to, terms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(code, smartCap(b.name), smartCap(b.slogan || ''), smartCap(b.address1 || ''), smartCap(b.address2 || ''), smartCap(b.city || 'Surat'), b.pincode || '', b.state_code || '24', b.state_name || 'Gujarat', smartCap(b.gstin || '', true), smartCap(b.pan || '', true), b.phone || '', b.email || '', smartCap(b.owner_name || ''), b.owner_whatsapp || '', smartCap(b.bank_name || ''), b.bank_ac_no || '', smartCap(b.bank_ifsc || '', true), smartCap(b.bank_branch || ''), b.fy_from || '2026-04-01', b.fy_to || '2027-03-31', b.terms || '1. Goods once sold will not be taken back.\n2. Interest @18% p.a. after due date.');
      const newId = Number(r.lastInsertRowid);
      ensureCompanyBooks(newId, code);
      return sendJson(res, 200, { ok: true, id: newId, company: getCompany(newId) });
    }

    if ((p === '/api/company' || p.startsWith('/api/companies/')) && method === 'PUT') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings/Admin right required to edit company.' });
      const b = await readBody(req);
      const id = p.startsWith('/api/companies/') ? Number(p.split('/').pop()) : Number(b.id || 1);
      db.prepare(`UPDATE company SET code=?, name=?, slogan=?, address1=?, address2=?, city=?, pincode=?, state_code=?, state_name=?, gstin=?, pan=?, phone=?, email=?, owner_name=?, owner_whatsapp=?, bank_name=?, bank_ac_no=?, bank_ifsc=?, bank_branch=?, fy_from=?, fy_to=?, terms=? WHERE id=?`)
        .run((b.code || `COMP${id}`).toUpperCase(), smartCap(b.name), smartCap(b.slogan || ''), smartCap(b.address1 || ''), smartCap(b.address2 || ''), smartCap(b.city || ''), b.pincode || '', b.state_code || '24', b.state_name || 'Gujarat', smartCap(b.gstin || '', true), smartCap(b.pan || '', true), b.phone || '', b.email || '', smartCap(b.owner_name || ''), b.owner_whatsapp || '', smartCap(b.bank_name || ''), b.bank_ac_no || '', smartCap(b.bank_ifsc || '', true), smartCap(b.bank_branch || ''), b.fy_from, b.fy_to, b.terms || '', id);
      return sendJson(res, 200, { ok: true, company: getCompany(id) });
    }

    if (p.startsWith('/api/companies/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings/Admin right required to delete company.' });
      const id = Number(p.split('/').pop());
      const cnt = db.prepare('SELECT COUNT(*) AS c FROM company').get().c;
      if (cnt <= 1) return sendJson(res, 400, { error: 'Cannot delete the only remaining company.' });
      const invCnt = db.prepare('SELECT COUNT(*) AS c FROM invoices WHERE company_id = ?').get(id).c;
      const chCnt = db.prepare('SELECT COUNT(*) AS c FROM challans WHERE company_id = ?').get(id).c;
      const vCnt = db.prepare('SELECT COUNT(*) AS c FROM vouchers WHERE company_id = ?').get(id).c;
      if (invCnt + chCnt + vCnt > 0) return sendJson(res, 400, { error: 'Company has transactions. Delete its bills/challans/vouchers first.' });
      db.prepare('DELETE FROM book_series WHERE company_id = ?').run(id);
      db.prepare('DELETE FROM company WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }

    // Settings
    if (p === '/api/settings' && method === 'PUT') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const b = await readBody(req);
      const stmt = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
      for (const [k, v] of Object.entries(b)) stmt.run(k, String(v));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/gst-slabs' && method === 'POST') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const b = await readBody(req);
      const rate = Number(b.rate);
      const half = Number((rate / 2).toFixed(2));
      db.prepare('INSERT INTO gst_slabs (name, rate, cgst_rate, sgst_rate, igst_rate) VALUES (?, ?, ?, ?, ?)')
        .run(b.name || `GST ${rate}%`, rate, half, half, rate);
      return sendJson(res, 200, { ok: true, gstSlabs: db.prepare('SELECT * FROM gst_slabs ORDER BY rate').all() });
    }

    if (p.startsWith('/api/gst-slabs/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      db.prepare('DELETE FROM gst_slabs WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/book-series' && method === 'POST') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const b = await readBody(req);
      const cid = Number(b.company_id || 1);
      db.prepare(`INSERT INTO book_series (company_id, book_code, book_name, module, prefix, suffix, pad_length, next_no, is_gst)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(book_code) DO UPDATE SET book_name=excluded.book_name, prefix=excluded.prefix, suffix=excluded.suffix, pad_length=excluded.pad_length, next_no=excluded.next_no, is_gst=excluded.is_gst`)
        .run(cid, b.book_code, b.book_name, b.module, b.prefix || '', b.suffix || '', Number(b.pad_length || 4), Number(b.next_no || 1), b.is_gst ? 1 : 0);
      return sendJson(res, 200, { ok: true, bookSeries: db.prepare('SELECT * FROM book_series WHERE company_id = ? ORDER BY module, id').all(cid) });
    }

    // ================= 3. PARTIES =================
    if (p === '/api/parties/balance' && method === 'GET') {
      const partyId = Number(q.get('party_id'));
      const cids = parseCompanyIds(q);
      const party = db.prepare('SELECT id, name, opening_bal, opening_drcr, broker_id, credit_days, gstin, state_code, state_name, city, address1, mobile, whatsapp_no FROM parties WHERE id = ?').get(partyId);
      if (!party) return sendJson(res, 404, { error: 'Party not found' });
      const baseOp = party.opening_drcr === 'D' ? party.opening_bal : -party.opening_bal;
      const inc = inClause('company_id', cids);
      const sum = db.prepare(`SELECT COALESCE(SUM(amount), 0) AS s FROM acc_ledger WHERE party_id = ? AND ${inc.sql}`).get(partyId, ...inc.params).s;
      const bal = Number((baseOp + sum).toFixed(2));
      return sendJson(res, 200, { party, balance: Math.abs(bal), drcr: bal < 0 ? 'Cr.' : 'Dr.', signed: bal });
    }

    if (p === '/api/parties' && method === 'GET') {
      return sendJson(res, 200, db.prepare(`SELECT p.*, g.name AS group_name, b.name AS broker_name
        FROM parties p LEFT JOIN account_groups g ON p.group_id = g.id LEFT JOIN brokers b ON p.broker_id = b.id ORDER BY p.name`).all());
    }

    if (p === '/api/parties' && method === 'POST') {
      if (!hasPerm(curUser, 'masters', 'add')) return sendJson(res, 403, { error: 'No permission to add Party.' });
      const b = await readBody(req);
      const st = db.prepare('SELECT name FROM states WHERE code = ?').get(b.state_code || '24');
      const r = db.prepare(`INSERT INTO parties (name, group_id, gstin, pan, state_code, state_name, registration_type, address1, address2, city, pincode, contact_person, phone, mobile, whatsapp_no, email, broker_id, credit_days, credit_limit, default_discount_pct, interest_pct, opening_bal, opening_drcr)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(smartCap(b.name), Number(b.group_id || 27), smartCap(b.gstin || '', true), smartCap(b.pan || '', true), b.state_code || '24', st ? st.name : (b.state_name || 'Gujarat'), b.registration_type || 'Regular', smartCap(b.address1 || ''), smartCap(b.address2 || ''), smartCap(b.city || ''), b.pincode || '', smartCap(b.contact_person || ''), b.phone || '', b.mobile || '', b.whatsapp_no || b.mobile || '', b.email || '', b.broker_id || null, Number(b.credit_days || 0), Number(b.credit_limit || 0), Number(b.default_discount_pct || 0), Number(b.interest_pct || 0), Number(b.opening_bal || 0), b.opening_drcr || 'D');
      return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }

    if (p.startsWith('/api/parties/') && method === 'PUT') {
      if (!hasPerm(curUser, 'masters', 'edit')) return sendJson(res, 403, { error: 'No permission to edit Party.' });
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const st = db.prepare('SELECT name FROM states WHERE code = ?').get(b.state_code || '24');
      db.prepare(`UPDATE parties SET name=?, group_id=?, gstin=?, pan=?, state_code=?, state_name=?, registration_type=?, address1=?, address2=?, city=?, pincode=?, contact_person=?, phone=?, mobile=?, whatsapp_no=?, email=?, broker_id=?, credit_days=?, credit_limit=?, default_discount_pct=?, interest_pct=?, opening_bal=?, opening_drcr=? WHERE id=?`)
        .run(smartCap(b.name), Number(b.group_id), smartCap(b.gstin || '', true), smartCap(b.pan || '', true), b.state_code || '24', st ? st.name : (b.state_name || 'Gujarat'), b.registration_type || 'Regular', smartCap(b.address1 || ''), smartCap(b.address2 || ''), smartCap(b.city || ''), b.pincode || '', smartCap(b.contact_person || ''), b.phone || '', b.mobile || '', b.whatsapp_no || b.mobile || '', b.email || '', b.broker_id || null, Number(b.credit_days || 0), Number(b.credit_limit || 0), Number(b.default_discount_pct || 0), Number(b.interest_pct || 0), Number(b.opening_bal || 0), b.opening_drcr || 'D', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/parties/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'masters', 'delete')) return sendJson(res, 403, { error: 'No permission to delete Party.' });
      db.prepare('DELETE FROM parties WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // ================= 4. ITEMS =================
    if (p === '/api/items' && method === 'GET') {
      return sendJson(res, 200, db.prepare(`SELECT i.*, u.name AS unit_name, c.name AS category_name
        FROM items i LEFT JOIN units u ON i.unit_id = u.id LEFT JOIN categories c ON i.category_id = c.id ORDER BY i.name`).all());
    }

    if (p === '/api/items' && method === 'POST') {
      if (!hasPerm(curUser, 'masters', 'add')) return sendJson(res, 403, { error: 'No permission to add Item.' });
      const b = await readBody(req);
      const r = db.prepare(`INSERT INTO items (code, name, hsn_code, gst_rate, unit_id, category_id, sale_rate, purchase_rate, mrp, net_weight, opening_qty, reorder_level, is_non_stock, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(smartCap(b.code || b.name.slice(0, 12), true), smartCap(b.name), smartCap(b.hsn_code || '', true), Number(b.gst_rate ?? 5), b.unit_id || null, b.category_id || null, Number(b.sale_rate || 0), Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.net_weight || 0), Number(b.opening_qty || 0), Number(b.reorder_level || 0), b.is_non_stock ? 1 : 0, b.remark || '');
      return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }

    if (p.startsWith('/api/items/') && method === 'PUT') {
      if (!hasPerm(curUser, 'masters', 'edit')) return sendJson(res, 403, { error: 'No permission to edit Item.' });
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      db.prepare(`UPDATE items SET code=?, name=?, hsn_code=?, gst_rate=?, unit_id=?, category_id=?, sale_rate=?, purchase_rate=?, mrp=?, net_weight=?, opening_qty=?, reorder_level=?, is_non_stock=?, remark=? WHERE id=?`)
        .run(smartCap(b.code, true), smartCap(b.name), smartCap(b.hsn_code || '', true), Number(b.gst_rate ?? 5), b.unit_id || null, b.category_id || null, Number(b.sale_rate || 0), Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.net_weight || 0), Number(b.opening_qty || 0), Number(b.reorder_level || 0), b.is_non_stock ? 1 : 0, b.remark || '', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/items/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'masters', 'delete')) return sendJson(res, 403, { error: 'No permission to delete Item.' });
      db.prepare('DELETE FROM items WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // ================= 5. SIMPLE MASTERS (GET/POST/PUT/DELETE) =================
    const simpleMasters = {
      '/api/brokers': { table: 'brokers', cols: ['name', 'phone', 'address', 'commission_pct', 'remark'], cap: ['name', 'address'] },
      '/api/khatas': { table: 'khatas', cols: ['name', 'loom_from', 'loom_to', 'address'], cap: ['name', 'address'] },
      '/api/karigars': { table: 'karigars', cols: ['name', 'phone', 'mobile', 'per_day', 'salary', 'opening_bal', 'join_date', 'address'], cap: ['name', 'address'] },
      '/api/banks': { table: 'banks', cols: ['name', 'ac_no', 'ifsc', 'branch'], cap: ['name', 'branch'] },
      '/api/transports': { table: 'transports', cols: ['name', 'city', 'contact', 'phone'], cap: ['name', 'city', 'contact'] },
      '/api/units': { table: 'units', cols: ['name'], cap: [] },
      '/api/categories': { table: 'categories', cols: ['name', 'short_name'], cap: [] }
    };
    for (const [ep, cfg] of Object.entries(simpleMasters)) {
      if (p === ep && method === 'GET') return sendJson(res, 200, db.prepare(`SELECT * FROM ${cfg.table} ORDER BY id DESC`).all());
      if (p === ep && method === 'POST') {
        if (!hasPerm(curUser, 'masters', 'add')) return sendJson(res, 403, { error: 'No permission to add master.' });
        const b = await readBody(req);
        const vals = cfg.cols.map(c => cfg.cap.includes(c) ? smartCap(b[c] ?? '') : (c === 'ifsc' ? smartCap(b[c] ?? '', true) : (b[c] ?? '')));
        const r = db.prepare(`INSERT INTO ${cfg.table} (${cfg.cols.join(',')}) VALUES (${cfg.cols.map(() => '?').join(',')})`).run(...vals);
        return sendJson(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
      }
      if (p.startsWith(ep + '/') && method === 'PUT') {
        if (!hasPerm(curUser, 'masters', 'edit')) return sendJson(res, 403, { error: 'No permission to edit master.' });
        const id = Number(p.split('/').pop());
        const b = await readBody(req);
        const vals = cfg.cols.map(c => cfg.cap.includes(c) ? smartCap(b[c] ?? '') : (c === 'ifsc' ? smartCap(b[c] ?? '', true) : (b[c] ?? '')));
        db.prepare(`UPDATE ${cfg.table} SET ${cfg.cols.map(c => `${c}=?`).join(',')} WHERE id=?`).run(...vals, id);
        return sendJson(res, 200, { ok: true });
      }
      if (p.startsWith(ep + '/') && method === 'DELETE') {
        if (!hasPerm(curUser, 'masters', 'delete')) return sendJson(res, 403, { error: 'No permission to delete master.' });
        db.prepare(`DELETE FROM ${cfg.table} WHERE id = ?`).run(Number(p.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }
    }

    // ================= 6. NEXT NUMBER =================
    if (p === '/api/next-no' && method === 'GET') {
      const cid = Number(q.get('company_id') || 1);
      const module = q.get('module') || 'SAL';
      const bookCode = q.get('book_code');
      const bk = bookCode
        ? db.prepare('SELECT * FROM book_series WHERE book_code = ?').get(bookCode)
        : db.prepare('SELECT * FROM book_series WHERE company_id = ? AND module = ? LIMIT 1').get(cid, module);
      if (bk) {
        return sendJson(res, 200, {
          book_code: bk.book_code,
          next_no_str: `${bk.prefix || ''}${padNo(bk.next_no, bk.pad_length)}${bk.suffix || ''}`,
          next_no: bk.next_no
        });
      }
      const cnt = db.prepare('SELECT COUNT(*) AS c FROM vouchers WHERE company_id = ? AND v_type = ?').get(cid, module).c;
      return sendJson(res, 200, { book_code: module, next_no_str: `${module}/${padNo(cnt + 1, 4)}`, next_no: cnt + 1 });
    }

    // ================= 7. INVOICES (GET/POST/PUT/DELETE) =================
    if (p === '/api/invoices/pending' && method === 'GET') {
      const cid = Number(q.get('company_id') || 1);
      const partyId = Number(q.get('party_id'));
      const docType = q.get('doc_type') || 'SAL';
      const asOf = q.get('as_of') || new Date().toISOString().slice(0, 10);
      const rows = db.prepare(`SELECT i.* FROM invoices i
        WHERE i.company_id = ? AND i.party_id = ? AND i.doc_type = ? AND i.is_paid = 0
        ORDER BY i.inv_date, i.id`).all(cid, partyId, docType).map(r => {
        const pending = Number((Math.abs(r.net_amt) - r.paid_amt).toFixed(2));
        const d1 = new Date(r.due_date || r.inv_date);
        const days = Math.max(0, Math.floor((new Date(asOf) - d1) / 86400000));
        return { ...r, bal_amt: pending, days };
      });
      return sendJson(res, 200, rows);
    }

    if (p === '/api/invoices' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('i.company_id', cids);
      const docType = q.get('doc_type');
      const from = q.get('from');
      const to = q.get('to');
      const partyId = q.get('party_id');
      const brokerId = q.get('broker_id');
      let sql = `SELECT i.*, c.name AS company_name, c.code AS company_code, p.name AS party_name, p.gstin AS party_gstin, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.address1 AS party_address1, b.name AS broker_name
        FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN company c ON i.company_id = c.id LEFT JOIN brokers b ON i.broker_id = b.id
        WHERE ${inc.sql}`;
      const params = [...inc.params];
      if (docType) { sql += ' AND i.doc_type = ?'; params.push(docType); }
      if (from) { sql += ' AND i.inv_date >= ?'; params.push(from); }
      if (to) { sql += ' AND i.inv_date <= ?'; params.push(to); }
      if (partyId) { sql += ' AND i.party_id = ?'; params.push(Number(partyId)); }
      if (brokerId) { sql += ' AND i.broker_id = ?'; params.push(Number(brokerId)); }
      sql += ' ORDER BY i.inv_date DESC, i.id DESC';
      return sendJson(res, 200, db.prepare(sql).all(...params));
    }

    if (p.startsWith('/api/invoices/') && method === 'GET') {
      const id = Number(p.split('/').pop());
      const inv = db.prepare(`SELECT i.*, c.name AS company_name, c.gstin AS company_gstin, c.address1 AS company_address1, c.city AS company_city, c.phone AS company_phone, c.state_code AS company_state_code, c.state_name AS company_state_name, c.bank_name AS company_bank_name, c.bank_ac_no AS company_bank_ac_no, c.bank_ifsc AS company_bank_ifsc, c.terms AS company_terms,
        p.name AS party_name, p.gstin AS party_gstin, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.address1 AS party_address1, p.city AS party_city, p.state_code AS party_state_code, p.state_name AS party_state_name, b.name AS broker_name
        FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN company c ON i.company_id = c.id LEFT JOIN brokers b ON i.broker_id = b.id WHERE i.id = ?`).get(id);
      if (!inv) return sendJson(res, 404, { error: 'Invoice not found' });
      inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sr_no').all(id);
      return sendJson(res, 200, inv);
    }

    if (p === '/api/invoices' && method === 'POST') {
      const b = await readBody(req);
      const permMod = String(b.doc_type || 'SAL').includes('PUR') ? 'purchase' : 'sales';
      if (!hasPerm(curUser, permMod, 'add')) return sendJson(res, 403, { error: `No permission to add ${permMod} bill.` });
      const cid = Number(b.company_id || 1);
      const company = getCompany(cid);
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      if (!Array.isArray(b.items) || b.items.length === 0) return sendJson(res, 400, { error: 'At least one item is required' });

      const calc = computeInvoiceLines(b, company, party);
      let invId;
      db.exec('BEGIN');
      try {
        const resInv = db.prepare(`INSERT INTO invoices (company_id, doc_type, book_code, inv_no, inv_date, supp_bill_no, supp_bill_date, party_id, consignee_name, consignee_address, consignee_gstin, place_of_supply_code, place_of_supply_name, supply_type, reverse_charge, challan_no, challan_date, challan_id, lr_no, vehicle_no, transport_name, broker_id, credit_days, due_date, eway_no, irn_no, tot_pcs, tot_qty, tot_weight, gross_amt, discount_pct, discount_amt, freight_amt, other_add_amt, other_less_amt, taxable_amt, cgst_amt, sgst_amt, igst_amt, round_off, net_amt, remark, remark2)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(cid, b.doc_type, b.book_code || b.doc_type, b.inv_no.trim(), b.inv_date, b.supp_bill_no || '', b.supp_bill_date || '', Number(b.party_id), smartCap(b.consignee_name || ''), smartCap(b.consignee_address || ''), smartCap(b.consignee_gstin || '', true), calc.posCode, calc.posName, calc.supplyType, b.reverse_charge ? 1 : 0, b.challan_no || '', b.challan_date || '', b.challan_id || null, b.lr_no || '', smartCap(b.vehicle_no || '', true), smartCap(b.transport_name || ''), b.broker_id || party.broker_id || null, Number(b.credit_days || 0), b.due_date || '', b.eway_no || '', b.irn_no || '', calc.totPcs, calc.totQty, calc.totWeight, calc.grossAmt, calc.discountPct, calc.discountAmt, calc.freightAmt, calc.otherAddAmt, calc.otherLessAmt, calc.taxableAmt, calc.totCgst, calc.totSgst, calc.totIgst, calc.roundOff, calc.roundedNet, b.remark || '', b.remark2 || '');
        invId = Number(resInv.lastInsertRowid);

        const insIt = db.prepare(`INSERT INTO invoice_items (invoice_id, sr_no, item_id, item_name, hsn_code, pcs, cut_mtr, qty, weight, unit_name, unit_per, rate, disc_pct, disc_amt, taxable_amt, gst_rate, cgst_rate, cgst_amt, sgst_rate, sgst_amt, igst_rate, igst_amt, total_amt, lot_no, taka_no, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const it of calc.computedItems) {
          insIt.run(invId, it.sr_no, Number(it.item_id), smartCap(it.item_name), smartCap(it.hsn_code || '', true), it.pcs, it.cut_mtr, it.qty, it.weight, it.unit_name || '', it.unit_per, it.rate, it.disc_pct, it.disc_amt, it.taxable_amt, it.gst_rate, it.cgst_rate, it.cgst_amt, it.sgst_rate, it.sgst_amt, it.igst_rate, it.igst_amt, it.total_amt, it.lot_no || '', it.taka_no || '', it.remark || '');
        }
        if (b.challan_id) db.prepare('UPDATE challans SET billed_inv_no = ?, billed_inv_id = ? WHERE id = ?').run(b.inv_no.trim(), invId, Number(b.challan_id));
        postInvoiceToLedger(invId, db.prepare('SELECT * FROM invoices WHERE id = ?').get(invId), party.name);
        db.prepare('UPDATE book_series SET next_no = next_no + 1 WHERE company_id = ? AND book_code = ?').run(cid, b.book_code || '');
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); throw err; }
      return sendJson(res, 200, { ok: true, id: invId });
    }

    if (p.startsWith('/api/invoices/') && method === 'PUT') {
      const id = Number(p.split('/').pop());
      const old = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
      if (!old) return sendJson(res, 404, { error: 'Invoice not found' });
      const permMod = String(old.doc_type).includes('PUR') ? 'purchase' : 'sales';
      if (!hasPerm(curUser, permMod, 'edit')) return sendJson(res, 403, { error: `No permission to edit ${permMod} bill.` });
      const b = await readBody(req);
      const company = getCompany(old.company_id);
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id || old.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      const calc = computeInvoiceLines(b, company, party);
      db.exec('BEGIN');
      try {
        db.prepare(`UPDATE invoices SET inv_no=?, inv_date=?, supp_bill_no=?, party_id=?, place_of_supply_code=?, place_of_supply_name=?, supply_type=?, challan_no=?, challan_id=?, lr_no=?, vehicle_no=?, transport_name=?, broker_id=?, credit_days=?, due_date=?, tot_pcs=?, tot_qty=?, tot_weight=?, gross_amt=?, discount_pct=?, discount_amt=?, freight_amt=?, other_add_amt=?, other_less_amt=?, taxable_amt=?, cgst_amt=?, sgst_amt=?, igst_amt=?, round_off=?, net_amt=?, remark=? WHERE id=?`)
          .run(b.inv_no.trim(), b.inv_date, b.supp_bill_no || '', Number(party.id), calc.posCode, calc.posName, calc.supplyType, b.challan_no || '', b.challan_id || old.challan_id || null, b.lr_no || '', smartCap(b.vehicle_no || '', true), smartCap(b.transport_name || ''), b.broker_id || party.broker_id || null, Number(b.credit_days || 0), b.due_date || '', calc.totPcs, calc.totQty, calc.totWeight, calc.grossAmt, calc.discountPct, calc.discountAmt, calc.freightAmt, calc.otherAddAmt, calc.otherLessAmt, calc.taxableAmt, calc.totCgst, calc.totSgst, calc.totIgst, calc.roundOff, calc.roundedNet, b.remark || '', id);
        db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);
        const insIt = db.prepare(`INSERT INTO invoice_items (invoice_id, sr_no, item_id, item_name, hsn_code, pcs, cut_mtr, qty, weight, unit_name, unit_per, rate, disc_pct, disc_amt, taxable_amt, gst_rate, cgst_rate, cgst_amt, sgst_rate, sgst_amt, igst_rate, igst_amt, total_amt, lot_no, taka_no, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        for (const it of calc.computedItems) {
          insIt.run(id, it.sr_no, Number(it.item_id), smartCap(it.item_name), smartCap(it.hsn_code || '', true), it.pcs, it.cut_mtr, it.qty, it.weight, it.unit_name || '', it.unit_per, it.rate, it.disc_pct, it.disc_amt, it.taxable_amt, it.gst_rate, it.cgst_rate, it.cgst_amt, it.sgst_rate, it.sgst_amt, it.igst_rate, it.igst_amt, it.total_amt, it.lot_no || '', it.taka_no || '', it.remark || '');
        }
        postInvoiceToLedger(id, db.prepare('SELECT * FROM invoices WHERE id = ?').get(id), party.name);
        recalcInvoicePaid(id);
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); throw err; }
      return sendJson(res, 200, { ok: true, id });
    }

    if (p.startsWith('/api/invoices/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      const inv = db.prepare('SELECT doc_type FROM invoices WHERE id = ?').get(id);
      if (inv) {
        const permMod = String(inv.doc_type).includes('PUR') ? 'purchase' : 'sales';
        if (!hasPerm(curUser, permMod, 'delete')) return sendJson(res, 403, { error: `No permission to delete ${permMod} bill.` });
        db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(inv.doc_type, id);
        db.prepare("UPDATE challans SET billed_inv_no = '', billed_inv_id = NULL WHERE billed_inv_id = ?").run(id);
        db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
      }
      return sendJson(res, 200, { ok: true });
    }

    // ================= 8. CHALLANS (GET/POST/PUT/DELETE) =================
    if (p === '/api/challans' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('c.company_id', cids);
      const chType = q.get('ch_type');
      const pending = q.get('pending');
      const partyId = q.get('party_id');
      const brokerId = q.get('broker_id');
      const from = q.get('from');
      const to = q.get('to');
      let sql = `SELECT c.*, co.name AS company_name, p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.gstin AS party_gstin, p.address1 AS party_address1, b.name AS broker_name
        FROM challans c JOIN parties p ON c.party_id = p.id LEFT JOIN company co ON c.company_id = co.id LEFT JOIN brokers b ON c.broker_id = b.id
        WHERE ${inc.sql}`;
      const params = [...inc.params];
      if (chType && chType !== 'ALL') { sql += ' AND c.ch_type = ?'; params.push(chType); }
      if (pending === '1') { sql += " AND (c.billed_inv_no IS NULL OR c.billed_inv_no = '')"; }
      else if (pending === '0') { sql += " AND (c.billed_inv_no IS NOT NULL AND c.billed_inv_no <> '')"; }
      if (partyId) { sql += ' AND c.party_id = ?'; params.push(Number(partyId)); }
      if (brokerId) { sql += ' AND c.broker_id = ?'; params.push(Number(brokerId)); }
      if (from) { sql += ' AND c.ch_date >= ?'; params.push(from); }
      if (to) { sql += ' AND c.ch_date <= ?'; params.push(to); }
      sql += ' ORDER BY c.ch_date DESC, c.id DESC';
      return sendJson(res, 200, db.prepare(sql).all(...params));
    }

    if (p.startsWith('/api/challans/') && method === 'GET') {
      const id = Number(p.split('/').pop());
      const ch = db.prepare(`SELECT c.*, co.name AS company_name, co.address1 AS company_address1, co.city AS company_city, co.gstin AS company_gstin, co.phone AS company_phone,
        p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.address1 AS party_address1, p.city AS party_city, p.gstin AS party_gstin, b.name AS broker_name
        FROM challans c JOIN parties p ON c.party_id = p.id LEFT JOIN company co ON c.company_id = co.id LEFT JOIN brokers b ON c.broker_id = b.id WHERE c.id = ?`).get(id);
      if (!ch) return sendJson(res, 404, { error: 'Challan not found' });
      ch.items = db.prepare('SELECT * FROM challan_items WHERE challan_id = ? ORDER BY sr_no').all(id);
      return sendJson(res, 200, ch);
    }

    if (p === '/api/challans' && method === 'POST') {
      const b = await readBody(req);
      const chType = b.ch_type || 'SAL';
      const permMod = chType === 'PUR' ? 'purchase' : 'sales';
      if (!hasPerm(curUser, permMod, 'add')) return sendJson(res, 403, { error: `No permission to add ${permMod} challan.` });
      const cid = Number(b.company_id || 1);
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      let chId;
      db.exec('BEGIN');
      try {
        let totPcs = 0, totQty = 0, totWt = 0, estAmt = 0;
        for (const it of (b.items || [])) {
          const pcs = Number(it.pcs || 1), qty = Number(it.qty || 0), wt = Number(it.weight || 0), per = String(it.unit_per || 'M').toUpperCase();
          const bq = per === 'W' && wt > 0 ? wt : per === 'P' ? pcs : qty;
          totPcs += pcs; totQty += qty; totWt += wt; estAmt += bq * Number(it.rate || 0);
        }
        const r = db.prepare(`INSERT INTO challans (company_id, ch_type, ch_no, ch_date, party_id, broker_id, transport_name, lr_no, vehicle_no, order_no, parcel_no, station, due_days, party_address, tot_pcs, tot_qty, tot_weight, est_amt, remark)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(cid, chType, b.ch_no.trim(), b.ch_date, Number(b.party_id), b.broker_id || party.broker_id || null, smartCap(b.transport_name || ''), b.lr_no || '', smartCap(b.vehicle_no || '', true), b.order_no || '', b.parcel_no || '', smartCap(b.station || party.city || ''), Number(b.due_days || party.credit_days || 0), smartCap(b.party_address || party.address1 || ''), totPcs, totQty, totWt, Number(estAmt.toFixed(2)), b.remark || '');
        chId = Number(r.lastInsertRowid);
        const ins = db.prepare(`INSERT INTO challan_items (challan_id, sr_no, item_id, item_name, hsn_code, taka_no, lot_no, taka_prod_id, pcs, qty, weight, unit_per, rate, amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        (b.items || []).forEach((it, idx) => {
          const pcs = Number(it.pcs || 1), qty = Number(it.qty || 0), wt = Number(it.weight || 0), per = String(it.unit_per || 'M').toUpperCase();
          const bq = per === 'W' && wt > 0 ? wt : per === 'P' ? pcs : qty;
          ins.run(chId, idx + 1, Number(it.item_id), smartCap(it.item_name || ''), smartCap(it.hsn_code || '', true), it.taka_no || '', it.lot_no || '', it.taka_prod_id || null, pcs, qty, wt, per, Number(it.rate || 0), Number((bq * Number(it.rate || 0)).toFixed(2)), it.remark || '');
          if (chType === 'SAL' && it.taka_prod_id) {
            db.prepare("UPDATE taka_production SET status='DISPATCHED', challan_id=?, challan_company_id=?, challan_no=? WHERE id=?").run(chId, cid, b.ch_no.trim(), Number(it.taka_prod_id));
          }
        });
        db.prepare('UPDATE book_series SET next_no = next_no + 1 WHERE company_id = ? AND module = ?').run(cid, chType === 'PUR' ? 'PCHLN' : 'CHLN');
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, id: chId });
    }

    if (p.startsWith('/api/challans/') && method === 'PUT') {
      const id = Number(p.split('/').pop());
      const old = db.prepare('SELECT * FROM challans WHERE id = ?').get(id);
      if (!old) return sendJson(res, 404, { error: 'Challan not found' });
      const permMod = old.ch_type === 'PUR' ? 'purchase' : 'sales';
      if (!hasPerm(curUser, permMod, 'edit')) return sendJson(res, 403, { error: `No permission to edit ${permMod} challan.` });
      const b = await readBody(req);
      const party = db.prepare('SELECT * FROM parties WHERE id = ?').get(Number(b.party_id || old.party_id));
      if (!party) return sendJson(res, 400, { error: 'Valid party is required' });
      db.exec('BEGIN');
      try {
        // Release old shared taka links before re-applying
        db.prepare("UPDATE taka_production SET status='IN_STOCK', challan_id=NULL, challan_company_id=NULL, challan_no='' WHERE challan_id=?").run(id);
        let totPcs = 0, totQty = 0, totWt = 0, estAmt = 0;
        for (const it of (b.items || [])) {
          const pcs = Number(it.pcs || 1), qty = Number(it.qty || 0), wt = Number(it.weight || 0), per = String(it.unit_per || 'M').toUpperCase();
          const bq = per === 'W' && wt > 0 ? wt : per === 'P' ? pcs : qty;
          totPcs += pcs; totQty += qty; totWt += wt; estAmt += bq * Number(it.rate || 0);
        }
        db.prepare(`UPDATE challans SET ch_no=?, ch_date=?, party_id=?, broker_id=?, transport_name=?, lr_no=?, vehicle_no=?, parcel_no=?, station=?, due_days=?, party_address=?, tot_pcs=?, tot_qty=?, tot_weight=?, est_amt=?, remark=? WHERE id=?`)
          .run(b.ch_no.trim(), b.ch_date, Number(party.id), b.broker_id || party.broker_id || null, smartCap(b.transport_name || ''), b.lr_no || '', smartCap(b.vehicle_no || '', true), b.parcel_no || '', smartCap(b.station || party.city || ''), Number(b.due_days || 0), smartCap(b.party_address || party.address1 || ''), totPcs, totQty, totWt, Number(estAmt.toFixed(2)), b.remark || '', id);
        db.prepare('DELETE FROM challan_items WHERE challan_id = ?').run(id);
        const ins = db.prepare(`INSERT INTO challan_items (challan_id, sr_no, item_id, item_name, hsn_code, taka_no, lot_no, taka_prod_id, pcs, qty, weight, unit_per, rate, amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        (b.items || []).forEach((it, idx) => {
          const pcs = Number(it.pcs || 1), qty = Number(it.qty || 0), wt = Number(it.weight || 0), per = String(it.unit_per || 'M').toUpperCase();
          const bq = per === 'W' && wt > 0 ? wt : per === 'P' ? pcs : qty;
          ins.run(id, idx + 1, Number(it.item_id), smartCap(it.item_name || ''), smartCap(it.hsn_code || '', true), it.taka_no || '', it.lot_no || '', it.taka_prod_id || null, pcs, qty, wt, per, Number(it.rate || 0), Number((bq * Number(it.rate || 0)).toFixed(2)), it.remark || '');
          if (old.ch_type === 'SAL' && it.taka_prod_id) {
            db.prepare("UPDATE taka_production SET status='DISPATCHED', challan_id=?, challan_company_id=?, challan_no=? WHERE id=?").run(id, old.company_id, b.ch_no.trim(), Number(it.taka_prod_id));
          }
        });
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, id });
    }

    if (p.startsWith('/api/challans/') && method === 'DELETE') {
      const id = Number(p.split('/').pop());
      const old = db.prepare('SELECT ch_type FROM challans WHERE id = ?').get(id);
      if (old) {
        const permMod = old.ch_type === 'PUR' ? 'purchase' : 'sales';
        if (!hasPerm(curUser, permMod, 'delete')) return sendJson(res, 403, { error: `No permission to delete ${permMod} challan.` });
      }
      db.prepare("UPDATE taka_production SET status='IN_STOCK', challan_id=NULL, challan_company_id=NULL, challan_no='' WHERE challan_id=?").run(id);
      db.prepare('DELETE FROM challans WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }

    // ================= 9. VOUCHERS (GET/POST/PUT/DELETE) =================
    if (p === '/api/vouchers' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('v.company_id', cids);
      const vType = q.get('v_type');
      let sql = `SELECT v.*, co.name AS company_name, p.name AS cash_bank_name, bp.name AS bill_party_name
        FROM vouchers v LEFT JOIN company co ON v.company_id = co.id LEFT JOIN parties p ON v.cash_bank_party_id = p.id LEFT JOIN parties bp ON v.bill_party_id = bp.id
        WHERE ${inc.sql}`;
      const params = [...inc.params];
      if (vType) { sql += ' AND v.v_type = ?'; params.push(vType); }
      sql += ' ORDER BY v.v_date DESC, v.id DESC';
      const rows = db.prepare(sql).all(...params);
      const lineStmt = db.prepare('SELECT vl.*, p.name AS party_name FROM voucher_lines vl JOIN parties p ON vl.party_id = p.id WHERE vl.voucher_id = ? ORDER BY vl.sr_no');
      for (const r of rows) r.lines = lineStmt.all(r.id);
      return sendJson(res, 200, rows);
    }

    if (p.startsWith('/api/vouchers/') && method === 'GET') {
      const id = Number(p.split('/').pop());
      const v = db.prepare(`SELECT v.*, co.name AS company_name, co.address1 AS company_address1, co.city AS company_city, co.gstin AS company_gstin,
        cb.name AS cash_bank_name, bp.name AS bill_party_name, bp.mobile AS party_mobile, bp.whatsapp_no AS party_whatsapp, bp.city AS party_city, br.name AS broker_name
        FROM vouchers v LEFT JOIN company co ON v.company_id = co.id LEFT JOIN parties cb ON v.cash_bank_party_id = cb.id
        LEFT JOIN parties bp ON v.bill_party_id = bp.id LEFT JOIN brokers br ON bp.broker_id = br.id WHERE v.id = ?`).get(id);
      if (!v) return sendJson(res, 404, { error: 'Voucher not found' });
      v.lines = db.prepare('SELECT vl.*, p.name AS party_name FROM voucher_lines vl JOIN parties p ON vl.party_id = p.id WHERE vl.voucher_id = ? ORDER BY vl.sr_no').all(id);
      v.adjustments = db.prepare('SELECT ba.*, i.inv_no, i.inv_date, i.net_amt FROM bill_adjustments ba JOIN invoices i ON ba.invoice_id = i.id WHERE ba.voucher_id = ?').all(id);
      return sendJson(res, 200, v);
    }

    if (p === '/api/vouchers' && method === 'POST') {
      if (!hasPerm(curUser, 'accounts', 'add')) return sendJson(res, 403, { error: 'No permission to add voucher.' });
      const b = await readBody(req);
      const cid = Number(b.company_id || 1);
      if (!b.lines || !b.lines.length) return sendJson(res, 400, { error: 'At least one voucher line is required' });
      const totalAmt = Number(b.total_amt || b.lines.reduce((s, l) => s + Number(l.amount || 0), 0));
      const billPartyId = b.bill_party_id || (b.lines.length === 1 ? Number(b.lines[0].party_id) : null);

      let vId;
      db.exec('BEGIN');
      try {
        const resV = db.prepare(`INSERT INTO vouchers (company_id, v_type, v_no, serial_no, v_date, dep_date, pay_mode, pay_type, chq_bank, cash_bank_party_id, bill_party_id, total_amt, adj_amt, diff_amt, excess_amt, trans_amt, cheque_no, cheque_date, ref_bill_no, narration)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(cid, b.v_type, b.v_no.trim(), Number(b.serial_no || 0), b.v_date, b.dep_date || b.v_date, b.pay_mode || 'CHQ', b.pay_type || 'AGAINST BILL', smartCap(b.chq_bank || ''), b.cash_bank_party_id || null, billPartyId, totalAmt, Number(b.adj_amt || 0), Number(b.diff_amt || 0), Number(b.excess_amt || 0), Number(b.trans_amt || 0), b.cheque_no || '', b.cheque_date || '', b.ref_bill_no || '', b.narration || '');
        vId = Number(resV.lastInsertRowid);
        const insL = db.prepare(`INSERT INTO voucher_lines (voucher_id, sr_no, party_id, drcr, amount, cheque_no, ref_bill_no, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        b.lines.forEach((ln, idx) => insL.run(vId, idx + 1, Number(ln.party_id), ln.drcr || 'D', Number(ln.amount), ln.cheque_no || '', ln.ref_bill_no || '', ln.remark || ''));
        if (Array.isArray(b.adjustments)) {
          const insAdj = db.prepare(`INSERT INTO bill_adjustments (company_id, invoice_id, voucher_id, adj_date, party_id, adj_amt, diff_amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
          for (const adj of b.adjustments) {
            if (Number(adj.adj_amt || 0) > 0 || Number(adj.diff_amt || 0) !== 0) {
              insAdj.run(cid, Number(adj.invoice_id), vId, b.v_date, Number(adj.party_id), Number(adj.adj_amt || 0), Number(adj.diff_amt || 0), adj.remark || '');
              recalcInvoicePaid(Number(adj.invoice_id));
            }
          }
        }
        postVoucherToLedger(vId, db.prepare('SELECT * FROM vouchers WHERE id = ?').get(vId), b.lines);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, id: vId });
    }

    if (p.startsWith('/api/vouchers/') && method === 'PUT') {
      if (!hasPerm(curUser, 'accounts', 'edit')) return sendJson(res, 403, { error: 'No permission to edit voucher.' });
      const id = Number(p.split('/').pop());
      const old = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);
      if (!old) return sendJson(res, 404, { error: 'Voucher not found' });
      const b = await readBody(req);
      const totalAmt = Number(b.total_amt || b.lines.reduce((s, l) => s + Number(l.amount || 0), 0));
      const billPartyId = b.bill_party_id || (b.lines?.length === 1 ? Number(b.lines[0].party_id) : old.bill_party_id);
      db.exec('BEGIN');
      try {
        const oldAdjInvs = db.prepare('SELECT invoice_id FROM bill_adjustments WHERE voucher_id = ?').all(id);
        db.prepare('DELETE FROM bill_adjustments WHERE voucher_id = ?').run(id);
        db.prepare('DELETE FROM voucher_lines WHERE voucher_id = ?').run(id);
        db.prepare(`UPDATE vouchers SET v_no=?, v_date=?, dep_date=?, pay_mode=?, pay_type=?, chq_bank=?, cash_bank_party_id=?, bill_party_id=?, total_amt=?, adj_amt=?, diff_amt=?, excess_amt=?, cheque_no=?, narration=? WHERE id=?`)
          .run(b.v_no.trim(), b.v_date, b.dep_date || b.v_date, b.pay_mode || 'CHQ', b.pay_type || 'AGAINST BILL', smartCap(b.chq_bank || ''), b.cash_bank_party_id || null, billPartyId, totalAmt, Number(b.adj_amt || 0), Number(b.diff_amt || 0), Number(b.excess_amt || 0), b.cheque_no || '', b.narration || '', id);
        const insL = db.prepare(`INSERT INTO voucher_lines (voucher_id, sr_no, party_id, drcr, amount, cheque_no, ref_bill_no, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
        (b.lines || []).forEach((ln, idx) => insL.run(id, idx + 1, Number(ln.party_id), ln.drcr || 'D', Number(ln.amount), ln.cheque_no || '', ln.ref_bill_no || '', ln.remark || ''));
        const touched = new Set(oldAdjInvs.map(x => x.invoice_id));
        if (Array.isArray(b.adjustments)) {
          const insAdj = db.prepare(`INSERT INTO bill_adjustments (company_id, invoice_id, voucher_id, adj_date, party_id, adj_amt, diff_amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
          for (const adj of b.adjustments) {
            if (Number(adj.adj_amt || 0) > 0 || Number(adj.diff_amt || 0) !== 0) {
              insAdj.run(old.company_id, Number(adj.invoice_id), id, b.v_date, Number(adj.party_id), Number(adj.adj_amt || 0), Number(adj.diff_amt || 0), adj.remark || '');
              touched.add(Number(adj.invoice_id));
            }
          }
        }
        for (const invId of touched) recalcInvoicePaid(invId);
        postVoucherToLedger(id, db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id), b.lines || []);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, id });
    }

    if (p.startsWith('/api/vouchers/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'accounts', 'delete')) return sendJson(res, 403, { error: 'No permission to delete voucher.' });
      const id = Number(p.split('/').pop());
      const v = db.prepare('SELECT v_type FROM vouchers WHERE id = ?').get(id);
      const affectedInvs = db.prepare('SELECT invoice_id FROM bill_adjustments WHERE voucher_id = ?').all(id);
      if (v) {
        db.prepare('DELETE FROM acc_ledger WHERE ref_type = ? AND ref_id = ?').run(v.v_type, id);
        db.prepare('DELETE FROM vouchers WHERE id = ?').run(id);
        for (const row of affectedInvs) recalcInvoicePaid(row.invoice_id);
      }
      return sendJson(res, 200, { ok: true });
    }

    // ================= 10. SHARED PRODUCTION =================
    if (p === '/api/taka-production' && method === 'GET') {
      const status = q.get('status') || 'ALL';
      const from = q.get('from'), to = q.get('to'), itemId = q.get('item_id'), lotNo = q.get('lot_no'), shift = q.get('shift'), sort = q.get('sort') || 'DESC';
      let sql = `SELECT t.*, co.name AS origin_company_name, dco.name AS challan_company_name, k.name AS karigar_name, kh.name AS khata_name
        FROM taka_production t LEFT JOIN company co ON t.origin_company_id = co.id LEFT JOIN company dco ON t.challan_company_id = dco.id
        LEFT JOIN karigars k ON t.karigar_id = k.id LEFT JOIN khatas kh ON t.khata_id = kh.id WHERE 1=1`;
      const params = [];
      if (status && status !== 'ALL') { sql += ' AND t.status = ?'; params.push(status); }
      if (from) { sql += ' AND t.prod_date >= ?'; params.push(from); }
      if (to) { sql += ' AND t.prod_date <= ?'; params.push(to); }
      if (itemId) { sql += ' AND t.item_id = ?'; params.push(Number(itemId)); }
      if (lotNo) { sql += ' AND t.lot_no LIKE ?'; params.push(`%${lotNo}%`); }
      if (shift) { sql += ' AND t.shift = ?'; params.push(shift); }
      if (sort === 'ASC') sql += ' ORDER BY CAST(t.taka_no AS INTEGER) ASC, t.taka_no ASC, t.id ASC';
      else if (sort === 'LOT') sql += ' ORDER BY t.lot_no ASC, CAST(t.taka_no AS INTEGER) ASC, t.id ASC';
      else if (sort === 'SERIAL') sql += ' ORDER BY t.id ASC';
      else sql += ' ORDER BY t.prod_date DESC, t.id DESC';
      return sendJson(res, 200, db.prepare(sql).all(...params));
    }

    if (p === '/api/taka-production' && method === 'POST') {
      if (!hasPerm(curUser, 'production', 'add')) return sendJson(res, 403, { error: 'No permission to add production.' });
      const b = await readBody(req);
      const rows = Array.isArray(b.items) ? b.items : [b];
      const ins = db.prepare(`INSERT INTO taka_production (taka_no, prod_date, origin_company_id, khata_id, loom_no, shift, karigar_id, item_id, item_name, hsn_code, lot_no, beam_no, meters, weight, grade, rate, status, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IN_STOCK', ?)`);
      const ids = [];
      db.exec('BEGIN');
      try {
        for (const r of rows) {
          if (!r.taka_no) continue;
          const itObj = r.item_id ? db.prepare('SELECT name, hsn_code, sale_rate FROM items WHERE id = ?').get(Number(r.item_id)) : null;
          const resIn = ins.run(String(r.taka_no).trim(), r.prod_date || b.prod_date || new Date().toISOString().slice(0, 10), Number(r.origin_company_id || b.origin_company_id || 1), r.khata_id || null, r.loom_no || '', (r.shift || b.shift || 'DAY').toUpperCase(), r.karigar_id || null, r.item_id ? Number(r.item_id) : null, smartCap(r.item_name || itObj?.name || ''), smartCap(r.hsn_code || itObj?.hsn_code || '', true), r.lot_no || b.lot_no || '', r.beam_no || b.beam_no || '', Number(r.meters || 0), Number(r.weight || 0), r.grade || 'A', Number(r.rate ?? itObj?.sale_rate ?? 0), r.remark || '');
          ids.push(Number(resIn.lastInsertRowid));
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, count: ids.length, ids });
    }

    if (p.startsWith('/api/taka-production/') && method === 'PUT') {
      if (!hasPerm(curUser, 'production', 'edit')) return sendJson(res, 403, { error: 'No permission to edit production.' });
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const itObj = b.item_id ? db.prepare('SELECT name, hsn_code FROM items WHERE id = ?').get(Number(b.item_id)) : null;
      db.prepare(`UPDATE taka_production SET taka_no=?, prod_date=?, loom_no=?, shift=?, lot_no=?, beam_no=?, item_id=?, item_name=?, hsn_code=?, meters=?, weight=?, grade=?, karigar_id=?, rate=?, remark=? WHERE id=?`)
        .run(String(b.taka_no).trim(), b.prod_date, b.loom_no || '', (b.shift || 'DAY').toUpperCase(), b.lot_no || '', b.beam_no || '', b.item_id ? Number(b.item_id) : null, smartCap(b.item_name || itObj?.name || ''), smartCap(b.hsn_code || itObj?.hsn_code || '', true), Number(b.meters || 0), Number(b.weight || 0), b.grade || 'A', b.karigar_id || null, Number(b.rate || 0), b.remark || '', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/taka-production/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'production', 'delete')) return sendJson(res, 403, { error: 'No permission to delete production.' });
      db.prepare('DELETE FROM taka_production WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/worker-production' && method === 'GET') {
      const from = q.get('from'), to = q.get('to'), shift = q.get('shift'), karigarId = q.get('karigar_id');
      let sql = `SELECT w.*, co.name AS origin_company_name, k.name AS karigar_name, i.name AS item_master_name
        FROM worker_production w LEFT JOIN company co ON w.origin_company_id = co.id LEFT JOIN karigars k ON w.karigar_id = k.id LEFT JOIN items i ON w.item_id = i.id WHERE 1=1`;
      const params = [];
      if (from) { sql += ' AND w.prod_date >= ?'; params.push(from); }
      if (to) { sql += ' AND w.prod_date <= ?'; params.push(to); }
      if (shift && shift !== 'ALL') { sql += ' AND w.shift = ?'; params.push(shift); }
      if (karigarId) { sql += ' AND w.karigar_id = ?'; params.push(Number(karigarId)); }
      sql += ' ORDER BY w.prod_date DESC, w.id DESC';
      return sendJson(res, 200, db.prepare(sql).all(...params));
    }

    if (p === '/api/worker-production' && method === 'POST') {
      if (!hasPerm(curUser, 'production', 'add')) return sendJson(res, 403, { error: 'No permission to add production.' });
      const b = await readBody(req);
      const rows = Array.isArray(b.items) ? b.items : [b];
      const ins = db.prepare(`INSERT INTO worker_production (prod_date, origin_company_id, shift, karigar_id, worker_name, loom_no, item_id, item_name, meters, bmtr, weight, rate, wage_amt, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const ids = [];
      db.exec('BEGIN');
      try {
        for (const r of rows) {
          const mtr = Number(r.meters || 0), bmtr = Number(r.bmtr || 0), rate = Number(r.rate || 0);
          const wage = Number(((mtr + bmtr) * rate).toFixed(2));
          const kObj = r.karigar_id ? db.prepare('SELECT name FROM karigars WHERE id = ?').get(Number(r.karigar_id)) : null;
          const itObj = r.item_id ? db.prepare('SELECT name FROM items WHERE id = ?').get(Number(r.item_id)) : null;
          const resIn = ins.run(r.prod_date || b.prod_date || new Date().toISOString().slice(0, 10), Number(r.origin_company_id || b.origin_company_id || 1), (r.shift || b.shift || 'DAY').toUpperCase(), r.karigar_id ? Number(r.karigar_id) : null, smartCap(r.worker_name || kObj?.name || ''), r.loom_no || '', r.item_id ? Number(r.item_id) : null, smartCap(r.item_name || itObj?.name || ''), mtr, bmtr, Number(r.weight || 0), rate, wage, r.remark || '');
          ids.push(Number(resIn.lastInsertRowid));
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return sendJson(res, 200, { ok: true, count: ids.length, ids });
    }

    if (p.startsWith('/api/worker-production/') && method === 'PUT') {
      if (!hasPerm(curUser, 'production', 'edit')) return sendJson(res, 403, { error: 'No permission to edit production.' });
      const id = Number(p.split('/').pop());
      const b = await readBody(req);
      const mtr = Number(b.meters || 0), bmtr = Number(b.bmtr || 0), rate = Number(b.rate || 0);
      const wage = Number(((mtr + bmtr) * rate).toFixed(2));
      db.prepare(`UPDATE worker_production SET prod_date=?, shift=?, karigar_id=?, worker_name=?, loom_no=?, item_id=?, item_name=?, meters=?, bmtr=?, weight=?, rate=?, wage_amt=?, remark=? WHERE id=?`)
        .run(b.prod_date, (b.shift || 'DAY').toUpperCase(), b.karigar_id || null, smartCap(b.worker_name || ''), b.loom_no || '', b.item_id || null, smartCap(b.item_name || ''), mtr, bmtr, Number(b.weight || 0), rate, wage, b.remark || '', id);
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/worker-production/') && method === 'DELETE') {
      if (!hasPerm(curUser, 'production', 'delete')) return sendJson(res, 403, { error: 'No permission to delete production.' });
      db.prepare('DELETE FROM worker_production WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/beams' && method === 'GET') {
      return sendJson(res, 200, db.prepare(`SELECT b.*, k.name AS khata_name, p.name AS party_name, i.name AS item_name
        FROM beams b LEFT JOIN khatas k ON b.khata_id = k.id LEFT JOIN parties p ON b.party_id = p.id LEFT JOIN items i ON b.item_id = i.id ORDER BY b.id DESC`).all());
    }
    if (p === '/api/beams' && method === 'POST') {
      const b = await readBody(req);
      const totMtr = Number(b.tot_mtr || 0), recMtr = Number(b.rec_mtr || 0);
      const shortPct = totMtr > 0 ? Number((((totMtr - recMtr) / totMtr) * 100).toFixed(2)) : 0;
      db.prepare(`INSERT INTO beams (beam_no, load_date, khata_id, party_id, item_id, loom_no, ends, net_weight, tot_mtr, rec_mtr, tot_taka, rec_taka, shortage_pct, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.beam_no, b.load_date, b.khata_id || null, b.party_id || null, b.item_id || null, b.loom_no || '', Number(b.ends || 0), Number(b.net_weight || 0), totMtr, recMtr, Number(b.tot_taka || 0), Number(b.rec_taka || 0), shortPct, b.remark || '');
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
      db.prepare(`INSERT INTO patia_entries (entry_date, karigar_id, loom_no, item_id, mtr, bmtr, rate, wage_amt, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(b.entry_date, b.karigar_id || null, b.loom_no || '', b.item_id || null, mtr, bmtr, rate, Number(((mtr + bmtr) * rate).toFixed(2)), b.remark || '');
      return sendJson(res, 200, { ok: true });
    }
    if (p.startsWith('/api/patia/') && method === 'DELETE') {
      db.prepare('DELETE FROM patia_entries WHERE id = ?').run(Number(p.split('/').pop()));
      return sendJson(res, 200, { ok: true });
    }

    // ================= 11. MULTI-COMPANY REPORTS =================
    if (p === '/api/reports/party-ledger' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('l.company_id', cids);
      const partyId = Number(q.get('party_id'));
      const from = q.get('from') || '2000-01-01', to = q.get('to') || '2099-12-31';
      const party = db.prepare(`SELECT p.*, g.name AS group_name, b.name AS broker_name FROM parties p LEFT JOIN account_groups g ON p.group_id = g.id LEFT JOIN brokers b ON p.broker_id = b.id WHERE p.id = ?`).get(partyId);
      if (!party) return sendJson(res, 404, { error: 'Party not found' });
      const baseOp = party.opening_drcr === 'D' ? party.opening_bal : -party.opening_bal;
      const priorSum = db.prepare(`SELECT COALESCE(SUM(l.amount), 0) AS s FROM acc_ledger l WHERE l.party_id = ? AND l.vou_date < ? AND ${inc.sql}`).get(partyId, from, ...inc.params).s;
      const opening = Number((baseOp + priorSum).toFixed(2));
      const entries = db.prepare(`SELECT l.*, co.name AS company_name, co.code AS company_code FROM acc_ledger l LEFT JOIN company co ON l.company_id = co.id WHERE l.party_id = ? AND l.vou_date >= ? AND l.vou_date <= ? AND ${inc.sql} ORDER BY l.vou_date, l.id`).all(partyId, from, to, ...inc.params);
      let running = opening;
      const rows = entries.map(e => {
        running = Number((running + e.amount).toFixed(2));
        return { ...e, debit: e.amount > 0 ? e.amount : 0, credit: e.amount < 0 ? Math.abs(e.amount) : 0, balance: Math.abs(running), drcr: running < 0 ? 'CR' : 'DB' };
      });
      return sendJson(res, 200, { party, opening, closing: running, rows });
    }

    if (p === '/api/reports/outstanding' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('i.company_id', cids);
      const docType = q.get('doc_type') || 'SAL', partyId = q.get('party_id'), brokerId = q.get('broker_id');
      const status = q.get('status') || (q.get('only_unpaid') === '0' ? 'ALL' : 'PENDING');
      const intPct = Number(q.get('interest_pct') || getSetting('default_interest_pct', '18'));
      const asOf = q.get('as_of') || new Date().toISOString().slice(0, 10);
      const minDays = Number(q.get('min_days') || 0), maxDays = Number(q.get('max_days') || 0);
      let sql = `SELECT i.*, co.name AS company_name, co.code AS company_code, p.name AS party_name, p.mobile AS party_mobile, p.whatsapp_no AS party_whatsapp, p.city AS party_city, p.gstin AS party_gstin, b.name AS broker_name
        FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN company co ON i.company_id = co.id LEFT JOIN brokers b ON i.broker_id = b.id
        WHERE i.doc_type = ? AND ${inc.sql}`;
      const params = [docType, ...inc.params];
      if (partyId) { sql += ' AND i.party_id = ?'; params.push(Number(partyId)); }
      if (brokerId) { sql += ' AND i.broker_id = ?'; params.push(Number(brokerId)); }
      if (status === 'PENDING') sql += ' AND i.is_paid = 0';
      else if (status === 'CLOSED') sql += ' AND i.is_paid = 1';
      sql += ' ORDER BY i.inv_date, i.id';
      const rows = db.prepare(sql).all(...params).map(r => {
        const pending = Number((Math.abs(r.net_amt) - r.paid_amt).toFixed(2));
        const d1 = new Date(r.due_date || r.inv_date);
        const overdueDays = Math.max(0, Math.floor((new Date(asOf) - d1) / 86400000));
        const interest = overdueDays > 0 ? Number((pending * (intPct / 100) * (overdueDays / 365)).toFixed(2)) : 0;
        return { ...r, pending_amt: pending, overdue_days: overdueDays, interest_amt: interest };
      }).filter(r => (minDays <= 0 || r.overdue_days >= minDays) && (maxDays <= 0 || r.overdue_days <= maxDays));
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/receipt-payment' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('v.company_id', cids);
      const kind = q.get('kind') || 'RECEIPT', from = q.get('from') || '2000-01-01', to = q.get('to') || '2099-12-31';
      const payMode = q.get('pay_mode'), cbId = q.get('cb_id'), partyId = q.get('party_id');
      const types = kind === 'RECEIPT' ? ['BNKRCT', 'CASRCT'] : kind === 'PAYMENT' ? ['BNKPMT', 'CASPMT'] : ['BNKRCT', 'CASRCT', 'BNKPMT', 'CASPMT'];
      let sql = `SELECT v.*, co.name AS company_name, cb.name AS cash_bank_name, bp.name AS party_name, bp.city AS party_city, bp.mobile AS party_mobile, bp.whatsapp_no AS party_whatsapp, br.name AS broker_name
        FROM vouchers v LEFT JOIN company co ON v.company_id = co.id LEFT JOIN parties cb ON v.cash_bank_party_id = cb.id
        LEFT JOIN parties bp ON v.bill_party_id = bp.id LEFT JOIN brokers br ON bp.broker_id = br.id
        WHERE ${inc.sql} AND v.v_type IN (${types.map(() => '?').join(',')}) AND v.v_date >= ? AND v.v_date <= ?`;
      const params = [...inc.params, ...types, from, to];
      if (payMode && payMode !== 'ALL') { sql += ' AND v.pay_mode = ?'; params.push(payMode); }
      if (cbId) { sql += ' AND v.cash_bank_party_id = ?'; params.push(Number(cbId)); }
      if (partyId) { sql += ' AND v.bill_party_id = ?'; params.push(Number(partyId)); }
      sql += ' ORDER BY v.v_date DESC, v.id DESC';
      return sendJson(res, 200, db.prepare(sql).all(...params));
    }

    if (p === '/api/reports/daybook' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('l.company_id', cids);
      const from = q.get('from') || new Date().toISOString().slice(0, 10), to = q.get('to') || new Date().toISOString().slice(0, 10);
      return sendJson(res, 200, db.prepare(`SELECT l.*, co.name AS company_name, p.name AS party_name FROM acc_ledger l JOIN parties p ON l.party_id = p.id LEFT JOIN company co ON l.company_id = co.id WHERE ${inc.sql} AND l.vou_date >= ? AND l.vou_date <= ? ORDER BY l.vou_date, l.ref_type, l.ref_id, l.id`).all(...inc.params, from, to));
    }

    if (p === '/api/reports/stock-status' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('inv.company_id', cids);
      const rows = db.prepare(`
        SELECT i.id, i.code, i.name, i.hsn_code, i.gst_rate, i.sale_rate, i.purchase_rate, i.opening_qty, u.name AS unit_name, c.name AS category_name,
          COALESCE((SELECT SUM(ii.qty) FROM invoice_items ii JOIN invoices inv ON ii.invoice_id = inv.id WHERE ii.item_id = i.id AND ${inc.sql} AND inv.doc_type IN ('PUR','RETSAL')), 0) AS in_qty,
          COALESCE((SELECT SUM(ii.qty) FROM invoice_items ii JOIN invoices inv ON ii.invoice_id = inv.id WHERE ii.item_id = i.id AND ${inc.sql} AND inv.doc_type IN ('SAL','RETPUR')), 0) AS out_qty,
          COALESCE((SELECT COUNT(*) FROM taka_production tp WHERE tp.item_id = i.id AND tp.status = 'IN_STOCK'), 0) AS shared_taka_pcs,
          COALESCE((SELECT SUM(tp.meters) FROM taka_production tp WHERE tp.item_id = i.id AND tp.status = 'IN_STOCK'), 0) AS shared_taka_mtrs
        FROM items i LEFT JOIN units u ON i.unit_id = u.id LEFT JOIN categories c ON i.category_id = c.id
        WHERE i.is_non_stock = 0 ORDER BY i.name`).all(...inc.params, ...inc.params).map(r => {
        const closing = Number((r.opening_qty + r.in_qty - r.out_qty).toFixed(3));
        return { ...r, closing_qty: closing, stock_value: Number((closing * r.purchase_rate).toFixed(2)) };
      });
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/trial-balance' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('l.company_id', cids);
      const to = q.get('to') || '2099-12-31';
      const rows = db.prepare(`SELECT p.id, p.name, g.name AS group_name, g.id AS group_id,
          (CASE WHEN p.opening_drcr = 'D' THEN p.opening_bal ELSE -p.opening_bal END) +
          COALESCE((SELECT SUM(l.amount) FROM acc_ledger l WHERE l.party_id = p.id AND ${inc.sql} AND l.vou_date <= ?), 0) AS net_bal
        FROM parties p JOIN account_groups g ON p.group_id = g.id ORDER BY g.id, p.name`).all(...inc.params, to)
        .filter(r => Math.abs(r.net_bal) > 0.005)
        .map(r => ({ ...r, debit: r.net_bal > 0 ? Number(r.net_bal.toFixed(2)) : 0, credit: r.net_bal < 0 ? Number(Math.abs(r.net_bal).toFixed(2)) : 0 }));
      return sendJson(res, 200, rows);
    }

    if (p === '/api/reports/gst' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('i.company_id', cids);
      const from = q.get('from') || '2000-01-01', to = q.get('to') || '2099-12-31', kind = q.get('kind') || 'gstr1';
      if (kind === 'gstr1' || kind === 'gstr2' || kind === 'eway') {
        const dt = kind === 'gstr2' ? 'PUR' : 'SAL';
        return sendJson(res, 200, db.prepare(`SELECT i.*, co.name AS company_name, co.gstin AS company_gstin, p.name AS party_name, p.gstin AS party_gstin, p.registration_type
          FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN company co ON i.company_id = co.id
          WHERE ${inc.sql} AND i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ? ORDER BY i.inv_date, i.id`).all(...inc.params, dt, from, to));
      }
      if (kind === 'cdnr') {
        return sendJson(res, 200, db.prepare(`SELECT i.*, co.name AS company_name, p.name AS party_name, p.gstin AS party_gstin, p.registration_type
          FROM invoices i JOIN parties p ON i.party_id = p.id LEFT JOIN company co ON i.company_id = co.id
          WHERE ${inc.sql} AND i.doc_type IN ('RETSAL','RETPUR') AND i.inv_date >= ? AND i.inv_date <= ? ORDER BY i.inv_date, i.id`).all(...inc.params, from, to));
      }
      if (kind === 'hsn') {
        const dt = q.get('doc_type') || 'SAL';
        return sendJson(res, 200, db.prepare(`SELECT COALESCE(NULLIF(ii.hsn_code,''), 'UNSPECIFIED') AS hsn_code, ii.unit_name, ii.gst_rate,
            SUM(ii.qty) AS tot_qty, SUM(ii.weight) AS tot_wt, SUM(ii.taxable_amt) AS tot_taxable,
            SUM(ii.cgst_amt) AS tot_cgst, SUM(ii.sgst_amt) AS tot_sgst, SUM(ii.igst_amt) AS tot_igst, SUM(ii.total_amt) AS tot_val
          FROM invoice_items ii JOIN invoices i ON ii.invoice_id = i.id
          WHERE ${inc.sql} AND i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?
          GROUP BY ii.hsn_code, ii.unit_name, ii.gst_rate ORDER BY hsn_code, ii.gst_rate`).all(...inc.params, dt, from, to));
      }
      if (kind === 'ratewise') {
        const dt = q.get('doc_type') || 'SAL';
        return sendJson(res, 200, db.prepare(`SELECT ii.gst_rate, COUNT(DISTINCT i.id) AS bills, SUM(ii.qty) AS tot_qty,
            SUM(ii.taxable_amt) AS tot_taxable, SUM(ii.cgst_amt) AS tot_cgst, SUM(ii.sgst_amt) AS tot_sgst, SUM(ii.igst_amt) AS tot_igst, SUM(ii.total_amt) AS tot_val
          FROM invoice_items ii JOIN invoices i ON ii.invoice_id = i.id
          WHERE ${inc.sql} AND i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?
          GROUP BY ii.gst_rate ORDER BY ii.gst_rate`).all(...inc.params, dt, from, to));
      }
      if (kind === 'partywise') {
        const dt = q.get('doc_type') || 'SAL';
        return sendJson(res, 200, db.prepare(`SELECT p.name AS party_name, p.gstin AS party_gstin, p.state_name, COUNT(i.id) AS bills,
            SUM(i.taxable_amt) AS tot_taxable, SUM(i.cgst_amt) AS tot_cgst, SUM(i.sgst_amt) AS tot_sgst, SUM(i.igst_amt) AS tot_igst, SUM(i.net_amt) AS tot_val
          FROM invoices i JOIN parties p ON i.party_id = p.id
          WHERE ${inc.sql} AND i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?
          GROUP BY p.id ORDER BY tot_val DESC`).all(...inc.params, dt, from, to));
      }
      if (kind === 'gstr3b' || kind === 'gstr9') {
        const sumBy = dt => db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(taxable_amt),0) AS taxable, COALESCE(SUM(cgst_amt),0) AS cgst, COALESCE(SUM(sgst_amt),0) AS sgst, COALESCE(SUM(igst_amt),0) AS igst, COALESCE(SUM(net_amt),0) AS net
          FROM invoices i WHERE ${inc.sql} AND i.doc_type = ? AND i.inv_date >= ? AND i.inv_date <= ?`).get(...inc.params, dt, from, to);
        const byMonth = kind === 'gstr9'
          ? db.prepare(`SELECT strftime('%Y-%m', i.inv_date) AS ym, i.doc_type, COUNT(*) AS cnt, SUM(i.taxable_amt) AS taxable, SUM(i.cgst_amt) AS cgst, SUM(i.sgst_amt) AS sgst, SUM(i.igst_amt) AS igst, SUM(i.net_amt) AS net
              FROM invoices i WHERE ${inc.sql} AND i.inv_date >= ? AND i.inv_date <= ? GROUP BY ym, i.doc_type ORDER BY ym`).all(...inc.params, from, to)
          : [];
        return sendJson(res, 200, { outward_sal: sumBy('SAL'), outward_ret: sumBy('RETSAL'), inward_pur: sumBy('PUR'), inward_ret: sumBy('RETPUR'), by_month: byMonth });
      }
    }

    if (p === '/api/dashboard' && method === 'GET') {
      const cids = parseCompanyIds(q);
      const inc = inClause('company_id', cids);
      const sal = db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(tot_pcs),0) AS pcs, COALESCE(SUM(tot_qty),0) AS mtrs, COALESCE(SUM(tot_weight),0) AS wt, COALESCE(SUM(net_amt),0) AS amt FROM invoices WHERE ${inc.sql} AND doc_type='SAL'`).get(...inc.params);
      const pur = db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(tot_pcs),0) AS pcs, COALESCE(SUM(tot_qty),0) AS mtrs, COALESCE(SUM(tot_weight),0) AS wt, COALESCE(SUM(net_amt),0) AS amt FROM invoices WHERE ${inc.sql} AND doc_type='PUR'`).get(...inc.params);
      const rct = db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amt),0) AS amt FROM vouchers WHERE ${inc.sql} AND v_type IN ('BNKRCT','CASRCT')`).get(...inc.params);
      const pmt = db.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amt),0) AS amt FROM vouchers WHERE ${inc.sql} AND v_type IN ('BNKPMT','CASPMT')`).get(...inc.params);
      const takaStock = db.prepare(`SELECT COUNT(*) AS pcs, COALESCE(SUM(meters),0) AS mtrs, COALESCE(SUM(weight),0) AS wt FROM taka_production WHERE status='IN_STOCK'`).get();
      const monthly = db.prepare(`SELECT strftime('%m', inv_date) AS m, SUM(net_amt) AS amt FROM invoices WHERE ${inc.sql} AND doc_type='SAL' GROUP BY m ORDER BY m`).all(...inc.params);
      return sendJson(res, 200, { sal, pur, rct, pmt, takaStock, monthly });
    }

    // ================= 12. AI IMAGE SCANNER (Dynamic Gemini Model) =================
    if (p === '/api/scan' && method === 'POST') {
      if (!hasPerm(curUser, 'scanner')) return sendJson(res, 403, { error: 'AI Scanner permission disabled for this user.' });
      const b = await readBody(req);
      const model = b.model || getSetting('gemini_model', 'gemini-helium');
      const thinkingLevel = b.thinking_level || getSetting('gemini_thinking_level', 'low');
      const { parsed, model: usedModel } = await scanEntryImage({
        entryType: b.entry_type,
        imageBase64: b.image_base64,
        mimeType: b.mime_type,
        model,
        thinkingLevel
      });
      return sendJson(res, 200, { ok: true, entry_type: b.entry_type, model: usedModel, data: parsed });
    }

    // ================= 13. WHATSAPP =================
    if (p === '/api/whatsapp/send' && method === 'POST') {
      if (!hasPerm(curUser, 'whatsapp')) return sendJson(res, 403, { error: 'WhatsApp permission disabled for this user.' });
      const b = await readBody(req);
      const cid = Number(b.company_id || 1);
      const comp = getCompany(cid);
      const recipientType = (b.recipient_type || 'PARTY').toUpperCase();
      let rawPhone = b.phone || '';
      if (recipientType === 'OWNER') rawPhone = b.phone || comp?.owner_whatsapp || getSetting('owner_whatsapp', '');
      let phone = String(rawPhone).replace(/\D/g, '');
      const cc = getSetting('wa_country_code', '91');
      if (phone.length === 10) phone = cc + phone;
      if (!phone) return sendJson(res, 400, { error: recipientType === 'OWNER' ? 'Owner WhatsApp number is not set.' : 'Valid Party mobile/WhatsApp number is required.' });
      const text = b.message || '';
      db.prepare('INSERT INTO whatsapp_logs (company_id, party_id, recipient_type, phone, doc_type, doc_no, message) VALUES (?, ?, ?, ?, ?, ?, ?)').run(cid, b.party_id || null, recipientType, phone, b.doc_type || 'GENERAL', b.doc_no || '', text);
      const waUrl = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(text)}`;
      const waWebUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
      if (process.platform === 'win32') exec(`cmd /c start "" "${waUrl}"`, err => { if (err) console.error('WA err:', err.message); });
      return sendJson(res, 200, { ok: true, phone, recipientType, waUrl, waWebUrl });
    }

    // ================= 14. DATABASE STATUS, BACKUP, ACCESS EXPORT & ONLINE SYNC =================
    if (p === '/api/db/status' && method === 'GET') {
      const stat = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH) : { size: 0 };
      const tables = ['company', 'parties', 'brokers', 'items', 'invoices', 'challans', 'vouchers', 'taka_production', 'worker_production', 'users'];
      const counts = {};
      for (const t of tables) counts[t] = db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
      return sendJson(res, 200, {
        engine_live: 'SQLite (Local Offline-First)',
        platform: process.platform,
        is_windows: process.platform === 'win32',
        configured_mode: getSetting('db_engine_mode', 'SQLITE_LOCAL'),
        db_location: getSetting('db_location', './data/newtech_gst.db'),
        linked_db_file: getSetting('db_linked_file', ''),
        linked_folder_mode: getSetting('db_linked_mode', ''),
        active_file_bytes: stat.size,
        last_sync_at: getSetting('last_sync_at', ''),
        sync_server_url: getSetting('sync_server_url', ''),
        counts,
        recent_syncs: db.prepare('SELECT * FROM sync_log ORDER BY id DESC LIMIT 10').all(),
        backups: fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db')).sort().reverse().slice(0, 10)
      });
    }

    if (p === '/api/db/scan-location' && method === 'POST') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const b = await readBody(req);
      const rawLoc = String(b.location || '').trim();
      if (!rawLoc) return sendJson(res, 400, { error: 'Enter a drive or folder path first (e.g. D:\\NEWTECH\\Data).' });
      try {
        const info = resolveSafeServerFolder(rawLoc, DATA_DIR);
        const exists = fs.existsSync(info.targetDir);
        const files = info.canWriteDirect && exists ? scanFolderFiles(info.targetDir) : [];
        return sendJson(res, 200, {
          ok: true,
          mode: info.mode,
          can_write_direct: info.canWriteDirect,
          display_path: info.displayPath,
          folder_exists: exists,
          base_name: info.baseName,
          preferred_ext: info.preferredExt,
          detected_files: files,
          note: info.mode === 'CLIENT_DRIVE_PATH'
            ? 'Cloud preview cannot read your Windows drive directly. Click "Browse PC Folder" (in Chrome/Edge on your PC) OR click "Create & Link" to save the location & download the 1-Click MS Access Auto-Setup Kit.'
            : (files.length ? `Found ${files.length} database file(s) in this folder.` : 'No database found here yet. Click "Create & Link MS Access DB" to create one.')
        });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }

    if (p === '/api/db/create-or-link' && method === 'POST') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const b = await readBody(req);
      const rawLoc = String(b.location || getSetting('db_location', './data/newtech_gst.db')).trim();
      const selectedFile = String(b.selected_file || '').trim();
      const linkMode = String(b.link_mode || 'MS_ACCESS_BRIDGE').trim();
      const now = new Date().toISOString();
      const upsert = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

      try {
        const info = resolveSafeServerFolder(rawLoc, DATA_DIR);
        let resultMsg = '';
        let linkedFile = selectedFile || `${info.baseName}${info.preferredExt}`;

        if (b.client_picked) {
          // Browser File System Access API already read/wrote the user's PC folder directly
          upsert.run('db_location', rawLoc);
          upsert.run('db_linked_file', linkedFile);
          upsert.run('db_linked_mode', linkMode);
          upsert.run('db_engine_mode', 'MS_ACCESS_BRIDGE');
          upsert.run('last_sync_at', now);
          resultMsg = selectedFile
            ? `Linked existing database "${linkedFile}" in PC folder "${rawLoc}".`
            : `Created & linked MS Access kit (${linkedFile}) in PC folder "${rawLoc}".`;
          db.prepare('INSERT INTO sync_log (direction, entity, record_count, status, message) VALUES (?, ?, ?, ?, ?)').run('LINK', 'PC_FOLDER', 0, 'OK', resultMsg);
          return sendJson(res, 200, { ok: true, message: resultMsg, linked_file: linkedFile, db_location: rawLoc, mode: 'PC_FOLDER', synced_at: now });
        }

        // Write kit to Windows local drive (when running on Windows) OR server workspace (on cloud)
        const meta = writeAccessKitToFolder(info.targetDir, db, DB_PATH, xmlEsc, info.baseName, info.preferredExt);
        const files = scanFolderFiles(info.targetDir);
        const savedLoc = info.mode === 'CLIENT_DRIVE_PATH' ? rawLoc : info.displayPath;
        if (!selectedFile) linkedFile = meta.linked_access_target;

        upsert.run('db_location', savedLoc);
        upsert.run('db_linked_file', linkedFile);
        upsert.run('db_linked_mode', info.mode);
        upsert.run('db_engine_mode', 'MS_ACCESS_BRIDGE');
        upsert.run('last_sync_at', now);

        resultMsg = info.mode === 'WINDOWS_LOCAL'
          ? `Ready in ${info.targetDir}! Run Create_Or_Link_MSAccess.bat once in that folder to auto-create/link ${linkedFile} with all live tables.`
          : info.mode === 'CLIENT_DRIVE_PATH'
            ? `Target "${savedLoc}" saved & synced! Download the MS Access Auto-Setup Kit into that folder and double-click Create_Or_Link_MSAccess.bat.`
            : `Workspace created & synced at ${info.displayPath} (${files.length} DB file(s) ready).`;

        db.prepare('INSERT INTO sync_log (direction, entity, record_count, status, message) VALUES (?, ?, ?, ?, ?)').run('LINK', info.mode, files.length, 'OK', resultMsg);
        return sendJson(res, 200, { ok: true, message: resultMsg, mode: info.mode, db_location: savedLoc, linked_file: linkedFile, detected_files: files, meta, synced_at: now });
      } catch (e) {
        return sendJson(res, 400, { error: e.message });
      }
    }

    if (p === '/api/db/access-script' && method === 'GET') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const kind = String(q.get('kind') || 'vbs').toLowerCase();
      const baseName = sanitizeBaseName(q.get('name') || getSetting('db_linked_file', 'newtech_gst'));
      const ext = String(q.get('ext') || '.accdb').toLowerCase() === '.mdb' ? '.mdb' : '.accdb';
      if (kind === 'bat') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="Create_Or_Link_MSAccess.bat"' });
        return res.end(buildAccessBat());
      }
      if (kind === 'sql') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="newtech_schema_access.sql"' });
        return res.end(buildAccessSql());
      }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="Create_Or_Link_MSAccess.vbs"' });
      return res.end(buildAccessVbs(baseName, ext));
    }

    if (p === '/api/db/export-access-manifest' && method === 'GET') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      return sendJson(res, 200, buildAccessManifest(db));
    }

    if (p === '/api/db/download' && method === 'GET') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const data = fs.readFileSync(DB_PATH);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="newtech_gst_${new Date().toISOString().slice(0, 10)}.db"`
      });
      return res.end(data);
    }

    // MS Access-Compatible Multi-Sheet XML Workbook (All 11 ERP Tables — imports into MS Access & Excel)
    if (p === '/api/db/export-access-xml' && method === 'GET') {
      if (!hasPerm(curUser, 'settings')) return sendJson(res, 403, { error: 'Settings permission required.' });
      const xml = buildAccessXml(db, xmlEsc);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
        'Content-Disposition': 'attachment; filename="newtech_gst_data.xml"'
      });
      return res.end(xml);
    }

    if (p === '/api/sync/push' && method === 'POST') {
      const b = await readBody(req);
      const remoteUrl = (b.sync_server_url || getSetting('sync_server_url', '')).trim();
      const now = new Date().toISOString();
      const queuedCount = Array.isArray(b.pending_ops) ? b.pending_ops.length : 0;

      // Save snapshot locally & push to remote URL if configured
      let status = 'OK';
      let msg = `Local checkpoint complete (${queuedCount} queued offline ops synced).`;
      if (remoteUrl) {
        const safeUrl = await assertSafeRemoteUrl(remoteUrl);
        const payload = {
          source: 'NEWTECH_GST_ERP',
          synced_at: now,
          companies: db.prepare('SELECT id, code, name, gstin FROM company').all(),
          totals: {
            parties: db.prepare('SELECT COUNT(*) AS c FROM parties').get().c,
            invoices: db.prepare('SELECT COUNT(*) AS c FROM invoices').get().c,
            challans: db.prepare('SELECT COUNT(*) AS c FROM challans').get().c,
            vouchers: db.prepare('SELECT COUNT(*) AS c FROM vouchers').get().c,
            taka_prod: db.prepare('SELECT COUNT(*) AS c FROM taka_production').get().c
          }
        };
        const headers = { 'Content-Type': 'application/json' };
        if (process.env.SYNC_TOKEN) headers.Authorization = `Bearer ${process.env.SYNC_TOKEN}`;
        try {
          const resp = await fetch(safeUrl, { method: 'POST', headers, body: JSON.stringify(payload) });
          msg = resp.ok ? `Synced to remote DB (${resp.status}).` : `Remote sync returned HTTP ${resp.status}.`;
          if (!resp.ok) status = 'WARN';
        } catch (e) {
          status = 'ERR';
          msg = `Remote sync unreachable: ${e.message}`;
        }
      }
      db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('last_sync_at', now);
      db.prepare('INSERT INTO sync_log (direction, entity, record_count, status, message) VALUES (?, ?, ?, ?, ?)').run('PUSH', remoteUrl ? 'REMOTE' : 'LOCAL', queuedCount, status, msg);
      return sendJson(res, 200, { ok: status !== 'ERR', status, message: msg, synced_at: now });
    }

    if (p === '/api/backup' && method === 'POST') {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const dest = path.join(BACKUP_DIR, `newtech_gst_${stamp}.db`);
      fs.copyFileSync(DB_PATH, dest);
      return sendJson(res, 200, { ok: true, file: path.basename(dest) });
    }

    if (p === '/api/backups' && method === 'GET') {
      return sendJson(res, 200, fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db')).sort().reverse());
    }

    return sendJson(res, 404, { error: 'Unknown API endpoint' });
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, 500, { error: err.message });
  }
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname.startsWith('/api/')) return handleApi(req, res, urlObj);
  const rel = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`NEWTECH GST ERP running at http://localhost:${PORT}`);
});
