// Vouchers: Bank/Cash Receipt & Payment, JV, Debit/Credit Note
MDI.register('voucher', (root, setTitle, params) => {
  const vType = params.v_type || 'BNKRCT';
  const titles = { BNKRCT: 'Bank Receipt', BNKPMT: 'Bank Payment', CASRCT: 'Cash Receipt', CASPMT: 'Cash Payment', JOURNL: 'Journal Voucher (JV)', DBNOTE: 'Debit Note', CRNOTE: 'Credit Note' };
  setTitle(titles[vType] || vType);
  const isCashBank = ['BNKRCT', 'BNKPMT', 'CASRCT', 'CASPMT'].includes(vType);

  const render = async () => {
    const nextInfo = await Core.api(`/api/next-no?module=${vType}`);
    const vouchers = await Core.api(`/api/vouchers?v_type=${vType}`);
    const cbParties = APP.parties.filter(p => vType.startsWith('CAS') ? p.group_id === 4 : [1, 2].includes(p.group_id));
    const allOpts = APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">${titles[vType]} Entry</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Voucher No *</label><input id="v-no" value="${Core.esc(nextInfo.next_no_str)}" /></div>
          <div class="vb-field"><label>Date *</label><input id="v-date" type="date" value="${Core.today()}" /></div>
          ${isCashBank ? `<div class="vb-field"><label>Cash / Bank Account *</label><select id="v-cb">${cbParties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select></div>` : ''}
          <div class="vb-field"><label>Cheque / UTR No</label><input id="v-chq" /></div>
          <div class="vb-field"><label>Narration</label><input id="v-nar" /></div>
        </div>

        <div class="vb-table-wrap" style="margin-top:8px;max-height:170px;">
          <table class="vb-table" id="v-lines-tbl">
            <thead><tr><th>#</th><th>Party / Account</th>${!isCashBank ? '<th>Dr/Cr</th>' : ''}<th>Amount (Rs.)</th><th>Ref Bill</th><th>Remark</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="vb-actions">
          <button class="vb-btn" id="v-add">+ Add Row</button>
          <button class="vb-btn primary" id="v-save">💾 Save Voucher</button>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Recent ${titles[vType]} Entries</div>
        <div class="vb-table-wrap" style="max-height:220px;">
          <table class="vb-table">
            <thead><tr><th>V.No</th><th>Date</th><th>Cash/Bank</th><th>Details</th><th class="num">Total Amt</th><th>Del</th></tr></thead>
            <tbody>
              ${vouchers.map(v => `
                <tr>
                  <td><b>${Core.esc(v.v_no)}</b></td>
                  <td>${Core.fmtDate(v.v_date)}</td>
                  <td>${Core.esc(v.cash_bank_name || '-')}</td>
                  <td>${(v.lines || []).map(l => `${Core.esc(l.party_name)} (${l.drcr}:${Core.fmtNum(l.amount)})`).join(', ')}</td>
                  <td class="num"><b>${Core.fmtNum(v.total_amt)}</b></td>
                  <td><button class="vb-btn danger" onclick="window._vDel(${v.id})">Del</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    let lines = isCashBank
      ? [{ party_id: '', drcr: vType.endsWith('RCT') ? 'C' : 'D', amount: 0, ref_bill_no: '', remark: '' }]
      : [{ party_id: '', drcr: 'D', amount: 0, ref_bill_no: '', remark: '' }, { party_id: '', drcr: 'C', amount: 0, ref_bill_no: '', remark: '' }];

    const drawLines = () => {
      const tb = root.querySelector('#v-lines-tbl tbody');
      tb.innerHTML = lines.map((ln, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><select class="vl-p" data-i="${idx}" style="width:240px;"><option value="">-- Select Account --</option>${allOpts}</select></td>
          ${!isCashBank ? `<td><select class="vl-dc" data-i="${idx}"><option value="D" ${ln.drcr === 'D' ? 'selected' : ''}>DR</option><option value="C" ${ln.drcr === 'C' ? 'selected' : ''}>CR</option></select></td>` : ''}
          <td><input class="vl-amt" data-i="${idx}" type="number" step="0.01" value="${ln.amount}" style="width:110px;" /></td>
          <td><input class="vl-ref" data-i="${idx}" value="${Core.esc(ln.ref_bill_no)}" style="width:100px;" /></td>
          <td><input class="vl-rem" data-i="${idx}" value="${Core.esc(ln.remark)}" style="width:140px;" /></td>
          <td><button class="vb-btn danger" onclick="window._vRm(${idx})" style="padding:1px 5px;">x</button></td>
        </tr>
      `).join('');
      lines.forEach((ln, idx) => {
        const s = tb.querySelector(`.vl-p[data-i="${idx}"]`);
        if (ln.party_id) s.value = ln.party_id;
        s.onchange = e => { lines[idx].party_id = Number(e.target.value); };
        const dc = tb.querySelector(`.vl-dc[data-i="${idx}"]`);
        if (dc) dc.onchange = e => { lines[idx].drcr = e.target.value; };
      });
      tb.querySelectorAll('input').forEach(inp => {
        inp.oninput = e => {
          const i = Number(e.target.dataset.i);
          if (e.target.classList.contains('vl-amt')) lines[i].amount = Number(e.target.value || 0);
          if (e.target.classList.contains('vl-ref')) lines[i].ref_bill_no = e.target.value;
          if (e.target.classList.contains('vl-rem')) lines[i].remark = e.target.value;
        };
      });
    };

    window._vRm = idx => { if (lines.length > 1) { lines.splice(idx, 1); drawLines(); } };
    root.querySelector('#v-add').onclick = () => { lines.push({ party_id: '', drcr: 'C', amount: 0, ref_bill_no: '', remark: '' }); drawLines(); };

    root.querySelector('#v-save').onclick = async () => {
      const valid = lines.filter(l => l.party_id && l.amount > 0);
      if (!valid.length) return alert('Add at least one valid row with account & amount!');
      try {
        await Core.api('/api/vouchers', {
          method: 'POST',
          body: {
            v_type: vType,
            v_no: root.querySelector('#v-no').value.trim(),
            v_date: root.querySelector('#v-date').value,
            cash_bank_party_id: isCashBank ? Number(root.querySelector('#v-cb').value) : null,
            cheque_no: root.querySelector('#v-chq').value.trim(),
            narration: root.querySelector('#v-nar').value.trim(),
            lines: valid
          }
        });
        render();
      } catch (e) { alert(e.message); }
    };
    drawLines();
  };

  window._vDel = async id => { if (confirm('Delete voucher?')) { await Core.api(`/api/vouchers/${id}`, { method: 'DELETE' }); render(); } };
  render();
});

