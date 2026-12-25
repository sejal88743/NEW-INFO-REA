// Company & Bank Details
MDI.register('company', (root, setTitle) => {
  setTitle('Company & Bank Details');
  const c = APP.company;
  const states = APP.states.map(s => `<option value="${s.code}" ${s.code === c.state_code ? 'selected' : ''}>${s.code} - ${Core.esc(s.name)}</option>`).join('');

  root.innerHTML = `
    <div class="vb-frame">
      <div class="vb-frame-title">Company Profile, GSTIN &amp; Bank Details (Printed on PDF Bills)</div>
      <div class="vb-grid-form">
        <div class="vb-field"><label>Company Name *</label><input id="cm-name" value="${Core.esc(c.name)}" /></div>
        <div class="vb-field"><label>Slogan / Tagline</label><input id="cm-slogan" value="${Core.esc(c.slogan)}" /></div>
        <div class="vb-field"><label>Company GSTIN *</label><input id="cm-gstin" maxlength="15" value="${Core.esc(c.gstin)}" style="text-transform:uppercase" /></div>
        <div class="vb-field"><label>State *</label><select id="cm-state">${states}</select></div>
        <div class="vb-field"><label>PAN No</label><input id="cm-pan" value="${Core.esc(c.pan)}" /></div>
        <div class="vb-field"><label>Address Line 1</label><input id="cm-add1" value="${Core.esc(c.address1)}" /></div>
        <div class="vb-field"><label>City</label><input id="cm-city" value="${Core.esc(c.city)}" /></div>
        <div class="vb-field"><label>Pincode</label><input id="cm-pin" value="${Core.esc(c.pincode)}" /></div>
        <div class="vb-field"><label>Phone</label><input id="cm-ph" value="${Core.esc(c.phone)}" /></div>
        <div class="vb-field"><label>Bank Name</label><input id="cm-bnk" value="${Core.esc(c.bank_name)}" /></div>
        <div class="vb-field"><label>Bank A/c No</label><input id="cm-ac" value="${Core.esc(c.bank_ac_no)}" /></div>
        <div class="vb-field"><label>Bank IFSC</label><input id="cm-ifsc" value="${Core.esc(c.bank_ifsc)}" /></div>
        <div class="vb-field"><label>FY From</label><input id="cm-fyf" type="date" value="${c.fy_from}" /></div>
        <div class="vb-field"><label>FY To</label><input id="cm-fyt" type="date" value="${c.fy_to}" /></div>
      </div>
      <div class="vb-field" style="margin-top:6px;"><label>Invoice Terms &amp; Conditions</label><textarea id="cm-terms" rows="3">${Core.esc(c.terms)}</textarea></div>
      <div class="vb-actions"><button class="vb-btn primary" id="cm-save">💾 Save Company Profile</button></div>
    </div>
  `;

  root.querySelector('#cm-save').onclick = async () => {
    const stSel = root.querySelector('#cm-state');
    const stName = stSel.options[stSel.selectedIndex].text.split(' - ')[1] || 'Gujarat';
    await Core.api('/api/company', {
      method: 'PUT',
      body: {
        id: c.id,
        name: root.querySelector('#cm-name').value.trim(),
        slogan: root.querySelector('#cm-slogan').value.trim(),
        gstin: root.querySelector('#cm-gstin').value.trim().toUpperCase(),
        state_code: stSel.value,
        state_name: stName,
        pan: root.querySelector('#cm-pan').value.trim().toUpperCase(),
        address1: root.querySelector('#cm-add1').value.trim(),
        city: root.querySelector('#cm-city').value.trim(),
        pincode: root.querySelector('#cm-pin').value.trim(),
        phone: root.querySelector('#cm-ph').value.trim(),
        bank_name: root.querySelector('#cm-bnk').value.trim(),
        bank_ac_no: root.querySelector('#cm-ac').value.trim(),
        bank_ifsc: root.querySelector('#cm-ifsc').value.trim().toUpperCase(),
        fy_from: root.querySelector('#cm-fyf').value,
        fy_to: root.querySelector('#cm-fyt').value,
        terms: root.querySelector('#cm-terms').value
      }
    });
    await Core.refreshBootstrap();
    alert('Company details updated!');
  };
});

