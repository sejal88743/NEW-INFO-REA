// 1. Party / Ledger Master (GSTIN + State + WhatsApp + Opening)
MDI.register('party_mst', (root, setTitle) => {
  setTitle('Party / Ledger Master (GST)');
  let editId = null;

  const render = () => {
    const groups = APP.accountGroups.map(g => `<option value="${g.id}" ${g.id === 27 ? 'selected' : ''}>${Core.esc(g.name)}</option>`).join('');
    const states = APP.states.map(s => `<option value="${s.code}" ${s.code === '24' ? 'selected' : ''}>${s.code} - ${Core.esc(s.name)}</option>`).join('');
    const brokers = `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}">${Core.esc(b.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Party / Account Details (GST &amp; WhatsApp Ready)</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Party / Account Name *</label><input id="pm-name" placeholder="e.g. SHREE RAM TEXTILES" /></div>
          <div class="vb-field"><label>Account Group *</label><select id="pm-group">${groups}</select></div>
          <div class="vb-field"><label>GSTIN (15-Digit)</label><input id="pm-gstin" maxlength="15" placeholder="24AAAAA0000A1Z5" style="text-transform:uppercase" /></div>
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
          <div class="vb-field"><label>PAN No.</label><input id="pm-pan" maxlength="10" style="text-transform:uppercase" /></div>
          <div class="vb-field"><label>Mobile No.</label><input id="pm-mobile" maxlength="15" placeholder="10-digit mobile" /></div>
          <div class="vb-field"><label>WhatsApp No. (Direct PDF)</label><input id="pm-wa" maxlength="15" placeholder="Same as mobile if blank" /></div>
          <div class="vb-field"><label>Address 1</label><input id="pm-add1" /></div>
          <div class="vb-field"><label>City</label><input id="pm-city" /></div>
          <div class="vb-field"><label>Broker</label><select id="pm-broker">${brokers}</select></div>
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
          <div class="vb-field"><label>Email</label><input id="pm-email" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="pm-save">💾 Save Party</button>
          <button class="vb-btn" id="pm-clear">🆕 New / Clear</button>
          <input id="pm-search" placeholder="Search party / GSTIN / city..." style="margin-left:auto;padding:4px 8px;border:1px inset #888;width:240px;" />
        </div>
      </div>
      <div class="vb-table-wrap" style="max-height:310px;">
        <table class="vb-table" id="pm-table">
          <thead><tr><th>Name</th><th>Group</th><th>GSTIN</th><th>State</th><th>Reg Type</th><th>Mobile / WA</th><th>City</th><th class="num">Opening</th><th>Actions</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    // Auto-fill State & PAN from GSTIN
    root.querySelector('#pm-gstin').addEventListener('input', e => {
      const g = e.target.value.toUpperCase().trim();
      if (g.length >= 2 && /^\d{2}/.test(g)) {
        const stSel = root.querySelector('#pm-state');
        if ([...stSel.options].some(o => o.value === g.slice(0, 2))) stSel.value = g.slice(0, 2);
      }
      if (g.length >= 12) root.querySelector('#pm-pan').value = g.slice(2, 12);
    });

    const fillTable = (filter = '') => {
      const f = filter.toLowerCase();
      const rows = APP.parties.filter(p => !f || p.name.toLowerCase().includes(f) || (p.gstin || '').toLowerCase().includes(f) || (p.city || '').toLowerCase().includes(f));
      root.querySelector('#pm-table tbody').innerHTML = rows.map(p => `
        <tr>
          <td><b>${Core.esc(p.name)}</b></td>
          <td>${Core.esc(p.group_name)}</td>
          <td>${Core.esc(p.gstin)}</td>
          <td>${Core.esc(p.state_code)}-${Core.esc(p.state_name)}</td>
          <td>${Core.esc(p.registration_type)}</td>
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
    };

    window._pmDel = async id => {
      if (!confirm('Delete this party?')) return;
      try {
        await Core.api(`/api/parties/${id}`, { method: 'DELETE' });
        await Core.refreshBootstrap();
        fillTable(root.querySelector('#pm-search').value);
      } catch (e) { alert(e.message); }
    };

    root.querySelector('#pm-clear').onclick = () => {
      editId = null;
      render();
    };

    root.querySelector('#pm-search').oninput = e => fillTable(e.target.value);

    root.querySelector('#pm-save').onclick = async () => {
      const gstin = root.querySelector('#pm-gstin').value.trim().toUpperCase();
      if (gstin && !Core.validateGSTIN(gstin)) {
        return alert('Invalid 15-digit GSTIN format! Example: 24AAACN1234A1Z5');
      }
      const payload = {
        name: root.querySelector('#pm-name').value.trim(),
        group_id: Number(root.querySelector('#pm-group').value),
        gstin,
        registration_type: root.querySelector('#pm-reg').value,
        state_code: root.querySelector('#pm-state').value,
        pan: root.querySelector('#pm-pan').value.trim().toUpperCase(),
        mobile: root.querySelector('#pm-mobile').value.trim(),
        whatsapp_no: root.querySelector('#pm-wa').value.trim(),
        address1: root.querySelector('#pm-add1').value.trim(),
        city: root.querySelector('#pm-city').value.trim(),
        broker_id: root.querySelector('#pm-broker').value || null,
        credit_days: Number(root.querySelector('#pm-crdays').value || 0),
        interest_pct: Number(root.querySelector('#pm-int').value || 0),
        opening_bal: Number(root.querySelector('#pm-op').value || 0),
        opening_drcr: root.querySelector('#pm-drcr').value,
        email: root.querySelector('#pm-email').value.trim()
      };
      if (!payload.name) return alert('Party Name is required!');
      try {
        if (editId) await Core.api(`/api/parties/${editId}`, { method: 'PUT', body: payload });
        else await Core.api('/api/parties', { method: 'POST', body: payload });
        await Core.refreshBootstrap();
        editId = null;
        render();
      } catch (e) { alert('Save failed: ' + e.message); }
    };

    fillTable();
  };

  render();
});

