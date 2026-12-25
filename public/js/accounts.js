// Bank / Cash Receipt & Payment (Matching Equal ERP screenshots with Bill Adjustment Grid, Auto-Broker, PDF, XLS, WA Party/Owner, SCAN)
MDI.register('voucher', (root, setTitle, params, winKey) => {
  const vType = params.v_type || 'BNKRCT';
  const titles = {
    BNKRCT: 'Receipt Entry : Bank',
    BNKPMT: 'Payment Entry : Bank',
    CASRCT: 'Receipt Entry : Cash',
    CASPMT: 'Payment Entry : Cash',
    JOURNL: 'Journal Voucher (JV)',
    DBNOTE: 'Debit Note (Voucher)',
    CRNOTE: 'Credit Note (Voucher)'
  };
  const isCashBank = ['BNKRCT', 'BNKPMT', 'CASRCT', 'CASPMT'].includes(vType);
  const isReceipt = vType.endsWith('RCT');
  setTitle(`${titles[vType] || vType} — [${APP.company.name}]`);

  let pendingBills = [];
  let editingId = null;

  const render = async () => {
    const nextInfo = await Core.api(`/api/next-no?company_id=${APP.activeCompanyId}&module=${vType}`);
    const vouchers = await Core.api(`/api/vouchers?company_id=${APP.activeCompanyId}&v_type=${vType}`);
    const cbParties = APP.parties.filter(p => vType.startsWith('CAS') ? p.group_id === 4 : [1, 2].includes(p.group_id));
    const allOpts = APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('');
    const bankOpts = `<option value="">-- Cheque Bank --</option>` + APP.banks.map(b => `<option value="${Core.esc(b.name)}">${Core.esc(b.name)}</option>`).join('');

    if (isCashBank) {
      root.innerHTML = `
        <div class="vb-frame">
          <div class="vb-frame-title">
            <span id="v-hdr-lbl">${titles[vType]} — ${Core.esc(APP.company.name)}</span>
            <button class="vb-btn scan-btn" onclick="Scanner.open('${isReceipt ? 'RECEIPT' : 'PAYMENT'}')" style="padding:1px 8px;">📷 Scan Slip/Cheque (F8)</button>
          </div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>${vType.startsWith('CAS') ? 'Cash' : 'Bank'} A/c *</label>
              <select id="v-cb">${cbParties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select>
            </div>
            <div class="vb-field"><label>Mode</label>
              <select id="v-mode">
                <option value="CHQ">CHQ</option><option value="NEFT">NEFT</option><option value="RTGS">RTGS</option>
                <option value="UPI">UPI</option><option value="CASH" ${vType.startsWith('CAS') ? 'selected' : ''}>CASH</option>
              </select>
            </div>
            <div class="vb-field"><label>Serial / V.No *</label><input id="v-no" data-nocap="1" value="${Core.esc(nextInfo.next_no_str)}" /></div>
            <div class="vb-field"><label>Date *</label><input id="v-date" type="date" value="${Core.today()}" /></div>
            <div class="vb-field"><label>Dep Date</label><input id="v-depdate" type="date" value="${Core.today()}" /></div>
            <div class="vb-field"><label>Bill Party *</label>
              <div class="field-with-add">
                <select id="v-party"><option value="">-- Select Party --</option>${allOpts}</select>
                <button type="button" class="mini-add-btn" id="v-add-party" title="Quick Create New Party">+</button>
              </div>
            </div>
            <div class="vb-field"><label>Cheque / UTR No</label><input id="v-chq" data-nocap="1" /></div>
            <div class="vb-field"><label>Chq Bank</label><select id="v-chqbank">${bankOpts}</select></div>
            <div class="vb-field"><label>Type</label>
              <select id="v-ptype"><option value="AGAINST BILL">AGAINST BILL</option><option value="ADVANCE">ADVANCE</option><option value="ON ACCOUNT">ON ACCOUNT</option></select>
            </div>
            <div class="vb-field"><label>Amount (Rs.) *</label><input id="v-amt" type="number" step="0.01" value="0" style="font-size:14px;font-weight:bold;color:#0a246a;" /></div>
            <div class="vb-field"><label>Remarks</label><input id="v-nar" data-cap="1" /></div>
          </div>
          <div class="info-strip" id="v-party-info">Select Bill Party to auto-show Agent/Broker, City, Contact, Balance &amp; Pending Bills!</div>
        </div>

        <div class="vb-frame">
          <div class="vb-frame-title">
            <span>Bill Details (Adjust Pending ${isReceipt ? 'Sales' : 'Purchase'} Bills)</span>
            <button class="vb-btn" id="v-auto-adj" style="padding:1px 8px;">⚡ Auto-Adjust FIFO</button>
          </div>
          <div class="vb-table-wrap" style="max-height:175px;">
            <table class="vb-table" id="v-bills-tbl">
              <thead><tr><th>Type</th><th>Bill No</th><th>Date</th><th class="num">Bill Amt</th><th class="num">Part Rec</th><th class="num">Bal Amt</th><th class="num">Days</th><th class="num">Adjust Amt</th><th class="num">Diff / Kasar</th></tr></thead>
              <tbody><tr><td colspan="9" style="text-align:center;color:#666;">Select a Bill Party to load pending bills.</td></tr></tbody>
            </table>
          </div>
          <div class="summary-strip" id="v-adj-sum">Adjust Amt: Rs. 0.00 | Adj Balance (Excess): Rs. 0.00 | Total Diff: Rs. 0.00</div>
          <div class="vb-actions">
            <button class="vb-btn primary" id="v-save">💾 Save ${isReceipt ? 'Receipt' : 'Payment'} (Ctrl+S)</button>
            <button class="vb-btn" id="v-reset">🆕 Add / New (F2)</button>
            <button class="vb-btn pdf-btn" id="v-print-cur" style="display:none;">🖨️ Print / PDF</button>
            <button class="vb-btn danger" id="v-del-cur" style="display:none;">🗑 Delete</button>
            <button class="vb-btn xls-btn" id="v-xls">📗 Export XLS (F7)</button>
          </div>
        </div>

        <div class="vb-frame">
          <div class="vb-frame-title">Recent ${titles[vType]} Entries — [${Core.esc(APP.company.name)}]</div>
          <div class="vb-table-wrap" style="max-height:190px;">
            <table class="vb-table">
              <thead><tr><th>V.No</th><th>Date</th><th>Mode</th><th>Bank/Cash</th><th>Party</th><th>Chq No</th><th class="num">Amount</th><th class="num">Adjusted</th><th>Actions</th></tr></thead>
              <tbody>
                ${vouchers.map(v => `
                  <tr>
                    <td><b>${Core.esc(v.v_no)}</b></td>
                    <td>${Core.fmtDate(v.v_date)}</td>
                    <td>${Core.esc(v.pay_mode || 'CHQ')}</td>
                    <td>${Core.esc(v.cash_bank_name || '-')}</td>
                    <td>${Core.esc(v.bill_party_name || (v.lines?.[0]?.party_name || '-'))}</td>
                    <td>${Core.esc(v.cheque_no || '')}</td>
                    <td class="num"><b>${Core.fmtNum(v.total_amt)}</b></td>
                    <td class="num">${Core.fmtNum(v.adj_amt || 0)}</td>
                    <td>
                      <button class="vb-btn" onclick="window._vEdit(${v.id})" style="padding:1px 6px;">Edit</button>
                      <button class="vb-btn pdf-btn" onclick="window._vPdf(${v.id})" style="padding:1px 6px;">📄 PDF</button>
                      <button class="vb-btn wa-btn" onclick="window._vWa(${v.id},'PARTY')" style="padding:1px 6px;">📱 Party</button>
                      <button class="vb-btn wa-owner-btn" onclick="window._vWa(${v.id},'OWNER')" style="padding:1px 6px;">👔 Owner</button>
                      <button class="vb-btn danger" onclick="window._vDel(${v.id})" style="padding:1px 5px;">x</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const updateAdjSum = () => {
        const amt = Number(root.querySelector('#v-amt').value || 0);
        const adj = pendingBills.reduce((s, b) => s + Number(b._adj || 0), 0);
        const diff = pendingBills.reduce((s, b) => s + Number(b._diff || 0), 0);
        root.querySelector('#v-adj-sum').textContent = `Adjust Amt: Rs. ${Core.fmtNum(adj)} | Adj Balance (Excess): Rs. ${Core.fmtNum(amt - adj)} | Total Diff/Kasar: Rs. ${Core.fmtNum(diff)}`;
      };

      const drawBills = () => {
        const tb = root.querySelector('#v-bills-tbl tbody');
        if (!pendingBills.length) {
          tb.innerHTML = '<tr><td colspan="9" style="text-align:center;color:#666;">No pending bills for this party in active company.</td></tr>';
          updateAdjSum();
          return;
        }
        tb.innerHTML = pendingBills.map((b, i) => `
          <tr>
            <td><span class="badge badge-blue">${b.doc_type}</span></td>
            <td><b>${Core.esc(b.inv_no)}</b></td>
            <td>${Core.fmtDate(b.inv_date)}</td>
            <td class="num">${Core.fmtNum(b.net_amt)}</td>
            <td class="num">${Core.fmtNum(b.paid_amt)}</td>
            <td class="num" style="color:#b71c1c;"><b>${Core.fmtNum(b.bal_amt)}</b></td>
            <td class="num">${b.days}</td>
            <td class="num"><input class="vb-adj" data-i="${i}" type="number" step="0.01" value="${b._adj || 0}" style="width:90px;text-align:right;" /></td>
            <td class="num"><input class="vb-diff" data-i="${i}" type="number" step="0.01" value="${b._diff || 0}" style="width:70px;text-align:right;" /></td>
          </tr>
        `).join('');
        tb.querySelectorAll('.vb-adj').forEach(inp => {
          inp.oninput = e => { pendingBills[Number(e.target.dataset.i)]._adj = Number(e.target.value || 0); updateAdjSum(); };
        });
        tb.querySelectorAll('.vb-diff').forEach(inp => {
          inp.oninput = e => { pendingBills[Number(e.target.dataset.i)]._diff = Number(e.target.value || 0); updateAdjSum(); };
        });
        updateAdjSum();
      };

      const loadPartyBills = async pid => {
        if (!pid) { pendingBills = []; drawBills(); return; }
        const p = APP.parties.find(x => x.id === Number(pid));
        const bal = await Core.api(`/api/parties/balance?party_id=${pid}&company_id=${APP.activeCompanyId}`);
        root.querySelector('#v-party-info').textContent = `Agent: ${p?.broker_name || 'Direct'} | City: ${p?.city || '-'} | Contact: ${p?.whatsapp_no || p?.mobile || '-'} | Party Balance: Rs. ${Core.fmtNum(bal.balance)} ${bal.drcr}`;
        const bills = await Core.api(`/api/invoices/pending?company_id=${APP.activeCompanyId}&party_id=${pid}&doc_type=${isReceipt ? 'SAL' : 'PUR'}&as_of=${root.querySelector('#v-date').value}`);
        pendingBills = bills.map(b => ({ ...b, _adj: 0, _diff: 0 }));
        drawBills();
      };

      root.querySelector('#v-party').onchange = e => loadPartyBills(e.target.value);
      root.querySelector('#v-amt').oninput = updateAdjSum;
      root.querySelector('#v-auto-adj').onclick = () => {
        let rem = Number(root.querySelector('#v-amt').value || 0);
        pendingBills.forEach(b => {
          const take = Math.min(rem, b.bal_amt);
          b._adj = Number(take.toFixed(2));
          rem = Number((rem - take).toFixed(2));
        });
        drawBills();
      };

      const doSave = async () => {
        const pid = Number(root.querySelector('#v-party').value);
        const amt = Number(root.querySelector('#v-amt').value || 0);
        if (!pid || amt <= 0) return Core.toast('Select Bill Party and enter Amount!', true);
        const adjs = pendingBills.filter(b => b._adj > 0 || b._diff !== 0).map(b => ({
          invoice_id: b.id, party_id: pid, adj_amt: b._adj || 0, diff_amt: b._diff || 0
        }));
        const adjTotal = adjs.reduce((s, a) => s + a.adj_amt, 0);
        const diffTotal = adjs.reduce((s, a) => s + a.diff_amt, 0);
        try {
          const payload = {
            company_id: APP.activeCompanyId,
            v_type: vType,
            v_no: root.querySelector('#v-no').value.trim(),
            v_date: root.querySelector('#v-date').value,
            dep_date: root.querySelector('#v-depdate').value,
            pay_mode: root.querySelector('#v-mode').value,
            pay_type: root.querySelector('#v-ptype').value,
            chq_bank: root.querySelector('#v-chqbank').value,
            cash_bank_party_id: Number(root.querySelector('#v-cb').value),
            bill_party_id: pid,
            cheque_no: root.querySelector('#v-chq').value.trim(),
            adj_amt: adjTotal,
            diff_amt: diffTotal,
            excess_amt: Math.max(0, amt - adjTotal),
            narration: Core.smartFormat(root.querySelector('#v-nar').value),
            lines: [{ party_id: pid, drcr: isReceipt ? 'C' : 'D', amount: amt, ref_bill_no: adjs.map(a => a.invoice_id).join(','), remark: Core.smartFormat(root.querySelector('#v-nar').value) }],
            adjustments: adjs
          };
          if (editingId) {
            await Core.api(`/api/vouchers/${editingId}`, { method: 'PUT', body: payload });
            Core.toast(`${titles[vType]} updated!`);
          } else {
            await Core.api('/api/vouchers', { method: 'POST', body: payload });
            Core.toast(`${titles[vType]} saved!`);
          }
          editingId = null;
          pendingBills = [];
          Core.loadDashboard();
          render();
        } catch (e) { Core.toast(e.message, true); }
      };

      window._vEdit = async id => {
        try {
          const v = await Core.api(`/api/vouchers/${id}`);
          editingId = v.id;
          root.querySelector('#v-hdr-lbl').textContent = `EDITING ${titles[vType]} #${v.v_no}`;
          root.querySelector('#v-no').value = v.v_no || '';
          root.querySelector('#v-date').value = v.v_date || Core.today();
          root.querySelector('#v-depdate').value = v.dep_date || v.v_date || Core.today();
          root.querySelector('#v-mode').value = v.pay_mode || 'CHQ';
          root.querySelector('#v-ptype').value = v.pay_type || 'AGAINST BILL';
          if (v.cash_bank_party_id) root.querySelector('#v-cb').value = v.cash_bank_party_id;
          if (v.bill_party_id) {
            root.querySelector('#v-party').value = v.bill_party_id;
            await loadPartyBills(v.bill_party_id);
          }
          root.querySelector('#v-chq').value = v.cheque_no || '';
          root.querySelector('#v-chqbank').value = v.chq_bank || '';
          root.querySelector('#v-amt').value = v.total_amt || 0;
          root.querySelector('#v-nar').value = v.narration || '';
          // Re-apply previous adjustments visually if present
          (v.adjustments || []).forEach(a => {
            const match = pendingBills.find(b => b.id === a.invoice_id);
            if (match) { match._adj = a.adj_amt; match._diff = a.diff_amt; }
          });
          drawBills();
          root.querySelector('#v-save').textContent = `💾 Update ${isReceipt ? 'Receipt' : 'Payment'} (Ctrl+S)`;
          root.querySelector('#v-del-cur').style.display = 'inline-block';
          root.querySelector('#v-print-cur').style.display = 'inline-block';
          Core.toast(`Loaded Voucher ${v.v_no} for editing`);
        } catch (e) { Core.toast(e.message, true); }
      };

      const doXls = () => Core.exportExcel(`${vType}_list.xls`, `${APP.company.name} - ${titles[vType]}`, ['V.No','Date','Mode','Bank/Cash','Party','Cheque No','Amount','Adjusted','Narration'], vouchers.map(v => [v.v_no, v.v_date, v.pay_mode, v.cash_bank_name || '', v.bill_party_name || '', v.cheque_no || '', Number(v.total_amt), Number(v.adj_amt || 0), v.narration || '']));

      root.querySelector('#v-add-party').onclick = () => {
        Core.quickAddParty(p => {
          const sel = root.querySelector('#v-party');
          sel.innerHTML = `<option value="">-- Select Party --</option>` + APP.parties.map(x => `<option value="${x.id}">${Core.esc(x.name)}</option>`).join('');
          sel.value = p.id;
          loadPartyBills(p.id);
        });
      };
      root.querySelector('#v-save').onclick = doSave;
      root.querySelector('#v-reset').onclick = () => { editingId = null; pendingBills = []; render(); };
      root.querySelector('#v-print-cur').onclick = () => { if (editingId) window._vPdf(editingId); };
      root.querySelector('#v-del-cur').onclick = () => { if (editingId) window._vDel(editingId); };
      root.querySelector('#v-xls').onclick = doXls;
      MDI.setShortcuts(winKey, { F2: () => root.querySelector('#v-reset').click(), SAVE: doSave, F5: () => { if (editingId) window._vPdf(editingId); }, F7: doXls });
    } else {
      // JV / Debit Note / Credit Note
      let lines = [{ party_id: '', drcr: 'D', amount: 0, ref_bill_no: '', remark: '' }, { party_id: '', drcr: 'C', amount: 0, ref_bill_no: '', remark: '' }];
      root.innerHTML = `
        <div class="vb-frame">
          <div class="vb-frame-title">${titles[vType]} — ${Core.esc(APP.company.name)}</div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>Voucher No *</label><input id="v-no" value="${Core.esc(nextInfo.next_no_str)}" /></div>
            <div class="vb-field"><label>Date *</label><input id="v-date" type="date" value="${Core.today()}" /></div>
            <div class="vb-field"><label>Narration</label><input id="v-nar" /></div>
          </div>
          <div class="vb-table-wrap" style="margin-top:6px;max-height:170px;">
            <table class="vb-table" id="v-lines-tbl"><thead><tr><th>#</th><th>Account</th><th>Dr/Cr</th><th>Amount</th><th>Ref Bill</th><th>Remark</th><th></th></tr></thead><tbody></tbody></table>
          </div>
          <div class="vb-actions">
            <button class="vb-btn" id="v-add">+ Add Row</button>
            <button class="vb-btn primary" id="v-save">💾 Save Voucher (Ctrl+S)</button>
            <button class="vb-btn" id="v-reset">🆕 Add / New</button>
          </div>
        </div>
        <div class="vb-frame">
          <div class="vb-frame-title">Recent ${titles[vType]}</div>
          <div class="vb-table-wrap" style="max-height:220px;"><table class="vb-table"><thead><tr><th>V.No</th><th>Date</th><th>Details</th><th class="num">Total</th><th>Actions</th></tr></thead>
          <tbody>${vouchers.map(v => `<tr><td><b>${Core.esc(v.v_no)}</b></td><td>${Core.fmtDate(v.v_date)}</td><td>${(v.lines || []).map(l => `${Core.esc(l.party_name)} (${l.drcr}:${Core.fmtNum(l.amount)})`).join(', ')}</td><td class="num">${Core.fmtNum(v.total_amt)}</td><td><button class="vb-btn" onclick="window._vEdit(${v.id})">Edit</button> <button class="vb-btn pdf-btn" onclick="window._vPdf(${v.id})">PDF</button> <button class="vb-btn danger" onclick="window._vDel(${v.id})">x</button></td></tr>`).join('')}</tbody></table></div>
        </div>
      `;
      const drawLines = () => {
        const tb = root.querySelector('#v-lines-tbl tbody');
        tb.innerHTML = lines.map((ln, idx) => `<tr><td>${idx + 1}</td><td><select class="vl-p" data-i="${idx}" style="width:230px;"><option value="">-- Account --</option>${allOpts}</select></td><td><select class="vl-dc" data-i="${idx}"><option value="D" ${ln.drcr === 'D' ? 'selected' : ''}>DR</option><option value="C" ${ln.drcr === 'C' ? 'selected' : ''}>CR</option></select></td><td><input class="vl-amt" data-i="${idx}" type="number" step="0.01" value="${ln.amount}" style="width:105px;" /></td><td><input class="vl-ref" data-i="${idx}" value="${Core.esc(ln.ref_bill_no)}" style="width:90px;" /></td><td><input class="vl-rem" data-i="${idx}" value="${Core.esc(ln.remark)}" style="width:130px;" /></td><td><button class="vb-btn danger" onclick="window._vRm(${idx})" style="padding:1px 5px;">x</button></td></tr>`).join('');
        lines.forEach((ln, idx) => {
          const s = tb.querySelector(`.vl-p[data-i="${idx}"]`); if (ln.party_id) s.value = ln.party_id;
          s.onchange = e => { lines[idx].party_id = Number(e.target.value); };
          tb.querySelector(`.vl-dc[data-i="${idx}"]`).onchange = e => { lines[idx].drcr = e.target.value; };
        });
        tb.querySelectorAll('input').forEach(inp => inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('vl-amt')) lines[i].amount = Number(e.target.value || 0);
          if (e.target.classList.contains('vl-ref')) lines[i].ref_bill_no = e.target.value;
          if (e.target.classList.contains('vl-rem')) lines[i].remark = e.target.value;
        });
      };
      window._vRm = idx => { if (lines.length > 1) { lines.splice(idx, 1); drawLines(); } };
      window._vEdit = async id => {
        const v = await Core.api(`/api/vouchers/${id}`);
        editingId = v.id;
        root.querySelector('#v-no').value = v.v_no || '';
        root.querySelector('#v-date').value = v.v_date || Core.today();
        root.querySelector('#v-nar').value = v.narration || '';
        lines = (v.lines || []).map(l => ({ party_id: l.party_id, drcr: l.drcr, amount: Number(l.amount || 0), ref_bill_no: l.ref_bill_no || '', remark: l.remark || '' }));
        if (!lines.length) lines.push({ party_id: '', drcr: 'D', amount: 0, ref_bill_no: '', remark: '' });
        root.querySelector('#v-save').textContent = '💾 Update Voucher (Ctrl+S)';
        drawLines();
      };
      root.querySelector('#v-add').onclick = () => { lines.push({ party_id: '', drcr: 'C', amount: 0, ref_bill_no: '', remark: '' }); drawLines(); };
      root.querySelector('#v-reset').onclick = () => { editingId = null; render(); };
      root.querySelector('#v-save').onclick = async () => {
        const valid = lines.filter(l => l.party_id && l.amount > 0);
        try {
          const payload = { company_id: APP.activeCompanyId, v_type: vType, v_no: root.querySelector('#v-no').value.trim(), v_date: root.querySelector('#v-date').value, narration: Core.smartFormat(root.querySelector('#v-nar').value), lines: valid };
          if (editingId) await Core.api(`/api/vouchers/${editingId}`, { method: 'PUT', body: payload });
          else await Core.api('/api/vouchers', { method: 'POST', body: payload });
          Core.toast(editingId ? 'Voucher updated!' : 'Voucher saved!');
          editingId = null;
          render();
        } catch (e) { Core.toast(e.message, true); }
      };
      drawLines();
    }
  };

  window._vPdf = async id => {
    const v = await Core.api(`/api/vouchers/${id}`);
    const isRec = v.v_type.endsWith('RCT');
    const tpl = (APP.settings[isRec ? 'wa_receipt_template' : 'wa_payment_template'] || '')
      .replace('{party}', v.bill_party_name || '').replace('{doc_no}', v.v_no)
      .replace('{date}', Core.fmtDate(v.v_date)).replace('{amount}', Core.fmtNum(v.total_amt))
      .replace('{mode}', v.pay_mode || 'CHQ').replace('{company}', v.company_name || APP.company.name);
    const html = `<div class="print-sheet compact-a5">
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:5px;">
        <div><b>${isRec ? 'PAYMENT RECEIPT VOUCHER' : 'PAYMENT VOUCHER'}</b></div>
        <h2>${Core.esc(v.company_name || APP.company.name)}</h2>
        <div>${Core.esc(v.company_address1 || '')} ${Core.esc(v.company_city || '')} | GSTIN: ${Core.esc(v.company_gstin || '')}</div>
      </div>
      <div class="print-box-row">
        <div><b>Party:</b> ${Core.esc(v.bill_party_name || '-')}<br><b>Broker:</b> ${Core.esc(v.broker_name || 'Direct')}<br><b>Mode:</b> ${Core.esc(v.pay_mode || 'CHQ')} | <b>Chq:</b> ${Core.esc(v.cheque_no || '-')}</div>
        <div><b>Voucher No:</b> ${Core.esc(v.v_no)}<br><b>Date:</b> ${Core.fmtDate(v.v_date)}<br><b>Bank/Cash:</b> ${Core.esc(v.cash_bank_name || '-')}</div>
      </div>
      <div class="summary-strip" style="font-size:14px;">Amount: Rs. ${Core.fmtNum(v.total_amt)}</div>
      ${(v.adjustments || []).length ? `<table class="print-table"><thead><tr><th>Bill No</th><th>Date</th><th class="num">Bill Amt</th><th class="num">Adjusted</th><th class="num">Diff</th></tr></thead><tbody>${v.adjustments.map(a => `<tr><td>${Core.esc(a.inv_no)}</td><td>${Core.fmtDate(a.inv_date)}</td><td class="num">${Core.fmtNum(a.net_amt)}</td><td class="num">${Core.fmtNum(a.adj_amt)}</td><td class="num">${Core.fmtNum(a.diff_amt)}</td></tr>`).join('')}</tbody></table>` : ''}
      <div style="margin-top:8px;"><b>Narration:</b> ${Core.esc(v.narration || '-')}</div>
    </div>`;
    Core.showPrintHtml(`Voucher ${v.v_no}`, html, { party_id: v.bill_party_id, phone: v.bill_party_whatsapp || v.bill_party_mobile, doc_type: v.v_type, doc_no: v.v_no, message: tpl });
  };

  window._vWa = async (id, recipient_type = 'PARTY') => {
    const v = await Core.api(`/api/vouchers/${id}`);
    const isRec = v.v_type.endsWith('RCT');
    const tpl = (APP.settings[isRec ? 'wa_receipt_template' : 'wa_payment_template'] || '')
      .replace('{party}', v.bill_party_name || '').replace('{doc_no}', v.v_no)
      .replace('{date}', Core.fmtDate(v.v_date)).replace('{amount}', Core.fmtNum(v.total_amt))
      .replace('{mode}', v.pay_mode || 'CHQ').replace('{company}', v.company_name || APP.company.name);
    Core.openWhatsAppModal({ party_id: v.bill_party_id, phone: v.bill_party_whatsapp || v.bill_party_mobile, recipient_type, doc_type: v.v_type, doc_no: v.v_no, message: tpl });
  };

  window._vDel = async id => {
    if (!Core.confirmDelete('Delete voucher?')) return;
    await Core.api(`/api/vouchers/${id}`, { method: 'DELETE' });
    if (editingId === id) editingId = null;
    Core.loadDashboard();
    render();
  };

  MDI.setPrefillHandler(winKey, data => {
    if (!isCashBank) return;
    if (data.doc_date && root.querySelector('#v-date')) root.querySelector('#v-date').value = data.doc_date;
    if (data.dep_date && root.querySelector('#v-depdate')) root.querySelector('#v-depdate').value = data.dep_date;
    if (data.pay_mode && root.querySelector('#v-mode')) root.querySelector('#v-mode').value = data.pay_mode.toUpperCase();
    if (data.cheque_no && root.querySelector('#v-chq')) root.querySelector('#v-chq').value = data.cheque_no;
    if (data.amount && root.querySelector('#v-amt')) root.querySelector('#v-amt').value = data.amount;
    if (data.narration && root.querySelector('#v-nar')) root.querySelector('#v-nar').value = data.narration;
    if (data.party_name) {
      const mp = APP.parties.find(p => p.name.toLowerCase().includes(data.party_name.toLowerCase()));
      if (mp && root.querySelector('#v-party')) { root.querySelector('#v-party').value = mp.id; root.querySelector('#v-party').dispatchEvent(new Event('change')); }
    }
    Core.toast('Scanned slip/cheque details auto-filled!');
  });

  if (params.prefill) render().then(() => MDI.windows[winKey]?.applyPrefill?.(params.prefill));
  else render();
});

