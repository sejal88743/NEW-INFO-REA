// GST Invoice Print HTML Builder
function buildInvoicePdfHtml(inv) {
  const c = APP.company;
  const s = APP.settings;
  const titleMap = { SAL: 'TAX INVOICE', RETSAL: 'CREDIT NOTE (SALES RETURN)', PUR: 'PURCHASE BILL (GST)', RETPUR: 'DEBIT NOTE (PURCHASE RETURN)' };
  const isIntra = inv.supply_type === 'INTRA';

  // HSN Summary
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
    <div class="print-sheet">
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;">
        <div style="font-size:10px;font-weight:bold;letter-spacing:1px;">${titleMap[inv.doc_type] || 'GST INVOICE'}</div>
        <h2 style="margin:2px 0;">${Core.esc(c.name)}</h2>
        <div>${Core.esc(c.address1)} ${Core.esc(c.address2)} ${Core.esc(c.city)} ${Core.esc(c.pincode)}</div>
        <div><b>GSTIN:</b> ${Core.esc(c.gstin)} | <b>State:</b> ${Core.esc(c.state_code)}-${Core.esc(c.state_name)} | <b>Ph:</b> ${Core.esc(c.phone)}</div>
      </div>

      <div class="print-box-row">
        <div style="width:55%;">
          <div><b>Billed To:</b> ${Core.esc(inv.party_name)}</div>
          <div>${Core.esc(inv.party_address1 || '')} ${Core.esc(inv.party_city || '')}</div>
          <div><b>Party GSTIN:</b> ${Core.esc(inv.party_gstin || 'Unregistered')}</div>
          <div><b>Place of Supply:</b> ${Core.esc(inv.place_of_supply_code)}-${Core.esc(inv.place_of_supply_name)} (${inv.supply_type})</div>
        </div>
        <div style="width:43%;border-left:1px solid #000;padding-left:8px;">
          <div><b>Invoice No:</b> ${Core.esc(inv.inv_no)}</div>
          <div><b>Date:</b> ${Core.fmtDate(inv.inv_date)}</div>
          <div><b>Challan / LR No:</b> ${Core.esc(inv.challan_no || '-')} / ${Core.esc(inv.lr_no || '-')}</div>
          <div><b>Vehicle / Transport:</b> ${Core.esc(inv.vehicle_no || '-')} / ${Core.esc(inv.transport_name || '-')}</div>
          <div><b>Broker:</b> ${Core.esc(inv.broker_name || 'Direct')} | <b>Cr Days:</b> ${inv.credit_days}</div>
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th>#</th><th>Description of Goods</th><th>HSN</th><th>Pcs</th><th>Qty</th><th>Unit</th><th class="num">Rate</th><th class="num">Taxable</th>
            ${isIntra ? '<th class="num">CGST</th><th class="num">SGST</th>' : '<th class="num">IGST</th>'}
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${(inv.items || []).map(it => `
            <tr>
              <td>${it.sr_no}</td>
              <td>${Core.esc(it.item_name)}</td>
              <td>${Core.esc(it.hsn_code)}</td>
              <td class="num">${it.pcs || ''}</td>
              <td class="num">${Core.fmtNum(it.qty, 2)}</td>
              <td>${Core.esc(it.unit_name)}</td>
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
        <div style="width:55%;">
          ${s.pdf_show_hsn_summary !== '0' ? `
            <b>HSN Tax Summary:</b>
            <table class="print-table" style="margin-top:3px;">
              <tr><th>HSN</th><th>Taxable</th>${isIntra ? '<th>CGST</th><th>SGST</th>' : '<th>IGST</th>'}<th>Total Tax</th></tr>
              ${Object.values(hsnMap).map(h => `
                <tr><td>${Core.esc(h.hsn)} (${h.rate}%)</td><td class="num">${Core.fmtNum(h.taxable)}</td>${isIntra ? `<td class="num">${Core.fmtNum(h.cgst)}</td><td class="num">${Core.fmtNum(h.sgst)}</td>` : `<td class="num">${Core.fmtNum(h.igst)}</td>`}<td class="num">${Core.fmtNum(h.total)}</td></tr>
              `).join('')}
            </table>
          ` : ''}
          ${s.pdf_show_bank !== '0' && c.bank_name ? `<div style="margin-top:6px;"><b>Bank:</b> ${Core.esc(c.bank_name)} | <b>A/c:</b> ${Core.esc(c.bank_ac_no)} | <b>IFSC:</b> ${Core.esc(c.bank_ifsc)}</div>` : ''}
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
          <div style="margin-top:28px;">Authorised Signatory</div>
        </div>
      </div>
    </div>
  `;
}

// Sales / Purchase / Return Form
MDI.register('invoice', (root, setTitle, params) => {
  const docType = params.doc_type || 'SAL';
  const titles = { SAL: 'Sales Bill (GST Invoice)', RETSAL: 'Sales Return (Credit Note)', PUR: 'Purchase Bill (GST Inward)', RETPUR: 'Purchase Return (Debit Note)' };
  setTitle(titles[docType]);

  const books = APP.bookSeries.filter(b => b.module === docType);
  const partyGroupFilter = docType.includes('SAL') ? [27, 26, 4] : [26, 27, 4];
  const partyList = APP.parties.filter(p => partyGroupFilter.includes(p.group_id) || p.gstin);

  let lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 1, unit_name: 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 }];
  let savedList = [];

  const render = async () => {
    const bkCode = books[0]?.book_code || docType;
    const nextInfo = await Core.api(`/api/next-no?module=${docType}&book_code=${bkCode}`);
    savedList = await Core.api(`/api/invoices?doc_type=${docType}`);

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">${titles[docType]} — Header &amp; Party</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Book Series</label>
            <select id="inv-book">${books.map(b => `<option value="${b.book_code}">${Core.esc(b.book_name)}</option>`).join('')}</select>
          </div>
          <div class="vb-field"><label>Invoice / Bill No *</label><input id="inv-no" value="${Core.esc(nextInfo.next_no_str)}" /></div>
          <div class="vb-field"><label>Date *</label><input id="inv-date" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Party Name *</label>
            <select id="inv-party">
              <option value="">-- Select Party --</option>
              ${partyList.map(p => `<option value="${p.id}">${Core.esc(p.name)} ${p.gstin ? '(' + p.gstin + ')' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="vb-field"><label>Party GSTIN</label><input id="inv-pgstin" readonly /></div>
          <div class="vb-field"><label>Place of Supply &amp; Tax Type</label><input id="inv-pos" readonly /></div>
          <div class="vb-field"><label>Challan No</label><input id="inv-chno" /></div>
          <div class="vb-field"><label>LR / Vehicle No</label><input id="inv-lr" placeholder="LR / Veh No" /></div>
          <div class="vb-field"><label>Transporter</label>
            <select id="inv-trans"><option value="">-- None --</option>${APP.transports.map(t => `<option value="${Core.esc(t.name)}">${Core.esc(t.name)}</option>`).join('')}</select>
          </div>
          <div class="vb-field"><label>Broker</label>
            <select id="inv-broker"><option value="">-- Direct --</option>${APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select>
          </div>
          <div class="vb-field"><label>Credit Days</label><input id="inv-crdays" type="number" value="0" /></div>
          <div class="vb-field"><label>Remark</label><input id="inv-remark" /></div>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Line Items (HSN + Auto CGST/SGST/IGST) <button class="vb-btn" id="inv-add-row" style="float:right;padding:1px 8px;">+ Add Row</button></div>
        <div class="vb-table-wrap" style="max-height:190px;">
          <table class="vb-table" id="inv-items-tbl">
            <thead><tr><th>#</th><th>Item *</th><th>HSN</th><th>Pcs/Taka</th><th>Qty *</th><th>Unit</th><th>Rate *</th><th>Disc%</th><th>GST%</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Total</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-grid-form" style="margin-top:8px;">
          <div class="vb-field"><label>Gross Amount</label><input id="inv-gross" readonly value="0.00" /></div>
          <div class="vb-field"><label>Extra Discount (Rs.)</label><input id="inv-disc" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Freight / Packing (+)</label><input id="inv-freight" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>CGST Total</label><input id="inv-cgst" readonly value="0.00" /></div>
          <div class="vb-field"><label>SGST Total</label><input id="inv-sgst" readonly value="0.00" /></div>
          <div class="vb-field"><label>IGST Total</label><input id="inv-igst" readonly value="0.00" /></div>
          <div class="vb-field"><label>Round Off</label><input id="inv-round" readonly value="0.00" /></div>
          <div class="vb-field"><label>NET AMOUNT (Rs.)</label><input id="inv-net" readonly value="0.00" style="font-size:14px;color:#b71c1c;" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="inv-save">💾 Save ${docType}</button>
          <button class="vb-btn" id="inv-reset">🆕 New Bill</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Recent ${titles[docType]} Records (Click PDF or WhatsApp to Send Directly!)</div>
        <div class="vb-table-wrap" style="max-height:180px;">
          <table class="vb-table">
            <thead><tr><th>Bill No</th><th>Date</th><th>Party</th><th>GSTIN</th><th>Supply</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Net Amt</th><th>PDF / WhatsApp</th></tr></thead>
            <tbody>
              ${savedList.map(r => `
                <tr>
                  <td><b>${Core.esc(r.inv_no)}</b></td>
                  <td>${Core.fmtDate(r.inv_date)}</td>
                  <td>${Core.esc(r.party_name)}</td>
                  <td>${Core.esc(r.party_gstin)}</td>
                  <td>${r.supply_type}</td>
                  <td class="num">${Core.fmtNum(r.taxable_amt)}</td>
                  <td class="num">${Core.fmtNum(r.cgst_amt)}</td>
                  <td class="num">${Core.fmtNum(r.sgst_amt)}</td>
                  <td class="num">${Core.fmtNum(r.igst_amt)}</td>
                  <td class="num"><b>${Core.fmtNum(r.net_amt)}</b></td>
                  <td>
                    <button class="vb-btn pdf-btn" onclick="window._invPdf(${r.id})">📄 PDF</button>
                    <button class="vb-btn wa-btn" onclick="window._invWa(${r.id})">📱 WhatsApp</button>
                    <button class="vb-btn danger" onclick="window._invDel(${r.id},'${docType}')">Del</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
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
        const base = Number(ln.qty || 0) * Number(ln.rate || 0);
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
          <td><select class="ln-item" data-i="${idx}" style="width:170px;">${itemOpts}</select></td>
          <td><input class="ln-hsn" data-i="${idx}" value="${Core.esc(ln.hsn_code)}" style="width:65px;" /></td>
          <td><input class="ln-pcs" data-i="${idx}" type="number" value="${ln.pcs}" style="width:55px;" /></td>
          <td><input class="ln-qty" data-i="${idx}" type="number" step="0.01" value="${ln.qty}" style="width:70px;" /></td>
          <td><input class="ln-unit" data-i="${idx}" value="${Core.esc(ln.unit_name)}" style="width:50px;" /></td>
          <td><input class="ln-rate" data-i="${idx}" type="number" step="0.01" value="${ln.rate}" style="width:75px;" /></td>
          <td><input class="ln-disc" data-i="${idx}" type="number" step="0.1" value="${ln.disc_pct}" style="width:45px;" /></td>
          <td><input class="ln-gst" data-i="${idx}" type="number" step="0.5" value="${ln.gst_rate}" style="width:45px;" /></td>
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
            lines[idx].item_id = it.id;
            lines[idx].item_name = it.name;
            lines[idx].hsn_code = it.hsn_code || '';
            lines[idx].unit_name = it.unit_name || 'MTR.';
            lines[idx].rate = docType.includes('SAL') ? it.sale_rate : it.purchase_rate;
            lines[idx].gst_rate = it.gst_rate;
            renderLines();
          }
        };
      });

      tbody.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('ln-hsn')) lines[i].hsn_code = e.target.value;
          if (e.target.classList.contains('ln-pcs')) lines[i].pcs = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-qty')) lines[i].qty = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-unit')) lines[i].unit_name = e.target.value;
          if (e.target.classList.contains('ln-rate')) lines[i].rate = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-disc')) lines[i].disc_pct = Number(e.target.value || 0);
          if (e.target.classList.contains('ln-gst')) lines[i].gst_rate = Number(e.target.value || 0);
          recalc();
        };
      });
      recalc();
    };

    window._invRmRow = idx => {
      if (lines.length > 1) { lines.splice(idx, 1); renderLines(); }
    };

    root.querySelector('#inv-party').onchange = e => {
      const p = APP.parties.find(x => x.id === Number(e.target.value));
      if (p) {
        root.querySelector('#inv-pgstin').value = p.gstin || 'Unregistered';
        const st = p.state_code === APP.company.state_code ? 'INTRA (CGST + SGST)' : 'INTER (IGST)';
        root.querySelector('#inv-pos').value = `${p.state_code}-${p.state_name} | ${st}`;
        root.querySelector('#inv-crdays').value = p.credit_days || 0;
        if (p.broker_id) root.querySelector('#inv-broker').value = p.broker_id;
      }
      recalc();
    };

    root.querySelector('#inv-add-row').onclick = () => {
      lines.push({ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 1, unit_name: 'MTR.', rate: 0, disc_pct: 0, gst_rate: Number(APP.settings.gst_default_rate || 5) });
      renderLines();
    };

    root.querySelector('#inv-disc').oninput = recalc;
    root.querySelector('#inv-freight').oninput = recalc;
    root.querySelector('#inv-reset').onclick = () => { lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 1, unit_name: 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 }]; render(); };

    root.querySelector('#inv-save').onclick = async () => {
      const partyId = Number(root.querySelector('#inv-party').value);
      if (!partyId) return alert('Please select a Party!');
      const validLines = lines.filter(l => l.item_id && l.qty > 0);
      if (!validLines.length) return alert('Please add at least 1 valid item!');
      if (APP.settings.gst_enforce_hsn === '1' && validLines.some(l => !l.hsn_code)) {
        return alert('HSN Code is required on all items (can be toggled in Settings).');
      }
      const crDays = Number(root.querySelector('#inv-crdays').value || 0);
      const invDate = root.querySelector('#inv-date').value;
      const due = new Date(invDate); due.setDate(due.getDate() + crDays);
      const pObj = APP.parties.find(x => x.id === partyId);

      try {
        await Core.api('/api/invoices', {
          method: 'POST',
          body: {
            doc_type: docType,
            book_code: root.querySelector('#inv-book').value,
            inv_no: root.querySelector('#inv-no').value.trim(),
            inv_date: invDate,
            party_id: partyId,
            place_of_supply_code: pObj.state_code,
            challan_no: root.querySelector('#inv-chno').value.trim(),
            lr_no: root.querySelector('#inv-lr').value.trim(),
            transport_name: root.querySelector('#inv-trans').value,
            broker_id: root.querySelector('#inv-broker').value || null,
            credit_days: crDays,
            due_date: due.toISOString().slice(0, 10),
            discount_amt: Number(root.querySelector('#inv-disc').value || 0),
            freight_amt: Number(root.querySelector('#inv-freight').value || 0),
            remark: root.querySelector('#inv-remark').value.trim(),
            items: validLines
          }
        });
        alert('Saved successfully!');
        lines = [{ item_id: '', item_name: '', hsn_code: '', pcs: 0, qty: 1, unit_name: 'MTR.', rate: 0, disc_pct: 0, gst_rate: 5 }];
        render();
      } catch (e) { alert('Error: ' + e.message); }
    };

    renderLines();
  };

  window._invPdf = async id => {
    const inv = await Core.api(`/api/invoices/${id}`);
    const tpl = (APP.settings.wa_bill_template || '')
      .replace('{party}', inv.party_name)
      .replace('{doc_no}', inv.inv_no)
      .replace('{date}', Core.fmtDate(inv.inv_date))
      .replace('{amount}', Core.fmtNum(inv.net_amt))
      .replace('{company}', APP.company.name);
    Core.showPrintHtml(`Invoice ${inv.inv_no} - PDF`, buildInvoicePdfHtml(inv), {
      party_id: inv.party_id,
      phone: inv.party_whatsapp || inv.party_mobile,
      doc_type: inv.doc_type,
      doc_no: inv.inv_no,
      message: tpl
    });
  };

  window._invWa = async id => {
    const inv = await Core.api(`/api/invoices/${id}`);
    const tpl = (APP.settings.wa_bill_template || '')
      .replace('{party}', inv.party_name)
      .replace('{doc_no}', inv.inv_no)
      .replace('{date}', Core.fmtDate(inv.inv_date))
      .replace('{amount}', Core.fmtNum(inv.net_amt))
      .replace('{company}', APP.company.name);
    Core.sendWhatsApp({ party_id: inv.party_id, phone: inv.party_whatsapp || inv.party_mobile, doc_type: inv.doc_type, doc_no: inv.inv_no, message: tpl });
  };

  window._invDel = async (id, dt) => {
    if (!confirm('Delete this invoice & its ledger entries?')) return;
    await Core.api(`/api/invoices/${id}`, { method: 'DELETE' });
    render();
  };

  render();
});

