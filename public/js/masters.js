// 1. Party / Ledger Master (GSTIN Auto-Fetch + Inline +Broker + Auto-Cap + Add/Edit/Del/Print)
MDI.register('party_mst', (root, setTitle) => {
  setTitle('Party / Ledger Master (GST)');
  let editId = null;

  const render = () => {
    const groups = APP.accountGroups.map(g => `<option value="${g.id}" ${g.id === 27 ? 'selected' : ''}>${Core.esc(g.name)}</option>`).join('');
    const states = APP.states.map(s => `<option value="${s.code}" ${s.code === '24' ? 'selected' : ''}>${s.code} - ${Core.esc(s.name)}</option>`).join('');
    const brokerOpts = (selId = '') => `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}" ${Number(selId) === b.id ? 'selected' : ''}>${Core.esc(b.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>Party / Account Details (GSTIN Auto-Fetch, +Broker, Smart Auto-Cap)</span>
          <span style="font-size:11px;color:#0a246a;">Total Parties: ${APP.parties.length}</span>
        </div>
        <div class="vb-grid-form">
          <div class="vb-field" style="grid-column:span 2;"><label>GSTIN (15-Digit — Auto-Fetch Name, Address, State &amp; PAN)</label>
            <div class="field-with-add">
              <input id="pm-gstin" maxlength="15" placeholder="24AAAAA0000A1Z5" style="text-transform:uppercase" data-nocap="1" />
              <button type="button" class="vb-btn primary" id="pm-fetch-gst">🔍 Fetch GSTIN</button>
            </div>
            <div id="pm-gst-msg" style="font-size:10px;margin-top:2px;"></div>
          </div>
          <div class="vb-field"><label>Party / Account Name *</label><input id="pm-name" data-cap="1" placeholder="e.g. Shree Ram Textiles" /></div>
          <div class="vb-field"><label>Account Group *</label><select id="pm-group">${groups}</select></div>
          <div class="vb-field"><label>Registration Type</label>
            <select id="pm-reg">
              <option value="Regular">Regular (B2B)</option>
              <option value="Unregistered">Unregistered (B2C)</option>
              <option value="Composition">Composition</option>
              <option value="SEZ">SEZ</option>
              <option value="Export">Export</option>
            </select>
          </div>
          <div class="vb-field"><label>State (Place of Supply)</label><select id="pm-state">${states}</select></div>
          <div class="vb-field"><label>PAN No.</label><input id="pm-pan" maxlength="10" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>Mobile No.</label><input id="pm-mobile" maxlength="15" placeholder="10-digit mobile" data-nocap="1" /></div>
          <div class="vb-field"><label>WhatsApp No. (Direct PDF)</label><input id="pm-wa" maxlength="15" placeholder="Same as mobile if blank" data-nocap="1" /></div>
          <div class="vb-field"><label>Address 1</label><input id="pm-add1" data-cap="1" /></div>
          <div class="vb-field"><label>City</label><input id="pm-city" data-cap="1" /></div>
          <div class="vb-field"><label>Broker / Agent</label>
            <div class="field-with-add">
              <select id="pm-broker">${brokerOpts()}</select>
              <button type="button" class="mini-add-btn" id="pm-add-broker" title="Add New Broker">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Credit Days / Interest %</label>
            <div style="display:flex;gap:4px;">
              <input id="pm-crdays" type="number" value="0" style="width:50%" title="Credit Days" />
              <input id="pm-int" type="number" step="0.1" value="0" style="width:50%" title="Interest %" />
            </div>
          </div>
          <div class="vb-field"><label>Opening Balance &amp; Dr/Cr</label>
            <div style="display:flex;gap:4px;">
              <input id="pm-op" type="number" step="0.01" value="0" style="width:65%" />
              <select id="pm-drcr" style="width:35%"><option value="D">DB</option><option value="C">CR</option></select>
            </div>
          </div>
          <div class="vb-field"><label>Email</label><input id="pm-email" data-nocap="1" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="pm-save">💾 Save Party</button>
          <button class="vb-btn" id="pm-clear">🆕 Add / New</button>
          <button class="vb-btn danger" id="pm-del-cur" style="display:none;">🗑 Delete</button>
          <button class="vb-btn pdf-btn" id="pm-print">🖨️ Print Directory</button>
          <input id="pm-search" data-nocap="1" placeholder="Search party / GSTIN / city..." style="margin-left:auto;padding:4px 8px;border:1px inset #888;width:230px;" />
        </div>
      </div>
      <div class="vb-table-wrap" style="max-height:310px;">
        <table class="vb-table" id="pm-table">
          <thead><tr><th>Name</th><th>Group</th><th>GSTIN</th><th>State</th><th>Broker</th><th>Mobile / WA</th><th>City</th><th class="num">Opening</th><th>Actions</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    root.querySelector('#pm-gstin').addEventListener('input', e => {
      const g = e.target.value.toUpperCase().trim();
      if (g.length >= 2 && /^\d{2}/.test(g)) {
        const stSel = root.querySelector('#pm-state');
        if ([...stSel.options].some(o => o.value === g.slice(0, 2))) stSel.value = g.slice(0, 2);
      }
      if (g.length >= 12) root.querySelector('#pm-pan').value = g.slice(2, 12);
    });

    root.querySelector('#pm-fetch-gst').onclick = async () => {
      const r = await Core.fetchGstinDetails(root.querySelector('#pm-gstin').value, root.querySelector('#pm-gst-msg'));
      if (!r) return;
      if (r.state_code) root.querySelector('#pm-state').value = r.state_code;
      if (r.pan) root.querySelector('#pm-pan').value = r.pan;
      if (r.registration_type) root.querySelector('#pm-reg').value = r.registration_type;
      if (r.trade_name || r.legal_name) root.querySelector('#pm-name').value = r.trade_name || r.legal_name;
      if (r.address1) root.querySelector('#pm-add1').value = r.address1;
      if (r.city) root.querySelector('#pm-city').value = r.city;
    };

    root.querySelector('#pm-add-broker').onclick = () => {
      Core.quickAddBroker(broker => {
        root.querySelector('#pm-broker').innerHTML = brokerOpts(broker.id);
      });
    };

    const fillTable = (filter = '') => {
      const f = filter.toLowerCase();
      const rows = APP.parties.filter(p => !f || p.name.toLowerCase().includes(f) || (p.gstin || '').toLowerCase().includes(f) || (p.city || '').toLowerCase().includes(f) || (p.broker_name || '').toLowerCase().includes(f));
      root.querySelector('#pm-table tbody').innerHTML = rows.map(p => `
        <tr>
          <td><b>${Core.esc(p.name)}</b></td>
          <td>${Core.esc(p.group_name)}</td>
          <td>${Core.esc(p.gstin)}</td>
          <td>${Core.esc(p.state_code)}-${Core.esc(p.state_name)}</td>
          <td>${Core.esc(p.broker_name || 'Direct')}</td>
          <td>${Core.esc(p.whatsapp_no || p.mobile)}</td>
          <td>${Core.esc(p.city)}</td>
          <td class="num">${Core.fmtNum(p.opening_bal)} ${p.opening_drcr}</td>
          <td>
            <button class="vb-btn" onclick="window._pmEdit(${p.id})">Edit</button>
            <button class="vb-btn danger" onclick="window._pmDel(${p.id})">Del</button>
          </td>
        </tr>
      `).join('');
    };

    window._pmEdit = id => {
      const p = APP.parties.find(x => x.id === id);
      if (!p) return;
      editId = id;
      root.querySelector('#pm-name').value = p.name;
      root.querySelector('#pm-group').value = p.group_id;
      root.querySelector('#pm-gstin').value = p.gstin || '';
      root.querySelector('#pm-reg').value = p.registration_type || 'Regular';
      root.querySelector('#pm-state').value = p.state_code || '24';
      root.querySelector('#pm-pan').value = p.pan || '';
      root.querySelector('#pm-mobile').value = p.mobile || '';
      root.querySelector('#pm-wa').value = p.whatsapp_no || '';
      root.querySelector('#pm-add1').value = p.address1 || '';
      root.querySelector('#pm-city').value = p.city || '';
      root.querySelector('#pm-broker').value = p.broker_id || '';
      root.querySelector('#pm-crdays').value = p.credit_days || 0;
      root.querySelector('#pm-int').value = p.interest_pct || 0;
      root.querySelector('#pm-op').value = p.opening_bal || 0;
      root.querySelector('#pm-drcr').value = p.opening_drcr || 'D';
      root.querySelector('#pm-email').value = p.email || '';
      root.querySelector('#pm-save').textContent = '💾 Update Party';
      root.querySelector('#pm-del-cur').style.display = 'inline-block';
    };

    window._pmDel = async id => {
      if (!Core.confirmDelete('Delete this party?')) return;
      try {
        await Core.api(`/api/parties/${id}`, { method: 'DELETE' });
        await Core.refreshBootstrap();
        editId = null;
        render();
        Core.toast('Party deleted.');
      } catch (e) { Core.toast(e.message, true); }
    };

    root.querySelector('#pm-del-cur').onclick = () => { if (editId) window._pmDel(editId); };
    root.querySelector('#pm-clear').onclick = () => { editId = null; render(); };
    root.querySelector('#pm-search').oninput = e => fillTable(e.target.value);
    root.querySelector('#pm-print').onclick = () => {
      Core.showPrintHtml('Party Directory', `<div class="print-sheet landscape-wide"><h2 style="text-align:center;">PARTY / ACCOUNT DIRECTORY</h2>
        <table class="print-table"><thead><tr><th>Name</th><th>Group</th><th>GSTIN</th><th>State</th><th>Broker</th><th>Mobile/WA</th><th>City</th><th class="num">Opening</th></tr></thead>
        <tbody>${APP.parties.map(p => `<tr><td>${Core.esc(p.name)}</td><td>${Core.esc(p.group_name)}</td><td>${Core.esc(p.gstin)}</td><td>${Core.esc(p.state_code)}</td><td>${Core.esc(p.broker_name || 'Direct')}</td><td>${Core.esc(p.whatsapp_no || p.mobile)}</td><td>${Core.esc(p.city)}</td><td class="num">${Core.fmtNum(p.opening_bal)} ${p.opening_drcr}</td></tr>`).join('')}</tbody></table></div>`);
    };

    root.querySelector('#pm-save').onclick = async () => {
      const gstin = root.querySelector('#pm-gstin').value.trim().toUpperCase();
      if (gstin && !Core.validateGSTIN(gstin)) {
        return Core.toast('Invalid 15-digit GSTIN format! Example: 24AAACN1234A1Z5', true);
      }
      const payload = {
        name: Core.smartFormat(root.querySelector('#pm-name').value),
        group_id: Number(root.querySelector('#pm-group').value),
        gstin,
        registration_type: root.querySelector('#pm-reg').value,
        state_code: root.querySelector('#pm-state').value,
        pan: root.querySelector('#pm-pan').value.trim().toUpperCase(),
        mobile: root.querySelector('#pm-mobile').value.trim(),
        whatsapp_no: root.querySelector('#pm-wa').value.trim(),
        address1: Core.smartFormat(root.querySelector('#pm-add1').value),
        city: Core.smartFormat(root.querySelector('#pm-city').value),
        broker_id: root.querySelector('#pm-broker').value || null,
        credit_days: Number(root.querySelector('#pm-crdays').value || 0),
        interest_pct: Number(root.querySelector('#pm-int').value || 0),
        opening_bal: Number(root.querySelector('#pm-op').value || 0),
        opening_drcr: root.querySelector('#pm-drcr').value,
        email: root.querySelector('#pm-email').value.trim()
      };
      if (!payload.name) return Core.toast('Party Name is required!', true);
      try {
        if (editId) await Core.api(`/api/parties/${editId}`, { method: 'PUT', body: payload });
        else await Core.api('/api/parties', { method: 'POST', body: payload });
        await Core.refreshBootstrap();
        Core.toast(editId ? 'Party updated!' : 'Party saved!');
        editId = null;
        render();
      } catch (e) { Core.toast('Save failed: ' + e.message, true); }
    };

    fillTable();
  };

  render();
});

// 2. Item / HSN Master (Auto-Cap + Add/Edit/Del/Print)
MDI.register('item_mst', (root, setTitle) => {
  setTitle('Item / HSN Master (GST)');
  let editId = null;

  const render = () => {
    const units = APP.units.map(u => `<option value="${u.id}">${Core.esc(u.name)}</option>`).join('');
    const cats = APP.categories.map(c => `<option value="${c.id}">${Core.esc(c.name)}</option>`).join('');
    const defGst = Number(APP.settings.gst_default_rate || 5);
    const slabs = APP.gstSlabs.map(s => `<option value="${s.rate}" ${s.rate === defGst ? 'selected' : ''}>${s.rate}% (${Core.esc(s.name)})</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Item / Product &amp; HSN/SAC Details</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Item Code *</label><input id="im-code" placeholder="e.g. GREY-60" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>Item Name *</label><input id="im-name" data-cap="1" placeholder="e.g. 60x60 Grey Cotton" /></div>
          <div class="vb-field"><label>HSN / SAC Code *</label><input id="im-hsn" maxlength="8" placeholder="e.g. 5208" data-nocap="1" /></div>
          <div class="vb-field"><label>GST Rate % *</label><select id="im-gst">${slabs}</select></div>
          <div class="vb-field"><label>Unit</label><select id="im-unit">${units}</select></div>
          <div class="vb-field"><label>Category</label><select id="im-cat">${cats}</select></div>
          <div class="vb-field"><label>Sale Rate</label><input id="im-srate" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Purchase Rate</label><input id="im-prate" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Opening Qty</label><input id="im-op" type="number" step="0.001" value="0" /></div>
          <div class="vb-field"><label>Reorder Level</label><input id="im-re" type="number" step="0.01" value="0" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="im-save">💾 Save Item</button>
          <button class="vb-btn" id="im-clear">🆕 Add / New</button>
          <button class="vb-btn danger" id="im-del-cur" style="display:none;">🗑 Delete</button>
          <button class="vb-btn pdf-btn" id="im-print">🖨️ Print Catalog</button>
          <input id="im-search" data-nocap="1" placeholder="Search item / HSN..." style="margin-left:auto;padding:4px 8px;border:1px inset #888;width:220px;" />
        </div>
      </div>
      <div class="vb-table-wrap" style="max-height:330px;">
        <table class="vb-table" id="im-table">
          <thead><tr><th>Code</th><th>Item Name</th><th>HSN</th><th class="num">GST %</th><th>Unit</th><th>Category</th><th class="num">Sale Rate</th><th class="num">Pur Rate</th><th class="num">Op. Qty</th><th>Actions</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    const fill = (q = '') => {
      const f = q.toLowerCase();
      const rows = APP.items.filter(i => !f || i.name.toLowerCase().includes(f) || i.code.toLowerCase().includes(f) || (i.hsn_code || '').includes(f));
      root.querySelector('#im-table tbody').innerHTML = rows.map(i => `
        <tr>
          <td>${Core.esc(i.code)}</td>
          <td><b>${Core.esc(i.name)}</b></td>
          <td>${Core.esc(i.hsn_code)}</td>
          <td class="num">${i.gst_rate}%</td>
          <td>${Core.esc(i.unit_name)}</td>
          <td>${Core.esc(i.category_name)}</td>
          <td class="num">${Core.fmtNum(i.sale_rate)}</td>
          <td class="num">${Core.fmtNum(i.purchase_rate)}</td>
          <td class="num">${i.opening_qty}</td>
          <td>
            <button class="vb-btn" onclick="window._imEdit(${i.id})">Edit</button>
            <button class="vb-btn danger" onclick="window._imDel(${i.id})">Del</button>
          </td>
        </tr>
      `).join('');
    };

    window._imEdit = id => {
      const i = APP.items.find(x => x.id === id);
      if (!i) return;
      editId = id;
      root.querySelector('#im-code').value = i.code;
      root.querySelector('#im-name').value = i.name;
      root.querySelector('#im-hsn').value = i.hsn_code || '';
      root.querySelector('#im-gst').value = i.gst_rate;
      root.querySelector('#im-unit').value = i.unit_id || '';
      root.querySelector('#im-cat').value = i.category_id || '';
      root.querySelector('#im-srate').value = i.sale_rate;
      root.querySelector('#im-prate').value = i.purchase_rate;
      root.querySelector('#im-op').value = i.opening_qty;
      root.querySelector('#im-re').value = i.reorder_level;
      root.querySelector('#im-save').textContent = '💾 Update Item';
      root.querySelector('#im-del-cur').style.display = 'inline-block';
    };

    window._imDel = async id => {
      if (!Core.confirmDelete('Delete item?')) return;
      try {
        await Core.api(`/api/items/${id}`, { method: 'DELETE' });
        await Core.refreshBootstrap();
        editId = null;
        render();
        Core.toast('Item deleted.');
      } catch (e) { Core.toast(e.message, true); }
    };

    root.querySelector('#im-del-cur').onclick = () => { if (editId) window._imDel(editId); };
    root.querySelector('#im-clear').onclick = () => { editId = null; render(); };
    root.querySelector('#im-search').oninput = e => fill(e.target.value);
    root.querySelector('#im-print').onclick = () => {
      Core.showPrintHtml('Item HSN Catalog', `<div class="print-sheet"><h2 style="text-align:center;">ITEM &amp; HSN MASTER CATALOG</h2>
        <table class="print-table"><thead><tr><th>Code</th><th>Item Name</th><th>HSN</th><th class="num">GST %</th><th>Unit</th><th class="num">Sale Rate</th><th class="num">Pur Rate</th></tr></thead>
        <tbody>${APP.items.map(i => `<tr><td>${Core.esc(i.code)}</td><td>${Core.esc(i.name)}</td><td>${Core.esc(i.hsn_code)}</td><td class="num">${i.gst_rate}%</td><td>${Core.esc(i.unit_name)}</td><td class="num">${Core.fmtNum(i.sale_rate)}</td><td class="num">${Core.fmtNum(i.purchase_rate)}</td></tr>`).join('')}</tbody></table></div>`);
    };

    root.querySelector('#im-save').onclick = async () => {
      const payload = {
        code: root.querySelector('#im-code').value.trim().toUpperCase(),
        name: Core.smartFormat(root.querySelector('#im-name').value),
        hsn_code: root.querySelector('#im-hsn').value.trim(),
        gst_rate: Number(root.querySelector('#im-gst').value),
        unit_id: Number(root.querySelector('#im-unit').value),
        category_id: Number(root.querySelector('#im-cat').value),
        sale_rate: Number(root.querySelector('#im-srate').value || 0),
        purchase_rate: Number(root.querySelector('#im-prate').value || 0),
        opening_qty: Number(root.querySelector('#im-op').value || 0),
        reorder_level: Number(root.querySelector('#im-re').value || 0)
      };
      if (!payload.code || !payload.name) return Core.toast('Code and Name are required!', true);
      try {
        if (editId) await Core.api(`/api/items/${editId}`, { method: 'PUT', body: payload });
        else await Core.api('/api/items', { method: 'POST', body: payload });
        await Core.refreshBootstrap();
        Core.toast(editId ? 'Item updated!' : 'Item saved!');
        editId = null;
        render();
      } catch (e) { Core.toast(e.message, true); }
    };
    fill();
  };
  render();
});