// 2. Item / HSN Master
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
          <div class="vb-field"><label>Item Code *</label><input id="im-code" placeholder="e.g. GREY-60" /></div>
          <div class="vb-field"><label>Item Name *</label><input id="im-name" placeholder="e.g. 60x60 Grey Cotton" /></div>
          <div class="vb-field"><label>HSN / SAC Code *</label><input id="im-hsn" maxlength="8" placeholder="e.g. 5208" /></div>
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
          <button class="vb-btn" id="im-clear">🆕 New / Clear</button>
          <input id="im-search" placeholder="Search item / HSN..." style="margin-left:auto;padding:4px 8px;border:1px inset #888;width:220px;" />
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
    };

    window._imDel = async id => {
      if (!confirm('Delete item?')) return;
      try {
        await Core.api(`/api/items/${id}`, { method: 'DELETE' });
        await Core.refreshBootstrap();
        fill(root.querySelector('#im-search').value);
      } catch (e) { alert(e.message); }
    };

    root.querySelector('#im-clear').onclick = () => { editId = null; render(); };
    root.querySelector('#im-search').oninput = e => fill(e.target.value);

    root.querySelector('#im-save').onclick = async () => {
      const payload = {
        code: root.querySelector('#im-code').value.trim(),
        name: root.querySelector('#im-name').value.trim(),
        hsn_code: root.querySelector('#im-hsn').value.trim(),
        gst_rate: Number(root.querySelector('#im-gst').value),
        unit_id: Number(root.querySelector('#im-unit').value),
        category_id: Number(root.querySelector('#im-cat').value),
        sale_rate: Number(root.querySelector('#im-srate').value || 0),
        purchase_rate: Number(root.querySelector('#im-prate').value || 0),
        opening_qty: Number(root.querySelector('#im-op').value || 0),
        reorder_level: Number(root.querySelector('#im-re').value || 0)
      };
      if (!payload.code || !payload.name) return alert('Code and Name are required!');
      try {
        if (editId) await Core.api(`/api/items/${editId}`, { method: 'PUT', body: payload });
        else await Core.api('/api/items', { method: 'POST', body: payload });
        await Core.refreshBootstrap();
        editId = null;
        render();
      } catch (e) { alert(e.message); }
    };
    fill();
  };
  render();
});

// 3. Simple Masters (Brokers, Khatas, Karigars, Banks, Transports)
MDI.register('simple_mst', (root, setTitle, params) => {
  const kind = params.kind;
  setTitle(params.title || 'Master');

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
    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">${Core.esc(params.title)}</div>
        <div class="vb-grid-form">
          ${cfg.fields.map(([f, lbl, tp]) => `<div class="vb-field"><label>${lbl}</label><input id="sm-${f}" type="${tp || 'text'}" /></div>`).join('')}
        </div>
        <div class="vb-actions"><button class="vb-btn primary" id="sm-save">💾 Save</button></div>
      </div>
      <div class="vb-table-wrap">
        <table class="vb-table">
          <thead><tr>${cfg.cols.map(c => `<th>${c.toUpperCase()}</th>`).join('')}<th>Del</th></tr></thead>
          <tbody>${rows.map(r => `<tr>${cfg.cols.map(c => `<td>${Core.esc(r[c])}</td>`).join('')}<td><button class="vb-btn danger" onclick="window._smDel('${kind}',${r.id})">Del</button></td></tr>`).join('')}</tbody>
        </table>
      </div>
    `;
    root.querySelector('#sm-save').onclick = async () => {
      const body = {};
      cfg.fields.forEach(([f, _, tp]) => {
        const val = root.querySelector(`#sm-${f}`).value;
        body[f] = tp === 'number' ? Number(val || 0) : val.trim();
      });
      if (!body.name) return alert('Name is required!');
      await Core.api(`/api/${kind}`, { method: 'POST', body });
      await Core.refreshBootstrap();
      load();
    };
  };

  window._smDel = async (k, id) => {
    if (!confirm('Delete?')) return;
    await Core.api(`/api/${k}/${id}`, { method: 'DELETE' });
    await Core.refreshBootstrap();
    load();
  };
  load();
});