// Comprehensive Customizable App & GST Settings
MDI.register('settings', (root, setTitle) => {
  setTitle('App & GST Settings (Customize)');
  const s = APP.settings;

  const render = async () => {
    const backups = await Core.api('/api/backups');
    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">1. Appearance &amp; Classic Skin Settings</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Classic Skin Theme</label>
            <select id="st-skin">
              <option value="metallic" ${s.theme_skin === 'metallic' ? 'selected' : ''}>Metallic (Default VB6)</option>
              <option value="winaqua" ${s.theme_skin === 'winaqua' ? 'selected' : ''}>WinAqua Blue</option>
              <option value="green" ${s.theme_skin === 'green' ? 'selected' : ''}>Green Classic</option>
              <option value="classic" ${s.theme_skin === 'classic' ? 'selected' : ''}>Windows 98/2000 Teal</option>
              <option value="paper" ${s.theme_skin === 'paper' ? 'selected' : ''}>Paper Warm</option>
            </select>
          </div>
          <div class="vb-field"><label>Font Size (px)</label><input id="st-font" type="number" min="11" max="16" value="${s.font_size || 12}" /></div>
          <div class="vb-field"><label>Show Quick Toolbar</label>
            <select id="st-tb"><option value="1" ${s.show_toolbar !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.show_toolbar === '0' ? 'selected' : ''}>No</option></select>
          </div>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">2. GST &amp; PDF Print Customization</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Auto CGST+SGST vs IGST</label><select id="st-split"><option value="1" ${s.gst_auto_split !== '0' ? 'selected' : ''}>Enabled (By State Code)</option><option value="0">Manual</option></select></div>
          <div class="vb-field"><label>Auto Round-Off Invoice</label><select id="st-round"><option value="1" ${s.gst_round_off !== '0' ? 'selected' : ''}>Yes (Nearest Rupee)</option><option value="0" ${s.gst_round_off === '0' ? 'selected' : ''}>No (Exact Paise)</option></select></div>
          <div class="vb-field"><label>Require HSN on Bills</label><select id="st-hsn"><option value="1" ${s.gst_enforce_hsn !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.gst_enforce_hsn === '0' ? 'selected' : ''}>No</option></select></div>
          <div class="vb-field"><label>Default GST %</label><input id="st-defgst" type="number" value="${s.gst_default_rate || 5}" /></div>
          <div class="vb-field"><label>Show Bank Details on PDF</label><select id="st-pbank"><option value="1" ${s.pdf_show_bank !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.pdf_show_bank === '0' ? 'selected' : ''}>No</option></select></div>
          <div class="vb-field"><label>Show HSN Summary on PDF</label><select id="st-phsn"><option value="1" ${s.pdf_show_hsn_summary !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.pdf_show_hsn_summary === '0' ? 'selected' : ''}>No</option></select></div>
          <div class="vb-field"><label>Default Interest % p.a.</label><input id="st-int" type="number" value="${s.default_interest_pct || 24}" /></div>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">3. Device WhatsApp Message Templates</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Country Code</label><input id="st-wacc" value="${s.wa_country_code || '91'}" /></div>
          <div class="vb-field"><label>Bill WhatsApp Template</label><textarea id="st-wabill" rows="2">${Core.esc(s.wa_bill_template || '')}</textarea></div>
          <div class="vb-field"><label>Challan WhatsApp Template</label><textarea id="st-wach" rows="2">${Core.esc(s.wa_challan_template || '')}</textarea></div>
          <div class="vb-field"><label>Outstanding Template</label><textarea id="st-waos" rows="2">${Core.esc(s.wa_outstanding_template || '')}</textarea></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="st-save">💾 Save All Settings</button>
          <button class="vb-btn" id="st-bkp">💿 Backup Database Now</button>
          <span style="margin-left:10px;font-size:11px;">Recent Backups: ${backups.slice(0, 3).join(', ') || 'None'}</span>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="vb-frame">
          <div class="vb-frame-title">4. Custom GST Tax Slabs</div>
          <div style="display:flex;gap:4px;margin-bottom:6px;">
            <input id="sl-name" placeholder="Name (e.g. GST 3%)" style="flex:1;" />
            <input id="sl-rate" type="number" step="0.1" placeholder="%" style="width:65px;" />
            <button class="vb-btn primary" id="sl-add">+ Add</button>
          </div>
          <table class="vb-table"><tr><th>Name</th><th class="num">Rate%</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th></th></tr>
            ${APP.gstSlabs.map(x => `<tr><td>${Core.esc(x.name)}</td><td class="num">${x.rate}%</td><td class="num">${x.cgst_rate}%</td><td class="num">${x.sgst_rate}%</td><td class="num">${x.igst_rate}%</td><td><button class="vb-btn danger" onclick="window._slDel(${x.id})">x</button></td></tr>`).join('')}
          </table>
        </div>

        <div class="vb-frame">
          <div class="vb-frame-title">5. Voucher Book Series (Prefix / Next No)</div>
          <table class="vb-table"><tr><th>Code</th><th>Module</th><th>Prefix</th><th>Next No</th><th>Save</th></tr>
            ${APP.bookSeries.map(b => `<tr>
              <td><b>${b.book_code}</b></td><td>${b.module}</td>
              <td><input id="bk-pre-${b.book_code}" value="${Core.esc(b.prefix)}" style="width:70px;" /></td>
              <td><input id="bk-nxt-${b.book_code}" type="number" value="${b.next_no}" style="width:65px;" /></td>
              <td><button class="vb-btn" onclick="window._bkSave('${b.book_code}','${Core.esc(b.book_name)}','${b.module}','${Core.esc(b.suffix)}',${b.pad_length},${b.is_gst})">Save</button></td>
            </tr>`).join('')}
          </table>
        </div>
      </div>
    `;

    root.querySelector('#st-save').onclick = async () => {
      await Core.api('/api/settings', {
        method: 'PUT',
        body: {
          theme_skin: root.querySelector('#st-skin').value,
          font_size: root.querySelector('#st-font').value,
          show_toolbar: root.querySelector('#st-tb').value,
          gst_auto_split: root.querySelector('#st-split').value,
          gst_round_off: root.querySelector('#st-round').value,
          gst_enforce_hsn: root.querySelector('#st-hsn').value,
          gst_default_rate: root.querySelector('#st-defgst').value,
          pdf_show_bank: root.querySelector('#st-pbank').value,
          pdf_show_hsn_summary: root.querySelector('#st-phsn').value,
          default_interest_pct: root.querySelector('#st-int').value,
          wa_country_code: root.querySelector('#st-wacc').value,
          wa_bill_template: root.querySelector('#st-wabill').value,
          wa_challan_template: root.querySelector('#st-wach').value,
          wa_outstanding_template: root.querySelector('#st-waos').value
        }
      });
      await Core.refreshBootstrap();
      alert('Settings saved & applied!');
    };

    root.querySelector('#st-bkp').onclick = async () => { await Core.backupDb(); render(); };

    root.querySelector('#sl-add').onclick = async () => {
      const rate = Number(root.querySelector('#sl-rate').value);
      const name = root.querySelector('#sl-name').value.trim() || `GST ${rate}%`;
      if (isNaN(rate)) return;
      await Core.api('/api/gst-slabs', { method: 'POST', body: { name, rate } });
      await Core.refreshBootstrap();
      render();
    };
  };

  window._slDel = async id => { await Core.api(`/api/gst-slabs/${id}`, { method: 'DELETE' }); await Core.refreshBootstrap(); render(); };
  window._bkSave = async (book_code, book_name, module, suffix, pad_length, is_gst) => {
    await Core.api('/api/book-series', {
      method: 'POST',
      body: { book_code, book_name, module, prefix: root.querySelector(`#bk-pre-${book_code}`).value, suffix, pad_length, next_no: Number(root.querySelector(`#bk-nxt-${book_code}`).value), is_gst }
    });
    await Core.refreshBootstrap();
    alert(`Book ${book_code} updated!`);
  };

  render();
});
