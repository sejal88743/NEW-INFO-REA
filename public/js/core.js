window.APP = {
  company: {},
  settings: {},
  settingsList: [],
  states: [],
  gstSlabs: [],
  accountGroups: [],
  units: [],
  categories: [],
  bookSeries: [],
  brokers: [],
  khatas: [],
  karigars: [],
  banks: [],
  transports: [],
  parties: [],
  items: []
};

const Core = {
  async api(url, opts = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },

  async refreshBootstrap() {
    const boot = await this.api('/api/bootstrap');
    Object.assign(APP, boot);
    APP.parties = await this.api('/api/parties');
    APP.items = await this.api('/api/items');
    this.applySettings();
  },

  applySettings() {
    const s = APP.settings || {};
    document.body.setAttribute('data-skin', s.theme_skin || 'metallic');
    document.documentElement.style.setProperty('--font-size', (s.font_size || '12') + 'px');
    const tb = document.getElementById('mdi-toolbar');
    const showTb = s.show_toolbar !== '0';
    tb.style.display = showTb ? 'flex' : 'none';
    document.body.classList.toggle('no-toolbar', !showTb);

    const c = APP.company || {};
    document.getElementById('hdr-company-badge').textContent = `${c.name || 'NEWTECH'} | GSTIN: ${c.gstin || 'UNREGISTERED'}`;
    document.getElementById('wm-company').textContent = c.name || 'NEWTECH GST ERP';
    document.getElementById('sb-company').textContent = `Company: ${c.name || ''}`;
    document.getElementById('sb-gstin').textContent = `GSTIN: ${c.gstin || '-'} (${c.state_code || '24'})`;
    document.getElementById('sb-fy').textContent = `FY: ${(c.fy_from || '').slice(0, 4)}-${(c.fy_to || '').slice(2, 4)}`;
    document.getElementById('sb-skin').textContent = `Skin: ${(s.theme_skin || 'metallic').toUpperCase()}`;
  },

  today() {
    return new Date().toISOString().slice(0, 10);
  },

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

  validateGSTIN(g) {
    if (!g) return true;
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(g.toUpperCase());
  },

  showPrintHtml(title, html, waOpts = null) {
    document.getElementById('pdf-modal-title').textContent = title;
    document.getElementById('pdf-preview-body').innerHTML = html;
    document.getElementById('print-area').innerHTML = html;
    const waBtn = document.getElementById('pdf-modal-wa');
    if (waOpts) {
      waBtn.style.display = 'inline-block';
      waBtn.onclick = () => Core.sendWhatsApp(waOpts);
    } else {
      waBtn.style.display = 'none';
    }
    document.getElementById('pdf-modal').style.display = 'flex';
  },

  closePdfModal() {
    document.getElementById('pdf-modal').style.display = 'none';
  },

  exportCsv(filename, headers, rows) {
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  },

  async sendWhatsApp({ party_id, phone, doc_type, doc_no, message }) {
    if (!phone) {
      phone = prompt('Party ka WhatsApp/Mobile number daalein (10 digits):', '');
      if (!phone) return;
    }
    try {
      const r = await this.api('/api/whatsapp/send', {
        method: 'POST',
        body: { party_id, phone, doc_type, doc_no, message }
      });
      alert(`WhatsApp Desktop open ho raha hai (${r.phone}).\n\nTip: Agar PDF attach karna hai to pehle "Save PDF / Print" button se PDF save karke WhatsApp me drag/attach karein.`);
    } catch (e) {
      alert('WhatsApp Error: ' + e.message);
    }
  },

  async backupDb() {
    try {
      const r = await this.api('/api/backup', { method: 'POST' });
      alert(`Database Backup Saved!\nFile: ${r.file}\nPath: ${r.path}`);
    } catch (e) {
      alert('Backup failed: ' + e.message);
    }
  }
};

