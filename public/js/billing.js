// Multiple Invoice Print Formats Builder
function buildInvoicePdfHtml(inv, fmt = 'A4') {
  const c = {
    name: inv.company_name || APP.company.name,
    address1: inv.company_address1 || APP.company.address1,
    city: inv.company_city || APP.company.city,
    gstin: inv.company_gstin || APP.company.gstin,
    state_code: inv.company_state_code || APP.company.state_code,
    state_name: inv.company_state_name || APP.company.state_name,
    phone: inv.company_phone || APP.company.phone,
    bank_name: inv.company_bank_name || APP.company.bank_name,
    bank_ac_no: inv.company_bank_ac_no || APP.company.bank_ac_no,
    bank_ifsc: inv.company_bank_ifsc || APP.company.bank_ifsc,
    terms: inv.company_terms || APP.company.terms
  };
  const s = APP.settings;
  const titleMap = { SAL: 'TAX INVOICE', RETSAL: 'CREDIT NOTE (SALES RETURN)', PUR: 'PURCHASE BILL (GST)', RETPUR: 'DEBIT NOTE (PURCHASE RETURN)' };
  const copyLabel = fmt === 'DUP' ? 'DUPLICATE FOR TRANSPORTER' : fmt === 'TRIP' ? 'TRIPLICATE FOR SUPPLIER' : 'ORIGINAL FOR RECIPIENT';
  const isIntra = inv.supply_type === 'INTRA';
  const cls = fmt === 'A5' ? 'print-sheet compact-a5' : 'print-sheet';

  const hsnMap = {};
  for (const it of (inv.items || [])) {
    const k = `${it.hsn_code || '-'}|${it.gst_rate}`;
    if (!hsnMap[k]) hsnMap[k] = { hsn: it.hsn_code || '-', rate: it.gst_rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    hsnMap[k].taxable += it.taxable_amt;
    hsnMap[k].cgst += it.cgst_amt;
    hsnMap[k].sgst += it.sgst_amt;
    hsnMap[k].igst += it.igst_amt;
    hsnMap[k].total += it.cgst_amt + it.sgst_amt + it.igst_amt;
  }

  return `
    <div class="${cls}">
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:5px;">
        <div style="display:flex;justify-content:space-between;font-size:9px;font-weight:bold;"><span>${titleMap[inv.doc_type] || 'GST INVOICE'}</span><span>${copyLabel}</span></div>
        <h2 style="margin:2px 0;">${Core.esc(c.name)}</h2>
        <div>${Core.esc(c.address1)} ${Core.esc(c.city)}</div>
        <div><b>GSTIN:</b> ${Core.esc(c.gstin)} | <b>State:</b> ${Core.esc(c.state_code)}-${Core.esc(c.state_name)} | <b>Ph:</b> ${Core.esc(c.phone)}</div>
      </div>

      <div class="print-box-row">
        <div style="width:55%;">
          <div><b>Billed To:</b> ${Core.esc(inv.party_name)}</div>
          <div>${Core.esc(inv.party_address1 || '')} ${Core.esc(inv.party_city || '')}</div>
          <div><b>Party GSTIN:</b> ${Core.esc(inv.party_gstin || 'Unregistered')}</div>
          <div><b>POS:</b> ${Core.esc(inv.place_of_supply_code)}-${Core.esc(inv.place_of_supply_name)} (${inv.supply_type})</div>
        </div>
        <div style="width:43%;border-left:1px solid #000;padding-left:8px;">
          <div><b>Bill No:</b> ${Core.esc(inv.inv_no)} ${inv.supp_bill_no ? `(Supp: ${Core.esc(inv.supp_bill_no)})` : ''}</div>
          <div><b>Date:</b> ${Core.fmtDate(inv.inv_date)}</div>
          <div><b>Challan / LR:</b> ${Core.esc(inv.challan_no || '-')} / ${Core.esc(inv.lr_no || '-')}</div>
          <div><b>Vehicle / Trans:</b> ${Core.esc(inv.vehicle_no || '-')} / ${Core.esc(inv.transport_name || '-')}</div>
          <div><b>Broker:</b> ${Core.esc(inv.broker_name || 'Direct')} | <b>Due:</b> ${Core.fmtDate(inv.due_date || inv.inv_date)} (${inv.credit_days}d)</div>
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th>#</th><th>Description of Goods</th><th>HSN</th><th>Pcs</th><th>Mtrs</th><th>Wt</th><th>Per</th><th class="num">Rate</th><th class="num">Taxable</th>
            ${isIntra ? '<th class="num">CGST</th><th class="num">SGST</th>' : '<th class="num">IGST</th>'}
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${(inv.items || []).map(it => `
            <tr>
              <td>${it.sr_no}</td>
              <td>${Core.esc(it.item_name)} ${it.taka_no ? `<small>(T:${Core.esc(it.taka_no)})</small>` : ''}</td>
              <td>${Core.esc(it.hsn_code)}</td>
              <td class="num">${it.pcs || ''}</td>
              <td class="num">${Core.fmtNum(it.qty, 2)}</td>
              <td class="num">${it.weight ? Core.fmtNum(it.weight, 3) : ''}</td>
              <td>${Core.esc(it.unit_per || 'M')}</td>
              <td class="num">${Core.fmtNum(it.rate, 2)}</td>
              <td class="num">${Core.fmtNum(it.taxable_amt, 2)}</td>
              ${isIntra
                ? `<td class="num">${Core.fmtNum(it.cgst_amt)}<br><small>(${it.cgst_rate}%)</small></td><td class="num">${Core.fmtNum(it.sgst_amt)}<br><small>(${it.sgst_rate}%)</small></td>`
                : `<td class="num">${Core.fmtNum(it.igst_amt)}<br><small>(${it.igst_rate}%)</small></td>`}
              <td class="num"><b>${Core.fmtNum(it.total_amt)}</b></td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div class="print-box-row">
        <div style="width:56%;">
          ${s.pdf_show_hsn_summary !== '0' ? `
            <b>HSN Tax Summary:</b>
            <table class="print-table" style="margin-top:3px;">
              <tr><th>HSN</th><th>Taxable</th>${isIntra ? '<th>CGST</th><th>SGST</th>' : '<th>IGST</th>'}<th>Total Tax</th></tr>
              ${Object.values(hsnMap).map(h => `
                <tr><td>${Core.esc(h.hsn)} (${h.rate}%)</td><td class="num">${Core.fmtNum(h.taxable)}</td>${isIntra ? `<td class="num">${Core.fmtNum(h.cgst)}</td><td class="num">${Core.fmtNum(h.sgst)}</td>` : `<td class="num">${Core.fmtNum(h.igst)}</td>`}<td class="num">${Core.fmtNum(h.total)}</td></tr>
              `).join('')}
            </table>
          ` : ''}
          ${s.pdf_show_bank !== '0' && c.bank_name ? `<div style="margin-top:5px;"><b>Bank:</b> ${Core.esc(c.bank_name)} | <b>A/c:</b> ${Core.esc(c.bank_ac_no)} | <b>IFSC:</b> ${Core.esc(c.bank_ifsc)}</div>` : ''}
        </div>
        <div style="width:42%;border-left:1px solid #000;padding-left:8px;">
          <table style="width:100%;font-size:11px;">
            <tr><td>Gross Amount:</td><td class="num">${Core.fmtNum(inv.gross_amt)}</td></tr>
            ${inv.discount_amt ? `<tr><td>Discount:</td><td class="num">-${Core.fmtNum(inv.discount_amt)}</td></tr>` : ''}
            ${inv.freight_amt ? `<tr><td>Freight / Packing:</td><td class="num">${Core.fmtNum(inv.freight_amt)}</td></tr>` : ''}
            <tr><td>Taxable Value:</td><td class="num"><b>${Core.fmtNum(inv.taxable_amt)}</b></td></tr>
            ${isIntra
              ? `<tr><td>CGST Total:</td><td class="num">${Core.fmtNum(inv.cgst_amt)}</td></tr><tr><td>SGST Total:</td><td class="num">${Core.fmtNum(inv.sgst_amt)}</td></tr>`
              : `<tr><td>IGST Total:</td><td class="num">${Core.fmtNum(inv.igst_amt)}</td></tr>`}
            <tr><td>Round Off:</td><td class="num">${Core.fmtNum(inv.round_off)}</td></tr>
            <tr style="border-top:1px solid #000;font-size:13px;"><td><b>NET AMOUNT:</b></td><td class="num"><b>Rs. ${Core.fmtNum(inv.net_amt)}</b></td></tr>
          </table>
        </div>
      </div>

      <div class="print-box-row" style="font-size:10px;">
        <div style="width:65%;white-space:pre-line;"><b>Terms &amp; Conditions:</b>\n${Core.esc(c.terms || '')}</div>
        <div style="width:33%;text-align:right;display:flex;flex-direction:column;justify-content:space-between;">
          <div>For <b>${Core.esc(c.name)}</b></div>
          <div style="margin-top:26px;">Authorised Signatory</div>
        </div>
      </div>
    </div>
  `;
}

// Shared Challan Print Format Catalog (Used by Challan Entry & Challan Report)
window.CHALLAN_PRINT_FORMATS = [
  { value: 'BALANCED_3COPY', label: 'Balanced Meter Grid (3-Copy A4 | 8 Taka/Col | Diff ≤5m)' },
  { value: 'BALANCED_SINGLE', label: 'Balanced Meter Grid (Single A4 | 8 Taka/Col | Diff ≤5m)' },
  { value: 'BALANCED_8COL_3COPY', label: 'Balanced 8-Column Grid (3-Copy A4 | Diff ≤5m)' },
  { value: 'DESC_GRID_3COPY', label: '3-Copy A4 Grid (Descending Meters | 8 Taka/Col)' },
  { value: 'ASC_GRID_3COPY', label: '3-Copy A4 Grid (Ascending Meters | 8 Taka/Col)' },
  { value: 'SERIAL_GRID_3COPY', label: '3-Copy A4 Grid (Entry Serial Order | 8 Taka/Col)' },
  { value: 'SERIAL', label: 'Table List: Serial-Wise' },
  { value: 'ASC', label: 'Table List: Ascending Taka No' },
  { value: 'DESC', label: 'Table List: Descending Taka No' },
  { value: 'LOT', label: 'Table List: Lot-Wise Grouped' },
  { value: 'SUMMARY', label: 'Summary Only (Item + Lot)' },
  { value: 'A5', label: 'Compact A5 Takawise' }
];

// Smart Balanced-Meter Column Distributor (Keeps original entry SR NO intact for millan!)
function arrangeTakaColumns(rawItems, mode = 'BALANCED', rowsPerCol = 8, forceCols = 0) {
  const tagged = (rawItems || []).map((it, idx) => ({
    ...it,
    _entrySr: Number(it.sr_no || (idx + 1)),
    _mtr: Number(it.qty || 0)
  }));
  const n = tagged.length;
  if (!n) return { cols: [[]], numCols: 1, maxRows: 1, totals: [0], avg: 0, maxDiff: 0 };

  const numCols = forceCols > 0
    ? forceCols
    : Math.max(1, Math.min(8, Math.ceil(n / rowsPerCol)));

  // Balanced capacity per column (e.g., 48 takas / 6 cols = 8 each; 48 / 8 cols = 6 each)
  const baseCap = Math.floor(n / numCols);
  const remCap = n % numCols;
  const colCaps = Array.from({ length: numCols }, (_, c) => baseCap + (c < remCap ? 1 : 0));
  const cols = Array.from({ length: numCols }, () => []);
  const sums = Array(numCols).fill(0);

  if (mode === 'BALANCED') {
    // 1) Greedy LPT (largest meters first -> lowest-total column with available capacity)
    const desc = [...tagged].sort((a, b) => b._mtr - a._mtr || a._entrySr - b._entrySr);
    for (const item of desc) {
      let bestC = -1;
      let bestSum = Infinity;
      for (let c = 0; c < numCols; c++) {
        if (cols[c].length < colCaps[c] && sums[c] < bestSum) {
          bestSum = sums[c];
          bestC = c;
        }
      }
      cols[bestC].push(item);
      sums[bestC] += item._mtr;
    }

    // 2) Pairwise Swap Refinement to minimize maxColSum - minColSum (target <= 5m)
    const spreadOf = arr => Math.max(...arr) - Math.min(...arr);
    const varOf = (arr, mean) => arr.reduce((s, v) => s + (v - mean) * (v - mean), 0);
    const mean = sums.reduce((s, v) => s + v, 0) / numCols;

    for (let pass = 0; pass < 400; pass++) {
      let improved = false;
      let curSpread = spreadOf(sums);
      if (curSpread <= 0.01) break;
      let curVar = varOf(sums, mean);

      for (let c1 = 0; c1 < numCols; c1++) {
        for (let c2 = c1 + 1; c2 < numCols; c2++) {
          for (let i = 0; i < cols[c1].length; i++) {
            for (let j = 0; j < cols[c2].length; j++) {
              const a = cols[c1][i]._mtr;
              const b = cols[c2][j]._mtr;
              if (Math.abs(a - b) < 0.001) continue;
              const nextSums = [...sums];
              nextSums[c1] = sums[c1] - a + b;
              nextSums[c2] = sums[c2] - b + a;
              const ns = spreadOf(nextSums);
              const nv = varOf(nextSums, mean);
              if (ns < curSpread - 0.001 || (Math.abs(ns - curSpread) <= 0.001 && nv < curVar - 0.01)) {
                const tmp = cols[c1][i];
                cols[c1][i] = cols[c2][j];
                cols[c2][j] = tmp;
                sums[c1] = nextSums[c1];
                sums[c2] = nextSums[c2];
                curSpread = ns;
                curVar = nv;
                improved = true;
              }
            }
          }
        }
      }
      if (!improved) break;
    }

    // Keep each column ordered high->low meters for fast visual reading (SR NO remains original entry order!)
    cols.forEach(col => col.sort((a, b) => b._mtr - a._mtr || a._entrySr - b._entrySr));
  } else {
    const ordered = [...tagged];
    if (mode === 'DESC') ordered.sort((a, b) => b._mtr - a._mtr || a._entrySr - b._entrySr);
    if (mode === 'ASC') ordered.sort((a, b) => a._mtr - b._mtr || a._entrySr - b._entrySr);
    if (mode === 'SERIAL') ordered.sort((a, b) => a._entrySr - b._entrySr);
    let idx = 0;
    for (let c = 0; c < numCols; c++) {
      for (let r = 0; r < colCaps[c] && idx < ordered.length; r++) {
        cols[c].push(ordered[idx]);
        sums[c] += ordered[idx]._mtr;
        idx++;
      }
    }
  }

  const maxRows = Math.max(1, ...cols.map(c => c.length));
  const avg = sums.reduce((s, v) => s + v, 0) / numCols;
  const maxDiff = Math.max(...sums) - Math.min(...sums);
  return { cols, numCols, maxRows, totals: sums, avg, maxDiff };
}

function buildSingleGridCopyHtml(ch, c, layout, singleMode = false) {
  const quality = [...new Set((ch.items || []).map(x => x.item_name).filter(Boolean))].join(', ') || '-';
  const lots = [...new Set((ch.items || []).map(x => x.lot_no).filter(Boolean))];
  const lotLabel = ch.parcel_no || lots.join(', ') || '-';
  const { cols, numCols, maxRows, totals } = layout;

  const headCells = cols.map(() => `<th style="width:24px;">SR NO</th><th>METERS</th>`).join('');
  let bodyRows = '';
  for (let r = 0; r < maxRows; r++) {
    const isLast = r === maxRows - 1;
    bodyRows += `<tr class="${isLast ? 'ch3-last-data' : ''}">` + cols.map(col => {
      const it = col[r];
      if (!it) return `<td class="ch3-sr">&nbsp;</td><td class="ch3-mtr">&nbsp;</td>`;
      return `<td class="ch3-sr">${it._entrySr}</td><td class="ch3-mtr">${Core.fmtNum(it._mtr, 2)}</td>`;
    }).join('') + `</tr>`;
  }
  const subTotRow = `<tr class="ch3-subtot">` + totals.map(t => `<td colspan="2">${Core.fmtNum(t, 2)}</td>`).join('') + `</tr>`;
  const phLine = [c.phone ? `Phone : ${Core.esc(c.phone)}` : '', c.owner_whatsapp ? `Mobile : ${Core.esc(c.owner_whatsapp)}` : ''].filter(Boolean).join('  ');

  return `
    <div class="ch3-copy">
      <div class="ch3-shree">!! Shree Ganeshay Namah !!</div>
      <div class="ch3-hdr-grid">
        <div class="ch3-co">
          <div class="ch3-co-name">${Core.esc((c.name || '').toUpperCase())}</div>
          <div class="ch3-co-addr">${Core.esc([c.address1, c.city].filter(Boolean).join(', ').toUpperCase())}</div>
          ${phLine ? `<div class="ch3-co-addr">${phLine}</div>` : ''}
          <div class="ch3-gst-red">GSTIN : ${Core.esc(c.gstin || '-')}</div>
        </div>
        <div class="ch3-pty">
          <div class="ch3-pty-line"><span class="ch3-pty-lbl">Party :-</span> ${Core.esc((ch.party_name || '').toUpperCase())}</div>
          <div class="ch3-pty-addr">ADD - ${Core.esc([ch.party_address || ch.party_address1 || '', ch.station || ch.party_city || ''].filter(Boolean).join(', ').toUpperCase())}</div>
          <div class="ch3-gst-red">GSTIN : ${Core.esc(ch.party_gstin || 'UNREGISTERED')}</div>
        </div>
      </div>

      <div class="ch3-meta-grid">
        <div class="ch3-meta-left">
          <div>Quality : &nbsp; ${Core.esc(quality.toUpperCase())}</div>
          <div>Agent :- ${Core.esc((ch.broker_name || 'DIRECT').toUpperCase())}</div>
        </div>
        <div class="ch3-meta-right">
          <div>CHALLAN NO - &nbsp;&nbsp; <b>${Core.esc(ch.ch_no)}</b></div>
          <div>Challan Date - &nbsp;&nbsp; <b>${Core.fmtDate(ch.ch_date)}</b></div>
        </div>
      </div>

      <table class="ch3-grid-tbl ${singleMode ? 'single-lg' : ''}">
        <thead><tr>${headCells}</tr></thead>
        <tbody>${bodyRows}${subTotRow}</tbody>
      </table>

      <div class="ch3-tot-row">
        <div>
          Total Taka :- &nbsp;<span class="val">${ch.tot_pcs}</span>
          &nbsp;&nbsp;&nbsp;&nbsp; Total Meter :- &nbsp;<span class="val">${Core.fmtNum(ch.tot_qty, 2)}</span>
          <span class="lot-red">LOT NO=${Core.esc(lotLabel)}</span>
        </div>
        <div><span class="ch3-stamp">CHECKED</span></div>
        <div class="ch3-sign-box">For, ${Core.esc((c.name || '').toUpperCase())}</div>
      </div>

      <div class="ch3-foot-row">
        <div>Receiver Sing.__________</div>
        <div class="ch3-warn">NO ANY WEAVING DEFECT GUARANTEE ON GREY SO CHECK AND SEND MILL</div>
        <div>AUTH. SIGN</div>
      </div>
    </div>
  `;
}

// Multiple Challan Print Formats Builder (3-Copy Balanced Meter Grid + 8-Col + Desc/Asc/Serial Grids + List/Lot/Summary/A5)
function buildChallanPdfHtml(ch, fmt = 'BALANCED_3COPY') {
  const c = {
    name: ch.company_name || APP.company.name,
    address1: ch.company_address1 || APP.company.address1,
    city: ch.company_city || APP.company.city,
    phone: ch.company_phone || APP.company.phone || '',
    owner_whatsapp: ch.company_owner_whatsapp || APP.company.owner_whatsapp || '',
    gstin: ch.company_gstin || APP.company.gstin
  };

  // Classic Surat Textile Multi-Column Grid Formats (Original SR NO preserved!)
  const gridMap = {
    BALANCED_3COPY: { mode: 'BALANCED', copies: 3, forceCols: 0, label: 'Balanced Meter Grid (3-Copy A4)' },
    BALANCED_SINGLE: { mode: 'BALANCED', copies: 1, forceCols: 0, label: 'Balanced Meter Grid (Single A4)' },
    BALANCED_8COL_3COPY: { mode: 'BALANCED', copies: 3, forceCols: 8, label: 'Balanced 8-Column Grid (3-Copy A4)' },
    DESC_GRID_3COPY: { mode: 'DESC', copies: 3, forceCols: 0, label: 'Descending Meters Grid (3-Copy A4)' },
    ASC_GRID_3COPY: { mode: 'ASC', copies: 3, forceCols: 0, label: 'Ascending Meters Grid (3-Copy A4)' },
    SERIAL_GRID_3COPY: { mode: 'SERIAL', copies: 3, forceCols: 0, label: 'Original Entry Serial Grid (3-Copy A4)' }
  };

  if (gridMap[fmt]) {
    const cfg = gridMap[fmt];
    const layout = arrangeTakaColumns(ch.items || [], cfg.mode, 8, cfg.forceCols);
    const copyHtml = buildSingleGridCopyHtml(ch, c, layout, cfg.copies === 1);
    const diffColor = layout.maxDiff <= 5 ? '#1b5e20' : layout.maxDiff <= 10 ? '#e65100' : '#b71c1c';
    const note = `<div class="ch3-bal-note no-print">
      ${cfg.label} &nbsp;|&nbsp; Columns: <b>${layout.numCols}</b> × up to <b>${layout.maxRows}</b> taka/col &nbsp;|&nbsp;
      Avg/Col: <b>${Core.fmtNum(layout.avg, 2)} m</b> &nbsp;|&nbsp;
      Max Diff Between Columns: <span style="color:${diffColor};">${Core.fmtNum(layout.maxDiff, 2)} m</span>
      &nbsp;|&nbsp; (SR NO = Original Entry Serial for Millan)
    </div>`;
    return `${note}<div class="ch3-page ${cfg.copies === 1 ? 'single-copy' : ''}">${Array(cfg.copies).fill(copyHtml).join('')}</div>`;
  }

  let items = (ch.items || []).map((it, idx) => ({ ...it, _entrySr: Number(it.sr_no || (idx + 1)) }));
  const sortLabels = {
    SERIAL: 'SERIAL-WISE',
    ASC: 'TAKA ASCENDING ORDER',
    DESC: 'TAKA DESCENDING ORDER',
    LOT: 'LOT-WISE GROUPED',
    SUMMARY: 'SUMMARY ONLY',
    A5: 'COMPACT A5 TAKAWISE'
  };
  if (fmt === 'ASC') items.sort((a, b) => (parseInt(a.taka_no, 10) || 0) - (parseInt(b.taka_no, 10) || 0) || String(a.taka_no).localeCompare(String(b.taka_no)));
  if (fmt === 'DESC') items.sort((a, b) => (parseInt(b.taka_no, 10) || 0) - (parseInt(a.taka_no, 10) || 0) || String(b.taka_no).localeCompare(String(a.taka_no)));
  if (fmt === 'LOT') items.sort((a, b) => String(a.lot_no || '').localeCompare(String(b.lot_no || '')) || ((parseInt(a.taka_no, 10) || 0) - (parseInt(b.taka_no, 10) || 0)));

  let tableHtml = '';
  if (fmt === 'SUMMARY') {
    const grp = {};
    items.forEach(it => {
      const k = `${it.item_name}|${it.lot_no || '-'}`;
      if (!grp[k]) grp[k] = { item: it.item_name, hsn: it.hsn_code, lot: it.lot_no || '-', pcs: 0, qty: 0, wt: 0, rate: it.rate };
      grp[k].pcs += Number(it.pcs || 0); grp[k].qty += Number(it.qty || 0); grp[k].wt += Number(it.weight || 0);
    });
    tableHtml = `<table class="print-table"><thead><tr><th>Item</th><th>HSN</th><th>Lot</th><th class="num">Pcs/Taka</th><th class="num">Meters</th><th class="num">Weight</th><th class="num">Rate</th></tr></thead>
      <tbody>${Object.values(grp).map(g => `<tr><td>${Core.esc(g.item)}</td><td>${Core.esc(g.hsn)}</td><td>${Core.esc(g.lot)}</td><td class="num">${g.pcs}</td><td class="num">${Core.fmtNum(g.qty)}</td><td class="num">${Core.fmtNum(g.wt, 3)}</td><td class="num">${Core.fmtNum(g.rate)}</td></tr>`).join('')}</tbody></table>`;
  } else if (fmt === 'LOT') {
    const byLot = {};
    items.forEach(it => { const l = it.lot_no || 'GENERAL'; if (!byLot[l]) byLot[l] = []; byLot[l].push(it); });
    tableHtml = Object.entries(byLot).map(([lot, arr]) => {
      const lm = arr.reduce((s, x) => s + Number(x.qty || 0), 0);
      const lw = arr.reduce((s, x) => s + Number(x.weight || 0), 0);
      return `<div style="margin-top:6px;font-weight:bold;background:#eee;padding:2px 6px;border:1px solid #000;">LOT: ${Core.esc(lot)} (${arr.length} Taka | ${Core.fmtNum(lm)} Mtr | ${Core.fmtNum(lw, 3)} Kg)</div>
      <table class="print-table" style="margin-top:0;"><thead><tr><th>Entry SR</th><th>Taka No</th><th>Item</th><th class="num">Pcs</th><th class="num">Meters</th><th class="num">Weight</th><th class="num">Rate</th></tr></thead>
      <tbody>${arr.map(it => `<tr><td>${it._entrySr}</td><td><b>${Core.esc(it.taka_no)}</b></td><td>${Core.esc(it.item_name)}</td><td class="num">${it.pcs}</td><td class="num">${Core.fmtNum(it.qty)}</td><td class="num">${Core.fmtNum(it.weight, 3)}</td><td class="num">${Core.fmtNum(it.rate)}</td></tr>`).join('')}</tbody></table>`;
    }).join('');
  } else {
    tableHtml = `<table class="print-table">
      <thead><tr><th>Entry SR</th><th>Item Name</th><th>Lot</th><th>Taka No</th><th class="num">Pcs</th><th class="num">Meters</th><th class="num">Weight</th><th class="num">Rate</th></tr></thead>
      <tbody>${items.map(it => `<tr><td>${it._entrySr}</td><td>${Core.esc(it.item_name)}</td><td>${Core.esc(it.lot_no || '')}</td><td><b>${Core.esc(it.taka_no)}</b></td><td class="num">${it.pcs}</td><td class="num">${Core.fmtNum(it.qty)}</td><td class="num">${Core.fmtNum(it.weight, 3)}</td><td class="num">${Core.fmtNum(it.rate)}</td></tr>`).join('')}</tbody>
    </table>`;
  }

  return `
    <div class="print-sheet ${fmt === 'A5' ? 'compact-a5' : ''}">
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:5px;">
        <div><b>${ch.ch_type === 'PUR' ? 'PURCHASE CHALLAN (INWARD)' : 'SALES CHALLAN (TAKAWISE)'} — ${sortLabels[fmt] || ''}</b></div>
        <h2>${Core.esc(c.name)}</h2>
        <div>${Core.esc(c.address1)} ${Core.esc(c.city)} | GSTIN: ${Core.esc(c.gstin)}</div>
      </div>
      <div class="print-box-row">
        <div><b>M/s:</b> ${Core.esc(ch.party_name)}<br>${Core.esc(ch.party_address || ch.party_address1 || '')} ${Core.esc(ch.station || ch.party_city || '')}<br><b>Agent/Broker:</b> ${Core.esc(ch.broker_name || 'Direct')} | <b>GSTIN:</b> ${Core.esc(ch.party_gstin || '-')}</div>
        <div><b>Challan No:</b> ${Core.esc(ch.ch_no)}<br><b>Date:</b> ${Core.fmtDate(ch.ch_date)} | <b>Due Days:</b> ${ch.due_days || 0}<br><b>Parcel/LR:</b> ${Core.esc(ch.parcel_no || '-')} / ${Core.esc(ch.lr_no || '-')}</div>
      </div>
      ${tableHtml}
      <div class="summary-strip">Total Pcs: ${ch.tot_pcs} | Total Meters: ${Core.fmtNum(ch.tot_qty)} | Total Weight: ${Core.fmtNum(ch.tot_weight, 3)} Kg | Est. Amt: Rs. ${Core.fmtNum(ch.est_amt)}</div>
      <div style="display:flex;justify-content:space-between;margin-top:22px;font-size:10px;">
        <div>Receiver's Signature</div>
        <div>For <b>${Core.esc(c.name)}</b> (Authorised Signatory)</div>
      </div>
    </div>
  `;
}

// Sales / Purchase / Return Form (Company-Scoped, Auto-Broker, Pending Challan Picker, Multi-Format PDF, XLS, WA, SCAN)
MDI.register('invoice', (root, setTitle, params, winKey) => {
  const docType = params.doc_type || 'SAL';
  const titles = { SAL: 'Sales Bill (GST Invoice)', RETSAL: 'Sales Return (Credit Note)', PUR: 'Purchase Bill (GST Inward)', RETPUR: 'Purchase Return (Debit Note)' };
  const isPur = docType.includes('PUR');
  setTitle(`${titles[docType]} — [${APP.company.name}]`);

  const books = APP.bookSeries.filter(b => b.module === docType);

  let lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: isPur ? 'KGS.' : 'MTR.', rate: 0, disc_pct: 0, gst_rate: Number(APP.settings.gst_default_rate || 5), taka_no: '' }];
  let linkedChallanId = null;
  let editingId = null;
  let savedList = [];

  const render = async () => {
    const partyList = APP.parties;
    const bkCode = books[0]?.book_code || docType;
    const nextInfo = await Core.api(`/api/next-no?company_id=${APP.activeCompanyId}&module=${docType}&book_code=${bkCode}`);
    savedList = await Core.api(`/api/invoices?company_id=${APP.activeCompanyId}&doc_type=${docType}`);

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span id="inv-hdr-lbl">${titles[docType]} — Company: ${Core.esc(APP.company.name)}</span>
          <div style="display:flex;gap:4px;">
            <button class="vb-btn" id="inv-pick-ch" style="padding:1px 8px;">📥 Pull Pending Challan (F3)</button>
            <button class="vb-btn scan-btn" onclick="Scanner.open('${isPur ? 'PUR_BILL' : 'SAL_BILL'}')" style="padding:1px 8px;">📷 Scan Bill (F8)</button>
          </div>
        </div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Book Series</label>
            <select id="inv-book">${books.map(b => `<option value="${b.book_code}">${Core.esc(b.book_name)}</option>`).join('')}</select>
          </div>
          <div class="vb-field"><label>Bill / Serial No *</label><input id="inv-no" data-nocap="1" value="${Core.esc(nextInfo.next_no_str)}" /></div>
          <div class="vb-field"><label>Bill Date *</label><input id="inv-date" type="date" value="${Core.today()}" /></div>
          ${isPur ? `<div class="vb-field"><label>Supplier Bill No</label><input id="inv-sbno" data-nocap="1" placeholder="e.g. GU26563" /></div>` : `<div class="vb-field"><label>Challan No</label><input id="inv-chno" data-nocap="1" /></div>`}
          ${isPur ? `<div class="vb-field"><label>Challan No</label><input id="inv-chno" data-nocap="1" /></div>` : ''}
          <div class="vb-field"><label>Party Name *</label>
            <div class="field-with-add">
              <select id="inv-party">
                <option value="">-- Select Party --</option>
                ${partyList.map(p => `<option value="${p.id}">${Core.esc(p.name)} ${p.gstin ? '(' + p.gstin + ')' : ''}</option>`).join('')}
              </select>
              <button type="button" class="mini-add-btn" id="inv-add-party" title="Quick Create New Party (with GSTIN & +Broker)">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Agent / Broker (Auto)</label>
            <div class="field-with-add">
              <select id="inv-broker"><option value="">-- Direct --</option>${APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select>
              <button type="button" class="mini-add-btn" id="inv-add-broker" title="Quick Create New Broker">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Party GSTIN</label><input id="inv-pgstin" readonly /></div>
          <div class="vb-field"><label>POS &amp; Tax Split</label><input id="inv-pos" readonly /></div>
          <div class="vb-field"><label>Due Days</label><input id="inv-crdays" type="number" value="0" /></div>
          <div class="vb-field"><label>LR / Vehicle No</label><input id="inv-lr" data-nocap="1" placeholder="LR / Veh No" /></div>
          <div class="vb-field"><label>Transporter</label>
            <select id="inv-trans"><option value="">-- None --</option>${APP.transports.map(t => `<option value="${Core.esc(t.name)}">${Core.esc(t.name)}</option>`).join('')}</select>
          </div>
          <div class="vb-field"><label>Remark</label><input id="inv-remark" data-cap="1" /></div>
        </div>
        <div class="info-strip" id="inv-party-info">Select a party to auto-fill Broker, GSTIN, POS, Due Days &amp; Live Balance. Use <b>+</b> buttons to create Party, Broker, or Item+HSN directly!</div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>Item Details (Per: M=Meters, W=Weight, P=Pcs — Auto CGST/SGST/IGST)</span>
          <div style="display:flex;gap:4px;">
            <button class="vb-btn primary" id="inv-new-item" style="padding:1px 8px;">+ New Item / HSN</button>
            <button class="vb-btn" id="inv-add-row" style="padding:1px 8px;">+ Add Row</button>
          </div>
        </div>
        <div class="vb-table-wrap" style="max-height:175px;">
          <table class="vb-table" id="inv-items-tbl">
            <thead><tr><th>#</th><th>Item Name *</th><th>HSN</th><th>Pcs</th><th>Meters</th><th>Weight</th><th>Per</th><th>Rate *</th><th>Disc%</th><th>GST%</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">FinalAmt</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-grid-form" style="margin-top:6px;">
          <div class="vb-field"><label>Gross / Taxable</label><input id="inv-gross" readonly value="0.00" /></div>
          <div class="vb-field"><label>Add/Less Discount (-)</label><input id="inv-disc" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Freight / Add (+)</label><input id="inv-freight" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>CGST</label><input id="inv-cgst" readonly value="0.00" /></div>
          <div class="vb-field"><label>SGST</label><input id="inv-sgst" readonly value="0.00" /></div>
          <div class="vb-field"><label>IGST</label><input id="inv-igst" readonly value="0.00" /></div>
          <div class="vb-field"><label>Round Off</label><input id="inv-round" readonly value="0.00" /></div>
          <div class="vb-field"><label>NET AMT (Rs.)</label><input id="inv-net" readonly value="0.00" style="font-size:14px;color:#b71c1c;" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="inv-save">💾 Save Bill (Ctrl+S)</button>
          <button class="vb-btn" id="inv-reset">🆕 Add / New (F2)</button>
          <button class="vb-btn pdf-btn" id="inv-print-cur" style="display:none;">🖨️ Print / PDF</button>
          <button class="vb-btn danger" id="inv-del-cur" style="display:none;">🗑 Delete Bill</button>
          <button class="vb-btn xls-btn" id="inv-xls">📗 Export Register XLS (F7)</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Recent ${titles[docType]} — [${Core.esc(APP.company.name)}]</div>
        <div class="vb-table-wrap" style="max-height:175px;">
          <table class="vb-table">
            <thead><tr><th>Bill No</th><th>Date</th><th>Party</th><th>Broker</th><th>Supply</th><th class="num">Taxable</th><th class="num">GST</th><th class="num">Net Amt</th><th>Actions</th></tr></thead>
            <tbody>
              ${savedList.map(r => `
                <tr>
                  <td><b>${Core.esc(r.inv_no)}</b></td>
                  <td>${Core.fmtDate(r.inv_date)}</td>
                  <td>${Core.esc(r.party_name)}</td>
                  <td>${Core.esc(r.broker_name || '')}</td>
                  <td>${r.supply_type}</td>
                  <td class="num">${Core.fmtNum(r.taxable_amt)}</td>
                  <td class="num">${Core.fmtNum(r.cgst_amt + r.sgst_amt + r.igst_amt)}</td>
                  <td class="num"><b>${Core.fmtNum(r.net_amt)}</b></td>
                  <td>
                    <button class="vb-btn" onclick="window._invEdit(${r.id})" style="padding:1px 6px;">Edit</button>
                    <button class="vb-btn pdf-btn" onclick="window._invPdf(${r.id})" style="padding:1px 6px;">📄 PDF</button>
                    <button class="vb-btn wa-btn" onclick="window._invWa(${r.id},'PARTY')" style="padding:1px 6px;">📱 Party</button>
                    <button class="vb-btn wa-owner-btn" onclick="window._invWa(${r.id},'OWNER')" style="padding:1px 6px;">👔 Owner</button>
                    <button class="vb-btn danger" onclick="window._invDel(${r.id})" style="padding:1px 5px;">x</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div id="inv-ch-picker-host"></div>
    `;

    const getSupplyType = () => {
      const pid = Number(root.querySelector('#inv-party').value);
      const p = APP.parties.find(x => x.id === pid);
      if (!p) return 'INTRA';
      return p.state_code === APP.company.state_code ? 'INTRA' : 'INTER';
    };

    const recalc = () => {
      const st = getSupplyType();
      let gross = 0, cg = 0, sg = 0, ig = 0;
      lines.forEach((ln, idx) => {
        const bq = ln.unit_per === 'W' && ln.weight > 0 ? Number(ln.weight) : ln.unit_per === 'P' ? Number(ln.pcs || 0) : Number(ln.qty || 0);
        const base = bq * Number(ln.rate || 0);
        const disc = base * Number(ln.disc_pct || 0) / 100;
        const tax = base - disc;
        const gr = Number(ln.gst_rate || 0);
        const c = st === 'INTRA' ? tax * (gr / 2) / 100 : 0;
        const s = st === 'INTRA' ? tax * (gr / 2) / 100 : 0;
        const i = st === 'INTER' ? tax * gr / 100 : 0;
        gross += tax; cg += c; sg += s; ig += i;
        const tr = root.querySelectorAll('#inv-items-tbl tbody tr')[idx];
        if (tr) {
          tr.querySelector('.c-taxable').textContent = Core.fmtNum(tax);
          tr.querySelector('.c-cgst').textContent = Core.fmtNum(c);
          tr.querySelector('.c-sgst').textContent = Core.fmtNum(s);
          tr.querySelector('.c-igst').textContent = Core.fmtNum(i);
          tr.querySelector('.c-total').textContent = Core.fmtNum(tax + c + s + i);
        }
      });
      const exDisc = Number(root.querySelector('#inv-disc').value || 0);
      const fr = Number(root.querySelector('#inv-freight').value || 0);
      const rawNet = (gross - exDisc + fr) + cg + sg + ig;
      const doRound = APP.settings.gst_round_off !== '0';
      const net = doRound ? Math.round(rawNet) : rawNet;
      root.querySelector('#inv-gross').value = gross.toFixed(2);
      root.querySelector('#inv-cgst').value = cg.toFixed(2);
      root.querySelector('#inv-sgst').value = sg.toFixed(2);
      root.querySelector('#inv-igst').value = ig.toFixed(2);
      root.querySelector('#inv-round').value = (net - rawNet).toFixed(2);
      root.querySelector('#inv-net').value = net.toFixed(2);
    };

    const renderLines = () => {
      const itemOpts = `<option value="">-- Select Item --</option>` + APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)} [${Core.esc(i.hsn_code)}]</option>`).join('');
      const tbody = root.querySelector('#inv-items-tbl tbody');
      tbody.innerHTML = lines.map((ln, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><select class="ln-item" data-i="${idx}" style="width:160px;">${itemOpts}</select></td>
          <td><input class="ln-hsn" data-i="${idx}" value="${Core.esc(ln.hsn_code)}" style="width:55px;" /></td>
          <td><input class="ln-pcs" data-i="${idx}" type="number" value="${ln.pcs}" style="width:45px;" /></td>
          <td><input class="ln-qty" data-i="${idx}" type="number" step="0.01" value="${ln.qty}" style="width:65px;" /></td>
          <td><input class="ln-wt" data-i="${idx}" type="number" step="0.001" value="${ln.weight || 0}" style="width:65px;" /></td>
          <td><select class="ln-per" data-i="${idx}"><option value="M" ${ln.unit_per === 'M' ? 'selected' : ''}>M</option><option value="W" ${ln.unit_per === 'W' ? 'selected' : ''}>W</option><option value="P" ${ln.unit_per === 'P' ? 'selected' : ''}>P</option></select></td>
          <td><input class="ln-rate" data-i="${idx}" type="number" step="0.01" value="${ln.rate}" style="width:68px;" /></td>
          <td><input class="ln-disc" data-i="${idx}" type="number" step="0.1" value="${ln.disc_pct}" style="width:40px;" /></td>
          <td><input class="ln-gst" data-i="${idx}" type="number" step="0.5" value="${ln.gst_rate}" style="width:40px;" /></td>
          <td class="num c-taxable">0.00</td>
          <td class="num c-cgst">0.00</td>
          <td class="num c-sgst">0.00</td>
          <td class="num c-igst">0.00</td>
          <td class="num c-total"><b>0.00</b></td>
          <td><button class="vb-btn danger" onclick="window._invRmRow(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');

      lines.forEach((ln, idx) => {
        const sel = tbody.querySelector(`.ln-item[data-i="${idx}"]`);
        if (ln.item_id) sel.value = ln.item_id;
        sel.onchange = e => {
          const it = APP.items.find(x => x.id === Number(e.target.value));
          if (it) {
            lines[idx].item_id = it.id; lines[idx].item_name = it.name; lines[idx].hsn_code = it.hsn_code || '';
            lines[idx].unit_name = it.unit_name || 'MTR.';
            lines[idx].rate = docType.includes('SAL') ? it.sale_rate : it.purchase_rate;
            lines[idx].gst_rate = it.gst_rate;
            renderLines();
          }
        };
        tbody.querySelector(`.ln-per[data-i="${idx}"]`).onchange = e => { lines[idx].unit_per = e.target.value; recalc(); };
      });
      tbody.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('ln-hsn')) lines[i].hsn_code = e.target.value;
          if (e.target.classList.contains('ln-pcs')) lines[i].pcs = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-qty')) lines[i].qty = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-wt')) lines[i].weight = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-rate')) lines[i].rate = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-disc')) lines[i].disc_pct = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-gst')) lines[i].gst_rate = Number(e.target.value || 0);
          recalc();
        };
      });
      recalc();
    };

    const onPartyChange = async pid => {
      const p = APP.parties.find(x => x.id === Number(pid));
      if (!p) return;
      root.querySelector('#inv-pgstin').value = p.gstin || 'Unregistered';
      const st = p.state_code === APP.company.state_code ? 'INTRA (CGST + SGST)' : 'INTER (IGST)';
      root.querySelector('#inv-pos').value = `${p.state_code}-${p.state_name} | ${st}`;
      root.querySelector('#inv-crdays').value = p.credit_days || 0;
      if (p.broker_id) root.querySelector('#inv-broker').value = p.broker_id;
      try {
        const b = await Core.api(`/api/parties/balance?party_id=${p.id}&company_id=${APP.activeCompanyId}`);
        root.querySelector('#inv-party-info').textContent = `Broker: ${p.broker_name || 'Direct'} | City: ${p.city || '-'} | Mobile: ${p.whatsapp_no || p.mobile || '-'} | Balance: Rs. ${Core.fmtNum(b.balance)} ${b.drcr}`;
      } catch {}
      recalc();
    };

    const openChallanPicker = async () => {
      const chType = isPur ? 'PUR' : 'SAL';
      const pending = await Core.api(`/api/challans?company_id=${APP.activeCompanyId}&ch_type=${chType}&pending=1`);
      const host = root.querySelector('#inv-ch-picker-host');
      if (!pending.length) return Core.toast(`No pending ${chType} challans found.`, true);
      host.innerHTML = `
        <div class="modal-overlay" style="display:flex;">
          <div class="modal-box" style="max-width:720px;">
            <div class="modal-header"><span>Pick Pending ${chType} Challan to Bill</span><button class="vb-btn" onclick="this.closest('.modal-overlay').remove()">✖</button></div>
            <div class="modal-body" style="background:var(--bg-win);">
              <table class="vb-table">
                <thead><tr><th>Challan No</th><th>Date</th><th>Party</th><th class="num">Pcs</th><th class="num">Meters</th><th class="num">Weight</th><th>Pick</th></tr></thead>
                <tbody>${pending.map(c => `<tr><td><b>${Core.esc(c.ch_no)}</b></td><td>${Core.fmtDate(c.ch_date)}</td><td>${Core.esc(c.party_name)}</td><td class="num">${c.tot_pcs}</td><td class="num">${Core.fmtNum(c.tot_qty)}</td><td class="num">${Core.fmtNum(c.tot_weight, 3)}</td><td><button class="vb-btn primary" onclick="window._invPullCh(${c.id})">Pull</button></td></tr>`).join('')}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    };

    window._invPullCh = async chId => {
      const ch = await Core.api(`/api/challans/${chId}`);
      linkedChallanId = ch.id;
      root.querySelector('#inv-chno').value = ch.ch_no;
      root.querySelector('#inv-party').value = ch.party_id;
      await onPartyChange(ch.party_id);
      if (ch.broker_id) root.querySelector('#inv-broker').value = ch.broker_id;
      if (ch.due_days) root.querySelector('#inv-crdays').value = ch.due_days;
      if (ch.lr_no) root.querySelector('#inv-lr').value = ch.lr_no;
      // Group challan takas by item
      const grp = {};
      (ch.items || []).forEach(it => {
        const k = `${it.item_id}|${it.rate}`;
        if (!grp[k]) grp[k] = { item_id: it.item_id, item_name: it.item_name, hsn_code: it.hsn_code, pcs: 0, qty: 0, weight: 0, unit_per: it.unit_per || 'M', unit_name: 'MTR.', rate: it.rate, disc_pct: 0, gst_rate: Number(APP.items.find(x => x.id === it.item_id)?.gst_rate ?? 5), taka_no: '' };
        grp[k].pcs += Number(it.pcs || 1);
        grp[k].qty += Number(it.qty || 0);
        grp[k].weight += Number(it.weight || 0);
      });
      lines = Object.values(grp);
      root.querySelector('#inv-ch-picker-host').innerHTML = '';
      renderLines();
      Core.toast(`Pulled Challan ${ch.ch_no} (${ch.tot_pcs} pcs)`);
    };

    const doSave = async () => {
      const partyId = Number(root.querySelector('#inv-party').value);
      if (!partyId) return Core.toast('Please select a Party!', true);
      const validLines = lines.filter(l => l.item_id && (l.qty > 0 || l.weight > 0 || l.pcs > 0));
      if (!validLines.length) return Core.toast('Please add at least 1 valid item!', true);
      const crDays = Number(root.querySelector('#inv-crdays').value || 0);
      const invDate = root.querySelector('#inv-date').value;
      const due = new Date(invDate); due.setDate(due.getDate() + crDays);
      const pObj = APP.parties.find(x => x.id === partyId);

      try {
        const payload = {
          company_id: APP.activeCompanyId,
          doc_type: docType,
          book_code: root.querySelector('#inv-book').value,
          inv_no: root.querySelector('#inv-no').value.trim(),
          inv_date: invDate,
          supp_bill_no: root.querySelector('#inv-sbno')?.value.trim() || '',
          party_id: partyId,
          place_of_supply_code: pObj.state_code,
          challan_no: root.querySelector('#inv-chno').value.trim(),
          challan_id: linkedChallanId,
          lr_no: root.querySelector('#inv-lr').value.trim(),
          transport_name: root.querySelector('#inv-trans').value,
          broker_id: root.querySelector('#inv-broker').value || pObj.broker_id || null,
          credit_days: crDays,
          due_date: due.toISOString().slice(0, 10),
          discount_amt: Number(root.querySelector('#inv-disc').value || 0),
          freight_amt: Number(root.querySelector('#inv-freight').value || 0),
          remark: Core.smartFormat(root.querySelector('#inv-remark').value),
          items: validLines
        };
        if (editingId) {
          await Core.api(`/api/invoices/${editingId}`, { method: 'PUT', body: payload });
          Core.toast('Bill updated successfully!');
        } else {
          await Core.api('/api/invoices', { method: 'POST', body: payload });
          Core.toast('Bill saved successfully!');
        }
        editingId = null;
        linkedChallanId = null;
        lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: isPur ? 'KGS.' : 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 }];
        Core.loadDashboard();
        render();
      } catch (e) { Core.toast('Error: ' + e.message, true); }
    };

    const doXls = () => Core.exportExcel(`${docType}_bills.xls`, `${APP.company.name} - ${titles[docType]}`, ['Bill No','Date','Party','GSTIN','Broker','Supply','Taxable','CGST','SGST','IGST','Net Amt'], savedList.map(r => [r.inv_no, r.inv_date, r.party_name, r.party_gstin, r.broker_name || '', r.supply_type, Number(r.taxable_amt), Number(r.cgst_amt), Number(r.sgst_amt), Number(r.igst_amt), Number(r.net_amt)]));

    window._invEdit = async id => {
      try {
        const inv = await Core.api(`/api/invoices/${id}`);
        editingId = inv.id;
        linkedChallanId = inv.challan_id || null;
        root.querySelector('#inv-hdr-lbl').textContent = `EDITING ${titles[docType]} #${inv.inv_no}`;
        root.querySelector('#inv-no').value = inv.inv_no || '';
        root.querySelector('#inv-date').value = inv.inv_date || Core.today();
        if (root.querySelector('#inv-sbno')) root.querySelector('#inv-sbno').value = inv.supp_bill_no || '';
        root.querySelector('#inv-chno').value = inv.challan_no || '';
        root.querySelector('#inv-party').value = inv.party_id || '';
        await onPartyChange(inv.party_id);
        root.querySelector('#inv-broker').value = inv.broker_id || '';
        root.querySelector('#inv-crdays').value = inv.credit_days || 0;
        root.querySelector('#inv-lr').value = inv.lr_no || '';
        root.querySelector('#inv-trans').value = inv.transport_name || '';
        root.querySelector('#inv-remark').value = inv.remark || '';
        root.querySelector('#inv-disc').value = inv.discount_amt || 0;
        root.querySelector('#inv-freight').value = inv.freight_amt || 0;
        lines = (inv.items || []).map(it => ({
          item_id: it.item_id, item_name: it.item_name, hsn_code: it.hsn_code || '',
          pcs: Number(it.pcs || 0), qty: Number(it.qty || 0), weight: Number(it.weight || 0),
          unit_per: it.unit_per || (isPur ? 'W' : 'M'), unit_name: it.unit_name || (isPur ? 'KGS.' : 'MTR.'),
          rate: Number(it.rate || 0), disc_pct: Number(it.disc_pct || 0), gst_rate: Number(it.gst_rate || 5), taka_no: it.taka_no || ''
        }));
        if (!lines.length) lines.push({ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: isPur ? 'KGS.' : 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 });
        renderLines();
        root.querySelector('#inv-save').textContent = '💾 Update Bill (Ctrl+S)';
        root.querySelector('#inv-del-cur').style.display = 'inline-block';
        root.querySelector('#inv-print-cur').style.display = 'inline-block';
        root.scrollTop = 0;
        Core.toast(`Loaded Bill ${inv.inv_no} for editing`);
      } catch (e) { Core.toast(e.message, true); }
    };

    window._invRmRow = idx => { if (lines.length > 1) { lines.splice(idx, 1); renderLines(); } };
    root.querySelector('#inv-party').onchange = e => onPartyChange(e.target.value);
    root.querySelector('#inv-add-party').onclick = () => {
      Core.quickAddParty(p => {
        const sel = root.querySelector('#inv-party');
        sel.innerHTML = `<option value="">-- Select Party --</option>` + APP.parties.map(x => `<option value="${x.id}">${Core.esc(x.name)} ${x.gstin ? '(' + x.gstin + ')' : ''}</option>`).join('');
        sel.value = p.id;
        const bsel = root.querySelector('#inv-broker');
        bsel.innerHTML = `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('');
        onPartyChange(p.id);
      }, isPur ? 28 : 27);
    };
    root.querySelector('#inv-add-broker').onclick = () => {
      Core.quickAddBroker(b => {
        const bsel = root.querySelector('#inv-broker');
        bsel.innerHTML = `<option value="">-- Direct --</option>` + APP.brokers.map(x => `<option value="${x.id}">${Core.esc(x.name)}</option>`).join('');
        bsel.value = b.id;
      });
    };
    root.querySelector('#inv-new-item').onclick = () => {
      Core.quickAddItem(it => {
        const emptyIdx = lines.findIndex(l => !l.item_id);
        const row = { item_id: it.id, item_name: it.name, hsn_code: it.hsn_code || '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: it.unit_name || (isPur ? 'KGS.' : 'MTR.'), rate: isPur ? Number(it.purchase_rate || 0) : Number(it.sale_rate || 0), disc_pct: 0, gst_rate: Number(it.gst_rate || 5), taka_no: '' };
        if (emptyIdx >= 0) lines[emptyIdx] = row; else lines.push(row);
        renderLines();
      });
    };
    root.querySelector('#inv-pick-ch').onclick = openChallanPicker;
    root.querySelector('#inv-add-row').onclick = () => {
      lines.push({ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: isPur ? 'KGS.' : 'MTR.', rate: 0, disc_pct: 0, gst_rate: Number(APP.settings.gst_default_rate || 5) });
      renderLines();
    };
    root.querySelector('#inv-disc').oninput = recalc;
    root.querySelector('#inv-freight').oninput = recalc;
    root.querySelector('#inv-reset').onclick = () => { editingId = null; linkedChallanId = null; lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', unit_name: isPur ? 'KGS.' : 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 }]; render(); };
    root.querySelector('#inv-save').onclick = doSave;
    root.querySelector('#inv-xls').onclick = doXls;
    root.querySelector('#inv-print-cur').onclick = () => { if (editingId) window._invPdf(editingId); };
    root.querySelector('#inv-del-cur').onclick = () => { if (editingId) window._invDel(editingId); };

    MDI.setShortcuts(winKey, { F2: () => root.querySelector('#inv-reset').click(), F3: openChallanPicker, SAVE: doSave, F5: () => { if (editingId) window._invPdf(editingId); }, F7: doXls });
    renderLines();
  };

  window._invPdf = async id => {
    const inv = await Core.api(`/api/invoices/${id}`);
    const tpl = (APP.settings.wa_bill_template || '').replace('{party}', inv.party_name).replace('{doc_no}', inv.inv_no).replace('{date}', Core.fmtDate(inv.inv_date)).replace('{amount}', Core.fmtNum(inv.net_amt)).replace('{company}', inv.company_name || APP.company.name);
    Core.showPrintHtml(`Invoice ${inv.inv_no} - PDF`, buildInvoicePdfHtml(inv, 'A4'), {
      party_id: inv.party_id, phone: inv.party_whatsapp || inv.party_mobile, doc_type: inv.doc_type, doc_no: inv.inv_no, message: tpl
    }, {
      formats: [
        { value: 'A4', label: 'A4 Standard (Original)' },
        { value: 'A5', label: 'A5 Compact' },
        { value: 'DUP', label: 'Duplicate (Transporter)' },
        { value: 'TRIP', label: 'Triplicate (Supplier)' }
      ],
      onFormat: f => buildInvoicePdfHtml(inv, f)
    });
  };

  window._invWa = async (id, recipient_type = 'PARTY') => {
    const inv = await Core.api(`/api/invoices/${id}`);
    const tpl = (APP.settings.wa_bill_template || '').replace('{party}', inv.party_name).replace('{doc_no}', inv.inv_no).replace('{date}', Core.fmtDate(inv.inv_date)).replace('{amount}', Core.fmtNum(inv.net_amt)).replace('{company}', inv.company_name || APP.company.name);
    Core.openWhatsAppModal({ party_id: inv.party_id, phone: inv.party_whatsapp || inv.party_mobile, recipient_type, doc_type: inv.doc_type, doc_no: inv.inv_no, message: tpl });
  };

  window._invDel = async id => {
    if (!Core.confirmDelete('Delete this bill & its ledger entries?')) return;
    await Core.api(`/api/invoices/${id}`, { method: 'DELETE' });
    if (editingId === id) editingId = null;
    Core.loadDashboard();
    render();
  };

  MDI.setPrefillHandler(winKey, data => {
    if (data.doc_date) root.querySelector('#inv-date').value = data.doc_date;
    if (data.supp_bill_no && root.querySelector('#inv-sbno')) root.querySelector('#inv-sbno').value = data.supp_bill_no;
    if (data.challan_no) root.querySelector('#inv-chno').value = data.challan_no;
    if (data.lr_no || data.vehicle_no) root.querySelector('#inv-lr').value = [data.lr_no, data.vehicle_no].filter(Boolean).join(' / ');
    if (data.due_days) root.querySelector('#inv-crdays').value = data.due_days;
    if (data.remark) root.querySelector('#inv-remark').value = data.remark;
    if (data.party_name) {
      const mp = APP.parties.find(p => p.name.toLowerCase().includes(data.party_name.toLowerCase()) || (data.party_gstin && p.gstin === data.party_gstin));
      if (mp) {
        root.querySelector('#inv-party').value = mp.id;
        root.querySelector('#inv-party').dispatchEvent(new Event('change'));
      }
    }
    if (Array.isArray(data.items) && data.items.length) {
      lines = data.items.map(it => {
        const mi = APP.items.find(x => x.name.toLowerCase().includes((it.item_name || '').toLowerCase()) && it.item_name);
        return {
          item_id: mi?.id || '', item_name: mi?.name || it.item_name || '', hsn_code: it.hsn_code || mi?.hsn_code || '',
          pcs: Number(it.pcs || 0), qty: Number(it.qty || 0), weight: Number(it.weight || 0),
          unit_per: (it.unit_per || (isPur ? 'W' : 'M')).toUpperCase(), unit_name: mi?.unit_name || (isPur ? 'KGS.' : 'MTR.'),
          rate: Number(it.rate || 0), disc_pct: Number(it.disc_pct || 0), gst_rate: Number(it.gst_rate ?? mi?.gst_rate ?? 5)
        };
      });
      root.querySelector('#inv-add-row').click();
      lines.pop();
      Core.toast('Scanned bill data auto-filled! Please verify Party/Items before saving.');
    }
  });

  if (params.prefill) render().then(() => MDI.windows[winKey]?.applyPrefill?.(params.prefill));
  else render();
});

// Sales Challan (Takawise — pulls from SHARED PRODUCTION across ALL companies!) & Purchase Challan
MDI.register('challan', (root, setTitle, params, winKey) => {
  const chType = params.ch_type || 'SAL';
  const isPur = chType === 'PUR';
  setTitle(isPur ? `Purchase Challan (Inward) — [${APP.company.name}]` : `Sales Challan (Takawise) — [${APP.company.name}]`);
  let lines = [{ item_id: '', item_name: '', hsn_code: '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: 0 }];
  let editingId = null;

  const render = async () => {
    const mod = isPur ? 'PCHLN' : 'CHLN';
    const nextInfo = await Core.api(`/api/next-no?company_id=${APP.activeCompanyId}&module=${mod}`);
    const challans = await Core.api(`/api/challans?company_id=${APP.activeCompanyId}&ch_type=${chType}`);
    const partyOpts = `<option value="">-- Select Party --</option>` + APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('');
    const brokerOpts = `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span id="ch-hdr-lbl">${isPur ? 'Purchase Challan (Inward)' : 'Sales Challan (Takawise)'} — ${Core.esc(APP.company.name)}</span>
          <div style="display:flex;gap:4px;">
            ${!isPur ? `<button class="vb-btn primary" id="ch-pick-prod" style="padding:1px 8px;">🧵 Pick Shared Production Takas (F3)</button>` : ''}
            <button class="vb-btn scan-btn" onclick="Scanner.open('${isPur ? 'PUR_CHALLAN' : 'SAL_CHALLAN'}')" style="padding:1px 8px;">📷 Scan Challan (F8)</button>
          </div>
        </div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Challan No *</label><input id="ch-no" data-nocap="1" value="${Core.esc(nextInfo.next_no_str)}" /></div>
          <div class="vb-field"><label>Date *</label><input id="ch-date" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Party *</label>
            <div class="field-with-add">
              <select id="ch-party">${partyOpts}</select>
              <button type="button" class="mini-add-btn" id="ch-add-party" title="Quick Create New Party (with GSTIN & +Broker)">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Agent / Broker (Auto)</label>
            <div class="field-with-add">
              <select id="ch-broker">${brokerOpts}</select>
              <button type="button" class="mini-add-btn" id="ch-add-broker" title="Quick Create New Broker">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Station / City</label><input id="ch-station" data-cap="1" /></div>
          <div class="vb-field"><label>Due Days</label><input id="ch-due" type="number" value="0" /></div>
          <div class="vb-field"><label>Parcel No</label><input id="ch-parcel" data-nocap="1" /></div>
          <div class="vb-field"><label>LR / Vehicle No</label><input id="ch-lr" data-nocap="1" /></div>
          <div class="vb-field"><label>Default Rate</label><input id="ch-defrate" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Remark</label><input id="ch-rem" data-cap="1" /></div>
        </div>
        <div class="info-strip" id="ch-party-info">Select a Party to auto-fill Broker/Agent, Station &amp; Due Days. Use <b>+</b> buttons to create Party, Broker, or Item+HSN directly!</div>

        <div class="vb-table-wrap" style="margin-top:6px;max-height:175px;">
          <table class="vb-table" id="ch-tbl">
            <thead><tr><th>Sr</th><th>Item Name</th><th>Lot No</th><th>Taka No</th><th>Pcs</th><th>Meters</th><th>Weight</th><th>Per</th><th>Rate</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="summary-strip" id="ch-live-sum">Total Pcs: 0 | Total Meters: 0.00 | Total Weight: 0.000</div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="ch-new-item">+ New Item / HSN</button>
          <button class="vb-btn" id="ch-add">+ Add Taka Row (F2)</button>
          <button class="vb-btn primary" id="ch-save">💾 Save Challan (Ctrl+S)</button>
          <button class="vb-btn" id="ch-reset">🆕 Add / New</button>
          <button class="vb-btn pdf-btn" id="ch-print-cur" style="display:none;">🖨️ Print / PDF</button>
          <button class="vb-btn danger" id="ch-del-cur" style="display:none;">🗑 Delete Challan</button>
          <button class="vb-btn xls-btn" id="ch-xls">📗 Export List XLS (F7)</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Saved ${isPur ? 'Purchase' : 'Sales'} Challans (Multiple Print Orders: Asc / Desc / Lot / Serial!)</div>
        <div class="vb-table-wrap" style="max-height:200px;">
          <table class="vb-table">
            <thead><tr><th>Challan No</th><th>Date</th><th>Party</th><th>Broker</th><th class="num">Pcs</th><th class="num">Meters</th><th class="num">Weight</th><th>Billed</th><th>Actions</th></tr></thead>
            <tbody>
              ${challans.map(c => `
                <tr>
                  <td><b>${Core.esc(c.ch_no)}</b></td>
                  <td>${Core.fmtDate(c.ch_date)}</td>
                  <td>${Core.esc(c.party_name)}</td>
                  <td>${Core.esc(c.broker_name || '')}</td>
                  <td class="num">${c.tot_pcs}</td>
                  <td class="num">${Core.fmtNum(c.tot_qty)}</td>
                  <td class="num">${Core.fmtNum(c.tot_weight, 3)}</td>
                  <td>${c.billed_inv_no ? `<span class="badge badge-green">${Core.esc(c.billed_inv_no)}</span>` : '<span class="badge badge-red">Pending</span>'}</td>
                  <td>
                    <button class="vb-btn" onclick="window._chEdit(${c.id})" style="padding:1px 6px;">Edit</button>
                    <button class="vb-btn pdf-btn" onclick="window._chPdf(${c.id})" style="padding:1px 6px;">📄 PDF</button>
                    <button class="vb-btn wa-btn" onclick="window._chWa(${c.id},'PARTY')" style="padding:1px 6px;">📱 Party</button>
                    <button class="vb-btn wa-owner-btn" onclick="window._chWa(${c.id},'OWNER')" style="padding:1px 6px;">👔 Owner</button>
                    <button class="vb-btn danger" onclick="window._chDel(${c.id})" style="padding:1px 5px;">x</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div id="ch-prod-picker-host"></div>
    `;

    const updateSum = () => {
      const pcs = lines.reduce((s, x) => s + Number(x.pcs || 0), 0);
      const mtr = lines.reduce((s, x) => s + Number(x.qty || 0), 0);
      const wt = lines.reduce((s, x) => s + Number(x.weight || 0), 0);
      root.querySelector('#ch-live-sum').textContent = `Total Pcs: ${pcs} | Total Meters: ${Core.fmtNum(mtr)} | Total Weight: ${Core.fmtNum(wt, 3)} Kg`;
    };

    const drawLines = () => {
      const iOpts = `<option value="">-- Item --</option>` + APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('');
      const tb = root.querySelector('#ch-tbl tbody');
      tb.innerHTML = lines.map((ln, idx) => `
        <tr style="${ln.taka_prod_id ? 'background:#e8f5e9;' : ''}">
          <td>${idx + 1}</td>
          <td><select class="ci-item" data-i="${idx}" style="width:165px;">${iOpts}</select></td>
          <td><input class="ci-lot" data-i="${idx}" value="${Core.esc(ln.lot_no || '')}" style="width:70px;" /></td>
          <td><input class="ci-taka" data-i="${idx}" value="${Core.esc(ln.taka_no || '')}" style="width:75px;" /></td>
          <td><input class="ci-pcs" data-i="${idx}" type="number" value="${ln.pcs}" style="width:48px;" /></td>
          <td><input class="ci-qty" data-i="${idx}" type="number" step="0.01" value="${ln.qty}" style="width:70px;" /></td>
          <td><input class="ci-wt" data-i="${idx}" type="number" step="0.001" value="${ln.weight}" style="width:70px;" /></td>
          <td><select class="ci-per" data-i="${idx}"><option value="M" ${ln.unit_per === 'M' ? 'selected' : ''}>M</option><option value="W" ${ln.unit_per === 'W' ? 'selected' : ''}>W</option><option value="P" ${ln.unit_per === 'P' ? 'selected' : ''}>P</option></select></td>
          <td><input class="ci-rt" data-i="${idx}" type="number" step="0.01" value="${ln.rate}" style="width:65px;" /></td>
          <td><button class="vb-btn danger" onclick="window._chRm(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');
      lines.forEach((ln, idx) => {
        const sel = tb.querySelector(`.ci-item[data-i="${idx}"]`);
        if (ln.item_id) sel.value = ln.item_id;
        sel.onchange = e => {
          const it = APP.items.find(x => x.id === Number(e.target.value));
          if (it) { lines[idx].item_id = it.id; lines[idx].item_name = it.name; lines[idx].hsn_code = it.hsn_code; lines[idx].rate = Number(root.querySelector('#ch-defrate').value || it.sale_rate); drawLines(); }
        };
        tb.querySelector(`.ci-per[data-i="${idx}"]`).onchange = e => { lines[idx].unit_per = e.target.value; };
      });
      tb.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('ci-lot')) lines[i].lot_no = e.target.value;
          if (e.target.classList.contains('ci-taka')) lines[i].taka_no = e.target.value;
          if (e.target.classList.contains('ci-pcs')) lines[i].pcs = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-qty')) lines[i].qty = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-wt')) lines[i].weight = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-rt')) lines[i].rate = Number(e.target.value || 0);
          updateSum();
        };
      });
      updateSum();
    };

    const openProdPicker = async () => {
      const avail = await Core.api('/api/taka-production?status=IN_STOCK&sort=ASC');
      const host = root.querySelector('#ch-prod-picker-host');
      if (!avail.length) return Core.toast('No IN_STOCK Takas in Shared Production pool. Add Takas first!', true);
      host.innerHTML = `
        <div class="modal-overlay" style="display:flex;">
          <div class="modal-box" style="max-width:860px;">
            <div class="modal-header">
              <span>🧵 Shared Production Taka Pool — Available Across ALL Companies (${avail.length} Takas)</span>
              <button class="vb-btn" onclick="this.closest('.modal-overlay').remove()">✖</button>
            </div>
            <div class="modal-body" style="background:var(--bg-win);">
              <div style="display:flex;gap:8px;margin-bottom:6px;align-items:center;">
                <input id="pp-search" placeholder="Filter by Taka / Lot / Item / Loom..." style="padding:3px 6px;border:1px inset #888;width:260px;" />
                <button class="vb-btn" id="pp-selall">Check All</button>
                <button class="vb-btn primary" id="pp-add">✅ Add Selected Takas to Challan</button>
              </div>
              <div class="vb-table-wrap" style="max-height:320px;">
                <table class="vb-table" id="pp-tbl">
                  <thead><tr><th>Pick</th><th>Taka No</th><th>Lot</th><th>Loom</th><th>Item</th><th class="num">Meters</th><th class="num">Weight</th><th>Origin Co.</th></tr></thead>
                  <tbody>
                    ${avail.map((t, i) => `
                      <tr data-search="${Core.esc((t.taka_no + ' ' + t.lot_no + ' ' + t.item_name + ' ' + t.loom_no).toLowerCase())}">
                        <td><input type="checkbox" class="pp-chk" value="${i}" /></td>
                        <td><b>${Core.esc(t.taka_no)}</b></td>
                        <td>${Core.esc(t.lot_no)}</td>
                        <td>${Core.esc(t.loom_no)}</td>
                        <td>${Core.esc(t.item_name)}</td>
                        <td class="num">${Core.fmtNum(t.meters)}</td>
                        <td class="num">${Core.fmtNum(t.weight, 3)}</td>
                        <td>${Core.esc(t.origin_company_name || '')}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      `;
      host.querySelector('#pp-search').oninput = e => {
        const f = e.target.value.toLowerCase();
        host.querySelectorAll('#pp-tbl tbody tr').forEach(tr => { tr.style.display = !f || tr.dataset.search.includes(f) ? '' : 'none'; });
      };
      host.querySelector('#pp-selall').onclick = () => {
        host.querySelectorAll('#pp-tbl tbody tr').forEach(tr => { if (tr.style.display !== 'none') tr.querySelector('.pp-chk').checked = true; });
      };
      host.querySelector('#pp-add').onclick = () => {
        const defRate = Number(root.querySelector('#ch-defrate').value || 0);
        const picked = [...host.querySelectorAll('.pp-chk:checked')].map(ch => avail[Number(ch.value)]);
        if (!picked.length) return Core.toast('Select at least 1 Taka!', true);
        if (lines.length === 1 && !lines[0].item_id && !lines[0].taka_no) lines = [];
        picked.forEach(t => {
          if (lines.some(x => x.taka_prod_id === t.id)) return;
          lines.push({
            item_id: t.item_id || APP.items[0]?.id || '',
            item_name: t.item_name || APP.items[0]?.name || '',
            hsn_code: t.hsn_code || '',
            taka_no: t.taka_no,
            lot_no: t.lot_no || '',
            taka_prod_id: t.id,
            pcs: 1,
            qty: Number(t.meters || 0),
            weight: Number(t.weight || 0),
            unit_per: 'M',
            rate: defRate > 0 ? defRate : Number(t.rate || 0)
          });
        });
        host.innerHTML = '';
        drawLines();
        Core.toast(`Added ${picked.length} shared Taka(s) to Challan!`);
      };
    };

    root.querySelector('#ch-party').onchange = e => {
      const p = APP.parties.find(x => x.id === Number(e.target.value));
      if (!p) return;
      if (p.broker_id) root.querySelector('#ch-broker').value = p.broker_id;
      root.querySelector('#ch-station').value = p.city || '';
      root.querySelector('#ch-due').value = p.credit_days || 0;
      root.querySelector('#ch-party-info').textContent = `Auto-filled → Broker: ${p.broker_name || 'Direct'} | Station: ${p.city || '-'} | Due Days: ${p.credit_days || 0} | Mobile: ${p.whatsapp_no || p.mobile || '-'}`;
    };

    const doSave = async () => {
      const partyId = Number(root.querySelector('#ch-party').value);
      const valid = lines.filter(l => l.item_id);
      if (!partyId || !valid.length) return Core.toast('Select Party and at least 1 Item!', true);
      try {
        const payload = {
          company_id: APP.activeCompanyId,
          ch_type: chType,
          ch_no: root.querySelector('#ch-no').value.trim(),
          ch_date: root.querySelector('#ch-date').value,
          party_id: partyId,
          broker_id: root.querySelector('#ch-broker').value || null,
          station: Core.smartFormat(root.querySelector('#ch-station').value),
          due_days: Number(root.querySelector('#ch-due').value || 0),
          parcel_no: root.querySelector('#ch-parcel').value.trim(),
          lr_no: root.querySelector('#ch-lr').value.trim(),
          remark: Core.smartFormat(root.querySelector('#ch-rem').value),
          items: valid
        };
        if (editingId) {
          await Core.api(`/api/challans/${editingId}`, { method: 'PUT', body: payload });
          Core.toast('Challan updated!');
        } else {
          await Core.api('/api/challans', { method: 'POST', body: payload });
          Core.toast('Challan saved!');
        }
        editingId = null;
        lines = [{ item_id: '', item_name: '', hsn_code: '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: 0 }];
        Core.loadDashboard();
        render();
      } catch (e) { Core.toast(e.message, true); }
    };

    window._chEdit = async id => {
      try {
        const ch = await Core.api(`/api/challans/${id}`);
        editingId = ch.id;
        root.querySelector('#ch-hdr-lbl').textContent = `EDITING Challan #${ch.ch_no}`;
        root.querySelector('#ch-no').value = ch.ch_no || '';
        root.querySelector('#ch-date').value = ch.ch_date || Core.today();
        root.querySelector('#ch-party').value = ch.party_id || '';
        root.querySelector('#ch-broker').value = ch.broker_id || '';
        root.querySelector('#ch-station').value = ch.station || '';
        root.querySelector('#ch-due').value = ch.due_days || 0;
        root.querySelector('#ch-parcel').value = ch.parcel_no || '';
        root.querySelector('#ch-lr').value = ch.lr_no || '';
        root.querySelector('#ch-rem').value = ch.remark || '';
        lines = (ch.items || []).map(it => ({
          item_id: it.item_id, item_name: it.item_name, hsn_code: it.hsn_code || '',
          taka_no: it.taka_no || '', lot_no: it.lot_no || '', taka_prod_id: it.taka_prod_id || null,
          pcs: Number(it.pcs || 1), qty: Number(it.qty || 0), weight: Number(it.weight || 0),
          unit_per: it.unit_per || (isPur ? 'W' : 'M'), rate: Number(it.rate || 0)
        }));
        if (!lines.length) lines.push({ item_id: '', item_name: '', hsn_code: '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: 0 });
        drawLines();
        root.querySelector('#ch-save').textContent = '💾 Update Challan (Ctrl+S)';
        root.querySelector('#ch-del-cur').style.display = 'inline-block';
        root.querySelector('#ch-print-cur').style.display = 'inline-block';
        Core.toast(`Loaded Challan ${ch.ch_no} for editing`);
      } catch (e) { Core.toast(e.message, true); }
    };

    const doXls = () => Core.exportExcel(`${chType}_challans.xls`, `${APP.company.name} - ${chType} Challans`, ['Challan No','Date','Party','Broker','Pcs','Meters','Weight','Billed'], challans.map(c => [c.ch_no, c.ch_date, c.party_name, c.broker_name || '', Number(c.tot_pcs), Number(c.tot_qty), Number(c.tot_weight), c.billed_inv_no || 'Pending']));

    window._chRm = idx => { if (lines.length > 1) { lines.splice(idx, 1); drawLines(); } };
    root.querySelector('#ch-add-party').onclick = () => {
      Core.quickAddParty(p => {
        const ps = root.querySelector('#ch-party');
        ps.innerHTML = `<option value="">-- Select Party --</option>` + APP.parties.map(x => `<option value="${x.id}">${Core.esc(x.name)}</option>`).join('');
        ps.value = p.id;
        const bs = root.querySelector('#ch-broker');
        bs.innerHTML = `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('');
        ps.dispatchEvent(new Event('change'));
      }, isPur ? 28 : 27);
    };
    root.querySelector('#ch-add-broker').onclick = () => {
      Core.quickAddBroker(b => {
        const bs = root.querySelector('#ch-broker');
        bs.innerHTML = `<option value="">-- Direct --</option>` + APP.brokers.map(x => `<option value="${x.id}">${Core.esc(x.name)}</option>`).join('');
        bs.value = b.id;
      });
    };
    root.querySelector('#ch-new-item').onclick = () => {
      Core.quickAddItem(it => {
        const emptyIdx = lines.findIndex(l => !l.item_id);
        const row = { item_id: it.id, item_name: it.name, hsn_code: it.hsn_code || '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: Number(root.querySelector('#ch-defrate').value || it.sale_rate || 0) };
        if (emptyIdx >= 0) lines[emptyIdx] = row; else lines.push(row);
        drawLines();
      });
    };
    root.querySelector('#ch-add').onclick = () => { lines.push({ item_id: '', item_name: '', hsn_code: '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: Number(root.querySelector('#ch-defrate').value || 0) }); drawLines(); };
    root.querySelector('#ch-reset').onclick = () => { editingId = null; lines = [{ item_id: '', item_name: '', hsn_code: '', taka_no: '', lot_no: '', taka_prod_id: null, pcs: 1, qty: 0, weight: 0, unit_per: isPur ? 'W' : 'M', rate: 0 }]; render(); };
    root.querySelector('#ch-print-cur').onclick = () => { if (editingId) window._chPdf(editingId); };
    root.querySelector('#ch-del-cur').onclick = () => { if (editingId) window._chDel(editingId); };
    if (root.querySelector('#ch-pick-prod')) root.querySelector('#ch-pick-prod').onclick = openProdPicker;
    root.querySelector('#ch-save').onclick = doSave;
    root.querySelector('#ch-xls').onclick = doXls;
    MDI.setShortcuts(winKey, { F2: () => root.querySelector('#ch-add').click(), F3: !isPur ? openProdPicker : undefined, SAVE: doSave, F5: () => { if (editingId) window._chPdf(editingId); }, F7: doXls });
    drawLines();
  };

  window._chPdf = async id => {
    const ch = await Core.api(`/api/challans/${id}`);
    const msg = (APP.settings.wa_challan_template || '').replace('{party}', ch.party_name).replace('{doc_no}', ch.ch_no).replace('{date}', Core.fmtDate(ch.ch_date)).replace('{qty}', Core.fmtNum(ch.tot_qty)).replace('{pcs}', ch.tot_pcs).replace('{company}', ch.company_name || APP.company.name);
    Core.showPrintHtml(`Challan ${ch.ch_no} - PDF`, buildChallanPdfHtml(ch, 'BALANCED_3COPY'), {
      party_id: ch.party_id, phone: ch.party_whatsapp || ch.party_mobile, doc_type: 'CHALLAN', doc_no: ch.ch_no, message: msg
    }, {
      formats: window.CHALLAN_PRINT_FORMATS,
      selectedFormat: 'BALANCED_3COPY',
      onFormat: f => buildChallanPdfHtml(ch, f)
    });
  };

  window._chWa = async (id, recipient_type = 'PARTY') => {
    const ch = await Core.api(`/api/challans/${id}`);
    const msg = (APP.settings.wa_challan_template || '').replace('{party}', ch.party_name).replace('{doc_no}', ch.ch_no).replace('{date}', Core.fmtDate(ch.ch_date)).replace('{qty}', Core.fmtNum(ch.tot_qty)).replace('{pcs}', ch.tot_pcs).replace('{company}', ch.company_name || APP.company.name);
    Core.openWhatsAppModal({ party_id: ch.party_id, phone: ch.party_whatsapp || ch.party_mobile, recipient_type, doc_type: 'CHALLAN', doc_no: ch.ch_no, message: msg });
  };

  window._chDel = async id => {
    if (!Core.confirmDelete('Delete challan? (Any linked shared Takas will return to IN STOCK)')) return;
    await Core.api(`/api/challans/${id}`, { method: 'DELETE' });
    if (editingId === id) editingId = null;
    Core.loadDashboard();
    render();
  };

  MDI.setPrefillHandler(winKey, data => {
    if (data.doc_date) root.querySelector('#ch-date').value = data.doc_date;
    if (data.station) root.querySelector('#ch-station').value = data.station;
    if (data.parcel_no) root.querySelector('#ch-parcel').value = data.parcel_no;
    if (data.due_days) root.querySelector('#ch-due').value = data.due_days;
    if (data.rate) root.querySelector('#ch-defrate').value = data.rate;
    if (data.lr_no || data.vehicle_no) root.querySelector('#ch-lr').value = [data.lr_no, data.vehicle_no].filter(Boolean).join(' / ');
    if (data.party_name) {
      const mp = APP.parties.find(p => p.name.toLowerCase().includes(data.party_name.toLowerCase()));
      if (mp) { root.querySelector('#ch-party').value = mp.id; root.querySelector('#ch-party').dispatchEvent(new Event('change')); }
    }
    if (Array.isArray(data.items) && data.items.length) {
      lines = data.items.map(it => {
        const mi = APP.items.find(x => x.name.toLowerCase().includes((it.item_name || '').toLowerCase()) && it.item_name);
        return {
          item_id: mi?.id || APP.items[0]?.id || '', item_name: mi?.name || it.item_name || '', hsn_code: it.hsn_code || mi?.hsn_code || '',
          taka_no: it.taka_no || '', lot_no: it.lot_no || '', taka_prod_id: null,
          pcs: Number(it.pcs || 1), qty: Number(it.qty || 0), weight: Number(it.weight || 0),
          unit_per: isPur ? 'W' : 'M', rate: Number(it.rate || data.rate || 0)
        };
      });
      root.querySelector('#ch-add').click();
      lines.pop();
      Core.toast('Scanned Challan data auto-filled!');
    }
  });

  if (params.prefill) render().then(() => MDI.windows[winKey]?.applyPrefill?.(params.prefill));
  else render();
});