// Multi-Company Party Ledger (with PDF, XLS, CSV, WA Party & Owner)
MDI.register('party_ledger', (root, setTitle, params, winKey) => {
  setTitle('Account Ledger (Multi-Company)');
  let lastData = null;

  root.innerHTML = `
    <div id="pl-comps"></div>
    <div class="vb-frame">
      <div class="vb-frame-title">Party Statement Filter</div>
      <div class="vb-grid-form">
        <div class="vb-field"><label>Select Party *</label>
          <select id="pl-party"><option value="">-- Select Party --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select>
        </div>
        <div class="vb-field"><label>From Date</label><input id="pl-from" type="date" value="${APP.company.fy_from || '2026-04-01'}" /></div>
        <div class="vb-field"><label>To Date</label><input id="pl-to" type="date" value="${Core.today()}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="pl-show">🔍 Show Ledger (F4)</button>
        <button class="vb-btn pdf-btn" id="pl-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="pl-xls">📗 Excel (.xls) (F7)</button>
        <button class="vb-btn wa-btn" id="pl-wa">📱 WA Party (F6)</button>
        <button class="vb-btn wa-owner-btn" id="pl-wao">👔 WA Owner</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:360px;">
      <table class="vb-table" id="pl-tbl">
        <thead><tr><th>Date</th><th>Company</th><th>Type</th><th>Vou No</th><th>Particulars</th><th>Chq/Bill</th><th class="num">Debit (DB)</th><th class="num">Credit (CR)</th><th class="num">Balance</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="summary-strip" id="pl-sum">Select a party and click Show Ledger.</div>
  `;

  const getCids = Core.renderCompanyFilterBar(root.querySelector('#pl-comps'), () => { if (root.querySelector('#pl-party').value) show(); });

  const show = async () => {
    const pid = root.querySelector('#pl-party').value;
    if (!pid) return Core.toast('Select a Party!', true);
    const d = await Core.api(`/api/reports/party-ledger?company_ids=${getCids()}&party_id=${pid}&from=${root.querySelector('#pl-from').value}&to=${root.querySelector('#pl-to').value}`);
    lastData = d;
    let totDb = 0, totCr = 0;
    const opRow = `<tr style="background:#fffde7;font-weight:bold;"><td colspan="8">Opening Balance</td><td class="num">${Core.fmtNum(Math.abs(d.opening))} ${d.opening < 0 ? 'CR' : 'DB'}</td></tr>`;
    const bodyRows = d.rows.map(r => {
      totDb += r.debit; totCr += r.credit;
      return `<tr><td>${Core.fmtDate(r.vou_date)}</td><td>${Core.esc(r.company_code || '')}</td><td>${r.ref_type}</td><td>${Core.esc(r.vou_no)}</td><td>${Core.esc(r.contra_name)} ${r.narration ? '- ' + Core.esc(r.narration) : ''}</td><td>${Core.esc(r.cheque_no || r.bill_no)}</td><td class="num">${r.debit ? Core.fmtNum(r.debit) : ''}</td><td class="num">${r.credit ? Core.fmtNum(r.credit) : ''}</td><td class="num"><b>${Core.fmtNum(r.balance)} ${r.drcr}</b></td></tr>`;
    }).join('');
    root.querySelector('#pl-tbl tbody').innerHTML = opRow + bodyRows;
    root.querySelector('#pl-sum').innerHTML = `Party: ${Core.esc(d.party.name)} | Broker: ${Core.esc(d.party.broker_name || 'Direct')} | Debit: Rs. ${Core.fmtNum(totDb)} | Credit: Rs. ${Core.fmtNum(totCr)} | Closing: <span style="color:#b71c1c;">Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}</span>`;
  };

  const doXls = () => {
    if (!lastData) return Core.toast('Show Ledger first!', true);
    Core.exportExcel(`ledger_${lastData.party.name}.xls`, `Ledger Statement - ${lastData.party.name}`, ['Date','Company','Type','Vou No','Particulars','Chq/Bill','Debit','Credit','Balance','Dr/Cr'],
      lastData.rows.map(r => [r.vou_date, r.company_name || '', r.ref_type, r.vou_no, r.contra_name, r.cheque_no || r.bill_no, Number(r.debit), Number(r.credit), Number(r.balance), r.drcr]));
  };
  const doPdf = () => {
    if (!lastData) return Core.toast('Show Ledger first!', true);
    const d = lastData;
    const html = `<div class="print-sheet"><h2 style="text-align:center;">PARTY LEDGER STATEMENT</h2><div class="print-box-row"><div><b>Party:</b> ${Core.esc(d.party.name)}<br><b>GSTIN:</b> ${Core.esc(d.party.gstin || '-')}</div><div><b>Period:</b> ${Core.fmtDate(root.querySelector('#pl-from').value)} to ${Core.fmtDate(root.querySelector('#pl-to').value)}<br><b>Closing:</b> Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}</div></div><table class="print-table"><thead><tr><th>Date</th><th>Co</th><th>Type</th><th>Vou No</th><th>Particulars</th><th>Chq/Bill</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>${root.querySelector('#pl-tbl tbody').innerHTML}</tbody></table></div>`;
    Core.showPrintHtml(`Ledger - ${d.party.name}`, html, { party_id: d.party.id, phone: d.party.whatsapp_no || d.party.mobile, doc_type: 'LEDGER', doc_no: d.party.name, message: `Namaste *${d.party.name}*,\nClosing Balance as on ${Core.fmtDate(root.querySelector('#pl-to').value)}: *Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}*.` }, { onXls: doXls });
  };
  const doWa = rt => {
    if (!lastData) return Core.toast('Show Ledger first!', true);
    const d = lastData;
    Core.openWhatsAppModal({ party_id: d.party.id, phone: d.party.whatsapp_no || d.party.mobile, recipient_type: rt, doc_type: 'LEDGER', doc_no: d.party.name, message: `Namaste *${d.party.name}*,\nYour Ledger Closing Balance as on ${Core.fmtDate(root.querySelector('#pl-to').value)} is *Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}*.` });
  };

  root.querySelector('#pl-show').onclick = show;
  root.querySelector('#pl-pdf').onclick = doPdf;
  root.querySelector('#pl-xls').onclick = doXls;
  root.querySelector('#pl-wa').onclick = () => doWa('PARTY');
  root.querySelector('#pl-wao').onclick = () => doWa('OWNER');
  MDI.setShortcuts(winKey, { F4: show, F5: doPdf, F6: () => doWa('PARTY'), F7: doXls });
});

