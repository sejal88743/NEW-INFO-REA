// Admin-Only Users & Granular Role Rights Management
MDI.register('user_rights', (root, setTitle) => {
  setTitle('Users & User-Wise Rights (RBAC Admin)');
  let editId = null;
  let users = [];

  const MODS = [
    ['masters', 'Masters (Party/Item/Broker)'],
    ['production', 'Production (Taka/Worker)'],
    ['sales', 'Sales (Challan/Bill)'],
    ['purchase', 'Purchase (Challan/Bill)'],
    ['accounts', 'Accounts (Bank/Cash/JV)'],
    ['reports', 'General Reports'],
    ['gst', 'GST Reports (GSTR-1/2/3B/9)']
  ];
  const ACTS = ['view', 'add', 'edit', 'delete', 'print', 'export'];

  const PRESETS = {
    ADMIN: {
      masters: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      production: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      sales: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      purchase: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      accounts: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      reports: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      gst: { view: true, add: true, edit: true, delete: true, print: true, export: true },
      settings: true, user_mgmt: true, scanner: true, whatsapp: true
    },
    ACCOUNTANT: {
      masters: { view: true, add: true, edit: true, delete: false, print: true, export: true },
      production: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      sales: { view: true, add: true, edit: true, delete: false, print: true, export: true },
      purchase: { view: true, add: true, edit: true, delete: false, print: true, export: true },
      accounts: { view: true, add: true, edit: true, delete: false, print: true, export: true },
      reports: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      gst: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      settings: false, user_mgmt: false, scanner: true, whatsapp: true
    },
    OPERATOR: {
      masters: { view: true, add: true, edit: false, delete: false, print: false, export: false },
      production: { view: true, add: true, edit: true, delete: false, print: true, export: false },
      sales: { view: true, add: true, edit: false, delete: false, print: true, export: false },
      purchase: { view: true, add: true, edit: false, delete: false, print: true, export: false },
      accounts: { view: true, add: true, edit: false, delete: false, print: false, export: false },
      reports: { view: true, add: false, edit: false, delete: false, print: true, export: false },
      gst: { view: false, add: false, edit: false, delete: false, print: false, export: false },
      settings: false, user_mgmt: false, scanner: true, whatsapp: true
    },
    VIEWER: {
      masters: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      production: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      sales: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      purchase: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      accounts: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      reports: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      gst: { view: true, add: false, edit: false, delete: false, print: true, export: true },
      settings: false, user_mgmt: false, scanner: false, whatsapp: false
    }
  };

  let curPerms = JSON.parse(JSON.stringify(PRESETS.OPERATOR));

  const render = async () => {
    try {
      users = await Core.api('/api/users');
    } catch (e) {
      root.innerHTML = `<div class="vb-frame"><div class="info-strip" style="color:#b71c1c;">Access Denied: ${Core.esc(e.message)}</div></div>`;
      return;
    }

    const editing = users.find(u => u.id === editId);
    if (editing && editing.permissions) {
      curPerms = JSON.parse(JSON.stringify(editing.permissions));
    }

    root.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">
          <span>All Users (${users.length})</span>
          <button class="vb-btn primary" id="ur-new">+ Add New User</button>
        </div>
        <div class="vb-table-wrap" style="max-height:160px;">
          <table class="vb-table">
            <thead><tr><th>ID</th><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead>
            <tbody>
              ${users.map(u => `
                <tr style="${u.id === editId ? 'background:#fff9c4;' : ''}">
                  <td>${u.id}</td>
                  <td><b>${Core.esc(u.username)}</b></td>
                  <td>${Core.esc(u.full_name)}</td>
                  <td><span class="badge ${u.role === 'ADMIN' ? 'badge-red' : 'badge-blue'}">${Core.esc(u.role)}</span></td>
                  <td>${u.is_active ? '<span class="badge badge-green">ACTIVE</span>' : '<span class="badge badge-red">BLOCKED</span>'}</td>
                  <td>${Core.esc(u.last_login_at || 'Never')}</td>
                  <td>
                    <button class="vb-btn" onclick="window._urEdit(${u.id})">Edit</button>
                    <button class="vb-btn danger" onclick="window._urDel(${u.id})">Del</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">${editId ? `Edit User Rights: ${Core.esc(editing?.username)}` : 'Create New User Account'}</div>
        <div class="vb-grid-form">
          <div class="vb-field"><label>Username * (unique, lowercase)</label><input id="ur-uname" data-nocap="1" ${editId ? 'readonly' : ''} value="${Core.esc(editing?.username || '')}" placeholder="e.g. ramesh" /></div>
          <div class="vb-field"><label>Full Name *</label><input id="ur-fname" data-cap="1" value="${Core.esc(editing?.full_name || '')}" placeholder="e.g. Ramesh Patel" /></div>
          <div class="vb-field"><label>${editId ? 'New Password (blank = keep)' : 'Password * (min 4)'}</label><input id="ur-pass" type="password" data-nocap="1" /></div>
          <div class="vb-field"><label>Role Preset</label>
            <select id="ur-role">
              ${['ADMIN', 'ACCOUNTANT', 'OPERATOR', 'VIEWER', 'CUSTOM'].map(r => `<option value="${r}" ${(editing?.role || 'OPERATOR') === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>
          <div class="vb-field"><label>Account Status</label>
            <select id="ur-active"><option value="1" ${editing?.is_active !== 0 ? 'selected' : ''}>Active (Allow Login)</option><option value="0" ${editing?.is_active === 0 ? 'selected' : ''}>Blocked (Deny Login)</option></select>
          </div>
        </div>

        <div style="margin-top:8px;">
          <b>Module-Wise Permissions Matrix:</b>
          <div class="vb-table-wrap" style="margin-top:4px;">
            <table class="vb-table" id="ur-perm-tbl">
              <thead><tr><th>Module</th>${ACTS.map(a => `<th style="text-align:center;">${a.toUpperCase()}</th>`).join('')}</tr></thead>
              <tbody>
                ${MODS.map(([m, lbl]) => `
                  <tr>
                    <td><b>${lbl}</b></td>
                    ${ACTS.map(a => `<td style="text-align:center;"><input type="checkbox" class="ur-chk" data-m="${m}" data-a="${a}" ${curPerms[m]?.[a] ? 'checked' : ''} /></td>`).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px;padding:6px;background:#fff;border:1px solid #ccc;">
            <label style="cursor:pointer;"><input type="checkbox" id="ur-p-settings" ${curPerms.settings ? 'checked' : ''} /> <b>Settings &amp; DB/Sync</b></label>
            <label style="cursor:pointer;"><input type="checkbox" id="ur-p-usermgmt" ${curPerms.user_mgmt ? 'checked' : ''} /> <b>User Management (Admin)</b></label>
            <label style="cursor:pointer;"><input type="checkbox" id="ur-p-scanner" ${curPerms.scanner ? 'checked' : ''} /> <b>AI Image Scanner</b></label>
            <label style="cursor:pointer;"><input type="checkbox" id="ur-p-wa" ${curPerms.whatsapp ? 'checked' : ''} /> <b>WhatsApp Send</b></label>
          </div>
        </div>

        <div class="vb-actions">
          <button class="vb-btn primary" id="ur-save">💾 ${editId ? 'Update User & Rights' : 'Create User'}</button>
          <button class="vb-btn" id="ur-print">🖨️ Print Users List</button>
        </div>
      </div>
    `;

    const applyPresetToChecks = role => {
      const p = PRESETS[role];
      if (!p) return;
      root.querySelectorAll('.ur-chk').forEach(ch => {
        ch.checked = Boolean(p[ch.dataset.m]?.[ch.dataset.a]);
      });
      root.querySelector('#ur-p-settings').checked = Boolean(p.settings);
      root.querySelector('#ur-p-usermgmt').checked = Boolean(p.user_mgmt);
      root.querySelector('#ur-p-scanner').checked = Boolean(p.scanner);
      root.querySelector('#ur-p-wa').checked = Boolean(p.whatsapp);
    };

    root.querySelector('#ur-role').onchange = e => {
      if (e.target.value !== 'CUSTOM') applyPresetToChecks(e.target.value);
    };

    const collectPerms = () => {
      const perms = {};
      MODS.forEach(([m]) => { perms[m] = {}; ACTS.forEach(a => { perms[m][a] = false; }); });
      root.querySelectorAll('.ur-chk').forEach(ch => { perms[ch.dataset.m][ch.dataset.a] = ch.checked; });
      perms.settings = root.querySelector('#ur-p-settings').checked;
      perms.user_mgmt = root.querySelector('#ur-p-usermgmt').checked;
      perms.scanner = root.querySelector('#ur-p-scanner').checked;
      perms.whatsapp = root.querySelector('#ur-p-wa').checked;
      return perms;
    };

    root.querySelector('#ur-new').onclick = () => {
      editId = null;
      curPerms = JSON.parse(JSON.stringify(PRESETS.OPERATOR));
      render();
    };

    root.querySelector('#ur-save').onclick = async () => {
      const payload = {
        username: root.querySelector('#ur-uname').value.trim().toLowerCase(),
        full_name: Core.smartFormat(root.querySelector('#ur-fname').value),
        password: root.querySelector('#ur-pass').value,
        role: root.querySelector('#ur-role').value,
        is_active: Number(root.querySelector('#ur-active').value),
        permissions: collectPerms()
      };
      if (!editId && (!payload.username || payload.password.length < 4)) {
        return Core.toast('Enter valid Username & Password (min 4 chars)!', true);
      }
      try {
        if (editId) await Core.api(`/api/users/${editId}`, { method: 'PUT', body: payload });
        else await Core.api('/api/users', { method: 'POST', body: payload });
        Core.toast(editId ? 'User updated!' : `User "${payload.username}" created!`);
        editId = null;
        render();
      } catch (e) { Core.toast(e.message, true); }
    };

    root.querySelector('#ur-print').onclick = () => {
      const html = `<div class="print-sheet"><h2 style="text-align:center;">USERS &amp; RIGHTS SUMMARY</h2>
        <table class="print-table"><thead><tr><th>ID</th><th>Username</th><th>Full Name</th><th>Role</th><th>Active</th><th>Last Login</th></tr></thead>
        <tbody>${users.map(u => `<tr><td>${u.id}</td><td>${Core.esc(u.username)}</td><td>${Core.esc(u.full_name)}</td><td>${Core.esc(u.role)}</td><td>${u.is_active ? 'Yes' : 'No'}</td><td>${Core.esc(u.last_login_at || '-')}</td></tr>`).join('')}</tbody></table></div>`;
      Core.showPrintHtml('Users List', html);
    };

    window._urEdit = id => { editId = id; render(); };
    window._urDel = async id => {
      if (!Core.confirmDelete('Delete this user account?')) return;
      try {
        await Core.api(`/api/users/${id}`, { method: 'DELETE' });
        if (editId === id) editId = null;
        Core.toast('User deleted.');
        render();
      } catch (e) { Core.toast(e.message, true); }
    };
  };

  render();
});