// Party Ledger (with PDF & WhatsApp)
MDI.register('party_ledger', (root, setTitle) => {
  setTitle('Party Ledger (PDF & WhatsApp)');
  let lastData = null;

  root.innerHTML = `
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
        <button class="vb-btn primary" id="pl-show">🔍 Show Ledger</button>
        <button class="vb-btn pdf-btn" id="pl-pdf">📄 Print / PDF</button>
        <button class="vb-btn wa-btn" id="pl-wa">📱 Send on WhatsApp</button>
        <button class="vb-btn" id="pl-csv">📊 Export CSV</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:360px;">
      <table class="vb-table" id="pl-tbl">
        <thead><tr><th>Date</th><th>Type</th><th>Vou No</th><th>Contra / Particulars</th><th>Chq/Bill</th><th class="num">Debit (DB)</th><th class="num">Credit (CR)</th><th class="num">Balance</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="summary-strip" id="pl-sum">Select a party and click Show Ledger.</div>
  `;

  root.querySelector('#pl-show').onclick = async () => {
    const pid = root.querySelector('#pl-party').value;
    if (!pid) return alert('Select a Party!');
    const d = await Core.api(`/api/reports/party-ledger?party_id=${pid}&from=${root.querySelector('#pl-from').value}&to=${root.querySelector('#pl-to').value}`);
    lastData = d;
    const tb = root.querySelector('#pl-tbl tbody');
    let totDb = 0, totCr = 0;
    const opRow = `<tr style="background:#fffde7;font-weight:bold;"><td colspan="7">Opening Balance</td><td class="num">${Core.fmtNum(Math.abs(d.opening))} ${d.opening < 0 ? 'CR' : 'DB'}</td></tr>`;
    const bodyRows = d.rows.map(r => {
      totDb += r.debit; totCr += r.credit;
      return `<tr><td>${Core.fmtDate(r.vou_date)}</td><td>${r.ref_type}</td><td>${Core.esc(r.vou_no)}</td><td>${Core.esc(r.contra_name)} ${r.narration ? ' - ' + Core.esc(r.narration) : ''}</td><td>${Core.esc(r.cheque_no || r.bill_no)}</td><td class="num">${r.debit ? Core.fmtNum(r.debit) : ''}</td><td class="num">${r.credit ? Core.fmtNum(r.credit) : ''}</td><td class="num"><b>${Core.fmtNum(r.balance)} ${r.drcr}</b></td></tr>`;
    }).join('');
    tb.innerHTML = opRow + bodyRows;
    root.querySelector('#pl-sum').innerHTML = `Party: ${Core.esc(d.party.name)} | GSTIN: ${Core.esc(d.party.gstin || '-')} | Total Debit: Rs. ${Core.fmtNum(totDb)} | Total Credit: Rs. ${Core.fmtNum(totCr)} | Closing Balance: <span style="color:#b71c1c;">Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}</span>`;
  };

  root.querySelector('#pl-pdf').onclick = () => {
    if (!lastData) return alert('Show Ledger first!');
    const d = lastData;
    const html = `<div class="print-sheet">
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;"><h2>${Core.esc(APP.company.name)}</h2><div><b>PARTY LEDGER STATEMENT</b> | GSTIN: ${Core.esc(APP.company.gstin)}</div></div>
      <div class="print-box-row"><div><b>Party:</b> ${Core.esc(d.party.name)}<br><b>GSTIN:</b> ${Core.esc(d.party.gstin || '-')}</div><div><b>Period:</b> ${Core.fmtDate(root.querySelector('#pl-from').value)} to ${Core.fmtDate(root.querySelector('#pl-to').value)}<br><b>Closing:</b> Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}</div></div>
      <table class="print-table"><thead><tr><th>Date</th><th>Type</th><th>Vou No</th><th>Particulars</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead>
      <tbody>${root.querySelector('#pl-tbl tbody').innerHTML}</tbody></table></div>`;
    Core.showPrintHtml(`Ledger - ${d.party.name}`, html, {
      party_id: d.party.id, phone: d.party.whatsapp_no || d.party.mobile, doc_type: 'LEDGER', doc_no: d.party.name,
      message: `Namaste *${d.party.name}*,\nYour Ledger Closing Balance as on ${Core.fmtDate(root.querySelector('#pl-to').value)} is *Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}*.\n\nRegards,\n${APP.company.name}`
    });
  };

  root.querySelector('#pl-wa').onclick = () => {
    if (!lastData) return alert('Show Ledger first!');
    const d = lastData;
    Core.sendWhatsApp({
      party_id: d.party.id, phone: d.party.whatsapp_no || d.party.mobile, doc_type: 'LEDGER', doc_no: d.party.name,
      message: `Namaste *${d.party.name}*,\nYour Ledger Closing Balance as on ${Core.fmtDate(root.querySelector('#pl-to').value)} is *Rs. ${Core.fmtNum(Math.abs(d.closing))} ${d.closing < 0 ? 'CR' : 'DB'}*.\n\nRegards,\n${APP.company.name}`
    });
  };

  root.querySelector('#pl-csv').onclick = () => {
    if (!lastData) return alert('Show Ledger first!');
    Core.exportCsv(`ledger_${lastData.party.name}.csv`, ['Date', 'Type', 'VouNo', 'Particulars', 'Debit', 'Credit', 'Balance', 'DrCr'],
      lastData.rows.map(r => [r.vou_date, r.ref_type, r.vou_no, r.contra_name, r.debit, r.credit, r.balance, r.drcr]));
  };
});

