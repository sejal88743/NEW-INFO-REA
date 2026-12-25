// Multi-Company Management (GSTIN Auto-Fetch, Auto-Cap, Add/Edit/Del/Print)
MDI.register('company', (root, setTitle) => {
  setTitle('Multi-Company Setup & Management');
  let editId = APP.activeCompanyId;

  const render = () => {
    const c = APP.companies.find(x => x.id === editId) || APP.company;
    const states = APP.states.map(s => `<option value="${s.code}" ${s.code === (c.state_code || '24') ? 'selected' : ''}>${s.code} - ${Core.esc(s.name)}</option>`).join('');

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>All Companies (${APP.companies.length}) — Switch Anytime with F9</span>
          <div style="display:flex;gap:4px;">
            <button class="vb-btn primary" id="cm-new">+ Add New Company</button>
            <button class="vb-btn pdf-btn" id="cm-print">🖨️ Print List</button>
          </div>
        </div>
        <div class="vb-table-wrap" style="max-height:150px;">
          <table class="vb-table">
            <thead><tr><th>ID</th><th>Code</th><th>Company Name</th><th>GSTIN</th><th>Owner WA</th><th>F.Y.</th><th>Actions</th></tr></thead>
            <tbody>
              ${APP.companies.map(x => `
                <tr style="${x.id === APP.activeCompanyId ? 'background:#fff9c4;font-weight:bold;' : ''}">
                  <td>${x.id}</td>
                  <td>${Core.esc(x.code)}</td>
                  <td>${Core.esc(x.name)} ${x.id === APP.activeCompanyId ? '<span class="badge badge-green">ACTIVE</span>' : ''}</td>
                  <td>${Core.esc(x.gstin || '-')}</td>
                  <td>${Core.esc(x.owner_whatsapp || '-')}</td>
                  <td>${Core.fmtDate(x.fy_from)} - ${Core.fmtDate(x.fy_to)}</td>
                  <td>
                    <button class="vb-btn" onclick="window._cmEdit(${x.id})">Edit</button>
                    <button class="vb-btn primary" onclick="window._cmUse(${x.id})">Switch</button>
                    <button class="vb-btn danger" onclick="window._cmDel(${x.id})">Del</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">${editId ? `Edit Company [${editId}]` : 'Create New Company'} — Separate Bills/Accounting, Shared Taka/Worker Production</div>
        <div class="vb-grid-form">
          <div class="vb-field" style="grid-column:span 2;"><label>Company GSTIN (Auto-Fetch Name, Address, State &amp; PAN)</label>
            <div class="field-with-add">
              <input id="cm-gstin" maxlength="15" value="${Core.esc(editId ? c.gstin : '')}" placeholder="24AAAAA0000A1Z5" style="text-transform:uppercase" data-nocap="1" />
              <button type="button" class="vb-btn primary" id="cm-fetch-gst">🔍 Fetch from GSTIN</button>
            </div>
            <div id="cm-gst-msg" style="font-size:10px;margin-top:2px;"></div>
          </div>
          <div class="vb-field"><label>Company Code *</label><input id="cm-code" value="${Core.esc(editId ? c.code : '')}" placeholder="e.g. MANOJ2627" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>Company Name *</label><input id="cm-name" data-cap="1" value="${Core.esc(editId ? c.name : '')}" /></div>
          <div class="vb-field"><label>Slogan / Tagline</label><input id="cm-slogan" data-cap="1" value="${Core.esc(editId ? c.slogan : '')}" /></div>
          <div class="vb-field"><label>State *</label><select id="cm-state">${states}</select></div>
          <div class="vb-field"><label>PAN No</label><input id="cm-pan" value="${Core.esc(editId ? c.pan : '')}" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>Address Line 1</label><input id="cm-add1" data-cap="1" value="${Core.esc(editId ? c.address1 : '')}" /></div>
          <div class="vb-field"><label>City</label><input id="cm-city" data-cap="1" value="${Core.esc(editId ? c.city : 'Surat')}" /></div>
          <div class="vb-field"><label>Pincode</label><input id="cm-pin" data-nocap="1" value="${Core.esc(editId ? c.pincode : '')}" /></div>
          <div class="vb-field"><label>Phone</label><input id="cm-ph" data-nocap="1" value="${Core.esc(editId ? c.phone : '')}" /></div>
          <div class="vb-field"><label>Owner Name</label><input id="cm-own-name" data-cap="1" value="${Core.esc(editId ? c.owner_name : '')}" /></div>
          <div class="vb-field"><label>Owner WhatsApp No (Direct WA)</label><input id="cm-own-wa" data-nocap="1" value="${Core.esc(editId ? c.owner_whatsapp : '')}" placeholder="10-digit mobile" /></div>
          <div class="vb-field"><label>Bank Name</label><input id="cm-bnk" data-cap="1" value="${Core.esc(editId ? c.bank_name : '')}" /></div>
          <div class="vb-field"><label>Bank A/c No</label><input id="cm-ac" data-nocap="1" value="${Core.esc(editId ? c.bank_ac_no : '')}" /></div>
          <div class="vb-field"><label>Bank IFSC</label><input id="cm-ifsc" value="${Core.esc(editId ? c.bank_ifsc : '')}" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>FY From</label><input id="cm-fyf" type="date" value="${editId ? c.fy_from : '2026-04-01'}" /></div>
          <div class="vb-field"><label>FY To</label><input id="cm-fyt" type="date" value="${editId ? c.fy_to : '2027-03-31'}" /></div>
        </div>
        <div class="vb-field" style="margin-top:6px;"><label>Invoice Terms &amp; Conditions</label><textarea id="cm-terms" rows="2">${Core.esc(editId ? c.terms : '1. Goods once sold will not be taken back.\n2. Interest @18% p.a. after due date.')}</textarea></div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="cm-save">💾 ${editId ? 'Update Company' : 'Create New Company'}</button>
          ${editId ? `<button class="vb-btn danger" id="cm-del-cur">🗑 Delete Company</button>` : ''}
        </div>
      </div>
    `;

    root.querySelector('#cm-gstin').addEventListener('input', e => {
      const g = e.target.value.toUpperCase().trim();
      if (g.length >= 2 && /^\d{2}/.test(g)) {
        const stSel = root.querySelector('#cm-state');
        if ([...stSel.options].some(o => o.value === g.slice(0, 2))) stSel.value = g.slice(0, 2);
      }
      if (g.length >= 12) root.querySelector('#cm-pan').value = g.slice(2, 12);
    });

    root.querySelector('#cm-fetch-gst').onclick = async () => {
      const r = await Core.fetchGstinDetails(root.querySelector('#cm-gstin').value, root.querySelector('#cm-gst-msg'));
      if (!r) return;
      if (r.state_code) root.querySelector('#cm-state').value = r.state_code;
      if (r.pan) root.querySelector('#cm-pan').value = r.pan;
      if (r.trade_name || r.legal_name) root.querySelector('#cm-name').value = r.trade_name || r.legal_name;
      if (r.address1) root.querySelector('#cm-add1').value = r.address1;
      if (r.city) root.querySelector('#cm-city').value = r.city;
      if (r.pincode) root.querySelector('#cm-pin').value = r.pincode;
    };

    window._cmEdit = id => { editId = id; render(); };
    window._cmUse = async id => { await Core.switchCompany(id); };
    window._cmDel = async id => {
      if (!Core.confirmDelete('Delete this company?')) return;
      try {
        await Core.api(`/api/companies/${id}`, { method: 'DELETE' });
        await Core.refreshBootstrap(APP.activeCompanyId === id ? undefined : APP.activeCompanyId);
        editId = APP.activeCompanyId;
        render();
        Core.toast('Company deleted.');
      } catch (e) { Core.toast(e.message, true); }
    };

    root.querySelector('#cm-new').onclick = () => { editId = null; render(); };
    root.querySelector('#cm-print').onclick = () => {
      Core.showPrintHtml('Companies List', `<div class="print-sheet"><h2 style="text-align:center;">REGISTERED COMPANIES</h2>
        <table class="print-table"><thead><tr><th>ID</th><th>Code</th><th>Company Name</th><th>GSTIN</th><th>City</th><th>Owner WA</th><th>F.Y.</th></tr></thead>
        <tbody>${APP.companies.map(x => `<tr><td>${x.id}</td><td>${Core.esc(x.code)}</td><td>${Core.esc(x.name)}</td><td>${Core.esc(x.gstin || '-')}</td><td>${Core.esc(x.city || '-')}</td><td>${Core.esc(x.owner_whatsapp || '-')}</td><td>${Core.fmtDate(x.fy_from)} - ${Core.fmtDate(x.fy_to)}</td></tr>`).join('')}</tbody></table></div>`);
    };
    if (root.querySelector('#cm-del-cur')) root.querySelector('#cm-del-cur').onclick = () => window._cmDel(editId);

    root.querySelector('#cm-save').onclick = async () => {
      const stSel = root.querySelector('#cm-state');
      const stName = stSel.options[stSel.selectedIndex].text.split(' - ')[1] || 'Gujarat';
      const payload = {
        code: root.querySelector('#cm-code').value.trim().toUpperCase(),
        name: Core.smartFormat(root.querySelector('#cm-name').value),
        slogan: Core.smartFormat(root.querySelector('#cm-slogan').value),
        gstin: root.querySelector('#cm-gstin').value.trim().toUpperCase(),
        state_code: stSel.value,
        state_name: stName,
        pan: root.querySelector('#cm-pan').value.trim().toUpperCase(),
        address1: Core.smartFormat(root.querySelector('#cm-add1').value),
        city: Core.smartFormat(root.querySelector('#cm-city').value),
        pincode: root.querySelector('#cm-pin').value.trim(),
        phone: root.querySelector('#cm-ph').value.trim(),
        owner_name: Core.smartFormat(root.querySelector('#cm-own-name').value),
        owner_whatsapp: root.querySelector('#cm-own-wa').value.trim(),
        bank_name: Core.smartFormat(root.querySelector('#cm-bnk').value),
        bank_ac_no: root.querySelector('#cm-ac').value.trim(),
        bank_ifsc: root.querySelector('#cm-ifsc').value.trim().toUpperCase(),
        fy_from: root.querySelector('#cm-fyf').value,
        fy_to: root.querySelector('#cm-fyt').value,
        terms: root.querySelector('#cm-terms').value
      };
      if (!payload.name) return Core.toast('Company Name is required!', true);
      try {
        if (editId) {
          await Core.api(`/api/companies/${editId}`, { method: 'PUT', body: payload });
          await Core.refreshBootstrap(APP.activeCompanyId);
          Core.toast('Company updated!');
        } else {
          const res = await Core.api('/api/companies', { method: 'POST', body: payload });
          await Core.refreshBootstrap(res.id);
          editId = res.id;
          Core.toast(`Company "${payload.name}" created & active!`);
        }
        render();
      } catch (e) { Core.toast(e.message, true); }
    };
  };
  render();
});

// IndexedDB helper for keeping a linked PC Folder handle across reloads (Chrome/Edge desktop)
const DbHandleStore = {
  open() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('IndexedDB not supported'));
      const req = indexedDB.open('newtech_erp_handles', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('handles');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  async save(handle) {
    const idb = await this.open();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('handles', 'readwrite');
      tx.objectStore('handles').put(handle, 'db_dir');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  async load() {
    try {
      const idb = await this.open();
      return await new Promise((resolve, reject) => {
        const tx = idb.transaction('handles', 'readonly');
        const req = tx.objectStore('handles').get('db_dir');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch { return null; }
  },
  async clear() {
    try {
      const idb = await this.open();
      return await new Promise((resolve) => {
        const tx = idb.transaction('handles', 'readwrite');
        tx.objectStore('handles').delete('db_dir');
        tx.oncomplete = () => resolve();
      });
    } catch {}
  }
};

async function fetchAuthBlob(url) {
  const headers = {};
  if (APP.authToken) headers.Authorization = `Bearer ${APP.authToken}`;
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(`Server returned HTTP ${resp.status} for ${url}`);
  return resp.blob();
}

async function writeFileToDir(dirHandle, filename, data) {
  const fh = await dirHandle.getFileHandle(filename, { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}

// Comprehensive Rich Settings (Database & MS Access Sync, Gemini AI Model, Menu Customization, UI/Window, GST/Reports/Print, WhatsApp, Slabs, Series)
MDI.register('settings', (root, setTitle) => {
  setTitle('Settings — Database, AI Model, Menus, Print & GST');
  let activeTab = 'db';
  let pickedDirHandle = null;
  let detectedFiles = [];
  let scanSource = '';
  let scanBanner = '';

  const DB_EXT_RE = /\.(accdb|mdb|db|sqlite|sqlite3)$/i;

  const scanDirHandle = async handle => {
    const found = [];
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind === 'file' && DB_EXT_RE.test(name)) {
        const f = await entry.getFile();
        found.push({
          name,
          ext: name.slice(name.lastIndexOf('.')).toLowerCase(),
          kind: /\.(accdb|mdb)$/i.test(name) ? 'MS_ACCESS' : 'SQLITE',
          size_bytes: f.size,
          modified_at: new Date(f.lastModified).toISOString()
        });
      }
    }
    found.sort((a, b) => a.name.localeCompare(b.name));
    return found;
  };

  const render = async () => {
    const s = APP.settings || {};
    let dbStatus = null;
    try { dbStatus = await Core.api('/api/db/status'); } catch {}
    if (!pickedDirHandle) {
      pickedDirHandle = await DbHandleStore.load();
    }
    const models = APP.allowedModels || ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    const tabBtn = (id, lbl) => `<button type="button" class="vb-btn ${activeTab === id ? 'primary' : ''}" data-stab="${id}">${lbl}</button>`;

    root.innerHTML = `
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;padding:4px;background:#dfe7f0;border:1px solid #9db2c8;">
        ${tabBtn('db', '🗄️ Database & Sync')}
        ${tabBtn('ai', '✨ Gemini AI Model')}
        ${tabBtn('menu', '📋 Menus & Modules')}
        ${tabBtn('ui', '🎨 Appearance & Windows')}
        ${tabBtn('gst', '🧾 GST, Print & Reports')}
        ${tabBtn('wa', '📱 WhatsApp & Series')}
      </div>

      <div id="stab-db" style="display:${activeTab === 'db' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">Database Engine, MS Access File Location &amp; Offline-First Online Sync</div>
          <div class="info-strip" style="margin-bottom:8px;">
            Active Live Server Storage: <b>${Core.esc(dbStatus?.engine_live || 'SQLite (Local Offline-First)')}</b>
            (${Core.fmtNum((dbStatus?.active_file_bytes || 0) / 1024, 1)} KB) |
            Linked DB: <b>${Core.esc(dbStatus?.linked_db_file || 'Default SQLite')}</b> |
            Last Sync: <b>${Core.esc(dbStatus?.last_sync_at || 'Not yet synced')}</b> |
            Pending Queue: <b>${Core.getOfflineQueue().length}</b>
            ${pickedDirHandle ? `<br><span style="color:#1b5e20;"><b>✔ Linked PC Folder:</b> ${Core.esc(pickedDirHandle.name)} (Direct write ready in Chrome/Edge)</span>` : ''}
          </div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>Database Engine Mode</label>
              <select id="st-db-mode">
                <option value="OFFLINE_FIRST" ${s.db_engine_mode === 'OFFLINE_FIRST' ? 'selected' : ''}>Offline-First + Auto Sync Online</option>
                <option value="SQLITE_LOCAL" ${s.db_engine_mode === 'SQLITE_LOCAL' ? 'selected' : ''}>SQLite Local Database</option>
                <option value="MS_ACCESS_BRIDGE" ${s.db_engine_mode === 'MS_ACCESS_BRIDGE' ? 'selected' : ''}>MS Access Desktop (.accdb/.mdb) Bridge</option>
              </select>
            </div>
            <div class="vb-field" style="grid-column:span 2;"><label>Computer Drive / Folder Location (e.g. D:\\NEWTECH\\Data)</label>
              <div class="field-with-add" style="gap:4px;">
                <input id="st-db-loc" data-nocap="1" value="${Core.esc(s.db_location || './data/newtech_gst.db')}" placeholder="e.g. D:\\NEWTECH\\Data or D:\\NEWTECH\\newtech_gst.accdb" />
                <button type="button" class="vb-btn primary" id="st-browse-dir" title="Pick a folder on your PC (Chrome/Edge desktop)">📁 Browse Folder</button>
                <button type="button" class="vb-btn" id="st-scan-loc" title="Check if database exists at this path">🔍 Check Path</button>
              </div>
            </div>
            <div class="vb-field"><label>Enable Background Sync</label>
              <select id="st-sync-en"><option value="1" ${s.sync_enabled !== '0' ? 'selected' : ''}>Yes (Sync when Online)</option><option value="0" ${s.sync_enabled === '0' ? 'selected' : ''}>Disabled</option></select>
            </div>
            <div class="vb-field" style="grid-column:span 2;"><label>Remote Online Sync Server URL (optional HTTPS)</label>
              <input id="st-sync-url" data-nocap="1" value="${Core.esc(s.sync_server_url || '')}" placeholder="https://your-server.example.com/api/sync" />
            </div>
            <div class="vb-field"><label>Auto-Sync Interval (Minutes)</label>
              <input id="st-sync-min" type="number" min="1" max="120" value="${Core.esc(s.sync_auto_minutes || '5')}" />
            </div>
          </div>

          <div id="st-scan-panel" style="margin-top:8px;padding:7px 9px;background:#eef5ff;border:1px solid #8ea8c6;display:${(scanBanner || detectedFiles.length) ? 'block' : 'none'};">
            <div style="font-weight:bold;color:#0d47a1;margin-bottom:4px;">${Core.esc(scanBanner || 'Folder scan results')}</div>
            ${detectedFiles.length ? `
              <table class="vb-table" style="margin-top:4px;">
                <thead><tr><th>Detected Database File</th><th>Type</th><th class="num">Size (KB)</th><th>Modified</th><th>Action</th></tr></thead>
                <tbody>
                  ${detectedFiles.map(f => `
                    <tr>
                      <td><b>${Core.esc(f.name)}</b></td>
                      <td>${f.kind === 'MS_ACCESS' ? '<span class="badge badge-green">MS Access</span>' : '<span class="badge">SQLite</span>'}</td>
                      <td class="num">${Core.fmtNum(f.size_bytes / 1024, 1)}</td>
                      <td>${Core.esc((f.modified_at || '').slice(0, 16).replace('T', ' '))}</td>
                      <td><button type="button" class="vb-btn primary" data-link-file="${Core.esc(f.name)}" style="padding:1px 8px;">✅ Select &amp; Link</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : `
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
                <span>Is folder me koi database file nahi mili. App ke live data ke saath <b>MS Access DB (.accdb/.mdb)</b> aur link kit yahin create karein:</span>
                <button type="button" class="vb-btn primary" id="st-create-link-now">➕ Create &amp; Link MS Access DB Here</button>
              </div>
            `}
          </div>

          <div class="vb-actions" style="margin-top:8px;flex-wrap:wrap;">
            <button class="vb-btn primary" id="st-create-btn">➕ Create / Link DB at Path</button>
            ${pickedDirHandle ? `<button class="vb-btn wa-btn" id="st-sync-dir">💾 Sync to Linked PC Folder</button>` : ''}
            ${pickedDirHandle ? `<button class="vb-btn" id="st-unlink-dir">Unlink Folder</button>` : ''}
            <button class="vb-btn primary" id="st-sync-now">🔄 Sync Now</button>
            <button class="vb-btn" id="st-bkp">💿 Backup Local DB</button>
            <button class="vb-btn xls-btn" id="st-dl-db">⬇ Download SQLite (.db)</button>
            <button class="vb-btn pdf-btn" id="st-dl-access">📊 Export MS Access XML</button>
            <button class="vb-btn" id="st-dl-vbs">🧰 Download Auto-Create Script (.vbs)</button>
            <button class="vb-btn" id="st-dl-bat">▶ Download Launcher (.bat)</button>
          </div>
          <div style="font-size:10px;color:#334;margin-top:5px;">
            <b>Kaise kaam karta hai:</b> Apne PC ke drive folder (jaise <code>D:\\NEWTECH\\Data</code>) ko <b>Browse Folder</b> (Chrome/Edge desktop par) ya path box se choose karein. Agar wahan <code>.accdb/.mdb/.db</code> pehle se hai to <b>Select &amp; Link</b> karein. Agar nahi hai to <b>Create &amp; Link MS Access DB</b> wahan <code>newtech_gst_data.xml</code> + <code>Create_Or_Link_MSAccess.vbs</code> + <code>.bat</code> bana dega — bas folder me <b>Create_Or_Link_MSAccess.bat</b> double-click karte hi native MS Access database (11 live tables ke saath) ban kar app se link ho jayega.
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="vb-frame">
            <div class="vb-frame-title">Live Table Record Counts</div>
            <table class="vb-table"><thead><tr><th>Table</th><th class="num">Records</th></tr></thead>
            <tbody>${Object.entries(dbStatus?.counts || {}).map(([k, v]) => `<tr><td>${k}</td><td class="num"><b>${v}</b></td></tr>`).join('')}</tbody></table>
          </div>
          <div class="vb-frame">
            <div class="vb-frame-title">Recent Sync Log</div>
            <table class="vb-table"><thead><tr><th>Time</th><th>Target</th><th>Status</th><th>Message</th></tr></thead>
            <tbody>${(dbStatus?.recent_syncs || []).map(l => `<tr><td>${Core.esc((l.synced_at || '').slice(11, 19))}</td><td>${Core.esc(l.entity)}</td><td>${Core.esc(l.status)}</td><td>${Core.esc(l.message)}</td></tr>`).join('') || '<tr><td colspan="4">No sync history yet.</td></tr>'}</tbody></table>
          </div>
        </div>
      </div>

      <div id="stab-ai" style="display:${activeTab === 'ai' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">Gemini AI Scanner &amp; GSTIN Web Lookup Model Selection</div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>Selected Gemini Model</label>
              <select id="st-ai-model">
                ${models.map(m => `<option value="${m}" ${(s.gemini_model || 'gemini-helium') === m ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
            <div class="vb-field"><label>Thinking / Accuracy Level</label>
              <select id="st-ai-think">
                ${['minimal', 'low', 'medium', 'high'].map(l => `<option value="${l}" ${(s.gemini_thinking_level || 'low') === l ? 'selected' : ''}>${l.toUpperCase()}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="info-strip" style="margin-top:8px;">
            <b>Tips:</b><br>
            • <b>gemini-helium</b> — Fast, balanced default for handwritten challans, bills &amp; GSTIN lookup.<br>
            • <b>gemini-3.5-flash-lite</b> — Ultra-fast lightweight scanning.<br>
            • <b>gemini-4-hydrogen</b> — Highest accuracy for dense multi-column tax invoices or unclear photos.<br>
            • Server-side API credentials are managed securely via environment secrets (never exposed in the UI).
          </div>
        </div>
      </div>

      <div id="stab-menu" style="display:${activeTab === 'menu' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">Customize Visible Menus &amp; Modules</div>
          <div class="vb-grid-form">
            ${[
              ['st-m-prod', 'menu_show_production', 'Show Production Menu (Taka/Worker/Beam)'],
              ['st-m-sales', 'menu_show_sales', 'Show Sales Menu (Challan/Bill/Return)'],
              ['st-m-pur', 'menu_show_purchase', 'Show Purchase Menu (Challan/Bill/Return)'],
              ['st-m-acc', 'menu_show_accounts', 'Show Accounts Menu (Bank/Cash/JV)'],
              ['st-m-rep', 'menu_show_reports', 'Show Reports Menu'],
              ['st-m-gst', 'menu_show_gst', 'Show GST Report Menu'],
              ['st-m-scan', 'menu_show_scanner', 'Show AI Scan Button (F8)']
            ].map(([id, key, lbl]) => `
              <div class="vb-field"><label>${lbl}</label>
                <select id="${id}"><option value="1" ${s[key] !== '0' ? 'selected' : ''}>Show</option><option value="0" ${s[key] === '0' ? 'selected' : ''}>Hide</option></select>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div id="stab-ui" style="display:${activeTab === 'ui' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">Appearance, Multi-Window &amp; Auto-Capitalization Settings</div>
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
            <div class="vb-field"><label>Font Family</label>
              <select id="st-ffam">
                ${['Tahoma, Arial, sans-serif', 'Segoe UI, Arial, sans-serif', 'Arial, Helvetica, sans-serif', 'Verdana, sans-serif', 'Calibri, sans-serif'].map(f => `<option value="${f}" ${s.font_family === f ? 'selected' : ''}>${f.split(',')[0]}</option>`).join('')}
              </select>
            </div>
            <div class="vb-field"><label>Font Size (px)</label><input id="st-font" type="number" min="11" max="16" value="${s.font_size || 12}" /></div>
            <div class="vb-field"><label>Table Density</label>
              <select id="st-dens"><option value="compact" ${s.table_density === 'compact' ? 'selected' : ''}>Compact (More Rows)</option><option value="normal" ${(s.table_density || 'normal') === 'normal' ? 'selected' : ''}>Normal</option><option value="spacious" ${s.table_density === 'spacious' ? 'selected' : ''}>Spacious</option></select>
            </div>
            <div class="vb-field"><label>Show Quick Toolbar</label>
              <select id="st-tb"><option value="1" ${s.show_toolbar !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.show_toolbar === '0' ? 'selected' : ''}>No</option></select>
            </div>
            <div class="vb-field"><label>Show Dashboard Chart</label>
              <select id="st-chart"><option value="1" ${s.show_dashboard_chart !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.show_dashboard_chart === '0' ? 'selected' : ''}>No</option></select>
            </div>
            <div class="vb-field"><label>Default Window Open Mode</label>
              <select id="st-winmode"><option value="CASCADE" ${(s.mdi_default_mode || 'CASCADE') === 'CASCADE' ? 'selected' : ''}>Resizable Window (Cascade)</option><option value="MAXIMIZED" ${s.mdi_default_mode === 'MAXIMIZED' ? 'selected' : ''}>Maximized Full Desktop</option></select>
            </div>
            <div class="vb-field"><label>Allow Multi-Instance Windows</label>
              <select id="st-multi"><option value="1" ${s.mdi_allow_multi_instance !== '0' ? 'selected' : ''}>Yes (Shift+Click opens copy)</option><option value="0" ${s.mdi_allow_multi_instance === '0' ? 'selected' : ''}>No (Single instance)</option></select>
            </div>
            <div class="vb-field"><label>Smart Auto-Capitalization</label>
              <select id="st-autocap">
                <option value="SMART_INDIAN" ${(s.auto_cap_mode || 'SMART_INDIAN') === 'SMART_INDIAN' ? 'selected' : ''}>Smart Indian (Pvt Ltd, GST, Title Case)</option>
                <option value="TITLE_CASE" ${s.auto_cap_mode === 'TITLE_CASE' ? 'selected' : ''}>Title Case (First Letter Capital)</option>
                <option value="UPPER_CASE" ${s.auto_cap_mode === 'UPPER_CASE' ? 'selected' : ''}>ALL CAPITAL</option>
                <option value="OFF" ${s.auto_cap_mode === 'OFF' ? 'selected' : ''}>Off (Keep As Typed)</option>
              </select>
            </div>
            <div class="vb-field"><label>Confirm Before Delete</label>
              <select id="st-cfmdel"><option value="1" ${s.confirm_before_delete !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.confirm_before_delete === '0' ? 'selected' : ''}>No</option></select>
            </div>
            <div class="vb-field"><label>Enable Table Column Sorting</label>
              <select id="st-sort"><option value="1" ${s.enable_table_sort !== '0' ? 'selected' : ''}>Yes (Click Header ▲▼)</option><option value="0" ${s.enable_table_sort === '0' ? 'selected' : ''}>Disabled</option></select>
            </div>
          </div>
        </div>
      </div>

      <div id="stab-gst" style="display:${activeTab === 'gst' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">GST Calculation, Report Defaults &amp; Print Formats</div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>Auto CGST+SGST vs IGST</label><select id="st-split"><option value="1" ${s.gst_auto_split !== '0' ? 'selected' : ''}>Enabled (By State Code)</option><option value="0" ${s.gst_auto_split === '0' ? 'selected' : ''}>Manual</option></select></div>
            <div class="vb-field"><label>Auto Round-Off Invoice</label><select id="st-round"><option value="1" ${s.gst_round_off !== '0' ? 'selected' : ''}>Yes (Nearest Rupee)</option><option value="0" ${s.gst_round_off === '0' ? 'selected' : ''}>No (Exact Paise)</option></select></div>
            <div class="vb-field"><label>Require HSN on Bills</label><select id="st-hsn"><option value="1" ${s.gst_enforce_hsn !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.gst_enforce_hsn === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Default GST %</label><input id="st-defgst" type="number" value="${s.gst_default_rate || 5}" /></div>
            <div class="vb-field"><label>Default Print Format</label><select id="st-pfmt"><option value="A4" ${s.default_print_format === 'A4' ? 'selected' : ''}>A4 Portrait</option><option value="A5" ${s.default_print_format === 'A5' ? 'selected' : ''}>A5 Compact</option><option value="LANDSCAPE" ${s.default_print_format === 'LANDSCAPE' ? 'selected' : ''}>Landscape Wide</option></select></div>
            <div class="vb-field"><label>Default Report Range</label><select id="st-rrng"><option value="FY" ${s.default_report_range === 'FY' ? 'selected' : ''}>Financial Year</option><option value="MONTH" ${s.default_report_range === 'MONTH' ? 'selected' : ''}>Current Month</option><option value="TODAY" ${s.default_report_range === 'TODAY' ? 'selected' : ''}>Today Only</option></select></div>
            <div class="vb-field"><label>Qty/Meters Decimals</label><input id="st-decq" type="number" min="0" max="4" value="${s.decimal_qty || 2}" /></div>
            <div class="vb-field"><label>Weight Decimals</label><input id="st-decw" type="number" min="0" max="4" value="${s.decimal_wt || 3}" /></div>
            <div class="vb-field"><label>Show Bank Details on PDF</label><select id="st-pbank"><option value="1" ${s.pdf_show_bank !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.pdf_show_bank === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Show HSN Summary on PDF</label><select id="st-phsn"><option value="1" ${s.pdf_show_hsn_summary !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.pdf_show_hsn_summary === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Challan Print: Show Rate</label><select id="st-chrt"><option value="1" ${s.challan_show_rate !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.challan_show_rate === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Challan Print: Show Lot</label><select id="st-chlot"><option value="1" ${s.challan_show_lot !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.challan_show_lot === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Reports: Auto-Load on Open</label><select id="st-rautol"><option value="1" ${s.report_autoload !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.report_autoload === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Reports: Show Company Col</label><select id="st-rcomp"><option value="1" ${s.report_show_company_col !== '0' ? 'selected' : ''}>Yes</option><option value="0" ${s.report_show_company_col === '0' ? 'selected' : ''}>No</option></select></div>
            <div class="vb-field"><label>Default Interest % p.a.</label><input id="st-int" type="number" value="${s.default_interest_pct || 18}" /></div>
          </div>
        </div>
      </div>

      <div id="stab-wa" style="display:${activeTab === 'wa' ? 'block' : 'none'};">
        <div class="vb-frame">
          <div class="vb-frame-title">WhatsApp Templates &amp; Default Owner Number</div>
          <div class="vb-grid-form">
            <div class="vb-field"><label>Country Code</label><input id="st-wacc" data-nocap="1" value="${Core.esc(s.wa_country_code || '91')}" /></div>
            <div class="vb-field"><label>Default Owner WhatsApp No</label><input id="st-waowner" data-nocap="1" value="${Core.esc(s.owner_whatsapp || '')}" placeholder="10-digit mobile" /></div>
            <div class="vb-field"><label>Bill Template</label><textarea id="st-wabill" rows="2">${Core.esc(s.wa_bill_template || '')}</textarea></div>
            <div class="vb-field"><label>Challan Template</label><textarea id="st-wach" rows="2">${Core.esc(s.wa_challan_template || '')}</textarea></div>
            <div class="vb-field"><label>Receipt Template</label><textarea id="st-warct" rows="2">${Core.esc(s.wa_receipt_template || '')}</textarea></div>
            <div class="vb-field"><label>Payment Template</label><textarea id="st-wapmt" rows="2">${Core.esc(s.wa_payment_template || '')}</textarea></div>
            <div class="vb-field"><label>Outstanding Template</label><textarea id="st-waos" rows="2">${Core.esc(s.wa_outstanding_template || '')}</textarea></div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="vb-frame">
            <div class="vb-frame-title">Custom GST Tax Slabs</div>
            <div style="display:flex;gap:4px;margin-bottom:6px;">
              <input id="sl-name" placeholder="Name (e.g. GST 3%)" style="flex:1;" data-nocap="1" />
              <input id="sl-rate" type="number" step="0.1" placeholder="%" style="width:65px;" />
              <button class="vb-btn primary" id="sl-add">+ Add</button>
            </div>
            <table class="vb-table"><thead><tr><th>Name</th><th class="num">Rate%</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th>Del</th></tr></thead>
              <tbody>${APP.gstSlabs.map(x => `<tr><td>${Core.esc(x.name)}</td><td class="num">${x.rate}%</td><td class="num">${x.cgst_rate}%</td><td class="num">${x.sgst_rate}%</td><td class="num">${x.igst_rate}%</td><td><button class="vb-btn danger" onclick="window._slDel(${x.id})">x</button></td></tr>`).join('')}</tbody>
            </table>
          </div>
          <div class="vb-frame">
            <div class="vb-frame-title">Book Series (${Core.esc(APP.company.name)})</div>
            <table class="vb-table"><thead><tr><th>Code</th><th>Module</th><th>Prefix</th><th>Next No</th><th>Save</th></tr></thead>
              <tbody>${APP.bookSeries.map(b => `<tr>
                <td><b>${b.book_code}</b></td><td>${b.module}</td>
                <td><input id="bk-pre-${b.book_code}" data-nocap="1" value="${Core.esc(b.prefix)}" style="width:70px;" /></td>
                <td><input id="bk-nxt-${b.book_code}" type="number" value="${b.next_no}" style="width:65px;" /></td>
                <td><button class="vb-btn" onclick="window._bkSave('${b.book_code}','${Core.esc(b.book_name)}','${b.module}','${Core.esc(b.suffix)}',${b.pad_length},${b.is_gst})">Save</button></td>
              </tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="vb-actions" style="margin-top:8px;padding:6px;background:#dfe7f0;border:1px solid #9db2c8;">
        <button class="vb-btn primary" id="st-save" style="padding:6px 18px;font-size:13px;">💾 Save All Settings &amp; Apply Immediately</button>
        <button class="vb-btn" id="st-refresh">🔄 Refresh Status</button>
      </div>
    `;

    root.querySelectorAll('[data-stab]').forEach(btn => {
      btn.onclick = () => {
        activeTab = btn.dataset.stab;
        render();
      };
    });

    root.querySelector('#st-save').onclick = async () => {
      try {
        await Core.api('/api/settings', {
          method: 'PUT',
          body: {
            db_engine_mode: root.querySelector('#st-db-mode').value,
            db_location: root.querySelector('#st-db-loc').value.trim(),
            sync_enabled: root.querySelector('#st-sync-en').value,
            sync_server_url: root.querySelector('#st-sync-url').value.trim(),
            sync_auto_minutes: root.querySelector('#st-sync-min').value,
            gemini_model: root.querySelector('#st-ai-model').value,
            gemini_thinking_level: root.querySelector('#st-ai-think').value,
            menu_show_production: root.querySelector('#st-m-prod').value,
            menu_show_sales: root.querySelector('#st-m-sales').value,
            menu_show_purchase: root.querySelector('#st-m-pur').value,
            menu_show_accounts: root.querySelector('#st-m-acc').value,
            menu_show_reports: root.querySelector('#st-m-rep').value,
            menu_show_gst: root.querySelector('#st-m-gst').value,
            menu_show_scanner: root.querySelector('#st-m-scan').value,
            theme_skin: root.querySelector('#st-skin').value,
            font_family: root.querySelector('#st-ffam').value,
            font_size: root.querySelector('#st-font').value,
            table_density: root.querySelector('#st-dens').value,
            show_toolbar: root.querySelector('#st-tb').value,
            show_dashboard_chart: root.querySelector('#st-chart').value,
            mdi_default_mode: root.querySelector('#st-winmode').value,
            mdi_allow_multi_instance: root.querySelector('#st-multi').value,
            auto_cap_mode: root.querySelector('#st-autocap').value,
            confirm_before_delete: root.querySelector('#st-cfmdel').value,
            enable_table_sort: root.querySelector('#st-sort').value,
            gst_auto_split: root.querySelector('#st-split').value,
            gst_round_off: root.querySelector('#st-round').value,
            gst_enforce_hsn: root.querySelector('#st-hsn').value,
            gst_default_rate: root.querySelector('#st-defgst').value,
            default_print_format: root.querySelector('#st-pfmt').value,
            default_report_range: root.querySelector('#st-rrng').value,
            decimal_qty: root.querySelector('#st-decq').value,
            decimal_wt: root.querySelector('#st-decw').value,
            pdf_show_bank: root.querySelector('#st-pbank').value,
            pdf_show_hsn_summary: root.querySelector('#st-phsn').value,
            challan_show_rate: root.querySelector('#st-chrt').value,
            challan_show_lot: root.querySelector('#st-chlot').value,
            report_autoload: root.querySelector('#st-rautol').value,
            report_show_company_col: root.querySelector('#st-rcomp').value,
            default_interest_pct: root.querySelector('#st-int').value,
            wa_country_code: root.querySelector('#st-wacc').value,
            owner_whatsapp: root.querySelector('#st-waowner').value.trim(),
            wa_bill_template: root.querySelector('#st-wabill').value,
            wa_challan_template: root.querySelector('#st-wach').value,
            wa_receipt_template: root.querySelector('#st-warct').value,
            wa_payment_template: root.querySelector('#st-wapmt').value,
            wa_outstanding_template: root.querySelector('#st-waos').value
          }
        });
        await Core.refreshBootstrap();
        Core.toast('All settings saved & applied!');
      } catch (e) { Core.toast(e.message, true); }
    };

    const writeKitToPickedDir = async (dirHandle, selectedFile = '') => {
      const perm = await dirHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') throw new Error('Folder write permission denied.');
      const [xmlBlob, vbsBlob, batBlob, sqlBlob, dbBlob] = await Promise.all([
        fetchAuthBlob('/api/db/export-access-xml'),
        fetchAuthBlob('/api/db/access-script?kind=vbs'),
        fetchAuthBlob('/api/db/access-script?kind=bat'),
        fetchAuthBlob('/api/db/access-script?kind=sql'),
        fetchAuthBlob('/api/db/download')
      ]);
      await writeFileToDir(dirHandle, 'newtech_gst_data.xml', xmlBlob);
      await writeFileToDir(dirHandle, 'Create_Or_Link_MSAccess.vbs', vbsBlob);
      await writeFileToDir(dirHandle, 'Create_Or_Link_MSAccess.bat', batBlob);
      await writeFileToDir(dirHandle, 'newtech_schema_access.sql', sqlBlob);
      if (!selectedFile) {
        await writeFileToDir(dirHandle, 'newtech_gst_snapshot.db', dbBlob);
      }
      const meta = {
        app: 'NEWTECH_GST_ERP',
        folder: dirHandle.name,
        linked_db: selectedFile || 'newtech_gst.accdb',
        updated_at: new Date().toISOString()
      };
      await writeFileToDir(dirHandle, 'db_link.json', JSON.stringify(meta, null, 2));
      return meta;
    };

    const doCreateOrLink = async (selectedFile = '') => {
      const locVal = root.querySelector('#st-db-loc').value.trim();
      if (!locVal) return Core.toast('Enter or browse a drive/folder path first.', true);
      try {
        if (pickedDirHandle && scanSource === 'PC_PICKER') {
          await writeKitToPickedDir(pickedDirHandle, selectedFile);
          const res = await Core.api('/api/db/create-or-link', {
            method: 'POST',
            body: { location: locVal, selected_file: selectedFile, client_picked: true, link_mode: 'PC_FOLDER' }
          });
          scanBanner = res.message;
          detectedFiles = await scanDirHandle(pickedDirHandle);
          await Core.refreshBootstrap();
          Core.toast(res.message);
          render();
          return;
        }
        const res = await Core.api('/api/db/create-or-link', {
          method: 'POST',
          body: { location: locVal, selected_file: selectedFile }
        });
        scanSource = 'SERVER';
        scanBanner = res.message;
        detectedFiles = res.detected_files || [];
        await Core.refreshBootstrap();
        Core.toast(res.message);
        render();
      } catch (e) {
        Core.toast(e.message, true);
      }
    };

    root.querySelector('#st-browse-dir').onclick = async () => {
      if (typeof window.showDirectoryPicker !== 'function') {
        scanBanner = 'Is browser/preview me direct Folder Picker blocked hai. Apna path box me likh kar "Check Path" dabayein, ya app ko Chrome/Edge me directly open karein (start-app.bat).';
        detectedFiles = [];
        render();
        return;
      }
      try {
        const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
        pickedDirHandle = handle;
        await DbHandleStore.save(handle);
        scanSource = 'PC_PICKER';
        detectedFiles = await scanDirHandle(handle);
        root.querySelector('#st-db-loc').value = handle.name;
        scanBanner = detectedFiles.length
          ? `PC Folder "${handle.name}" scanned: ${detectedFiles.length} existing database file(s) found — neeche se Select & Link karein.`
          : `PC Folder "${handle.name}" me koi database nahi mili. Neeche "Create & Link MS Access DB Here" dabakar yahin create karein.`;
        render();
      } catch (e) {
        if (e.name === 'AbortError') return;
        scanBanner = 'Preview frame me browser ne direct folder access roka hai. App ko Windows par Chrome/Edge (http://localhost:3000) me kholkar Browse Folder dabayein, ya neeche path daalkar Auto-Setup Kit download karein.';
        detectedFiles = [];
        render();
      }
    };

    root.querySelector('#st-scan-loc').onclick = async () => {
      const locVal = root.querySelector('#st-db-loc').value.trim();
      if (!locVal) return Core.toast('Enter a drive or folder path first.', true);
      try {
        const res = await Core.api('/api/db/scan-location', { method: 'POST', body: { location: locVal } });
        scanSource = 'SERVER';
        detectedFiles = res.detected_files || [];
        scanBanner = `${res.note} [${res.display_path}]`;
        render();
      } catch (e) { Core.toast(e.message, true); }
    };

    root.querySelectorAll('[data-link-file]').forEach(btn => {
      btn.onclick = () => doCreateOrLink(btn.dataset.linkFile);
    });
    if (root.querySelector('#st-create-link-now')) root.querySelector('#st-create-link-now').onclick = () => doCreateOrLink('');
    root.querySelector('#st-create-btn').onclick = () => doCreateOrLink('');

    if (root.querySelector('#st-sync-dir')) {
      root.querySelector('#st-sync-dir').onclick = async () => {
        try {
          await writeKitToPickedDir(pickedDirHandle, APP.settings.db_linked_file || '');
          Core.toast(`Synced latest app data into "${pickedDirHandle.name}"!`);
          render();
        } catch (e) { Core.toast(e.message, true); }
      };
    }
    if (root.querySelector('#st-unlink-dir')) {
      root.querySelector('#st-unlink-dir').onclick = async () => {
        pickedDirHandle = null;
        detectedFiles = [];
        scanBanner = '';
        await DbHandleStore.clear();
        Core.toast('PC folder unlinked.');
        render();
      };
    }

    root.querySelector('#st-refresh').onclick = render;
    root.querySelector('#st-sync-now').onclick = async () => { await Core.syncNow(false); render(); };
    root.querySelector('#st-bkp').onclick = async () => { await Core.backupDb(); render(); };
    root.querySelector('#st-dl-db').onclick = () => Core.downloadProtected('/api/db/download', 'newtech_gst.db').catch(e => Core.toast(e.message, true));
    root.querySelector('#st-dl-access').onclick = () => Core.downloadProtected('/api/db/export-access-xml', 'newtech_gst_data.xml').catch(e => Core.toast(e.message, true));
    root.querySelector('#st-dl-vbs').onclick = () => Core.downloadProtected('/api/db/access-script?kind=vbs', 'Create_Or_Link_MSAccess.vbs').catch(e => Core.toast(e.message, true));
    root.querySelector('#st-dl-bat').onclick = () => Core.downloadProtected('/api/db/access-script?kind=bat', 'Create_Or_Link_MSAccess.bat').catch(e => Core.toast(e.message, true));

    root.querySelector('#sl-add').onclick = async () => {
      const rate = Number(root.querySelector('#sl-rate').value);
      const name = root.querySelector('#sl-name').value.trim() || `GST ${rate}%`;
      if (isNaN(rate)) return;
      try {
        await Core.api('/api/gst-slabs', { method: 'POST', body: { name, rate } });
        await Core.refreshBootstrap();
        render();
      } catch (e) { Core.toast(e.message, true); }
    };
  };

  window._slDel = async id => {
    try { await Core.api(`/api/gst-slabs/${id}`, { method: 'DELETE' }); await Core.refreshBootstrap(); render(); }
    catch (e) { Core.toast(e.message, true); }
  };
  window._bkSave = async (book_code, book_name, module, suffix, pad_length, is_gst) => {
    try {
      await Core.api('/api/book-series', {
        method: 'POST',
        body: { company_id: APP.activeCompanyId, book_code, book_name, module, prefix: root.querySelector(`#bk-pre-${book_code}`).value, suffix, pad_length, next_no: Number(root.querySelector(`#bk-nxt-${book_code}`).value), is_gst }
      });
      await Core.refreshBootstrap();
      Core.toast(`Book ${book_code} updated!`);
    } catch (e) { Core.toast(e.message, true); }
  };

  render();
});
