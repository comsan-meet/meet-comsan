/**
 * COMSAN Meeting System - Interactive 3D Tilt Virtual Member ID Card
 * Two-tone frosted glass & matte obsidian design with overlapping portrait photo,
 * spring-damped 3D tilt (mouse, touch drag, and mobile gyroscope), holographic glare,
 * and 180-degree 3D flip to personal Check-in QR Code.
 */

(function () {
  'use strict';

  let _isOpen = false;
  let _isFlipped = false;
  let _gyroActive = false;
  let _rafId = null;
  let _isDraggingTilt = false;

  // Spring-damped tilt state
  const _tilt = {
    curX: 0,
    curY: 0,
    targetX: 0,
    targetY: 0,
    glareX: 50,
    glareY: 35,
    targetGlareX: 50,
    targetGlareY: 35,
    glareOpacity: 0,
    targetGlareOpacity: 0
  };

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectStylesOnce() {
    if (document.getElementById('comsanVirtualIdCardStyles')) return;
    const style = document.createElement('style');
    style.id = 'comsanVirtualIdCardStyles';
    style.textContent = `
      .vid-scene {
        perspective: 1150px;
        -webkit-perspective: 1150px;
      }
      .vid-tilt-wrapper {
        transform-style: preserve-3d;
        -webkit-transform-style: preserve-3d;
        will-change: transform;
        touch-action: none;
      }
      .vid-flipper {
        position: relative;
        width: 100%;
        aspect-ratio: 1.586 / 1;
        transform-style: preserve-3d;
        -webkit-transform-style: preserve-3d;
        transition: transform 0.72s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .vid-flipper.is-flipped {
        transform: rotateY(180deg);
      }
      .vid-face {
        position: absolute;
        inset: 0;
        border-radius: 22px;
        overflow: hidden;
        backface-visibility: hidden;
        -webkit-backface-visibility: hidden;
        box-shadow:
          0 28px 65px -16px rgba(0, 0, 0, 0.65),
          0 0 0 1px rgba(255, 255, 255, 0.22),
          inset 0 1px 0 rgba(255, 255, 255, 0.38);
      }
      .vid-face-back {
        transform: rotateY(180deg);
      }

      /* Upper Half: Untitled-inspired Frosted Metallic Glass over Ambient Glow Orb */
      .vid-top-backdrop {
        position: absolute;
        inset: 0 0 51% 0;
        background: linear-gradient(128deg, #4b505c 0%, #6d7482 36%, #9ba2b0 56%, #d9dde5 78%, #eceff5 100%);
        overflow: hidden;
      }
      .vid-top-orb-1 {
        position: absolute;
        width: 58%;
        height: 150%;
        left: 28%;
        top: 12%;
        border-radius: 9999px;
        background: radial-gradient(circle at 48% 58%, rgba(244, 63, 94, 0.78) 0%, rgba(245, 158, 11, 0.68) 32%, rgba(99, 102, 241, 0.42) 60%, transparent 78%);
        filter: blur(22px);
        transform: translateZ(0);
      }
      .vid-top-orb-2 {
        position: absolute;
        width: 46%;
        height: 120%;
        right: -8%;
        top: -30%;
        border-radius: 9999px;
        background: radial-gradient(circle, rgba(255, 255, 255, 0.85) 0%, rgba(199, 210, 254, 0.4) 55%, transparent 78%);
        filter: blur(18px);
      }
      .vid-top-frosted {
        position: absolute;
        inset: 0 0 51% 0;
        background: linear-gradient(
          115deg,
          rgba(78, 84, 96, 0.36) 0%,
          rgba(130, 138, 152, 0.26) 46%,
          rgba(241, 244, 249, 0.62) 62%,
          rgba(226, 232, 240, 0.56) 100%
        );
        backdrop-filter: blur(22px) saturate(135%);
        -webkit-backdrop-filter: blur(22px) saturate(135%);
        border-bottom: 1px solid rgba(255, 255, 255, 0.22);
      }

      /* Lower Half: Rich Matte Obsidian Finish */
      .vid-bottom-matte {
        position: absolute;
        inset: 49% 0 0 0;
        background: linear-gradient(180deg, #2c2e34 0%, #1d1f24 100%);
      }

      /* Overlapping Portrait Photo Box (Straddling the Horizontal Split Line) */
      .vid-photo-frame {
        position: absolute;
        left: 6.2%;
        top: 24%;
        width: 25.5%;
        height: 58%;
        border-radius: 14px;
        overflow: hidden;
        background: linear-gradient(145deg, #334155 0%, #1e293b 100%);
        border: 2px solid rgba(255, 255, 255, 0.58);
        box-shadow:
          0 12px 26px -6px rgba(0, 0, 0, 0.55),
          0 0 0 1px rgba(15, 23, 42, 0.35);
        z-index: 12;
      }

      /* Moving Holographic Glare & Edge Sheen */
      .vid-glare {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 25;
        mix-blend-mode: overlay;
        transition: opacity 0.25s ease;
      }
      .vid-holo-foil {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 24;
        opacity: 0.22;
        mix-blend-mode: color-dodge;
        background: linear-gradient(
          115deg,
          transparent 18%,
          rgba(129, 140, 248, 0.45) 38%,
          rgba(56, 189, 248, 0.45) 48%,
          rgba(251, 191, 36, 0.38) 58%,
          transparent 76%
        );
        background-size: 220% 220%;
      }

      /* Field Underline matching User's Wireframe */
      .vid-field-line {
        border-bottom: 1px solid rgba(255, 255, 255, 0.16);
        padding-bottom: 3px;
      }
    `;
    document.head.appendChild(style);
  }

  function getCurrentMemberData() {
    const state = window.appState || {};
    const users = Array.isArray(state.users) ? state.users : [];
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id') || '';
    const user = users.find(u => u && u.id === uid) || users[0] || {
      id: uid || 'COMSAN-01',
      firstName: 'สมาชิก',
      lastName: 'ชมรมคมสัน',
      nickname: 'Member',
      studentId: '-',
      position: 'สมาชิกชมรม',
      year: '',
      major: '',
      email: ''
    };
    return user;
  }

  function getMemberPhotoUrl(user) {
    if (!user) return '';
    if (user.avatarUrl) return user.avatarUrl;
    if (typeof window.getUserAvatarUrl === 'function') {
      return window.getUserAvatarUrl(user) || '';
    }
    return '';
  }

  function ensureModalDom() {
    injectStylesOnce();
    let modal = document.getElementById('virtualIdCardModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'virtualIdCardModal';
    modal.className = 'fixed inset-0 z-[95] hidden items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 select-none';
    modal.onclick = (e) => {
      if (e.target === modal) closeVirtualIdCardModal();
    };

    modal.innerHTML = `
      <div class="w-full max-w-[460px] flex flex-col items-center gap-5 animate-in fade-in zoom-in-95 duration-200">
        <!-- Top Modal Header Bar -->
        <div class="w-full flex items-center justify-between text-white px-1">
          <div class="flex items-center gap-2">
            <span class="w-8 h-8 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
              <i data-lucide="id-card" class="w-4 h-4 text-indigo-300"></i>
            </span>
            <div>
              <h3 class="text-sm font-bold leading-tight">Comsan Virtual ID Card</h3>
              <p class="text-[11px] text-white/60">ขยับเมาส์หรือลากนิ้วบนบัตรเพื่อเล่นเอฟเฟกต์ 3D</p>
            </div>
          </div>
          <button type="button" onclick="closeVirtualIdCardModal()" aria-label="ปิดหน้าต่าง"
            class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition cursor-pointer">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- 3D Tilt Stage -->
        <div class="vid-scene w-full px-1">
          <div id="vidTiltWrapper" class="vid-tilt-wrapper w-full cursor-grab active:cursor-grabbing">
            <div id="vidFlipper" class="vid-flipper">

              <!-- ======================================================= -->
              <!-- FRONT FACE (Exact Wireframe + Frosted Glass Bank Style) -->
              <!-- ======================================================= -->
              <div class="vid-face vid-face-front">
                <!-- Background Layers -->
                <div class="vid-top-backdrop">
                  <div class="vid-top-orb-1"></div>
                  <div class="vid-top-orb-2"></div>
                </div>
                <div class="vid-top-frosted"></div>
                <div class="vid-bottom-matte"></div>

                <!-- Dynamic Specular Glare & Holographic Foil -->
                <div id="vidFrontHolo" class="vid-holo-foil"></div>
                <div id="vidFrontGlare" class="vid-glare"></div>

                <!-- Upper Half Header Branding (Top-Left/Middle + Contactless Top-Right) -->
                <div class="relative z-10 flex items-start justify-between px-[6.2%] pt-[5.2%]">
                  <div class="flex items-center gap-2">
                    <span class="font-poppins font-extrabold text-[17px] sm:text-[19px] tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.28)]">
                      COMSAN.
                    </span>
                    <span class="hidden xs:inline-block px-1.5 py-0.5 rounded-md bg-black/20 border border-white/25 text-[8px] sm:text-[9px] font-poppins font-semibold tracking-widest text-white/95 uppercase backdrop-blur-xs">
                      MEMBER ID
                    </span>
                  </div>
                  <!-- Contactless NFC Wave Icon (Exact Untitled Card Style) -->
                  <div class="flex items-center gap-2 text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.2)]">
                    <svg viewBox="0 0 24 24" class="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">
                      <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                      <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                      <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
                    </svg>
                  </div>
                </div>

                <!-- Subtle Club Tagline sitting right above the horizontal split on the right side -->
                <div class="absolute right-[6.2%] top-[36.5%] z-10 text-right pointer-events-none">
                  <span id="vidVerifiedTag" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/22 border border-white/25 text-[8.5px] sm:text-[9.5px] font-semibold text-white/95 backdrop-blur-sm">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    <span>KKU · COMPUTING</span>
                  </span>
                </div>

                <!-- Overlapping Portrait Profile Picture Box (Straddling Left Split Line) -->
                <div id="vidPhotoFrame" class="vid-photo-frame flex items-center justify-center">
                  <img id="vidPhotoImg" src="" alt="Profile" class="hidden w-full h-full object-cover" referrerpolicy="no-referrer" />
                  <div id="vidPhotoFallback" class="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-indigo-500/80 via-slate-800 to-slate-900 text-white font-bold text-2xl sm:text-3xl">
                    C
                  </div>
                </div>

                <!-- Lower Dark Half: 2-Column Info Grid to the Right of Profile Photo -->
                <div class="absolute inset-x-0 bottom-0 top-[51%] pl-[35.5%] pr-[5.5%] py-[3.2%] z-10 flex flex-col justify-center">
                  <div class="grid grid-cols-12 gap-x-3 gap-y-2.5 sm:gap-y-3 items-end">
                    <!-- Row 1 Left: Name -->
                    <div class="col-span-7 min-w-0 vid-field-line">
                      <div class="font-poppins text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/45 leading-none mb-1">
                        Name
                      </div>
                      <div id="vidMemberName" class="text-[11px] sm:text-[13px] font-bold text-white truncate leading-tight">
                        -
                      </div>
                    </div>

                    <!-- Row 1 Right: Comsan ID -->
                    <div class="col-span-5 min-w-0 vid-field-line">
                      <div class="font-poppins text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/45 leading-none mb-1">
                        Comsan ID
                      </div>
                      <div id="vidComsanId" class="font-mono text-[10.5px] sm:text-[12px] font-bold tracking-wider text-indigo-300 truncate leading-tight">
                        COMSAN-01
                      </div>
                    </div>

                    <!-- Row 2 Left: Student ID -->
                    <div class="col-span-7 min-w-0 vid-field-line">
                      <div class="font-poppins text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/45 leading-none mb-1">
                        Student ID
                      </div>
                      <div id="vidStudentId" class="font-mono text-[10.5px] sm:text-[12px] font-semibold tracking-wider text-white/90 truncate leading-tight">
                        -
                      </div>
                    </div>

                    <!-- Row 2 Right: Position -->
                    <div class="col-span-5 min-w-0 vid-field-line">
                      <div class="font-poppins text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/45 leading-none mb-1">
                        Position
                      </div>
                      <div id="vidPosition" class="text-[10.5px] sm:text-[12px] font-semibold text-white/95 truncate leading-tight">
                        สมาชิกชมรม
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- ======================================================= -->
              <!-- BACK FACE (Personal Check-in QR Code & Club Emblem)     -->
              <!-- ======================================================= -->
              <div class="vid-face vid-face-back bg-[#1a1c22]">
                <!-- Subtle Metallic Magnetic Stripe across top -->
                <div class="absolute inset-x-0 top-[11%] h-[16%] bg-gradient-to-r from-[#0e1015] via-[#262a35] to-[#0e1015] border-y border-white/10"></div>
                <div id="vidBackGlare" class="vid-glare"></div>

                <div class="relative z-10 h-full w-full px-[6%] pt-[32%] pb-[5.5%] flex items-center justify-between gap-4">
                  <!-- Left: Personal Check-in QR Code -->
                  <div class="flex flex-col items-center gap-1.5 shrink-0">
                    <div class="p-2 rounded-2xl bg-white shadow-lg ring-2 ring-white/20">
                      <div id="vidBackQrBox" class="w-[84px] h-[84px] sm:w-[98px] sm:h-[98px] flex items-center justify-center"></div>
                    </div>
                    <span class="font-mono text-[9px] text-white/60 tracking-widest">SCAN TO CHECK-IN</span>
                  </div>

                  <!-- Right: Official Club & Member Info -->
                  <div class="flex-1 min-w-0 h-full flex flex-col justify-between text-right py-0.5">
                    <div class="flex items-center justify-end gap-2">
                      <div class="min-w-0">
                        <div class="font-poppins font-bold text-xs sm:text-sm text-white tracking-tight">Meeting by Comsan</div>
                        <div class="text-[9px] sm:text-[10px] text-white/60 leading-tight">ชมรมคมสัน · วิทยาลัยการคอมพิวเตอร์ มข.</div>
                      </div>
                      <div class="w-8 h-8 rounded-lg bg-white p-1 shrink-0 shadow-sm flex items-center justify-center">
                        <img src="/kku_logo.png" alt="KKU" class="w-full h-full object-contain" />
                      </div>
                    </div>

                    <div class="space-y-1 text-[10px] sm:text-[11px] text-white/75">
                      <div id="vidBackNickname" class="font-bold text-white truncate">-</div>
                      <div id="vidBackMeta" class="text-[9.5px] sm:text-[10px] text-white/60 truncate">-</div>
                      <div id="vidBackEmail" class="font-mono text-[9px] text-indigo-300/90 truncate">-</div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>

        <!-- Bottom Action Controls -->
        <div class="w-full flex items-center justify-center gap-2.5 flex-wrap px-1">
          <button type="button" id="btnVidFlip" onclick="flipVirtualIdCard()"
            class="px-4 py-2.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 font-bold text-xs shadow-lg inline-flex items-center gap-2 transition active:scale-95 cursor-pointer">
            <i data-lucide="qr-code" class="w-4 h-4 text-indigo-600"></i>
            <span id="btnVidFlipLabel">พลิกดู QR เช็คชื่อ</span>
          </button>

          <button type="button" id="btnVidGyro" onclick="toggleVirtualIdGyro()"
            class="px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs backdrop-blur-md inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer">
            <i data-lucide="smartphone" class="w-3.5 h-3.5 text-indigo-300"></i>
            <span id="btnVidGyroLabel">เอียงมือถือ 3D</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    bindCardTiltEvents();
    return modal;
  }

  function bindCardTiltEvents() {
    const wrapper = document.getElementById('vidTiltWrapper');
    if (!wrapper || wrapper.dataset.tiltBound === '1') return;
    wrapper.dataset.tiltBound = '1';

    const applyPointerCoords = (clientX, clientY) => {
      const rect = wrapper.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const maxAngle = 16;
      _tilt.targetY = (px - 0.5) * (maxAngle * 2);
      _tilt.targetX = (0.5 - py) * (maxAngle * 2);
      _tilt.targetGlareX = px * 100;
      _tilt.targetGlareY = py * 100;
      _tilt.targetGlareOpacity = 0.72;
    };

    wrapper.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !_gyroActive) {
        applyPointerCoords(e.clientX, e.clientY);
      }
    });

    wrapper.addEventListener('pointerdown', (e) => {
      _isDraggingTilt = true;
      try { wrapper.setPointerCapture(e.pointerId); } catch (err) {}
      applyPointerCoords(e.clientX, e.clientY);
    });

    wrapper.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !_gyroActive) {
        applyPointerCoords(e.clientX, e.clientY);
      } else if (_isDraggingTilt) {
        applyPointerCoords(e.clientX, e.clientY);
      }
    });

    const resetTilt = (e) => {
      _isDraggingTilt = false;
      if (e && e.pointerId !== undefined) {
        try { wrapper.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (!_gyroActive) {
        _tilt.targetX = 0;
        _tilt.targetY = 0;
        _tilt.targetGlareX = 50;
        _tilt.targetGlareY = 35;
        _tilt.targetGlareOpacity = 0;
      }
    };

    wrapper.addEventListener('pointerup', resetTilt);
    wrapper.addEventListener('pointercancel', resetTilt);
    wrapper.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') resetTilt();
    });
  }

  function handleDeviceOrientation(ev) {
    if (!_isOpen || !_gyroActive) return;
    const beta = typeof ev.beta === 'number' ? ev.beta : 0;   // front-back tilt [-180, 180]
    const gamma = typeof ev.gamma === 'number' ? ev.gamma : 0; // left-right tilt [-90, 90]
    // Neutral phone holding pitch ~42 deg
    const clampedY = Math.max(-18, Math.min(18, gamma * 0.65));
    const clampedX = Math.max(-16, Math.min(16, (42 - beta) * 0.45));
    _tilt.targetX = clampedX;
    _tilt.targetY = clampedY;
    _tilt.targetGlareX = 50 + (clampedY / 18) * 35;
    _tilt.targetGlareY = 50 - (clampedX / 16) * 35;
    _tilt.targetGlareOpacity = 0.65;
  }

  function startTiltAnimationLoop() {
    if (_rafId) return;
    const step = () => {
      if (!_isOpen) {
        _rafId = null;
        return;
      }
      const ease = 0.14;
      _tilt.curX += (_tilt.targetX - _tilt.curX) * ease;
      _tilt.curY += (_tilt.targetY - _tilt.curY) * ease;
      _tilt.glareX += (_tilt.targetGlareX - _tilt.glareX) * ease;
      _tilt.glareY += (_tilt.targetGlareY - _tilt.glareY) * ease;
      _tilt.glareOpacity += (_tilt.targetGlareOpacity - _tilt.glareOpacity) * ease;

      const wrapper = document.getElementById('vidTiltWrapper');
      if (wrapper) {
        wrapper.style.transform = `rotateX(${_tilt.curX.toFixed(2)}deg) rotateY(${_tilt.curY.toFixed(2)}deg)`;
      }

      const glareStyle = `radial-gradient(circle at ${_tilt.glareX.toFixed(1)}% ${_tilt.glareY.toFixed(1)}%, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.16) 28%, transparent 64%)`;
      const frontGlare = document.getElementById('vidFrontGlare');
      const backGlare = document.getElementById('vidBackGlare');
      if (frontGlare) {
        frontGlare.style.background = glareStyle;
        frontGlare.style.opacity = _tilt.glareOpacity.toFixed(3);
      }
      if (backGlare) {
        backGlare.style.background = glareStyle;
        backGlare.style.opacity = (_tilt.glareOpacity * 0.7).toFixed(3);
      }

      const frontHolo = document.getElementById('vidFrontHolo');
      if (frontHolo) {
        const bgPosX = (50 + _tilt.curY * 2.2).toFixed(1);
        const bgPosY = (50 + _tilt.curX * 2.2).toFixed(1);
        frontHolo.style.backgroundPosition = `${bgPosX}% ${bgPosY}%`;
      }

      _rafId = requestAnimationFrame(step);
    };
    _rafId = requestAnimationFrame(step);
  }

  function stopTiltAnimationLoop() {
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function populateVirtualIdCard() {
    const user = getCurrentMemberData();
    const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.nickname || 'สมาชิกชมรม';
    const nickPart = user.nickname ? ` (${user.nickname})` : '';
    const displayName = `${fullName}${nickPart}`;
    const comsanId = user.id || 'COMSAN-01';
    const studentId = user.studentId || '-';
    const position = user.position || (user.isAdmin ? 'ผู้ดูแลระบบ' : 'สมาชิกชมรม');

    const nameEl = document.getElementById('vidMemberName');
    const idEl = document.getElementById('vidComsanId');
    const sidEl = document.getElementById('vidStudentId');
    const posEl = document.getElementById('vidPosition');
    const photoImg = document.getElementById('vidPhotoImg');
    const photoFallback = document.getElementById('vidPhotoFallback');
    const backNick = document.getElementById('vidBackNickname');
    const backMeta = document.getElementById('vidBackMeta');
    const backEmail = document.getElementById('vidBackEmail');

    if (nameEl) nameEl.textContent = displayName;
    if (idEl) idEl.textContent = comsanId;
    if (sidEl) sidEl.textContent = studentId;
    if (posEl) posEl.textContent = position;
    if (backNick) backNick.textContent = `${fullName}${user.nickname ? ' · ' + user.nickname : ''}`;

    const metaParts = [];
    if (user.year) metaParts.push(`ชั้นปี ${user.year}`);
    if (user.major) metaParts.push(user.major);
    if (backMeta) backMeta.textContent = metaParts.join(' · ') || 'สมาชิกชมรมสันทนาการ มข.';
    if (backEmail) backEmail.textContent = user.email || comsanId;

    const photoUrl = getMemberPhotoUrl(user);
    if (photoImg && photoFallback) {
      if (photoUrl) {
        photoImg.src = photoUrl;
        photoImg.classList.remove('hidden');
        photoFallback.classList.add('hidden');
        photoImg.onerror = () => {
          photoImg.classList.add('hidden');
          photoFallback.classList.remove('hidden');
        };
      } else {
        photoImg.classList.add('hidden');
        photoFallback.classList.remove('hidden');
      }
      const ch = (user.nickname || user.firstName || 'C').charAt(0).toUpperCase();
      photoFallback.textContent = ch;
    }

    // Generate personal check-in QR code on the back
    const qrBox = document.getElementById('vidBackQrBox');
    if (qrBox && typeof QRCode !== 'undefined') {
      qrBox.innerHTML = '';
      try {
        new QRCode(qrBox, {
          text: comsanId,
          width: 92,
          height: 92,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: QRCode.CorrectLevel.M
        });
      } catch (err) {
        console.warn('Virtual ID QR render warning:', err);
      }
    }
  }

  function openVirtualIdCardModal() {
    const modal = ensureModalDom();
    _isOpen = true;
    _isFlipped = false;

    const flipper = document.getElementById('vidFlipper');
    const flipLabel = document.getElementById('btnVidFlipLabel');
    if (flipper) flipper.classList.remove('is-flipped');
    if (flipLabel) flipLabel.textContent = 'พลิกดู QR เช็คชื่อ';

    // Hide Gyro button on desktop devices that don't expose DeviceOrientationEvent
    const gyroBtn = document.getElementById('btnVidGyro');
    const supportsGyro = typeof window.DeviceOrientationEvent !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (gyroBtn) gyroBtn.classList.toggle('hidden', !supportsGyro);

    _tilt.curX = 0; _tilt.curY = 0;
    _tilt.targetX = 0; _tilt.targetY = 0;
    _tilt.glareOpacity = 0; _tilt.targetGlareOpacity = 0;

    populateVirtualIdCard();

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

    startTiltAnimationLoop();

    // Subtle welcome shimmer tilt on open so user immediately sees the 3D effect
    _tilt.targetY = 9;
    _tilt.targetX = 5;
    _tilt.targetGlareX = 68;
    _tilt.targetGlareY = 30;
    _tilt.targetGlareOpacity = 0.55;
    setTimeout(() => {
      if (_isOpen && !_isDraggingTilt && !_gyroActive) {
        _tilt.targetY = 0;
        _tilt.targetX = 0;
        _tilt.targetGlareOpacity = 0;
      }
    }, 620);
  }

  function closeVirtualIdCardModal() {
    const modal = document.getElementById('virtualIdCardModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    _isOpen = false;
    _isDraggingTilt = false;
    if (_gyroActive) {
      _gyroActive = false;
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
      updateGyroButtonUi();
    }
    stopTiltAnimationLoop();
  }

  function flipVirtualIdCard() {
    _isFlipped = !_isFlipped;
    const flipper = document.getElementById('vidFlipper');
    const flipLabel = document.getElementById('btnVidFlipLabel');
    if (flipper) flipper.classList.toggle('is-flipped', _isFlipped);
    if (flipLabel) flipLabel.textContent = _isFlipped ? 'พลิกกลับหน้าบัตร' : 'พลิกดู QR เช็คชื่อ';
  }

  function updateGyroButtonUi() {
    const btn = document.getElementById('btnVidGyro');
    const label = document.getElementById('btnVidGyroLabel');
    if (!btn || !label) return;
    if (_gyroActive) {
      btn.className = 'px-4 py-2.5 rounded-full bg-indigo-500 text-white border border-indigo-400 font-bold text-xs shadow-md inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer';
      label.textContent = 'กำลังใช้ไจโรสโคป 3D';
    } else {
      btn.className = 'px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs backdrop-blur-md inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer';
      label.textContent = 'เอียงมือถือ 3D';
    }
  }

  async function toggleVirtualIdGyro() {
    if (_gyroActive) {
      _gyroActive = false;
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
      _tilt.targetX = 0;
      _tilt.targetY = 0;
      _tilt.targetGlareOpacity = 0;
      updateGyroButtonUi();
      return;
    }

    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          if (typeof showToast === 'function') showToast('ไม่ได้รับอนุญาตให้เข้าถึงเซ็นเซอร์การเอียงเครื่อง', 'warning');
          return;
        }
      }
      _gyroActive = true;
      window.addEventListener('deviceorientation', handleDeviceOrientation);
      updateGyroButtonUi();
    } catch (err) {
      if (typeof showToast === 'function') showToast('อุปกรณ์นี้ไม่รองรับเซ็นเซอร์ไจโรสโคป (สามารถใช้นิ้วลากบนบัตรแทนได้)', 'info');
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _isOpen) closeVirtualIdCardModal();
  });

  window.openVirtualIdCardModal = openVirtualIdCardModal;
  window.closeVirtualIdCardModal = closeVirtualIdCardModal;
  window.flipVirtualIdCard = flipVirtualIdCard;
  window.toggleVirtualIdGyro = toggleVirtualIdGyro;
})();
