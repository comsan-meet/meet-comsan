/**
 * COMSAN Meeting System - Admin Mobile Onboarding Background & Slide Customizer
 * Includes interactive 9:16 drag-and-zoom Image Cropper Modal with live safe-zone preview.
 * Persists to isolated Supabase row id = 'auth_onboarding' in comsan_meeting_state.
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
  // Keep original uncropped data URLs in memory during session so Admin can re-crop freely
  const _originalUploadSources = {};

  // Active Cropper State
  let _cropState = {
    open: false,
    slideIdx: 0,
    imgEl: null,
    naturalW: 0,
    naturalH: 0,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    startPtrX: 0,
    startPtrY: 0,
    startOffX: 0,
    startOffY: 0,
    showSafeZone: true,
    sourceSrc: ''
  };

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

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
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

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  // =========================================================================
  // INTERACTIVE 9:16 IMAGE CROPPER MODAL
  // =========================================================================

  function ensureCropperModalDom() {
    let modal = document.getElementById('onboardingCropModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'onboardingCropModal';
    modal.className = 'fixed inset-0 z-[90] hidden items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5';
    modal.innerHTML = `
      <div class="w-full max-w-md bg-card text-card-foreground border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div class="min-w-0">
            <h4 id="onboardingCropTitle" class="font-bold text-sm sm:text-base text-foreground flex items-center gap-2">
              <i data-lucide="crop" class="w-4 h-4 text-primary"></i>
              <span>ครอปภาพพื้นหลัง (สัดส่วนมือถือ 9:16)</span>
            </h4>
            <p class="text-[11px] text-muted-foreground mt-0.5">ลากเพื่อเลื่อนตำแหน่ง และปรับซูมเพื่อเลือกส่วนที่ต้องการแสดง</p>
          </div>
          <button type="button" onclick="closeOnboardingCropModal()"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Crop Viewport Area -->
        <div class="p-4 sm:p-5 flex-1 overflow-y-auto flex flex-col items-center gap-4 bg-muted/20">
          <!-- 9:16 Interactive Frame -->
          <div id="onboardingCropFrame"
            class="relative w-[248px] h-[440px] sm:w-[264px] sm:h-[468px] rounded-[28px] overflow-hidden bg-[#07090f] ring-2 ring-primary/40 shadow-xl select-none cursor-grab active:cursor-grabbing shrink-0"
            style="touch-action: none;">
            <img id="onboardingCropImage" alt="Crop Preview" draggable="false"
              class="absolute top-0 left-0 pointer-events-none select-none"
              style="max-width: none; max-height: none; transform-origin: 0 0;" />

            <!-- Rule-of-Thirds Guide Grid -->
            <div class="absolute inset-0 pointer-events-none">
              <div class="absolute inset-x-0 top-1/3 border-t border-white/25 border-dashed"></div>
              <div class="absolute inset-x-0 top-2/3 border-t border-white/25 border-dashed"></div>
              <div class="absolute inset-y-0 left-1/3 border-l border-white/25 border-dashed"></div>
              <div class="absolute inset-y-0 left-2/3 border-l border-white/25 border-dashed"></div>
            </div>

            <!-- Live Safe-Zone Overlay (Shows where text & buttons sit on mobile) -->
            <div id="onboardingCropSafeZone" class="absolute inset-0 pointer-events-none transition-opacity duration-200">
              <div class="absolute inset-0" style="background: linear-gradient(180deg, rgba(7,9,15,0.12) 0%, rgba(7,9,15,0.18) 34%, rgba(7,9,15,0.72) 60%, rgba(7,9,15,0.94) 84%, #07090f 100%);"></div>
              <div class="absolute inset-x-0 bottom-0 p-4 space-y-2 text-white">
                <div id="onboardingCropSafeTitle" class="text-[15px] font-bold leading-snug">หัวข้อสไลด์</div>
                <p id="onboardingCropSafeDesc" class="text-[10px] text-white/75 leading-relaxed line-clamp-2">คำอธิบายสไลด์</p>
                <div class="flex items-center gap-1 pt-0.5">
                  <span class="h-1 w-5 rounded-full bg-white"></span>
                  <span class="h-1 w-1 rounded-full bg-white/40"></span>
                  <span class="h-1 w-1 rounded-full bg-white/40"></span>
                </div>
                <div class="space-y-1.5 pt-1 opacity-85">
                  <div class="w-full py-1.5 rounded-full bg-blue-600 text-center text-[10px] font-semibold">ถัดไป</div>
                  <div class="w-full py-1.5 rounded-full bg-white/15 border border-white/25 text-center text-[9px]">ข้าม</div>
                </div>
              </div>
            </div>

            <!-- Drag hint chip -->
            <div class="absolute top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/50 text-white/90 text-[10px] font-medium backdrop-blur-md border border-white/15 pointer-events-none whitespace-nowrap">
              ลากภาพเพื่อจัดตำแหน่ง
            </div>
          </div>

          <!-- Controls: Zoom Slider + Center + Safe-Zone Toggle -->
          <div class="w-full max-w-[300px] space-y-3">
            <div class="flex items-center gap-2.5">
              <button type="button" onclick="stepOnboardingCropZoom(-0.15)" title="ซูมออก"
                class="w-8 h-8 rounded-lg border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center cursor-pointer shrink-0">
                <i data-lucide="zoom-out" class="w-3.5 h-3.5"></i>
              </button>
              <input type="range" id="onboardingCropZoomSlider" min="1" max="3" step="0.01" value="1"
                oninput="setOnboardingCropZoom(parseFloat(this.value))"
                class="flex-1 accent-primary cursor-pointer" />
              <button type="button" onclick="stepOnboardingCropZoom(0.15)" title="ซูมเข้า"
                class="w-8 h-8 rounded-lg border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center cursor-pointer shrink-0">
                <i data-lucide="zoom-in" class="w-3.5 h-3.5"></i>
              </button>
              <span id="onboardingCropZoomLabel" class="text-[11px] font-bold text-muted-foreground w-10 text-right tabular-nums">100%</span>
            </div>

            <div class="flex items-center justify-between gap-2 text-xs">
              <label class="inline-flex items-center gap-2 text-muted-foreground cursor-pointer select-none">
                <input type="checkbox" id="onboardingCropSafeToggle" checked onchange="toggleOnboardingCropSafeZone(this.checked)"
                  class="w-3.5 h-3.5 rounded accent-primary cursor-pointer" />
                <span>แสดงแนวข้อความและปุ่ม</span>
              </label>
              <button type="button" onclick="resetOnboardingCropPosition()"
                class="px-2.5 py-1 rounded-lg border border-border bg-card hover:bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer">
                <i data-lucide="maximize-2" class="w-3 h-3"></i>
                <span>จัดกึ่งกลาง</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div class="px-5 py-3.5 border-t border-border bg-card flex items-center justify-end gap-2 shrink-0">
          <button type="button" onclick="closeOnboardingCropModal()"
            class="px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition cursor-pointer">
            ยกเลิก
          </button>
          <button type="button" id="btnApplyOnboardingCrop" onclick="applyOnboardingCrop()"
            class="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold inline-flex items-center gap-1.5 transition shadow-sm cursor-pointer">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>ใช้ภาพที่ครอปนี้</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    // Bind Pointer Drag & Mouse Wheel Zoom on the crop frame
    const frame = modal.querySelector('#onboardingCropFrame');
    frame.addEventListener('pointerdown', (e) => {
      if (!_cropState.open || !_cropState.naturalW) return;
      _cropState.dragging = true;
      _cropState.startPtrX = e.clientX;
      _cropState.startPtrY = e.clientY;
      _cropState.startOffX = _cropState.offsetX;
      _cropState.startOffY = _cropState.offsetY;
      try { frame.setPointerCapture(e.pointerId); } catch (err) {}
    });

    frame.addEventListener('pointermove', (e) => {
      if (!_cropState.dragging) return;
      const dx = e.clientX - _cropState.startPtrX;
      const dy = e.clientY - _cropState.startPtrY;
      _cropState.offsetX = _cropState.startOffX + dx;
      _cropState.offsetY = _cropState.startOffY + dy;
      updateCropTransform();
    });

    const stopDrag = (e) => {
      if (!_cropState.dragging) return;
      _cropState.dragging = false;
      try { frame.releasePointerCapture(e.pointerId); } catch (err) {}
    };
    frame.addEventListener('pointerup', stopDrag);
    frame.addEventListener('pointercancel', stopDrag);

    frame.addEventListener('wheel', (e) => {
      if (!_cropState.open) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setOnboardingCropZoom(_cropState.zoom + delta);
    }, { passive: false });

    return modal;
  }

  function getCropMetrics() {
    const frame = document.getElementById('onboardingCropFrame');
    const vw = frame ? frame.clientWidth : 264;
    const vh = frame ? frame.clientHeight : 468;
    const nw = _cropState.naturalW || 1;
    const nh = _cropState.naturalH || 1;
    const baseScale = Math.max(vw / nw, vh / nh);
    const scale = baseScale * _cropState.zoom;
    const dispW = nw * scale;
    const dispH = nh * scale;
    const maxX = Math.max(0, (dispW - vw) / 2);
    const maxY = Math.max(0, (dispH - vh) / 2);
    return { vw, vh, nw, nh, scale, dispW, dispH, maxX, maxY };
  }

  function updateCropTransform() {
    const imgEl = document.getElementById('onboardingCropImage');
    if (!imgEl || !_cropState.naturalW) return;
    const { vw, vh, dispW, dispH, maxX, maxY } = getCropMetrics();
    _cropState.offsetX = clamp(_cropState.offsetX, -maxX, maxX);
    _cropState.offsetY = clamp(_cropState.offsetY, -maxY, maxY);

    const left = (vw - dispW) / 2 + _cropState.offsetX;
    const top = (vh - dispH) / 2 + _cropState.offsetY;

    imgEl.style.width = `${dispW}px`;
    imgEl.style.height = `${dispH}px`;
    imgEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }

  function setOnboardingCropZoom(newZoom) {
    const z = clamp(Number(newZoom) || 1, 1, 3);
    const prevZoom = _cropState.zoom || 1;
    const ratio = z / prevZoom;
    _cropState.zoom = z;
    // Scale existing offset proportionally so focal point stays centered while zooming
    _cropState.offsetX *= ratio;
    _cropState.offsetY *= ratio;

    const slider = document.getElementById('onboardingCropZoomSlider');
    const label = document.getElementById('onboardingCropZoomLabel');
    if (slider) slider.value = String(z.toFixed(2));
    if (label) label.textContent = `${Math.round(z * 100)}%`;

    updateCropTransform();
  }

  function stepOnboardingCropZoom(delta) {
    setOnboardingCropZoom((_cropState.zoom || 1) + delta);
  }

  function resetOnboardingCropPosition() {
    _cropState.zoom = 1;
    _cropState.offsetX = 0;
    _cropState.offsetY = 0;
    const slider = document.getElementById('onboardingCropZoomSlider');
    const label = document.getElementById('onboardingCropZoomLabel');
    if (slider) slider.value = '1';
    if (label) label.textContent = '100%';
    updateCropTransform();
  }

  function toggleOnboardingCropSafeZone(show) {
    _cropState.showSafeZone = !!show;
    const sz = document.getElementById('onboardingCropSafeZone');
    if (sz) sz.style.opacity = _cropState.showSafeZone ? '1' : '0';
  }

  function openOnboardingCropModal(slideIdx, imgSrc) {
    const modal = ensureCropperModalDom();
    if (!_draftConfig) _draftConfig = cloneDefaults();
    const slide = _draftConfig.slides[slideIdx] || DEFAULT_ONBOARDING_SLIDES[slideIdx];
    const src = imgSrc || _originalUploadSources[slideIdx] || slide.bgImage;

    const titleEl = document.getElementById('onboardingCropTitle');
    if (titleEl) {
      titleEl.innerHTML = `<i data-lucide="crop" class="w-4 h-4 text-primary"></i><span>ครอปภาพพื้นหลัง สไลด์ที่ ${slideIdx + 1} (9:16)</span>`;
    }
    const safeTitle = document.getElementById('onboardingCropSafeTitle');
    const safeDesc = document.getElementById('onboardingCropSafeDesc');
    if (safeTitle) safeTitle.innerHTML = escHtml(slide.title).replace(/\n/g, '<br />');
    if (safeDesc) safeDesc.textContent = slide.desc || '';

    const imgEl = document.getElementById('onboardingCropImage');
    const isExternal = /^https?:\/\//i.test(src) && !src.startsWith(window.location.origin);

    const loaderImg = new Image();
    if (isExternal) loaderImg.crossOrigin = 'anonymous';

    loaderImg.onload = () => {
      _cropState.open = true;
      _cropState.slideIdx = slideIdx;
      _cropState.imgEl = loaderImg;
      _cropState.naturalW = loaderImg.naturalWidth || loaderImg.width;
      _cropState.naturalH = loaderImg.naturalHeight || loaderImg.height;
      _cropState.zoom = 1;
      _cropState.offsetX = 0;
      _cropState.offsetY = 0;
      _cropState.sourceSrc = src;

      if (imgEl) imgEl.src = src;

      const slider = document.getElementById('onboardingCropZoomSlider');
      const label = document.getElementById('onboardingCropZoomLabel');
      const safeToggle = document.getElementById('onboardingCropSafeToggle');
      if (slider) slider.value = '1';
      if (label) label.textContent = '100%';
      if (safeToggle) safeToggle.checked = true;
      toggleOnboardingCropSafeZone(true);

      modal.classList.remove('hidden');
      modal.classList.add('flex');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

      // Wait one paint frame so modal frame dimensions are measured accurately
      requestAnimationFrame(() => updateCropTransform());
    };

    loaderImg.onerror = () => {
      showToastMsg('ไม่สามารถโหลดรูปภาพจากลิงก์นี้เพื่อครอปได้ (อาจติดสิทธิ์ CORS ของเว็บต้นทาง แนะนำให้อัปโหลดไฟล์รูปภาพแทน)', 'error');
    };

    loaderImg.src = src;
  }

  function closeOnboardingCropModal() {
    const modal = document.getElementById('onboardingCropModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    _cropState.open = false;
    _cropState.dragging = false;
  }

  function applyOnboardingCrop() {
    if (!_cropState.open || !_cropState.imgEl) return;
    const idx = _cropState.slideIdx;
    const { vw, vh, scale, dispW, dispH } = getCropMetrics();
    const imgLeft = (vw - dispW) / 2 + _cropState.offsetX;
    const imgTop = (vh - dispH) / 2 + _cropState.offsetY;

    const sx = (0 - imgLeft) / scale;
    const sy = (0 - imgTop) / scale;
    const sw = vw / scale;
    const sh = vh / scale;

    const outW = 720;
    const outH = 1280; // Crisp 9:16 portrait HD
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    try {
      ctx.drawImage(_cropState.imgEl, sx, sy, sw, sh, 0, 0, outW, outH);
      let dataUrl = canvas.toDataURL('image/jpeg', 0.80);
      if (dataUrl.length > 260000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      }

      if (!_draftConfig) _draftConfig = cloneDefaults();
      _draftConfig.slides[idx].bgImage = dataUrl;
      if (window.ComsanStorage && typeof window.ComsanStorage.uploadDataUrl === 'function') {
        window.ComsanStorage.uploadDataUrl(dataUrl, 'onboarding', `slide_${idx + 1}_${Date.now()}`)
          .then(uploadedUrl => {
            if (uploadedUrl && _draftConfig && _draftConfig.slides && _draftConfig.slides[idx]) {
              _draftConfig.slides[idx].bgImage = uploadedUrl;
              updateSlidePreviewDom(idx);
            }
          })
          .catch(() => {});
      }

      const urlInput = document.getElementById(`cfgOnboardUrlInput_${idx}`);
      if (urlInput) {
        urlInput.value = '';
        urlInput.placeholder = 'ใช้รูปที่ครอปแล้ว (วาง URL ใหม่เพื่อแทนที่)';
      }

      updateSlidePreviewDom(idx);
      closeOnboardingCropModal();
      showToastMsg(`ครอปภาพสไลด์ที่ ${idx + 1} เรียบร้อยแล้ว กด "บันทึกการตั้งค่าหน้าต้อนรับ" เพื่อใช้งานจริง`, 'success');
    } catch (err) {
      console.error('Crop export error:', err);
      showToastMsg('ไม่สามารถบันทึกรูปที่ครอปจากลิงก์ภายนอกได้ (ติด CORS) กรุณาอัปโหลดไฟล์รูปจากเครื่องแทน', 'error');
    }
  }

  // =========================================================================
  // SUPABASE CLOUD STORAGE (ISOLATED ROW id = 'auth_onboarding')
  // =========================================================================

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

  // =========================================================================
  // ADMIN EDITOR UI RENDERING
  // =========================================================================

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
      const urlPlaceholder = isUploaded ? 'ใช้รูปที่อัปโหลด/ครอปอยู่ (วาง URL ใหม่เพื่อแทนที่)' : 'วาง URL รูปภาพ หรือ /onboarding-1.jpg';
      const badgeLabel = isUploaded ? 'รูปอัปโหลดเอง' : (isDefault ? 'รูปเริ่มต้น' : 'ลิงก์รูปภาพ');

      return `
        <div class="rounded-2xl border border-border bg-muted/25 p-3.5 flex flex-col gap-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-6 h-6 rounded-full bg-primary/15 text-primary text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
              <span class="text-xs font-bold text-foreground whitespace-nowrap">สไลด์ที่ ${idx + 1}</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span id="cfgOnboardImgTypeBadge_${idx}" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-background border border-border text-muted-foreground whitespace-nowrap shrink-0">${badgeLabel}</span>
              <button type="button" onclick="resetOnboardingSlideDefault(${idx})" title="คืนค่าเริ่มต้นสไลด์นี้"
                class="w-7 h-7 rounded-full border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>

          <!-- Mini Mobile Phone Live Preview (Click to Crop) -->
          <div onclick="openOnboardingCropModal(${idx})" title="คลิกเพื่อครอปหรือปรับตำแหน่งภาพ"
            class="group relative w-full aspect-[9/14] rounded-2xl overflow-hidden bg-[#07090f] border border-slate-800/70 shadow-sm select-none cursor-pointer">
            <div id="cfgOnboardPreviewBg_${idx}" class="absolute inset-0 bg-cover bg-center transition-all duration-300 group-hover:scale-[1.02]" style="background-image: url('${escHtml(slide.bgImage)}');"></div>
            <div class="absolute inset-0" style="background: linear-gradient(180deg, rgba(7,9,15,0.14) 0%, rgba(7,9,15,0.22) 34%, rgba(7,9,15,0.78) 64%, #07090f 100%);"></div>
            <div class="relative z-10 h-full p-3.5 flex flex-col justify-between text-white">
              <div class="flex items-center justify-between">
                <span class="px-2 py-0.5 rounded-full bg-black/45 border border-white/20 text-[9px] font-semibold backdrop-blur-sm opacity-90 group-hover:opacity-100 inline-flex items-center gap-1">
                  <i data-lucide="crop" class="w-2.5 h-2.5"></i>
                  <span>ครอปภาพ</span>
                </span>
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

          <!-- Upload Photo + Crop Buttons & URL Input -->
          <div class="space-y-2">
            <input type="file" id="cfgOnboardFileInput_${idx}" accept="image/*" class="hidden" onchange="handleOnboardingBgFileUpload(${idx}, this)" />
            <div class="grid grid-cols-2 gap-1.5">
              <button type="button" onclick="document.getElementById('cfgOnboardFileInput_${idx}').click()"
                class="py-2 px-2.5 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/15 text-primary text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer active:scale-[0.99]">
                <i data-lucide="image-plus" class="w-3.5 h-3.5 shrink-0"></i>
                <span class="truncate">อัปโหลดรูป</span>
              </button>
              <button type="button" onclick="openOnboardingCropModal(${idx})"
                class="py-2 px-2.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer active:scale-[0.99]">
                <i data-lucide="crop" class="w-3.5 h-3.5 shrink-0 text-primary"></i>
                <span class="truncate">ครอปภาพ</span>
              </button>
            </div>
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
      try {
        const cached = JSON.parse(localStorage.getItem(ONBOARDING_CACHE_KEY) || 'null');
        _draftConfig = normalizeConfig(cached);
      } catch (e) {
        _draftConfig = cloneDefaults();
      }
      renderAdminOnboardingEditor();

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
      const rawDataUrl = await readFileAsDataUrl(file);
      _originalUploadSources[idx] = rawDataUrl;
      openOnboardingCropModal(idx, rawDataUrl);
    } catch (err) {
      showToastMsg(err?.message || 'ไม่สามารถอ่านไฟล์รูปภาพได้', 'error');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  }

  function handleOnboardingUrlInput(idx, val) {
    if (!_draftConfig) _draftConfig = cloneDefaults();
    const clean = String(val || '').trim();
    delete _originalUploadSources[idx];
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
    delete _originalUploadSources[idx];
    _draftConfig.slides[idx] = { ...DEFAULT_ONBOARDING_SLIDES[idx] };
    renderAdminOnboardingEditor();
    showToastMsg(`คืนค่าเริ่มต้นสไลด์ที่ ${idx + 1} แล้ว (อย่าลืมกดบันทึก)`, 'info');
  }

  function resetAllOnboardingDefaults() {
    Object.keys(_originalUploadSources).forEach(k => delete _originalUploadSources[k]);
    _draftConfig = cloneDefaults();
    renderAdminOnboardingEditor();
    showToastMsg('คืนค่าเริ่มต้นทั้ง 3 สไลด์แล้ว กด "บันทึกการตั้งค่าหน้าต้อนรับ" เพื่อยืนยัน', 'info');
  }

  async function saveAdminOnboardingSettings() {
    if (!_draftConfig) _draftConfig = cloneDefaults();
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
  window.openOnboardingCropModal = openOnboardingCropModal;
  window.closeOnboardingCropModal = closeOnboardingCropModal;
  window.setOnboardingCropZoom = setOnboardingCropZoom;
  window.stepOnboardingCropZoom = stepOnboardingCropZoom;
  window.resetOnboardingCropPosition = resetOnboardingCropPosition;
  window.toggleOnboardingCropSafeZone = toggleOnboardingCropSafeZone;
  window.applyOnboardingCrop = applyOnboardingCrop;
})();
