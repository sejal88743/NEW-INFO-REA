// Inventory / Stock Status & Textile Production (Beam + Patia)
MDI.register('stock_status', (root, setTitle) => {
  setTitle('Stock Status & Valuation (HSN)');
  const load = async () => {
    const rows = await Core.api('/api/reports/stock-status');
    let totVal = 0;
    root.innerHTML = `
      <div class="vb-actions">
        <button class="vb-btn primary" id="st-ref">🔄 Refresh</button>
        <button class="vb-btn pdf-btn" id="st-pdf">📄 Print / PDF</button>
        <button class="vb-btn" id="st-csv">📊 Export CSV</button>
      </div>
      <div class="vb-table-wrap" style="max-height:420px;">
        <table class="vb-table">
          <thead><tr><th>Code</th><th>Item Name</th><th>HSN</th><th>Unit</th><th class="num">Opening</th><th class="num">Inward (+)</th><th class="num">Outward (-)</th><th class="num">Closing Qty</th><th class="num">Pur Rate</th><th class="num">Stock Value</th></tr></thead>
          <tbody>${rows.map(r => { totVal += r.stock_value; return `<tr><td>${Core.esc(r.code)}</td><td><b>${Core.esc(r.name)}</b></td><td>${Core.esc(r.hsn_code)}</td><td>${Core.esc(r.unit_name)}</td><td class="num">${r.opening_qty}</td><td class="num">${r.in_qty}</td><td class="num">${r.out_qty}</td><td class="num"><b>${r.closing_qty}</b></td><td class="num">${Core.fmtNum(r.purchase_rate)}</td><td class="num"><b>${Core.fmtNum(r.stock_value)}</b></td></tr>`; }).join('')}</tbody>
        </table>
      </div>
      <div class="summary-strip">Total Items: ${rows.length} | Total Closing Stock Valuation: Rs. ${Core.fmtNum(totVal)}</div>
    `;
    root.querySelector('#st-ref').onclick = load;
    root.querySelector('#st-csv').onclick = () => Core.exportCsv('stock_status.csv', ['Code','Item','HSN','Opening','Inward','Outward','Closing','Value'], rows.map(r => [r.code, r.name, r.hsn_code, r.opening_qty, r.in_qty, r.out_qty, r.closing_qty, r.stock_value]));
    root.querySelector('#st-pdf').onclick = () => {
      Core.showPrintHtml('Stock Status - PDF', `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - STOCK VALUATION</h2><table class="print-table"><thead><tr><th>Code</th><th>Item</th><th>HSN</th><th class="num">Op</th><th class="num">In</th><th class="num">Out</th><th class="num">Closing</th><th class="num">Value</th></tr></thead><tbody>${rows.map(r => `<tr><td>${Core.esc(r.code)}</td><td>${Core.esc(r.name)}</td><td>${Core.esc(r.hsn_code)}</td><td class="num">${r.opening_qty}</td><td class="num">${r.in_qty}</td><td class="num">${r.out_qty}</td><td class="num">${r.closing_qty}</td><td class="num">${Core.fmtNum(r.stock_value)}</td></tr>`).join('')}</tbody></table><div class="summary-strip">Total Stock Value: Rs. ${Core.fmtNum(totVal)}</div></div>`);
    };
  };
  load();
});

MDI.register('beam_entry', (root, setTitle) => {
  setTitle('Beam Entry & Shortage');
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
        <div class="vb-actions"><button class="vb-btn primary" id="bm-save">💾 Save Beam</button></div>
      </div>
      <div class="vb-table-wrap"><table class="vb-table"><thead><tr><th>Beam No</th><th>Date</th><th>Loom</th><th>Item</th><th class="num">Tot Mtr</th><th class="num">Rec Mtr</th><th class="num">Shortage %</th><th>Del</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td><b>${Core.esc(r.beam_no)}</b></td><td>${Core.fmtDate(r.load_date)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.item_name)}</td><td class="num">${r.tot_mtr}</td><td class="num">${r.rec_mtr}</td><td class="num">${r.shortage_pct}%</td><td><button class="vb-btn danger" onclick="window._bmDel(${r.id})">Del</button></td></tr>`).join('')}</tbody></table></div>
    `;
    root.querySelector('#bm-save').onclick = async () => {
      const beam_no = root.querySelector('#bm-no').value.trim();
      if (!beam_no) return alert('Beam No required!');
      await Core.api('/api/beams', { method: 'POST', body: { beam_no, load_date: root.querySelector('#bm-dt').value, khata_id: root.querySelector('#bm-kh').value || null, item_id: root.querySelector('#bm-it').value || null, loom_no: root.querySelector('#bm-loom').value, ends: Number(root.querySelector('#bm-ends').value), tot_mtr: Number(root.querySelector('#bm-tmtr').value), rec_mtr: Number(root.querySelector('#bm-rmtr').value), net_weight: Number(root.querySelector('#bm-wt').value) } });
      load();
    };
  };
  window._bmDel = async id => { await Core.api(`/api/beams/${id}`, { method: 'DELETE' }); load(); };
  load();
});

MDI.register('patia_entry', (root, setTitle) => {
  setTitle('Patia Loom Production Register');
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
        <div class="vb-actions"><button class="vb-btn primary" id="pt-save">💾 Save Patia</button></div>
      </div>
      <div class="vb-table-wrap"><table class="vb-table"><thead><tr><th>Date</th><th>Karigar</th><th>Loom</th><th>Item</th><th class="num">Mtr</th><th class="num">BMtr</th><th class="num">Wage</th><th>Del</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${Core.fmtDate(r.entry_date)}</td><td>${Core.esc(r.karigar_name)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.item_name)}</td><td class="num">${r.mtr}</td><td class="num">${r.bmtr}</td><td class="num">${Core.fmtNum(r.wage_amt)}</td><td><button class="vb-btn danger" onclick="window._ptDel(${r.id})">Del</button></td></tr>`).join('')}</tbody></table></div>
    `;
    root.querySelector('#pt-save').onclick = async () => {
      const loom_no = root.querySelector('#pt-loom').value.trim();
      if (!loom_no) return alert('Loom No required!');
      await Core.api('/api/patia', { method: 'POST', body: { entry_date: root.querySelector('#pt-dt').value, karigar_id: root.querySelector('#pt-kar').value || null, loom_no, item_id: root.querySelector('#pt-it').value || null, mtr: Number(root.querySelector('#pt-mtr').value), bmtr: Number(root.querySelector('#pt-bmtr').value), rate: Number(root.querySelector('#pt-rt').value) } });
      load();
    };
  };
  window._ptDel = async id => { await Core.api(`/api/patia/${id}`, { method: 'DELETE' }); load(); };
  load();
});