// Outstanding & Interest (with Direct WhatsApp Reminder)
MDI.register('outstanding', (root, setTitle) => {
  setTitle('Outstanding & Interest (WhatsApp)');
  let currentRows = [];

  root.innerHTML = `
    <div class="vb-frame">
      <div class="vb-frame-title">Receivable / Payable Outstanding Filter</div>
      <div class="vb-grid-form">
        <div class="vb-field"><label>Type</label><select id="os-type"><option value="SAL">Receivable (Sales)</option><option value="PUR">Payable (Purchase)</option></select></div>
        <div class="vb-field"><label>Party (Optional)</label><select id="os-party"><option value="">-- All Parties --</option>${APP.parties.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}</select></div>
        <div class="vb-field"><label>Interest % p.a.</label><input id="os-int" type="number" value="${APP.settings.default_interest_pct || 24}" /></div>
      </div>
      <div class="vb-actions">
        <button class="vb-btn primary" id="os-show">🔍 Show Outstanding</button>
        <button class="vb-btn pdf-btn" id="os-pdf">📄 Print / PDF</button>
      </div>
    </div>
    <div class="vb-table-wrap" style="max-height:360px;">
      <table class="vb-table" id="os-tbl">
        <thead><tr><th>Bill No</th><th>Date</th><th>Party</th><th>Due Date</th><th class="num">Days</th><th class="num">Bill Amt</th><th class="num">Paid</th><th class="num">Pending</th><th class="num">Interest</th><th>WhatsApp Reminder</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="summary-strip" id="os-sum">Click Show Outstanding.</div>
  `;

  const load = async () => {
    const dt = root.querySelector('#os-type').value;
    const pid = root.querySelector('#os-party').value;
    const intPct = root.querySelector('#os-int').value;
    currentRows = await Core.api(`/api/reports/outstanding?doc_type=${dt}&party_id=${pid}&interest_pct=${intPct}`);
    let totPen = 0, totInt = 0;
    root.querySelector('#os-tbl tbody').innerHTML = currentRows.map((r, idx) => {
      totPen += r.pending_amt; totInt += r.interest_amt;
      return `<tr>
        <td><b>${Core.esc(r.inv_no)}</b></td><td>${Core.fmtDate(r.inv_date)}</td><td>${Core.esc(r.party_name)}</td><td>${Core.fmtDate(r.due_date || r.inv_date)}</td>
        <td class="num">${r.overdue_days}</td><td class="num">${Core.fmtNum(Math.abs(r.net_amt))}</td><td class="num">${Core.fmtNum(r.paid_amt)}</td>
        <td class="num"><b>${Core.fmtNum(r.pending_amt)}</b></td><td class="num">${Core.fmtNum(r.interest_amt)}</td>
        <td><button class="vb-btn wa-btn" onclick="window._osWa(${idx})">📱 Send Reminder</button></td>
      </tr>`;
    }).join('');
    root.querySelector('#os-sum').innerHTML = `Total Bills: ${currentRows.length} | Total Pending: Rs. ${Core.fmtNum(totPen)} | Total Interest: Rs. ${Core.fmtNum(totInt)}`;
  };

  window._osWa = idx => {
    const r = currentRows[idx];
    const msg = (APP.settings.wa_outstanding_template || '').replace('{party}', r.party_name).replace('{amount}', Core.fmtNum(r.pending_amt)).replace('{company}', APP.company.name) + `\n(Bill: ${r.inv_no}, Due: ${Core.fmtDate(r.due_date || r.inv_date)})`;
    Core.sendWhatsApp({ party_id: r.party_id, phone: r.party_whatsapp || r.party_mobile, doc_type: 'OUTSTANDING', doc_no: r.inv_no, message: msg });
  };

  root.querySelector('#os-show').onclick = load;
  root.querySelector('#os-pdf').onclick = () => {
    const html = `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc(APP.company.name)} - OUTSTANDING REPORT</h2><table class="print-table"><thead><tr><th>Bill No</th><th>Date</th><th>Party</th><th>Days</th><th class="num">Bill Amt</th><th class="num">Pending</th><th class="num">Interest</th></tr></thead><tbody>${currentRows.map(r => `<tr><td>${Core.esc(r.inv_no)}</td><td>${Core.fmtDate(r.inv_date)}</td><td>${Core.esc(r.party_name)}</td><td class="num">${r.overdue_days}</td><td class="num">${Core.fmtNum(Math.abs(r.net_amt))}</td><td class="num">${Core.fmtNum(r.pending_amt)}</td><td class="num">${Core.fmtNum(r.interest_amt)}</td></tr>`).join('')}</tbody></table></div>`;
    Core.showPrintHtml('Outstanding Report - PDF', html);
  };
  load();
});
