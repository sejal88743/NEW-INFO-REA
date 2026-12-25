// Inventory / Stock Status (Multi-Company + Shared Taka Pool) & Textile Production (Beam + Patia)
MDI.register('stock_status', (root, setTitle, params, winKey) => {
  setTitle('Stock Status, Valuation & Shared Taka Pool');
  root.innerHTML = `
    <div id="st-cf"></div>
    <div class="vb-actions">
      <button class="vb-btn primary" id="st-ref">🔄 Refresh (F4)</button>
      <button class="vb-btn pdf-btn" id="st-pdf">📄 PDF / Print (F5)</button>
      <button class="vb-btn xls-btn" id="st-xls">📗 Excel .xls (F7)</button>
      <button class="vb-btn" id="st-csv">📊 CSV</button>
      <button class="vb-btn wa-owner-btn" id="st-wa">👔 WA Owner (F6)</button>
    </div>
    <div class="info-strip" style="margin-bottom:6px;">🌐 "Shared Taka" columns show live IN_STOCK production visible across ALL companies.</div>
    <div class="vb-table-wrap" style="max-height:420px;" id="st-out"></div>
    <div class="summary-strip" id="st-sum"></div>
  `;

  let rows = [], totVal = 0, totSharedPcs = 0, totSharedMtr = 0;
  const headers = ['Code', 'Item Name', 'HSN', 'Unit', 'Opening', 'Inward (+)', 'Outward (-)', 'Closing Qty', 'Pur Rate', 'Stock Value', 'Shared Taka Pcs', 'Shared Taka Mtr'];
  const getCids = Core.renderCompanyFilterBar(root.querySelector('#st-cf'), () => load());

  const makeRows = () => rows.map(r => [r.code || '', r.name, r.hsn_code || '', r.unit_name || '', Number(r.opening_qty || 0), Number(r.in_qty || 0), Number(r.out_qty || 0), Number(r.closing_qty || 0), Number(r.purchase_rate || 0), Number(r.stock_value || 0), Number(r.shared_taka_pcs || 0), Number(r.shared_taka_mtrs || 0)]);

  const load = async () => {
    rows = await Core.api(`/api/reports/stock-status?company_ids=${getCids()}`);
    totVal = 0; totSharedPcs = 0; totSharedMtr = 0;
    const bodyHtml = rows.map(r => {
      totVal += Number(r.stock_value || 0);
      totSharedPcs += Number(r.shared_taka_pcs || 0);
      totSharedMtr += Number(r.shared_taka_mtrs || 0);
      return `<tr>
        <td>${Core.esc(r.code)}</td><td><b>${Core.esc(r.name)}</b></td><td>${Core.esc(r.hsn_code)}</td><td>${Core.esc(r.unit_name)}</td>
        <td class="num">${Core.fmtNum(r.opening_qty)}</td><td class="num">${Core.fmtNum(r.in_qty)}</td><td class="num">${Core.fmtNum(r.out_qty)}</td>
        <td class="num"><b>${Core.fmtNum(r.closing_qty)}</b></td><td class="num">${Core.fmtNum(r.purchase_rate)}</td>
        <td class="num"><b>${Core.fmtNum(r.stock_value)}</b></td>
        <td class="num" style="background:#e8f5e9;font-weight:bold;">${r.shared_taka_pcs || 0}</td>
        <td class="num" style="background:#e8f5e9;font-weight:bold;">${Core.fmtNum(r.shared_taka_mtrs || 0)}</td>
      </tr>`;
    }).join('');
    root.querySelector('#st-out').innerHTML = `<table class="vb-table"><thead><tr>${headers.map((h, i) => `<th class="${i >= 4 ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
    root.querySelector('#st-sum').textContent = `Items: ${rows.length} | Closing Stock Valuation: Rs. ${Core.fmtNum(totVal)} | Shared Taka Stock: ${totSharedPcs} pcs (${Core.fmtNum(totSharedMtr)} mtr)`;
  };

  const doXls = () => Core.exportExcel('stock_status.xls', 'Stock Status & Shared Taka Pool', headers, makeRows(), ['TOTAL', `${rows.length} Items`, '', '', '', '', '', '', '', Number(totVal.toFixed(2)), totSharedPcs, Number(totSharedMtr.toFixed(2))]);
  const doPdf = () => {
    const html = `<div class="print-sheet landscape-wide"><h2 style="text-align:center;">STOCK VALUATION &amp; SHARED TAKA POOL</h2>${root.querySelector('#st-out').innerHTML}<div class="summary-strip">${Core.esc(root.querySelector('#st-sum').textContent)}</div></div>`;
    Core.showPrintHtml('Stock Status - PDF', html, null, { onXls: doXls });
  };
  const doWa = () => Core.openWhatsAppModal({ doc_type: 'REPORT', doc_no: 'STOCK', recipient_type: 'OWNER', message: `*STOCK REPORT*\n${root.querySelector('#st-sum').textContent}` });

  root.querySelector('#st-ref').onclick = load;
  root.querySelector('#st-xls').onclick = doXls;
  root.querySelector('#st-csv').onclick = () => Core.exportCsv('stock_status.csv', headers, makeRows());
  root.querySelector('#st-pdf').onclick = doPdf;
  root.querySelector('#st-wa').onclick = doWa;
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F6: doWa, F7: doXls });
  load();
});

