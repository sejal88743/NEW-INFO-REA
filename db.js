const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
const PDF_DIR = path.join(DATA_DIR, 'pdfs');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_PATH = path.join(DATA_DIR, 'newtech_gst.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PDF_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hasColumn(table, col) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    return cols.some(c => c.name === col);
  } catch {
    return false;
  }
}

function addColumnIfMissing(table, col, defSql) {
  if (!hasColumn(table, col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
  }
}

function ensureMultiCompanyUniqueConstraints() {
  // Upgrade challans unique constraint from UNIQUE(ch_no) to UNIQUE(company_id, ch_type, ch_no)
  const chSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='challans'").get();
  if (chSql && !chSql.sql.includes('UNIQUE(company_id')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE challans_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          ch_type TEXT NOT NULL DEFAULT 'SAL' CHECK(ch_type IN ('SAL','PUR','JOB')),
          ch_no TEXT NOT NULL,
          ch_date TEXT NOT NULL,
          party_id INTEGER NOT NULL REFERENCES parties(id),
          broker_id INTEGER REFERENCES brokers(id),
          transport_name TEXT DEFAULT '',
          lr_no TEXT DEFAULT '',
          vehicle_no TEXT DEFAULT '',
          order_no TEXT DEFAULT '',
          parcel_no TEXT DEFAULT '',
          station TEXT DEFAULT '',
          due_days INTEGER NOT NULL DEFAULT 0,
          party_address TEXT DEFAULT '',
          tot_pcs REAL NOT NULL DEFAULT 0,
          tot_qty REAL NOT NULL DEFAULT 0,
          tot_weight REAL NOT NULL DEFAULT 0,
          est_amt REAL NOT NULL DEFAULT 0,
          billed_inv_no TEXT DEFAULT '',
          billed_inv_id INTEGER,
          remark TEXT DEFAULT '',
          created_at TEXT DEFAULT (datetime('now','localtime')),
          UNIQUE(company_id, ch_type, ch_no)
        );
        INSERT INTO challans_new (id, company_id, ch_type, ch_no, ch_date, party_id, broker_id, transport_name, lr_no, vehicle_no, order_no, tot_pcs, tot_qty, tot_weight, est_amt, billed_inv_no, remark, created_at)
        SELECT id, COALESCE(company_id, 1), ch_type, ch_no, ch_date, party_id, broker_id, transport_name, lr_no, vehicle_no, order_no, tot_pcs, tot_qty, tot_weight, est_amt, billed_inv_no, remark, created_at FROM challans;
        DROP TABLE challans;
        ALTER TABLE challans_new RENAME TO challans;
      `);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      console.error('Migration challans_new warning:', e.message);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Upgrade invoices unique constraint to include company_id
  const invSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='invoices'").get();
  if (invSql && !invSql.sql.includes('UNIQUE(company_id')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE invoices_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          doc_type TEXT NOT NULL CHECK(doc_type IN ('SAL','RETSAL','PUR','RETPUR')),
          book_code TEXT NOT NULL,
          inv_no TEXT NOT NULL,
          inv_date TEXT NOT NULL,
          supp_bill_no TEXT DEFAULT '',
          supp_bill_date TEXT DEFAULT '',
          party_id INTEGER NOT NULL REFERENCES parties(id),
          consignee_name TEXT DEFAULT '',
          consignee_address TEXT DEFAULT '',
          consignee_gstin TEXT DEFAULT '',
          place_of_supply_code TEXT NOT NULL DEFAULT '24',
          place_of_supply_name TEXT NOT NULL DEFAULT 'Gujarat',
          supply_type TEXT NOT NULL DEFAULT 'INTRA' CHECK(supply_type IN ('INTRA','INTER')),
          reverse_charge INTEGER NOT NULL DEFAULT 0,
          challan_no TEXT DEFAULT '',
          challan_date TEXT DEFAULT '',
          challan_id INTEGER,
          lr_no TEXT DEFAULT '',
          vehicle_no TEXT DEFAULT '',
          transport_name TEXT DEFAULT '',
          broker_id INTEGER REFERENCES brokers(id),
          credit_days INTEGER NOT NULL DEFAULT 0,
          due_date TEXT DEFAULT '',
          eway_no TEXT DEFAULT '',
          irn_no TEXT DEFAULT '',
          tot_pcs REAL NOT NULL DEFAULT 0,
          tot_qty REAL NOT NULL DEFAULT 0,
          tot_weight REAL NOT NULL DEFAULT 0,
          gross_amt REAL NOT NULL DEFAULT 0,
          discount_pct REAL NOT NULL DEFAULT 0,
          discount_amt REAL NOT NULL DEFAULT 0,
          freight_amt REAL NOT NULL DEFAULT 0,
          other_add_amt REAL NOT NULL DEFAULT 0,
          other_less_amt REAL NOT NULL DEFAULT 0,
          taxable_amt REAL NOT NULL DEFAULT 0,
          cgst_amt REAL NOT NULL DEFAULT 0,
          sgst_amt REAL NOT NULL DEFAULT 0,
          igst_amt REAL NOT NULL DEFAULT 0,
          round_off REAL NOT NULL DEFAULT 0,
          net_amt REAL NOT NULL DEFAULT 0,
          paid_amt REAL NOT NULL DEFAULT 0,
          is_paid INTEGER NOT NULL DEFAULT 0,
          remark TEXT DEFAULT '',
          remark2 TEXT DEFAULT '',
          created_at TEXT DEFAULT (datetime('now','localtime')),
          UNIQUE(company_id, doc_type, book_code, inv_no)
        );
        INSERT INTO invoices_new (id, company_id, doc_type, book_code, inv_no, inv_date, party_id, consignee_name, consignee_address, consignee_gstin, place_of_supply_code, place_of_supply_name, supply_type, reverse_charge, challan_no, challan_date, lr_no, vehicle_no, transport_name, broker_id, credit_days, due_date, tot_pcs, tot_qty, tot_weight, gross_amt, discount_pct, discount_amt, freight_amt, other_add_amt, other_less_amt, taxable_amt, cgst_amt, sgst_amt, igst_amt, round_off, net_amt, paid_amt, is_paid, remark, created_at)
        SELECT id, COALESCE(company_id, 1), doc_type, book_code, inv_no, inv_date, party_id, consignee_name, consignee_address, consignee_gstin, place_of_supply_code, place_of_supply_name, supply_type, reverse_charge, challan_no, challan_date, lr_no, vehicle_no, transport_name, broker_id, credit_days, due_date, tot_pcs, tot_qty, tot_weight, gross_amt, discount_pct, discount_amt, freight_amt, other_add_amt, other_less_amt, taxable_amt, cgst_amt, sgst_amt, igst_amt, round_off, net_amt, paid_amt, is_paid, remark, created_at FROM invoices;
        DROP TABLE invoices;
        ALTER TABLE invoices_new RENAME TO invoices;
      `);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      console.error('Migration invoices_new warning:', e.message);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Upgrade vouchers unique constraint to include company_id
  const vSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='vouchers'").get();
  if (vSql && !vSql.sql.includes('UNIQUE(company_id')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE vouchers_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          v_type TEXT NOT NULL CHECK(v_type IN ('BNKRCT','BNKPMT','CASRCT','CASPMT','JOURNL','DBNOTE','CRNOTE')),
          v_no TEXT NOT NULL,
          serial_no INTEGER NOT NULL DEFAULT 0,
          v_date TEXT NOT NULL,
          dep_date TEXT DEFAULT '',
          pay_mode TEXT DEFAULT 'CHQ',
          pay_type TEXT DEFAULT 'AGAINST BILL',
          chq_bank TEXT DEFAULT '',
          cash_bank_party_id INTEGER REFERENCES parties(id),
          bill_party_id INTEGER REFERENCES parties(id),
          total_amt REAL NOT NULL DEFAULT 0,
          adj_amt REAL NOT NULL DEFAULT 0,
          diff_amt REAL NOT NULL DEFAULT 0,
          excess_amt REAL NOT NULL DEFAULT 0,
          trans_amt REAL NOT NULL DEFAULT 0,
          cheque_no TEXT DEFAULT '',
          cheque_date TEXT DEFAULT '',
          clear_date TEXT DEFAULT '',
          is_cleared INTEGER NOT NULL DEFAULT 1,
          ref_bill_no TEXT DEFAULT '',
          gst_rate REAL NOT NULL DEFAULT 0,
          cgst_amt REAL NOT NULL DEFAULT 0,
          sgst_amt REAL NOT NULL DEFAULT 0,
          igst_amt REAL NOT NULL DEFAULT 0,
          narration TEXT DEFAULT '',
          created_at TEXT DEFAULT (datetime('now','localtime')),
          UNIQUE(company_id, v_type, v_no)
        );
        INSERT INTO vouchers_new (id, company_id, v_type, v_no, v_date, cash_bank_party_id, total_amt, cheque_no, cheque_date, clear_date, is_cleared, ref_bill_no, gst_rate, cgst_amt, sgst_amt, igst_amt, narration, created_at)
        SELECT id, COALESCE(company_id, 1), v_type, v_no, v_date, cash_bank_party_id, total_amt, cheque_no, cheque_date, clear_date, is_cleared, ref_bill_no, gst_rate, cgst_amt, sgst_amt, igst_amt, narration, created_at FROM vouchers;
        DROP TABLE vouchers;
        ALTER TABLE vouchers_new RENAME TO vouchers;
      `);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      console.error('Migration vouchers_new warning:', e.message);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

function initSchema() {
  db.exec(`
    -- 1. Company & Financial Year (Multi-Company Supported)
    CREATE TABLE IF NOT EXISTS company (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT DEFAULT '',
      name TEXT NOT NULL DEFAULT 'NEWTECH TEXTILES',
      slogan TEXT DEFAULT '',
      address1 TEXT DEFAULT '',
      address2 TEXT DEFAULT '',
      city TEXT DEFAULT 'SURAT',
      pincode TEXT DEFAULT '',
      state_code TEXT NOT NULL DEFAULT '24',
      state_name TEXT NOT NULL DEFAULT 'Gujarat',
      gstin TEXT DEFAULT '',
      pan TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      owner_name TEXT DEFAULT '',
      owner_whatsapp TEXT DEFAULT '',
      bank_name TEXT DEFAULT '',
      bank_ac_no TEXT DEFAULT '',
      bank_ifsc TEXT DEFAULT '',
      bank_branch TEXT DEFAULT '',
      fy_from TEXT NOT NULL DEFAULT '2026-04-01',
      fy_to TEXT NOT NULL DEFAULT '2027-03-31',
      is_active INTEGER NOT NULL DEFAULT 1,
      terms TEXT DEFAULT '1. Goods once sold will not be taken back.\n2. Interest @24% p.a. will be charged after due date.\n3. Subject to Surat Jurisdiction.'
    );

    -- 2. Customizable App Settings (key-value)
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      label TEXT DEFAULT ''
    );

    -- 3. Indian States Master
    CREATE TABLE IF NOT EXISTS states (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );

    -- 4. GST Tax Slabs
    CREATE TABLE IF NOT EXISTS gst_slabs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      rate REAL NOT NULL UNIQUE,
      cgst_rate REAL NOT NULL,
      sgst_rate REAL NOT NULL,
      igst_rate REAL NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    -- 5. Voucher Book Series (Prefix / Auto-Numbering per Company)
    CREATE TABLE IF NOT EXISTS book_series (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      book_code TEXT NOT NULL UNIQUE,
      book_name TEXT NOT NULL,
      module TEXT NOT NULL,
      prefix TEXT DEFAULT '',
      suffix TEXT DEFAULT '',
      pad_length INTEGER NOT NULL DEFAULT 4,
      next_no INTEGER NOT NULL DEFAULT 1,
      is_gst INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    -- 6. Chart of Accounts (GroupMst)
    CREATE TABLE IF NOT EXISTS account_groups (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      def_type TEXT NOT NULL CHECK(def_type IN ('D','C')),
      is_primary INTEGER NOT NULL DEFAULT 0,
      parent_id INTEGER DEFAULT 0,
      gpnp TEXT DEFAULT ''
    );

    -- 7. Units, Categories, Brokers, Khatas, Karigars, Banks, Transports
    CREATE TABLE IF NOT EXISTS units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      short_name TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS brokers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      commission_pct REAL NOT NULL DEFAULT 0,
      remark TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS khatas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      loom_from INTEGER DEFAULT 0,
      loom_to INTEGER DEFAULT 0,
      address TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS karigars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      mobile TEXT DEFAULT '',
      per_day REAL NOT NULL DEFAULT 0,
      salary REAL NOT NULL DEFAULT 0,
      opening_bal REAL NOT NULL DEFAULT 0,
      join_date TEXT DEFAULT '',
      address TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS banks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      ac_no TEXT DEFAULT '',
      ifsc TEXT DEFAULT '',
      branch TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS transports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      city TEXT DEFAULT '',
      contact TEXT DEFAULT '',
      phone TEXT DEFAULT ''
    );

    -- 8. Party / Ledger Account Master (Shared Masters across companies)
    CREATE TABLE IF NOT EXISTS parties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      group_id INTEGER NOT NULL REFERENCES account_groups(id),
      gstin TEXT DEFAULT '',
      pan TEXT DEFAULT '',
      state_code TEXT NOT NULL DEFAULT '24',
      state_name TEXT NOT NULL DEFAULT 'Gujarat',
      registration_type TEXT NOT NULL DEFAULT 'Regular',
      address1 TEXT DEFAULT '',
      address2 TEXT DEFAULT '',
      city TEXT DEFAULT '',
      pincode TEXT DEFAULT '',
      contact_person TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      mobile TEXT DEFAULT '',
      whatsapp_no TEXT DEFAULT '',
      email TEXT DEFAULT '',
      broker_id INTEGER REFERENCES brokers(id),
      credit_days INTEGER NOT NULL DEFAULT 0,
      credit_limit REAL NOT NULL DEFAULT 0,
      default_discount_pct REAL NOT NULL DEFAULT 0,
      interest_pct REAL NOT NULL DEFAULT 0,
      opening_bal REAL NOT NULL DEFAULT 0,
      opening_drcr TEXT NOT NULL DEFAULT 'D' CHECK(opening_drcr IN ('D','C')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- 9. Item Master (HSN/SAC native)
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      hsn_code TEXT NOT NULL DEFAULT '',
      gst_rate REAL NOT NULL DEFAULT 5,
      unit_id INTEGER REFERENCES units(id),
      category_id INTEGER REFERENCES categories(id),
      sale_rate REAL NOT NULL DEFAULT 0,
      purchase_rate REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      net_weight REAL NOT NULL DEFAULT 0,
      opening_qty REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 0,
      is_non_stock INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      remark TEXT DEFAULT ''
    );

    -- 10. Invoices & Returns (Per-Company)
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      doc_type TEXT NOT NULL CHECK(doc_type IN ('SAL','RETSAL','PUR','RETPUR')),
      book_code TEXT NOT NULL,
      inv_no TEXT NOT NULL,
      inv_date TEXT NOT NULL,
      supp_bill_no TEXT DEFAULT '',
      supp_bill_date TEXT DEFAULT '',
      party_id INTEGER NOT NULL REFERENCES parties(id),
      consignee_name TEXT DEFAULT '',
      consignee_address TEXT DEFAULT '',
      consignee_gstin TEXT DEFAULT '',
      place_of_supply_code TEXT NOT NULL DEFAULT '24',
      place_of_supply_name TEXT NOT NULL DEFAULT 'Gujarat',
      supply_type TEXT NOT NULL DEFAULT 'INTRA' CHECK(supply_type IN ('INTRA','INTER')),
      reverse_charge INTEGER NOT NULL DEFAULT 0,
      challan_no TEXT DEFAULT '',
      challan_date TEXT DEFAULT '',
      challan_id INTEGER,
      lr_no TEXT DEFAULT '',
      vehicle_no TEXT DEFAULT '',
      transport_name TEXT DEFAULT '',
      broker_id INTEGER REFERENCES brokers(id),
      credit_days INTEGER NOT NULL DEFAULT 0,
      due_date TEXT DEFAULT '',
      eway_no TEXT DEFAULT '',
      irn_no TEXT DEFAULT '',
      tot_pcs REAL NOT NULL DEFAULT 0,
      tot_qty REAL NOT NULL DEFAULT 0,
      tot_weight REAL NOT NULL DEFAULT 0,
      gross_amt REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      discount_amt REAL NOT NULL DEFAULT 0,
      freight_amt REAL NOT NULL DEFAULT 0,
      other_add_amt REAL NOT NULL DEFAULT 0,
      other_less_amt REAL NOT NULL DEFAULT 0,
      taxable_amt REAL NOT NULL DEFAULT 0,
      cgst_amt REAL NOT NULL DEFAULT 0,
      sgst_amt REAL NOT NULL DEFAULT 0,
      igst_amt REAL NOT NULL DEFAULT 0,
      round_off REAL NOT NULL DEFAULT 0,
      net_amt REAL NOT NULL DEFAULT 0,
      paid_amt REAL NOT NULL DEFAULT 0,
      is_paid INTEGER NOT NULL DEFAULT 0,
      remark TEXT DEFAULT '',
      remark2 TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      UNIQUE(company_id, doc_type, book_code, inv_no)
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      sr_no INTEGER NOT NULL,
      item_id INTEGER NOT NULL REFERENCES items(id),
      item_name TEXT NOT NULL,
      hsn_code TEXT DEFAULT '',
      pcs REAL NOT NULL DEFAULT 0,
      cut_mtr REAL NOT NULL DEFAULT 0,
      qty REAL NOT NULL DEFAULT 0,
      weight REAL NOT NULL DEFAULT 0,
      unit_name TEXT DEFAULT '',
      unit_per TEXT DEFAULT 'M',
      rate REAL NOT NULL DEFAULT 0,
      disc_pct REAL NOT NULL DEFAULT 0,
      disc_amt REAL NOT NULL DEFAULT 0,
      taxable_amt REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 0,
      cgst_rate REAL NOT NULL DEFAULT 0,
      cgst_amt REAL NOT NULL DEFAULT 0,
      sgst_rate REAL NOT NULL DEFAULT 0,
      sgst_amt REAL NOT NULL DEFAULT 0,
      igst_rate REAL NOT NULL DEFAULT 0,
      igst_amt REAL NOT NULL DEFAULT 0,
      total_amt REAL NOT NULL DEFAULT 0,
      lot_no TEXT DEFAULT '',
      taka_no TEXT DEFAULT '',
      remark TEXT DEFAULT ''
    );

    -- 11. Delivery & Purchase Challans (Per-Company, Takawise)
    CREATE TABLE IF NOT EXISTS challans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      ch_type TEXT NOT NULL DEFAULT 'SAL' CHECK(ch_type IN ('SAL','PUR','JOB')),
      ch_no TEXT NOT NULL,
      ch_date TEXT NOT NULL,
      party_id INTEGER NOT NULL REFERENCES parties(id),
      broker_id INTEGER REFERENCES brokers(id),
      transport_name TEXT DEFAULT '',
      lr_no TEXT DEFAULT '',
      vehicle_no TEXT DEFAULT '',
      order_no TEXT DEFAULT '',
      parcel_no TEXT DEFAULT '',
      station TEXT DEFAULT '',
      due_days INTEGER NOT NULL DEFAULT 0,
      party_address TEXT DEFAULT '',
      tot_pcs REAL NOT NULL DEFAULT 0,
      tot_qty REAL NOT NULL DEFAULT 0,
      tot_weight REAL NOT NULL DEFAULT 0,
      est_amt REAL NOT NULL DEFAULT 0,
      billed_inv_no TEXT DEFAULT '',
      billed_inv_id INTEGER,
      remark TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      UNIQUE(company_id, ch_type, ch_no)
    );

    CREATE TABLE IF NOT EXISTS challan_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      challan_id INTEGER NOT NULL REFERENCES challans(id) ON DELETE CASCADE,
      sr_no INTEGER NOT NULL,
      item_id INTEGER NOT NULL REFERENCES items(id),
      item_name TEXT NOT NULL,
      hsn_code TEXT DEFAULT '',
      taka_no TEXT DEFAULT '',
      lot_no TEXT DEFAULT '',
      taka_prod_id INTEGER,
      pcs REAL NOT NULL DEFAULT 0,
      qty REAL NOT NULL DEFAULT 0,
      weight REAL NOT NULL DEFAULT 0,
      unit_per TEXT DEFAULT 'M',
      rate REAL NOT NULL DEFAULT 0,
      amt REAL NOT NULL DEFAULT 0,
      remark TEXT DEFAULT ''
    );

    -- 12. Vouchers (Per-Company: Bank/Cash Receipt/Payment, JV, DB/CR Note)
    CREATE TABLE IF NOT EXISTS vouchers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      v_type TEXT NOT NULL CHECK(v_type IN ('BNKRCT','BNKPMT','CASRCT','CASPMT','JOURNL','DBNOTE','CRNOTE')),
      v_no TEXT NOT NULL,
      serial_no INTEGER NOT NULL DEFAULT 0,
      v_date TEXT NOT NULL,
      dep_date TEXT DEFAULT '',
      pay_mode TEXT DEFAULT 'CHQ',
      pay_type TEXT DEFAULT 'AGAINST BILL',
      chq_bank TEXT DEFAULT '',
      cash_bank_party_id INTEGER REFERENCES parties(id),
      bill_party_id INTEGER REFERENCES parties(id),
      total_amt REAL NOT NULL DEFAULT 0,
      adj_amt REAL NOT NULL DEFAULT 0,
      diff_amt REAL NOT NULL DEFAULT 0,
      excess_amt REAL NOT NULL DEFAULT 0,
      trans_amt REAL NOT NULL DEFAULT 0,
      cheque_no TEXT DEFAULT '',
      cheque_date TEXT DEFAULT '',
      clear_date TEXT DEFAULT '',
      is_cleared INTEGER NOT NULL DEFAULT 1,
      ref_bill_no TEXT DEFAULT '',
      gst_rate REAL NOT NULL DEFAULT 0,
      cgst_amt REAL NOT NULL DEFAULT 0,
      sgst_amt REAL NOT NULL DEFAULT 0,
      igst_amt REAL NOT NULL DEFAULT 0,
      narration TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      UNIQUE(company_id, v_type, v_no)
    );

    CREATE TABLE IF NOT EXISTS voucher_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_id INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
      sr_no INTEGER NOT NULL,
      party_id INTEGER NOT NULL REFERENCES parties(id),
      drcr TEXT NOT NULL CHECK(drcr IN ('D','C')),
      amount REAL NOT NULL,
      cheque_no TEXT DEFAULT '',
      ref_bill_no TEXT DEFAULT '',
      remark TEXT DEFAULT ''
    );

    -- 13. Double-Entry General Ledger (Per-Company)
    CREATE TABLE IF NOT EXISTS acc_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      ref_type TEXT NOT NULL,
      ref_id INTEGER NOT NULL,
      vou_no TEXT NOT NULL,
      vou_date TEXT NOT NULL,
      party_id INTEGER NOT NULL REFERENCES parties(id),
      contra_name TEXT DEFAULT '',
      amount REAL NOT NULL,
      cheque_no TEXT DEFAULT '',
      bill_no TEXT DEFAULT '',
      narration TEXT DEFAULT ''
    );

    -- 14. Bill-to-Bill Adjustments (Per-Company)
    CREATE TABLE IF NOT EXISTS bill_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL DEFAULT 1,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      voucher_id INTEGER REFERENCES vouchers(id) ON DELETE CASCADE,
      adj_date TEXT NOT NULL,
      party_id INTEGER NOT NULL REFERENCES parties(id),
      adj_amt REAL NOT NULL,
      diff_amt REAL NOT NULL DEFAULT 0,
      remark TEXT DEFAULT ''
    );

    -- 15. Textile Production: Beams & Patia (Shared across ALL companies)
    CREATE TABLE IF NOT EXISTS beams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      beam_no TEXT NOT NULL UNIQUE,
      load_date TEXT NOT NULL,
      khata_id INTEGER REFERENCES khatas(id),
      party_id INTEGER REFERENCES parties(id),
      item_id INTEGER REFERENCES items(id),
      loom_no TEXT DEFAULT '',
      ends REAL NOT NULL DEFAULT 0,
      net_weight REAL NOT NULL DEFAULT 0,
      tot_mtr REAL NOT NULL DEFAULT 0,
      rec_mtr REAL NOT NULL DEFAULT 0,
      tot_taka REAL NOT NULL DEFAULT 0,
      rec_taka REAL NOT NULL DEFAULT 0,
      shortage_pct REAL NOT NULL DEFAULT 0,
      bhidan_date TEXT DEFAULT '',
      is_over INTEGER NOT NULL DEFAULT 0,
      remark TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS patia_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_date TEXT NOT NULL,
      karigar_id INTEGER REFERENCES karigars(id),
      loom_no TEXT NOT NULL,
      item_id INTEGER REFERENCES items(id),
      mtr REAL NOT NULL DEFAULT 0,
      bmtr REAL NOT NULL DEFAULT 0,
      rate REAL NOT NULL DEFAULT 0,
      wage_amt REAL NOT NULL DEFAULT 0,
      remark TEXT DEFAULT ''
    );

    -- 16. SHARED TAKA NO-WISE PRODUCTION (Visible in ALL Companies' Challans!)
    CREATE TABLE IF NOT EXISTS taka_production (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      taka_no TEXT NOT NULL,
      prod_date TEXT NOT NULL,
      origin_company_id INTEGER DEFAULT 1,
      khata_id INTEGER REFERENCES khatas(id),
      loom_no TEXT DEFAULT '',
      shift TEXT DEFAULT 'DAY',
      karigar_id INTEGER REFERENCES karigars(id),
      item_id INTEGER REFERENCES items(id),
      item_name TEXT DEFAULT '',
      hsn_code TEXT DEFAULT '',
      lot_no TEXT DEFAULT '',
      beam_no TEXT DEFAULT '',
      meters REAL NOT NULL DEFAULT 0,
      weight REAL NOT NULL DEFAULT 0,
      grade TEXT DEFAULT 'A',
      rate REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK(status IN ('IN_STOCK','DISPATCHED')),
      challan_id INTEGER,
      challan_company_id INTEGER,
      challan_no TEXT DEFAULT '',
      remark TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- 17. SHARED WORKER SHIFT-WISE PRODUCTION (Visible in ALL Companies!)
    CREATE TABLE IF NOT EXISTS worker_production (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prod_date TEXT NOT NULL,
      origin_company_id INTEGER DEFAULT 1,
      shift TEXT NOT NULL DEFAULT 'DAY',
      karigar_id INTEGER REFERENCES karigars(id),
      worker_name TEXT DEFAULT '',
      loom_no TEXT NOT NULL DEFAULT '',
      item_id INTEGER REFERENCES items(id),
      item_name TEXT DEFAULT '',
      meters REAL NOT NULL DEFAULT 0,
      bmtr REAL NOT NULL DEFAULT 0,
      weight REAL NOT NULL DEFAULT 0,
      rate REAL NOT NULL DEFAULT 0,
      wage_amt REAL NOT NULL DEFAULT 0,
      remark TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- 18. WhatsApp Log
    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER DEFAULT 1,
      party_id INTEGER REFERENCES parties(id),
      recipient_type TEXT DEFAULT 'PARTY',
      phone TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      doc_no TEXT DEFAULT '',
      message TEXT NOT NULL,
      pdf_path TEXT DEFAULT '',
      sent_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- 19. Multi-User Login & User-Wise Rights (RBAC)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'OPERATOR' CHECK(role IN ('ADMIN','ACCOUNTANT','OPERATOR','VIEWER','CUSTOM')),
      permissions_json TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    -- 20. Offline / Online Database Sync Audit Log
    CREATE TABLE IF NOT EXISTS sync_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      direction TEXT NOT NULL DEFAULT 'PUSH',
      entity TEXT NOT NULL DEFAULT 'ALL',
      record_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'OK',
      message TEXT DEFAULT '',
      synced_at TEXT DEFAULT (datetime('now','localtime'))
    );
  `);

  // Safe idempotent column migrations for existing DBs
  addColumnIfMissing('company', 'code', "TEXT DEFAULT ''");
  addColumnIfMissing('company', 'owner_name', "TEXT DEFAULT ''");
  addColumnIfMissing('company', 'owner_whatsapp', "TEXT DEFAULT ''");
  addColumnIfMissing('company', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  addColumnIfMissing('book_series', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('invoices', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('challans', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('vouchers', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('acc_ledger', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('bill_adjustments', 'company_id', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('bill_adjustments', 'diff_amt', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('whatsapp_logs', 'company_id', 'INTEGER DEFAULT 1');
  addColumnIfMissing('whatsapp_logs', 'recipient_type', "TEXT DEFAULT 'PARTY'");

  addColumnIfMissing('invoice_items', 'weight', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('invoice_items', 'unit_per', "TEXT DEFAULT 'M'");
  addColumnIfMissing('invoice_items', 'taka_no', "TEXT DEFAULT ''");

  addColumnIfMissing('challan_items', 'lot_no', "TEXT DEFAULT ''");
  addColumnIfMissing('challan_items', 'taka_prod_id', 'INTEGER');
  addColumnIfMissing('challan_items', 'unit_per', "TEXT DEFAULT 'M'");

  // Upgrade UNIQUE constraints on existing tables so multi-company numbering never collides
  ensureMultiCompanyUniqueConstraints();

  // Ensure new columns exist on upgraded tables (in case already created earlier without them)
  addColumnIfMissing('invoices', 'supp_bill_no', "TEXT DEFAULT ''");
  addColumnIfMissing('invoices', 'supp_bill_date', "TEXT DEFAULT ''");
  addColumnIfMissing('invoices', 'challan_id', 'INTEGER');
  addColumnIfMissing('invoices', 'eway_no', "TEXT DEFAULT ''");
  addColumnIfMissing('invoices', 'irn_no', "TEXT DEFAULT ''");
  addColumnIfMissing('invoices', 'remark2', "TEXT DEFAULT ''");
  addColumnIfMissing('challans', 'parcel_no', "TEXT DEFAULT ''");
  addColumnIfMissing('challans', 'station', "TEXT DEFAULT ''");
  addColumnIfMissing('challans', 'due_days', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('challans', 'party_address', "TEXT DEFAULT ''");
  addColumnIfMissing('challans', 'billed_inv_id', 'INTEGER');

  seedDefaults();
}

function seedDefaults() {
  // Seed Indian States
  const stateCount = db.prepare('SELECT COUNT(*) AS c FROM states').get().c;
  if (stateCount === 0) {
    const states = [
      ['01','Jammu & Kashmir'],['02','Himachal Pradesh'],['03','Punjab'],['04','Chandigarh'],
      ['05','Uttarakhand'],['06','Haryana'],['07','Delhi'],['08','Rajasthan'],
      ['09','Uttar Pradesh'],['10','Bihar'],['11','Sikkim'],['12','Arunachal Pradesh'],
      ['13','Nagaland'],['14','Manipur'],['15','Mizoram'],['16','Tripura'],
      ['17','Meghalaya'],['18','Assam'],['19','West Bengal'],['20','Jharkhand'],
      ['21','Odisha'],['22','Chhattisgarh'],['23','Madhya Pradesh'],['24','Gujarat'],
      ['26','Dadra & Nagar Haveli and Daman & Diu'],['27','Maharashtra'],['29','Karnataka'],
      ['30','Goa'],['32','Kerala'],['33','Tamil Nadu'],['34','Puducherry'],
      ['36','Telangana'],['37','Andhra Pradesh']
    ];
    const stmt = db.prepare('INSERT INTO states (code, name) VALUES (?, ?)');
    for (const [c, n] of states) stmt.run(c, n);
  }

  // Seed Default Company
  if (db.prepare('SELECT COUNT(*) AS c FROM company').get().c === 0) {
    db.prepare(`INSERT INTO company (code, name, slogan, address1, city, state_code, state_name, gstin, fy_from, fy_to)
      VALUES ('NEWTECH2627', 'NEWTECH TEXTILES', 'Quality Grey & Yarn Manufacturers', 'Ring Road, Textile Market', 'SURAT', '24', 'Gujarat', '24AAACN1234A1Z5', '2026-04-01', '2027-03-31')`).run();
  } else {
    db.prepare("UPDATE company SET code = 'COMP' || id WHERE code IS NULL OR code = ''").run();
  }

  // Seed GST Slabs
  if (db.prepare('SELECT COUNT(*) AS c FROM gst_slabs').get().c === 0) {
    const slabs = [
      ['GST 0% (Exempt)', 0, 0, 0, 0],
      ['GST 5% (Textiles/Yarn)', 5, 2.5, 2.5, 5],
      ['GST 12% (Apparel/Yarn)', 12, 6, 6, 12],
      ['GST 18% (Job Work/Services)', 18, 9, 9, 18],
      ['GST 28%', 28, 14, 14, 28]
    ];
    const stmt = db.prepare('INSERT INTO gst_slabs (name, rate, cgst_rate, sgst_rate, igst_rate) VALUES (?, ?, ?, ?, ?)');
    for (const s of slabs) stmt.run(...s);
  }

  // Seed Chart of Accounts
  if (db.prepare('SELECT COUNT(*) AS c FROM account_groups').get().c === 0) {
    const groups = [
      [1,'Bank Accounts','D',0,5,''],
      [2,'Bank O/D Accounts','C',0,15,''],
      [3,'Capital Account','C',1,0,''],
      [4,'Cash-In-Hand','D',0,5,''],
      [5,'Current Assets','D',1,0,''],
      [6,'Current Liabilities','C',1,0,''],
      [7,'Duties & Taxes (GST/TDS)','D',0,6,''],
      [8,'Expenses (Direct/Mfr.)','D',0,21,'GROSS EXPENSE'],
      [9,'Expenses (Indirect/Non Opr.)','D',0,21,'NET EXPENSE'],
      [10,'Fixed Assets','D',1,0,''],
      [11,'Income (Direct/Opr.)','C',0,21,'GROSS INCOME'],
      [12,'Income (Indirect/Non Opr.)','C',0,21,'NET INCOME'],
      [13,'Investments','D',1,0,''],
      [14,'Loans & Advances (Asset)','D',0,5,''],
      [15,'Loans (Liability)','C',1,0,''],
      [16,'Pre-Operative Expenses','D',1,0,''],
      [17,'Profit & Loss','D',1,0,''],
      [18,'Provisions / Expenses Payable','C',0,6,''],
      [19,'Purchase','D',0,21,'GROSS INCOME'],
      [20,'Reserves & Surplus','C',0,3,''],
      [21,'Revenue Accounts','C',1,0,'GROSS INCOME'],
      [22,'Sale','C',0,21,'GROSS INCOME'],
      [23,'Secured Loans','C',0,15,''],
      [24,'Securities & Deposits','D',0,5,''],
      [25,'Stock-in-Hand','D',0,5,'GROSS INCOME'],
      [26,'Sundry Creditors','C',0,6,''],
      [27,'Sundry Debtors','D',0,5,''],
      [28,'Suspense Account','C',1,0,''],
      [29,'Unsecured Loans','C',0,15,'']
    ];
    const stmt = db.prepare('INSERT INTO account_groups (id, name, def_type, is_primary, parent_id, gpnp) VALUES (?, ?, ?, ?, ?, ?)');
    for (const g of groups) stmt.run(...g);
  }

  // Seed System Ledger Accounts
  if (db.prepare('SELECT COUNT(*) AS c FROM parties').get().c === 0) {
    const sysParties = [
      ['Cash Account', 4, '24', 'Gujarat', 'Unregistered'],
      ['GST Sales A/c', 22, '24', 'Gujarat', 'Regular'],
      ['GST Purchase A/c', 19, '24', 'Gujarat', 'Regular'],
      ['CGST Output / Input A/c', 7, '24', 'Gujarat', 'Regular'],
      ['SGST Output / Input A/c', 7, '24', 'Gujarat', 'Regular'],
      ['IGST Output / Input A/c', 7, '24', 'Gujarat', 'Regular'],
      ['Round Off A/c', 9, '24', 'Gujarat', 'Unregistered'],
      ['Freight & Cartage A/c', 8, '24', 'Gujarat', 'Unregistered'],
      ['Discount A/c', 9, '24', 'Gujarat', 'Unregistered'],
      ['HDFC Bank Ltd', 1, '24', 'Gujarat', 'Regular']
    ];
    const stmt = db.prepare('INSERT INTO parties (name, group_id, state_code, state_name, registration_type) VALUES (?, ?, ?, ?, ?)');
    for (const p of sysParties) stmt.run(...p);
  }

  // Seed Units & Categories
  if (db.prepare('SELECT COUNT(*) AS c FROM units').get().c === 0) {
    for (const u of ['KGS.', 'MTR.', 'LTR.', 'PCS.', 'BOX']) {
      db.prepare('INSERT INTO units (name) VALUES (?)').run(u);
    }
  }
  if (db.prepare('SELECT COUNT(*) AS c FROM categories').get().c === 0) {
    for (const [n, s] of [['FINISHED GOODS','FIN'],['SEMI FINISHED GOODS','SEMI'],['RAW MATERIAL','RAW']]) {
      db.prepare('INSERT INTO categories (name, short_name) VALUES (?, ?)').run(n, s);
    }
  }

  // Seed Book Series for Company 1
  if (db.prepare('SELECT COUNT(*) AS c FROM book_series').get().c === 0) {
    const books = [
      [1, 'SAL1', 'Tax Invoice (GST)', 'SAL', 'INV/', '/26-27', 4, 1, 1],
      [1, 'RETSAL1', 'Sales Return / Credit Note', 'RETSAL', 'SR/', '', 4, 1, 1],
      [1, 'PUR1', 'Purchase Bill (GST)', 'PUR', 'PUR/', '', 4, 1, 1],
      [1, 'RETPUR1', 'Purchase Return / Debit Note', 'RETPUR', 'PR/', '', 4, 1, 1],
      [1, 'CHLN1', 'Sales Delivery Challan', 'CHLN', 'CH/', '', 4, 1, 0],
      [1, 'PCHLN1', 'Purchase Challan', 'PCHLN', 'PCH/', '', 4, 1, 0]
    ];
    const stmt = db.prepare('INSERT INTO book_series (company_id, book_code, book_name, module, prefix, suffix, pad_length, next_no, is_gst) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const b of books) stmt.run(...b);
  } else {
    // Ensure PCHLN book exists for company 1
    db.prepare(`INSERT OR IGNORE INTO book_series (company_id, book_code, book_name, module, prefix, suffix, pad_length, next_no, is_gst)
      VALUES (1, 'PCHLN1', 'Purchase Challan', 'PCHLN', 'PCH/', '', 4, 1, 0)`).run();
  }

  // Seed Customizable Settings
  const defaultSettings = [
    ['theme_skin', 'metallic', 'appearance', 'Classic Skin Theme'],
    ['font_size', '12', 'appearance', 'Grid & Form Font Size (px)'],
    ['show_toolbar', '1', 'appearance', 'Show Quick Icon Toolbar'],
    ['gst_auto_split', '1', 'gst', 'Auto-Split CGST+SGST vs IGST by State'],
    ['gst_round_off', '1', 'gst', 'Auto Round Off Invoice Total to Nearest Rupee'],
    ['gst_enforce_hsn', '1', 'gst', 'Require HSN Code on GST Invoices'],
    ['gst_default_rate', '5', 'gst', 'Default GST % on New Items'],
    ['pdf_paper_size', 'A4', 'print', 'Default PDF Paper Size (A4 / A5)'],
    ['pdf_show_bank', '1', 'print', 'Show Bank Details on Invoice PDF'],
    ['pdf_show_hsn_summary', '1', 'print', 'Show HSN Tax Summary Table on Invoice PDF'],
    ['wa_country_code', '91', 'whatsapp', 'Default WhatsApp Country Code'],
    ['owner_whatsapp', '', 'whatsapp', 'Owner WhatsApp Number (10 digits)'],
    ['wa_bill_template', 'Namaste *{party}*,\nPlease find attached *GST Invoice No: {doc_no}* dated *{date}* for *Rs. {amount}*.\n\nRegards,\n{company}', 'whatsapp', 'Bill WhatsApp Message Template'],
    ['wa_challan_template', 'Namaste *{party}*,\nPlease find attached *Delivery Challan No: {doc_no}* dated *{date}* (Qty: {qty} Mtr, Pcs: {pcs}).\n\nRegards,\n{company}', 'whatsapp', 'Challan WhatsApp Message Template'],
    ['wa_receipt_template', 'Namaste *{party}*,\nWe have received payment of *Rs. {amount}* vide *{doc_no}* dated *{date}* ({mode}).\n\nThank you,\n{company}', 'whatsapp', 'Receipt WhatsApp Message Template'],
    ['wa_payment_template', 'Namaste *{party}*,\nWe have released payment of *Rs. {amount}* vide *{doc_no}* dated *{date}* ({mode}).\n\nRegards,\n{company}', 'whatsapp', 'Payment WhatsApp Message Template'],
    ['wa_outstanding_template', 'Namaste *{party}*,\nPayment Reminder: Your total outstanding balance is *Rs. {amount}*.\nPlease arrange payment at the earliest.\n\nRegards,\n{company}', 'whatsapp', 'Outstanding Reminder Template'],
    ['module_textile_prod', '1', 'modules', 'Enable Textile Modules (Taka, Worker, Beam, Patia)'],
    ['default_interest_pct', '18', 'accounts', 'Default Overdue Interest % p.a.'],
    // Database / Offline / Online Sync
    ['db_engine_mode', 'SQLITE_LOCAL', 'database', 'Database Engine Mode (SQLITE_LOCAL / MS_ACCESS_BRIDGE / OFFLINE_FIRST)'],
    ['db_location', './data/newtech_gst.db', 'database', 'Local Database File Path (SQLite / MS Access .accdb/.mdb)'],
    ['sync_enabled', '1', 'database', 'Auto Sync When Online'],
    ['sync_server_url', '', 'database', 'Online Sync Server URL (optional remote endpoint)'],
    ['sync_auto_minutes', '5', 'database', 'Auto Sync Interval (Minutes)'],
    ['last_sync_at', '', 'database', 'Last Successful Sync Timestamp'],
    // Gemini AI Model Selection
    ['gemini_model', 'gemini-helium', 'ai', 'Gemini Scanner Model'],
    ['gemini_thinking_level', 'low', 'ai', 'AI Thinking Level (minimal/low/medium/high)'],
    // Auto-Capitalization & Formatting
    ['auto_cap_mode', 'SMART_INDIAN', 'formatting', 'Auto Capitalization (SMART_INDIAN / TITLE_CASE / UPPER_CASE / OFF)'],
    ['decimal_qty', '2', 'formatting', 'Meter / Qty Decimal Places'],
    ['decimal_wt', '3', 'formatting', 'Weight Decimal Places'],
    // Window & Office UX Customization
    ['mdi_default_mode', 'CASCADE', 'ui', 'Default Window Mode (CASCADE / MAXIMIZED)'],
    ['mdi_allow_multi_instance', '1', 'ui', 'Allow Multiple Copies of Same Window (Shift+Click)'],
    ['table_density', 'normal', 'ui', 'Table Density (compact / normal / spacious)'],
    ['font_family', 'Tahoma', 'ui', 'Application Font Family'],
    ['confirm_before_delete', '1', 'ui', 'Confirm Before Delete'],
    ['show_dashboard_chart', '1', 'ui', 'Show Sales Chart on Dashboard'],
    ['enable_table_sort', '1', 'ui', 'Enable Click-Header Ascending/Descending Sorting'],
    // Report & Print Customization
    ['default_print_format', 'A4', 'print', 'Default Report Print Format (A4 / LANDSCAPE / A5)'],
    ['default_report_range', 'FY', 'reports', 'Default Report Date Range (FY / MONTH / TODAY)'],
    ['challan_show_rate', '1', 'print', 'Show Rate & Amount on Challan Print'],
    ['challan_show_lot', '1', 'print', 'Show Lot Column on Challan Print'],
    ['report_show_company_col', '1', 'reports', 'Show Company Column in Multi-Company Reports'],
    ['report_auto_load', '1', 'reports', 'Auto-Load Report Data When Opening'],
    // Menu Visibility Customization
    ['menu_show_production', '1', 'menus', 'Show Production Menus'],
    ['menu_show_sales', '1', 'menus', 'Show Sales Menus'],
    ['menu_show_purchase', '1', 'menus', 'Show Purchase Menus'],
    ['menu_show_accounts', '1', 'menus', 'Show Bank/Cash/JV Menus'],
    ['menu_show_gst', '1', 'menus', 'Show GST Report Menu'],
    ['menu_show_reports', '1', 'menus', 'Show Business Reports Menu'],
    ['menu_show_scanner', '1', 'menus', 'Show AI Scan Button (F8)']
  ];
  const setStmt = db.prepare('INSERT OR IGNORE INTO app_settings (key, value, category, label) VALUES (?, ?, ?, ?)');
  for (const s of defaultSettings) setStmt.run(...s);
}

function ensureCompanyBooks(companyId, codePrefix) {
  const safe = String(codePrefix || `C${companyId}`).replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8) || `C${companyId}`;
  const defs = [
    [`${safe}_SAL`, 'Tax Invoice (GST)', 'SAL', 'INV/', '/26-27', 4, 1, 1],
    [`${safe}_RSAL`, 'Sales Return / Credit Note', 'RETSAL', 'SR/', '', 4, 1, 1],
    [`${safe}_PUR`, 'Purchase Bill (GST)', 'PUR', 'PUR/', '', 4, 1, 1],
    [`${safe}_RPUR`, 'Purchase Return / Debit Note', 'RETPUR', 'PR/', '', 4, 1, 1],
    [`${safe}_CHLN`, 'Sales Delivery Challan', 'CHLN', 'CH/', '', 4, 1, 0],
    [`${safe}_PCHLN`, 'Purchase Challan', 'PCHLN', 'PCH/', '', 4, 1, 0]
  ];
  const stmt = db.prepare(`INSERT OR IGNORE INTO book_series (company_id, book_code, book_name, module, prefix, suffix, pad_length, next_no, is_gst)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const d of defs) stmt.run(companyId, ...d);
}

initSchema();

module.exports = { db, DATA_DIR, PDF_DIR, BACKUP_DIR, DB_PATH, ensureCompanyBooks };
