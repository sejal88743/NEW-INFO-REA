const fs = require('node:fs');
const path = require('node:path');

const DB_EXTENSIONS = new Set(['.accdb', '.mdb', '.db', '.sqlite', '.sqlite3']);

const ACCESS_TABLES = [
  {
    name: 'Companies',
    sql: 'SELECT id, code, name, slogan, gstin, pan, state_code, state_name, address1, city, pincode, phone, owner_name, owner_whatsapp, fy_from, fy_to FROM company',
    cols: [
      ['id', 'LONG'], ['code', 'TEXT(60)'], ['name', 'TEXT(255)'], ['slogan', 'TEXT(255)'],
      ['gstin', 'TEXT(30)'], ['pan', 'TEXT(20)'], ['state_code', 'TEXT(10)'], ['state_name', 'TEXT(80)'],
      ['address1', 'MEMO'], ['city', 'TEXT(100)'], ['pincode', 'TEXT(20)'], ['phone', 'TEXT(60)'],
      ['owner_name', 'TEXT(120)'], ['owner_whatsapp', 'TEXT(30)'], ['fy_from', 'TEXT(20)'], ['fy_to', 'TEXT(20)']
    ]
  },
  {
    name: 'Parties',
    sql: 'SELECT id, name, group_id, gstin, pan, state_code, state_name, registration_type, address1, city, pincode, contact_person, phone, mobile, whatsapp_no, email, broker_id, credit_days, credit_limit, opening_bal, opening_drcr, is_active FROM parties',
    cols: [
      ['id', 'LONG'], ['name', 'TEXT(255)'], ['group_id', 'LONG'], ['gstin', 'TEXT(30)'],
      ['pan', 'TEXT(20)'], ['state_code', 'TEXT(10)'], ['state_name', 'TEXT(80)'], ['registration_type', 'TEXT(40)'],
      ['address1', 'MEMO'], ['city', 'TEXT(100)'], ['pincode', 'TEXT(20)'], ['contact_person', 'TEXT(120)'],
      ['phone', 'TEXT(60)'], ['mobile', 'TEXT(30)'], ['whatsapp_no', 'TEXT(30)'], ['email', 'TEXT(120)'],
      ['broker_id', 'LONG'], ['credit_days', 'LONG'], ['credit_limit', 'DOUBLE'], ['opening_bal', 'DOUBLE'],
      ['opening_drcr', 'TEXT(10)'], ['is_active', 'LONG']
    ]
  },
  {
    name: 'Brokers',
    sql: 'SELECT id, name, phone, address, commission_pct, remark FROM brokers',
    cols: [
      ['id', 'LONG'], ['name', 'TEXT(200)'], ['phone', 'TEXT(40)'],
      ['address', 'MEMO'], ['commission_pct', 'DOUBLE'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'Items',
    sql: 'SELECT id, code, name, hsn_code, gst_rate, sale_rate, purchase_rate, mrp, net_weight, opening_qty, reorder_level, is_active, remark FROM items',
    cols: [
      ['id', 'LONG'], ['code', 'TEXT(60)'], ['name', 'TEXT(255)'], ['hsn_code', 'TEXT(30)'],
      ['gst_rate', 'DOUBLE'], ['sale_rate', 'DOUBLE'], ['purchase_rate', 'DOUBLE'], ['mrp', 'DOUBLE'],
      ['net_weight', 'DOUBLE'], ['opening_qty', 'DOUBLE'], ['reorder_level', 'DOUBLE'],
      ['is_active', 'LONG'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'Invoices',
    sql: 'SELECT id, company_id, doc_type, book_code, inv_no, inv_date, supp_bill_no, party_id, broker_id, challan_no, lr_no, vehicle_no, transport_name, credit_days, due_date, tot_pcs, tot_qty, tot_weight, gross_amt, discount_amt, freight_amt, taxable_amt, cgst_amt, sgst_amt, igst_amt, round_off, net_amt, paid_amt, is_paid, remark FROM invoices',
    cols: [
      ['id', 'LONG'], ['company_id', 'LONG'], ['doc_type', 'TEXT(20)'], ['book_code', 'TEXT(40)'],
      ['inv_no', 'TEXT(60)'], ['inv_date', 'TEXT(20)'], ['supp_bill_no', 'TEXT(60)'], ['party_id', 'LONG'],
      ['broker_id', 'LONG'], ['challan_no', 'TEXT(60)'], ['lr_no', 'TEXT(60)'], ['vehicle_no', 'TEXT(40)'],
      ['transport_name', 'TEXT(120)'], ['credit_days', 'LONG'], ['due_date', 'TEXT(20)'],
      ['tot_pcs', 'DOUBLE'], ['tot_qty', 'DOUBLE'], ['tot_weight', 'DOUBLE'], ['gross_amt', 'DOUBLE'],
      ['discount_amt', 'DOUBLE'], ['freight_amt', 'DOUBLE'], ['taxable_amt', 'DOUBLE'],
      ['cgst_amt', 'DOUBLE'], ['sgst_amt', 'DOUBLE'], ['igst_amt', 'DOUBLE'], ['round_off', 'DOUBLE'],
      ['net_amt', 'DOUBLE'], ['paid_amt', 'DOUBLE'], ['is_paid', 'LONG'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'InvoiceItems',
    sql: 'SELECT id, invoice_id, sr_no, item_id, item_name, hsn_code, pcs, qty, weight, unit_per, unit_name, rate, disc_pct, taxable_amt, gst_rate, cgst_amt, sgst_amt, igst_amt, total_amt, lot_no, taka_no FROM invoice_items',
    cols: [
      ['id', 'LONG'], ['invoice_id', 'LONG'], ['sr_no', 'LONG'], ['item_id', 'LONG'],
      ['item_name', 'TEXT(255)'], ['hsn_code', 'TEXT(30)'], ['pcs', 'DOUBLE'], ['qty', 'DOUBLE'],
      ['weight', 'DOUBLE'], ['unit_per', 'TEXT(10)'], ['unit_name', 'TEXT(30)'], ['rate', 'DOUBLE'],
      ['disc_pct', 'DOUBLE'], ['taxable_amt', 'DOUBLE'], ['gst_rate', 'DOUBLE'],
      ['cgst_amt', 'DOUBLE'], ['sgst_amt', 'DOUBLE'], ['igst_amt', 'DOUBLE'], ['total_amt', 'DOUBLE'],
      ['lot_no', 'TEXT(60)'], ['taka_no', 'TEXT(60)']
    ]
  },
  {
    name: 'Challans',
    sql: 'SELECT id, company_id, ch_type, ch_no, ch_date, party_id, broker_id, transport_name, lr_no, parcel_no, station, due_days, tot_pcs, tot_qty, tot_weight, est_amt, billed_inv_no, billed_inv_id, remark FROM challans',
    cols: [
      ['id', 'LONG'], ['company_id', 'LONG'], ['ch_type', 'TEXT(20)'], ['ch_no', 'TEXT(60)'],
      ['ch_date', 'TEXT(20)'], ['party_id', 'LONG'], ['broker_id', 'LONG'], ['transport_name', 'TEXT(120)'],
      ['lr_no', 'TEXT(60)'], ['parcel_no', 'TEXT(60)'], ['station', 'TEXT(100)'], ['due_days', 'LONG'],
      ['tot_pcs', 'DOUBLE'], ['tot_qty', 'DOUBLE'], ['tot_weight', 'DOUBLE'], ['est_amt', 'DOUBLE'],
      ['billed_inv_no', 'TEXT(60)'], ['billed_inv_id', 'LONG'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'ChallanItems',
    sql: 'SELECT id, challan_id, sr_no, item_id, item_name, hsn_code, taka_no, lot_no, pcs, qty, weight, unit_per, rate, amt, remark FROM challan_items',
    cols: [
      ['id', 'LONG'], ['challan_id', 'LONG'], ['sr_no', 'LONG'], ['item_id', 'LONG'],
      ['item_name', 'TEXT(255)'], ['hsn_code', 'TEXT(30)'], ['taka_no', 'TEXT(60)'], ['lot_no', 'TEXT(60)'],
      ['pcs', 'DOUBLE'], ['qty', 'DOUBLE'], ['weight', 'DOUBLE'], ['unit_per', 'TEXT(10)'],
      ['rate', 'DOUBLE'], ['amt', 'DOUBLE'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'Vouchers',
    sql: 'SELECT id, company_id, v_type, v_no, v_date, dep_date, pay_mode, pay_type, chq_bank, cash_bank_party_id, bill_party_id, total_amt, adj_amt, diff_amt, cheque_no, ref_bill_no, narration FROM vouchers',
    cols: [
      ['id', 'LONG'], ['company_id', 'LONG'], ['v_type', 'TEXT(20)'], ['v_no', 'TEXT(60)'],
      ['v_date', 'TEXT(20)'], ['dep_date', 'TEXT(20)'], ['pay_mode', 'TEXT(20)'], ['pay_type', 'TEXT(30)'],
      ['chq_bank', 'TEXT(120)'], ['cash_bank_party_id', 'LONG'], ['bill_party_id', 'LONG'],
      ['total_amt', 'DOUBLE'], ['adj_amt', 'DOUBLE'], ['diff_amt', 'DOUBLE'],
      ['cheque_no', 'TEXT(60)'], ['ref_bill_no', 'TEXT(60)'], ['narration', 'MEMO']
    ]
  },
  {
    name: 'TakaProduction',
    sql: 'SELECT id, taka_no, prod_date, origin_company_id, loom_no, shift, karigar_id, item_id, item_name, hsn_code, lot_no, beam_no, meters, weight, grade, rate, status, challan_no, remark FROM taka_production',
    cols: [
      ['id', 'LONG'], ['taka_no', 'TEXT(60)'], ['prod_date', 'TEXT(20)'], ['origin_company_id', 'LONG'],
      ['loom_no', 'TEXT(40)'], ['shift', 'TEXT(20)'], ['karigar_id', 'LONG'], ['item_id', 'LONG'],
      ['item_name', 'TEXT(255)'], ['hsn_code', 'TEXT(30)'], ['lot_no', 'TEXT(60)'], ['beam_no', 'TEXT(60)'],
      ['meters', 'DOUBLE'], ['weight', 'DOUBLE'], ['grade', 'TEXT(30)'], ['rate', 'DOUBLE'],
      ['status', 'TEXT(30)'], ['challan_no', 'TEXT(60)'], ['remark', 'MEMO']
    ]
  },
  {
    name: 'WorkerProduction',
    sql: 'SELECT id, prod_date, origin_company_id, shift, karigar_id, worker_name, loom_no, item_id, item_name, meters, bmtr, weight, rate, wage_amt, remark FROM worker_production',
    cols: [
      ['id', 'LONG'], ['prod_date', 'TEXT(20)'], ['origin_company_id', 'LONG'], ['shift', 'TEXT(20)'],
      ['karigar_id', 'LONG'], ['worker_name', 'TEXT(120)'], ['loom_no', 'TEXT(40)'], ['item_id', 'LONG'],
      ['item_name', 'TEXT(255)'], ['meters', 'DOUBLE'], ['bmtr', 'DOUBLE'], ['weight', 'DOUBLE'],
      ['rate', 'DOUBLE'], ['wage_amt', 'DOUBLE'], ['remark', 'MEMO']
    ]
  }
];

function sanitizeBaseName(rawName) {
  const base = String(rawName || 'newtech_gst')
    .replace(/\.[^.]+$/, '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  return base || 'newtech_gst';
}

function parseLocationInput(rawInput) {
  const cleaned = String(rawInput || '').trim();
  const isWinDrive = /^[A-Za-z]:[\\/]/.test(cleaned);
  let folderPart = cleaned;
  let fileName = '';
  const ext = path.extname(cleaned.replace(/\\/g, '/')).toLowerCase();
  if (DB_EXTENSIONS.has(ext)) {
    const norm = cleaned.replace(/\\/g, '/');
    const idx = norm.lastIndexOf('/');
    folderPart = idx >= 0 ? cleaned.slice(0, idx) : '';
    fileName = idx >= 0 ? cleaned.slice(idx + 1) : cleaned;
  }
  const baseName = sanitizeBaseName(fileName || 'newtech_gst');
  const preferredExt = (ext === '.mdb') ? '.mdb' : '.accdb';
  return { raw: cleaned, isWinDrive, folderPart: folderPart || (isWinDrive ? cleaned : './data'), fileName, baseName, preferredExt };
}

function resolveSafeServerFolder(rawInput, dataDir) {
  const parsed = parseLocationInput(rawInput);
  const wsRoot = path.join(dataDir, 'workspaces');
  fs.mkdirSync(wsRoot, { recursive: true });

  // Native Windows desktop server: allow real Windows drive/folder paths (block OS system dirs)
  if (process.platform === 'win32' && parsed.isWinDrive) {
    const targetDir = path.resolve(parsed.folderPart);
    const low = targetDir.toLowerCase();
    const blocked = ['c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\system volume information'];
    if (blocked.some(b => low === b || low.startsWith(b + '\\'))) {
      throw new Error('System folder is protected. Choose a data folder like D:\\NEWTECH\\Data.');
    }
    return {
      mode: 'WINDOWS_LOCAL',
      canWriteDirect: true,
      targetDir,
      displayPath: targetDir,
      baseName: parsed.baseName,
      preferredExt: parsed.preferredExt
    };
  }

  // Cloud / Linux container: map folder safely inside DATA_DIR/workspaces/<slug>
  const slug = parsed.folderPart
    .replace(/^[A-Za-z]:[\\/]?/, '')
    .replace(/^\.\/?data\/?/i, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'default_office';
  const targetDir = path.resolve(wsRoot, slug);
  if (!targetDir.startsWith(path.resolve(wsRoot) + path.sep)) {
    throw new Error('Invalid folder path.');
  }
  return {
    mode: parsed.isWinDrive ? 'CLIENT_DRIVE_PATH' : 'SERVER_WORKSPACE',
    canWriteDirect: !parsed.isWinDrive,
    targetDir,
    displayPath: parsed.isWinDrive ? parsed.folderPart : `data/workspaces/${slug}`,
    slug,
    baseName: parsed.baseName,
    preferredExt: parsed.preferredExt
  };
}

function scanFolderFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const ext = path.extname(e.name).toLowerCase();
    if (!DB_EXTENSIONS.has(ext)) continue;
    const fp = path.join(dir, e.name);
    const st = fs.statSync(fp);
    files.push({
      name: e.name,
      ext,
      kind: (ext === '.accdb' || ext === '.mdb') ? 'MS_ACCESS' : 'SQLITE',
      size_bytes: st.size,
      modified_at: st.mtime.toISOString()
    });
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  return files;
}

function buildAccessXml(db, xmlEsc) {
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n`;
  for (const t of ACCESS_TABLES) {
    const rows = db.prepare(t.sql).all();
    xml += `<Worksheet ss:Name="${xmlEsc(t.name)}"><Table>\n`;
    const cols = t.cols.map(c => c[0]);
    xml += `<Row>${cols.map(c => `<Cell><Data ss:Type="String">${xmlEsc(c)}</Data></Cell>`).join('')}</Row>\n`;
    for (const r of rows) {
      xml += `<Row>${cols.map(c => {
        const v = r[c];
        const tp = typeof v === 'number' && Number.isFinite(v) ? 'Number' : 'String';
        return `<Cell><Data ss:Type="${tp}">${xmlEsc(v ?? '')}</Data></Cell>`;
      }).join('')}</Row>\n`;
    }
    xml += `</Table></Worksheet>\n`;
  }
  xml += `</Workbook>`;
  return xml;
}

function buildAccessSql() {
  const lines = ['-- NEWTECH GST ERP - MS Access Compatible Schema', ''];
  for (const t of ACCESS_TABLES) {
    const cols = t.cols.map(([c, tp]) => `  [${c}] ${tp}`);
    lines.push(`CREATE TABLE [${t.name}] (\n${cols.join(',\n')}\n);`, '');
  }
  return lines.join('\r\n');
}

function buildAccessManifest(db) {
  const tables = {};
  for (const t of ACCESS_TABLES) {
    tables[t.name] = {
      columns: t.cols.map(([name, type]) => ({ name, type })),
      rows: db.prepare(t.sql).all()
    };
  }
  return {
    app: 'NEWTECH_GST_ERP',
    generated_at: new Date().toISOString(),
    table_count: ACCESS_TABLES.length,
    tables
  };
}

// Zero-injection Windows VBScript: uses its own folder & strictly sanitized baseName
function buildAccessVbs(rawBaseName = 'newtech_gst', rawExt = '.accdb') {
  const baseName = sanitizeBaseName(rawBaseName);
  const wantMdb = String(rawExt).toLowerCase() === '.mdb';
  const createTableLines = ACCESS_TABLES.map(t => {
    const cols = t.cols.map(([c, tp]) => `[${c}] ${tp}`).join(', ');
    return `  EnsureTable conn, "${t.name}", "CREATE TABLE [${t.name}] (${cols})"`;
  }).join('\r\n');

  return `' ============================================================================
' NEWTECH GST ERP - Auto-Create / Link Native MS Access Database
' Drop this script inside any drive/folder (e.g. D:\\NEWTECH\\Data\\) and run.
' If database already exists -> links it safely (no data overwritten).
' If not found -> creates native MS Access DB & imports newtech_gst_data.xml.
' ============================================================================
Option Explicit

Dim fso, folderPath, accdbPath, mdbPath, xmlPath, linkJsonPath
Dim dbPath, providerUsed, statusMode, cat, conn

Set fso = CreateObject("Scripting.FileSystemObject")
folderPath = fso.GetParentFolderName(WScript.ScriptFullName)
accdbPath = folderPath & "\\${baseName}.accdb"
mdbPath = folderPath & "\\${baseName}.mdb"
xmlPath = folderPath & "\\newtech_gst_data.xml"
linkJsonPath = folderPath & "\\db_link.json"

statusMode = "created_new"
dbPath = ""
providerUsed = ""

If ${wantMdb ? 'fso.FileExists(mdbPath)' : 'fso.FileExists(accdbPath)'} Then
  dbPath = ${wantMdb ? 'mdbPath' : 'accdbPath'}
  statusMode = "linked_existing"
ElseIf ${wantMdb ? 'fso.FileExists(accdbPath)' : 'fso.FileExists(mdbPath)'} Then
  dbPath = ${wantMdb ? 'accdbPath' : 'mdbPath'}
  statusMode = "linked_existing"
Else
  ' Create brand-new native MS Access database
  Set cat = CreateObject("ADOX.Catalog")
  On Error Resume Next
  ${wantMdb ? '' : `cat.Create "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" & accdbPath & ";"
  If Err.Number = 0 Then
    dbPath = accdbPath
    providerUsed = "Microsoft.ACE.OLEDB.12.0"
  Else
    Err.Clear
    cat.Create "Provider=Microsoft.ACE.OLEDB.16.0;Data Source=" & accdbPath & ";"
    If Err.Number = 0 Then
      dbPath = accdbPath
      providerUsed = "Microsoft.ACE.OLEDB.16.0"
    Else
      Err.Clear
    End If
  End If`}
  If dbPath = "" Then
    cat.Create "Provider=Microsoft.Jet.OLEDB.4.0;Data Source=" & mdbPath & ";"
    If Err.Number = 0 Then
      dbPath = mdbPath
      providerUsed = "Microsoft.Jet.OLEDB.4.0"
    Else
      WScript.Echo "ERROR: Could not create MS Access DB. Install Microsoft Access Database Engine (ACE OLEDB 12.0/16.0) on this PC."
      WScript.Echo "Details: " & Err.Description
      WScript.Quit 1
    End If
  End If
  On Error GoTo 0
End If

' Open connection with best available provider
Set conn = CreateObject("ADODB.Connection")
If providerUsed = "" Then
  If LCase(fso.GetExtensionName(dbPath)) = "mdb" Then
    providerUsed = "Microsoft.Jet.OLEDB.4.0"
  Else
    On Error Resume Next
    conn.Open "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" & dbPath & ";"
    If Err.Number = 0 Then
      providerUsed = "Microsoft.ACE.OLEDB.12.0"
    Else
      Err.Clear
      providerUsed = "Microsoft.ACE.OLEDB.16.0"
    End If
    On Error GoTo 0
  End If
End If
If conn.State = 0 Then
  conn.Open "Provider=" & providerUsed & ";Data Source=" & dbPath & ";"
End If

' Ensure all NEWTECH GST ERP tables exist
${createTableLines}

' Import live app data from newtech_gst_data.xml when creating a fresh DB (or empty table)
Dim importedRows
importedRows = 0
If fso.FileExists(xmlPath) And statusMode = "created_new" Then
  importedRows = ImportXmlWorkbook(conn, xmlPath)
End If

conn.Close
WriteLinkJson linkJsonPath, fso.GetFileName(dbPath), statusMode, providerUsed, importedRows

WScript.Echo "========================================="
WScript.Echo "NEWTECH GST ERP - MS Access DB Ready!"
WScript.Echo "Database : " & dbPath
WScript.Echo "Mode     : " & statusMode
WScript.Echo "Provider : " & providerUsed
WScript.Echo "Imported : " & importedRows & " rows"
WScript.Echo "Link File: " & linkJsonPath
WScript.Echo "========================================="

Sub EnsureTable(c, tblName, createSql)
  On Error Resume Next
  c.Execute createSql
  Err.Clear
  On Error GoTo 0
End Sub

Function SqlVal(val, dataType)
  If IsNull(val) Or val = "" Then
    If dataType = "Number" Then
      SqlVal = "0"
    Else
      SqlVal = "''"
    End If
  ElseIf dataType = "Number" And IsNumeric(val) Then
    SqlVal = CStr(val)
  Else
    SqlVal = "'" & Replace(CStr(val), "'", "''") & "'"
  End If
End Function

Function ImportXmlWorkbook(c, filePath)
  Dim xmlDoc, wsList, ws, tName, rows, rIdx, hCells, dCells, i, cols, vals, sql, total
  total = 0
  On Error Resume Next
  Set xmlDoc = CreateObject("MSXML2.DOMDocument.6.0")
  If Err.Number <> 0 Then
    Err.Clear
    Set xmlDoc = CreateObject("MSXML2.DOMDocument")
  End If
  On Error GoTo 0
  xmlDoc.async = False
  xmlDoc.setProperty "SelectionNamespaces", "xmlns:ss='urn:schemas-microsoft-com:office:spreadsheet'"
  If Not xmlDoc.Load(filePath) Then
    ImportXmlWorkbook = 0
    Exit Function
  End If
  Set wsList = xmlDoc.selectNodes("//ss:Worksheet")
  For Each ws In wsList
    tName = ws.getAttribute("ss:Name")
    Set rows = ws.selectNodes("ss:Table/ss:Row")
    If rows.length > 1 Then
      Set hCells = rows(0).selectNodes("ss:Cell/ss:Data")
      cols = ""
      For i = 0 To hCells.length - 1
        If i > 0 Then cols = cols & ","
        cols = cols & "[" & hCells(i).text & "]"
      Next
      For rIdx = 1 To rows.length - 1
        Set dCells = rows(rIdx).selectNodes("ss:Cell/ss:Data")
        vals = ""
        For i = 0 To dCells.length - 1
          If i > 0 Then vals = vals & ","
          vals = vals & SqlVal(dCells(i).text, dCells(i).getAttribute("ss:Type"))
        Next
        sql = "INSERT INTO [" & tName & "] (" & cols & ") VALUES (" & vals & ")"
        On Error Resume Next
        c.Execute sql
        If Err.Number = 0 Then total = total + 1
        Err.Clear
        On Error GoTo 0
      Next
    End If
  Next
  ImportXmlWorkbook = total
End Function

Sub WriteLinkJson(outPath, dbFile, mode, prov, impCount)
  Dim ts, stamp
  stamp = Year(Now) & "-" & Right("0" & Month(Now), 2) & "-" & Right("0" & Day(Now), 2) & "T" & Right("0" & Hour(Now), 2) & ":" & Right("0" & Minute(Now), 2) & ":" & Right("0" & Second(Now), 2)
  Set ts = fso.CreateTextFile(outPath, True, False)
  ts.WriteLine "{"
  ts.WriteLine "  ""app"": ""NEWTECH_GST_ERP"","
  ts.WriteLine "  ""linked_db"": """ & dbFile & ""","
  ts.WriteLine "  ""status"": """ & mode & ""","
  ts.WriteLine "  ""provider"": """ & prov & ""","
  ts.WriteLine "  ""imported_rows"": " & impCount & ","
  ts.WriteLine "  ""updated_at"": """ & stamp & """"
  ts.WriteLine "}"
  ts.Close
End Sub
`;
}

function buildAccessBat() {
  return [
    '@echo off',
    'title NEWTECH GST ERP - MS Access Database Linker',
    'cd /d "%~dp0"',
    'echo Checking for existing MS Access database in:',
    'echo   %cd%',
    'echo.',
    'cscript //nologo "%~dp0Create_Or_Link_MSAccess.vbs"',
    'echo.',
    'pause',
    ''
  ].join('\r\n');
}

function writeAccessKitToFolder(targetDir, db, dbPath, xmlEsc, baseName, preferredExt) {
  fs.mkdirSync(targetDir, { recursive: true });
  const safeBase = sanitizeBaseName(baseName);
  const xmlPath = path.join(targetDir, 'newtech_gst_data.xml');
  const sqlPath = path.join(targetDir, 'newtech_schema_access.sql');
  const vbsPath = path.join(targetDir, 'Create_Or_Link_MSAccess.vbs');
  const batPath = path.join(targetDir, 'Create_Or_Link_MSAccess.bat');
  const snapPath = path.join(targetDir, `${safeBase}.db`);
  const linkPath = path.join(targetDir, 'db_link.json');

  const existedSnap = fs.existsSync(snapPath);
  if (!existedSnap && fs.existsSync(dbPath)) {
    fs.copyFileSync(dbPath, snapPath);
  }
  fs.writeFileSync(xmlPath, buildAccessXml(db, xmlEsc), 'utf8');
  fs.writeFileSync(sqlPath, buildAccessSql(), 'utf8');
  fs.writeFileSync(vbsPath, buildAccessVbs(safeBase, preferredExt), 'utf8');
  fs.writeFileSync(batPath, buildAccessBat(), 'utf8');
  const meta = {
    app: 'NEWTECH_GST_ERP',
    folder: targetDir,
    linked_access_target: `${safeBase}${preferredExt}`,
    snapshot_db: `${safeBase}.db`,
    snapshot_existed: existedSnap,
    updated_at: new Date().toISOString(),
    tables: ACCESS_TABLES.map(t => t.name)
  };
  fs.writeFileSync(linkPath, JSON.stringify(meta, null, 2), 'utf8');
  return meta;
}

module.exports = {
  ACCESS_TABLES,
  sanitizeBaseName,
  parseLocationInput,
  resolveSafeServerFolder,
  scanFolderFiles,
  buildAccessXml,
  buildAccessSql,
  buildAccessManifest,
  buildAccessVbs,
  buildAccessBat,
  writeAccessKitToFolder
};