MDI.register('beam_entry', (root, setTitle) => {
  setTitle('Beam Entry & Shortage (Shared)');
  const load = async () => {
    const rows = await Core.api('/api/beams');
    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">New Beam Entry</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Beam No *</label><input id="bm-no" /></div>
          <div class="vb-field"><label>Load Date *</label><input id="bm-dt" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Khata</label><select id="bm-kh"><option value="">--</option>${APP.khatas.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('')}</select></div>
          <div class="vb-field"><label>Item</label><select id="bm-it"><option value="">--</option>${APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('')}</select></div>
          <div class="vb-field"><label>Loom No</label><input id="bm-loom" /></div>
          <div class="vb-field"><label>Ends</label><input id="bm-ends" type="number" value="0" /></div>
          <div class="vb-field"><label>Total Mtr</label><input id="bm-tmtr" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Received Mtr</label><input id="bm-rmtr" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Net Weight</label><input id="bm-wt" type="number" step="0.01" value="0" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="bm-save">💾 Save Beam</button>
          <button class="vb-btn xls-btn" id="bm-xls">📗 Excel .xls</button>
        </div>
      </div>
      <div class="vb-table-wrap"><table class="vb-table"><thead><tr><th>Beam No</th><th>Date</th><th>Loom</th><th>Item</th><th class="num">Tot Mtr</th><th class="num">Rec Mtr</th><th class="num">Shortage %</th><th>Del</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td><b>${Core.esc(r.beam_no)}</b></td><td>${Core.fmtDate(r.load_date)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.item_name)}</td><td class="num">${r.tot_mtr}</td><td class="num">${r.rec_mtr}</td><td class="num">${r.shortage_pct}%</td><td><button class="vb-btn danger" onclick="window._bmDel(${r.id})">Del</button></td></tr>`).join('')}</tbody></table></div>
    `;
    root.querySelector('#bm-save').onclick = async () => {
      const beam_no = root.querySelector('#bm-no').value.trim();
      if (!beam_no) return Core.toast('Beam No required!', true);
      await Core.api('/api/beams', { method: 'POST', body: { beam_no, load_date: root.querySelector('#bm-dt').value, khata_id: root.querySelector('#bm-kh').value || null, item_id: root.querySelector('#bm-it').value || null, loom_no: root.querySelector('#bm-loom').value, ends: Number(root.querySelector('#bm-ends').value), tot_mtr: Number(root.querySelector('#bm-tmtr').value), rec_mtr: Number(root.querySelector('#bm-rmtr').value), net_weight: Number(root.querySelector('#bm-wt').value) } });
      Core.toast('Beam saved!');
      load();
    };
    root.querySelector('#bm-xls').onclick = () => Core.exportExcel('beam_register.xls', 'Beam Register', ['Beam No', 'Date', 'Loom', 'Item', 'Tot Mtr', 'Rec Mtr', 'Shortage %'], rows.map(r => [r.beam_no, Core.fmtDate(r.load_date), r.loom_no, r.item_name, Number(r.tot_mtr), Number(r.rec_mtr), Number(r.shortage_pct)]));
  };
  window._bmDel = async id => { await Core.api(`/api/beams/${id}`, { method: 'DELETE' }); Core.toast('Beam deleted'); load(); };
  load();
});

MDI.register('patia_entry', (root, setTitle) => {
  setTitle('Patia Loom Production Register (Shared)');
  const load = async () => {
    const rows = await Core.api('/api/patia');
    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Daily Patia / Loom Meter Entry</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Date *</label><input id="pt-dt" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Karigar</label><select id="pt-kar"><option value="">--</option>${APP.karigars.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('')}</select></div>
          <div class="vb-field"><label>Loom No *</label><input id="pt-loom" /></div>
          <div class="vb-field"><label>Item</label><select id="pt-it"><option value="">--</option>${APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('')}</select></div>
          <div class="vb-field"><label>Day Mtr</label><input id="pt-mtr" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Night (B) Mtr</label><input id="pt-bmtr" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Rate / Mtr</label><input id="pt-rt" type="number" step="0.01" value="0" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="pt-save">💾 Save Patia</button>
          <button class="vb-btn xls-btn" id="pt-xls">📗 Excel .xls</button>
        </div>
      </div>
      <div class="vb-table-wrap"><table class="vb-table"><thead><tr><th>Date</th><th>Karigar</th><th>Loom</th><th>Item</th><th class="num">Mtr</th><th class="num">BMtr</th><th class="num">Wage</th><th>Del</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${Core.fmtDate(r.entry_date)}</td><td>${Core.esc(r.karigar_name)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.item_name)}</td><td class="num">${r.mtr}</td><td class="num">${r.bmtr}</td><td class="num">${Core.fmtNum(r.wage_amt)}</td><td><button class="vb-btn danger" onclick="window._ptDel(${r.id})">Del</button></td></tr>`).join('')}</tbody></table></div>
    `;
    root.querySelector('#pt-save').onclick = async () => {
      const loom_no = root.querySelector('#pt-loom').value.trim();
      if (!loom_no) return Core.toast('Loom No required!', true);
      await Core.api('/api/patia', { method: 'POST', body: { entry_date: root.querySelector('#pt-dt').value, karigar_id: root.querySelector('#pt-kar').value || null, loom_no, item_id: root.querySelector('#pt-it').value || null, mtr: Number(root.querySelector('#pt-mtr').value), bmtr: Number(root.querySelector('#pt-bmtr').value), rate: Number(root.querySelector('#pt-rt').value) } });
      Core.toast('Patia saved!');
      load();
    };
    root.querySelector('#pt-xls').onclick = () => Core.exportExcel('patia_register.xls', 'Patia Register', ['Date', 'Karigar', 'Loom', 'Item', 'Mtr', 'BMtr', 'Wage'], rows.map(r => [Core.fmtDate(r.entry_date), r.karigar_name, r.loom_no, r.item_name, Number(r.mtr), Number(r.bmtr), Number(r.wage_amt)]));
  };
  window._ptDel = async id => { await Core.api(`/api/patia/${id}`, { method: 'DELETE' }); Core.toast('Patia deleted'); load(); };
  load();
});