// 3. Simple Masters (Brokers, Khatas, Karigars, Banks, Transports) — Full Add / Edit / Delete / Print
MDI.register('simple_mst', (root, setTitle, params) => {
  const kind = params.kind;
  setTitle(params.title || 'Master');
  let editId = null;

  const configs = {
    brokers: { fields: [['name','Broker Name *'],['phone','Phone'],['commission_pct','Comm %','number'],['address','Address'],['remark','Remark']], cols: ['name','phone','commission_pct','address'] },
    khatas: { fields: [['name','Khata Name *'],['loom_from','Loom From','number'],['loom_to','Loom To','number'],['address','Address']], cols: ['name','loom_from','loom_to','address'] },
    karigars: { fields: [['name','Karigar Name *'],['mobile','Mobile'],['per_day','Per Day Wage','number'],['salary','Monthly Salary','number'],['address','Address']], cols: ['name','mobile','per_day','salary','address'] },
    banks: { fields: [['name','Bank Name *'],['ac_no','Account No'],['ifsc','IFSC Code'],['branch','Branch']], cols: ['name','ac_no','ifsc','branch'] },
    transports: { fields: [['name','Transporter Name *'],['city','City'],['contact','Contact Person'],['phone','Phone']], cols: ['name','city','contact','phone'] }
  };
  const cfg = configs[kind];

  const load = async () => {
    const rows = await Core.api(`/api/${kind}`);
    const cur = rows.find(r => r.id === editId) || {};
    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">${Core.esc(params.title)} ${editId ? `— Editing #${editId}` : ''}</div>
        <div class="vb-grid-form">
          ${cfg.fields.map(([f, lbl, tp]) => `<div class="vb-field"><label>${lbl}</label><input id="sm-${f}" type="${tp || 'text'}" value="${Core.esc(editId ? (cur[f] ?? '') : '')}" ${f === 'ifsc' ? 'style="text-transform:uppercase" data-nocap="1"' : ''} ${/(name|address|branch|city|contact)/.test(f) ? 'data-cap="1"' : 'data-nocap="1"'} /></div>`).join('')}
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="sm-save">💾 ${editId ? 'Update' : 'Save'}</button>
          <button class="vb-btn" id="sm-new">🆕 Add / New</button>
          ${editId ? `<button class="vb-btn danger" id="sm-del-cur">🗑 Delete</button>` : ''}
          <button class="vb-btn pdf-btn" id="sm-print">🖨️ Print List</button>
        </div>
      </div>
      <div class="vb-table-wrap">
        <table class="vb-table">
          <thead><tr>${cfg.cols.map(c => `<th>${c.toUpperCase()}</th>`).join('')}<th>Actions</th></tr></thead>
          <tbody>${rows.map(r => `<tr style="${r.id === editId ? 'background:#fff9c4;' : ''}">${cfg.cols.map(c => `<td>${Core.esc(r[c])}</td>`).join('')}<td>
            <button class="vb-btn" onclick="window._smEdit('${kind}',${r.id})">Edit</button>
            <button class="vb-btn danger" onclick="window._smDel('${kind}',${r.id})">Del</button>
          </td></tr>`).join('')}</tbody>
        </table>
      </div>
    `;
    root.querySelector('#sm-new').onclick = () => { editId = null; load(); };
    if (root.querySelector('#sm-del-cur')) root.querySelector('#sm-del-cur').onclick = () => window._smDel(kind, editId);
    root.querySelector('#sm-print').onclick = () => {
      Core.showPrintHtml(params.title || kind, `<div class="print-sheet"><h2 style="text-align:center;">${Core.esc((params.title || kind).toUpperCase())}</h2>
        <table class="print-table"><thead><tr>${cfg.cols.map(c => `<th>${c.toUpperCase()}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(r => `<tr>${cfg.cols.map(c => `<td>${Core.esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    };
    root.querySelector('#sm-save').onclick = async () => {
      const body = {};
      cfg.fields.forEach(([f, _, tp]) => {
        const val = root.querySelector(`#sm-${f}`).value;
        if (tp === 'number') body[f] = Number(val || 0);
        else if (f === 'ifsc') body[f] = val.trim().toUpperCase();
        else if (/(name|address|branch|city|contact)/.test(f)) body[f] = Core.smartFormat(val);
        else body[f] = val.trim();
      });
      if (!body.name) return Core.toast('Name is required!', true);
      try {
        if (editId) await Core.api(`/api/${kind}/${editId}`, { method: 'PUT', body });
        else await Core.api(`/api/${kind}`, { method: 'POST', body });
        await Core.refreshBootstrap();
        Core.toast(editId ? 'Updated!' : 'Saved!');
        editId = null;
        load();
      } catch (e) { Core.toast(e.message, true); }
    };
  };

  window._smEdit = (k, id) => { if (k !== kind) return; editId = id; load(); };
  window._smDel = async (k, id) => {
    if (!Core.confirmDelete('Delete this record?')) return;
    try {
      await Core.api(`/api/${k}/${id}`, { method: 'DELETE' });
      await Core.refreshBootstrap();
      if (editId === id) editId = null;
      Core.toast('Deleted.');
      load();
    } catch (e) { Core.toast(e.message, true); }
  };
  load();
});