// Multi-Company Outstanding & Interest Report (Matching Equal ERP screenshot with Status/Days/Broker/View Formats/PDF/XLS/WA)
MDI.register('outstanding', (root, setTitle, params, winKey) => {
  setTitle('Outstanding & Interest Report (Multi-Company)');
  let currentRows = [];

  root.innerHTML = `
    <div id="os-comps"></div>
    <div class="vb-frame">
      <div class="vb-frame-title">Outstanding Filter &amp; Options</div>
      <div class="vb-grid-form">
        <div class="vb-field"><label>Type</label><select id="os-type"><option value="SAL" ${params.doc_type === 'PUR' ? '' : 'selected'}>Sales Receivable</option><option value="PUR" ${params.doc_type === 'PUR' ? 'selected' : ''}>Purchase Payable</option></select></div>
        <div class="vb-field"><label>Status</label><select id="os-status"><option value="PENDING">Pending Only</option><option value="ALL">All Bills</option><option value="CLOSED">Closed Only</option></select></div>
        <div class="vb-field"><label>View Format</label><select id="os-view"><option value="DETAIL">Bill-Wise Detail</option><option value="PARTY">Party-Wise Summary</option><option value="BROKER">Broker-Wise Summary</option></select></div>
        <div class="vb-field"><label>Party</label><select id="os-party"><option value="">-- All Parties --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select></div>
        <div class="vb-field"><label>Broker / Agent</label><select id="os-broker"><option value="">-- All Brokers --</option>${APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('')}</select></div>
        <div class="vb-field"><label>Days Min / Max</label><div style="display:flex;gap:3px;"><input id="os-dmin" type="number" value="0" style="width:50%" /><input id="os-dmax" type="number" value="0" style="width:50%" /></div></div>
        <div class="vb-field"><label>Interest % p.a.</label><input id="os-int" type="number" value="${APP.settings.default_interest_pct || 18}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="os-show">🔍 Show Report (F4)</button>
        <button class="vb-btn pdf-btn" id="os-pdf">📄 PDF / Print (F5)</button>
        <button class="vb-btn xls-btn" id="os-xls">📗 Excel (.xls) (F7)</button>
        <button class="vb-btn wa-owner-btn" id="os-wao">👔 WA Owner</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:360px;"><table class="vb-table" id="os-tbl"><thead></thead><tbody></tbody></table></div>
    <div class="summary-strip" id="os-sum">Click Show Report.</div>
  `;

  const getCids = Core.renderCompanyFilterBar(root.querySelector('#os-comps'), () => load());

  const load = async () => {
    const dt = root.querySelector('#os-type').value;
    const status = root.querySelector('#os-status').value;
    const view = root.querySelector('#os-view').value;
    const pid = root.querySelector('#os-party').value;
    const bid = root.querySelector('#os-broker').value;
    const intPct = root.querySelector('#os-int').value;
    const minD = root.querySelector('#os-dmin').value;
    const maxD = root.querySelector('#os-dmax').value;
    currentRows = await Core.api(`/api/reports/outstanding?company_ids=${getCids()}&doc_type=${dt}&status=${status}&party_id=${pid}&broker_id=${bid}&interest_pct=${intPct}&min_days=${minD}&max_days=${maxD}`);

    const thead = root.querySelector('#os-tbl thead');
    const tbody = root.querySelector('#os-tbl tbody');
    const totPen = currentRows.reduce((s, r) => s + r.pending_amt, 0);
    const totInt = currentRows.reduce((s, r) => s + r.interest_amt, 0);

    if (view === 'PARTY' || view === 'BROKER') {
      const grp = {};
      currentRows.forEach(r => {
        const key = view === 'PARTY' ? r.party_name : (r.broker_name || 'Direct');
        if (!grp[key]) grp[key] = { name: key, bills: 0, amt: 0, pending: 0, interest: 0, party_id: r.party_id, phone: r.party_whatsapp || r.party_mobile };
        grp[key].bills++; grp[key].amt += Math.abs(r.net_amt); grp[key].pending += r.pending_amt; grp[key].interest += r.interest_amt;
      });
      thead.innerHTML = `<tr><th>${view === 'PARTY' ? 'Party Name' : 'Broker Name'}</th><th class="num">Bills</th><th class="num">Total Bill Amt</th><th class="num">Pending</th><th class="num">Interest</th>${view === 'PARTY' ? '<th>WhatsApp</th>' : ''}</tr>`;
      tbody.innerHTML = Object.values(grp).map(g => `<tr><td><b>${Core.esc(g.name)}</b></td><td class="num">${g.bills}</td><td class="num">${Core.fmtNum(g.amt)}</td><td class="num" style="color:#b71c1c;"><b>${Core.fmtNum(g.pending)}</b></td><td class="num">${Core.fmtNum(g.interest)}</td>${view === 'PARTY' ? `<td><button class="vb-btn wa-btn" style="padding:1px 6px;" onclick="Core.openWhatsAppModal({party_id:${g.party_id},phone:'${Core.esc(g.phone || '')}',doc_type:'OUTSTANDING',message:'Namaste *${Core.esc(g.name)}*, your total pending balance is *Rs. ${Core.fmtNum(g.pending)}*.'})">📱 WA</button></td>` : ''}</tr>`).join('');
    } else {
      thead.innerHTML = '<tr><th>Co.</th><th>Bill No</th><th>Date</th><th>Party</th><th>Broker</th><th>Due Date</th><th class="num">Days</th><th class="num">Bill Amt</th><th class="num">Paid</th><th class="num">Pending</th><th class="num">Interest</th><th>WhatsApp</th></tr>';
      tbody.innerHTML = currentRows.map((r, idx) => `<tr><td>${Core.esc(r.company_code || '')}</td><td><b>${Core.esc(r.inv_no)}</b></td><td>${Core.fmtDate(r.inv_date)}</td><td>${Core.esc(r.party_name)}</td><td>${Core.esc(r.broker_name || '')}</td><td>${Core.fmtDate(r.due_date || r.inv_date)}</td><td class="num">${r.overdue_days}</td><td class="num">${Core.fmtNum(Math.abs(r.net_amt))}</td><td class="num">${Core.fmtNum(r.paid_amt)}</td><td class="num" style="color:#b71c1c;"><b>${Core.fmtNum(r.pending_amt)}</b></td><td class="num">${Core.fmtNum(r.interest_amt)}</td><td><button class="vb-btn wa-btn" onclick="window._osWa(${idx})" style="padding:1px 6px;">📱 Party</button></td></tr>`).join('');
    }
    root.querySelector('#os-sum').innerHTML = `Total Bills: ${currentRows.length} | Total Pending: Rs. ${Core.fmtNum(totPen)} | Total Interest: Rs. ${Core.fmtNum(totInt)}`;
  };

  window._osWa = idx => {
    const r = currentRows[idx];
    const msg = (APP.settings.wa_outstanding_template || '').replace('{party}', r.party_name).replace('{amount}', Core.fmtNum(r.pending_amt)).replace('{company}', r.company_name || APP.company.name) + `\n(Bill: ${r.inv_no}, Due: ${Core.fmtDate(r.due_date || r.inv_date)})`;
    Core.openWhatsAppModal({ party_id: r.party_id, phone: r.party_whatsapp || r.party_mobile, recipient_type: 'PARTY', doc_type: 'OUTSTANDING', doc_no: r.inv_no, message: msg });
  };
  const doXls = () => Core.exportExcel('outstanding_report.xls', 'Outstanding Report', ['Company','Bill No','Date','Party','Broker','Due Date','Days','Bill Amt','Paid','Pending','Interest'], currentRows.map(r => [r.company_name, r.inv_no, r.inv_date, r.party_name, r.broker_name || '', r.due_date || '', Number(r.overdue_days), Number(r.net_amt), Number(r.paid_amt), Number(r.pending_amt), Number(r.interest_amt)]));
  const doPdf = () => Core.showPrintHtml('Outstanding Report', `<div class="print-sheet landscape-wide"><h2 style="text-align:center;">OUTSTANDING REPORT</h2><table class="print-table">${root.querySelector('#os-tbl').innerHTML}</table><div class="summary-strip">${root.querySelector('#os-sum').textContent}</div></div>`, null, { onXls: doXls });

  root.querySelector('#os-show').onclick = load;
  root.querySelector('#os-pdf').onclick = doPdf;
  root.querySelector('#os-xls').onclick = doXls;
  root.querySelector('#os-wao').onclick = () => Core.openWhatsAppModal({ doc_type: 'OUTSTANDING', recipient_type: 'OWNER', message: `*Outstanding Summary*\n${root.querySelector('#os-sum').textContent}` });
  MDI.setShortcuts(winKey, { F4: load, F5: doPdf, F7: doXls });
  load();
});
