// Daybook
MDI.register('daybook', (root, setTitle) => {
  setTitle('Daybook / Daily Transactions');
  root.innerHTML = `
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>From Date</label><input id="db-from" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>To Date</label><input id="db-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="db-show">🔍 Show Daybook</button>
        <button class="vb-btn pdf-btn" id="db-pdf">📄 Print / PDF</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:380px;">
      <table class="vb-table" id="db-tbl"><thead><tr><th>Date</th><th>Type</th><th>Vou No</th><th>Account / Party</th><th>Particulars</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody></tbody></table>
    </div>
    <div class="summary-strip" id="db-sum">Click Show Daybook.</div>
  `;
  let rows = [];
  const load = async () => {
    rows = await Core.api(`/api/reports/daybook?from=${root.querySelector('#db-from').value}&to=${root.querySelector('#db-to').value}`);
    let db = 0, cr = 0;
    root.querySelector('#db-tbl tbody').innerHTML = rows.map(r => {
      const d = r.amount > 0 ? r.amount : 0, c = r.amount < 0 ? Math.abs(r.amount) : 0;
      db += d; cr += c;
      return `<tr><td>${Core.fmtDate(r.vou_date)}</td><td>${r.ref_type}</td><td>${Core.esc(r.vou_no)}</td><td><b>${Core.esc(r.party_name)}</b></td><td>${Core.esc(r.contra_name)}</td><td class="num">${d ? Core.fmtNum(d) : ''}</td><td class="num">${c ? Core.fmtNum(c) : ''}</td></tr>`;
    }).join('');
    root.querySelector('#db-sum').textContent = `Entries: ${rows.length} | Total Debit: Rs. ${Core.fmtNum(db)} | Total Credit: Rs. ${Core.fmtNum(cr)}`;
  };
  root.querySelector('#db-show').onclick = load;
  root.querySelector('#db-pdf').onclick = () => Core.showPrintHtml('Daybook - PDF', `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - DAYBOOK</h2><table class="print-table"><thead><tr><th>Date</th><th>Type</th><th>Vou No</th><th>Account</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>${rows.map(r => `<tr><td>${Core.fmtDate(r.vou_date)}</td><td>${r.ref_type}</td><td>${Core.esc(r.vou_no)}</td><td>${Core.esc(r.party_name)}</td><td class="num">${r.amount > 0 ? Core.fmtNum(r.amount) : ''}</td><td class="num">${r.amount < 0 ? Core.fmtNum(Math.abs(r.amount)) : ''}</td></tr>`).join('')}</tbody></table></div>`);
  load();
});

// Sales / Purchase Register
MDI.register('register', (root, setTitle, params) => {
  const dt = params.doc_type || 'SAL';
  setTitle(dt === 'SAL' ? 'Sales Register (GST)' : 'Purchase Register (GST)');
  root.innerHTML = `
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>From</label><input id="rg-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To</label><input id="rg-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="rg-show">🔍 Load Register</button>
        <button class="vb-btn pdf-btn" id="rg-pdf">📄 Print / PDF</button>
        <button class="vb-btn" id="rg-csv">📊 Export CSV</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:380px;">
      <table class="vb-table" id="rg-tbl"><thead><tr><th>Bill No</th><th>Date</th><th>Party</th><th>GSTIN</th><th>Supply</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Net Amt</th></tr></thead><tbody></tbody></table>
    </div>
    <div class="summary-strip" id="rg-sum"></div>
  `;
  let rows = [];
  const load = async () => {
    rows = await Core.api(`/api/invoices?doc_type=${dt}&from=${root.querySelector('#rg-from').value}&to=${root.querySelector('#rg-to').value}`);
    let tx = 0, cg = 0, sg = 0, ig = 0, nt = 0;
    root.querySelector('#rg-tbl tbody').innerHTML = rows.map(r => {
      tx += r.taxable_amt; cg += r.cgst_amt; sg += r.sgst_amt; ig += r.igst_amt; nt += r.net_amt;
      return `<tr><td><b>${Core.esc(r.inv_no)}</b></td><td>${Core.fmtDate(r.inv_date)}</td><td>${Core.esc(r.party_name)}</td><td>${Core.esc(r.party_gstin)}</td><td>${r.supply_type}</td><td class="num">${Core.fmtNum(r.taxable_amt)}</td><td class="num">${Core.fmtNum(r.cgst_amt)}</td><td class="num">${Core.fmtNum(r.sgst_amt)}</td><td class="num">${Core.fmtNum(r.igst_amt)}</td><td class="num"><b>${Core.fmtNum(r.net_amt)}</b></td></tr>`;
    }).join('');
    root.querySelector('#rg-sum').textContent = `Bills: ${rows.length} | Taxable: Rs. ${Core.fmtNum(tx)} | CGST: ${Core.fmtNum(cg)} | SGST: ${Core.fmtNum(sg)} | IGST: ${Core.fmtNum(ig)} | Net Total: Rs. ${Core.fmtNum(nt)}`;
  };
  root.querySelector('#rg-show').onclick = load;
  root.querySelector('#rg-csv').onclick = () => Core.exportCsv(`${dt}_register.csv`, ['BillNo','Date','Party','GSTIN','Supply','Taxable','CGST','SGST','IGST','Net'], rows.map(r => [r.inv_no, r.inv_date, r.party_name, r.party_gstin, r.supply_type, r.taxable_amt, r.cgst_amt, r.sgst_amt, r.igst_amt, r.net_amt]));
  root.querySelector('#rg-pdf').onclick = () => Core.showPrintHtml(`${dt} Register`, `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - ${dt} REGISTER</h2><table class="print-table">${root.querySelector('#rg-tbl').innerHTML}</table><div class="summary-strip">${root.querySelector('#rg-sum').textContent}</div></div>`);
  load();
});

