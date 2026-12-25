window.APP = {
  activeCompanyId: Number(localStorage.getItem('nt_company_id')) || 1,
  authToken: null, // In-memory only (never stored in localStorage/sessionStorage)
  user: null,
  company: {},
  companies: [],
  settings: {},
  settingsList: [],
  allowedModels: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  states: [],
  gstSlabs: [],
  accountGroups: [],
  units: [],
  categories: [],
  bookSeries: [],
  allBookSeries: [],
  brokers: [],
  khatas: [],
  karigars: [],
  banks: [],
  transports: [],
  parties: [],
  items: []
};

const OFFLINE_QUEUE_KEY = 'nt_offline_queue';

const Core = {
  getOfflineQueue() {
    try { return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]'); } catch { return []; }
  },
  setOfflineQueue(arr) {
    try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(arr || [])); } catch {}
    this.updateSyncBadge();
  },
  updateSyncBadge(overrideText, overrideColor) {
    const el = document.getElementById('sb-sync');
    if (!el) return;
    if (overrideText) {
      el.textContent = overrideText;
      if (overrideColor) el.style.color = overrideColor;
      return;
    }
    const qLen = this.getOfflineQueue().length;
    if (!navigator.onLine) {
      el.textContent = `🔴 Offline${qLen ? ` (${qLen} queued)` : ''}`;
      el.style.color = '#b71c1c';
    } else if (qLen > 0) {
      el.textContent = `🟡 Sync Pending (${qLen})`;
      el.style.color = '#e65100';
    } else {
      el.textContent = '🟢 Online | Synced';
      el.style.color = '#1b5e20';
    }
  },

  hasPerm(mod, act = 'view') {
    const u = APP.user;
    if (!u) return false;
    if (u.role === 'ADMIN') return true;
    const p = u.permissions || {};
    if (mod === 'user_mgmt' || mod === 'settings' || mod === 'scanner' || mod === 'whatsapp') {
      return Boolean(p[mod]);
    }
    const mp = p[mod];
    if (!mp) return false;
    if (typeof mp === 'boolean') return mp;
    return Boolean(mp[act]);
  },

  async api(url, opts = {}) {
    const method = String(opts.method || 'GET').toUpperCase();
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (APP.authToken) headers.Authorization = `Bearer ${APP.authToken}`;
    const bodyStr = opts.body ? JSON.stringify(opts.body) : undefined;

    try {
      const res = await fetch(url, { ...opts, method, headers, body: bodyStr });
      if (res.status === 401 && !url.startsWith('/api/auth/')) {
        APP.authToken = null;
        APP.user = null;
        this.showAuthOverlay({ needsSetup: false, message: 'Session expired. Please sign in again.' });
        throw new Error('Authentication required');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      return data;
    } catch (err) {
      const isNetErr = err instanceof TypeError || !navigator.onLine;
      const canQueue = isNetErr && ['POST', 'PUT', 'DELETE'].includes(method) && !url.startsWith('/api/auth/') && !url.startsWith('/api/sync/') && !url.startsWith('/api/scan') && !url.startsWith('/api/users');
      if (canQueue && !opts._noQueue) {
        const q = this.getOfflineQueue();
        q.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), url, method, body: opts.body || null, queued_at: new Date().toISOString() });
        this.setOfflineQueue(q);
        this.toast(`Offline mode: Saved to local sync queue (${q.length} pending). Will auto-sync online!`, false);
        return { ok: true, offlineQueued: true };
      }
      throw err;
    }
  },

  async downloadProtected(url, fallbackFilename) {
    const headers = {};
    if (APP.authToken) headers.Authorization = `Bearer ${APP.authToken}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const m = disp.match(/filename="([^"]+)"/i);
    const fname = m ? m[1] : fallbackFilename;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.toast(`Downloaded: ${fname}`);
  },

  async syncNow(silent = false) {
    if (!APP.authToken) return;
    if (!navigator.onLine) {
      this.updateSyncBadge();
      if (!silent) this.toast('Currently offline. Queued entries will sync when internet returns.', true);
      return;
    }
    const q = this.getOfflineQueue();
    this.updateSyncBadge('🔄 Syncing...', '#1565c0');
    const syncedOps = [];
    const remaining = [];
    for (const op of q) {
      try {
        await this.api(op.url, { method: op.method, body: op.body || undefined, _noQueue: true });
        syncedOps.push(op);
      } catch {
        remaining.push(op);
      }
    }
    this.setOfflineQueue(remaining);
    try {
      const r = await this.api('/api/sync/push', {
        method: 'POST',
        body: {
          sync_server_url: APP.settings?.sync_server_url || '',
          pending_ops: syncedOps
        }
      });
      this.updateSyncBadge();
      if (!silent) this.toast(r.message || 'Database synced!', !r.ok);
      return r;
    } catch (e) {
      this.updateSyncBadge();
      if (!silent) this.toast('Sync error: ' + e.message, true);
    }
  },

  // ================= AUTHENTICATION (LOGIN / FIRST-RUN SETUP) =================
  async checkAuth() {
    try {
      const st = await this.api('/api/auth/status');
      if (st.authenticated && st.user) {
        APP.user = st.user;
        document.getElementById('auth-overlay').style.display = 'none';
        await this.refreshBootstrap();
        this.syncNow(true);
      } else {
        this.showAuthOverlay(st);
      }
    } catch (e) {
      this.showAuthOverlay({ needsSetup: false, message: 'Server unreachable: ' + e.message });
    }
  },

  showAuthOverlay(status = {}) {
    const ov = document.getElementById('auth-overlay');
    const hdr = ov.querySelector('.auth-hdr');
    const body = document.getElementById('auth-body');
    ov.style.display = 'flex';

    if (status.needsSetup) {
      hdr.textContent = 'NEWTECH GST ERP — First-Time Admin Setup';
      body.innerHTML = `
        <div class="info-strip" style="margin:0;">Create the first <b>Administrator</b> login account. You can add more staff logins &amp; rights later in <b>Utility → Users &amp; Rights</b>.</div>
        <div class="vb-field"><label>Admin Full Name *</label><input id="au-name" value="Administrator" data-cap="name" /></div>
        <div class="vb-field"><label>Admin Username * (lowercase, no spaces)</label><input id="au-user" value="admin" autocomplete="username" data-nocap="1" /></div>
        <div class="vb-field"><label>Password * (min 4 chars)</label><input id="au-pass" type="password" autocomplete="new-password" data-nocap="1" /></div>
        <div class="vb-field"><label>Confirm Password *</label><input id="au-pass2" type="password" autocomplete="new-password" data-nocap="1" /></div>
        <div id="au-err" style="color:#b71c1c;font-weight:bold;font-size:11px;"></div>
        <button class="vb-btn primary" id="au-submit" style="padding:7px;font-size:13px;">🔐 Create Admin &amp; Start ERP</button>
      `;
      const doSetup = async () => {
        const err = body.querySelector('#au-err');
        const p1 = body.querySelector('#au-pass').value;
        const p2 = body.querySelector('#au-pass2').value;
        if (p1.length < 4) { err.textContent = 'Password must be at least 4 characters.'; return; }
        if (p1 !== p2) { err.textContent = 'Passwords do not match.'; return; }
        err.textContent = '';
        try {
          const r = await this.api('/api/auth/setup', {
            method: 'POST',
            body: {
              full_name: body.querySelector('#au-name').value.trim(),
              username: body.querySelector('#au-user').value.trim().toLowerCase(),
              password: p1
            }
          });
          APP.authToken = r.token;
          APP.user = r.user;
          ov.style.display = 'none';
          await this.refreshBootstrap();
          this.toast(`Welcome, ${r.user.full_name}! Admin account created.`);
        } catch (e) { err.textContent = e.message; }
      };
      body.querySelector('#au-submit').onclick = doSetup;
      body.querySelector('#au-pass2').onkeydown = e => { if (e.key === 'Enter') doSetup(); };
      body.querySelector('#au-pass').focus();
    } else {
      hdr.textContent = 'NEWTECH GST ERP — User Sign In';
      body.innerHTML = `
        ${status.message ? `<div class="info-strip" style="margin:0;color:#b71c1c;">${this.esc(status.message)}</div>` : ''}
        <div class="vb-field"><label>Username</label><input id="au-user" placeholder="e.g. admin" autocomplete="username" data-nocap="1" /></div>
        <div class="vb-field"><label>Password</label><input id="au-pass" type="password" placeholder="Enter password" autocomplete="current-password" data-nocap="1" /></div>
        <div id="au-err" style="color:#b71c1c;font-weight:bold;font-size:11px;"></div>
        <button class="vb-btn primary" id="au-submit" style="padding:7px;font-size:13px;">🔑 Sign In</button>
        ${status.envPasscodeActive ? '<div style="font-size:11px;color:#444;">Admin passcode mode is active for username <b>admin</b>.</div>' : ''}
      `;
      const doLogin = async () => {
        const err = body.querySelector('#au-err');
        err.textContent = '';
        try {
          const r = await this.api('/api/auth/login', {
            method: 'POST',
            body: {
              username: body.querySelector('#au-user').value.trim().toLowerCase(),
              password: body.querySelector('#au-pass').value
            }
          });
          APP.authToken = r.token;
          APP.user = r.user;
          ov.style.display = 'none';
          await this.refreshBootstrap();
          this.syncNow(true);
          this.toast(`Signed in as ${r.user.full_name} (${r.user.role})`);
        } catch (e) { err.textContent = e.message; }
      };
      body.querySelector('#au-submit').onclick = doLogin;
      body.querySelector('#au-pass').onkeydown = e => { if (e.key === 'Enter') doLogin(); };
      body.querySelector('#au-user').focus();
    }
  },

  async logout() {
    try { await this.api('/api/auth/logout', { method: 'POST', _noQueue: true }); } catch {}
    APP.authToken = null;
    APP.user = null;
    MDI.closeAll();
    const st = await fetch('/api/auth/status').then(r => r.json()).catch(() => ({ needsSetup: false }));
    this.showAuthOverlay({ ...st, message: 'Signed out cleanly.' });
  },

  openChangePassword() {
    if (!APP.user) return;
    const body = document.getElementById('pw-modal-body');
    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Logged in as: ${this.esc(APP.user.full_name)} (${this.esc(APP.user.username)} | ${this.esc(APP.user.role)})</div>
        <div class="vb-field" style="margin-bottom:6px;"><label>Current Password</label><input id="pw-old" type="password" data-nocap="1" /></div>
        <div class="vb-field" style="margin-bottom:6px;"><label>New Password (min 4 chars)</label><input id="pw-new" type="password" data-nocap="1" /></div>
        <div class="vb-field" style="margin-bottom:6px;"><label>Confirm New Password</label><input id="pw-new2" type="password" data-nocap="1" /></div>
        <div id="pw-err" style="color:#b71c1c;font-weight:bold;font-size:11px;margin-bottom:6px;"></div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="pw-save">💾 Update Password</button>
          <button class="vb-btn" onclick="Core.closeModal('pw-modal')">Cancel</button>
        </div>
      </div>
    `;
    body.querySelector('#pw-save').onclick = async () => {
      const oldP = body.querySelector('#pw-old').value;
      const n1 = body.querySelector('#pw-new').value;
      const n2 = body.querySelector('#pw-new2').value;
      const err = body.querySelector('#pw-err');
      if (n1.length < 4) { err.textContent = 'New password must be at least 4 characters.'; return; }
      if (n1 !== n2) { err.textContent = 'New passwords do not match.'; return; }
      try {
        await this.api('/api/auth/change-password', { method: 'POST', body: { old_password: oldP, new_password: n1 } });
        this.closeModal('pw-modal');
        this.toast('Password changed successfully!');
      } catch (e) { err.textContent = e.message; }
    };
    document.getElementById('pw-modal').style.display = 'flex';
  },

  async refreshBootstrap(companyId) {
    if (companyId) {
      APP.activeCompanyId = Number(companyId);
      localStorage.setItem('nt_company_id', String(APP.activeCompanyId));
    }
    const boot = await this.api(`/api/bootstrap?company_id=${APP.activeCompanyId}`);
    Object.assign(APP, boot);
    APP.activeCompanyId = APP.company.id;
    localStorage.setItem('nt_company_id', String(APP.activeCompanyId));
    APP.parties = await this.api('/api/parties');
    APP.items = await this.api('/api/items');
    this.applySettings();
    this.loadDashboard();
    this.updateSyncBadge();
  },

  applySettings() {
    const s = APP.settings || {};
    document.body.setAttribute('data-skin', s.theme_skin || 'metallic');
    document.body.setAttribute('data-density', s.table_density || 'normal');
    document.documentElement.style.setProperty('--font-size', (s.font_size || '12') + 'px');
    if (s.font_family) {
      document.body.style.fontFamily = s.font_family;
    }

    const tb = document.getElementById('mdi-toolbar');
    const showTb = s.show_toolbar !== '0';
    if (tb) tb.style.display = showTb ? 'flex' : 'none';
    document.body.classList.toggle('no-toolbar', !showTb);

    // Dashboard chart toggle
    const chartEl = document.getElementById('dash-chart');
    if (chartEl && chartEl.parentElement) {
      chartEl.parentElement.style.display = s.show_dashboard_chart === '0' ? 'none' : '';
    }

    // Menu customization & RBAC visibility
    const setShow = (el, vis) => { if (el) el.style.display = vis ? '' : 'none'; };
    document.querySelectorAll('[data-sub="production"]').forEach(el => setShow(el, s.menu_show_production !== '0' && this.hasPerm('production', 'view')));
    document.querySelectorAll('[data-sub="sales"]').forEach(el => setShow(el, s.menu_show_sales !== '0' && this.hasPerm('sales', 'view')));
    document.querySelectorAll('[data-sub="purchase"]').forEach(el => setShow(el, s.menu_show_purchase !== '0' && this.hasPerm('purchase', 'view')));
    document.querySelectorAll('[data-sub="accounts"]').forEach(el => setShow(el, s.menu_show_accounts !== '0' && this.hasPerm('accounts', 'view')));
    setShow(document.querySelector('.menu-item[data-menu="masters"]'), this.hasPerm('masters', 'view'));
    setShow(document.querySelector('.menu-item[data-menu="reports"]'), s.menu_show_reports !== '0' && this.hasPerm('reports', 'view'));
    setShow(document.querySelector('.menu-item[data-menu="gst"]'), s.menu_show_gst !== '0' && this.hasPerm('gst', 'view'));
    setShow(document.getElementById('dd-user-rights'), this.hasPerm('user_mgmt'));
    const scanBtn = tb?.querySelector('.scan-btn');
    if (scanBtn) scanBtn.style.display = (s.menu_show_scanner !== '0' && this.hasPerm('scanner')) ? '' : 'none';

    const userPill = document.getElementById('hdr-user-pill');
    if (userPill && APP.user) {
      userPill.textContent = `👤 ${APP.user.username} (${APP.user.role})`;
    }

    const c = APP.company || {};
    document.getElementById('hdr-company-badge').textContent = `${c.name || 'NEWTECH'} [${c.id || 1}] | ${c.gstin || 'NO GSTIN'}`;
    document.getElementById('sb-company').textContent = `Company: ${c.name || ''} [${c.id || 1}]`;
    document.getElementById('sb-gstin').textContent = `GSTIN: ${c.gstin || '-'} (${c.state_code || '24'})`;
    document.getElementById('sb-fy').textContent = `FY: ${(c.fy_from || '').slice(0, 4)}-${(c.fy_to || '').slice(2, 4)}`;
  },

  async loadDashboard() {
    if (!APP.authToken) return;
    try {
      const d = await this.api(`/api/dashboard?company_id=${APP.activeCompanyId}`);
      const c = APP.company || {};
      const nameEl = document.getElementById('dash-comp-name');
      if (!nameEl) return;
      nameEl.textContent = `${c.name || ''} (${c.code || ''})`;
      document.getElementById('dash-gstin-line').textContent = `GSTIN: ${c.gstin || 'UNREGISTERED'} | ${c.city || ''} | ${c.address1 || ''}`;
      document.getElementById('dash-fy-line').textContent = `F.Y.: ${this.fmtDate(c.fy_from)} to ${this.fmtDate(c.fy_to)}`;
      document.getElementById('dash-owner-line').textContent = `Owner WA: ${c.owner_whatsapp || APP.settings.owner_whatsapp || 'Not Set (Setup in Company/Settings)'}`;
      document.getElementById('dash-shared-badge').textContent = `Shared Taka Stock: ${d.takaStock.pcs} pcs (${this.fmtNum(d.takaStock.mtrs)} mtr)`;

      document.querySelector('#dash-tbl tbody').innerHTML = `
        <tr><td><b>Sales</b></td><td class="num">${d.sal.cnt}</td><td class="num">${d.sal.pcs}</td><td class="num">${this.fmtNum(d.sal.mtrs)}</td><td class="num">${this.fmtNum(d.sal.wt, 3)}</td><td class="num"><b>${this.fmtNum(d.sal.amt)}</b></td></tr>
        <tr><td><b>Purchase</b></td><td class="num">${d.pur.cnt}</td><td class="num">${d.pur.pcs}</td><td class="num">${this.fmtNum(d.pur.mtrs)}</td><td class="num">${this.fmtNum(d.pur.wt, 3)}</td><td class="num"><b>${this.fmtNum(d.pur.amt)}</b></td></tr>
        <tr><td><b>Bank/Cash Receipt</b></td><td class="num">${d.rct.cnt}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num"><b>${this.fmtNum(d.rct.amt)}</b></td></tr>
        <tr><td><b>Bank/Cash Payment</b></td><td class="num">${d.pmt.cnt}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num"><b>${this.fmtNum(d.pmt.amt)}</b></td></tr>
        <tr style="background:#e8f5e9;"><td><b>Shared Taka Production (In Stock)</b></td><td class="num">-</td><td class="num"><b>${d.takaStock.pcs}</b></td><td class="num"><b>${this.fmtNum(d.takaStock.mtrs)}</b></td><td class="num"><b>${this.fmtNum(d.takaStock.wt, 3)}</b></td><td class="num">ALL CO.</td></tr>
      `;

      const months = [['04','Apr'],['05','May'],['06','Jun'],['07','Jul'],['08','Aug'],['09','Sep'],['10','Oct'],['11','Nov'],['12','Dec'],['01','Jan'],['02','Feb'],['03','Mar']];
      const map = {};
      (d.monthly || []).forEach(x => { map[x.m] = x.amt; });
      const maxVal = Math.max(1000, ...months.map(([m]) => map[m] || 0));
      document.getElementById('dash-chart').innerHTML = months.map(([m, lbl]) => {
        const val = map[m] || 0;
        const h = Math.round((val / maxVal) * 130);
        return `<div class="chart-bar-wrap"><div class="chart-bar-val">${val > 0 ? (val / 1000).toFixed(0) + 'k' : ''}</div><div class="chart-bar" style="height:${h}px;" title="${lbl}: Rs. ${this.fmtNum(val)}"></div><div class="chart-bar-lbl">${lbl}</div></div>`;
      }).join('');
    } catch (e) { console.error('Dashboard error:', e); }
  },

  today() { return new Date().toISOString().slice(0, 10); },

  fmtDate(d) {
    if (!d) return '';
    const parts = String(d).slice(0, 10).split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : d;
  },

  fmtNum(n, dec = 2) {
    return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  },

  esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  confirmDelete(msg = 'Delete this record?') {
    if (APP.settings?.confirm_before_delete === '0') return true;
    return confirm(msg);
  },

  // Smart Indian Business Auto-Capitalization (respects Settings -> auto_cap_mode)
  smartFormat(raw) {
    const mode = APP.settings?.auto_cap_mode || 'SMART_INDIAN';
    const str = String(raw ?? '').replace(/\s+/g, ' ').trim();
    if (!str || mode === 'OFF') return str;
    if (mode === 'UPPER_CASE') return str.toUpperCase();
    const keepUpper = new Set(['LLP', 'PVT', 'LTD', 'GST', 'GSTIN', 'HSN', 'SAC', 'PAN', 'IFSC', 'NEFT', 'RTGS', 'UPI', 'CHQ', 'JV', 'FY', 'CR', 'DR', 'DB', 'NO', 'MTR', 'KGS', 'PCS', 'ID', 'MS', 'M/S', 'GIDC', 'SEZ', 'NR', 'OPP', 'B/H', 'S/O', 'W/O', 'HUF', 'CO', 'CO-OP', 'IND', 'MFG', 'RD', 'ST']);
    const keepLower = new Set(['of', 'and', 'the', 'to', 'for', 'in', 'on', 'at', 'by', 'with', 'near', 'opp', 'a', 'an']);
    return str.split(' ').map((word, idx) => {
      if (!word) return word;
      const clean = word.replace(/[.,()/:;-]/g, '').toUpperCase();
      if (mode === 'SMART_INDIAN' && keepUpper.has(clean)) {
        return word.toUpperCase();
      }
      if (mode === 'SMART_INDIAN' && idx > 0 && keepLower.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      // Title-case hyphenated/slashed parts like Co-Op or A/C
      return word.split(/([-/.])/).map(part => {
        if (/^[-/.]$/.test(part)) return part;
        if (mode === 'SMART_INDIAN' && keepUpper.has(part.toUpperCase())) return part.toUpperCase();
        return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
      }).join('');
    }).join(' ');
  },

  validateGSTIN(g) {
    if (!g) return true;
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(g.toUpperCase());
  },

  // GSTIN Auto-Fetch from server (PAN/State parse + public GST check / Gemini web lookup)
  async fetchGstinDetails(gstin, statusEl = null) {
    const g = String(gstin || '').trim().toUpperCase();
    if (!this.validateGSTIN(g) || g.length !== 15) {
      const msg = 'Enter a valid 15-character GSTIN first (e.g. 24AAACN1234A1Z5).';
      if (statusEl) { statusEl.textContent = msg; statusEl.style.color = '#b71c1c'; }
      this.toast(msg, true);
      return null;
    }
    if (statusEl) { statusEl.textContent = 'Fetching GSTIN details...'; statusEl.style.color = '#1565c0'; }
    try {
      const r = await this.api(`/api/gstin-lookup?gstin=${encodeURIComponent(g)}`);
      if (r.found) {
        if (statusEl) { statusEl.textContent = `✅ Fetched from ${r.source} (${r.status || 'Active'})`; statusEl.style.color = '#1b5e20'; }
        this.toast(`GSTIN details auto-filled from ${r.source}!`);
      } else {
        if (statusEl) { statusEl.textContent = `ℹ️ ${r.warning || 'State & PAN extracted from GSTIN.'}`; statusEl.style.color = '#e65100'; }
        this.toast('State & PAN filled from GSTIN. Check notice for live address lookup.');
      }
      return r;
    } catch (e) {
      if (statusEl) { statusEl.textContent = '❌ ' + e.message; statusEl.style.color = '#b71c1c'; }
      this.toast(e.message, true);
      return null;
    }
  },

  // ================= INLINE QUICK-CREATE MODALS (Broker, Party + Broker, Item + HSN) =================
  quickAddBroker(onCreated) {
    const body = document.getElementById('quick-modal-body');
    document.getElementById('quick-modal-title').textContent = '+ Quick Create Broker / Agent';
    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-grid-form">
          <div class="vb-field"><label>Broker Name *</label><input id="qb-name" data-cap="1" placeholder="e.g. Janak Bhai" /></div>
          <div class="vb-field"><label>Mobile / Phone</label><input id="qb-phone" data-nocap="1" placeholder="10-digit mobile" /></div>
          <div class="vb-field"><label>Commission %</label><input id="qb-comm" type="number" step="0.1" value="0" /></div>
          <div class="vb-field"><label>Address</label><input id="qb-addr" data-cap="1" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="qb-save">💾 Save &amp; Select Broker</button>
          <button class="vb-btn" onclick="Core.closeModal('quick-modal')">Cancel</button>
        </div>
      </div>
    `;
    document.getElementById('quick-modal').style.display = 'flex';
    body.querySelector('#qb-name').focus();
    body.querySelector('#qb-save').onclick = async () => {
      const name = this.smartFormat(body.querySelector('#qb-name').value);
      if (!name) return this.toast('Broker Name is required!', true);
      try {
        const res = await this.api('/api/brokers', {
          method: 'POST',
          body: {
            name,
            phone: body.querySelector('#qb-phone').value.trim(),
            commission_pct: Number(body.querySelector('#qb-comm').value || 0),
            address: this.smartFormat(body.querySelector('#qb-addr').value)
          }
        });
        await this.refreshBootstrap();
        const created = APP.brokers.find(b => b.id === res.id) || { id: res.id, name };
        this.closeModal('quick-modal');
        this.toast(`Broker "${created.name}" created!`);
        if (onCreated) onCreated(created);
      } catch (e) { this.toast(e.message, true); }
    };
  },

  quickAddParty(onCreated, defaultGroupId = 27) {
    const body = document.getElementById('quick-modal-body');
    document.getElementById('quick-modal-title').textContent = '+ Quick Create Party (with GSTIN Fetch & +Broker)';
    const groups = APP.accountGroups.map(g => `<option value="${g.id}" ${g.id === defaultGroupId ? 'selected' : ''}>${this.esc(g.name)}</option>`).join('');
    const states = APP.states.map(s => `<option value="${s.code}" ${s.code === '24' ? 'selected' : ''}>${s.code} - ${this.esc(s.name)}</option>`).join('');
    const renderBrokerOpts = (selId = '') => `<option value="">-- Direct --</option>` + APP.brokers.map(b => `<option value="${b.id}" ${Number(selId) === b.id ? 'selected' : ''}>${this.esc(b.name)}</option>`).join('');

    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-grid-form">
          <div class="vb-field" style="grid-column:span 2;"><label>GSTIN (15-Digit — Auto-Fetch Name &amp; Address)</label>
            <div class="field-with-add">
              <input id="qp-gstin" maxlength="15" placeholder="24AAAAA0000A1Z5" style="text-transform:uppercase" data-nocap="1" />
              <button type="button" class="vb-btn primary" id="qp-fetch-gst">🔍 Fetch GSTIN</button>
            </div>
            <div id="qp-gst-msg" style="font-size:10px;margin-top:2px;"></div>
          </div>
          <div class="vb-field"><label>Party Name *</label><input id="qp-name" data-cap="1" placeholder="e.g. Shree Ram Textiles" /></div>
          <div class="vb-field"><label>Account Group *</label><select id="qp-group">${groups}</select></div>
          <div class="vb-field"><label>State</label><select id="qp-state">${states}</select></div>
          <div class="vb-field"><label>PAN No.</label><input id="qp-pan" maxlength="10" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>Reg Type</label><select id="qp-reg"><option value="Regular">Regular (B2B)</option><option value="Unregistered">Unregistered (B2C)</option><option value="Composition">Composition</option><option value="SEZ">SEZ</option></select></div>
          <div class="vb-field"><label>Broker / Agent</label>
            <div class="field-with-add">
              <select id="qp-broker">${renderBrokerOpts()}</select>
              <button type="button" class="mini-add-btn" id="qp-add-broker" title="Add New Broker">+</button>
            </div>
          </div>
          <div class="vb-field"><label>Mobile / WhatsApp</label><input id="qp-mobile" data-nocap="1" placeholder="10-digit mobile" /></div>
          <div class="vb-field"><label>City</label><input id="qp-city" data-cap="1" value="${this.esc(APP.company.city || 'Surat')}" /></div>
          <div class="vb-field" style="grid-column:span 2;"><label>Address</label><input id="qp-addr" data-cap="1" /></div>
          <div class="vb-field"><label>Credit Days</label><input id="qp-crdays" type="number" value="0" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="qp-save">💾 Save &amp; Select Party</button>
          <button class="vb-btn" onclick="Core.closeModal('quick-modal')">Cancel</button>
        </div>
      </div>
    `;
    document.getElementById('quick-modal').style.display = 'flex';
    body.querySelector('#qp-gstin').focus();

    body.querySelector('#qp-gstin').addEventListener('input', e => {
      const g = e.target.value.toUpperCase().trim();
      if (g.length >= 2 && /^\d{2}/.test(g)) {
        const stSel = body.querySelector('#qp-state');
        if ([...stSel.options].some(o => o.value === g.slice(0, 2))) stSel.value = g.slice(0, 2);
      }
      if (g.length >= 12) body.querySelector('#qp-pan').value = g.slice(2, 12);
    });

    body.querySelector('#qp-fetch-gst').onclick = async () => {
      const r = await this.fetchGstinDetails(body.querySelector('#qp-gstin').value, body.querySelector('#qp-gst-msg'));
      if (!r) return;
      if (r.state_code) body.querySelector('#qp-state').value = r.state_code;
      if (r.pan) body.querySelector('#qp-pan').value = r.pan;
      if (r.registration_type) body.querySelector('#qp-reg').value = r.registration_type;
      if (r.trade_name || r.legal_name) body.querySelector('#qp-name').value = r.trade_name || r.legal_name;
      if (r.address1) body.querySelector('#qp-addr').value = r.address1;
      if (r.city) body.querySelector('#qp-city').value = r.city;
    };

    // Nested quick-add Broker from inside Party creation — inline bar preserves typed Party fields!
    const brBar = document.createElement('div');
    brBar.style.cssText = 'display:none;gap:4px;margin-top:4px;padding:4px;background:#e3f2fd;border:1px solid #90caf9;';
    brBar.innerHTML = `<input id="qp-nb-name" data-cap="1" placeholder="New Broker Name" style="flex:1;" /><button type="button" class="vb-btn primary" id="qp-nb-save">Save</button><button type="button" class="vb-btn" id="qp-nb-cancel">x</button>`;
    body.querySelector('#qp-broker').parentElement.after(brBar);

    body.querySelector('#qp-add-broker').onclick = () => {
      brBar.style.display = brBar.style.display === 'flex' ? 'none' : 'flex';
      if (brBar.style.display === 'flex') brBar.querySelector('#qp-nb-name').focus();
    };
    brBar.querySelector('#qp-nb-cancel').onclick = () => { brBar.style.display = 'none'; };
    brBar.querySelector('#qp-nb-save').onclick = async () => {
      const cleanName = this.smartFormat(brBar.querySelector('#qp-nb-name').value);
      if (!cleanName) return this.toast('Enter Broker Name!', true);
      try {
        const res = await this.api('/api/brokers', { method: 'POST', body: { name: cleanName } });
        await this.refreshBootstrap();
        body.querySelector('#qp-broker').innerHTML = renderBrokerOpts(res.id);
        brBar.querySelector('#qp-nb-name').value = '';
        brBar.style.display = 'none';
        this.toast(`Broker "${cleanName}" created & selected!`);
      } catch (e) { this.toast(e.message, true); }
    };

    body.querySelector('#qp-save').onclick = async () => {
      const gstin = body.querySelector('#qp-gstin').value.trim().toUpperCase();
      if (gstin && !this.validateGSTIN(gstin)) return this.toast('Invalid 15-digit GSTIN format!', true);
      const name = this.smartFormat(body.querySelector('#qp-name').value);
      if (!name) return this.toast('Party Name is required!', true);
      const mob = body.querySelector('#qp-mobile').value.trim();
      try {
        const res = await this.api('/api/parties', {
          method: 'POST',
          body: {
            name,
            group_id: Number(body.querySelector('#qp-group').value),
            gstin,
            registration_type: body.querySelector('#qp-reg').value,
            state_code: body.querySelector('#qp-state').value,
            pan: body.querySelector('#qp-pan').value.trim().toUpperCase(),
            mobile: mob,
            whatsapp_no: mob,
            address1: this.smartFormat(body.querySelector('#qp-addr').value),
            city: this.smartFormat(body.querySelector('#qp-city').value),
            broker_id: body.querySelector('#qp-broker').value || null,
            credit_days: Number(body.querySelector('#qp-crdays').value || 0)
          }
        });
        await this.refreshBootstrap();
        const created = APP.parties.find(p => p.id === res.id) || { id: res.id, name };
        this.closeModal('quick-modal');
        this.toast(`Party "${created.name}" created & selected!`);
        if (onCreated) onCreated(created);
      } catch (e) { this.toast(e.message, true); }
    };
  },

  quickAddItem(onCreated) {
    const body = document.getElementById('quick-modal-body');
    document.getElementById('quick-modal-title').textContent = '+ Quick Create Item / Quality (with HSN & GST)';
    const units = APP.units.map(u => `<option value="${u.id}">${this.esc(u.name)}</option>`).join('');
    const cats = APP.categories.map(c => `<option value="${c.id}">${this.esc(c.name)}</option>`).join('');
    const defGst = Number(APP.settings.gst_default_rate || 5);
    const slabs = APP.gstSlabs.map(s => `<option value="${s.rate}" ${s.rate === defGst ? 'selected' : ''}>${s.rate}% (${this.esc(s.name)})</option>`).join('');

    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-grid-form">
          <div class="vb-field"><label>Item Name / Quality *</label><input id="qi-name" data-cap="1" placeholder="e.g. D Fiyona 8.500" /></div>
          <div class="vb-field"><label>Item Code (auto if blank)</label><input id="qi-code" style="text-transform:uppercase" data-nocap="1" /></div>
          <div class="vb-field"><label>HSN / SAC Code *</label><input id="qi-hsn" maxlength="8" placeholder="e.g. 5407" data-nocap="1" /></div>
          <div class="vb-field"><label>GST Rate % *</label><select id="qi-gst">${slabs}</select></div>
          <div class="vb-field"><label>Unit</label><select id="qi-unit">${units}</select></div>
          <div class="vb-field"><label>Category</label><select id="qi-cat">${cats}</select></div>
          <div class="vb-field"><label>Sale Rate</label><input id="qi-srate" type="number" step="0.01" value="0" /></div>
          <div class="vb-field"><label>Purchase Rate</label><input id="qi-prate" type="number" step="0.01" value="0" /></div>
        </div>
        <div class="vb-actions">
          <button class="vb-btn primary" id="qi-save">💾 Save &amp; Use Item</button>
          <button class="vb-btn" onclick="Core.closeModal('quick-modal')">Cancel</button>
        </div>
      </div>
    `;
    document.getElementById('quick-modal').style.display = 'flex';
    body.querySelector('#qi-name').focus();
    body.querySelector('#qi-save').onclick = async () => {
      const name = this.smartFormat(body.querySelector('#qi-name').value);
      if (!name) return this.toast('Item Name is required!', true);
      const code = (body.querySelector('#qi-code').value.trim() || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) + '-' + String(Date.now()).slice(-3)).toUpperCase();
      try {
        const res = await this.api('/api/items', {
          method: 'POST',
          body: {
            code,
            name,
            hsn_code: body.querySelector('#qi-hsn').value.trim(),
            gst_rate: Number(body.querySelector('#qi-gst').value || 5),
            unit_id: Number(body.querySelector('#qi-unit').value || 1),
            category_id: Number(body.querySelector('#qi-cat').value || 1),
            sale_rate: Number(body.querySelector('#qi-srate').value || 0),
            purchase_rate: Number(body.querySelector('#qi-prate').value || 0)
          }
        });
        await this.refreshBootstrap();
        const created = APP.items.find(i => i.id === res.id) || { id: res.id, name, hsn_code: body.querySelector('#qi-hsn').value.trim() };
        this.closeModal('quick-modal');
        this.toast(`Item "${created.name}" [HSN: ${created.hsn_code || '-'}] created!`);
        if (onCreated) onCreated(created);
      } catch (e) { this.toast(e.message, true); }
    };
  },

  closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  },

  // Real Multi-Company Switcher Modal (F9)
  openCompanySwitcher() {
    const body = document.getElementById('company-modal-body');
    body.innerHTML = `
      <div style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;">
        <b>Select Active Company (Accounting/Bills separate, Production shared):</b>
        <button class="vb-btn primary" onclick="Core.closeModal('company-modal');MDI.open('company');">+ Add / Manage Companies</button>
      </div>
      <div class="vb-table-wrap" style="max-height:300px;">
        <table class="vb-table">
          <thead><tr><th>ID</th><th>Code</th><th>Company Name</th><th>GSTIN</th><th>F.Y.</th><th>Action</th></tr></thead>
          <tbody>
            ${APP.companies.map(c => `
              <tr style="${c.id === APP.activeCompanyId ? 'background:#fff9c4;font-weight:bold;' : ''}">
                <td>${c.id}</td>
                <td>${this.esc(c.code)}</td>
                <td>${this.esc(c.name)} ${c.id === APP.activeCompanyId ? '<span class="badge badge-green">ACTIVE</span>' : ''}</td>
                <td>${this.esc(c.gstin || '-')}</td>
                <td>${this.fmtDate(c.fy_from)} - ${this.fmtDate(c.fy_to)}</td>
                <td><button class="vb-btn ${c.id === APP.activeCompanyId ? '' : 'primary'}" onclick="Core.switchCompany(${c.id})">${c.id === APP.activeCompanyId ? 'Selected' : 'Switch'}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById('company-modal').style.display = 'flex';
  },

  async switchCompany(id) {
    await this.refreshBootstrap(id);
    this.closeModal('company-modal');
    Object.keys(MDI.windows).forEach(k => MDI.close(k));
    this.toast(`Switched to ${APP.company.name} [${APP.company.id}]`);
  },

  toast(msg, isErr = false) {
    let t = document.getElementById('erp-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'erp-toast';
      t.style.cssText = 'position:fixed;bottom:34px;right:16px;padding:8px 16px;font-weight:bold;z-index:99999;border:2px outset #fff;box-shadow:2px 3px 8px rgba(0,0,0,0.4);font-size:12px;';
      document.body.appendChild(t);
    }
    t.style.background = isErr ? '#b71c1c' : '#1b5e20';
    t.style.color = '#fff';
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.style.display = 'none'; }, 3200);
  },

  // Reusable Multi-Company Checkbox Filter Bar for ALL Reports
  renderCompanyFilterBar(container, onChange) {
    const html = `
      <div class="comp-filter-bar">
        <b>Companies:</b>
        ${APP.companies.map(c => `
          <label><input type="checkbox" class="cf-chk" value="${c.id}" ${c.id === APP.activeCompanyId ? 'checked' : ''} /> ${this.esc(c.name)}</label>
        `).join('')}
        <button type="button" class="vb-btn cf-all" style="padding:1px 7px;font-size:10px;">Select All</button>
        <button type="button" class="vb-btn cf-cur" style="padding:1px 7px;font-size:10px;">Active Only</button>
      </div>
    `;
    container.innerHTML = html;
    const getSelected = () => {
      const ids = [...container.querySelectorAll('.cf-chk:checked')].map(x => x.value);
      return ids.length ? ids.join(',') : String(APP.activeCompanyId);
    };
    container.querySelectorAll('.cf-chk').forEach(ch => { ch.onchange = () => onChange && onChange(getSelected()); });
    container.querySelector('.cf-all').onclick = () => {
      container.querySelectorAll('.cf-chk').forEach(ch => ch.checked = true);
      onChange && onChange(getSelected());
    };
    container.querySelector('.cf-cur').onclick = () => {
      container.querySelectorAll('.cf-chk').forEach(ch => ch.checked = Number(ch.value) === APP.activeCompanyId);
      onChange && onChange(getSelected());
    };
    return getSelected;
  },

  showPrintHtml(title, html, waOpts = null, extra = {}) {
    document.getElementById('pdf-modal-title').textContent = title;
    document.getElementById('pdf-preview-body').innerHTML = html;
    document.getElementById('print-area').innerHTML = html;

    const fmtSel = document.getElementById('pdf-format-sel');
    if (extra.formats && extra.formats.length) {
      fmtSel.style.display = 'inline-block';
      fmtSel.innerHTML = extra.formats.map(f => `<option value="${f.value}">${this.esc(f.label)}</option>`).join('');
      fmtSel.value = extra.selectedFormat || extra.formats[0].value;
      fmtSel.onchange = () => {
        const newHtml = extra.onFormat(fmtSel.value);
        document.getElementById('pdf-preview-body').innerHTML = newHtml;
        document.getElementById('print-area').innerHTML = newHtml;
      };
    } else {
      fmtSel.style.display = 'none';
      fmtSel.onchange = null;
    }

    const xlsBtn = document.getElementById('pdf-modal-xls');
    if (extra.onXls) { xlsBtn.style.display = 'inline-block'; xlsBtn.onclick = extra.onXls; }
    else xlsBtn.style.display = 'none';

    const waP = document.getElementById('pdf-modal-wa-party');
    const waO = document.getElementById('pdf-modal-wa-owner');
    if (waOpts) {
      waP.style.display = 'inline-block';
      waO.style.display = 'inline-block';
      waP.onclick = () => Core.openWhatsAppModal({ ...waOpts, recipient_type: 'PARTY' });
      waO.onclick = () => Core.openWhatsAppModal({ ...waOpts, recipient_type: 'OWNER' });
    } else {
      waP.style.display = 'none';
      waO.style.display = 'inline-block';
      waO.onclick = () => Core.openWhatsAppModal({ doc_type: 'REPORT', doc_no: title, message: `*${title}* - ${APP.company.name}\nReport generated on ${Core.fmtDate(Core.today())}.`, recipient_type: 'OWNER' });
    }
    document.getElementById('pdf-modal').style.display = 'flex';
  },

  closePdfModal() { document.getElementById('pdf-modal').style.display = 'none'; },

  exportExcel(filename, title, headers, rows, totals = null) {
    const safeName = filename.endsWith('.xls') ? filename : `${filename}.xls`;
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"><style>
        table{border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;}
        th{background:#0a246a;color:#fff;font-weight:bold;border:1px solid #000;padding:5px;}
        td{border:1px solid #666;padding:4px;}
        .num{text-align:right;mso-number-format:"0.00";}
        .tot{background:#fffde7;font-weight:bold;}
      </style></head>
      <body>
        <h3>${this.esc(title || APP.company.name)}</h3>
        <div>Exported: ${this.fmtDate(this.today())} | Active Company: ${this.esc(APP.company.name)}</div>
        <table>
          <thead><tr>${headers.map(h => `<th>${this.esc(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => `<tr>${r.map(v => typeof v === 'number' ? `<td class="num">${v.toFixed(2)}</td>` : `<td>${this.esc(v ?? '')}</td>`).join('')}</tr>`).join('')}
            ${totals ? `<tr class="tot">${totals.map(v => typeof v === 'number' ? `<td class="num">${v.toFixed(2)}</td>` : `<td>${this.esc(v ?? '')}</td>`).join('')}</tr>` : ''}
          </tbody>
        </table>
      </body></html>
    `;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = safeName;
    a.click();
    this.toast(`Excel exported: ${safeName}`);
  },

  exportCsv(filename, headers, rows) {
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  },

  openWhatsAppModal({ party_id, phone, recipient_type = 'PARTY', doc_type = 'DOC', doc_no = '', message = '' }) {
    const ownerNo = APP.company.owner_whatsapp || APP.settings.owner_whatsapp || '';
    const body = document.getElementById('wa-modal-body');
    const initialNo = recipient_type === 'OWNER' ? ownerNo : (phone || '');
    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Select Recipient</div>
        <div style="display:flex;gap:14px;margin-bottom:8px;">
          <label style="font-weight:bold;cursor:pointer;"><input type="radio" name="wa-rec" value="PARTY" ${recipient_type === 'PARTY' ? 'checked' : ''} /> Party Mobile</label>
          <label style="font-weight:bold;cursor:pointer;"><input type="radio" name="wa-rec" value="OWNER" ${recipient_type === 'OWNER' ? 'checked' : ''} /> Owner WhatsApp</label>
        </div>
        <div class="vb-field" style="margin-bottom:6px;">
          <label>WhatsApp Number (10-digit or with country code)</label>
          <input id="wa-phone-inp" data-nocap="1" value="${this.esc(initialNo)}" placeholder="e.g. 9825012345" />
        </div>
        <div class="vb-field">
          <label>Message Preview</label>
          <textarea id="wa-msg-inp" data-nocap="1" rows="5">${this.esc(message)}</textarea>
        </div>
        <div class="info-strip" style="margin-top:6px;">💡 Tip: Save PDF via "PDF / Print" button first to attach in WhatsApp chat!</div>
        <div class="vb-actions" style="margin-top:8px;">
          <button class="vb-btn wa-btn" id="wa-go-btn">📲 Send &amp; Open WhatsApp</button>
          <button class="vb-btn" id="wa-copy-btn">📋 Copy Message</button>
          <a id="wa-direct-link" href="#" target="_blank" rel="noopener" class="vb-btn primary" style="display:none;text-decoration:none;">Open WhatsApp Link ↗</a>
        </div>
      </div>
    `;
    const phoneInp = body.querySelector('#wa-phone-inp');
    const msgInp = body.querySelector('#wa-msg-inp');
    body.querySelectorAll('input[name="wa-rec"]').forEach(rd => {
      rd.onchange = () => { phoneInp.value = rd.value === 'OWNER' ? ownerNo : (phone || ''); };
    });
    body.querySelector('#wa-copy-btn').onclick = () => {
      navigator.clipboard?.writeText(msgInp.value);
      this.toast('Message copied!');
    };
    body.querySelector('#wa-go-btn').onclick = async () => {
      const recType = body.querySelector('input[name="wa-rec"]:checked').value;
      try {
        const r = await this.api('/api/whatsapp/send', {
          method: 'POST',
          body: { company_id: APP.activeCompanyId, party_id, recipient_type: recType, phone: phoneInp.value.trim(), doc_type, doc_no, message: msgInp.value }
        });
        const a = body.querySelector('#wa-direct-link');
        a.href = r.waWebUrl;
        a.style.display = 'inline-block';
        this.toast(`WhatsApp ready for ${r.recipientType}: ${r.phone}`);
        a.click();
      } catch (e) { this.toast(e.message, true); }
    };
    document.getElementById('wa-modal').style.display = 'flex';
  },

  sendWhatsApp(opts) { this.openWhatsAppModal(opts); },

  openShortcutsHelp() {
    document.getElementById('keys-modal-body').innerHTML = `
      <table class="vb-table">
        <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
        <tbody>
          <tr><td><b>Enter</b></td><td>Move to Next Field (VB6 keyboard-fast entry)</td></tr>
          <tr><td><b>Shift + Click Menu</b></td><td>Open Duplicate Window Side-by-Side</td></tr>
          <tr><td><b>F2</b></td><td>New / Clear Entry</td></tr>
          <tr><td><b>Ctrl+S / F3</b></td><td>Save Active Entry (F3 on Challan = Pick Shared Takas)</td></tr>
          <tr><td><b>F4</b></td><td>Find / Load / Refresh Report</td></tr>
          <tr><td><b>F5</b></td><td>Print / PDF Preview (with Multiple Formats)</td></tr>
          <tr><td><b>F6</b></td><td>Send on WhatsApp (Party / Owner)</td></tr>
          <tr><td><b>F7</b></td><td>Export Excel (.xls)</td></tr>
          <tr><td><b>F8</b></td><td>📷 AI Image SCAN Entry</td></tr>
          <tr><td><b>F9</b></td><td>🏢 Switch / Change Company</td></tr>
          <tr><td><b>Esc</b></td><td>Close Active Modal / Window</td></tr>
          <tr><td><b>Alt+C / Alt+S / Alt+P</b></td><td>Sales Challan / Sales Bill / Purchase Bill</td></tr>
          <tr><td><b>Alt+R / Alt+Y</b></td><td>Bank Receipt / Bank Payment</td></tr>
          <tr><td><b>Alt+T / Alt+W</b></td><td>Taka Production / Worker Shift Production</td></tr>
          <tr><td><b>Alt+L / Alt+O / Alt+G</b></td><td>Ledger / Outstanding / GST Reports</td></tr>
        </tbody>
      </table>
    `;
    document.getElementById('keys-modal').style.display = 'flex';
  },

  async backupDb() {
    try {
      const r = await this.api('/api/backup', { method: 'POST' });
      this.toast(`Backup saved: ${r.file}`);
    } catch (e) {
      this.toast('Backup failed: ' + e.message, true);
    }
  },

  // Universal Table Column Sorting (Ascending ▲ / Descending ▼ on EVERY table header)
  initTableSorting() {
    document.addEventListener('click', e => {
      if (APP.settings?.enable_table_sort === '0') return;
      const th = e.target.closest('table.vb-table thead th');
      if (!th) return;
      const label = th.textContent.trim().toLowerCase();
      if (!label || /^(action|actions|del|edit|pick|pdf|whatsapp|save|print)$/.test(label) || th.querySelector('input[type="checkbox"]')) return;
      const table = th.closest('table');
      const tbody = table?.querySelector('tbody');
      if (!tbody) return;
      // Skip editable entry item grids
      if (tbody.querySelector('input:not([type="checkbox"]), select')) return;

      const allThs = [...th.parentElement.children];
      const colIdx = allThs.indexOf(th);
      if (colIdx < 0) return;

      const isAsc = !th.classList.contains('sort-asc');
      allThs.forEach(x => x.classList.remove('sort-asc', 'sort-desc'));
      th.classList.add('sortable', isAsc ? 'sort-asc' : 'sort-desc');

      const rows = [...tbody.querySelectorAll('tr')];
      const pinned = [];
      const sortable = [];
      rows.forEach(r => {
        const txt = (r.textContent || '').trim().toUpperCase();
        if (txt.startsWith('TOTAL') || txt.startsWith('OPENING BALANCE') || r.classList.contains('tot-row')) pinned.push(r);
        else sortable.push(r);
      });

      const parseVal = cell => {
        const raw = (cell?.textContent || '').replace(/[₹,Rs.\s]/g, '').replace(/(DB|CR)$/i, '').trim();
        // Indian date DD/MM/YYYY
        const dm = (cell?.textContent || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        if (dm) return { type: 'num', v: Number(`${dm[3]}${dm[2]}${dm[1]}`) };
        if (raw && /^-?\d+(\.\d+)?%?$/.test(raw)) return { type: 'num', v: parseFloat(raw) };
        return { type: 'str', v: (cell?.textContent || '').trim().toLowerCase() };
      };

      sortable.sort((ra, rb) => {
        const a = parseVal(ra.children[colIdx]);
        const b = parseVal(rb.children[colIdx]);
        let cmp = 0;
        if (a.type === 'num' && b.type === 'num') cmp = a.v - b.v;
        else cmp = String(a.v).localeCompare(String(b.v), 'en', { numeric: true });
        return isAsc ? cmp : -cmp;
      });

      const frag = document.createDocumentFragment();
      sortable.forEach(r => frag.appendChild(r));
      pinned.forEach(r => frag.appendChild(r));
      tbody.appendChild(frag);
    });
  }
};

// Classic VB6 Multi-Window MDI Manager (Draggable, Mouse-Resizable, Multi-Instance, Cascade/Tile)
const MDI = {
  windows: {},
  activeKey: null,
  zCounter: 100,
  offset: 0,
  instanceSeq: 1,
  handlers: {},
  lastShiftKey: false,

  register(name, fn) { this.handlers[name] = fn; },

  open(name, params = {}) {
    const allowMulti = APP.settings?.mdi_allow_multi_instance !== '0';
    let key = params.doc_type ? `${name}_${params.doc_type}`
      : params.ch_type ? `${name}_${params.ch_type}`
      : params.v_type ? `${name}_${params.v_type}`
      : params.kind ? `${name}_${params.kind}`
      : name;

    const wantNewInstance = allowMulti && (params.newInstance || this.lastShiftKey);
    if (this.windows[key] && !wantNewInstance) {
      this.focus(key);
      if (params.prefill && this.windows[key].applyPrefill) {
        this.windows[key].applyPrefill(params.prefill);
      }
      return key;
    }
    if (this.windows[key] && wantNewInstance) {
      key = `${key}_${++this.instanceSeq}`;
    }

    const desktop = document.getElementById('mdi-desktop');
    const dw = desktop.clientWidth || 1200;
    const dh = desktop.clientHeight || 680;
    const win = document.createElement('div');
    const startMax = APP.settings?.mdi_default_mode === 'MAXIMIZED';
    win.className = startMax ? 'mdi-win maximized' : 'mdi-win';
    win.id = `win_${key}`;

    const off = (this.offset++ % 7) * 26;
    const w = Math.min(Math.max(760, Math.round(dw * 0.84)), dw - 24);
    const h = Math.min(Math.max(460, Math.round(dh * 0.84)), dh - 24);
    win.style.left = `${Math.min(12 + off, Math.max(0, dw - w - 6))}px`;
    win.style.top = `${Math.min(10 + off, Math.max(0, dh - h - 6))}px`;
    win.style.width = `${w}px`;
    win.style.height = `${h}px`;

    win.innerHTML = `
      <div class="mdi-titlebar">
        <span class="mdi-title-text">Loading...</span>
        <div class="mdi-win-btns">
          <button title="Restore / Maximize" onclick="MDI.toggleMax('${key}')">🗖</button>
          <button title="Close (Esc)" onclick="MDI.close('${key}')">✖</button>
        </div>
      </div>
      <div class="mdi-body"></div>
      <div class="mdi-resize-e"></div>
      <div class="mdi-resize-s"></div>
      <div class="mdi-resize-se"></div>
    `;

    win.addEventListener('mousedown', () => this.focus(key));
    this.makeDraggableAndResizable(win, key);
    desktop.appendChild(win);

    const tab = document.createElement('div');
    tab.className = 'task-tab';
    tab.id = `tab_${key}`;
    tab.onclick = () => this.focus(key);
    document.getElementById('mdi-taskbar').appendChild(tab);

    this.windows[key] = { el: win, tab, titleEl: win.querySelector('.mdi-title-text'), bodyEl: win.querySelector('.mdi-body'), shortcuts: {} };
    this.focus(key);

    const setTitle = t => {
      if (!this.windows[key]) return;
      this.windows[key].titleEl.textContent = t;
      this.windows[key].tab.textContent = t;
    };

    if (this.handlers[name]) {
      this.handlers[name](this.windows[key].bodyEl, setTitle, params, key);
    } else {
      this.windows[key].bodyEl.innerHTML = `<p>Module "${name}" not registered.</p>`;
    }
    return key;
  },

  setShortcuts(key, map) { if (this.windows[key]) this.windows[key].shortcuts = map || {}; },
  setPrefillHandler(key, fn) { if (this.windows[key]) this.windows[key].applyPrefill = fn; },

  focus(key) {
    this.activeKey = key;
    Object.entries(this.windows).forEach(([k, w]) => {
      const isAct = k === key;
      w.el.classList.toggle('active', isAct);
      w.tab.classList.toggle('active', isAct);
      if (isAct) {
        w.el.style.zIndex = ++this.zCounter;
        w.el.style.display = 'flex';
      }
    });
  },

  toggleMax(key) {
    const w = this.windows[key];
    if (w) w.el.classList.toggle('maximized');
  },

  maxActive() {
    if (this.activeKey) this.windows[this.activeKey]?.el.classList.add('maximized');
  },

  cascade() {
    const desktop = document.getElementById('mdi-desktop');
    const dw = desktop.clientWidth || 1200;
    const dh = desktop.clientHeight || 680;
    Object.values(this.windows).forEach((w, i) => {
      w.el.classList.remove('maximized');
      const off = (i % 8) * 28;
      w.el.style.left = `${10 + off}px`;
      w.el.style.top = `${10 + off}px`;
      w.el.style.width = `${Math.max(540, dw - 180)}px`;
      w.el.style.height = `${Math.max(380, dh - 120)}px`;
      w.el.style.zIndex = ++this.zCounter;
    });
  },

  tileHorizontal() {
    const list = Object.values(this.windows);
    if (!list.length) return;
    const desktop = document.getElementById('mdi-desktop');
    const dw = desktop.clientWidth || 1200;
    const dh = desktop.clientHeight || 680;
    const cols = Math.min(2, list.length);
    const rows = Math.ceil(list.length / cols);
    const cw = Math.floor(dw / cols);
    const ch = Math.floor(dh / rows);
    list.forEach((w, i) => {
      w.el.classList.remove('maximized');
      w.el.style.left = `${(i % cols) * cw}px`;
      w.el.style.top = `${Math.floor(i / cols) * ch}px`;
      w.el.style.width = `${cw - 2}px`;
      w.el.style.height = `${ch - 2}px`;
    });
  },

  tileGrid() {
    const list = Object.values(this.windows);
    if (!list.length) return;
    const desktop = document.getElementById('mdi-desktop');
    const dw = desktop.clientWidth || 1200;
    const dh = desktop.clientHeight || 680;
    const cols = Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const cw = Math.floor(dw / cols);
    const ch = Math.floor(dh / rows);
    list.forEach((w, i) => {
      w.el.classList.remove('maximized');
      w.el.style.left = `${(i % cols) * cw}px`;
      w.el.style.top = `${Math.floor(i / cols) * ch}px`;
      w.el.style.width = `${cw - 2}px`;
      w.el.style.height = `${ch - 2}px`;
    });
  },

  closeAll() {
    Object.keys(this.windows).forEach(k => this.close(k));
  },

  close(key) {
    const w = this.windows[key];
    if (!w) return;
    w.el.remove();
    w.tab.remove();
    delete this.windows[key];
    const remaining = Object.keys(this.windows);
    if (remaining.length) this.focus(remaining[remaining.length - 1]);
  },

  makeDraggableAndResizable(win, key) {
    const bar = win.querySelector('.mdi-titlebar');
    bar.addEventListener('dblclick', e => {
      if (e.target.tagName !== 'BUTTON') this.toggleMax(key);
    });

    let mode = null, sx = 0, sy = 0, sl = 0, st = 0, sw = 0, sh = 0;
    const start = (m, e) => {
      if (win.classList.contains('maximized')) return;
      e.preventDefault();
      mode = m;
      sx = e.clientX; sy = e.clientY;
      sl = win.offsetLeft; st = win.offsetTop;
      sw = win.offsetWidth; sh = win.offsetHeight;
    };

    bar.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON' || win.classList.contains('maximized')) return;
      start('move', e);
    });
    win.querySelector('.mdi-resize-e').addEventListener('mousedown', e => start('re', e));
    win.querySelector('.mdi-resize-s').addEventListener('mousedown', e => start('rs', e));
    win.querySelector('.mdi-resize-se').addEventListener('mousedown', e => start('rse', e));

    window.addEventListener('mousemove', e => {
      if (!mode) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (mode === 'move') {
        win.style.left = Math.max(0, sl + dx) + 'px';
        win.style.top = Math.max(0, st + dy) + 'px';
      } else {
        if (mode === 're' || mode === 'rse') win.style.width = Math.max(360, sw + dx) + 'px';
        if (mode === 'rs' || mode === 'rse') win.style.height = Math.max(220, sh + dy) + 'px';
      }
    });
    window.addEventListener('mouseup', () => { mode = null; });
  }
};

// Track Shift key for multi-instance opening on menu clicks
document.addEventListener('mousedown', e => { MDI.lastShiftKey = e.shiftKey; }, true);

// Auto-capitalization on blur for text inputs (skips passwords, emails, numbers, URLs, codes, usernames)
document.addEventListener('focusout', e => {
  const el = e.target;
  if (!el || !el.matches('input[type="text"], input:not([type])')) return;
  if (el.readOnly || el.disabled || el.dataset.nocap === '1') return;
  if (el.style.textTransform === 'uppercase') return;
  const idCls = `${el.id || ''} ${el.className || ''}`.toLowerCase();
  if (/(email|pass|user|gstin|pan|ifsc|url|search|phone|mobile|wa|pin|code|hsn|no|chq|lr|bill|lot|taka|loom|beam|sync|loc)/.test(idCls) && el.dataset.cap !== '1') return;
  const formatted = Core.smartFormat(el.value);
  if (formatted && formatted !== el.value) el.value = formatted;
});

// Online/Offline auto-sync listeners
window.addEventListener('online', () => { Core.updateSyncBadge(); Core.syncNow(false); });
window.addEventListener('offline', () => { Core.updateSyncBadge(); Core.toast('You are offline. Changes will queue locally and auto-sync when online!', true); });

// Clock & Init
setInterval(() => {
  const el = document.getElementById('sb-clock');
  if (el) el.textContent = new Date().toLocaleString('en-IN');
}, 1000);

window.addEventListener('DOMContentLoaded', async () => {
  Core.initTableSorting();
  Core.updateSyncBadge();
  await Core.checkAuth();
});

// Global VB6 Keyboard Shortcuts + Enter-as-Tab navigation
document.addEventListener('keydown', e => {
  const ov = document.getElementById('auth-overlay');
  if (ov && ov.style.display === 'flex') return; // Lock shortcuts while on Login screen

  const modals = ['pw-modal', 'quick-modal', 'scan-modal', 'wa-modal', 'company-modal', 'keys-modal', 'pdf-modal'];
  if (e.key === 'Escape') {
    for (const id of modals) {
      const m = document.getElementById(id);
      if (m && m.style.display === 'flex') { m.style.display = 'none'; e.preventDefault(); return; }
    }
  }

  if (e.key === 'F8') { e.preventDefault(); Scanner.open(); return; }
  if (e.key === 'F9') { e.preventDefault(); Core.openCompanySwitcher(); return; }
  if (e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'c') { e.preventDefault(); MDI.open('challan', { ch_type: 'SAL' }); return; }
    if (k === 's') { e.preventDefault(); MDI.open('invoice', { doc_type: 'SAL' }); return; }
    if (k === 'p') { e.preventDefault(); MDI.open('invoice', { doc_type: 'PUR' }); return; }
    if (k === 'r') { e.preventDefault(); MDI.open('voucher', { v_type: 'BNKRCT' }); return; }
    if (k === 'y') { e.preventDefault(); MDI.open('voucher', { v_type: 'BNKPMT' }); return; }
    if (k === 't') { e.preventDefault(); MDI.open('taka_prod'); return; }
    if (k === 'w') { e.preventDefault(); MDI.open('worker_prod'); return; }
    if (k === 'l') { e.preventDefault(); MDI.open('party_ledger'); return; }
    if (k === 'o') { e.preventDefault(); MDI.open('outstanding'); return; }
    if (k === 'g') { e.preventDefault(); MDI.open('gst_reports', { kind: 'gstr1' }); return; }
    if (k === 'k') { e.preventDefault(); Core.openShortcutsHelp(); return; }
  }

  const active = MDI.activeKey ? MDI.windows[MDI.activeKey] : null;
  if (!active) return;

  if (e.key === 'F2' && active.shortcuts.F2) { e.preventDefault(); active.shortcuts.F2(); return; }
  if (e.ctrlKey && e.key.toLowerCase() === 's' && active.shortcuts.SAVE) { e.preventDefault(); active.shortcuts.SAVE(); return; }
  if (e.key === 'F3' && active.shortcuts.F3) { e.preventDefault(); active.shortcuts.F3(); return; }
  if (e.key === 'F4' && active.shortcuts.F4) { e.preventDefault(); active.shortcuts.F4(); return; }
  if (e.key === 'F5' && active.shortcuts.F5) { e.preventDefault(); active.shortcuts.F5(); return; }
  if (e.key === 'F6' && active.shortcuts.F6) { e.preventDefault(); active.shortcuts.F6(); return; }
  if (e.key === 'F7' && active.shortcuts.F7) { e.preventDefault(); active.shortcuts.F7(); return; }
  if (e.key === 'Escape') { e.preventDefault(); MDI.close(MDI.activeKey); return; }

  if (e.key === 'Enter' && !e.target.matches('textarea, button, a, [data-enter-add]')) {
    const fields = [...active.bodyEl.querySelectorAll('input:not([readonly]):not([disabled]), select:not([disabled])')];
    const idx = fields.indexOf(e.target);
    if (idx >= 0 && idx < fields.length - 1) {
      e.preventDefault();
      fields[idx + 1].focus();
      if (fields[idx + 1].select) fields[idx + 1].select();
    }
  }
});