// Classic VB6 MDI Window Manager + Keyboard Shortcuts
const MDI = {
  windows: {},
  activeKey: null,
  zCounter: 100,
  offset: 0,
  handlers: {},

  register(name, fn) {
    this.handlers[name] = fn;
  },

  open(name, params = {}) {
    const key = params.doc_type ? `${name}_${params.doc_type}`
      : params.v_type ? `${name}_${params.v_type}`
      : params.kind ? `${name}_${params.kind}`
      : name;

    if (this.windows[key]) {
      this.focus(key);
      return;
    }

    const desktop = document.getElementById('mdi-desktop');
    const win = document.createElement('div');
    win.className = 'mdi-win maximized';
    win.id = `win_${key}`;
    const off = (this.offset++ % 6) * 24;
    win.style.left = `${20 + off}px`;
    win.style.top = `${15 + off}px`;
    win.style.width = '980px';
    win.style.height = '580px';

    win.innerHTML = `
      <div class="mdi-titlebar">
        <span class="mdi-title-text">Loading...</span>
        <div class="mdi-win-btns">
          <button title="Restore / Maximize" onclick="MDI.toggleMax('${key}')">🗖</button>
          <button title="Close" onclick="MDI.close('${key}')">✖</button>
        </div>
      </div>
      <div class="mdi-body"></div>
    `;

    win.addEventListener('mousedown', () => this.focus(key));
    this.makeDraggable(win);
    desktop.appendChild(win);

    const tab = document.createElement('div');
    tab.className = 'task-tab';
    tab.id = `tab_${key}`;
    tab.onclick = () => this.focus(key);
    document.getElementById('mdi-taskbar').appendChild(tab);

    this.windows[key] = { el: win, tab, titleEl: win.querySelector('.mdi-title-text'), bodyEl: win.querySelector('.mdi-body'), shortcuts: {} };
    this.focus(key);

    const setTitle = t => {
      this.windows[key].titleEl.textContent = t;
      this.windows[key].tab.textContent = t;
    };

    if (this.handlers[name]) {
      this.handlers[name](this.windows[key].bodyEl, setTitle, params, key);
    } else {
      this.windows[key].bodyEl.innerHTML = `<p>Module "${name}" not registered.</p>`;
    }
  },

  setShortcuts(key, map) {
    if (this.windows[key]) this.windows[key].shortcuts = map || {};
  },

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

  close(key) {
    const w = this.windows[key];
    if (!w) return;
    w.el.remove();
    w.tab.remove();
    delete this.windows[key];
    const remaining = Object.keys(this.windows);
    if (remaining.length) this.focus(remaining[remaining.length - 1]);
  },

  makeDraggable(win) {
    const bar = win.querySelector('.mdi-titlebar');
    let sx, sy, sl, st, dragging = false;
    bar.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON' || win.classList.contains('maximized')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      sl = win.offsetLeft; st = win.offsetTop;
    });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      win.style.left = Math.max(0, sl + e.clientX - sx) + 'px';
      win.style.top = Math.max(0, st + e.clientY - sy) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }
};

// Clock & Init
setInterval(() => {
  document.getElementById('sb-clock').textContent = new Date().toLocaleString('en-IN');
}, 1000);

window.addEventListener('DOMContentLoaded', async () => {
  await Core.refreshBootstrap();
});

// Global VB6 Keyboard Shortcuts & Enter-as-Tab navigation
document.addEventListener('keydown', e => {
  const modal = document.getElementById('pdf-modal');
  if (e.key === 'Escape' && modal.style.display === 'flex') {
    Core.closePdfModal();
    return;
  }
  const active = MDI.activeKey ? MDI.windows[MDI.activeKey] : null;
  if (!active) return;

  if (e.key === 'F2' && active.shortcuts.F2) { e.preventDefault(); active.shortcuts.F2(); return; }
  if ((e.key === 'F3' || (e.ctrlKey && e.key.toLowerCase() === 's')) && active.shortcuts.SAVE) { e.preventDefault(); active.shortcuts.SAVE(); return; }
  if (e.key === 'F4' && active.shortcuts.F4) { e.preventDefault(); active.shortcuts.F4(); return; }
  if (e.key === 'F5' && active.shortcuts.F5) { e.preventDefault(); active.shortcuts.F5(); return; }
  if (e.key === 'F6' && active.shortcuts.F6) { e.preventDefault(); active.shortcuts.F6(); return; }
  if (e.key === 'Escape') { e.preventDefault(); MDI.close(MDI.activeKey); return; }

  // Enter moves to next field (VB6 style) unless tagged with data-enter-add or textarea/button
  if (e.key === 'Enter' && !e.target.matches('textarea, button, [data-enter-add]')) {
    const fields = [...active.bodyEl.querySelectorAll('input:not([readonly]):not([disabled]), select:not([disabled])')];
    const idx = fields.indexOf(e.target);
    if (idx >= 0 && idx < fields.length - 1) {
      e.preventDefault();
      fields[idx + 1].focus();
      if (fields[idx + 1].select) fields[idx + 1].select();
    }
  }
});