// Trial Balance, P&L, Balance Sheet
MDI.register('trial_balance', async (root, setTitle) => {
  setTitle('Trial Balance');
  const rows = await Core.api('/api/reports/trial-balance');
  let db = 0, cr = 0;
  root.innerHTML = `
    <div class="vb-actions"><button class="vb-btn pdf-btn" id="tb-pdf">📄 Print / PDF</button></div>
    <div class="vb-table-wrap" style="max-height:420px;"><table class="vb-table" id="tb-tbl"><thead><tr><th>Group</th><th>Account Name</th><th class="num">Debit (DB)</th><th class="num">Credit (CR)</th></tr></thead>
    <tbody>${rows.map(r => { db += r.debit; cr += r.credit; return `<tr><td>${Core.esc(r.group_name)}</td><td><b>${Core.esc(r.name)}</b></td><td class="num">${r.debit ? Core.fmtNum(r.debit) : ''}</td><td class="num">${r.credit ? Core.fmtNum(r.credit) : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="summary-strip">Total Debit: Rs. ${Core.fmtNum(db)} | Total Credit: Rs. ${Core.fmtNum(cr)} | Difference: Rs. ${Core.fmtNum(db - cr)}</div>
  `;
  root.querySelector('#tb-pdf').onclick = () => Core.showPrintHtml('Trial Balance', `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - TRIAL BALANCE</h2><table class="print-table">${root.querySelector('#tb-tbl').innerHTML}</table></div>`);
});

MDI.register('profit_loss', async (root, setTitle) => {
  setTitle('Trading & Profit / Loss Account');
  const rows = await Core.api('/api/reports/trial-balance');
  const expGroups = [8, 9, 19]; // Direct Exp, Indirect Exp, Purchase
  const incGroups = [11, 12, 22]; // Direct Inc, Indirect Inc, Sale
  const exp = rows.filter(r => expGroups.includes(r.group_id));
  const inc = rows.filter(r => incGroups.includes(r.group_id));
  const totExp = exp.reduce((s, r) => s + r.debit - r.credit, 0);
  const totInc = inc.reduce((s, r) => s + r.credit - r.debit, 0);
  const netProfit = totInc - totExp;

  root.innerHTML = `
    <div class="vb-actions"><button class="vb-btn pdf-btn" id="pl-p">📄 Print / PDF</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="vb-frame"><div class="vb-frame-title">Expenses / Purchase (Debit)</div>
        <table class="vb-table">${exp.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(r.debit - r.credit)}</td></tr>`).join('')}
        ${netProfit >= 0 ? `<tr style="background:#c8e6c9;font-weight:bold;"><td>Net Profit</td><td class="num">${Core.fmtNum(netProfit)}</td></tr>` : ''}</table>
      </div>
      <div class="vb-frame"><div class="vb-frame-title">Income / Sales (Credit)</div>
        <table class="vb-table">${inc.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(r.credit - r.debit)}</td></tr>`).join('')}
        ${netProfit < 0 ? `<tr style="background:#ffcdd2;font-weight:bold;"><td>Net Loss</td><td class="num">${Core.fmtNum(Math.abs(netProfit))}</td></tr>` : ''}</table>
      </div>
    </div>
    <div class="summary-strip">Total Income: Rs. ${Core.fmtNum(totInc)} | Total Expense: Rs. ${Core.fmtNum(totExp)} | ${netProfit >= 0 ? 'NET PROFIT' : 'NET LOSS'}: Rs. ${Core.fmtNum(Math.abs(netProfit))}</div>
  `;
  root.querySelector('#pl-p').onclick = () => Core.showPrintHtml('Profit & Loss', `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - PROFIT &amp; LOSS</h2>${root.children[1].outerHTML}</div>`);
});

MDI.register('balance_sheet', async (root, setTitle) => {
  setTitle('Balance Sheet');
  const rows = await Core.api('/api/reports/trial-balance');
  const liabGroups = [2, 3, 6, 15, 18, 20, 23, 26, 28, 29];
  const assetGroups = [1, 4, 5, 7, 10, 13, 14, 16, 24, 25, 27];
  const liab = rows.filter(r => liabGroups.includes(r.group_id));
  const assets = rows.filter(r => assetGroups.includes(r.group_id));
  root.innerHTML = `
    <div class="vb-actions"><button class="vb-btn pdf-btn" id="bs-p">📄 Print / PDF</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="vb-frame"><div class="vb-frame-title">Liabilities &amp; Capital</div><table class="vb-table">${liab.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(Math.abs(r.net_bal))}</td></tr>`).join('')}</table></div>
      <div class="vb-frame"><div class="vb-frame-title">Assets</div><table class="vb-table">${assets.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(Math.abs(r.net_bal))}</td></tr>`).join('')}</table></div>
    </div>
  `;
  root.querySelector('#bs-p').onclick = () => Core.showPrintHtml('Balance Sheet', `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - BALANCE SHEET</h2>${root.children[1].outerHTML}</div>`);
});

// GST Reports (GSTR-1, GSTR-2, GSTR-3B, HSN Summary)
MDI.register('gst_reports', (root, setTitle, params) => {
  let kind = params.kind || 'gstr1';
  setTitle('GST Reports (GSTR-1 / GSTR-2 / GSTR-3B / HSN)');

  root.innerHTML = `
    <div class="vb-tabs">
      <div class="vb-tab ${kind === 'gstr1' ? 'active' : ''}" data-k="gstr1">GSTR-1 (Sales)</div>
      <div class="vb-tab ${kind === 'gstr2' ? 'active' : ''}" data-k="gstr2">GSTR-2 (Purchase ITC)</div>
      <div class="vb-tab ${kind === 'gstr3b' ? 'active' : ''}" data-k="gstr3b">GSTR-3B Summary</div>
      <div class="vb-tab ${kind === 'hsn' ? 'active' : ''}" data-k="hsn">HSN Summary</div>
    </div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>From Date</label><input id="gst-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="gst-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="gst-run">🔍 Generate Report</button>
        <button class="vb-btn pdf-btn" id="gst-pdf">📄 Print / PDF</button>
        <button class="vb-btn" id="gst-csv">📊 Export CSV</button>
      </div>
    </div>
    <div id="gst-out" class="vb-table-wrap" style="max-height:370px;"></div>
  `;

  let lastRows = [];
  const run = async () => {
    const f = root.querySelector('#gst-from').value, t = root.querySelector('#gst-to').value;
    const data = await Core.api(`/api/reports/gst?kind=${kind}&from=${f}&to=${t}`);
    const out = root.querySelector('#gst-out');

    if (kind === 'gstr1' || kind === 'gstr2') {
      lastRows = data;
      out.innerHTML = `<table class="vb-table"><thead><tr><th>Inv No</th><th>Date</th><th>Party</th><th>GSTIN</th><th>Type</th><th>POS</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Total</th></tr></thead>
      <tbody>${data.map(r => `<tr><td>${Core.esc(r.inv_no)}</td><td>${Core.fmtDate(r.inv_date)}</td><td>${Core.esc(r.party_name)}</td><td>${Core.esc(r.party_gstin || 'B2C')}</td><td>${r.party_gstin ? 'B2B' : 'B2C'}</td><td>${r.place_of_supply_code}</td><td class="num">${Core.fmtNum(r.taxable_amt)}</td><td class="num">${Core.fmtNum(r.cgst_amt)}</td><td class="num">${Core.fmtNum(r.sgst_amt)}</td><td class="num">${Core.fmtNum(r.igst_amt)}</td><td class="num"><b>${Core.fmtNum(r.net_amt)}</b></td></tr>`).join('')}</tbody></table>`;
    } else if (kind === 'hsn') {
      lastRows = data;
      out.innerHTML = `<table class="vb-table"><thead><tr><th>HSN Code</th><th>Unit</th><th class="num">GST %</th><th class="num">Total Qty</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Total Value</th></tr></thead>
      <tbody>${data.map(r => `<tr><td><b>${Core.esc(r.hsn_code)}</b></td><td>${Core.esc(r.unit_name)}</td><td class="num">${r.gst_rate}%</td><td class="num">${Core.fmtNum(r.tot_qty)}</td><td class="num">${Core.fmtNum(r.tot_taxable)}</td><td class="num">${Core.fmtNum(r.tot_cgst)}</td><td class="num">${Core.fmtNum(r.tot_sgst)}</td><td class="num">${Core.fmtNum(r.tot_igst)}</td><td class="num"><b>${Core.fmtNum(r.tot_val)}</b></td></tr>`).join('')}</tbody></table>`;
    } else if (kind === 'gstr3b') {
      const os = data.outward_sal, ip = data.inward_pur;
      const netCgst = os.cgst - ip.cgst, netSgst = os.sgst - ip.sgst, netIgst = os.igst - ip.igst;
      out.innerHTML = `<table class="vb-table"><thead><tr><th>Section</th><th class="num">Bills</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Total</th></tr></thead>
      <tbody>
        <tr><td><b>3.1 Outward Taxable Supplies (Sales)</b></td><td class="num">${os.cnt}</td><td class="num">${Core.fmtNum(os.taxable)}</td><td class="num">${Core.fmtNum(os.cgst)}</td><td class="num">${Core.fmtNum(os.sgst)}</td><td class="num">${Core.fmtNum(os.igst)}</td><td class="num">${Core.fmtNum(os.net)}</td></tr>
        <tr><td><b>4. Eligible ITC (Inward Purchases)</b></td><td class="num">${ip.cnt}</td><td class="num">${Core.fmtNum(ip.taxable)}</td><td class="num">${Core.fmtNum(ip.cgst)}</td><td class="num">${Core.fmtNum(ip.sgst)}</td><td class="num">${Core.fmtNum(ip.igst)}</td><td class="num">${Core.fmtNum(ip.net)}</td></tr>
        <tr style="background:#fffde7;font-weight:bold;"><td>NET GST PAYABLE / (CREDIT)</td><td class="num">-</td><td class="num">-</td><td class="num">${Core.fmtNum(netCgst)}</td><td class="num">${Core.fmtNum(netSgst)}</td><td class="num">${Core.fmtNum(netIgst)}</td><td class="num">${Core.fmtNum(netCgst + netSgst + netIgst)}</td></tr>
      </tbody></table>`;
    }
  };

  root.querySelectorAll('.vb-tab').forEach(t => {
    t.onclick = () => {
      root.querySelectorAll('.vb-tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      kind = t.dataset.k;
      run();
    };
  });
  root.querySelector('#gst-run').onclick = run;
  root.querySelector('#gst-pdf').onclick = () => Core.showPrintHtml(`GST Report (${kind.toUpperCase()})`, `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - ${kind.toUpperCase()}</h2><div style="text-align:center;margin-bottom:6px;">GSTIN: ${Core.esc(APP.company.gstin)}</div>${root.querySelector('#gst-out').innerHTML}</div>`);
  root.querySelector('#gst-csv').onclick = () => {
    if (!lastRows.length) return alert('No tabular rows to export!');
    const keys = Object.keys(lastRows[0]);
    Core.exportCsv(`${kind}.csv`, keys, lastRows.map(r => keys.map(k => r[k])));
  };
  run();
});