// Delivery Challan Module (with PDF + WhatsApp)
MDI.register('challan', (root, setTitle) => {
  setTitle('Delivery Challan (PDF & WhatsApp)');
  let lines = [{ item_id: '', item_name: '', hsn_code: '', taka_no: '', pcs: 1, qty: 0, weight: 0, rate: 0 }];

  const render = async () => {
    const nextInfo = await Core.api('/api/next-no?module=CHLN');
    const challans = await Core.api('/api/challans');
    const partyOpts = `<option value="">-- Select Party --</option>` + APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">New Delivery Challan</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Challan No *</label><input id="ch-no" value="${Core.esc(nextInfo.next_no_str)}" /></div>
          <div class="vb-field"><label>Date *</label><input id="ch-date" type="date" value="${Core.today()}" /></div>
          <div class="vb-field"><label>Party *</label><select id="ch-party">${partyOpts}</select></div>
          <div class="vb-field"><label>Order No</label><input id="ch-ord" /></div>
          <div class="vb-field"><label>LR / Vehicle No</label><input id="ch-lr" /></div>
          <div class="vb-field"><label>Remark</label><input id="ch-rem" /></div>
        </div>
        <div class="vb-table-wrap" style="margin-top:8px;max-height:170px;">
          <table class="vb-table" id="ch-tbl">
            <thead><tr><th>#</th><th>Item</th><th>HSN</th><th>Taka/Lot No</th><th>Pcs</th><th>Qty (Mtr)</th><th>Weight</th><th>Rate</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-actions">
          <button class="vb-btn" id="ch-add">+ Add Row</button>
          <button class="vb-btn primary" id="ch-save">💾 Save Challan</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Saved Challans (PDF &amp; Direct WhatsApp)</div>
        <div class="vb-table-wrap" style="max-height:220px;">
          <table class="vb-table">
            <thead><tr><th>Challan No</th><th>Date</th><th>Party</th><th class="num">Pcs</th><th class="num">Qty</th><th class="num">Weight</th><th>Actions</th></tr></thead>
            <tbody>
              ${challans.map(c => `
                <tr>
                  <td><b>${Core.esc(c.ch_no)}</b></td>
                  <td>${Core.fmtDate(c.ch_date)}</td>
                  <td>${Core.esc(c.party_name)}</td>
                  <td class="num">${c.tot_pcs}</td>
                  <td class="num">${Core.fmtNum(c.tot_qty)}</td>
                  <td class="num">${Core.fmtNum(c.tot_weight)}</td>
                  <td>
                    <button class="vb-btn pdf-btn" onclick="window._chPdf(${c.id})">📄 PDF</button>
                    <button class="vb-btn wa-btn" onclick="window._chWa(${c.id})">📱 WhatsApp</button>
                    <button class="vb-btn danger" onclick="window._chDel(${c.id})">Del</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const drawLines = () => {
      const iOpts = `<option value="">-- Item --</option>` + APP.items.map(i => `<option value="${i.id}">${Core.esc(i.name)}</option>`).join('');
      const tb = root.querySelector('#ch-tbl tbody');
      tb.innerHTML = lines.map((ln, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><select class="ci-item" data-i="${idx}">${iOpts}</select></td>
          <td><input class="ci-hsn" data-i="${idx}" value="${Core.esc(ln.hsn_code)}" style="width:65px;" /></td>
          <td><input class="ci-taka" data-i="${idx}" value="${Core.esc(ln.taka_no)}" style="width:80px;" /></td>
          <td><input class="ci-pcs" data-i="${idx}" type="number" value="${ln.pcs}" style="width:55px;" /></td>
          <td><input class="ci-qty" data-i="${idx}" type="number" step="0.01" value="${ln.qty}" style="width:75px;" /></td>
          <td><input class="ci-wt" data-i="${idx}" type="number" step="0.01" value="${ln.weight}" style="width:75px;" /></td>
          <td><input class="ci-rt" data-i="${idx}" type="number" step="0.01" value="${ln.rate}" style="width:70px;" /></td>
          <td><button class="vb-btn danger" onclick="window._chRm(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');
      lines.forEach((ln, idx) => {
        const sel = tb.querySelector(`.ci-item[data-i="${idx}"]`);
        if (ln.item_id) sel.value = ln.item_id;
        sel.onchange = e => {
          const it = APP.items.find(x => x.id === Number(e.target.value));
          if (it) { lines[idx].item_id = it.id; lines[idx].item_name = it.name; lines[idx].hsn_code = it.hsn_code; lines[idx].rate = it.sale_rate; drawLines(); }
        };
      });
      tb.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('ci-hsn')) lines[i].hsn_code = e.target.value;
          if (e.target.classList.contains('ci-taka')) lines[i].taka_no = e.target.value;
          if (e.target.classList.contains('ci-pcs')) lines[i].pcs = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-qty')) lines[i].qty = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-wt')) lines[i].weight = Number(e.target.value || 0);
          if (e.target.classList.contains('ci-rt')) lines[i].rate = Number(e.target.value || 0);
        };
      });
    };

    window._chRm = idx => { if (lines.length > 1) { lines.splice(idx, 1); drawLines(); } };
    root.querySelector('#ch-add').onclick = () => { lines.push({ item_id: '', item_name: '', hsn_code: '', taka_no: '', pcs: 1, qty: 0, weight: 0, rate: 0 }); drawLines(); };

    root.querySelector('#ch-save').onclick = async () => {
      const partyId = Number(root.querySelector('#ch-party').value);
      const valid = lines.filter(l => l.item_id);
      if (!partyId || !valid.length) return alert('Select Party and at least 1 Item!');
      await Core.api('/api/challans', {
        method: 'POST',
        body: {
          ch_no: root.querySelector('#ch-no').value.trim(),
          ch_date: root.querySelector('#ch-date').value,
          party_id: partyId,
          order_no: root.querySelector('#ch-ord').value.trim(),
          lr_no: root.querySelector('#ch-lr').value.trim(),
          remark: root.querySelector('#ch-rem').value.trim(),
          items: valid
        }
      });
      lines = [{ item_id: '', item_name: '', hsn_code: '', taka_no: '', pcs: 1, qty: 0, weight: 0, rate: 0 }];
      render();
    };

    drawLines();
  };

  window._chPdf = async id => {
    const ch = await Core.api(`/api/challans/${id}`);
    const c = APP.company;
    const html = `
      <div class="print-sheet">
        <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;">
          <div><b>DELIVERY CHALLAN</b></div>
          <h2>${Core.esc(c.name)}</h2>
          <div>${Core.esc(c.address1)} ${Core.esc(c.city)} | GSTIN: ${Core.esc(c.gstin)}</div>
        </div>
        <div class="print-box-row">
          <div><b>M/s:</b> ${Core.esc(ch.party_name)}<br>${Core.esc(ch.party_address1 || '')} ${Core.esc(ch.party_city || '')}<br><b>GSTIN:</b> ${Core.esc(ch.party_gstin || '-')}</div>
          <div><b>Challan No:</b> ${Core.esc(ch.ch_no)}<br><b>Date:</b> ${Core.fmtDate(ch.ch_date)}<br><b>Order/LR:</b> ${Core.esc(ch.order_no || '-')} / ${Core.esc(ch.lr_no || '-')}</div>
        </div>
        <table class="print-table">
          <thead><tr><th>#</th><th>Item</th><th>HSN</th><th>Taka/Lot</th><th class="num">Pcs</th><th class="num">Qty</th><th class="num">Weight</th><th class="num">Rate</th></tr></thead>
          <tbody>${ch.items.map(it => `<tr><td>${it.sr_no}</td><td>${Core.esc(it.item_name)}</td><td>${Core.esc(it.hsn_code)}</td><td>${Core.esc(it.taka_no)}</td><td class="num">${it.pcs}</td><td class="num">${Core.fmtNum(it.qty)}</td><td class="num">${Core.fmtNum(it.weight)}</td><td class="num">${Core.fmtNum(it.rate)}</td></tr>`).join('')}</tbody>
        </table>
        <div class="summary-strip">Total Pcs: ${ch.tot_pcs} | Total Qty: ${Core.fmtNum(ch.tot_qty)} | Total Weight: ${Core.fmtNum(ch.tot_weight)}</div>
      </div>`;
    const msg = (APP.settings.wa_challan_template || '').replace('{party}', ch.party_name).replace('{doc_no}', ch.ch_no).replace('{date}', Core.fmtDate(ch.ch_date)).replace('{qty}', Core.fmtNum(ch.tot_qty)).replace('{company}', c.name);
    Core.showPrintHtml(`Challan ${ch.ch_no} - PDF`, html, { party_id: ch.party_id, phone: ch.party_whatsapp || ch.party_mobile, doc_type: 'CHALLAN', doc_no: ch.ch_no, message: msg });
  };

  window._chWa = async id => {
    const ch = await Core.api(`/api/challans/${id}`);
    const msg = (APP.settings.wa_challan_template || '').replace('{party}', ch.party_name).replace('{doc_no}', ch.ch_no).replace('{date}', Core.fmtDate(ch.ch_date)).replace('{qty}', Core.fmtNum(ch.tot_qty)).replace('{company}', APP.company.name);
    Core.sendWhatsApp({ party_id: ch.party_id, phone: ch.party_whatsapp || ch.party_mobile, doc_type: 'CHALLAN', doc_no: ch.ch_no, message: msg });
  };

  window._chDel = async id => { if (confirm('Delete challan?')) { await Core.api(`/api/challans/${id}`, { method: 'DELETE' }); render(); } };
  render();
});
