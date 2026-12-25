// SHARED PRODUCTION MODULES (One unified pool visible across ALL companies!)

MDI.register('taka_prod', (root, setTitle, params, winKey) => {
  setTitle('Taka No-Wise Production (Shared All Companies)');
  let draftRows = [{ taka_no: '', loom_no: '', item_id: '', item_name: '', hsn_code: '', lot_no: '', beam_no: '', meters: 0, weight: 0, grade: 'A', karigar_id: '', rate: 0, shift: 'DAY' }];
  let savedRows = [];
  let sortMode = 'DESC';
  let statusFilter = 'IN_STOCK';

  const render = async () => {
    savedRows = await Core.api(`/api/taka-production?status=${statusFilter}&sort=${sortMode}`);
    const itemOpts = `<option value="">-- Item --</option>` + APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('');
    const karOpts = `<option value="">-- Worker --</option>` + APP.karigars.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('');
    const khOpts = `<option value="">-- Khata --</option>` + APP.khatas.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('');

    const totMtr = savedRows.reduce((s, r) => s + Number(r.meters || 0), 0);
    const totWt = savedRows.reduce((s, r) => s + Number(r.weight || 0), 0);

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>🧵 Shared Taka No-Wise Production Entry (Visible in ALL Companies' Challans)</span>
          <button class="vb-btn scan-btn" onclick="Scanner.open('TAKA_PROD')" style="padding:1px 8px;">📷 Scan Taka Slip (F8)</button>
        </div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Date *</label><input id="tp-date" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Default Shift</label><select id="tp-shift"><option value="DAY">DAY</option><option value="NIGHT">NIGHT</option><option value="A">SHIFT A</option><option value="B">SHIFT B</option><option value="C">SHIFT C</option></select></div>
          <div class="vb-field"><label>Khata</label><select id="tp-khata">${khOpts}</select></div>
          <div class="vb-field"><label>Default Lot No</label><input id="tp-lot" placeholder="e.g. LOT-12" /></div>
          <div class="vb-field"><label>Beam No</label><input id="tp-beam" placeholder="e.g. BM-44" /></div>
          <div class="vb-field"><label>Origin Company</label><input readonly value="${Core.esc(APP.company.name)}" /></div>
        </div>
        <div class="vb-table-wrap" style="margin-top:6px;max-height:165px;">
          <table class="vb-table" id="tp-draft-tbl">
            <thead><tr><th>#</th><th>Taka No *</th><th>Loom</th><th>Item / Quality</th><th>Lot</th><th>Meters *</th><th>Weight</th><th>Grade</th><th>Worker</th><th>Rate</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="tp-new-item">+ New Item / HSN</button>
          <button class="vb-btn" id="tp-add">+ Add Taka Row (F2)</button>
          <button class="vb-btn primary" id="tp-save">💾 Save All Takas (Ctrl+S)</button>
          <span style="font-size:11px;color:#0a246a;">Tip: Pressing "+ Add" auto-increments the Taka No!</span>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>Shared Taka Stock Pool (${savedRows.length} Takas | ${Core.fmtNum(totMtr)} Mtr | ${Core.fmtNum(totWt, 3)} Kg)</span>
          <div style="display:flex;gap:5px;align-items:center;">
            <select id="tp-status" style="font-size:11px;">
              <option value="IN_STOCK" ${statusFilter === 'IN_STOCK' ? 'selected' : ''}>In Stock (Available)</option>
              <option value="DISPATCHED" ${statusFilter === 'DISPATCHED' ? 'selected' : ''}>Dispatched (Challan Done)</option>
              <option value="ALL" ${statusFilter === 'ALL' ? 'selected' : ''}>All Takas</option>
            </select>
            <select id="tp-sort" style="font-size:11px;">
              <option value="DESC" ${sortMode === 'DESC' ? 'selected' : ''}>Newest First</option>
              <option value="ASC" ${sortMode === 'ASC' ? 'selected' : ''}>Taka Ascending</option>
              <option value="LOT" ${sortMode === 'LOT' ? 'selected' : ''}>Lot-Wise</option>
              <option value="SERIAL" ${sortMode === 'SERIAL' ? 'selected' : ''}>Serial-Wise</option>
            </select>
            <button class="vb-btn pdf-btn" id="tp-pdf" style="padding:1px 7px;">📄 PDF</button>
            <button class="vb-btn xls-btn" id="tp-xls" style="padding:1px 7px;">📗 XLS</button>
            <button class="vb-btn wa-owner-btn" id="tp-wa" style="padding:1px 7px;">👔 WA Owner</button>
          </div>
        </div>
        <div class="vb-table-wrap" style="max-height:240px;">
          <table class="vb-table">
            <thead><tr><th>Sr</th><th>Taka No</th><th>Date</th><th>Shift</th><th>Loom</th><th>Lot</th><th>Item</th><th class="num">Meters</th><th class="num">Weight</th><th>Grade</th><th>Worker</th><th>Status / Challan</th><th>Actions</th></tr></thead>
            <tbody>
              ${savedRows.map((r, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><b>${Core.esc(r.taka_no)}</b></td>
                  <td>${Core.fmtDate(r.prod_date)}</td>
                  <td>${Core.esc(r.shift)}</td>
                  <td>${Core.esc(r.loom_no)}</td>
                  <td>${Core.esc(r.lot_no)}</td>
                  <td>${Core.esc(r.item_name)}</td>
                  <td class="num"><b>${Core.fmtNum(r.meters)}</b></td>
                  <td class="num">${Core.fmtNum(r.weight, 3)}</td>
                  <td>${Core.esc(r.grade)}</td>
                  <td>${Core.esc(r.karigar_name || '')}</td>
                  <td>${r.status === 'IN_STOCK' ? '<span class="badge badge-green">IN STOCK</span>' : `<span class="badge badge-red">CH: ${Core.esc(r.challan_no)} (${Core.esc(r.challan_company_name || '')})</span>`}</td>
                  <td>
                    <button class="vb-btn" onclick="window._tpEdit(${r.id})" style="padding:1px 5px;">Edit</button>
                    ${r.status === 'IN_STOCK' ? `<button class="vb-btn danger" onclick="window._tpDel(${r.id})" style="padding:1px 5px;">x</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const drawDraft = () => {
      const tb = root.querySelector('#tp-draft-tbl tbody');
      tb.innerHTML = draftRows.map((r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><input class="tpd-no" data-i="${idx}" value="${Core.esc(r.taka_no)}" style="width:72px;" /></td>
          <td><input class="tpd-loom" data-i="${idx}" value="${Core.esc(r.loom_no)}" style="width:55px;" /></td>
          <td><select class="tpd-item" data-i="${idx}" style="width:150px;">${itemOpts}</select></td>
          <td><input class="tpd-lot" data-i="${idx}" value="${Core.esc(r.lot_no)}" style="width:70px;" /></td>
          <td><input class="tpd-mtr" data-i="${idx}" type="number" step="0.01" value="${r.meters}" style="width:70px;" /></td>
          <td><input class="tpd-wt" data-i="${idx}" type="number" step="0.001" value="${r.weight}" style="width:65px;" /></td>
          <td><select class="tpd-gr" data-i="${idx}" style="width:45px;"><option value="A" ${r.grade === 'A' ? 'selected' : ''}>A</option><option value="B" ${r.grade === 'B' ? 'selected' : ''}>B</option><option value="F" ${r.grade === 'F' ? 'selected' : ''}>F</option></select></td>
          <td><select class="tpd-kar" data-i="${idx}" style="width:105px;">${karOpts}</select></td>
          <td><input class="tpd-rt" data-i="${idx}" type="number" step="0.01" value="${r.rate}" style="width:60px;" /></td>
          <td><button class="vb-btn danger" onclick="window._tpRm(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');
      draftRows.forEach((r, idx) => {
        const isel = tb.querySelector(`.tpd-item[data-i="${idx}"]`);
        if (r.item_id) isel.value = r.item_id;
        isel.onchange = e => {
          const it = APP.items.find(x => x.id === Number(e.target.value));
          if (it) { draftRows[idx].item_id = it.id; draftRows[idx].item_name = it.name; draftRows[idx].hsn_code = it.hsn_code || ''; draftRows[idx].rate = it.sale_rate || 0; drawDraft(); }
        };
        const ksel = tb.querySelector(`.tpd-kar[data-i="${idx}"]`);
        if (r.karigar_id) ksel.value = r.karigar_id;
        ksel.onchange = e => { draftRows[idx].karigar_id = e.target.value ? Number(e.target.value) : null; };
        const gsel = tb.querySelector(`.tpd-gr[data-i="${idx}"]`);
        gsel.onchange = e => { draftRows[idx].grade = e.target.value; };
      });
      tb.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('tpd-no')) draftRows[i].taka_no = e.target.value;
          if (e.target.classList.contains('tpd-loom')) draftRows[i].loom_no = e.target.value;
          if (e.target.classList.contains('tpd-lot')) draftRows[i].lot_no = e.target.value;
          if (e.target.classList.contains('tpd-mtr')) draftRows[i].meters = Number(e.target.value || 0);
          if (e.target.classList.contains('tpd-wt')) draftRows[i].weight = Number(e.target.value || 0);
          if (e.target.classList.contains('tpd-rt')) draftRows[i].rate = Number(e.target.value || 0);
        };
      });
    };

    const addRow = () => {
      const last = draftRows[draftRows.length - 1] || {};
      const num = parseInt(last.taka_no, 10);
      const nextNo = Number.isFinite(num) ? String(num + 1) : '';
      draftRows.push({
        taka_no: nextNo, loom_no: last.loom_no || '', item_id: last.item_id || '', item_name: last.item_name || '',
        hsn_code: last.hsn_code || '', lot_no: last.lot_no || root.querySelector('#tp-lot').value || '',
        beam_no: last.beam_no || root.querySelector('#tp-beam').value || '', meters: 0, weight: 0, grade: 'A',
        karigar_id: last.karigar_id || null, rate: last.rate || 0, shift: root.querySelector('#tp-shift').value
      });
      drawDraft();
      const inputs = root.querySelectorAll('.tpd-no');
      if (inputs.length) inputs[inputs.length - 1].focus();
    };

    const saveAll = async () => {
      const valid = draftRows.filter(r => String(r.taka_no || '').trim());
      if (!valid.length) return Core.toast('Enter at least one Taka No!', true);
      await Core.api('/api/taka-production', {
        method: 'POST',
        body: {
          prod_date: root.querySelector('#tp-date').value,
          shift: root.querySelector('#tp-shift').value,
          origin_company_id: APP.activeCompanyId,
          lot_no: root.querySelector('#tp-lot').value.trim(),
          beam_no: root.querySelector('#tp-beam').value.trim(),
          items: valid.map(r => ({
            ...r,
            khata_id: root.querySelector('#tp-khata').value || null,
            lot_no: r.lot_no || root.querySelector('#tp-lot').value.trim(),
            beam_no: r.beam_no || root.querySelector('#tp-beam').value.trim(),
            shift: r.shift || root.querySelector('#tp-shift').value
          }))
        }
      });
      Core.toast(`${valid.length} Taka(s) saved to Shared Production Pool!`);
      draftRows = [{ taka_no: '', loom_no: '', item_id: '', item_name: '', hsn_code: '', lot_no: '', beam_no: '', meters: 0, weight: 0, grade: 'A', karigar_id: '', rate: 0, shift: 'DAY' }];
      Core.loadDashboard();
      render();
    };

    const doPdf = () => {
      const html = `<div class="print-sheet"><h2 style="text-align:center;">SHARED TAKA PRODUCTION (${statusFilter})</h2><div style="text-align:center;margin-bottom:5px;">Total Takas: ${savedRows.length} | Total Meters: ${Core.fmtNum(totMtr)} | Total Weight: ${Core.fmtNum(totWt, 3)} Kg</div><table class="print-table"><thead><tr><th>#</th><th>Taka No</th><th>Date</th><th>Shift</th><th>Loom</th><th>Lot</th><th>Item</th><th class="num">Meters</th><th class="num">Weight</th><th>Grade</th><th>Status</th></tr></thead><tbody>${savedRows.map((r, i) => `<tr><td>${i + 1}</td><td>${Core.esc(r.taka_no)}</td><td>${Core.fmtDate(r.prod_date)}</td><td>${Core.esc(r.shift)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.lot_no)}</td><td>${Core.esc(r.item_name)}</td><td class="num">${Core.fmtNum(r.meters)}</td><td class="num">${Core.fmtNum(r.weight, 3)}</td><td>${Core.esc(r.grade)}</td><td>${r.status}</td></tr>`).join('')}</tbody></table></div>`;
      Core.showPrintHtml('Taka Production Report', html, { doc_type: 'TAKA_PROD', doc_no: statusFilter, message: `Shared Taka Production Summary (${statusFilter})\nTakas: ${savedRows.length}\nMeters: ${Core.fmtNum(totMtr)}\nWeight: ${Core.fmtNum(totWt, 3)} Kg`, recipient_type: 'OWNER' }, { onXls: doXls });
    };

    const doXls = () => Core.exportExcel('taka_production.xls', 'Shared Taka Production', ['Taka No','Date','Shift','Loom','Lot','Item','Meters','Weight','Grade','Worker','Status','Challan No'], savedRows.map(r => [r.taka_no, r.prod_date, r.shift, r.loom_no, r.lot_no, r.item_name, Number(r.meters), Number(r.weight), r.grade, r.karigar_name || '', r.status, r.challan_no || '']), ['TOTAL','','','','','',totMtr,totWt,'','','','']);

    window._tpRm = idx => { if (draftRows.length > 1) { draftRows.splice(idx, 1); drawDraft(); } };
    window._tpEdit = id => {
      const r = savedRows.find(x => x.id === id);
      if (!r) return;
      const body = document.getElementById('quick-modal-body');
      document.getElementById('quick-modal-title').textContent = `Edit Taka #${r.taka_no}`;
      body.innerHTML = `<div class="vb-frame"><div class="vb-grid-form">
        <div class="vb-field"><label>Taka No *</label><input id="tpe-no" data-nocap="1" value="${Core.esc(r.taka_no)}" /></div>
        <div class="vb-field"><label>Date</label><input id="tpe-dt" type="date" value="${Core.esc(r.prod_date)}" /></div>
        <div class="vb-field"><label>Shift</label><select id="tpe-sh">${['DAY','NIGHT','A','B','C'].map(s => `<option value="${s}" ${r.shift === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="vb-field"><label>Loom No</label><input id="tpe-loom" data-nocap="1" value="${Core.esc(r.loom_no || '')}" /></div>
        <div class="vb-field"><label>Lot No</label><input id="tpe-lot" data-nocap="1" value="${Core.esc(r.lot_no || '')}" /></div>
        <div class="vb-field"><label>Meters</label><input id="tpe-mtr" type="number" step="0.01" value="${r.meters || 0}" /></div>
        <div class="vb-field"><label>Weight</label><input id="tpe-wt" type="number" step="0.001" value="${r.weight || 0}" /></div>
        <div class="vb-field"><label>Grade</label><select id="tpe-gr"><option value="A" ${r.grade === 'A' ? 'selected' : ''}>A</option><option value="B" ${r.grade === 'B' ? 'selected' : ''}>B</option><option value="F" ${r.grade === 'F' ? 'selected' : ''}>F</option></select></div>
        <div class="vb-field"><label>Rate</label><input id="tpe-rt" type="number" step="0.01" value="${r.rate || 0}" /></div>
      </div><div class="vb-actions"><button class="vb-btn primary" id="tpe-save">💾 Update Taka</button><button class="vb-btn" onclick="Core.closeModal('quick-modal')">Cancel</button></div></div>`;
      document.getElementById('quick-modal').style.display = 'flex';
      body.querySelector('#tpe-save').onclick = async () => {
        try {
          await Core.api(`/api/taka-production/${id}`, {
            method: 'PUT',
            body: {
              ...r,
              taka_no: body.querySelector('#tpe-no').value.trim(),
              prod_date: body.querySelector('#tpe-dt').value,
              shift: body.querySelector('#tpe-sh').value,
              loom_no: body.querySelector('#tpe-loom').value.trim(),
              lot_no: body.querySelector('#tpe-lot').value.trim(),
              meters: Number(body.querySelector('#tpe-mtr').value || 0),
              weight: Number(body.querySelector('#tpe-wt').value || 0),
              grade: body.querySelector('#tpe-gr').value,
              rate: Number(body.querySelector('#tpe-rt').value || 0)
            }
          });
          Core.closeModal('quick-modal');
          Core.toast('Taka updated!');
          render();
        } catch (e) { Core.toast(e.message, true); }
      };
    };
    window._tpDel = async id => { if (Core.confirmDelete('Delete this Taka entry?')) { await Core.api(`/api/taka-production/${id}`, { method: 'DELETE' }); render(); } };
    root.querySelector('#tp-new-item').onclick = () => {
      Core.quickAddItem(it => {
        const emptyIdx = draftRows.findIndex(r => !r.item_id);
        if (emptyIdx >= 0) { draftRows[emptyIdx].item_id = it.id; draftRows[emptyIdx].item_name = it.name; draftRows[emptyIdx].hsn_code = it.hsn_code || ''; draftRows[emptyIdx].rate = Number(it.sale_rate || 0); }
        render();
      });
    };
    root.querySelector('#tp-add').onclick = addRow;
    root.querySelector('#tp-save').onclick = saveAll;
    root.querySelector('#tp-status').onchange = e => { statusFilter = e.target.value; render(); };
    root.querySelector('#tp-sort').onchange = e => { sortMode = e.target.value; render(); };
    root.querySelector('#tp-pdf').onclick = doPdf;
    root.querySelector('#tp-xls').onclick = doXls;
    root.querySelector('#tp-wa').onclick = () => Core.openWhatsAppModal({ doc_type: 'TAKA_PROD', doc_no: Core.today(), recipient_type: 'OWNER', message: `*Shared Taka Production Update*\nStatus: ${statusFilter}\nTotal Takas: ${savedRows.length}\nTotal Meters: ${Core.fmtNum(totMtr)} Mtr\nTotal Weight: ${Core.fmtNum(totWt, 3)} Kg` });

    MDI.setShortcuts(winKey, { F2: addRow, SAVE: saveAll, F4: render, F5: doPdf, F6: () => root.querySelector('#tp-wa').click(), F7: doXls });
    drawDraft();
  };

  MDI.setPrefillHandler(winKey, data => {
    if (Array.isArray(data.items) && data.items.length) {
      draftRows = data.items.map(it => {
        const matchIt = APP.items.find(x => x.name.toLowerCase().includes((it.item_name || data.item_name || '').toLowerCase()) && (it.item_name || data.item_name));
        const matchKar = APP.karigars.find(k => k.name.toLowerCase().includes((it.worker_name || '').toLowerCase()) && it.worker_name);
        return {
          taka_no: it.taka_no || '', loom_no: it.loom_no || '', item_id: matchIt?.id || '', item_name: matchIt?.name || it.item_name || data.item_name || '',
          hsn_code: matchIt?.hsn_code || '', lot_no: it.lot_no || data.lot_no || '', beam_no: data.beam_no || '',
          meters: Number(it.meters || 0), weight: Number(it.weight || 0), grade: it.grade || 'A',
          karigar_id: matchKar?.id || null, rate: Number(it.rate || matchIt?.sale_rate || 0), shift: (it.shift || data.shift || 'DAY').toUpperCase()
        };
      });
      render();
      Core.toast(`Scanned ${draftRows.length} Taka row(s) loaded!`);
    }
  });

  if (params.prefill) {
    render().then(() => MDI.windows[winKey]?.applyPrefill?.(params.prefill));
  } else {
    render();
  }
});

// SHARED WORKER SHIFT-WISE PRODUCTION
MDI.register('worker_prod', (root, setTitle, params, winKey) => {
  setTitle('Worker Shift-Wise Production (Shared All Companies)');
  let draftRows = [{ karigar_id: '', worker_name: '', shift: 'DAY', loom_no: '', item_id: '', item_name: '', meters: 0, bmtr: 0, weight: 0, rate: 0, remark: '' }];
  let savedRows = [];
  let shiftFilter = 'ALL';

  const render = async () => {
    savedRows = await Core.api(`/api/worker-production?shift=${shiftFilter}`);
    const itemOpts = `<option value="">-- Item --</option>` + APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('');
    const karOpts = `<option value="">-- Worker / Karigar --</option>` + APP.karigars.map(k => `<option value="${k.id}">${Core.esc(k.name)}</option>`).join('');
    const totMtr = savedRows.reduce((s, r) => s + Number(r.meters || 0), 0);
    const totWage = savedRows.reduce((s, r) => s + Number(r.wage_amt || 0), 0);

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>👷 Worker Shift-Wise Production Entry (Shared Across ALL Companies)</span>
          <button class="vb-btn scan-btn" onclick="Scanner.open('WORKER_PROD')" style="padding:1px 8px;">📷 Scan Shift Register (F8)</button>
        </div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Date *</label><input id="wp-date" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Default Shift</label><select id="wp-shift"><option value="DAY">DAY</option><option value="NIGHT">NIGHT</option><option value="A">SHIFT A</option><option value="B">SHIFT B</option><option value="C">SHIFT C</option></select></div>
          <div class="vb-field"><label>Logged By Company</label><input readonly value="${Core.esc(APP.company.name)}" /></div>
        </div>
        <div class="vb-table-wrap" style="margin-top:6px;max-height:170px;">
          <table class="vb-table" id="wp-draft-tbl">
            <thead><tr><th>#</th><th>Worker / Karigar</th><th>Shift</th><th>Loom No</th><th>Item</th><th>Meters</th><th>B-Mtr</th><th>Weight</th><th>Rate/Mtr</th><th class="num">Wage</th><th>Remark</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="wp-new-item">+ New Item / HSN</button>
          <button class="vb-btn" id="wp-add">+ Add Worker Row (F2)</button>
          <button class="vb-btn primary" id="wp-save">💾 Save Shift Production (Ctrl+S)</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>Saved Worker Shift Records (${savedRows.length} Entries | ${Core.fmtNum(totMtr)} Mtr | Wages: Rs. ${Core.fmtNum(totWage)})</span>
          <div style="display:flex;gap:5px;align-items:center;">
            <select id="wp-filter-shift" style="font-size:11px;">
              <option value="ALL" ${shiftFilter === 'ALL' ? 'selected' : ''}>All Shifts</option>
              <option value="DAY" ${shiftFilter === 'DAY' ? 'selected' : ''}>DAY</option>
              <option value="NIGHT" ${shiftFilter === 'NIGHT' ? 'selected' : ''}>NIGHT</option>
              <option value="A" ${shiftFilter === 'A' ? 'selected' : ''}>SHIFT A</option>
              <option value="B" ${shiftFilter === 'B' ? 'selected' : ''}>SHIFT B</option>
              <option value="C" ${shiftFilter === 'C' ? 'selected' : ''}>SHIFT C</option>
            </select>
            <button class="vb-btn pdf-btn" id="wp-pdf" style="padding:1px 7px;">📄 PDF</button>
            <button class="vb-btn xls-btn" id="wp-xls" style="padding:1px 7px;">📗 XLS</button>
            <button class="vb-btn wa-owner-btn" id="wp-wa" style="padding:1px 7px;">👔 WA Owner</button>
          </div>
        </div>
        <div class="vb-table-wrap" style="max-height:240px;">
          <table class="vb-table">
            <thead><tr><th>Date</th><th>Shift</th><th>Worker</th><th>Loom</th><th>Item</th><th class="num">Meters</th><th class="num">B-Mtr</th><th class="num">Weight</th><th class="num">Rate</th><th class="num">Wage (Rs.)</th><th>Remark</th><th>Actions</th></tr></thead>
            <tbody>
              ${savedRows.map(r => `
                <tr>
                  <td>${Core.fmtDate(r.prod_date)}</td>
                  <td><span class="badge badge-blue">${Core.esc(r.shift)}</span></td>
                  <td><b>${Core.esc(r.worker_name || r.karigar_name)}</b></td>
                  <td>${Core.esc(r.loom_no)}</td>
                  <td>${Core.esc(r.item_name || r.item_master_name)}</td>
                  <td class="num">${Core.fmtNum(r.meters)}</td>
                  <td class="num">${Core.fmtNum(r.bmtr)}</td>
                  <td class="num">${Core.fmtNum(r.weight, 3)}</td>
                  <td class="num">${Core.fmtNum(r.rate)}</td>
                  <td class="num"><b>${Core.fmtNum(r.wage_amt)}</b></td>
                  <td>${Core.esc(r.remark)}</td>
                  <td>
                    <button class="vb-btn" onclick="window._wpEdit(${r.id})" style="padding:1px 5px;">Edit</button>
                    <button class="vb-btn danger" onclick="window._wpDel(${r.id})" style="padding:1px 5px;">x</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const drawDraft = () => {
      const tb = root.querySelector('#wp-draft-tbl tbody');
      tb.innerHTML = draftRows.map((r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><select class="wpd-kar" data-i="${idx}" style="width:140px;">${karOpts}</select></td>
          <td><select class="wpd-sh" data-i="${idx}"><option value="DAY" ${r.shift === 'DAY' ? 'selected' : ''}>DAY</option><option value="NIGHT" ${r.shift === 'NIGHT' ? 'selected' : ''}>NIGHT</option><option value="A" ${r.shift === 'A' ? 'selected' : ''}>A</option><option value="B" ${r.shift === 'B' ? 'selected' : ''}>B</option><option value="C" ${r.shift === 'C' ? 'selected' : ''}>C</option></select></td>
          <td><input class="wpd-loom" data-i="${idx}" value="${Core.esc(r.loom_no)}" style="width:65px;" /></td>
          <td><select class="wpd-it" data-i="${idx}" style="width:140px;">${itemOpts}</select></td>
          <td><input class="wpd-mtr" data-i="${idx}" type="number" step="0.01" value="${r.meters}" style="width:70px;" /></td>
          <td><input class="wpd-bmtr" data-i="${idx}" type="number" step="0.01" value="${r.bmtr}" style="width:60px;" /></td>
          <td><input class="wpd-wt" data-i="${idx}" type="number" step="0.001" value="${r.weight}" style="width:65px;" /></td>
          <td><input class="wpd-rt" data-i="${idx}" type="number" step="0.01" value="${r.rate}" style="width:60px;" /></td>
          <td class="num wpd-wg">${Core.fmtNum((Number(r.meters || 0) + Number(r.bmtr || 0)) * Number(r.rate || 0))}</td>
          <td><input class="wpd-rem" data-i="${idx}" value="${Core.esc(r.remark)}" style="width:100px;" /></td>
          <td><button class="vb-btn danger" onclick="window._wpRm(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');
      draftRows.forEach((r, idx) => {
        const ks = tb.querySelector(`.wpd-kar[data-i="${idx}"]`);
        if (r.karigar_id) ks.value = r.karigar_id;
        ks.onchange = e => {
          const k = APP.karigars.find(x => x.id === Number(e.target.value));
          draftRows[idx].karigar_id = k ? k.id : null;
          draftRows[idx].worker_name = k ? k.name : '';
        };
        const sh = tb.querySelector(`.wpd-sh[data-i="${idx}"]`);
        sh.onchange = e => { draftRows[idx].shift = e.target.value; };
        const it = tb.querySelector(`.wpd-it[data-i="${idx}"]`);
        if (r.item_id) it.value = r.item_id;
        it.onchange = e => {
          const x = APP.items.find(z => z.id === Number(e.target.value));
          draftRows[idx].item_id = x ? x.id : null;
          draftRows[idx].item_name = x ? x.name : '';
        };
      });
      tb.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('wpd-loom')) draftRows[i].loom_no = e.target.value;
          if (e.target.classList.contains('wpd-mtr')) draftRows[i].meters = Number(e.target.value || 0);
          if (e.target.classList.contains('wpd-bmtr')) draftRows[i].bmtr = Number(e.target.value || 0);
          if (e.target.classList.contains('wpd-wt')) draftRows[i].weight = Number(e.target.value || 0);
          if (e.target.classList.contains('wpd-rt')) draftRows[i].rate = Number(e.target.value || 0);
          if (e.target.classList.contains('wpd-rem')) draftRows[i].remark = e.target.value;
          const tr = tb.querySelectorAll('tr')[i];
          if (tr) tr.querySelector('.wpd-wg').textContent = Core.fmtNum((draftRows[i].meters + draftRows[i].bmtr) * draftRows[i].rate);
        };
      });
    };

    const addRow = () => {
      draftRows.push({ karigar_id: '', worker_name: '', shift: root.querySelector('#wp-shift').value, loom_no: '', item_id: '', item_name: '', meters: 0, bmtr: 0, weight: 0, rate: 0, remark: '' });
      drawDraft();
    };
    const saveAll = async () => {
      const valid = draftRows.filter(r => r.loom_no || r.karigar_id || r.worker_name || r.meters > 0);
      if (!valid.length) return Core.toast('Enter at least one worker row!', true);
      await Core.api('/api/worker-production', {
        method: 'POST',
        body: { prod_date: root.querySelector('#wp-date').value, shift: root.querySelector('#wp-shift').value, origin_company_id: APP.activeCompanyId, items: valid }
      });
      Core.toast(`${valid.length} Worker Shift entry(s) saved!`);
      draftRows = [{ karigar_id: '', worker_name: '', shift: 'DAY', loom_no: '', item_id: '', item_name: '', meters: 0, bmtr: 0, weight: 0, rate: 0, remark: '' }];
      render();
    };
    const doXls = () => Core.exportExcel('worker_shift_production.xls', 'Worker Shift Production', ['Date','Shift','Worker','Loom','Item','Meters','B-Mtr','Weight','Rate','Wage'], savedRows.map(r => [r.prod_date, r.shift, r.worker_name || r.karigar_name, r.loom_no, r.item_name || r.item_master_name, Number(r.meters), Number(r.bmtr), Number(r.weight), Number(r.rate), Number(r.wage_amt)]), ['TOTAL','','','','',totMtr,0,0,0,totWage]);
    const doPdf = () => Core.showPrintHtml('Worker Shift Production', `<div class="print-sheet"><h2 style="text-align:center;">WORKER SHIFT-WISE PRODUCTION (${shiftFilter})</h2><table class="print-table"><thead><tr><th>Date</th><th>Shift</th><th>Worker</th><th>Loom</th><th>Item</th><th class="num">Meters</th><th class="num">B-Mtr</th><th class="num">Wage</th></tr></thead><tbody>${savedRows.map(r => `<tr><td>${Core.fmtDate(r.prod_date)}</td><td>${Core.esc(r.shift)}</td><td>${Core.esc(r.worker_name || r.karigar_name)}</td><td>${Core.esc(r.loom_no)}</td><td>${Core.esc(r.item_name || r.item_master_name)}</td><td class="num">${Core.fmtNum(r.meters)}</td><td class="num">${Core.fmtNum(r.bmtr)}</td><td class="num">${Core.fmtNum(r.wage_amt)}</td></tr>`).join('')}</tbody></table><div class="summary-strip">Total Meters: ${Core.fmtNum(totMtr)} | Total Wages: Rs. ${Core.fmtNum(totWage)}</div></div>`, { doc_type: 'WORKER_PROD', doc_no: shiftFilter, recipient_type: 'OWNER', message: `*Worker Shift Production (${shiftFilter})*\nEntries: ${savedRows.length}\nMeters: ${Core.fmtNum(totMtr)} Mtr\nTotal Wages: Rs. ${Core.fmtNum(totWage)}` }, { onXls: doXls });

    window._wpRm = idx => { if (draftRows.length > 1) { draftRows.splice(idx, 1); drawDraft(); } };
    window._wpEdit = id => {
      const r = savedRows.find(x => x.id === id);
      if (!r) return;
      const body = document.getElementById('quick-modal-body');
      document.getElementById('quick-modal-title').textContent = `Edit Worker Shift Entry #${r.id}`;
      body.innerHTML = `<div class="vb-frame"><div class="vb-grid-form">
        <div class="vb-field"><label>Date</label><input id="wpe-dt" type="date" value="${Core.esc(r.prod_date)}" /></div>
        <div class="vb-field"><label>Shift</label><select id="wpe-sh">${['DAY','NIGHT','A','B','C'].map(s => `<option value="${s}" ${r.shift === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="vb-field"><label>Worker Name</label><input id="wpe-wk" data-cap="1" value="${Core.esc(r.worker_name || r.karigar_name || '')}" /></div>
        <div class="vb-field"><label>Loom No</label><input id="wpe-loom" data-nocap="1" value="${Core.esc(r.loom_no || '')}" /></div>
        <div class="vb-field"><label>Meters</label><input id="wpe-mtr" type="number" step="0.01" value="${r.meters || 0}" /></div>
        <div class="vb-field"><label>B-Mtr</label><input id="wpe-bmtr" type="number" step="0.01" value="${r.bmtr || 0}" /></div>
        <div class="vb-field"><label>Weight</label><input id="wpe-wt" type="number" step="0.001" value="${r.weight || 0}" /></div>
        <div class="vb-field"><label>Rate/Mtr</label><input id="wpe-rt" type="number" step="0.01" value="${r.rate || 0}" /></div>
        <div class="vb-field" style="grid-column:span 2;"><label>Remark</label><input id="wpe-rem" data-cap="1" value="${Core.esc(r.remark || '')}" /></div>
      </div><div class="vb-actions"><button class="vb-btn primary" id="wpe-save">💾 Update Entry</button><button class="vb-btn" onclick="Core.closeModal('quick-modal')">Cancel</button></div></div>`;
      document.getElementById('quick-modal').style.display = 'flex';
      body.querySelector('#wpe-save').onclick = async () => {
        try {
          await Core.api(`/api/worker-production/${id}`, {
            method: 'PUT',
            body: {
              ...r,
              prod_date: body.querySelector('#wpe-dt').value,
              shift: body.querySelector('#wpe-sh').value,
              worker_name: Core.smartFormat(body.querySelector('#wpe-wk').value),
              loom_no: body.querySelector('#wpe-loom').value.trim(),
              meters: Number(body.querySelector('#wpe-mtr').value || 0),
              bmtr: Number(body.querySelector('#wpe-bmtr').value || 0),
              weight: Number(body.querySelector('#wpe-wt').value || 0),
              rate: Number(body.querySelector('#wpe-rt').value || 0),
              remark: Core.smartFormat(body.querySelector('#wpe-rem').value)
            }
          });
          Core.closeModal('quick-modal');
          Core.toast('Worker entry updated!');
          render();
        } catch (e) { Core.toast(e.message, true); }
      };
    };
    window._wpDel = async id => { if (Core.confirmDelete('Delete entry?')) { await Core.api(`/api/worker-production/${id}`, { method: 'DELETE' }); render(); } };
    root.querySelector('#wp-new-item').onclick = () => {
      Core.quickAddItem(it => {
        const emptyIdx = draftRows.findIndex(r => !r.item_id);
        if (emptyIdx >= 0) { draftRows[emptyIdx].item_id = it.id; draftRows[emptyIdx].item_name = it.name; }
        render();
      });
    };
    root.querySelector('#wp-add').onclick = addRow;
    root.querySelector('#wp-save').onclick = saveAll;
    root.querySelector('#wp-filter-shift').onchange = e => { shiftFilter = e.target.value; render(); };
    root.querySelector('#wp-pdf').onclick = doPdf;
    root.querySelector('#wp-xls').onclick = doXls;
    root.querySelector('#wp-wa').onclick = () => Core.openWhatsAppModal({ doc_type: 'WORKER_PROD', doc_no: shiftFilter, recipient_type: 'OWNER', message: `*Worker Shift Production (${shiftFilter})*\nEntries: ${savedRows.length}\nMeters: ${Core.fmtNum(totMtr)}\nWages: Rs. ${Core.fmtNum(totWage)}` });
    MDI.setShortcuts(winKey, { F2: addRow, SAVE: saveAll, F4: render, F5: doPdf, F6: () => root.querySelector('#wp-wa').click(), F7: doXls });
    drawDraft();
  };

  MDI.setPrefillHandler(winKey, data => {
    if (Array.isArray(data.items) && data.items.length) {
      draftRows = data.items.map(it => {
        const mk = APP.karigars.find(k => k.name.toLowerCase().includes((it.worker_name || '').toLowerCase()) && it.worker_name);
        const mi = APP.items.find(x => x.name.toLowerCase().includes((it.item_name || '').toLowerCase()) && it.item_name);
        return {
          karigar_id: mk?.id || '', worker_name: mk?.name || it.worker_name || '',
          shift: (it.shift || data.shift || 'DAY').toUpperCase(), loom_no: it.loom_no || '',
          item_id: mi?.id || '', item_name: mi?.name || it.item_name || '',
          meters: Number(it.meters || 0), bmtr: Number(it.bmtr || 0), weight: Number(it.weight || 0),
          rate: Number(it.rate || 0), remark: it.remark || ''
        };
      });
      render();
      Core.toast(`Scanned ${draftRows.length} Worker Shift row(s) loaded!`);
    }
  });

  if (params.prefill) {
    render().then(() => MDI.windows[winKey]?.applyPrefill?.(params.prefill));
  } else {
    render();
  }
});
