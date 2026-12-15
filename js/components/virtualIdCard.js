/**
 * COMSAN Meeting System - Interactive 3D Tilt Virtual Member ID Card (60-120fps GPU Optimized)
 * Pure GPU compositor transforms (zero per-frame paint/backdrop-filter repaints during tilt/flip).
 * Two-tone frosted metallic & matte obsidian design with overlapping portrait photo and 180-deg QR flip.
 */

(function () {
  'use strict';

  let _isOpen = false;
  let _isFlipped = false;
  let _gyroActive = false;
  let _rafId = null;
  let _isDraggingTilt = false;

  // Cached DOM refs while modal is open (avoids getElementById inside RAF)
  let _elWrapper = null;
  let _elFrontGlare = null;
  let _elBackGlare = null;

  // Spring-damped tilt state
  const _tilt = {
    curX: 0,
    curY: 0,
    targetX: 0,
    targetY: 0,
    glareX: 0,       // percentage offset [-28 .. +28]
    glareY: 0,       // percentage offset [-28 .. +28]
    targetGlareX: 0,
    targetGlareY: 0,
    glareOpacity: 0,
    targetGlareOpacity: 0
  };

  function injectStylesOnce() {
    const prev = document.getElementById('comsanVirtualIdCardStyles');
    if (prev) prev.remove();
    const style = document.createElement('style');
    style.id = 'comsanVirtualIdCardStyles';
    style.textContent = `
      .vid-scene {
        perspective: 1100px;
        -webkit-perspective: 1100px;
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
        will-change: transform;
        transition: transform 0.52s cubic-bezier(0.22, 1, 0.36, 1);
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
        transform: translateZ(0);
        box-shadow:
          0 24px 54px -14px rgba(0, 0, 0, 0.62),
          0 0 0 1px rgba(255, 255, 255, 0.22),
          inset 0 1px 0 rgba(255, 255, 255, 0.38);
      }
      .vid-face-back {
        transform: rotateY(180deg) translateZ(0);
      }

      /* Upper Half: Pre-composited Frosted Metallic Glass (zero live backdrop-filter cost!) */
      .vid-top-surface {
        position: absolute;
        inset: 0 0 49% 0;
        background:
          radial-gradient(ellipse 36% 72% at 49% 94%, rgba(239, 68, 68, 0.44) 0%, rgba(245, 158, 11, 0.34) 36%, rgba(99, 102, 241, 0.14) 62%, transparent 80%),
          radial-gradient(ellipse 42% 85% at 88% 12%, rgba(255, 255, 255, 0.62) 0%, rgba(226, 232, 240, 0.22) 55%, transparent 80%),
          linear-gradient(108deg, #5c626e 0%, #7d8492 34%, #9aa1ae 49%, #d5d9e2 63%, #e5e8ef 82%, #d2d7e0 100%);
        border-bottom: 1px solid rgba(255, 255, 255, 0.24);
      }
      /* Subtle frosted vertical light diffusion seam matching Untitled reference */
      .vid-top-surface::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(
          90deg,
          rgba(255, 255, 255, 0.04) 0%,
          rgba(255, 255, 255, 0.00) 48%,
          rgba(255, 255, 255, 0.32) 60%,
          rgba(255, 255, 255, 0.14) 100%
        );
        pointer-events: none;
      }

      /* Lower Half: Rich Matte Obsidian Finish */
      .vid-bottom-matte {
        position: absolute;
        inset: 51% 0 0 0;
        background: linear-gradient(180deg, #2d2f36 0%, #1d1f25 100%);
      }

      /* Overlapping Portrait Photo Box (Straddling Left Horizontal Split Line) */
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
          0 10px 22px -6px rgba(0, 0, 0, 0.52),
          0 0 0 1px rgba(15, 23, 42, 0.32);
        z-index: 12;
      }

      /* GPU-only Moving Specular Glare (translated via transform3d, zero paint!) */
      .vid-glare-layer {
        position: absolute;
        width: 170%;
        height: 170%;
        top: -35%;
        left: -35%;
        pointer-events: none;
        z-index: 25;
        will-change: transform, opacity;
        opacity: 0;
        background:
          radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.36) 0%, rgba(199, 210, 254, 0.16) 24%, rgba(255, 255, 255, 0.04) 44%, transparent 62%);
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
    modal.className = 'fixed inset-0 z-[95] hidden items-center justify-center p-4 select-none';

    modal.innerHTML = `
      <!-- Separate Static Blurred Backdrop Layer (cached once by GPU, zero lag during 3D card motion) -->
      <div onclick="closeVirtualIdCardModal()"
        class="fixed inset-0 bg-slate-950/70 backdrop-blur-md -z-10"
        style="contain: strict; transform: translateZ(0);"></div>

      <div class="relative z-10 w-full max-w-[460px] flex flex-col items-center gap-5" style="isolation: isolate; transform: translateZ(0);">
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
              <!-- FRONT FACE (Wireframe Layout + Frosted Glass Bank Style)-->
              <!-- ======================================================= -->
              <div class="vid-face vid-face-front">
                <div class="vid-top-surface"></div>
                <div class="vid-bottom-matte"></div>

                <!-- Pure GPU-translated Specular Glare -->
                <div id="vidFrontGlare" class="vid-glare-layer"></div>

                <!-- Upper Half Header Branding -->
                <div class="relative z-10 flex items-start justify-between px-[6.2%] pt-[5.2%]">
                  <div class="flex items-center gap-2">
                    <span class="font-poppins font-extrabold text-[17px] sm:text-[19px] tracking-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.28)]">
                      COMSAN.
                    </span>
                    <span class="px-1.5 py-0.5 rounded-md bg-black/25 border border-white/25 text-[8px] sm:text-[9px] font-poppins font-semibold tracking-widest text-white/95 uppercase">
                      MEMBER ID
                    </span>
                  </div>
                  <!-- Contactless NFC Wave Icon -->
                  <div class="flex items-center text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.18)]">
                    <svg viewBox="0 0 24 24" class="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">
                      <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                      <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                      <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
                    </svg>
                  </div>
                </div>

                <!-- Club Badge sitting above split line on the right -->
                <div class="absolute right-[6.2%] top-[36.5%] z-10 text-right pointer-events-none">
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/28 border border-white/25 text-[8.5px] sm:text-[9.5px] font-semibold text-white/95">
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
                <div class="absolute inset-x-0 top-[11%] h-[16%] bg-gradient-to-r from-[#0e1015] via-[#262a35] to-[#0e1015] border-y border-white/10"></div>
                <div id="vidBackGlare" class="vid-glare-layer"></div>

                <div class="relative z-10 h-full w-full px-[6%] pt-[32%] pb-[5.5%] flex items-center justify-between gap-4">
                  <!-- Left: Personal Check-in QR Code -->
                  <div class="flex flex-col items-center gap-1.5 shrink-0">
                    <div class="p-2 rounded-2xl bg-white shadow-md ring-2 ring-white/20">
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
            class="px-4 py-2.5 rounded-full bg-white/14 hover:bg-white/22 text-white border border-white/20 font-semibold text-xs inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer">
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

  function wakeTiltLoop() {
    if (!_isOpen || _rafId) return;
    _rafId = requestAnimationFrame(stepTiltAnimation);
  }

  function stepTiltAnimation() {
    if (!_isOpen) {
      _rafId = null;
      return;
    }

    const ease = 0.18;
    _tilt.curX += (_tilt.targetX - _tilt.curX) * ease;
    _tilt.curY += (_tilt.targetY - _tilt.curY) * ease;
    _tilt.glareX += (_tilt.targetGlareX - _tilt.glareX) * ease;
    _tilt.glareY += (_tilt.targetGlareY - _tilt.glareY) * ease;
    _tilt.glareOpacity += (_tilt.targetGlareOpacity - _tilt.glareOpacity) * ease;

    if (_elWrapper) {
      _elWrapper.style.transform = `rotateX(${_tilt.curX.toFixed(2)}deg) rotateY(${_tilt.curY.toFixed(2)}deg)`;
    }

    // Pure GPU transform3d + opacity on pre-painted glare layer (ZERO repaints!)
    const gx = _tilt.glareX.toFixed(2);
    const gy = _tilt.glareY.toFixed(2);
    const gOp = _tilt.glareOpacity.toFixed(3);
    if (_elFrontGlare) {
      _elFrontGlare.style.transform = `translate3d(${gx}%, ${gy}%, 0)`;
      _elFrontGlare.style.opacity = gOp;
    }
    if (_elBackGlare) {
      _elBackGlare.style.transform = `translate3d(${(-_tilt.glareX).toFixed(2)}%, ${gy}%, 0)`;
      _elBackGlare.style.opacity = (_tilt.glareOpacity * 0.65).toFixed(3);
    }

    // Sleep RAF loop automatically once settled so idle CPU/GPU usage is 0%
    const settled =
      Math.abs(_tilt.targetX - _tilt.curX) < 0.03 &&
      Math.abs(_tilt.targetY - _tilt.curY) < 0.03 &&
      Math.abs(_tilt.targetGlareX - _tilt.glareX) < 0.05 &&
      Math.abs(_tilt.targetGlareY - _tilt.glareY) < 0.05 &&
      Math.abs(_tilt.targetGlareOpacity - _tilt.glareOpacity) < 0.005;

    if (settled) {
      _tilt.curX = _tilt.targetX;
      _tilt.curY = _tilt.targetY;
      _tilt.glareX = _tilt.targetGlareX;
      _tilt.glareY = _tilt.targetGlareY;
      _tilt.glareOpacity = _tilt.targetGlareOpacity;
      if (_elWrapper) {
        _elWrapper.style.transform = `rotateX(${_tilt.curX.toFixed(2)}deg) rotateY(${_tilt.curY.toFixed(2)}deg)`;
      }
      _rafId = null;
      return;
    }

    _rafId = requestAnimationFrame(stepTiltAnimation);
  }

  function stopTiltAnimationLoop() {
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  }

  function bindCardTiltEvents() {
    const wrapper = document.getElementById('vidTiltWrapper');
    if (!wrapper || wrapper.dataset.tiltBound === '1') return;
    wrapper.dataset.tiltBound = '1';

    let cachedRect = null;

    const applyPointerCoords = (clientX, clientY) => {
      const rect = cachedRect || wrapper.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const maxAngle = 15;
      _tilt.targetY = (px - 0.5) * (maxAngle * 2);
      _tilt.targetX = (0.5 - py) * (maxAngle * 2);
      _tilt.targetGlareX = (px - 0.5) * 48;
      _tilt.targetGlareY = (py - 0.5) * 48;
      _tilt.targetGlareOpacity = 0.85;
      wakeTiltLoop();
    };

    wrapper.addEventListener('pointerenter', (e) => {
      cachedRect = wrapper.getBoundingClientRect();
      if (e.pointerType === 'mouse' && !_gyroActive) {
        applyPointerCoords(e.clientX, e.clientY);
      }
    });

    wrapper.addEventListener('pointerdown', (e) => {
      cachedRect = wrapper.getBoundingClientRect();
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
      cachedRect = null;
      _isDraggingTilt = false;
      if (e && e.pointerId !== undefined) {
        try { wrapper.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (!_gyroActive) {
        _tilt.targetX = 0;
        _tilt.targetY = 0;
        _tilt.targetGlareX = 0;
        _tilt.targetGlareY = 0;
        _tilt.targetGlareOpacity = 0;
        wakeTiltLoop();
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
    const beta = typeof ev.beta === 'number' ? ev.beta : 0;
    const gamma = typeof ev.gamma === 'number' ? ev.gamma : 0;
    const clampedY = Math.max(-16, Math.min(16, gamma * 0.6));
    const clampedX = Math.max(-14, Math.min(14, (42 - beta) * 0.42));
    _tilt.targetX = clampedX;
    _tilt.targetY = clampedY;
    _tilt.targetGlareX = (clampedY / 16) * 24;
    _tilt.targetGlareY = -(clampedX / 14) * 24;
    _tilt.targetGlareOpacity = 0.78;
    wakeTiltLoop();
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

    const qrBox = document.getElementById('vidBackQrBox');
    if (qrBox && typeof QRCode !== 'undefined') {
      if (qrBox.dataset.renderedId !== comsanId || qrBox.children.length === 0) {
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
          qrBox.dataset.renderedId = comsanId;
        } catch (err) {
          console.warn('Virtual ID QR render warning:', err);
        }
      }
    }
  }

  function openVirtualIdCardModal() {
    const modal = ensureModalDom();
    _isOpen = true;
    _isFlipped = false;

    _elWrapper = document.getElementById('vidTiltWrapper');
    _elFrontGlare = document.getElementById('vidFrontGlare');
    _elBackGlare = document.getElementById('vidBackGlare');

    const flipper = document.getElementById('vidFlipper');
    const flipLabel = document.getElementById('btnVidFlipLabel');
    if (flipper) flipper.classList.remove('is-flipped');
    if (flipLabel) flipLabel.textContent = 'พลิกดู QR เช็คชื่อ';

    const gyroBtn = document.getElementById('btnVidGyro');
    const supportsGyro = typeof window.DeviceOrientationEvent !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (gyroBtn) gyroBtn.classList.toggle('hidden', !supportsGyro);

    _tilt.curX = 0; _tilt.curY = 0;
    _tilt.targetX = 0; _tilt.targetY = 0;
    _tilt.glareX = 0; _tilt.glareY = 0;
    _tilt.targetGlareX = 0; _tilt.targetGlareY = 0;
    _tilt.glareOpacity = 0; _tilt.targetGlareOpacity = 0;
    if (_elWrapper) _elWrapper.style.transform = 'rotateX(0deg) rotateY(0deg)';

    populateVirtualIdCard();

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

    // Quick subtle welcome shimmer
    _tilt.targetY = 8;
    _tilt.targetX = 4;
    _tilt.targetGlareX = 16;
    _tilt.targetGlareY = -12;
    _tilt.targetGlareOpacity = 0.65;
    wakeTiltLoop();
    setTimeout(() => {
      if (_isOpen && !_isDraggingTilt && !_gyroActive) {
        _tilt.targetY = 0;
        _tilt.targetX = 0;
        _tilt.targetGlareX = 0;
        _tilt.targetGlareY = 0;
        _tilt.targetGlareOpacity = 0;
        wakeTiltLoop();
      }
    }, 520);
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
    // Reset tilt gently during flip so rotation stays buttery smooth
    if (!_gyroActive) {
      _tilt.targetX = 0;
      _tilt.targetY = 0;
      _tilt.targetGlareOpacity = 0;
      wakeTiltLoop();
    }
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
      btn.className = 'px-4 py-2.5 rounded-full bg-white/14 hover:bg-white/22 text-white border border-white/20 font-semibold text-xs inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer';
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
      wakeTiltLoop();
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
