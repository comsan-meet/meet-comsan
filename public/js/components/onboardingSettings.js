/**
 * COMSAN Meeting System - Admin Mobile Onboarding Background & Slide Customizer
 * Persists to isolated Supabase row id = 'auth_onboarding' in comsan_meeting_state
 * so /auth loads custom backgrounds & copy cleanly without bloating meeting sync.
 */

(function () {
  'use strict';

  const ONBOARDING_ROW_ID = 'auth_onboarding';
  const ONBOARDING_CACHE_KEY = 'comsan_mobile_onboarding_cfg';

  const DEFAULT_ONBOARDING_SLIDES = [
    {
      bgImage: '/onboarding-1.jpg',
      title: 'จัดการการประชุมชมรม\nได้ง่ายและเป็นระบบ',
      desc: 'รวมตารางประชุม สรุปกิจกรรม และข้อมูลสมาชิกชมรมคมสันไว้ครบจบในที่เดียว'
    },
    {
      bgImage: '/onboarding-2.jpg',
      title: 'ลงชื่อ โหวตมติ\nและติดตามวาระเรียลไทม์',
      desc: 'เช็กชื่อเข้าประชุม โหวตมติสำคัญ และอัปเดตงานร่วมกับเพื่อนในชมรมได้ทุกที่ทุกเวลา'
    },
    {
      bgImage: '/onboarding-3.jpg',
      title: 'เชื่อมต่อ KKU Account\nพร้อมเข้าใช้งานทันที',
      desc: 'เข้าสู่ระบบด้วยอีเมล @kkumail.com หรือบัญชีสมาชิกชมรมได้อย่างสะดวกรวดเร็ว'
    }
  ];

  let _draftConfig = null;
  let _isLoading = false;

  function cloneDefaults() {
    return {
      enabled: true,
      updatedAt: 0,
      slides: DEFAULT_ONBOARDING_SLIDES.map(s => ({ ...s }))
    };
  }

  function normalizeConfig(raw) {
    const base = cloneDefaults();
    if (!raw || typeof raw !== 'object') return base;
    base.enabled = raw.enabled !== false;
    base.updatedAt = Number(raw.updatedAt || 0);
    if (Array.isArray(raw.slides)) {
      for (let i = 0; i < 3; i++) {
        const s = raw.slides[i];
        if (s && typeof s === 'object') {
          base.slides[i] = {
            bgImage: String(s.bgImage || '').trim() || DEFAULT_ONBOARDING_SLIDES[i].bgImage,
            title: typeof s.title === 'string' && s.title.trim() ? s.title : DEFAULT_ONBOARDING_SLIDES[i].title,
            desc: typeof s.desc === 'string' && s.desc.trim() ? s.desc : DEFAULT_ONBOARDING_SLIDES[i].desc
          };
        }
      }
    }
    return base;
  }

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToastMsg(msg, type) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, type || 'info');
    } else if (typeof window.showToastNotification === 'function') {
      window.showToastNotification(msg, type || 'info');
    } else {
      alert(msg);
    }
  }

  function compressImageFileToDataUrl(file, maxDim = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          try {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.max(1, Math.round(w * ratio));
              h = Math.max(1, Math.round(h * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#07090f';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            let dataUrl = canvas.toDataURL('image/jpeg', quality);
            // Keep payload comfortably compact for fast mobile load
            if (dataUrl.length > 260000) {
              dataUrl = canvas.toDataURL('image/jpeg', 0.62);
            }
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function fetchOnboardingConfigFromCloud() {
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) return null;
    try {
      const table = cfg.tableName || 'comsan_meeting_state';
      const url = `${cfg.url}/rest/v1/${table}?id=eq.${ONBOARDING_ROW_ID}&select=state,updated_at`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`
        }
      });
      if (!res.ok) return null;
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0] && rows[0].state && typeof rows[0].state === 'object') {
        return normalizeConfig(rows[0].state);
      }
    } catch (e) {
      console.warn('fetchOnboardingConfigFromCloud warning:', e);
    }
    return null;
  }

  async function saveOnboardingConfigToCloud(config) {
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) {
      return { ok: false, message: 'ไม่พบการตั้งค่าเชื่อมต่อ Supabase' };
    }
    try {
      const table = cfg.tableName || 'comsan_meeting_state';
      const payload = {
        id: ONBOARDING_ROW_ID,
        state: {
          enabled: config.enabled !== false,
          updatedAt: Date.now(),
          slides: config.slides.map((s, i) => ({
            bgImage: String(s.bgImage || '').trim() || DEFAULT_ONBOARDING_SLIDES[i].bgImage,
            title: String(s.title || '').trim() || DEFAULT_ONBOARDING_SLIDES[i].title,
            desc: String(s.desc || '').trim() || DEFAULT_ONBOARDING_SLIDES[i].desc
          }))
        },
        updated_at: new Date().toISOString()
      };
      const res = await fetch(`${cfg.url}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, message: `บันทึกไม่สำเร็จ (HTTP ${res.status}) ${errText.slice(0, 80)}` };
      }
      try {
        localStorage.setItem(ONBOARDING_CACHE_KEY, JSON.stringify(payload.state));
      } catch (e) {}
      return { ok: true, state: payload.state };
    } catch (e) {
      return { ok: false, message: e?.message || 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ' };
    }
  }

  function updateSlidePreviewDom(idx) {
    if (!_draftConfig || !_draftConfig.slides[idx]) return;
    const s = _draftConfig.slides[idx];
    const bgEl = document.getElementById(`cfgOnboardPreviewBg_${idx}`);
    const titleEl = document.getElementById(`cfgOnboardPreviewTitle_${idx}`);
    const descEl = document.getElementById(`cfgOnboardPreviewDesc_${idx}`);
    const badgeEl = document.getElementById(`cfgOnboardImgTypeBadge_${idx}`);

    if (bgEl) {
      const safeBg = String(s.bgImage || DEFAULT_ONBOARDING_SLIDES[idx].bgImage).replace(/"/g, '\\"');
      bgEl.style.backgroundImage = `url("${safeBg}")`;
    }
    if (titleEl) {
      titleEl.innerHTML = escHtml(s.title).replace(/\n/g, '<br />');
    }
    if (descEl) {
      descEl.textContent = s.desc || '';
    }
    if (badgeEl) {
      const isUploaded = String(s.bgImage || '').startsWith('data:image/');
      const isDefault = s.bgImage === DEFAULT_ONBOARDING_SLIDES[idx].bgImage;
      badgeEl.textContent = isUploaded ? 'รูปอัปโหลดเอง' : (isDefault ? 'รูปเริ่มต้น' : 'ลิงก์รูปภาพ');
    }
  }

  function renderAdminOnboardingEditor() {
    const container = document.getElementById('adminOnboardingSlidesGrid');
    const toggle = document.getElementById('cfgOnboardingEnabledToggle');
    const statusText = document.getElementById('cfgOnboardingEnabledLabel');
    if (!_draftConfig) _draftConfig = cloneDefaults();

    if (toggle) toggle.checked = _draftConfig.enabled !== false;
    if (statusText) {
      statusText.textContent = _draftConfig.enabled !== false ? 'แสดงหน้าต้อนรับบนมือถือ' : 'ปิดหน้าต้อนรับ (เข้าหน้า Login ทันที)';
    }

    if (!container) return;

    container.innerHTML = _draftConfig.slides.map((slide, idx) => {
      const isUploaded = String(slide.bgImage || '').startsWith('data:image/');
      const isDefault = slide.bgImage === DEFAULT_ONBOARDING_SLIDES[idx].bgImage;
      const urlInputVal = isUploaded ? '' : (slide.bgImage || '');
      const urlPlaceholder = isUploaded ? 'ใช้รูปที่อัปโหลดอยู่ (วาง URL ใหม่เพื่อแทนที่)' : 'วาง URL รูปภาพ หรือ /onboarding-1.jpg';
      const badgeLabel = isUploaded ? 'รูปอัปโหลดเอง' : (isDefault ? 'รูปเริ่มต้น' : 'ลิงก์รูปภาพ');

      return `
        <div class="rounded-2xl border border-border bg-muted/25 p-3.5 flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center">${idx + 1}</span>
              <span class="text-xs font-bold text-foreground">สไลด์ที่ ${idx + 1}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span id="cfgOnboardImgTypeBadge_${idx}" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-background border border-border text-muted-foreground">${badgeLabel}</span>
              <button type="button" onclick="resetOnboardingSlideDefault(${idx})" title="คืนค่าเริ่มต้นสไลด์นี้"
                class="w-7 h-7 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>

          <!-- Mini Mobile Phone Live Preview -->
          <div class="relative w-full aspect-[9/13] rounded-2xl overflow-hidden bg-[#07090f] border border-slate-800/70 shadow-sm select-none">
            <div id="cfgOnboardPreviewBg_${idx}" class="absolute inset-0 bg-cover bg-center transition-all duration-300" style="background-image: url('${escHtml(slide.bgImage)}');"></div>
            <div class="absolute inset-0" style="background: linear-gradient(180deg, rgba(7,9,15,0.14) 0%, rgba(7,9,15,0.22) 34%, rgba(7,9,15,0.78) 64%, #07090f 100%);"></div>
            <div class="relative z-10 h-full p-3.5 flex flex-col justify-between text-white">
              <div class="flex items-center justify-between">
                <span class="px-2 py-0.5 rounded-full bg-black/35 border border-white/15 text-[9px] font-semibold backdrop-blur-sm">Meeting by Comsan</span>
                <span class="px-1.5 py-0.5 rounded-full bg-black/35 text-[9px] text-white/75">${idx + 1} / 3</span>
              </div>
              <div class="space-y-1.5">
                <div id="cfgOnboardPreviewTitle_${idx}" class="text-sm font-bold leading-snug text-white">${escHtml(slide.title).replace(/\n/g, '<br />')}</div>
                <p id="cfgOnboardPreviewDesc_${idx}" class="text-[10px] text-white/75 leading-relaxed line-clamp-2">${escHtml(slide.desc)}</p>
                <div class="flex items-center gap-1 pt-0.5">
                  ${[0, 1, 2].map(d => `<span class="h-1 rounded-full ${d === idx ? 'w-4 bg-white' : 'w-1 bg-white/40'}"></span>`).join('')}
                </div>
                <div class="pt-1 space-y-1">
                  <div class="w-full py-1.5 rounded-full bg-blue-600 text-center text-[10px] font-semibold">${idx === 2 ? 'เริ่มต้นใช้งาน' : 'ถัดไป'}</div>
                  <div class="w-full py-1 rounded-full bg-white/15 border border-white/25 text-center text-[9px]">${idx === 2 ? 'สร้างบัญชีใหม่' : 'ข้าม'}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Upload Photo Button + URL Input -->
          <div class="space-y-2">
            <input type="file" id="cfgOnboardFileInput_${idx}" accept="image/*" class="hidden" onchange="handleOnboardingBgFileUpload(${idx}, this)" />
            <button type="button" onclick="document.getElementById('cfgOnboardFileInput_${idx}').click()"
              class="w-full py-2 px-3 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/15 text-primary text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.99]">
              <i data-lucide="image-plus" class="w-3.5 h-3.5"></i>
              <span>อัปโหลดรูปภาพพื้นหลัง</span>
            </button>
            <div>
              <label class="block text-[11px] font-semibold text-muted-foreground mb-1">หรือใส่ลิงก์รูปภาพ (URL)</label>
              <input type="text" id="cfgOnboardUrlInput_${idx}" value="${escHtml(urlInputVal)}" placeholder="${escHtml(urlPlaceholder)}"
                oninput="handleOnboardingUrlInput(${idx}, this.value)"
                class="w-full px-3 py-1.5 rounded-xl bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-indigo-500 transition" />
            </div>
          </div>

          <!-- Title & Description Inputs -->
          <div class="space-y-2">
            <div>
              <label class="block text-[11px] font-semibold text-muted-foreground mb-1">หัวข้อสไลด์ (กด Enter เพื่อขึ้นบรรทัดใหม่)</label>
              <textarea id="cfgOnboardTitleInput_${idx}" rows="2" oninput="handleOnboardingTextInput(${idx})"
                class="w-full px-3 py-1.5 rounded-xl bg-background border border-input text-xs text-foreground focus:outline-none focus:border-indigo-500 transition resize-none">${escHtml(slide.title)}</textarea>
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-muted-foreground mb-1">คำอธิบายสั้นๆ</label>
              <textarea id="cfgOnboardDescInput_${idx}" rows="2" oninput="handleOnboardingTextInput(${idx})"
                class="w-full px-3 py-1.5 rounded-xl bg-background border border-input text-xs text-foreground focus:outline-none focus:border-indigo-500 transition resize-none">${escHtml(slide.desc)}</textarea>
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  async function initAdminOnboardingSettingsUI() {
    if (_isLoading) return;
    _isLoading = true;
    try {
      // Render cached/default immediately so UI feels instant
      try {
        const cached = JSON.parse(localStorage.getItem(ONBOARDING_CACHE_KEY) || 'null');
        _draftConfig = normalizeConfig(cached);
      } catch (e) {
        _draftConfig = cloneDefaults();
      }
      renderAdminOnboardingEditor();

      // Sync latest from Supabase cloud
      const cloud = await fetchOnboardingConfigFromCloud();
      if (cloud) {
        _draftConfig = cloud;
        try { localStorage.setItem(ONBOARDING_CACHE_KEY, JSON.stringify(cloud)); } catch (e) {}
        renderAdminOnboardingEditor();
      }
    } finally {
      _isLoading = false;
    }
  }

  function handleOnboardingEnabledToggle(checked) {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    _draftConfig.enabled = !!checked;
    const statusText = document.getElementById('cfgOnboardingEnabledLabel');
    if (statusText) {
      statusText.textContent = _draftConfig.enabled ? 'แสดงหน้าต้อนรับบนมือถือ' : 'ปิดหน้าต้อนรับ (เข้าหน้า Login ทันที)';
    }
  }

  async function handleOnboardingBgFileUpload(idx, inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    if (!_draftConfig) _draftConfig = cloneDefaults();
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 900, 0.78);
      _draftConfig.slides[idx].bgImage = dataUrl;
      const urlInput = document.getElementById(`cfgOnboardUrlInput_${idx}`);
      if (urlInput) {
        urlInput.value = '';
        urlInput.placeholder = 'ใช้รูปที่อัปโหลดอยู่ (วาง URL ใหม่เพื่อแทนที่)';
      }
      updateSlidePreviewDom(idx);
      showToastMsg(`อัปโหลดรูปสไลด์ที่ ${idx + 1} แล้ว กด "บันทึกการตั้งค่าหน้าต้อนรับ" เพื่อใช้งานจริง`, 'success');
    } catch (err) {
      showToastMsg(err?.message || 'ไม่สามารถอัปโหลดรูปภาพได้', 'error');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  }

  function handleOnboardingUrlInput(idx, val) {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    const clean = String(val || '').trim();
    if (clean) {
      _draftConfig.slides[idx].bgImage = clean;
    } else if (!String(_draftConfig.slides[idx].bgImage || '').startsWith('data:image/')) {
      _draftConfig.slides[idx].bgImage = DEFAULT_ONBOARDING_SLIDES[idx].bgImage;
    }
    updateSlidePreviewDom(idx);
  }

  function handleOnboardingTextInput(idx) {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    const tEl = document.getElementById(`cfgOnboardTitleInput_${idx}`);
    const dEl = document.getElementById(`cfgOnboardDescInput_${idx}`);
    if (tEl) _draftConfig.slides[idx].title = tEl.value;
    if (dEl) _draftConfig.slides[idx].desc = dEl.value;
    updateSlidePreviewDom(idx);
  }

  function resetOnboardingSlideDefault(idx) {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    _draftConfig.slides[idx] = { ...DEFAULT_ONBOARDING_SLIDES[idx] };
    renderAdminOnboardingEditor();
    showToastMsg(`คืนค่าเริ่มต้นสไลด์ที่ ${idx + 1} แล้ว (อย่าลืมกดบันทึก)`, 'info');
  }

  function resetAllOnboardingDefaults() {
    _draftConfig = cloneDefaults();
    renderAdminOnboardingEditor();
    showToastMsg('คืนค่าเริ่มต้นทั้ง 3 สไลด์แล้ว กด "บันทึกการตั้งค่าหน้าต้อนรับ" เพื่อยืนยัน', 'info');
  }

  async function saveAdminOnboardingSettings() {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    // Read latest textarea values before saving
    for (let i = 0; i < 3; i++) {
      const tEl = document.getElementById(`cfgOnboardTitleInput_${i}`);
      const dEl = document.getElementById(`cfgOnboardDescInput_${i}`);
      if (tEl && tEl.value.trim()) _draftConfig.slides[i].title = tEl.value.trim();
      if (dEl && dEl.value.trim()) _draftConfig.slides[i].desc = dEl.value.trim();
    }

    const btn = document.getElementById('btnSaveOnboardingSettings');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>กำลังบันทึก...</span>';
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    }

    const res = await saveOnboardingConfigToCloud(_draftConfig);

    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    }

    if (res.ok) {
      _draftConfig = normalizeConfig(res.state);
      const savedHint = document.getElementById('cfgOnboardingLastSaved');
      if (savedHint) {
        const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        savedHint.textContent = `บันทึกล่าสุดเวลา ${nowStr} น.`;
      }
      showToastMsg('บันทึกพื้นหลังและข้อความหน้าต้อนรับบนมือถือเรียบร้อยแล้ว!', 'success');
    } else {
      showToastMsg(res.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
    }
  }

  // Expose globals
  window.initAdminOnboardingSettingsUI = initAdminOnboardingSettingsUI;
  window.handleOnboardingEnabledToggle = handleOnboardingEnabledToggle;
  window.handleOnboardingBgFileUpload = handleOnboardingBgFileUpload;
  window.handleOnboardingUrlInput = handleOnboardingUrlInput;
  window.handleOnboardingTextInput = handleOnboardingTextInput;
  window.resetOnboardingSlideDefault = resetOnboardingSlideDefault;
  window.resetAllOnboardingDefaults = resetAllOnboardingDefaults;
  window.saveAdminOnboardingSettings = saveAdminOnboardingSettings;
})();
