// Multi-Company Reporting Suite (Equal ERP Style)
// Includes: Daybook, Sales/Pur Register, Challan Report, Receipt/Payment Report,
// Production Reports (Taka & Worker), Trial Balance, Profit & Loss, Balance Sheet,
// and Full GST Suite (GSTR-1, GSTR-2, GSTR-3B, GSTR-9, HSN, Rate-Wise, Party-Wise, CDNR, E-Way).

const RepUtil = {
  printFormats: [
    { value: 'A4', label: 'A4 Standard Portrait' },
    { value: 'LANDSCAPE', label: 'Landscape Wide (All Columns)' },
    { value: 'A5', label: 'Compact A5' }
  ],

  companyLabel(getCids) {
    const ids = (getCids ? getCids() : String(APP.activeCompanyId)).split(',').map(Number);
    if (ids.length === APP.companies.length && APP.companies.length > 1) return `ALL COMPANIES (${ids.length})`;
    const names = ids.map(id => APP.companies.find(c => c.id === id)?.name).filter(Boolean);
    return names.length ? names.join(', ') : (APP.company.name || '');
  },

  buildReportPrintHtml(title, subtitle, tableHtml, summaryText, fmt = 'A4') {
    const cls = fmt === 'A5' ? 'print-sheet compact-a5' : fmt === 'LANDSCAPE' ? 'print-sheet landscape-wide' : 'print-sheet';
    return `
      <div class="${cls}">
        <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:4px;margin-bottom:6px;">
          <div style="font-size:${fmt === 'A5' ? '13px' : '16px'};font-weight:bold;">${Core.esc(title)}</div>
          <div style="font-size:11px;">${Core.esc(subtitle)}</div>
        </div>
        ${tableHtml}
        ${summaryText ? `<div style="margin-top:6px;padding:4px 8px;border:1px solid #000;background:#fffde7;font-weight:bold;font-size:11px;">${Core.esc(summaryText)}</div>` : ''}
        <div style="margin-top:8px;font-size:9px;color:#555;text-align:right;">Printed on ${Core.fmtDate(Core.today())} | NEWTECH GST ERP</div>
      </div>
    `;
  },

  openPrint(title, subtitle, tableHtml, summaryText, onXls, waMsg) {
    Core.showPrintHtml(
      title,
      this.buildReportPrintHtml(title, subtitle, tableHtml, summaryText, 'A4'),
      waMsg ? { doc_type: 'REPORT', doc_no: title, message: waMsg } : null,
      {
        formats: this.printFormats,
        selectedFormat: 'A4',
        onFormat: fmt => this.buildReportPrintHtml(title, subtitle, tableHtml, summaryText, fmt),
        onXls
      }
    );
  },

  tableFromArrays(headers, rows, numericCols = [], totals = null) {
    const isNum = i => numericCols.includes(i);
    return `<table class="vb-table print-table">
      <thead><tr>${headers.map((h, i) => `<th class="${isNum(i) ? 'num' : ''}">${Core.esc(h)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.length ? rows.map(r => `<tr>${r.map((v, i) => `<td class="${isNum(i) ? 'num' : ''}">${isNum(i) ? (v === '' || v == null ? '' : (typeof v === 'number' ? Core.fmtNum(v) : Core.esc(v))) : Core.esc(v ?? '')}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" style="text-align:center;color:#777;padding:12px;">No records found for selected filters.</td></tr>`}
        ${totals ? `<tr style="background:#fffde7;font-weight:bold;">${totals.map((v, i) => `<td class="${isNum(i) ? 'num' : ''}">${isNum(i) && typeof v === 'number' ? Core.fmtNum(v) : Core.esc(v ?? '')}</td>`).join('')}</tr>` : ''}
      </tbody>
    </table>`;
  },

  groupSum(rows, keyFn, labelFn, metrics) {
    const map = new Map();
    for (const r of rows) {
      const k = keyFn(r) || 'UNSPECIFIED';
      if (!map.has(k)) {
        const obj = { key: k, label: labelFn(r) || 'UNSPECIFIED', cnt: 0 };
        metrics.forEach(m => { obj[m] = 0; });
        map.set(k, obj);
      }
      const g = map.get(k);
      g.cnt += 1;
      metrics.forEach(m => { g[m] += Number(r[m] || 0); });
    }
    return [...map.values()];
  },

  round2(n) {
    return Number(Number(n || 0).toFixed(2));
  },

  sendOwnerWa(title, summary) {
    Core.openWhatsAppModal({
      doc_type: 'REPORT',
      doc_no: title,
      recipient_type: 'OWNER',
      message: `*${title}*\n${summary}\nGenerated: ${Core.fmtDate(Core.today())}`
    });
  }
};

// 1. DAYBOOK (Multi-Company + View Formats)
MDI.register('daybook', (root, setTitle, params, winKey) => {
  setTitle('Daybook / Daily Summary (Multi-Company)');
  root.innerHTML = `
    <div id="db-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>From Date</label><input id="db-from" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>To Date</label><input id="db-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Type Filter</label>
          <select id="db-type">
            <option value="ALL">All Types</option>
            <option value="SAL">Sales (SAL)</option>
            <option value="PUR">Purchase (PUR)</option>
            <option value="BNKRCT">Bank Receipt</option>
            <option value="CASRCT">Cash Receipt</option>
            <option value="BNKPMT">Bank Payment</option>
            <option value="CASPMT">Cash Payment</option>
            <option value="JOURNL">Journal (JV)</option>
          </select>
        </div>
        <div class="vb-field"><label>View Format</label>
          <select id="db-view">
            <option value="DETAIL">Detail Ledger Entries</option>
            <option value="TYPE">Voucher Type Summary</option>
            <option value="DATE">Date-Wise Summary</option>
          </select>
        </div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="db-show">🔍 Show (F4)</button>
        <button class="vb-btn pdf-btn" id="db-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="db-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="db-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="db-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:380px;" id="db-out"></div>
    <div class="summary-strip" id="db-sum">Click Show Daybook.</div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastTableHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#db-cf'), () => load());

  const load = async () => {
    const f = root.querySelector('#db-from').value;
    const t = root.querySelector('#db-to').value;
    const tp = root.querySelector('#db-type').value;
    const view = root.querySelector('#db-view').value;
    let raw = await Core.api(`/api/reports/daybook?company_ids=${getCids()}&from=${f}&to=${t}`);
    if (tp !== 'ALL') raw = raw.filter(r => r.ref_type === tp);

    let dbTot = 0, crTot = 0;
    if (view === 'TYPE') {
      const grouped = new Map();
      for (const r of raw) {
        const k = r.ref_type || 'OTHER';
        if (!grouped.has(k)) grouped.set(k, { type: k, cnt: 0, db: 0, cr: 0 });
        const g = grouped.get(k);
        g.cnt++;
        if (r.amount > 0) g.db += r.amount; else g.cr += Math.abs(r.amount);
      }
      lastHeaders = ['Voucher Type', 'Lines', 'Debit (Rs.)', 'Credit (Rs.)', 'Net Diff'];
      lastNum = [1, 2, 3, 4];
      lastRows = [...grouped.values()].map(g => {
        dbTot += g.db; crTot += g.cr;
        return [g.type, g.cnt, RepUtil.round2(g.db), RepUtil.round2(g.cr), RepUtil.round2(g.db - g.cr)];
      });
      lastTotals = ['TOTAL', raw.length, RepUtil.round2(dbTot), RepUtil.round2(crTot), RepUtil.round2(dbTot - crTot)];
    } else if (view === 'DATE') {
      const grouped = new Map();
      for (const r of raw) {
        const k = r.vou_date;
        if (!grouped.has(k)) grouped.set(k, { date: k, cnt: 0, db: 0, cr: 0 });
        const g = grouped.get(k);
        g.cnt++;
        if (r.amount > 0) g.db += r.amount; else g.cr += Math.abs(r.amount);
      }
      lastHeaders = ['Date', 'Lines', 'Debit (Rs.)', 'Credit (Rs.)', 'Net Diff'];
      lastNum = [1, 2, 3, 4];
      lastRows = [...grouped.values()].map(g => {
        dbTot += g.db; crTot += g.cr;
        return [Core.fmtDate(g.date), g.cnt, RepUtil.round2(g.db), RepUtil.round2(g.cr), RepUtil.round2(g.db - g.cr)];
      });
      lastTotals = ['TOTAL', raw.length, RepUtil.round2(dbTot), RepUtil.round2(crTot), RepUtil.round2(dbTot - crTot)];
    } else {
      lastHeaders = ['Date', 'Company', 'Type', 'Vou No', 'Account / Party', 'Particulars', 'Debit', 'Credit'];
      lastNum = [6, 7];
      lastRows = raw.map(r => {
        const d = r.amount > 0 ? RepUtil.round2(r.amount) : 0;
        const c = r.amount < 0 ? RepUtil.round2(Math.abs(r.amount)) : 0;
        dbTot += d; crTot += c;
        return [Core.fmtDate(r.vou_date), r.company_name || '', r.ref_type, r.vou_no, r.party_name, r.contra_name || r.narration || '', d || '', c || ''];
      });
      lastTotals = ['TOTAL', '', '', '', `${raw.length} entries`, '', RepUtil.round2(dbTot), RepUtil.round2(crTot)];
    }

    lastSum = `Entries: ${raw.length} | Total Debit: Rs. ${Core.fmtNum(dbTot)} | Total Credit: Rs. ${Core.fmtNum(crTot)} | Diff: Rs. ${Core.fmtNum(dbTot - crTot)}`;
    lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    root.querySelector('#db-out').innerHTML = lastTableHtml;
    root.querySelector('#db-sum').textContent = lastSum;
  };

  const doXls = () => Core.exportExcel(`daybook_${Core.today()}.xls`, `Daybook - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => Core.exportCsv(`daybook_${Core.today()}.csv`, lastHeaders, lastRows);
  const doPdf = () => {
    const f = root.querySelector('#db-from').value, t = root.querySelector('#db-to').value;
    RepUtil.openPrint(`DAYBOOK (${root.querySelector('#db-view').value})`, `${RepUtil.companyLabel(getCids)} | ${Core.fmtDate(f)} to ${Core.fmtDate(t)}`, lastTableHtml, lastSum, doXls, `${RepUtil.companyLabel(getCids)}\n${lastSum}`);
  };
  const doWa = () => RepUtil.sendOwnerWa(`DAYBOOK (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#db-show').onclick = load;
  root.querySelector('#db-type').onchange = load;
  root.querySelector('#db-view').onchange = load;
  root.querySelector('#db-pdf').onclick = doPdf;
  root.querySelector('#db-xls').onclick = doXls;
  root.querySelector('#db-csv').onclick = doCsv;
  root.querySelector('#db-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 2. SALES / PURCHASE BILL REGISTER (Multi-Company + Multiple View Formats)
MDI.register('register', (root, setTitle, params, winKey) => {
  const dtInit = params.doc_type || 'SAL';
  setTitle(dtInit === 'SAL' ? 'Sales Bill Register (Multi-Company)' : 'Purchase Bill Register (Multi-Company)');
  root.innerHTML = `
    <div id="rg-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>Register Type</label>
          <select id="rg-dt">
            <option value="SAL" ${dtInit === 'SAL' ? 'selected' : ''}>Sales Bill (SAL)</option>
            <option value="PUR" ${dtInit === 'PUR' ? 'selected' : ''}>Purchase Bill (PUR)</option>
            <option value="RETSAL" ${dtInit === 'RETSAL' ? 'selected' : ''}>Sales Return (Cr Note)</option>
            <option value="RETPUR" ${dtInit === 'RETPUR' ? 'selected' : ''}>Purchase Return (Dr Note)</option>
          </select>
        </div>
        <div class="vb-field"><label>From Date</label><input id="rg-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="rg-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Party Filter</label>
          <select id="rg-party"><option value="">-- All Parties --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>Broker / Agent</label>
          <select id="rg-broker"><option value="">-- All Brokers --</option>${APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>View Format</label>
          <select id="rg-view">
            <option value="DETAIL">Bill-Wise Detail</option>
            <option value="PARTY">Party-Wise Summary</option>
            <option value="BROKER">Broker-Wise Summary</option>
            <option value="MONTH">Month-Wise Summary</option>
            <option value="COMPANY">Company-Wise Summary</option>
          </select>
        </div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="rg-show">🔍 Load (F4)</button>
        <button class="vb-btn pdf-btn" id="rg-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="rg-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="rg-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="rg-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:370px;" id="rg-out"></div>
    <div class="summary-strip" id="rg-sum"></div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastTableHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#rg-cf'), () => load());

  const load = async () => {
    const dt = root.querySelector('#rg-dt').value;
    const f = root.querySelector('#rg-from').value;
    const t = root.querySelector('#rg-to').value;
    const pid = root.querySelector('#rg-party').value;
    const bid = root.querySelector('#rg-broker').value;
    const view = root.querySelector('#rg-view').value;
    setTitle(`${dt} Register (${view}) - Multi-Company`);

    let url = `/api/invoices?company_ids=${getCids()}&doc_type=${dt}&from=${f}&to=${t}`;
    if (pid) url += `&party_id=${pid}`;
    if (bid) url += `&broker_id=${bid}`;
    const raw = await Core.api(url);

    let pcs = 0, qty = 0, tx = 0, cg = 0, sg = 0, ig = 0, nt = 0;
    raw.forEach(r => {
      pcs += Number(r.tot_pcs || 0); qty += Number(r.tot_qty || 0);
      tx += Number(r.taxable_amt || 0); cg += Number(r.cgst_amt || 0);
      sg += Number(r.sgst_amt || 0); ig += Number(r.igst_amt || 0); nt += Number(r.net_amt || 0);
    });

    const metrics = ['tot_pcs', 'tot_qty', 'taxable_amt', 'cgst_amt', 'sgst_amt', 'igst_amt', 'net_amt'];
    if (view === 'PARTY' || view === 'BROKER' || view === 'MONTH' || view === 'COMPANY') {
      const grp = view === 'PARTY'
        ? RepUtil.groupSum(raw, r => r.party_id, r => r.party_name, metrics)
        : view === 'BROKER'
          ? RepUtil.groupSum(raw, r => r.broker_name || 'DIRECT', r => r.broker_name || 'DIRECT', metrics)
          : view === 'COMPANY'
            ? RepUtil.groupSum(raw, r => r.company_id, r => r.company_name, metrics)
            : RepUtil.groupSum(raw, r => String(r.inv_date || '').slice(0, 7), r => String(r.inv_date || '').slice(0, 7), metrics);
      const colLbl = view === 'PARTY' ? 'Party Name' : view === 'BROKER' ? 'Broker / Agent' : view === 'COMPANY' ? 'Company' : 'Month (YYYY-MM)';
      lastHeaders = [colLbl, 'Bills', 'Pcs', 'Qty/Mtr', 'Taxable', 'CGST', 'SGST', 'IGST', 'Net Amount'];
      lastNum = [1, 2, 3, 4, 5, 6, 7, 8];
      lastRows = grp.map(g => [g.label, g.cnt, g.tot_pcs, RepUtil.round2(g.tot_qty), RepUtil.round2(g.taxable_amt), RepUtil.round2(g.cgst_amt), RepUtil.round2(g.sgst_amt), RepUtil.round2(g.igst_amt), RepUtil.round2(g.net_amt)]);
      lastTotals = ['TOTAL', raw.length, pcs, RepUtil.round2(qty), RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(nt)];
    } else {
      lastHeaders = ['Company', 'Bill No', 'Date', 'Party Name', 'Broker', 'GSTIN', 'Supply', 'Pcs', 'Meters', 'Taxable', 'CGST', 'SGST', 'IGST', 'Net Amt'];
      lastNum = [7, 8, 9, 10, 11, 12, 13];
      lastRows = raw.map(r => [r.company_name || '', r.inv_no, Core.fmtDate(r.inv_date), r.party_name, r.broker_name || '', r.party_gstin || '', r.supply_type, Number(r.tot_pcs || 0), RepUtil.round2(r.tot_qty), RepUtil.round2(r.taxable_amt), RepUtil.round2(r.cgst_amt), RepUtil.round2(r.sgst_amt), RepUtil.round2(r.igst_amt), RepUtil.round2(r.net_amt)]);
      lastTotals = ['TOTAL', `${raw.length} Bills`, '', '', '', '', '', pcs, RepUtil.round2(qty), RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(nt)];
    }

    lastSum = `Bills: ${raw.length} | Pcs: ${pcs} | Mtrs: ${Core.fmtNum(qty)} | Taxable: Rs. ${Core.fmtNum(tx)} | GST: Rs. ${Core.fmtNum(cg + sg + ig)} | Net Total: Rs. ${Core.fmtNum(nt)}`;
    lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    root.querySelector('#rg-out').innerHTML = lastTableHtml;
    root.querySelector('#rg-sum').textContent = lastSum;
  };

  const doXls = () => Core.exportExcel(`${root.querySelector('#rg-dt').value}_register.xls`, `${root.querySelector('#rg-dt').value} Register - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => Core.exportCsv(`${root.querySelector('#rg-dt').value}_register.csv`, lastHeaders, lastRows);
  const doPdf = () => {
    const dt = root.querySelector('#rg-dt').value;
    const f = root.querySelector('#rg-from').value, t = root.querySelector('#rg-to').value;
    RepUtil.openPrint(`${dt} REGISTER (${root.querySelector('#rg-view').value})`, `${RepUtil.companyLabel(getCids)} | ${Core.fmtDate(f)} to ${Core.fmtDate(t)}`, lastTableHtml, lastSum, doXls, `${dt} Register - ${RepUtil.companyLabel(getCids)}\n${lastSum}`);
  };
  const doWa = () => RepUtil.sendOwnerWa(`${root.querySelector('#rg-dt').value} REGISTER (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#rg-show').onclick = load;
  root.querySelector('#rg-dt').onchange = load;
  root.querySelector('#rg-view').onchange = load;
  root.querySelector('#rg-pdf').onclick = doPdf;
  root.querySelector('#rg-xls').onclick = doXls;
  root.querySelector('#rg-csv').onclick = doCsv;
  root.querySelector('#rg-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 3. CHALLAN REPORT (Sales / Purchase / All — Multi-Company + Pending/Billed + Multiple Views)
MDI.register('challan_report', (root, setTitle, params, winKey) => {
  const chInit = params.ch_type || 'SAL';
  setTitle(chInit === 'PUR' ? 'Purchase Challan Report (Multi-Company)' : 'Sales Challan Report (Multi-Company)');
  root.innerHTML = `
    <div id="chr-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>Challan Type</label>
          <select id="chr-type">
            <option value="SAL" ${chInit === 'SAL' ? 'selected' : ''}>Sales Challan (Outward)</option>
            <option value="PUR" ${chInit === 'PUR' ? 'selected' : ''}>Purchase Challan (Inward)</option>
            <option value="ALL" ${chInit === 'ALL' ? 'selected' : ''}>All Challans</option>
          </select>
        </div>
        <div class="vb-field"><label>From Date</label><input id="chr-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="chr-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Billing Status</label>
          <select id="chr-status">
            <option value="ALL">All (Pending + Billed)</option>
            <option value="1">Pending (Unbilled)</option>
            <option value="0">Billed Only</option>
          </select>
        </div>
        <div class="vb-field"><label>Party</label>
          <select id="chr-party"><option value="">-- All Parties --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>Broker / Agent</label>
          <select id="chr-broker"><option value="">-- All Brokers --</option>${APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>View Format</label>
          <select id="chr-view">
            <option value="DETAIL">Detail List</option>
            <option value="PARTY">Party-Wise Summary</option>
            <option value="BROKER">Broker-Wise Summary</option>
            <option value="DATE">Date-Wise Summary</option>
          </select>
        </div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="chr-show">🔍 Show (F4)</button>
        <button class="vb-btn pdf-btn" id="chr-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="chr-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="chr-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="chr-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:370px;" id="chr-out"></div>
    <div class="summary-strip" id="chr-sum"></div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastTableHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#chr-cf'), () => load());

  const load = async () => {
    const type = root.querySelector('#chr-type').value;
    const f = root.querySelector('#chr-from').value;
    const t = root.querySelector('#chr-to').value;
    const st = root.querySelector('#chr-status').value;
    const pid = root.querySelector('#chr-party').value;
    const bid = root.querySelector('#chr-broker').value;
    const view = root.querySelector('#chr-view').value;
    let url = `/api/challans?company_ids=${getCids()}&ch_type=${type}&from=${f}&to=${t}`;
    if (st !== 'ALL') url += `&pending=${st}`;
    if (pid) url += `&party_id=${pid}`;
    if (bid) url += `&broker_id=${bid}`;
    const raw = await Core.api(url);

    let pcs = 0, qty = 0, wt = 0, amt = 0;
    raw.forEach(r => {
      pcs += Number(r.tot_pcs || 0); qty += Number(r.tot_qty || 0);
      wt += Number(r.tot_weight || 0); amt += Number(r.est_amt || 0);
    });

    const metrics = ['tot_pcs', 'tot_qty', 'tot_weight', 'est_amt'];
    if (view !== 'DETAIL') {
      const grp = view === 'PARTY'
        ? RepUtil.groupSum(raw, r => r.party_id, r => r.party_name, metrics)
        : view === 'BROKER'
          ? RepUtil.groupSum(raw, r => r.broker_name || 'DIRECT', r => r.broker_name || 'DIRECT', metrics)
          : RepUtil.groupSum(raw, r => r.ch_date, r => Core.fmtDate(r.ch_date), metrics);
      const colLbl = view === 'PARTY' ? 'Party Name' : view === 'BROKER' ? 'Broker / Agent' : 'Date';
      lastHeaders = [colLbl, 'Challans', 'Total Pcs', 'Total Mtrs', 'Total Wt', 'Est Amount'];
      lastNum = [1, 2, 3, 4, 5];
      lastRows = grp.map(g => [g.label, g.cnt, g.tot_pcs, RepUtil.round2(g.tot_qty), RepUtil.round2(g.tot_weight), RepUtil.round2(g.est_amt)]);
      lastTotals = ['TOTAL', raw.length, pcs, RepUtil.round2(qty), RepUtil.round2(wt), RepUtil.round2(amt)];
      lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
      root.querySelector('#chr-out').innerHTML = lastTableHtml;
    } else {
      lastHeaders = ['Company', 'Type', 'Challan No', 'Date', 'Party', 'Broker', 'Station', 'Pcs', 'Meters', 'Weight', 'Est Amt', 'Bill Status'];
      lastNum = [7, 8, 9, 10];
      lastRows = raw.map(r => [r.company_name || '', r.ch_type, r.ch_no, Core.fmtDate(r.ch_date), r.party_name, r.broker_name || '', r.station || r.party_city || '', Number(r.tot_pcs || 0), RepUtil.round2(r.tot_qty), RepUtil.round2(r.tot_weight), RepUtil.round2(r.est_amt), r.billed_inv_no ? `Billed: ${r.billed_inv_no}` : 'PENDING']);
      lastTotals = ['TOTAL', '', `${raw.length}`, '', '', '', '', pcs, RepUtil.round2(qty), RepUtil.round2(wt), RepUtil.round2(amt), ''];
      lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);

      root.querySelector('#chr-out').innerHTML = `<table class="vb-table"><thead><tr>${lastHeaders.map((h, i) => `<th class="${lastNum.includes(i) ? 'num' : ''}">${Core.esc(h)}</th>`).join('')}<th>Print</th></tr></thead><tbody>
        ${raw.length ? raw.map(r => `<tr>
          <td>${Core.esc(r.company_name || '')}</td><td>${r.ch_type}</td><td><b>${Core.esc(r.ch_no)}</b></td><td>${Core.fmtDate(r.ch_date)}</td>
          <td>${Core.esc(r.party_name)}</td><td>${Core.esc(r.broker_name || '')}</td><td>${Core.esc(r.station || r.party_city || '')}</td>
          <td class="num">${r.tot_pcs}</td><td class="num">${Core.fmtNum(r.tot_qty)}</td><td class="num">${Core.fmtNum(r.tot_weight, 3)}</td>
          <td class="num">${Core.fmtNum(r.est_amt)}</td>
          <td>${r.billed_inv_no ? `<span class="badge badge-green">${Core.esc(r.billed_inv_no)}</span>` : '<span class="badge badge-red">PENDING</span>'}</td>
          <td><button class="vb-btn" style="padding:1px 6px;" onclick="window._chrPrint(${r.id})">🖨</button></td>
        </tr>`).join('') : `<tr><td colspan="13" style="text-align:center;color:#777;padding:12px;">No challans found.</td></tr>`}
        <tr style="background:#fffde7;font-weight:bold;"><td colspan="7">TOTAL (${raw.length} Challans)</td><td class="num">${pcs}</td><td class="num">${Core.fmtNum(qty)}</td><td class="num">${Core.fmtNum(wt, 3)}</td><td class="num">${Core.fmtNum(amt)}</td><td colspan="2"></td></tr>
      </tbody></table>`;
    }

    lastSum = `Challans: ${raw.length} | Pcs: ${pcs} | Mtrs: ${Core.fmtNum(qty)} | Wt: ${Core.fmtNum(wt, 3)} | Est Value: Rs. ${Core.fmtNum(amt)}`;
    root.querySelector('#chr-sum').textContent = lastSum;
  };

  window._chrPrint = async id => {
    const ch = await Core.api(`/api/challans/${id}`);
    if (typeof buildChallanPdfHtml === 'function') {
      const fmts = window.CHALLAN_PRINT_FORMATS || [
        { value: 'BALANCED_3COPY', label: 'Balanced Meter Grid (3-Copy A4)' },
        { value: 'SERIAL', label: 'Serial-Wise' }
      ];
      Core.showPrintHtml(`Challan #${ch.ch_no}`, buildChallanPdfHtml(ch, 'BALANCED_3COPY'), {
        party_id: ch.party_id, phone: ch.party_whatsapp || ch.party_mobile, doc_type: 'CHALLAN', doc_no: ch.ch_no,
        message: `*CHALLAN #${ch.ch_no}* (${Core.fmtDate(ch.ch_date)})\nParty: ${ch.party_name}\nPcs: ${ch.tot_pcs} | Meters: ${Core.fmtNum(ch.tot_qty)}`
      }, { formats: fmts, selectedFormat: 'BALANCED_3COPY', onFormat: fmt => buildChallanPdfHtml(ch, fmt) });
    }
  };

  const doXls = () => Core.exportExcel(`challan_report.xls`, `Challan Report - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => Core.exportCsv(`challan_report.csv`, lastHeaders, lastRows);
  const doPdf = () => RepUtil.openPrint(`CHALLAN REPORT (${root.querySelector('#chr-type').value})`, `${RepUtil.companyLabel(getCids)} | ${Core.fmtDate(root.querySelector('#chr-from').value)} to ${Core.fmtDate(root.querySelector('#chr-to').value)}`, lastTableHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`CHALLAN REPORT (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#chr-show').onclick = load;
  root.querySelector('#chr-type').onchange = load;
  root.querySelector('#chr-status').onchange = load;
  root.querySelector('#chr-view').onchange = load;
  root.querySelector('#chr-pdf').onclick = doPdf;
  root.querySelector('#chr-xls').onclick = doXls;
  root.querySelector('#chr-csv').onclick = doCsv;
  root.querySelector('#chr-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 4. RECEIPT / PAYMENT REPORT (Multi-Company + Multi-Format — Equal ERP Style)
MDI.register('rcpt_pmt_report', (root, setTitle, params, winKey) => {
  const kInit = params.kind || 'RECEIPT';
  setTitle(kInit === 'PAYMENT' ? 'Payment Report (Multi-Company)' : 'Receipt Report (Multi-Company)');
  const cbAccounts = APP.parties.filter(p => [5, 7].includes(p.group_id));

  root.innerHTML = `
    <div id="rp-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>Report Type</label>
          <select id="rp-kind">
            <option value="RECEIPT" ${kInit === 'RECEIPT' ? 'selected' : ''}>Receipt Report (Bank + Cash)</option>
            <option value="PAYMENT" ${kInit === 'PAYMENT' ? 'selected' : ''}>Payment Report (Bank + Cash)</option>
            <option value="ALL" ${kInit === 'ALL' ? 'selected' : ''}>All Receipts + Payments</option>
          </select>
        </div>
        <div class="vb-field"><label>From Date</label><input id="rp-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="rp-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Mode</label>
          <select id="rp-mode">
            <option value="ALL">All Modes</option>
            <option value="CHQ">Cheque (CHQ)</option>
            <option value="NEFT">NEFT / RTGS</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
          </select>
        </div>
        <div class="vb-field"><label>Bank / Cash A/c</label>
          <select id="rp-cb"><option value="">-- All Bank/Cash --</option>${cbAccounts.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>Party</label>
          <select id="rp-party"><option value="">-- All Parties --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>View Format</label>
          <select id="rp-view">
            <option value="DETAIL">Detail Register</option>
            <option value="PARTY">Party-Wise Summary</option>
            <option value="BROKER">Broker-Wise Summary</option>
            <option value="DATE">Date-Wise Summary</option>
            <option value="MODE">Mode-Wise Summary</option>
            <option value="SUMMARY">Bank/Cash Summary</option>
          </select>
        </div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="rp-show">🔍 Show (F4)</button>
        <button class="vb-btn pdf-btn" id="rp-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="rp-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="rp-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="rp-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:370px;" id="rp-out"></div>
    <div class="summary-strip" id="rp-sum"></div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastTableHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#rp-cf'), () => load());

  const load = async () => {
    const kind = root.querySelector('#rp-kind').value;
    const f = root.querySelector('#rp-from').value;
    const t = root.querySelector('#rp-to').value;
    const mode = root.querySelector('#rp-mode').value;
    const cb = root.querySelector('#rp-cb').value;
    const pid = root.querySelector('#rp-party').value;
    const view = root.querySelector('#rp-view').value;
    setTitle(`${kind} Report (${view}) - Multi-Company`);

    let url = `/api/reports/receipt-payment?company_ids=${getCids()}&kind=${kind}&from=${f}&to=${t}&pay_mode=${mode}`;
    if (cb) url += `&cb_id=${cb}`;
    if (pid) url += `&party_id=${pid}`;
    const raw = await Core.api(url);

    let totAmt = 0, totAdj = 0, totDiff = 0;
    raw.forEach(r => {
      totAmt += Number(r.total_amt || 0);
      totAdj += Number(r.adj_amt || 0);
      totDiff += Number(r.diff_amt || 0);
    });

    const metrics = ['total_amt', 'adj_amt', 'diff_amt'];
    if (view !== 'DETAIL') {
      const grp = view === 'PARTY'
        ? RepUtil.groupSum(raw, r => r.bill_party_id || r.party_name, r => r.party_name || 'MULTIPLE', metrics)
        : view === 'BROKER'
          ? RepUtil.groupSum(raw, r => r.broker_name || 'DIRECT', r => r.broker_name || 'DIRECT', metrics)
          : view === 'DATE'
            ? RepUtil.groupSum(raw, r => r.v_date, r => Core.fmtDate(r.v_date), metrics)
            : view === 'MODE'
              ? RepUtil.groupSum(raw, r => r.pay_mode || 'OTHER', r => r.pay_mode || 'OTHER', metrics)
              : RepUtil.groupSum(raw, r => r.cash_bank_name || 'CASH/BANK', r => r.cash_bank_name || 'CASH/BANK', metrics);
      const colLbl = view === 'PARTY' ? 'Party Name' : view === 'BROKER' ? 'Broker / Agent' : view === 'DATE' ? 'Date' : view === 'MODE' ? 'Pay Mode' : 'Bank / Cash A/c';
      lastHeaders = [colLbl, 'Entries', 'Total Amt', 'Adjusted Amt', 'Diff / Kasar'];
      lastNum = [1, 2, 3, 4];
      lastRows = grp.map(g => [g.label, g.cnt, RepUtil.round2(g.total_amt), RepUtil.round2(g.adj_amt), RepUtil.round2(g.diff_amt)]);
      lastTotals = ['TOTAL', raw.length, RepUtil.round2(totAmt), RepUtil.round2(totAdj), RepUtil.round2(totDiff)];
    } else {
      lastHeaders = ['Company', 'Type', 'Vou No', 'Date', 'Bank / Cash', 'Party Name', 'Broker', 'Mode', 'Chq No', 'Chq Bank', 'Amount', 'Adjusted', 'Diff', 'Remark'];
      lastNum = [10, 11, 12];
      lastRows = raw.map(r => [r.company_name || '', r.v_type, r.v_no, Core.fmtDate(r.v_date), r.cash_bank_name || '', r.party_name || '', r.broker_name || '', r.pay_mode || '', r.cheque_no || '', r.chq_bank || '', RepUtil.round2(r.total_amt), RepUtil.round2(r.adj_amt), RepUtil.round2(r.diff_amt), r.remark || '']);
      lastTotals = ['TOTAL', '', `${raw.length}`, '', '', '', '', '', '', '', RepUtil.round2(totAmt), RepUtil.round2(totAdj), RepUtil.round2(totDiff), ''];
    }

    lastSum = `Entries: ${raw.length} | Total Amount: Rs. ${Core.fmtNum(totAmt)} | Adjusted: Rs. ${Core.fmtNum(totAdj)} | Diff/Kasar: Rs. ${Core.fmtNum(totDiff)}`;
    lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    root.querySelector('#rp-out').innerHTML = lastTableHtml;
    root.querySelector('#rp-sum').textContent = lastSum;
  };

  const doXls = () => Core.exportExcel(`${root.querySelector('#rp-kind').value}_report.xls`, `${root.querySelector('#rp-kind').value} Report - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => Core.exportCsv(`${root.querySelector('#rp-kind').value}_report.csv`, lastHeaders, lastRows);
  const doPdf = () => RepUtil.openPrint(`${root.querySelector('#rp-kind').value} REPORT (${root.querySelector('#rp-view').value})`, `${RepUtil.companyLabel(getCids)} | ${Core.fmtDate(root.querySelector('#rp-from').value)} to ${Core.fmtDate(root.querySelector('#rp-to').value)}`, lastTableHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`${root.querySelector('#rp-kind').value} REPORT (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#rp-show').onclick = load;
  root.querySelector('#rp-kind').onchange = load;
  root.querySelector('#rp-mode').onchange = load;
  root.querySelector('#rp-view').onchange = load;
  root.querySelector('#rp-pdf').onclick = doPdf;
  root.querySelector('#rp-xls').onclick = doXls;
  root.querySelector('#rp-csv').onclick = doCsv;
  root.querySelector('#rp-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 5. PRODUCTION REPORT (Shared Across ALL Companies: Taka-Wise & Worker Shift-Wise)
MDI.register('prod_report', (root, setTitle, params, winKey) => {
  let kind = params.kind || 'taka';
  setTitle('Production Reports (Shared Across All Companies)');
  root.innerHTML = `
    <div class="vb-tabs">
      <div class="vb-tab ${kind === 'taka' ? 'active' : ''}" data-k="taka">🧵 Taka-Wise Production</div>
      <div class="vb-tab ${kind === 'worker' ? 'active' : ''}" data-k="worker">👷 Worker Shift-Wise Production</div>
    </div>
    <div class="info-strip" style="margin-bottom:6px;">🌐 Shared Production Pool — visible &amp; dispatchable from ALL companies.</div>
    <div class="vb-frame">
      <div class="vb-grid-form" id="pr-filters"></div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="pr-show">🔍 Show Report (F4)</button>
        <button class="vb-btn pdf-btn" id="pr-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="pr-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="pr-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="pr-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:370px;" id="pr-out"></div>
    <div class="summary-strip" id="pr-sum"></div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastTableHtml = '';

  const renderFilters = () => {
    const el = root.querySelector('#pr-filters');
    if (kind === 'taka') {
      el.innerHTML = `
        <div class="vb-field"><label>From</label><input id="pr-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To</label><input id="pr-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Status</label><select id="pr-st"><option value="ALL">All</option><option value="IN_STOCK">In Stock Only</option><option value="DISPATCHED">Dispatched Only</option></select></div>
        <div class="vb-field"><label>Shift</label><select id="pr-shift"><option value="">All</option><option value="DAY">DAY</option><option value="NIGHT">NIGHT</option></select></div>
        <div class="vb-field"><label>Sort</label><select id="pr-sort"><option value="ASC">Ascending Taka</option><option value="DESC">Latest First</option><option value="LOT">Lot-Wise</option><option value="SERIAL">Serial Order</option></select></div>
        <div class="vb-field"><label>Lot No</label><input id="pr-lot" placeholder="Optional" /></div>
        <div class="vb-field"><label>View Format</label>
          <select id="pr-view">
            <option value="DETAIL">Detail List</option>
            <option value="ITEM">Item-Wise Summary</option>
            <option value="LOT">Lot-Wise Summary</option>
            <option value="GRADE">Grade-Wise Summary</option>
            <option value="DATE">Date-Wise Summary</option>
          </select>
        </div>
      `;
    } else {
      el.innerHTML = `
        <div class="vb-field"><label>From</label><input id="pr-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To</label><input id="pr-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field"><label>Shift</label><select id="pr-shift"><option value="ALL">All Shifts</option><option value="DAY">DAY</option><option value="NIGHT">NIGHT</option></select></div>
        <div class="vb-field"><label>Worker / Karigar</label><select id="pr-kar"><option value="">-- All Workers --</option>${APP.karigars.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('')}</select></div>
        <div class="vb-field"><label>View Format</label>
          <select id="pr-view">
            <option value="DETAIL">Detail Register</option>
            <option value="WORKER">Worker-Wise Summary</option>
            <option value="SHIFT">Shift-Wise Summary</option>
            <option value="ITEM">Item-Wise Summary</option>
            <option value="DATE">Date-Wise Summary</option>
          </select>
        </div>
      `;
    }
  };

  const load = async () => {
    const f = root.querySelector('#pr-from').value;
    const t = root.querySelector('#pr-to').value;
    const view = root.querySelector('#pr-view').value;

    if (kind === 'taka') {
      const st = root.querySelector('#pr-st').value;
      const sh = root.querySelector('#pr-shift').value;
      const sort = root.querySelector('#pr-sort').value;
      const lot = root.querySelector('#pr-lot').value.trim();
      let url = `/api/taka-production?status=${st}&from=${f}&to=${t}&sort=${sort}`;
      if (sh) url += `&shift=${sh}`;
      if (lot) url += `&lot_no=${encodeURIComponent(lot)}`;
      const raw = await Core.api(url);

      const totM = raw.reduce((s, r) => s + Number(r.meters || 0), 0);
      const totW = raw.reduce((s, r) => s + Number(r.weight || 0), 0);
      if (view !== 'DETAIL') {
        const grp = view === 'ITEM'
          ? RepUtil.groupSum(raw, r => r.item_name || 'ITEM', r => r.item_name || 'ITEM', ['meters', 'weight'])
          : view === 'LOT'
            ? RepUtil.groupSum(raw, r => r.lot_no || 'NO LOT', r => r.lot_no || 'NO LOT', ['meters', 'weight'])
            : view === 'GRADE'
              ? RepUtil.groupSum(raw, r => r.grade || 'A', r => r.grade || 'A', ['meters', 'weight'])
              : RepUtil.groupSum(raw, r => r.prod_date, r => Core.fmtDate(r.prod_date), ['meters', 'weight']);
        lastHeaders = [view, 'Takas (Pcs)', 'Total Meters', 'Total Weight'];
        lastNum = [1, 2, 3];
        lastRows = grp.map(g => [g.label, g.cnt, RepUtil.round2(g.meters), RepUtil.round2(g.weight)]);
        lastTotals = ['TOTAL', raw.length, RepUtil.round2(totM), RepUtil.round2(totW)];
      } else {
        lastHeaders = ['Taka No', 'Date', 'Lot No', 'Item', 'Loom', 'Shift', 'Meters', 'Weight', 'Grade', 'Status', 'Challan'];
        lastNum = [6, 7];
        lastRows = raw.map(r => [r.taka_no, Core.fmtDate(r.prod_date), r.lot_no || '', r.item_name || '', r.loom_no || '', r.shift || '', RepUtil.round2(r.meters), RepUtil.round2(r.weight), r.grade || 'A', r.status, r.challan_no ? `${r.challan_no} (${r.challan_company_name || ''})` : '']);
        lastTotals = ['TOTAL', `${raw.length} Takas`, '', '', '', '', RepUtil.round2(totM), RepUtil.round2(totW), '', '', ''];
      }
      lastSum = `Taka Production: ${raw.length} pcs | Meters: ${Core.fmtNum(totM)} | Weight: ${Core.fmtNum(totW, 3)} kg`;
    } else {
      const sh = root.querySelector('#pr-shift').value;
      const kid = root.querySelector('#pr-kar').value;
      let url = `/api/worker-production?from=${f}&to=${t}&shift=${sh}`;
      if (kid) url += `&karigar_id=${kid}`;
      const raw = await Core.api(url);

      const totM = raw.reduce((s, r) => s + Number(r.meters || 0), 0);
      const totB = raw.reduce((s, r) => s + Number(r.bmtr || 0), 0);
      const totWg = raw.reduce((s, r) => s + Number(r.wage_amt || 0), 0);
      if (view !== 'DETAIL') {
        const grp = view === 'WORKER'
          ? RepUtil.groupSum(raw, r => r.karigar_name || r.worker_name || 'WORKER', r => r.karigar_name || r.worker_name || 'WORKER', ['meters', 'bmtr', 'weight', 'wage_amt'])
          : view === 'SHIFT'
            ? RepUtil.groupSum(raw, r => r.shift || 'DAY', r => r.shift || 'DAY', ['meters', 'bmtr', 'weight', 'wage_amt'])
            : view === 'ITEM'
              ? RepUtil.groupSum(raw, r => r.item_name || r.item_master_name || 'ITEM', r => r.item_name || r.item_master_name || 'ITEM', ['meters', 'bmtr', 'weight', 'wage_amt'])
              : RepUtil.groupSum(raw, r => r.prod_date, r => Core.fmtDate(r.prod_date), ['meters', 'bmtr', 'weight', 'wage_amt']);
        lastHeaders = [view, 'Entries', 'Meters', 'BMtr', 'Weight', 'Total Wage'];
        lastNum = [1, 2, 3, 4, 5];
        lastRows = grp.map(g => [g.label, g.cnt, RepUtil.round2(g.meters), RepUtil.round2(g.bmtr), RepUtil.round2(g.weight), RepUtil.round2(g.wage_amt)]);
        lastTotals = ['TOTAL', raw.length, RepUtil.round2(totM), RepUtil.round2(totB), '', RepUtil.round2(totWg)];
      } else {
        lastHeaders = ['Date', 'Shift', 'Worker / Karigar', 'Loom', 'Item', 'Meters', 'BMtr', 'Weight', 'Rate', 'Wage Amt'];
        lastNum = [5, 6, 7, 8, 9];
        lastRows = raw.map(r => [Core.fmtDate(r.prod_date), r.shift, r.karigar_name || r.worker_name || '', r.loom_no || '', r.item_name || r.item_master_name || '', RepUtil.round2(r.meters), RepUtil.round2(r.bmtr), RepUtil.round2(r.weight), RepUtil.round2(r.rate), RepUtil.round2(r.wage_amt)]);
        lastTotals = ['TOTAL', '', `${raw.length} Entries`, '', '', RepUtil.round2(totM), RepUtil.round2(totB), '', '', RepUtil.round2(totWg)];
      }
      lastSum = `Worker Production: ${raw.length} entries | Day/Main Mtr: ${Core.fmtNum(totM)} | B-Mtr: ${Core.fmtNum(totB)} | Total Wages: Rs. ${Core.fmtNum(totWg)}`;
    }

    lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    root.querySelector('#pr-out').innerHTML = lastTableHtml;
    root.querySelector('#pr-sum').textContent = lastSum;
  };

  root.querySelectorAll('.vb-tab').forEach(t => {
    t.onclick = () => {
      root.querySelectorAll('.vb-tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      kind = t.dataset.k;
      renderFilters();
      load();
    };
  });

  const doXls = () => Core.exportExcel(`production_${kind}.xls`, `Shared Production (${kind.toUpperCase()})`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => Core.exportCsv(`production_${kind}.csv`, lastHeaders, lastRows);
  const doPdf = () => RepUtil.openPrint(`SHARED PRODUCTION - ${kind.toUpperCase()}`, `All Companies Pool | ${Core.fmtDate(root.querySelector('#pr-from').value)} to ${Core.fmtDate(root.querySelector('#pr-to').value)}`, lastTableHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`PRODUCTION REPORT (${kind.toUpperCase()})`, lastSum);

  root.querySelector('#pr-show').onclick = load;
  root.querySelector('#pr-pdf').onclick = doPdf;
  root.querySelector('#pr-xls').onclick = doXls;
  root.querySelector('#pr-csv').onclick = doCsv;
  root.querySelector('#pr-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  renderFilters();
  load();
});

// 6. TRIAL BALANCE (Multi-Company)
MDI.register('trial_balance', (root, setTitle, params, winKey) => {
  setTitle('Trial Balance (Multi-Company)');
  root.innerHTML = `
    <div id="tb-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form" style="max-width:340px;">
        <div class="vb-field"><label>As On Date</label><input id="tb-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="tb-show">🔍 Refresh (F4)</button>
        <button class="vb-btn pdf-btn" id="tb-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="tb-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="tb-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="tb-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:420px;" id="tb-out"></div>
    <div class="summary-strip" id="tb-sum"></div>
  `;

  let lastHeaders = ['Group', 'Account Name', 'Debit (DB)', 'Credit (CR)'], lastRows = [], lastTotals = null, lastSum = '', lastTableHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#tb-cf'), () => load());

  const load = async () => {
    const to = root.querySelector('#tb-to').value;
    const rows = await Core.api(`/api/reports/trial-balance?company_ids=${getCids()}&to=${to}`);
    let db = 0, cr = 0;
    lastRows = rows.map(r => { db += r.debit; cr += r.credit; return [r.group_name, r.name, RepUtil.round2(r.debit), RepUtil.round2(r.credit)]; });
    lastTotals = ['TOTAL', `${rows.length} Accounts`, RepUtil.round2(db), RepUtil.round2(cr)];
    lastSum = `Total Debit: Rs. ${Core.fmtNum(db)} | Total Credit: Rs. ${Core.fmtNum(cr)} | Difference: Rs. ${Core.fmtNum(db - cr)}`;
    lastTableHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, [2, 3], lastTotals);
    root.querySelector('#tb-out').innerHTML = lastTableHtml;
    root.querySelector('#tb-sum').textContent = lastSum;
  };

  const doXls = () => Core.exportExcel('trial_balance.xls', `Trial Balance - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doPdf = () => RepUtil.openPrint('TRIAL BALANCE', `${RepUtil.companyLabel(getCids)} | As On ${Core.fmtDate(root.querySelector('#tb-to').value)}`, lastTableHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`TRIAL BALANCE (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#tb-show').onclick = load;
  root.querySelector('#tb-pdf').onclick = doPdf;
  root.querySelector('#tb-xls').onclick = doXls;
  root.querySelector('#tb-csv').onclick = () => Core.exportCsv('trial_balance.csv', lastHeaders, lastRows);
  root.querySelector('#tb-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 7. TRADING & PROFIT / LOSS ACCOUNT (Multi-Company)
MDI.register('profit_loss', (root, setTitle, params, winKey) => {
  setTitle('Trading & Profit / Loss Account (Multi-Company)');
  root.innerHTML = `
    <div id="pl-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form" style="max-width:340px;">
        <div class="vb-field"><label>As On Date</label><input id="pl-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="pl-show">🔍 Refresh (F4)</button>
        <button class="vb-btn pdf-btn" id="pl-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="pl-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn wa-owner-btn" id="pl-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div id="pl-out"></div>
    <div class="summary-strip" id="pl-sum"></div>
  `;

  let exp = [], inc = [], netProfit = 0, lastSum = '', lastHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#pl-cf'), () => load());

  const load = async () => {
    const rows = await Core.api(`/api/reports/trial-balance?company_ids=${getCids()}&to=${root.querySelector('#pl-to').value}`);
    const expGroups = [8, 9, 19];
    const incGroups = [11, 12, 22];
    exp = rows.filter(r => expGroups.includes(r.group_id));
    inc = rows.filter(r => incGroups.includes(r.group_id));
    const totExp = exp.reduce((s, r) => s + r.debit - r.credit, 0);
    const totInc = inc.reduce((s, r) => s + r.credit - r.debit, 0);
    netProfit = totInc - totExp;

    lastHtml = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="vb-frame"><div class="vb-frame-title">Expenses / Purchase (Debit)</div>
        <table class="vb-table">${exp.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(r.debit - r.credit)}</td></tr>`).join('')}
        ${netProfit >= 0 ? `<tr style="background:#c8e6c9;font-weight:bold;"><td>Net Profit</td><td class="num">${Core.fmtNum(netProfit)}</td></tr>` : ''}</table>
      </div>
      <div class="vb-frame"><div class="vb-frame-title">Income / Sales (Credit)</div>
        <table class="vb-table">${inc.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(r.credit - r.debit)}</td></tr>`).join('')}
        ${netProfit < 0 ? `<tr style="background:#ffcdd2;font-weight:bold;"><td>Net Loss</td><td class="num">${Core.fmtNum(Math.abs(netProfit))}</td></tr>` : ''}</table>
      </div>
    </div>`;
    lastSum = `Total Income: Rs. ${Core.fmtNum(totInc)} | Total Expense: Rs. ${Core.fmtNum(totExp)} | ${netProfit >= 0 ? 'NET PROFIT' : 'NET LOSS'}: Rs. ${Core.fmtNum(Math.abs(netProfit))}`;
    root.querySelector('#pl-out').innerHTML = lastHtml;
    root.querySelector('#pl-sum').textContent = lastSum;
  };

  const doXls = () => {
    const outRows = [];
    const len = Math.max(exp.length, inc.length);
    for (let i = 0; i < len; i++) {
      outRows.push([exp[i]?.name || '', exp[i] ? RepUtil.round2(exp[i].debit - exp[i].credit) : '', inc[i]?.name || '', inc[i] ? RepUtil.round2(inc[i].credit - inc[i].debit) : '']);
    }
    Core.exportExcel('profit_loss.xls', `Profit & Loss - ${RepUtil.companyLabel(getCids)}`, ['Expense / Purchase', 'Amount (Dr)', 'Income / Sales', 'Amount (Cr)'], outRows, [netProfit >= 0 ? 'Net Profit' : '', netProfit >= 0 ? RepUtil.round2(netProfit) : '', netProfit < 0 ? 'Net Loss' : '', netProfit < 0 ? RepUtil.round2(Math.abs(netProfit)) : '']);
  };
  const doPdf = () => RepUtil.openPrint('PROFIT & LOSS ACCOUNT', `${RepUtil.companyLabel(getCids)} | As On ${Core.fmtDate(root.querySelector('#pl-to').value)}`, lastHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`PROFIT & LOSS (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#pl-show').onclick = load;
  root.querySelector('#pl-pdf').onclick = doPdf;
  root.querySelector('#pl-xls').onclick = doXls;
  root.querySelector('#pl-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 8. BALANCE SHEET (Multi-Company)
MDI.register('balance_sheet', (root, setTitle, params, winKey) => {
  setTitle('Balance Sheet (Multi-Company)');
  root.innerHTML = `
    <div id="bs-cf"></div>
    <div class="vb-frame">
      <div class="vb-grid-form" style="max-width:340px;">
        <div class="vb-field"><label>As On Date</label><input id="bs-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="bs-show">🔍 Refresh (F4)</button>
        <button class="vb-btn pdf-btn" id="bs-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="bs-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn wa-owner-btn" id="bs-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div id="bs-out"></div>
    <div class="summary-strip" id="bs-sum"></div>
  `;

  let liab = [], assets = [], lastSum = '', lastHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#bs-cf'), () => load());

  const load = async () => {
    const rows = await Core.api(`/api/reports/trial-balance?company_ids=${getCids()}&to=${root.querySelector('#bs-to').value}`);
    const liabGroups = [2, 3, 6, 15, 18, 20, 23, 26, 28, 29];
    const assetGroups = [1, 4, 5, 7, 10, 13, 14, 16, 24, 25, 27];
    liab = rows.filter(r => liabGroups.includes(r.group_id));
    assets = rows.filter(r => assetGroups.includes(r.group_id));
    const totL = liab.reduce((s, r) => s + Math.abs(r.net_bal), 0);
    const totA = assets.reduce((s, r) => s + Math.abs(r.net_bal), 0);

    lastHtml = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="vb-frame"><div class="vb-frame-title">Liabilities &amp; Capital</div>
        <table class="vb-table">${liab.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(Math.abs(r.net_bal))}</td></tr>`).join('')}
        <tr style="background:#fffde7;font-weight:bold;"><td>Total Liabilities</td><td class="num">${Core.fmtNum(totL)}</td></tr></table>
      </div>
      <div class="vb-frame"><div class="vb-frame-title">Assets</div>
        <table class="vb-table">${assets.map(r => `<tr><td>${Core.esc(r.name)}</td><td class="num">${Core.fmtNum(Math.abs(r.net_bal))}</td></tr>`).join('')}
        <tr style="background:#fffde7;font-weight:bold;"><td>Total Assets</td><td class="num">${Core.fmtNum(totA)}</td></tr></table>
      </div>
    </div>`;
    lastSum = `Total Liabilities: Rs. ${Core.fmtNum(totL)} | Total Assets: Rs. ${Core.fmtNum(totA)} | Diff: Rs. ${Core.fmtNum(totA - totL)}`;
    root.querySelector('#bs-out').innerHTML = lastHtml;
    root.querySelector('#bs-sum').textContent = lastSum;
  };

  const doXls = () => {
    const outRows = [];
    const len = Math.max(liab.length, assets.length);
    for (let i = 0; i < len; i++) {
      outRows.push([liab[i]?.name || '', liab[i] ? RepUtil.round2(Math.abs(liab[i].net_bal)) : '', assets[i]?.name || '', assets[i] ? RepUtil.round2(Math.abs(assets[i].net_bal)) : '']);
    }
    Core.exportExcel('balance_sheet.xls', `Balance Sheet - ${RepUtil.companyLabel(getCids)}`, ['Liabilities & Capital', 'Amount', 'Assets', 'Amount'], outRows);
  };
  const doPdf = () => RepUtil.openPrint('BALANCE SHEET', `${RepUtil.companyLabel(getCids)} | As On ${Core.fmtDate(root.querySelector('#bs-to').value)}`, lastHtml, lastSum, doXls, lastSum);
  const doWa = () => RepUtil.sendOwnerWa(`BALANCE SHEET (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#bs-show').onclick = load;
  root.querySelector('#bs-pdf').onclick = doPdf;
  root.querySelector('#bs-xls').onclick = doXls;
  root.querySelector('#bs-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

// 9. COMPLETE GST REPORT SUITE (All 9 Reports + Multi-Company + PDF/XLS/CSV/WA)
MDI.register('gst_reports', (root, setTitle, params, winKey) => {
  let kind = params.kind || 'gstr1';
  setTitle('GST Reports Suite (GSTR-1/2/3B/9, HSN, Rate, Party, CDNR, E-Way)');

  root.innerHTML = `
    <div id="gst-cf"></div>
    <div class="vb-tabs">
      <div class="vb-tab ${kind === 'gstr1' ? 'active' : ''}" data-k="gstr1">GSTR-1 (Sales)</div>
      <div class="vb-tab ${kind === 'gstr2' ? 'active' : ''}" data-k="gstr2">GSTR-2 (Pur ITC)</div>
      <div class="vb-tab ${kind === 'gstr3b' ? 'active' : ''}" data-k="gstr3b">GSTR-3B</div>
      <div class="vb-tab ${kind === 'gstr9' ? 'active' : ''}" data-k="gstr9">GSTR-9 (Annual)</div>
      <div class="vb-tab ${kind === 'hsn' ? 'active' : ''}" data-k="hsn">HSN Summary</div>
      <div class="vb-tab ${kind === 'ratewise' ? 'active' : ''}" data-k="ratewise">Rate-Wise</div>
      <div class="vb-tab ${kind === 'partywise' ? 'active' : ''}" data-k="partywise">Party-Wise</div>
      <div class="vb-tab ${kind === 'cdnr' ? 'active' : ''}" data-k="cdnr">CDNR (Cr/Dr Note)</div>
      <div class="vb-tab ${kind === 'eway' ? 'active' : ''}" data-k="eway">E-Way / E-Inv</div>
    </div>
    <div class="vb-frame">
      <div class="vb-grid-form">
        <div class="vb-field"><label>From Date</label><input id="gst-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="gst-to" type="date" value="${Core.today()}" /></div>
        <div class="vb-field" id="gst-dt-wrap" style="display:none;"><label>Summary Of</label>
          <select id="gst-dt"><option value="SAL">Sales (Outward)</option><option value="PUR">Purchase (Inward)</option></select>
        </div>
        <div class="vb-field" id="gst-b2b-wrap"><label>Supply Filter</label>
          <select id="gst-b2b"><option value="ALL">All (B2B + B2C)</option><option value="B2B">B2B (With GSTIN)</option><option value="B2C">B2C (Unregistered)</option></select>
        </div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="gst-run">🔍 Generate (F4)</button>
        <button class="vb-btn pdf-btn" id="gst-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="gst-xls">📗 Excel .xls (F7)</button>
        <button class="vb-btn" id="gst-csv">📊 CSV</button>
        <button class="vb-btn wa-owner-btn" id="gst-wa">👔 WA Owner (F6)</button>
      </div>
    </div>
    <div id="gst-out" class="vb-table-wrap" style="max-height:365px;"></div>
    <div class="summary-strip" id="gst-sum"></div>
  `;

  let lastHeaders = [], lastRows = [], lastNum = [], lastTotals = null, lastSum = '', lastHtml = '';
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#gst-cf'), () => run());

  const syncFilterVisibility = () => {
    root.querySelector('#gst-dt-wrap').style.display = ['hsn', 'ratewise', 'partywise'].includes(kind) ? 'flex' : 'none';
    root.querySelector('#gst-b2b-wrap').style.display = ['gstr1', 'gstr2'].includes(kind) ? 'flex' : 'none';
  };

  const run = async () => {
    syncFilterVisibility();
    const f = root.querySelector('#gst-from').value;
    const t = root.querySelector('#gst-to').value;
    const dt = root.querySelector('#gst-dt').value;
    const b2b = root.querySelector('#gst-b2b').value;
    const url = `/api/reports/gst?company_ids=${getCids()}&kind=${kind}&from=${f}&to=${t}&doc_type=${dt}`;
    const data = await Core.api(url);

    if (kind === 'gstr1' || kind === 'gstr2' || kind === 'cdnr' || kind === 'eway') {
      let rows = Array.isArray(data) ? data : [];
      if (['gstr1', 'gstr2'].includes(kind)) {
        if (b2b === 'B2B') rows = rows.filter(r => r.party_gstin && r.party_gstin.trim());
        else if (b2b === 'B2C') rows = rows.filter(r => !r.party_gstin || !r.party_gstin.trim());
      }
      let tx = 0, cg = 0, sg = 0, ig = 0, nt = 0;
      rows.forEach(r => {
        tx += Number(r.taxable_amt || 0); cg += Number(r.cgst_amt || 0);
        sg += Number(r.sgst_amt || 0); ig += Number(r.igst_amt || 0); nt += Number(r.net_amt || 0);
      });
      if (kind === 'eway') {
        lastHeaders = ['Company', 'Inv No', 'Date', 'Party', 'GSTIN', 'POS', 'Transport', 'LR No', 'Vehicle', 'E-Way No', 'IRN', 'Taxable', 'Total'];
        lastNum = [11, 12];
        lastRows = rows.map(r => [r.company_name || '', r.inv_no, Core.fmtDate(r.inv_date), r.party_name, r.party_gstin || '', r.place_of_supply_code || '', r.transport_name || '', r.lr_no || '', r.vehicle_no || '', r.eway_no || '', r.irn_no || '', RepUtil.round2(r.taxable_amt), RepUtil.round2(r.net_amt)]);
        lastTotals = ['TOTAL', `${rows.length}`, '', '', '', '', '', '', '', '', '', RepUtil.round2(tx), RepUtil.round2(nt)];
      } else {
        lastHeaders = ['Company', 'Inv No', 'Date', 'Doc Type', 'Party', 'GSTIN', 'B2B/C', 'POS', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'];
        lastNum = [8, 9, 10, 11, 12];
        lastRows = rows.map(r => [r.company_name || '', r.inv_no, Core.fmtDate(r.inv_date), r.doc_type, r.party_name, r.party_gstin || '', r.party_gstin ? 'B2B' : 'B2C', r.place_of_supply_code || '', RepUtil.round2(r.taxable_amt), RepUtil.round2(r.cgst_amt), RepUtil.round2(r.sgst_amt), RepUtil.round2(r.igst_amt), RepUtil.round2(r.net_amt)]);
        lastTotals = ['TOTAL', `${rows.length}`, '', '', '', '', '', '', RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(nt)];
      }
      lastSum = `${kind.toUpperCase()}: ${rows.length} bills | Taxable: Rs. ${Core.fmtNum(tx)} | CGST: ${Core.fmtNum(cg)} | SGST: ${Core.fmtNum(sg)} | IGST: ${Core.fmtNum(ig)} | Total: Rs. ${Core.fmtNum(nt)}`;
      lastHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    } else if (kind === 'hsn') {
      const rows = Array.isArray(data) ? data : [];
      let qty = 0, wt = 0, tx = 0, cg = 0, sg = 0, ig = 0, val = 0;
      lastHeaders = ['HSN Code', 'Unit', 'GST %', 'Total Qty', 'Total Wt', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Value'];
      lastNum = [2, 3, 4, 5, 6, 7, 8, 9];
      lastRows = rows.map(r => {
        qty += Number(r.tot_qty || 0); wt += Number(r.tot_wt || 0); tx += Number(r.tot_taxable || 0);
        cg += Number(r.tot_cgst || 0); sg += Number(r.tot_sgst || 0); ig += Number(r.tot_igst || 0); val += Number(r.tot_val || 0);
        return [r.hsn_code, r.unit_name || '', Number(r.gst_rate || 0), RepUtil.round2(r.tot_qty), RepUtil.round2(r.tot_wt), RepUtil.round2(r.tot_taxable), RepUtil.round2(r.tot_cgst), RepUtil.round2(r.tot_sgst), RepUtil.round2(r.tot_igst), RepUtil.round2(r.tot_val)];
      });
      lastTotals = ['TOTAL', '', '', RepUtil.round2(qty), RepUtil.round2(wt), RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(val)];
      lastSum = `HSN (${dt}): ${rows.length} codes | Taxable: Rs. ${Core.fmtNum(tx)} | Total GST: Rs. ${Core.fmtNum(cg + sg + ig)} | Value: Rs. ${Core.fmtNum(val)}`;
      lastHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    } else if (kind === 'ratewise') {
      const rows = Array.isArray(data) ? data : [];
      let tx = 0, cg = 0, sg = 0, ig = 0, val = 0;
      lastHeaders = ['GST Rate %', 'Bills', 'Total Qty', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Value'];
      lastNum = [0, 1, 2, 3, 4, 5, 6, 7];
      lastRows = rows.map(r => {
        tx += Number(r.tot_taxable || 0); cg += Number(r.tot_cgst || 0); sg += Number(r.tot_sgst || 0); ig += Number(r.tot_igst || 0); val += Number(r.tot_val || 0);
        return [Number(r.gst_rate || 0), Number(r.bills || 0), RepUtil.round2(r.tot_qty), RepUtil.round2(r.tot_taxable), RepUtil.round2(r.tot_cgst), RepUtil.round2(r.tot_sgst), RepUtil.round2(r.tot_igst), RepUtil.round2(r.tot_val)];
      });
      lastTotals = ['TOTAL', '', '', RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(val)];
      lastSum = `Rate-Wise (${dt}) | Taxable: Rs. ${Core.fmtNum(tx)} | Total GST: Rs. ${Core.fmtNum(cg + sg + ig)} | Value: Rs. ${Core.fmtNum(val)}`;
      lastHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    } else if (kind === 'partywise') {
      const rows = Array.isArray(data) ? data : [];
      let tx = 0, cg = 0, sg = 0, ig = 0, val = 0;
      lastHeaders = ['Party Name', 'GSTIN', 'State', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Value'];
      lastNum = [3, 4, 5, 6, 7, 8];
      lastRows = rows.map(r => {
        tx += Number(r.tot_taxable || 0); cg += Number(r.tot_cgst || 0); sg += Number(r.tot_sgst || 0); ig += Number(r.tot_igst || 0); val += Number(r.tot_val || 0);
        return [r.party_name, r.party_gstin || 'B2C', r.state_name || '', Number(r.bills || 0), RepUtil.round2(r.tot_taxable), RepUtil.round2(r.tot_cgst), RepUtil.round2(r.tot_sgst), RepUtil.round2(r.tot_igst), RepUtil.round2(r.tot_val)];
      });
      lastTotals = ['TOTAL', `${rows.length} Parties`, '', '', RepUtil.round2(tx), RepUtil.round2(cg), RepUtil.round2(sg), RepUtil.round2(ig), RepUtil.round2(val)];
      lastSum = `Party-Wise (${dt}): ${rows.length} parties | Taxable: Rs. ${Core.fmtNum(tx)} | GST: Rs. ${Core.fmtNum(cg + sg + ig)} | Value: Rs. ${Core.fmtNum(val)}`;
      lastHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);
    } else if (kind === 'gstr3b' || kind === 'gstr9') {
      const os = data.outward_sal || { cnt: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, net: 0 };
      const or = data.outward_ret || { cnt: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, net: 0 };
      const ip = data.inward_pur || { cnt: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, net: 0 };
      const ir = data.inward_ret || { cnt: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, net: 0 };
      const outCg = os.cgst - or.cgst, outSg = os.sgst - or.sgst, outIg = os.igst - or.igst;
      const inCg = ip.cgst - ir.cgst, inSg = ip.sgst - ir.sgst, inIg = ip.igst - ir.igst;
      const netCg = outCg - inCg, netSg = outSg - inSg, netIg = outIg - inIg;

      lastHeaders = ['Section', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'];
      lastNum = [1, 2, 3, 4, 5, 6];
      lastRows = [
        ['3.1 Outward Taxable Supplies (Sales)', os.cnt, RepUtil.round2(os.taxable), RepUtil.round2(os.cgst), RepUtil.round2(os.sgst), RepUtil.round2(os.igst), RepUtil.round2(os.net)],
        ['3.1 Less: Sales Returns (Credit Notes)', or.cnt, RepUtil.round2(or.taxable), RepUtil.round2(or.cgst), RepUtil.round2(or.sgst), RepUtil.round2(or.igst), RepUtil.round2(or.net)],
        ['4. Eligible ITC (Inward Purchases)', ip.cnt, RepUtil.round2(ip.taxable), RepUtil.round2(ip.cgst), RepUtil.round2(ip.sgst), RepUtil.round2(ip.igst), RepUtil.round2(ip.net)],
        ['4. Less: Purchase Returns (Debit Notes)', ir.cnt, RepUtil.round2(ir.taxable), RepUtil.round2(ir.cgst), RepUtil.round2(ir.sgst), RepUtil.round2(ir.igst), RepUtil.round2(ir.net)]
      ];
      lastTotals = ['NET GST PAYABLE / (ITC CREDIT)', '-', RepUtil.round2((os.taxable - or.taxable) - (ip.taxable - ir.taxable)), RepUtil.round2(netCg), RepUtil.round2(netSg), RepUtil.round2(netIg), RepUtil.round2(netCg + netSg + netIg)];
      lastHtml = RepUtil.tableFromArrays(lastHeaders, lastRows, lastNum, lastTotals);

      if (kind === 'gstr9' && Array.isArray(data.by_month) && data.by_month.length) {
        const mHeaders = ['Month', 'Doc Type', 'Bills', 'Taxable', 'CGST', 'SGST', 'IGST', 'Net Amt'];
        const mRows = data.by_month.map(m => [m.ym, m.doc_type, m.cnt, RepUtil.round2(m.taxable), RepUtil.round2(m.cgst), RepUtil.round2(m.sgst), RepUtil.round2(m.igst), RepUtil.round2(m.net)]);
        lastHtml += `<div class="vb-frame-title" style="margin-top:10px;padding:0 4px;">Month-Wise Annual Breakup (GSTR-9)</div>` + RepUtil.tableFromArrays(mHeaders, mRows, [2, 3, 4, 5, 6, 7]);
      }
      lastSum = `${kind.toUpperCase()} | Outward GST: Rs. ${Core.fmtNum(outCg + outSg + outIg)} | Input ITC: Rs. ${Core.fmtNum(inCg + inSg + inIg)} | Net Payable/(Credit): Rs. ${Core.fmtNum(netCg + netSg + netIg)}`;
    }

    root.querySelector('#gst-out').innerHTML = lastHtml;
    root.querySelector('#gst-sum').textContent = lastSum;
  };

  root.querySelectorAll('.vb-tab').forEach(t => {
    t.onclick = () => {
      root.querySelectorAll('.vb-tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      kind = t.dataset.k;
      run();
    };
  });

  const doXls = () => Core.exportExcel(`gst_${kind}_${Core.today()}.xls`, `${kind.toUpperCase()} - ${RepUtil.companyLabel(getCids)}`, lastHeaders, lastRows, lastTotals);
  const doCsv = () => {
    if (!lastRows.length) return Core.toast('No rows to export!', true);
    Core.exportCsv(`gst_${kind}_${Core.today()}.csv`, lastHeaders, lastRows);
  };
  const doPdf = () => {
    const f = root.querySelector('#gst-from').value, t = root.querySelector('#gst-to').value;
    RepUtil.openPrint(`GST REPORT — ${kind.toUpperCase()}`, `${RepUtil.companyLabel(getCids)} | ${Core.fmtDate(f)} to ${Core.fmtDate(t)}`, lastHtml, lastSum, doXls, `${kind.toUpperCase()} - ${RepUtil.companyLabel(getCids)}\n${lastSum}`);
  };
  const doWa = () => RepUtil.sendOwnerWa(`GST ${kind.toUpperCase()} (${RepUtil.companyLabel(getCids)})`, lastSum);

  root.querySelector('#gst-run').onclick = run;
  root.querySelector('#gst-dt').onchange = run;
  root.querySelector('#gst-b2b').onchange = run;
  root.querySelector('#gst-pdf').onclick = doPdf;
  root.querySelector('#gst-xls').onclick = doXls;
  root.querySelector('#gst-csv').onclick = doCsv;
  root.querySelector('#gst-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: run, F5: doPdf, F6: doWa, F7: doXls });
  run();
});
