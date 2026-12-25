// Universal AI Image Scanner (F8) — Supports All 8 Entry Types
const Scanner = {
  selectedType: 'SAL_CHALLAN',
  imageBase64: '',
  mimeType: 'image/jpeg',
  extracted: null,

  TYPES: [
    { key: 'SAL_CHALLAN', icon: '🚚', label: 'Sales Challan', target: () => ['challan', { ch_type: 'SAL' }] },
    { key: 'SAL_BILL', icon: '🧾', label: 'Sales Bill (GST)', target: () => ['invoice', { doc_type: 'SAL' }] },
    { key: 'PUR_CHALLAN', icon: '📥', label: 'Purchase Challan', target: () => ['challan', { ch_type: 'PUR' }] },
    { key: 'PUR_BILL', icon: '🛒', label: 'Purchase Bill (GST)', target: () => ['invoice', { doc_type: 'PUR' }] },
    { key: 'RECEIPT', icon: '🏦', label: 'Receipt (Bank/Cash)', target: () => ['voucher', { v_type: 'BNKRCT' }] },
    { key: 'PAYMENT', icon: '💳', label: 'Payment (Bank/Cash)', target: () => ['voucher', { v_type: 'BNKPMT' }] },
    { key: 'TAKA_PROD', icon: '🧵', label: 'Taka Production', target: () => ['taka_prod', {}] },
    { key: 'WORKER_PROD', icon: '👷', label: 'Worker Production', target: () => ['worker_prod', {}] }
  ],

  open(defaultType = null) {
    if (defaultType && this.TYPES.some(t => t.key === defaultType)) {
      this.selectedType = defaultType;
    }
    this.extracted = null;
    this.imageBase64 = '';
    this.render();
    document.getElementById('scan-modal').style.display = 'flex';
  },

  render() {
    const body = document.getElementById('scan-modal-body');
    body.innerHTML = `
      <div class="vb-frame">
        <div class="vb-frame-title">Step 1: Select Entry Type to Scan</div>
        <div class="scan-type-grid">
          ${this.TYPES.map(t => `
            <div class="scan-type-card ${t.key === this.selectedType ? 'active' : ''}" data-t="${t.key}">
              <div style="font-size:20px;">${t.icon}</div>
              <div>${t.label}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="vb-frame">
        <div class="vb-frame-title">Step 2: Upload / Capture Photo (Bill, Slip, Cheque, Taka Register, Shift Sheet)</div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input type="file" id="sc-file" accept="image/*" capture="environment" style="border:1px inset #888;padding:4px;background:#fff;" />
          <button class="vb-btn primary" id="sc-run">✨ Scan &amp; Extract Data</button>
          <span id="sc-status" style="font-weight:bold;color:#0a246a;"></span>
        </div>
        <div id="sc-preview" style="margin-top:8px;max-height:200px;overflow:auto;text-align:center;background:#fff;border:1px solid #ccc;padding:6px;display:${this.imageBase64 ? 'block' : 'none'};">
          ${this.imageBase64 ? `<img src="${this.imageBase64}" style="max-height:185px;max-width:100%;" />` : ''}
        </div>
      </div>

      <div class="vb-frame" id="sc-result-box" style="display:${this.extracted ? 'block' : 'none'};">
        <div class="vb-frame-title">Step 3: Extracted Data Preview</div>
        <pre id="sc-json" style="background:#fff;border:1px inset #888;padding:8px;max-height:190px;overflow:auto;font-size:11px;margin:0;">${this.extracted ? Core.esc(JSON.stringify(this.extracted, null, 2)) : ''}</pre>
        <div class="vb-actions" style="margin-top:8px;">
          <button class="vb-btn primary" id="sc-fill">➡ Open &amp; Auto-Fill Entry Form</button>
          <button class="vb-btn" onclick="Core.closeModal('scan-modal')">Close</button>
        </div>
      </div>
    `;

    body.querySelectorAll('.scan-type-card').forEach(card => {
      card.onclick = () => {
        this.selectedType = card.dataset.t;
        body.querySelectorAll('.scan-type-card').forEach(c => c.classList.toggle('active', c.dataset.t === this.selectedType));
      };
    });

    body.querySelector('#sc-file').onchange = e => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.mimeType = file.type || 'image/jpeg';
      const reader = new FileReader();
      reader.onload = ev => {
        this.imageBase64 = ev.target.result;
        const prev = body.querySelector('#sc-preview');
        prev.style.display = 'block';
        prev.innerHTML = `<img src="${this.imageBase64}" style="max-height:185px;max-width:100%;" />`;
      };
      reader.readAsDataURL(file);
    };

    body.querySelector('#sc-run').onclick = async () => {
      if (!this.imageBase64) return Core.toast('Please choose/capture an image first!', true);
      const st = body.querySelector('#sc-status');
      const btn = body.querySelector('#sc-run');
      btn.disabled = true;
      st.textContent = 'Scanning image with AI... please wait...';
      try {
        const res = await Core.api('/api/scan', {
          method: 'POST',
          body: { entry_type: this.selectedType, image_base64: this.imageBase64, mime_type: this.mimeType }
        });
        this.extracted = res.data;
        st.textContent = `✅ Extraction complete!${res.model ? ` (Model: ${res.model})` : ''}`;
        body.querySelector('#sc-result-box').style.display = 'block';
        body.querySelector('#sc-json').textContent = JSON.stringify(res.data, null, 2);
      } catch (err) {
        st.textContent = '❌ ' + err.message;
        Core.toast('Scan error: ' + err.message, true);
      } finally {
        btn.disabled = false;
      }
    };

    body.querySelector('#sc-fill').onclick = () => {
      if (!this.extracted) return;
      const meta = this.TYPES.find(t => t.key === this.selectedType);
      const [mod, params] = meta.target();
      Core.closeModal('scan-modal');
      MDI.open(mod, { ...params, prefill: this.extracted });
    };
  }
};
