/**
 * Meeting System - Interactive 3D Tilt Virtual ID Card & Smart QR Scanner (60-120fps GPU Optimized)
 * - Dynamic active organization branding & animated floating bubble header tinted by org.color
 * - Crisp square-framed personal identity QR code (?vid=<id>&org=<orgId>)
 * - 3D spin-and-bounce card reveal animation when scanning any member's QR code
 * - Multi-purpose Smart Camera QR Scanner (Member ID Card, Meeting Check-in, URLs, Text, Image Upload)
 */

(function () {
  'use strict';

  let _isOpen = false;
  let _isFlipped = false;
  let _rafId = null;
  let _vidCloseTimer = null;
  let _isDraggingTilt = false;
  let _viewingUser = null;
  let _viewingOrg = null;
  let _isScannedView = false;

  // Cached DOM refs while modal is open
  let _elWrapper = null;
  let _elFrontGlare = null;
  let _elBackGlare = null;

  // Smart QR & NFC Scanner state
  let _scannerInstance = null;
  let _isScannerRunning = false;
  let _scannerFacingMode = 'environment';
  let _scannerTorchOn = false;
  let _scannerHandlingResult = false;
  let _scannerMode = 'QR'; // 'QR' | 'NFC'
  let _scannerAutoCheckin = false;

  // Web NFC state (shared AbortController cleanup so link & scan never collide)
  let _nfcLinkAbort = null;
  let _nfcLinkScanning = false;
  let _nfcScanAbort = null;
  let _nfcScanListening = false;
  let _nfcContinuousMode = true;
  let _nfcLastUid = '';
  let _nfcLastTapTs = 0;
  let _nfcHandlingTap = false;
  let _nfcAutoReturnTimer = null;
  let _nfcAutoReturnActive = false;
  let _nfcSessionLog = [];

  function isMeetingLiveNow() {
    const m = window.appState && window.appState.meeting;
    return Boolean(m && m.isStarted && !m.isEnded);
  }

  function isAdminViewNow() {
    return Boolean(window.isAdminAuthenticated && window.currentRole === 'ADMIN');
  }

  function getNfcStartButtonLabel() {
    if (_nfcScanListening) {
      return isAdminViewNow() && _nfcContinuousMode ? 'หยุดโหมด NFC ค้างไว้' : 'หยุดอ่าน NFC';
    }
    return isAdminViewNow() && _nfcContinuousMode ? 'เปิด NFC ค้างไว้' : 'เปิด NFC';
  }

  // Spring-damped tilt state
  const _tilt = {
    curX: 0,
    curY: 0,
    targetX: 0,
    targetY: 0,
    glareX: 0,
    glareY: 0,
    targetGlareX: 0,
    targetGlareY: 0,
    glareOpacity: 0,
    targetGlareOpacity: 0
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =========================================================================
  // DYNAMIC ORGANIZATION COLOR PALETTE HELPERS
  // =========================================================================
  function parseHexColor(hex) {
    const clean = String(hex || '#4f46e5').trim().replace('#', '');
    let full = clean;
    if (clean.length === 3) {
      full = clean.split('').map(c => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(full)) {
      return { r: 79, g: 70, b: 229 };
    }
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16)
    };
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function buildOrgThemeTokens(hexColor) {
    const { r, g, b } = parseHexColor(hexColor);
    const { h, s, l } = rgbToHsl(r, g, b);
    const baseSat = Math.max(52, Math.min(92, s || 72));
    const deepL = Math.max(20, Math.min(34, l - 18));
    const midL = Math.max(36, Math.min(52, l));
    const brightL = Math.max(54, Math.min(68, l + 12));
    const accentHue = (h + 32) % 360;
    const coolHue = (h + 330) % 360;

    return {
      hex: hexColor || '#4f46e5',
      bgGradient: `linear-gradient(135deg, hsl(${h} ${baseSat}% ${deepL}%) 0%, hsl(${h} ${baseSat}% ${midL}%) 52%, hsl(${accentHue} ${Math.min(95, baseSat + 6)}% ${brightL}%) 100%)`,
      bubble1: `radial-gradient(circle, rgba(255,255,255,0.62) 0%, hsl(${h} ${baseSat}% ${brightL}%) 62%, transparent 100%)`,
      bubble2: `radial-gradient(circle, rgba(255,255,255,0.58) 0%, hsl(${accentHue} 90% 62%) 58%, transparent 100%)`,
      bubble3: `radial-gradient(circle, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.18) 55%, transparent 100%)`,
      bubble4: `radial-gradient(circle, hsl(${coolHue} 86% 64%) 0%, rgba(255,255,255,0.22) 58%, transparent 100%)`,
      accentText: `hsl(${h} 90% 78%)`,
      badgeBg: `rgba(${r}, ${g}, ${b}, 0.24)`
    };
  }

  function getActiveOrganization(orgIdOverride) {
    if (window.OrgManager) {
      if (orgIdOverride && typeof window.OrgManager.getOrganizationById === 'function') {
        const found = window.OrgManager.getOrganizationById(orgIdOverride);
        if (found) return found;
      }
      if (typeof window.OrgManager.getActiveOrg === 'function') {
        const active = window.OrgManager.getActiveOrg();
        if (active) return active;
      }
    }
    return {
      id: 'org_comsan',
      name: 'ชมรมคมสัน',
      shortName: 'COMSAN',
      subtitle: 'ชมรมสันทนาการ วิทยาลัยการคอมพิวเตอร์ มข.',
      badge: 'ชมรม',
      color: '#4f46e5',
      logoUrl: ''
    };
  }

  function getAllKnownUsers() {
    const map = new Map();
    const stateUsers = Array.isArray(window.appState?.users) ? window.appState.users : [];
    stateUsers.forEach(u => {
      if (u && u.id) map.set(String(u.id).toUpperCase(), u);
    });
    const regUsers = Array.isArray(window._globalAccountsRegistry?.approvedAccounts)
      ? window._globalAccountsRegistry.approvedAccounts
      : [];
    regUsers.forEach(u => {
      if (u && u.id && !map.has(String(u.id).toUpperCase())) {
        map.set(String(u.id).toUpperCase(), u);
      }
    });
    return Array.from(map.values());
  }

  function supportsWebNfc() {
    return typeof window !== 'undefined' && 'NDEFReader' in window;
  }

  function normalizeNfcUid(raw) {
    return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function cleanNfcCompareKey(raw) {
    return normalizeNfcUid(raw).replace(/[:\-]/g, '');
  }

  function formatNfcUidDisplay(uid) {
    const clean = normalizeNfcUid(uid);
    if (!clean) return '-';
    if (clean.includes(':')) return clean;
    if (/^[0-9A-F]{8,20}$/.test(clean) && clean.length % 2 === 0) {
      return clean.match(/.{1,2}/g).join(':');
    }
    return clean;
  }

  function extractNfcUidFromEvent(event) {
    if (!event) return '';
    if (event.serialNumber && String(event.serialNumber).trim()) {
      return normalizeNfcUid(event.serialNumber);
    }
    try {
      const records = event.message && Array.isArray(event.message.records) ? event.message.records : [];
      for (const rec of records) {
        if (rec && rec.data) {
          const dec = new TextDecoder(rec.encoding || 'utf-8');
          const txt = dec.decode(rec.data).trim();
          if (txt) return normalizeNfcUid(txt);
        }
      }
    } catch (e) {}
    return '';
  }

  function findMemberByNfcUid(rawUid) {
    const key = cleanNfcCompareKey(rawUid);
    if (!key) return null;
    const users = getAllKnownUsers();
    return users.find(u => u && u.nfcUid && cleanNfcCompareKey(u.nfcUid) === key) || null;
  }

  function emitSocketAction(eventName, payload) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (res) => {
        if (settled) return;
        settled = true;
        resolve(res || { ok: false });
      };
      if (window.socket && typeof window.socket.emit === 'function') {
        const timer = setTimeout(() => {
          // Failsafe fallback if socket callback never arrives
          if (window.ActionReducer && typeof window.ActionReducer.applyAction === 'function') {
            const { state: nextState, result } = window.ActionReducer.applyAction(window.appState || {}, eventName, payload);
            if (nextState) {
              window.appState = nextState;
              if (typeof window.saveLocalState === 'function') window.saveLocalState();
            }
            done(result || { ok: true });
          } else {
            done({ ok: false, message: 'หมดเวลาเชื่อมต่อ กรุณาลองใหม่อีกครั้ง' });
          }
        }, 4000);
        window.socket.emit(eventName, payload, (res) => {
          clearTimeout(timer);
          done(res || { ok: false });
        });
      } else if (window.ActionReducer && typeof window.ActionReducer.applyAction === 'function') {
        const { state: nextState, result } = window.ActionReducer.applyAction(window.appState || {}, eventName, payload);
        if (nextState) {
          window.appState = nextState;
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
        }
        done(result || { ok: true });
      } else {
        done({ ok: false, message: 'ยังไม่ได้เชื่อมต่อระบบฐานข้อมูล' });
      }
    });
  }

  function findMemberByIdentifier(identifier) {
    if (!identifier) return null;
    const raw = String(identifier).trim();
    const upper = raw.toUpperCase();
    const lower = raw.toLowerCase();
    const users = getAllKnownUsers();
    return users.find(u =>
      String(u.id || '').trim().toUpperCase() === upper ||
      (u.studentId && String(u.studentId).trim().toUpperCase() === upper) ||
      (u.email && String(u.email).trim().toLowerCase() === lower)
    ) || null;
  }

  function getCurrentMemberData() {
    const state = window.appState || {};
    const users = Array.isArray(state.users) ? state.users : [];
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id') || '';
    const user = users.find(u => u && u.id === uid) || findMemberByIdentifier(uid) || users[0] || {
      id: uid || 'MEMBER-01',
      firstName: 'สมาชิก',
      lastName: '',
      nickname: 'Member',
      studentId: '-',
      position: 'สมาชิก',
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

  // =========================================================================
  // STYLES (GPU-ONLY 3D TILT + BUBBLE HEADER + 3D SPIN-POP ANIMATION + SCANNER)
  // =========================================================================
  function injectStylesOnce() {
    const prev = document.getElementById('comsanVirtualIdCardStyles');
    if (prev) prev.remove();
    const style = document.createElement('style');
    style.id = 'comsanVirtualIdCardStyles';
    style.textContent = `
      .vid-scene {
        perspective: 1200px;
        -webkit-perspective: 1200px;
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
          inset 0 1px 0 rgba(255, 255, 255, 0.34);
      }
      .vid-face-back {
        transform: rotateY(180deg) translateZ(0);
      }

      /* Apple Pay-style Card Reveal: spring slide-up -> hold -> slide back down */
      #virtualIdCardModal {
        opacity: 0;
        transition: opacity 0.34s cubic-bezier(0.55, 0, 0.85, 0.35);
        will-change: opacity;
      }
      #virtualIdCardModal.vid-modal-visible {
        opacity: 1;
        transition: opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      /* Exit timing (applies when sliding back down) */
      #vidModalPanel {
        transform: translate3d(0, 72vh, 0) scale(0.94);
        transition: transform 0.38s cubic-bezier(0.55, 0, 0.85, 0.35);
        will-change: transform;
      }
      /* Enter timing (springy overshoot like Apple Pay) */
      #virtualIdCardModal.vid-modal-visible #vidModalPanel {
        transform: translate3d(0, 0, 0) scale(1);
        transition: transform 0.62s cubic-bezier(0.32, 1.42, 0.52, 1);
      }

      /* Apple Wallet-style quick card swap when another NFC card is tapped while already open */
      @keyframes vidSoftPopIn {
        0% { opacity: 0; transform: translate3d(0, 36px, 0) scale(0.94); }
        100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
      }
      .vid-spin-pop-animate,
      .vid-soft-pop-animate {
        animation: vidSoftPopIn 0.36s cubic-bezier(0.32, 1.32, 0.52, 1) both;
      }

      /* Upper Half: Dynamic Organization Color + Animated Floating Bubbles */
      .vid-top-surface {
        position: absolute;
        inset: 0 0 49% 0;
        overflow: hidden;
        background: var(--vid-org-gradient, linear-gradient(135deg, #3730a3 0%, #4f46e5 52%, #6366f1 100%));
        border-bottom: 1px solid rgba(255, 255, 255, 0.22);
      }
      .vid-top-surface::after {
        content: '';
        position: absolute;
        inset: 0;
        background: radial-gradient(circle at top right, rgba(255, 255, 255, 0.22), transparent 62%);
        pointer-events: none;
        z-index: 2;
      }
      .vid-bubble {
        position: absolute;
        border-radius: 9999px;
        filter: blur(22px);
        opacity: 0.7;
        mix-blend-mode: screen;
        pointer-events: none;
        will-change: transform;
        z-index: 1;
      }
      .vid-bubble-1 {
        width: 155px;
        height: 155px;
        top: -48px;
        left: -26px;
        background: var(--vid-b1, radial-gradient(circle, rgba(255,255,255,0.58) 0%, #6366f1 65%, transparent 100%));
        animation: vidFloat1 11s ease-in-out infinite alternate;
      }
      .vid-bubble-2 {
        width: 135px;
        height: 135px;
        bottom: -44px;
        right: -18px;
        background: var(--vid-b2, radial-gradient(circle, rgba(255,255,255,0.52) 0%, #38bdf8 60%, transparent 100%));
        animation: vidFloat2 9.5s ease-in-out infinite alternate;
      }
      .vid-bubble-3 {
        width: 100px;
        height: 100px;
        top: 6%;
        left: 44%;
        background: var(--vid-b3, radial-gradient(circle, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.16) 55%, transparent 100%));
        animation: vidFloat3 13s ease-in-out infinite alternate;
      }
      .vid-bubble-4 {
        width: 120px;
        height: 120px;
        bottom: -36px;
        left: 24%;
        background: var(--vid-b4, radial-gradient(circle, #818cf8 0%, rgba(255,255,255,0.22) 60%, transparent 100%));
        animation: vidFloat4 12s ease-in-out infinite alternate;
      }

      @keyframes vidFloat1 {
        0%   { transform: translate3d(0, 0, 0) scale(1); }
        100% { transform: translate3d(42px, 16px, 0) scale(1.16); }
      }
      @keyframes vidFloat2 {
        0%   { transform: translate3d(0, 0, 0) scale(1); }
        100% { transform: translate3d(-44px, -18px, 0) scale(1.18); }
      }
      @keyframes vidFloat3 {
        0%   { transform: translate3d(0, 0, 0) scale(0.95); }
        100% { transform: translate3d(-24px, 20px, 0) scale(1.15); }
      }
      @keyframes vidFloat4 {
        0%   { transform: translate3d(0, 0, 0) scale(1); }
        100% { transform: translate3d(34px, -16px, 0) scale(1.12); }
      }

      /* Lower Half: Rich Matte Obsidian Finish */
      .vid-bottom-matte {
        position: absolute;
        inset: 51% 0 0 0;
        background: linear-gradient(180deg, #272930 0%, #17191f 100%);
      }

      /* Overlapping Portrait Photo Box */
      .vid-photo-frame {
        position: absolute;
        left: 6.2%;
        top: 24%;
        width: 25.5%;
        height: 58%;
        border-radius: 14px;
        overflow: hidden;
        background: linear-gradient(145deg, #334155 0%, #1e293b 100%);
        border: 2px solid rgba(255, 255, 255, 0.65);
        box-shadow:
          0 10px 22px -6px rgba(0, 0, 0, 0.52),
          0 0 0 1px rgba(15, 23, 42, 0.32);
        z-index: 12;
      }

      /* Crisp Square QR Code Frame (Single centered razor-sharp QR image) */
      .vid-qr-frame {
        padding: 7px;
        border-radius: 10px !important;
        background: #ffffff;
        box-shadow: 0 6px 18px -4px rgba(0, 0, 0, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.35);
      }
      .vid-qr-frame img {
        display: block;
        border-radius: 0 !important;
        width: 100%;
        height: 100%;
        object-fit: contain;
        image-rendering: pixelated;
        image-rendering: crisp-edges;
      }
      .vid-qr-frame canvas {
        display: none !important;
      }

      /* Guaranteed High-Contrast Modal Action Buttons (Light & Dark Mode) */
      #btnVidFlip {
        background: #ffffff !important;
        color: #0f172a !important;
        border: 1px solid rgba(255, 255, 255, 0.5) !important;
      }
      #btnVidFlip:hover {
        background: #f1f5f9 !important;
      }
      #btnVidOpenScanner {
        background: rgba(15, 23, 42, 0.82) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255, 255, 255, 0.32) !important;
      }
      #btnVidOpenScanner:hover {
        background: rgba(30, 41, 59, 0.92) !important;
      }
      #btnVidNfcLink {
        background: rgba(15, 23, 42, 0.82) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255, 255, 255, 0.32) !important;
      }
      #btnVidNfcLink:hover {
        background: rgba(30, 41, 59, 0.92) !important;
      }
      #btnVidNfcLink.is-nfc-linked {
        background: rgba(16, 185, 129, 0.28) !important;
        color: #ecfdf5 !important;
        border: 1px solid rgba(52, 211, 153, 0.58) !important;
      }
      #btnVidNfcLink.is-nfc-linked:hover {
        background: rgba(16, 185, 129, 0.4) !important;
      }
      @keyframes nfcRadarPulse {
        0%   { transform: scale(0.72); opacity: 0.78; }
        100% { transform: scale(1.55); opacity: 0; }
      }
      .nfc-radar-ring {
        animation: nfcRadarPulse 2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
      }
      .nfc-radar-ring-delay {
        animation: nfcRadarPulse 2s cubic-bezier(0.22, 1, 0.36, 1) 0.75s infinite;
      }
      #virtualIdCardModal button[aria-label="ปิดหน้าต่าง"] {
        background: rgba(15, 23, 42, 0.68) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255, 255, 255, 0.24) !important;
      }

      /* GPU-only Moving Specular Glare */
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
          radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.12) 24%, rgba(255, 255, 255, 0.03) 44%, transparent 62%);
      }

      /* Field Underline */
      .vid-field-line {
        border-bottom: 1px solid rgba(255, 255, 255, 0.16);
        padding-bottom: 3px;
      }

      /* Smart QR Scanner Laser Line Animation */
      @keyframes qrLaserSweep {
        0%   { transform: translateY(0%); opacity: 0.35; }
        50%  { transform: translateY(100%); opacity: 1; }
        100% { transform: translateY(0%); opacity: 0.35; }
      }
      .smart-qr-laser {
        animation: qrLaserSweep 2.2s ease-in-out infinite;
      }
      #smartQrReader video {
        width: 100% !important;
        height: 100% !important;
        object-fit: cover !important;
        border-radius: 18px !important;
      }
      /* Hide Html5Qrcode's hard square outer corner bars so only our clean rounded inner frame shows */
      #smartQrReader #qr-shaded-region,
      #smartQrReader > div[style*="border"] {
        display: none !important;
        opacity: 0 !important;
        visibility: hidden !important;
      }

      /* Continuous NFC Auto-Return Progress Countdown Bar */
      @keyframes vidAutoReturnShrink {
        0%   { transform: scaleX(1); }
        100% { transform: scaleX(0); }
      }
      .vid-auto-return-bar {
        transform-origin: left center;
        will-change: transform;
        animation: vidAutoReturnShrink var(--vid-return-ms, 2600ms) linear forwards;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================================
  // VIRTUAL ID CARD MODAL DOM
  // =========================================================================
  function ensureModalDom() {
    injectStylesOnce();
    let modal = document.getElementById('virtualIdCardModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'virtualIdCardModal';
    modal.className = 'fixed inset-0 z-[105] hidden items-center justify-center p-4 select-none';

    modal.innerHTML = `
      <!-- Separate Static Blurred Backdrop Layer (cached once by GPU, zero lag during 3D card motion) -->
      <div onclick="closeVirtualIdCardModal()"
        class="fixed inset-0 bg-slate-950/75 backdrop-blur-md -z-10"
        style="contain: strict; transform: translateZ(0);"></div>

      <div id="vidModalPanel" class="relative z-10 w-full max-w-[460px] flex flex-col items-center gap-4" style="isolation: isolate;">
        <!-- Top Modal Header Bar -->
        <div id="vidModalHeaderBar" class="w-full flex items-center justify-between text-white px-1">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-8 h-8 rounded-full bg-white/12 border border-white/15 flex items-center justify-center shrink-0">
              <i data-lucide="id-card" class="w-4 h-4 text-white"></i>
            </span>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h3 id="vidModalHeading" class="text-sm font-bold leading-tight truncate">Virtual ID Card</h3>
                <span id="vidScannedPill" class="hidden px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold shrink-0">สแกนแล้ว</span>
              </div>
              <p id="vidModalSub" class="text-[11px] text-white/65 truncate">ขยับเมาส์หรือลากนิ้วบนบัตรเพื่อเล่นเอฟเฟกต์ 3D</p>
            </div>
          </div>
          <button type="button" onclick="closeVirtualIdCardModal()" aria-label="ปิดหน้าต่าง"
            class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- 3D Tilt Stage -->
        <div id="vidSceneStage" class="vid-scene w-full px-1">
          <div id="vidTiltWrapper" class="vid-tilt-wrapper w-full cursor-grab active:cursor-grabbing">
            <div id="vidFlipper" class="vid-flipper">

              <!-- ======================================================= -->
              <!-- FRONT FACE (Dynamic Org Bubble Top + Matte Obsidian)    -->
              <!-- ======================================================= -->
              <div class="vid-face vid-face-front">
                <div id="vidTopSurface" class="vid-top-surface">
                  <div class="vid-bubble vid-bubble-1"></div>
                  <div class="vid-bubble vid-bubble-2"></div>
                  <div class="vid-bubble vid-bubble-3"></div>
                  <div class="vid-bubble vid-bubble-4"></div>
                </div>
                <div class="vid-bottom-matte"></div>

                <!-- Pure GPU-translated Specular Glare -->
                <div id="vidFrontGlare" class="vid-glare-layer"></div>

                <!-- Upper Half Header Branding (Dynamic Organization Name & Logo) -->
                <div class="relative z-10 flex items-start justify-between px-[6.2%] pt-[5.2%] gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <div id="vidFrontOrgLogoWrap" class="hidden w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/95 p-0.5 shrink-0 shadow-sm overflow-hidden items-center justify-center">
                      <img id="vidFrontOrgLogoImg" src="" alt="Org Logo" class="w-full h-full object-cover rounded-full" />
                    </div>
                    <span id="vidFrontOrgBrand" class="font-prompt font-extrabold text-[15px] sm:text-[18px] tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.3)] truncate">
                      ชมรมคมสัน
                    </span>
                    <span class="px-1.5 py-0.5 rounded-full bg-black/25 border border-white/25 text-[8px] sm:text-[9px] font-poppins font-semibold tracking-widest text-white/95 uppercase shrink-0">
                      ID
                    </span>
                  </div>
                  <!-- Dynamic Contactless NFC Symbol (Visible ONLY when linked to Student ID Card!) -->
                  <div id="vidNfcSymbolBadge" title="เชื่อมต่อบัตรนักศึกษา NFC แล้ว"
                    class="hidden items-center gap-1 px-2 py-0.5 rounded-full bg-white/18 border border-white/35 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.25)] shrink-0">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_#6ee7b7]"></span>
                    <svg viewBox="0 0 24 24" class="w-4 h-4 sm:w-[18px] sm:h-[18px]" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                      <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                      <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                      <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
                    </svg>
                    <span class="font-poppins text-[8px] sm:text-[9px] font-bold tracking-wider uppercase">NFC</span>
                  </div>
                </div>

                <!-- Org Badge sitting above split line on the right -->
                <div class="absolute right-[6.2%] top-[36.2%] z-10 text-right pointer-events-none">
                  <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/28 border border-white/25 text-[8.5px] sm:text-[9.5px] font-semibold text-white/95">
                    <span id="vidStatusDot" class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    <span id="vidFrontOrgTag">KKU · COMPUTING</span>
                  </span>
                </div>

                <!-- Overlapping Portrait Profile Picture Box -->
                <div id="vidPhotoFrame" class="vid-photo-frame flex items-center justify-center">
                  <img id="vidPhotoImg" src="" alt="Profile" class="hidden w-full h-full object-cover" referrerpolicy="no-referrer" />
                  <div id="vidPhotoFallback" class="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-indigo-500/80 via-slate-800 to-slate-900 text-white font-bold text-2xl sm:text-3xl">
                    U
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

                    <!-- Row 1 Right: Member ID -->
                    <div class="col-span-5 min-w-0 vid-field-line">
                      <div class="font-poppins text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-[0.14em] text-white/45 leading-none mb-1">
                        Member ID
                      </div>
                      <div id="vidComsanId" class="font-mono text-[10.5px] sm:text-[12px] font-bold tracking-wider text-indigo-300 truncate leading-tight">
                        -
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
                        สมาชิก
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- ======================================================= -->
              <!-- BACK FACE (Crisp Square Personal Identity QR & Org Info)-->
              <!-- ======================================================= -->
              <div class="vid-face vid-face-back bg-[#17191f]">
                <div id="vidBackStripe" class="absolute inset-x-0 top-[10%] h-[15%] border-y border-white/10"
                  style="background: linear-gradient(90deg, #0e1015, #262a35, #0e1015);"></div>
                <div id="vidBackGlare" class="vid-glare-layer"></div>

                <div class="relative z-10 h-full w-full px-[6%] pt-[30%] pb-[5.5%] flex items-center justify-between gap-4">
                  <!-- Left: Crisp Square-Framed Personal Identity QR Code -->
                  <div class="flex flex-col items-center gap-1.5 shrink-0">
                    <div class="vid-qr-frame">
                      <div id="vidBackQrBox" class="w-[86px] h-[86px] sm:w-[100px] sm:h-[100px] flex items-center justify-center bg-white"></div>
                    </div>
                    <span class="font-mono text-[8.5px] text-white/60 tracking-widest uppercase">PERSONAL ID QR</span>
                  </div>

                  <!-- Right: Dynamic Organization & Member Info -->
                  <div class="flex-1 min-w-0 h-full flex flex-col justify-between text-right py-0.5">
                    <div class="flex items-center justify-end gap-2">
                      <div class="min-w-0">
                        <div id="vidBackOrgName" class="font-prompt font-bold text-xs sm:text-sm text-white tracking-tight truncate">ชมรมคมสัน</div>
                        <div id="vidBackOrgSub" class="text-[9px] sm:text-[10px] text-white/60 leading-tight line-clamp-2">วิทยาลัยการคอมพิวเตอร์ มข.</div>
                      </div>
                      <div class="w-8 h-8 rounded-lg bg-white p-1 shrink-0 shadow-sm flex items-center justify-center overflow-hidden">
                        <img id="vidBackOrgLogo" src="/kku_logo.png" alt="Logo" class="w-full h-full object-contain" />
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

        <!-- Continuous NFC Auto-Return Progress Banner (Visible during continuous NFC check-in reveal) -->
        <div id="vidNfcAutoReturnBar" class="hidden w-full px-1"></div>

        <!-- Scanned Member Quick Info & Admin Check-in Strip (Visible when revealed from QR/NFC scan) -->
        <div id="vidScannedActionBar" class="hidden w-full px-1"></div>

        <!-- Bottom Action Controls (Flip QR + Camera QR/NFC Scanner + Student Card NFC Link) -->
        <div id="vidBottomControlsBar" class="w-full flex items-center justify-center gap-2 flex-wrap px-1">
          <button type="button" id="btnVidFlip" onclick="flipVirtualIdCard()"
            class="px-4 py-2.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 font-bold text-xs shadow-lg inline-flex items-center gap-2 transition active:scale-95 cursor-pointer">
            <i data-lucide="qr-code" class="w-4 h-4 text-indigo-600"></i>
            <span id="btnVidFlipLabel">พลิกดู QR ประจำตัว</span>
          </button>

          <button type="button" id="btnVidOpenScanner" onclick="openSmartQrScannerModal('QR')"
            class="px-4 py-2.5 rounded-full font-bold text-xs shadow-lg inline-flex items-center gap-2 transition active:scale-95 cursor-pointer">
            <i data-lucide="scan-line" class="w-4 h-4 text-emerald-300"></i>
            <span>สแกน QR / NFC</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    bindCardTiltEvents();
    return modal;
  }

  // =========================================================================
  // 3D TILT ANIMATION ENGINE (ZERO IDLE CPU)
  // =========================================================================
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
      if (e.pointerType === 'mouse') applyPointerCoords(e.clientX, e.clientY);
    });

    wrapper.addEventListener('pointerdown', (e) => {
      cachedRect = wrapper.getBoundingClientRect();
      _isDraggingTilt = true;
      try { wrapper.setPointerCapture(e.pointerId); } catch (err) {}
      applyPointerCoords(e.clientX, e.clientY);
    });

    wrapper.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || _isDraggingTilt) {
        applyPointerCoords(e.clientX, e.clientY);
      }
    });

    const resetTilt = (e) => {
      cachedRect = null;
      _isDraggingTilt = false;
      if (e && e.pointerId !== undefined) {
        try { wrapper.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      _tilt.targetX = 0;
      _tilt.targetY = 0;
      _tilt.targetGlareX = 0;
      _tilt.targetGlareY = 0;
      _tilt.targetGlareOpacity = 0;
      wakeTiltLoop();
    };

    wrapper.addEventListener('pointerup', resetTilt);
    wrapper.addEventListener('pointercancel', resetTilt);
    wrapper.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') resetTilt();
    });
  }

  // =========================================================================
  // POPULATE CARD WITH DYNAMIC ORG BUBBLES, BRANDING & PERSONAL IDENTITY QR
  // =========================================================================
  function populateVirtualIdCard(targetUser, targetOrg, isScannedView) {
    const user = targetUser || getCurrentMemberData();
    const org = targetOrg || getActiveOrganization();
    _viewingUser = user;
    _viewingOrg = org;
    _isScannedView = Boolean(isScannedView);

    const palette = buildOrgThemeTokens(org.color || '#4f46e5');

    // Apply Dynamic Organization Bubble Theme to Top Surface & Back Accent
    const topSurface = document.getElementById('vidTopSurface');
    if (topSurface) {
      topSurface.style.setProperty('--vid-org-gradient', palette.bgGradient);
      topSurface.style.setProperty('--vid-b1', palette.bubble1);
      topSurface.style.setProperty('--vid-b2', palette.bubble2);
      topSurface.style.setProperty('--vid-b3', palette.bubble3);
      topSurface.style.setProperty('--vid-b4', palette.bubble4);
    }

    const backStripe = document.getElementById('vidBackStripe');
    if (backStripe) {
      backStripe.style.background = palette.bgGradient;
      backStripe.style.opacity = '0.88';
    }

    // Dynamic Org Header Brand & Logo on Front & Back
    const frontBrand = document.getElementById('vidFrontOrgBrand');
    const frontLogoWrap = document.getElementById('vidFrontOrgLogoWrap');
    const frontLogoImg = document.getElementById('vidFrontOrgLogoImg');
    const frontTag = document.getElementById('vidFrontOrgTag');
    const backOrgName = document.getElementById('vidBackOrgName');
    const backOrgSub = document.getElementById('vidBackOrgSub');
    const backOrgLogo = document.getElementById('vidBackOrgLogo');

    if (frontBrand) frontBrand.textContent = org.name || 'องค์กร';
    if (frontLogoWrap && frontLogoImg) {
      if (org.logoUrl) {
        frontLogoImg.src = org.logoUrl;
        frontLogoWrap.classList.remove('hidden');
        frontLogoWrap.classList.add('flex');
      } else {
        frontLogoWrap.classList.add('hidden');
        frontLogoWrap.classList.remove('flex');
      }
    }
    if (frontTag) frontTag.textContent = (org.badge ? `${org.badge} · KKU` : 'KKU · COMPUTING');
    if (backOrgName) backOrgName.textContent = org.name || 'องค์กร';
    if (backOrgSub) backOrgSub.textContent = org.subtitle || 'วิทยาลัยการคอมพิวเตอร์ มข.';
    if (backOrgLogo) backOrgLogo.src = org.logoUrl || '/kku_logo.png';

    // Modal Header
    const headingEl = document.getElementById('vidModalHeading');
    const subEl = document.getElementById('vidModalSub');
    const scannedPill = document.getElementById('vidScannedPill');
    if (headingEl) headingEl.textContent = 'Virtual ID Card';
    if (scannedPill) scannedPill.classList.toggle('hidden', !_isScannedView);
    if (subEl) {
      subEl.textContent = _isScannedView
        ? `บัตรประจำตัวของ ${user.nickname || user.firstName || user.id} · ${org.name}`
        : 'ขยับเมาส์หรือลากนิ้วบนบัตรเพื่อเล่นเอฟเฟกต์ 3D';
    }

    // Member Info
    const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.nickname || 'สมาชิก';
    const nickPart = user.nickname ? ` (${user.nickname})` : '';
    const displayName = `${fullName}${nickPart}`;
    const rawMemberId = user.id || 'MEMBER-01';
    const memberId = (typeof window.getMemberDisplayId === 'function')
      ? window.getMemberDisplayId(user, org)
      : rawMemberId;
    const studentId = user.studentId || '-';
    const position = (typeof window.getMemberPosition === 'function')
      ? window.getMemberPosition(user, org)
      : (user.position || (user.isAdmin ? 'ผู้ดูแลระบบ' : 'สมาชิก'));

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
    if (idEl) {
      idEl.textContent = memberId;
      idEl.style.color = palette.accentText;
    }
    if (sidEl) sidEl.textContent = studentId;
    if (posEl) posEl.textContent = position;
    if (backNick) backNick.textContent = `${fullName}${user.nickname ? ' · ' + user.nickname : ''}`;

    const metaParts = [];
    if (user.year) metaParts.push(`ชั้นปี ${user.year}`);
    if (user.major) metaParts.push(user.major);
    if (backMeta) backMeta.textContent = metaParts.join(' · ') || org.name || 'สมาชิก';
    if (backEmail) {
      backEmail.textContent = user.email || memberId;
      backEmail.style.color = palette.accentText;
    }

    // Member Avatar Photo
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
      const ch = (user.nickname || user.firstName || 'U').charAt(0).toUpperCase();
      photoFallback.textContent = ch;
    }

    // Compact Personal Identity QR Code (Use stable internal user.id so lookup works across all orgs)
    const qrPayload = `VID:${rawMemberId}:${org.id || 'org_comsan'}`;
    const qrBox = document.getElementById('vidBackQrBox');
    if (qrBox && typeof QRCode !== 'undefined') {
      if (qrBox.dataset.renderedPayload !== qrPayload || qrBox.children.length === 0) {
        qrBox.innerHTML = '';
        try {
          const tmp = document.createElement('div');
          new QRCode(tmp, {
            text: qrPayload,
            width: 220,
            height: 220,
            colorDark: '#0f172a',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
          });
          const canvas = tmp.querySelector('canvas');
          const qrImg = document.createElement('img');
          qrImg.alt = 'Personal ID QR Code';
          qrImg.src = canvas ? canvas.toDataURL('image/png') : (tmp.querySelector('img')?.src || '');
          qrBox.appendChild(qrImg);
          qrBox.dataset.renderedPayload = qrPayload;
        } catch (err) {
          console.warn('Virtual ID QR render warning:', err);
        }
      }
    }

    // Dynamic NFC Linked Symbol on Virtual ID Card + Link Button state
    const hasNfc = Boolean(user && user.nfcUid && String(user.nfcUid).trim());
    const nfcBadge = document.getElementById('vidNfcSymbolBadge');
    if (nfcBadge) {
      nfcBadge.classList.toggle('hidden', !hasNfc);
      nfcBadge.classList.toggle('inline-flex', hasNfc);
    }

    const nfcLinkBtn = document.getElementById('btnVidNfcLink');
    const nfcLinkLabel = document.getElementById('btnVidNfcLabel');
    if (nfcLinkBtn) {
      // Only show link/manage button on the logged-in user's own card
      const isOwnCard = !_isScannedView || (user && user.id === (window.currentUserId || localStorage.getItem('comsan_user_id')));
      nfcLinkBtn.classList.toggle('hidden', !isOwnCard);
      nfcLinkBtn.classList.toggle('is-nfc-linked', hasNfc);
      if (nfcLinkLabel) {
        nfcLinkLabel.textContent = hasNfc ? 'NFC เชื่อมแล้ว' : 'เชื่อมบัตร NFC';
      }
    }

    // Scanned View Contextual Action Bar (Attendance Status + Quick Admin Check-in + Copy)
    renderScannedActionBar(user, org);
  }

  function renderScannedActionBar(user, org) {
    const bar = document.getElementById('vidScannedActionBar');
    if (!bar) return;
    if (!_isScannedView || !user) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    const state = window.appState || {};
    const stateUser = (state.users || []).find(u => u && u.id === user.id) || user;
    const isAdmin = isAdminViewNow();
    const activeMeeting = isMeetingLiveNow();
    const isCheckedIn = Boolean(stateUser.checkedIn);
    const isLeave = Boolean(stateUser.isLeave);

    let statusBadgeHtml = '';
    if (isCheckedIn) {
      statusBadgeHtml = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold">
        <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
        <span>${stateUser.isLate ? 'เช็คชื่อแล้ว (มาสาย)' : 'เช็คชื่อแล้ว'} ${stateUser.checkInTimeStr && stateUser.checkInTimeStr !== '-' ? '· ' + esc(stateUser.checkInTimeStr) : ''}</span>
      </span>`;
    } else if (isLeave) {
      statusBadgeHtml = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[11px] font-bold">
        <i data-lucide="calendar-minus" class="w-3.5 h-3.5"></i>
        <span>แจ้งลาประชุม</span>
      </span>`;
    } else if (activeMeeting) {
      statusBadgeHtml = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold">
        <i data-lucide="clock" class="w-3.5 h-3.5"></i>
        <span>ยังไม่ได้เช็คชื่อรอบนี้</span>
      </span>`;
    }

    const canAdminCheckin = isAdmin && activeMeeting && !isCheckedIn;
    bar.classList.remove('hidden');
    bar.innerHTML = `
      <div class="w-full rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
        <div class="flex items-center gap-2 flex-wrap min-w-0">
          ${statusBadgeHtml || `<span class="text-[11px] text-white/80 font-medium">${esc(user.major || org.name)}${user.year ? ' · ชั้นปี ' + esc(user.year) : ''}</span>`}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${canAdminCheckin ? `
            <button type="button" onclick="adminCheckInScannedMember('${esc(user.id)}')"
              class="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-sm transition active:scale-95 cursor-pointer">
              <i data-lucide="user-check" class="w-3.5 h-3.5"></i>
              <span>เช็คชื่อให้คนนี้</span>
            </button>
          ` : ''}
          <button type="button" onclick="copyScannedMemberSummary()"
            class="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
            <span>คัดลอก</span>
          </button>
        </div>
      </div>
    `;
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  function adminCheckInScannedMember(userId) {
    if (!userId || !window.socket) return;
    window.socket.emit('admin:checkIn', userId, (res) => {
      if (res && res.ok) {
        if (typeof playNotificationSound === 'function') playNotificationSound('success');
        if (typeof showToast === 'function') showToast(res.message || 'เช็คชื่อสมาชิกสำเร็จ!', 'success');
        if (typeof window.renderAll === 'function') window.renderAll();
        if (_viewingUser && _viewingUser.id === userId) {
          const fresh = findMemberByIdentifier(userId) || _viewingUser;
          renderScannedActionBar(fresh, _viewingOrg);
        }
      } else {
        if (typeof showToast === 'function') showToast(res?.message || 'ไม่สามารถเช็คชื่อได้', 'error');
      }
    });
  }

  function copyScannedMemberSummary() {
    if (!_viewingUser) return;
    const u = _viewingUser;
    const name = `${u.firstName || ''} ${u.lastName || ''}`.trim();
    const lines = [
      `ชื่อ: ${name}${u.nickname ? ` (${u.nickname})` : ''}`,
      `รหัสสมาชิก: ${u.id || '-'}`,
      `รหัสนักศึกษา: ${u.studentId || '-'}`,
      `ตำแหน่ง: ${u.position || 'สมาชิก'}`,
      `องค์กร: ${_viewingOrg?.name || '-'}`
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lines).then(() => {
        if (typeof showToast === 'function') showToast('คัดลอกข้อมูลสมาชิกเรียบร้อยแล้ว', 'success');
      }).catch(() => {});
    }
  }

  function clearVirtualIdAutoReturnTimer() {
    if (_nfcAutoReturnTimer) {
      clearTimeout(_nfcAutoReturnTimer);
      _nfcAutoReturnTimer = null;
    }
    _nfcAutoReturnActive = false;
  }

  function renderContinuousNfcAutoReturnBanner(durationMs, statusText) {
    const box = document.getElementById('vidNfcAutoReturnBar');
    if (!box) return;
    if (!durationMs || durationMs <= 0) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const secStr = (durationMs / 1000).toFixed(1).replace(/\.0$/, '');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="w-full rounded-2xl bg-emerald-500/18 border border-emerald-400/35 px-3.5 py-2.5 text-white space-y-2 shadow-lg">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
            <span id="vidAutoReturnText" class="text-[11px] font-bold text-emerald-100 truncate">${esc(statusText || `กำลังกลับไปหน้าสแกน NFC ต่อใน ${secStr} วิ...`)}</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" id="btnVidPauseReturn" onclick="pauseVirtualIdAutoReturn()"
              class="h-7 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer">
              ดูค้างไว้
            </button>
            <button type="button" onclick="returnToContinuousNfcScanner()"
              class="h-7 px-2.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[10.5px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer">
              คนถัดไป
            </button>
          </div>
        </div>
        <div class="w-full h-1 rounded-full bg-white/15 overflow-hidden">
          <div id="vidAutoReturnProgress" class="h-full w-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 vid-auto-return-bar" style="--vid-return-ms: ${durationMs}ms;"></div>
        </div>
      </div>
    `;
  }

  function pauseVirtualIdAutoReturn() {
    clearVirtualIdAutoReturnTimer();
    const txt = document.getElementById('vidAutoReturnText');
    const prog = document.getElementById('vidAutoReturnProgress');
    const pauseBtn = document.getElementById('btnVidPauseReturn');
    if (txt) txt.textContent = 'หยุดนับถอยหลังแล้ว — แตะบัตรคนถัดไปหรือกด "คนถัดไป" ได้เลย';
    if (prog) {
      prog.style.animationPlayState = 'paused';
      prog.style.opacity = '0.35';
    }
    if (pauseBtn) pauseBtn.classList.add('hidden');
  }

  function returnToContinuousNfcScanner() {
    clearVirtualIdAutoReturnTimer();
    closeVirtualIdCardModal();
    const scannerModal = document.getElementById('smartQrScannerModal');
    if (scannerModal && !scannerModal.classList.contains('hidden') && _scannerMode === 'NFC') {
      restoreContinuousNfcWaitingUi();
    }
  }

  function restoreContinuousNfcWaitingUi() {
    const core = document.getElementById('smartNfcRadarCore');
    const banner = document.getElementById('smartNfcDetectedBanner');
    const titleEl = document.getElementById('smartNfcStatusTitle');
    const descEl = document.getElementById('smartNfcStatusDesc');
    const p1 = document.getElementById('smartNfcPulse1');
    const p2 = document.getElementById('smartNfcPulse2');
    if (banner) banner.classList.add('hidden');
    if (core) {
      core.classList.remove('bg-emerald-500', 'text-white', 'border-emerald-400', 'scale-105', 'shadow-lg', 'shadow-emerald-500/40');
      if (_nfcScanListening) {
        core.classList.remove('bg-primary/12', 'border-primary/30', 'text-primary');
        core.classList.add('bg-emerald-500/20', 'border-emerald-500/50', 'text-emerald-500');
      } else {
        core.classList.remove('bg-emerald-500/20', 'border-emerald-500/50', 'text-emerald-500');
        core.classList.add('bg-primary/12', 'border-primary/30', 'text-primary');
      }
    }
    if (_nfcScanListening) {
      if (p1) p1.classList.remove('hidden');
      if (p2) p2.classList.remove('hidden');
      if (titleEl) titleEl.textContent = isAdminViewNow() && _nfcContinuousMode ? 'เปิด NFC ค้างไว้แล้ว' : 'พร้อมแตะบัตร NFC';
      if (descEl) {
        descEl.textContent = isAdminViewNow() && _scannerAutoCheckin && isMeetingLiveNow()
          ? 'แตะบัตรนักศึกษาที่ด้านหลังเครื่องเพื่อเช็คชื่อได้ทันที'
          : 'แตะบัตรนักศึกษาที่ด้านหลังเครื่องเพื่อดูข้อมูลสมาชิก';
      }
    } else if (!supportsWebNfc()) {
      if (titleEl) titleEl.textContent = 'พร้อมรับค่าจากเครื่องอ่าน USB NFC';
      if (descEl) descEl.textContent = 'แตะบัตรนักศึกษาที่เครื่องอ่าน USB NFC ได้เลย (Web NFC มือถือรองรับบน Android Chrome)';
      const usbInput = document.getElementById('smartNfcUsbInput');
      if (usbInput) setTimeout(() => { try { usbInput.focus(); } catch (e) {} }, 60);
    }
    const lbl = document.getElementById('btnStartSmartNfcReaderLabel');
    if (lbl) lbl.textContent = getNfcStartButtonLabel();
  }

  // =========================================================================
  // OPEN / CLOSE / FLIP VIRTUAL ID CARD (SUPPORTS PURE CARD-ONLY SPIN-POP REVEAL)
  // =========================================================================
  function openVirtualIdCardModal(options = {}) {
    const modal = ensureModalDom();
    const opts = (options && typeof options === 'object' && !options.target) ? options : {};
    const targetUser = opts.user || getCurrentMemberData();
    const targetOrg = opts.org || getActiveOrganization(opts.orgId);
    const spinReveal = Boolean(opts.spinReveal);
    const isScanned = Boolean(opts.isScanned);
    const continuousReturnMs = Number(opts.continuousReturnMs || 0);
    const pureCardOnly = Boolean(opts.pureCardOnly || continuousReturnMs > 0);

    clearVirtualIdAutoReturnTimer();
    if (_vidCloseTimer) {
      clearTimeout(_vidCloseTimer);
      _vidCloseTimer = null;
    }

    const wasAlreadyOpen = _isOpen && !modal.classList.contains('hidden');
    _isOpen = true;
    _isFlipped = false;

    _elWrapper = document.getElementById('vidTiltWrapper');
    _elFrontGlare = document.getElementById('vidFrontGlare');
    _elBackGlare = document.getElementById('vidBackGlare');

    const flipper = document.getElementById('vidFlipper');
    const flipLabel = document.getElementById('btnVidFlipLabel');
    const sceneStage = document.getElementById('vidSceneStage');

    if (flipper) flipper.classList.remove('is-flipped');
    if (flipLabel) flipLabel.textContent = 'พลิกดู QR ประจำตัว';

    _tilt.curX = 0; _tilt.curY = 0;
    _tilt.targetX = 0; _tilt.targetY = 0;
    _tilt.glareX = 0; _tilt.glareY = 0;
    _tilt.targetGlareX = 0; _tilt.targetGlareY = 0;
    _tilt.glareOpacity = 0; _tilt.targetGlareOpacity = 0;
    if (_elWrapper) _elWrapper.style.transform = 'rotateX(0deg) rotateY(0deg)';

    populateVirtualIdCard(targetUser, targetOrg, isScanned);

    // Pure Card-Only mode (Continuous NFC Check-in reveal): show ONLY the spinning 3D card, hide ALL chrome & buttons!
    const headerBar = document.getElementById('vidModalHeaderBar');
    const autoBar = document.getElementById('vidNfcAutoReturnBar');
    const actionBar = document.getElementById('vidScannedActionBar');
    const bottomBar = document.getElementById('vidBottomControlsBar');
    const openScannerBtn = document.getElementById('btnVidOpenScanner');

    if (headerBar) headerBar.classList.toggle('hidden', pureCardOnly);
    if (bottomBar) bottomBar.classList.toggle('hidden', pureCardOnly);
    if (autoBar) {
      autoBar.classList.add('hidden');
      autoBar.innerHTML = '';
    }
    if (pureCardOnly && actionBar) {
      actionBar.classList.add('hidden');
    }
    if (openScannerBtn) {
      openScannerBtn.classList.toggle('hidden', pureCardOnly);
    }

    if (continuousReturnMs > 0) {
      _nfcAutoReturnActive = true;
      _nfcAutoReturnTimer = setTimeout(() => {
        returnToContinuousNfcScanner();
      }, continuousReturnMs);
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

    // Smooth GPU fade-in of modal backdrop + card panel
    if (!modal.classList.contains('vid-modal-visible')) {
      void modal.offsetWidth;
      requestAnimationFrame(() => {
        if (_isOpen) modal.classList.add('vid-modal-visible');
      });
    }

    // Subtle fade transition when swapping directly to a new card while already open
    if (sceneStage && wasAlreadyOpen) {
      sceneStage.classList.remove('vid-spin-pop-animate', 'vid-soft-pop-animate');
      void sceneStage.offsetWidth;
      sceneStage.classList.add('vid-soft-pop-animate');
    } else if (sceneStage) {
      sceneStage.classList.remove('vid-spin-pop-animate', 'vid-soft-pop-animate');
    }

    // Subtle welcome glint after fade-in settles
    setTimeout(() => {
      if (!_isOpen || _isDraggingTilt) return;
      _tilt.targetY = 6;
      _tilt.targetX = 3;
      _tilt.targetGlareX = 14;
      _tilt.targetGlareY = -10;
      _tilt.targetGlareOpacity = 0.55;
      wakeTiltLoop();
      setTimeout(() => {
        if (_isOpen && !_isDraggingTilt) {
          _tilt.targetY = 0;
          _tilt.targetX = 0;
          _tilt.targetGlareX = 0;
          _tilt.targetGlareY = 0;
          _tilt.targetGlareOpacity = 0;
          wakeTiltLoop();
        }
      }, 360);
    }, 280);
  }

  function closeVirtualIdCardModal(immediate = false) {
    clearVirtualIdAutoReturnTimer();
    if (_vidCloseTimer) {
      clearTimeout(_vidCloseTimer);
      _vidCloseTimer = null;
    }

    const modal = document.getElementById('virtualIdCardModal');
    _isOpen = false;
    _isDraggingTilt = false;
    stopTiltAnimationLoop();

    const finishHide = () => {
      if (_isOpen) return; // Re-opened during fade-out
      if (modal) {
        modal.classList.remove('vid-modal-visible', 'flex');
        modal.classList.add('hidden');
      }
      const autoBar = document.getElementById('vidNfcAutoReturnBar');
      if (autoBar) {
        autoBar.classList.add('hidden');
        autoBar.innerHTML = '';
      }
      const scannerModal = document.getElementById('smartQrScannerModal');
      if (scannerModal && !scannerModal.classList.contains('hidden') && _scannerMode === 'NFC') {
        restoreContinuousNfcWaitingUi();
      }
    };

    if (immediate || !modal || modal.classList.contains('hidden')) {
      finishHide();
      return;
    }

    // Smooth 260ms fade-out before setting display: none
    modal.classList.remove('vid-modal-visible');
    _vidCloseTimer = setTimeout(() => {
      _vidCloseTimer = null;
      finishHide();
    }, 400);
  }

  function flipVirtualIdCard() {
    _isFlipped = !_isFlipped;
    _tilt.targetX = 0;
    _tilt.targetY = 0;
    _tilt.targetGlareOpacity = 0;
    wakeTiltLoop();
    const flipper = document.getElementById('vidFlipper');
    const flipLabel = document.getElementById('btnVidFlipLabel');
    if (flipper) flipper.classList.toggle('is-flipped', _isFlipped);
    if (flipLabel) flipLabel.textContent = _isFlipped ? 'พลิกกลับหน้าบัตร' : 'พลิกดู QR ประจำตัว';
  }

  // =========================================================================
  // STUDENT ID CARD NFC LINKING MODAL (Web NFC on Android + USB NFC Reader)
  // =========================================================================
  function ensureNfcLinkModalDom() {
    injectStylesOnce();
    let modal = document.getElementById('nfcLinkModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'nfcLinkModal';
    modal.className = 'fixed inset-0 z-[110] hidden items-center justify-center p-4 select-none';
    modal.innerHTML = `
      <div onclick="closeNfcLinkModal()"
        class="fixed inset-0 bg-slate-950/80 backdrop-blur-md -z-10"
        style="contain: strict; transform: translateZ(0);"></div>

      <div class="relative z-10 w-full max-w-[410px] bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-9 h-9 rounded-full gradient-primary text-white flex items-center justify-center shrink-0 shadow-sm">
              <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
              </svg>
            </span>
            <div class="min-w-0">
              <h3 class="font-bold text-sm sm:text-base text-foreground leading-tight truncate">เชื่อมบัตรนักศึกษา (NFC)</h3>
              <p class="text-[11px] text-muted-foreground truncate">อ่านค่า UID จากบัตรนักศึกษาเพื่อผูกกับ Virtual ID Card</p>
            </div>
          </div>
          <button type="button" onclick="closeNfcLinkModal()" aria-label="ปิดหน้าต่าง NFC"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Current Linked Card Status Box -->
        <div id="nfcLinkCurrentCardBox" class="hidden rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-3.5 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-500"></i>
              <span>เชื่อมต่อบัตรนักศึกษาแล้ว</span>
            </span>
            <button type="button" onclick="unlinkMyNfcCard()"
              class="px-2.5 py-1 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[10px] font-bold transition cursor-pointer">
              ยกเลิกการเชื่อม
            </button>
          </div>
          <div class="flex items-center justify-between gap-2 text-xs bg-card/80 border border-border/70 rounded-xl px-3 py-2">
            <span class="text-muted-foreground text-[11px]">Card UID</span>
            <span id="nfcLinkCurrentUidText" class="font-mono font-bold text-foreground tracking-wider">-</span>
          </div>
        </div>

        <!-- Animated NFC Tap Radar Area -->
        <div class="rounded-2xl border border-border/80 bg-muted/30 p-5 flex flex-col items-center text-center gap-3">
          <div class="relative w-20 h-20 flex items-center justify-center">
            <span id="nfcLinkPulse1" class="hidden absolute inset-0 rounded-full border-2 border-primary/50 nfc-radar-ring"></span>
            <span id="nfcLinkPulse2" class="hidden absolute inset-0 rounded-full border-2 border-indigo-400/40 nfc-radar-ring-delay"></span>
            <div id="nfcLinkRadarCore" class="relative z-10 w-16 h-16 rounded-full bg-primary/12 border border-primary/30 text-primary flex items-center justify-center shadow-sm transition-all">
              <svg viewBox="0 0 24 24" class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
              </svg>
            </div>
          </div>

          <div class="space-y-1">
            <p id="nfcLinkStatusTitle" class="text-sm font-bold text-foreground">พร้อมเชื่อมบัตรนักศึกษา</p>
            <p id="nfcLinkStatusDesc" class="text-[11px] text-muted-foreground leading-relaxed">
              กดปุ่มด้านล่างแล้วนำบัตรนักศึกษาแตะที่ด้านหลังโทรศัพท์ (Android Chrome)
            </p>
          </div>

          <!-- Instant Live Read Banner (Flashes immediately on tap, before network save finishes!) -->
          <div id="nfcLinkDetectedBanner" class="hidden w-full rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-center space-y-0.5">
            <div class="inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              <svg viewBox="0 0 24 24" class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
              <span id="nfcLinkDetectedTitle">อ่านบัตร NFC ได้แล้ว!</span>
            </div>
            <div id="nfcLinkDetectedUid" class="font-mono text-xs font-bold text-foreground tracking-wider">-</div>
          </div>

          <button type="button" id="btnStartWebNfcLink" onclick="startWebNfcLinkScan()"
            class="w-full h-10 px-4 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-[0.98] inline-flex items-center justify-center gap-2 cursor-pointer">
            <i data-lucide="radio" class="w-4 h-4"></i>
            <span id="btnStartWebNfcLinkLabel">แตะบัตรนักศึกษาด้วย NFC มือถือ</span>
          </button>
        </div>

        <!-- USB NFC/RFID Reader Fallback (Works on Desktop & iOS with USB HID Reader) -->
        <form onsubmit="submitUsbNfcLinkInput(event)" class="space-y-2 pt-1 border-t border-border/70">
          <label class="block text-[11px] font-semibold text-muted-foreground" for="nfcUsbLinkInput">
            หรือแตะผ่านเครื่องอ่าน USB NFC / กรอกรหัส UID บัตร:
          </label>
          <div class="flex items-center gap-2">
            <input id="nfcUsbLinkInput" type="text" autocomplete="off" placeholder="แตะบัตรที่เครื่องอ่าน USB หรือพิมพ์ UID..."
              class="flex-1 h-9 px-3.5 rounded-full border border-border bg-background text-xs font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40" />
            <button type="submit"
              class="h-9 px-4 rounded-full border border-border bg-muted/60 hover:bg-muted text-foreground text-xs font-bold transition active:scale-95 cursor-pointer shrink-0">
              บันทึก
            </button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    return modal;
  }

  const NFC_WAVE_SVG = `<svg viewBox="0 0 24 24" class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" /><path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" /><path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" /></svg>`;
  const NFC_CHECK_SVG = `<svg viewBox="0 0 24 24" class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

  function showNfcRadarSuccess(coreId, bannerId, bannerTitleId, bannerUidId, titleId, descId, cardUid, statusText, subText) {
    const core = document.getElementById(coreId);
    const banner = document.getElementById(bannerId);
    const bTitle = document.getElementById(bannerTitleId);
    const bUid = document.getElementById(bannerUidId);
    const titleEl = document.getElementById(titleId);
    const descEl = document.getElementById(descId);

    if (core) {
      core.classList.remove('bg-primary/12', 'border-primary/30', 'text-primary', 'bg-emerald-500/20');
      core.classList.add('bg-emerald-500', 'border-emerald-400', 'text-white', 'shadow-lg', 'scale-105');
      core.innerHTML = NFC_CHECK_SVG;
    }
    if (banner) banner.classList.remove('hidden');
    if (bTitle) bTitle.textContent = statusText || 'อ่านบัตร NFC ได้แล้ว!';
    if (bUid) bUid.textContent = `UID: ${cardUid}`;
    if (titleEl) titleEl.textContent = statusText || 'อ่านบัตร NFC ได้แล้ว!';
    if (descEl && subText) descEl.textContent = subText;
  }

  function resetNfcRadarVisual(coreId, bannerId) {
    const core = document.getElementById(coreId);
    const banner = document.getElementById(bannerId);
    if (core) {
      core.classList.remove('bg-emerald-500', 'border-emerald-400', 'text-white', 'shadow-lg', 'scale-105', 'bg-emerald-500/20', 'border-emerald-500/50', 'text-emerald-500');
      core.classList.add('bg-primary/12', 'border-primary/30', 'text-primary');
      core.innerHTML = NFC_WAVE_SVG;
    }
    if (banner) banner.classList.add('hidden');
  }

  function stopWebNfcLinkScan() {
    if (_nfcLinkAbort) {
      try { _nfcLinkAbort.abort(); } catch (e) {}
      _nfcLinkAbort = null;
    }
    _nfcLinkScanning = false;
    const p1 = document.getElementById('nfcLinkPulse1');
    const p2 = document.getElementById('nfcLinkPulse2');
    const btnLbl = document.getElementById('btnStartWebNfcLinkLabel');
    if (p1) p1.classList.add('hidden');
    if (p2) p2.classList.add('hidden');
    if (btnLbl) btnLbl.textContent = 'แตะบัตรนักศึกษาด้วย NFC มือถือ';
  }

  function refreshNfcLinkModalState() {
    const me = getCurrentMemberData();
    const hasNfc = Boolean(me && me.nfcUid);
    const curBox = document.getElementById('nfcLinkCurrentCardBox');
    const curUid = document.getElementById('nfcLinkCurrentUidText');
    const titleEl = document.getElementById('nfcLinkStatusTitle');
    const descEl = document.getElementById('nfcLinkStatusDesc');
    const webBtn = document.getElementById('btnStartWebNfcLink');

    if (curBox) curBox.classList.toggle('hidden', !hasNfc);
    if (curUid) curUid.textContent = hasNfc ? formatNfcUidDisplay(me.nfcUid) : '-';

    const canWebNfc = supportsWebNfc();
    if (titleEl) {
      titleEl.textContent = hasNfc ? 'เชื่อมบัตรนักศึกษาเรียบร้อยแล้ว' : (canWebNfc ? 'พร้อมอ่านบัตรผ่าน NFC มือถือ' : 'อุปกรณ์นี้ไม่รองรับ Web NFC');
    }
    if (descEl) {
      descEl.textContent = canWebNfc
        ? (hasNfc ? 'สามารถแตะบัตรใบใหม่เพื่ออัปเดต หรือนำไปแตะเช็คชื่อในระบบประชุมได้ทันที' : 'กดปุ่มด้านล่างแล้วนำบัตรนักศึกษาแตะที่ด้านหลังโทรศัพท์ค้างไว้ 1 วินาที')
        : 'Web NFC บนเบราว์เซอร์รองรับเฉพาะ Android Chrome (HTTPS) — บนคอมพิวเตอร์หรือ iOS สามารถแตะผ่านเครื่องอ่าน USB NFC ด้านล่างได้เลยครับ';
    }
    if (webBtn) {
      webBtn.classList.toggle('opacity-55', !canWebNfc);
    }
  }

  function openNfcLinkModal() {
    stopWebNfcScanReader();
    const modal = ensureNfcLinkModalDom();
    stopWebNfcLinkScan();
    resetNfcRadarVisual('nfcLinkRadarCore', 'nfcLinkDetectedBanner');
    refreshNfcLinkModalState();

    const usbInput = document.getElementById('nfcUsbLinkInput');
    if (usbInput) usbInput.value = '';

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

    if (!supportsWebNfc() && usbInput) {
      setTimeout(() => { try { usbInput.focus(); } catch (e) {} }, 120);
    }
  }

  function closeNfcLinkModal() {
    stopWebNfcLinkScan();
    const modal = document.getElementById('nfcLinkModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  async function saveLinkedNfcUidForCurrentUser(rawUid) {
    const cleanUid = formatNfcUidDisplay(rawUid);
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    if (!uid || !cleanUid || cleanUid.length < 4) {
      if (typeof showToast === 'function') showToast('ไม่พบรหัส UID จากบัตรนักศึกษา กรุณาลองแตะใหม่อีกครั้ง', 'warning');
      return false;
    }

    // Immediate 0ms visual feedback BEFORE awaiting network save (never requires pressing Stop!)
    stopWebNfcLinkScan();
    if (navigator.vibrate) {
      try { navigator.vibrate([50, 35, 80]); } catch (e) {}
    }
    if (typeof playNotificationSound === 'function') playNotificationSound('success');
    showNfcRadarSuccess(
      'nfcLinkRadarCore',
      'nfcLinkDetectedBanner',
      'nfcLinkDetectedTitle',
      'nfcLinkDetectedUid',
      'nfcLinkStatusTitle',
      'nfcLinkStatusDesc',
      cleanUid,
      'อ่านบัตร NFC ได้แล้ว!',
      'กำลังบันทึกและเชื่อมต่อเข้ากับ Virtual ID Card ของคุณ...'
    );

    const res = await emitSocketAction('user:linkNfcCard', { userId: uid, nfcUid: cleanUid });
    if (res && res.ok) {
      if (typeof window.saveAccountsRegistryDirect === 'function') {
        try { await window.saveAccountsRegistryDirect(res.user); } catch (e) {}
      }
      showNfcRadarSuccess(
        'nfcLinkRadarCore',
        'nfcLinkDetectedBanner',
        'nfcLinkDetectedTitle',
        'nfcLinkDetectedUid',
        'nfcLinkStatusTitle',
        'nfcLinkStatusDesc',
        cleanUid,
        'เชื่อมบัตรนักศึกษาสำเร็จแล้ว!',
        'สัญลักษณ์ NFC แสดงบน Virtual ID Card ของคุณเรียบร้อยแล้ว'
      );
      if (typeof showToast === 'function') showToast(`เชื่อมบัตรนักศึกษา NFC (${cleanUid}) สำเร็จ!`, 'success');

      // Update current linked box & Virtual ID Card immediately
      const curBox = document.getElementById('nfcLinkCurrentCardBox');
      const curUid = document.getElementById('nfcLinkCurrentUidText');
      if (curBox) curBox.classList.remove('hidden');
      if (curUid) curUid.textContent = cleanUid;
      if (_isOpen) {
        populateVirtualIdCard(res.user, _viewingOrg, false);
      }
      if (typeof window.refreshSelfProfileConnectionRows === 'function') {
        window.refreshSelfProfileConnectionRows(res.user);
      }
      if (typeof window.renderAll === 'function') window.renderAll();
      setTimeout(() => closeNfcLinkModal(), 1200);
      return true;
    } else {
      resetNfcRadarVisual('nfcLinkRadarCore', 'nfcLinkDetectedBanner');
      if (typeof playNotificationSound === 'function') playNotificationSound('alert');
      if (typeof showToast === 'function') showToast(res?.message || 'ไม่สามารถเชื่อมบัตร NFC ได้', 'error');
      refreshNfcLinkModalState();
      return false;
    }
  }

  async function startWebNfcLinkScan() {
    if (!supportsWebNfc()) {
      if (typeof showToast === 'function') {
        showToast('Web NFC รองรับบน Android Chrome เท่านั้น (บนคอมใช้เครื่องอ่าน USB NFC ด้านล่างได้ครับ)', 'info');
      }
      const usbInput = document.getElementById('nfcUsbLinkInput');
      if (usbInput) usbInput.focus();
      return;
    }

    if (_nfcLinkScanning) {
      stopWebNfcLinkScan();
      resetNfcRadarVisual('nfcLinkRadarCore', 'nfcLinkDetectedBanner');
      refreshNfcLinkModalState();
      return;
    }

    stopWebNfcScanReader();
    resetNfcRadarVisual('nfcLinkRadarCore', 'nfcLinkDetectedBanner');
    const p1 = document.getElementById('nfcLinkPulse1');
    const p2 = document.getElementById('nfcLinkPulse2');
    const core = document.getElementById('nfcLinkRadarCore');
    const titleEl = document.getElementById('nfcLinkStatusTitle');
    const descEl = document.getElementById('nfcLinkStatusDesc');
    const btnLbl = document.getElementById('btnStartWebNfcLinkLabel');

    let handled = false;
    const onCardDetected = async (event) => {
      if (handled) return;
      const cardUid = extractNfcUidFromEvent(event);
      if (!cardUid) {
        if (typeof showToast === 'function') showToast('อ่านบัตรแล้วแต่ไม่พบค่า UID กรุณาลองขยับบัตรแตะใหม่', 'warning');
        return;
      }
      handled = true;
      await saveLinkedNfcUidForCurrentUser(cardUid);
    };

    try {
      _nfcLinkAbort = new AbortController();
      const reader = new window.NDEFReader();
      // Attach listeners BEFORE scan() so an instant tap is never missed!
      reader.addEventListener('reading', onCardDetected);
      reader.addEventListener('readingerror', (ev) => {
        if (ev && ev.serialNumber) {
          onCardDetected(ev);
          return;
        }
        if (typeof showToast === 'function') showToast('อ่านบัตรไม่สำเร็จ กรุณาลองขยับบัตรแตะด้านหลังเครื่องใหม่', 'warning');
      });

      await reader.scan({ signal: _nfcLinkAbort.signal });
      _nfcLinkScanning = true;

      if (p1) p1.classList.remove('hidden');
      if (p2) p2.classList.remove('hidden');
      if (core) core.classList.add('bg-emerald-500/20', 'border-emerald-500/50', 'text-emerald-500');
      if (titleEl) titleEl.textContent = 'กำลังรอแตะบัตรนักศึกษา...';
      if (descEl) descEl.textContent = 'นำบัตรนักศึกษาแตะค้างไว้ที่ด้านหลังโทรศัพท์ประมาณ 1 วินาที';
      if (btnLbl) btnLbl.textContent = 'หยุดการรอแตะบัตร';
    } catch (err) {
      stopWebNfcLinkScan();
      resetNfcRadarVisual('nfcLinkRadarCore', 'nfcLinkDetectedBanner');
      if (err && err.name === 'AbortError') return;
      const msg = err && err.name === 'NotAllowedError'
        ? 'กรุณาอนุญาตสิทธิ์ NFC และเปิดฟังก์ชัน NFC ในการตั้งค่ามือถือ'
        : 'ไม่สามารถเปิดตัวอ่าน NFC ได้ กรุณาตรวจสอบว่าเปิด NFC ในเครื่องแล้ว';
      if (typeof showToast === 'function') showToast(msg, 'error');
      refreshNfcLinkModalState();
    }
  }

  async function submitUsbNfcLinkInput(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('nfcUsbLinkInput');
    const val = (input?.value || '').trim();
    if (!val) {
      if (typeof showToast === 'function') showToast('กรุณาแตะบัตรที่เครื่องอ่าน USB หรือกรอก UID', 'warning');
      return;
    }
    const ok = await saveLinkedNfcUidForCurrentUser(val);
    if (ok && input) input.value = '';
  }

  async function unlinkMyNfcCard() {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    if (!uid) return;
    const res = await emitSocketAction('user:unlinkNfcCard', { userId: uid });
    if (res && res.ok) {
      if (typeof window.saveAccountsRegistryDirect === 'function') {
        await window.saveAccountsRegistryDirect(res.user);
      }
      if (typeof showToast === 'function') showToast('ยกเลิกการเชื่อมต่อบัตรนักศึกษา NFC แล้ว', 'info');
      refreshNfcLinkModalState();
      if (_isOpen) populateVirtualIdCard(res.user, _viewingOrg, false);
      if (typeof window.refreshSelfProfileConnectionRows === 'function') {
        window.refreshSelfProfileConnectionRows(res.user);
      }
      if (typeof window.renderAll === 'function') window.renderAll();
    }
  }

  // =========================================================================
  // DUAL-MODE SMART SCANNER MODAL (QR CAMERA + NFC CARD TAP READER)
  // =========================================================================
  function ensureSmartQrScannerDom() {
    injectStylesOnce();
    let modal = document.getElementById('smartQrScannerModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'smartQrScannerModal';
    modal.className = 'fixed inset-0 z-[99] hidden items-center justify-center p-4 select-none';
    modal.innerHTML = `
      <div onclick="closeSmartQrScannerModal()"
        class="fixed inset-0 bg-slate-950/80 backdrop-blur-md -z-10"
        style="contain: strict; transform: translateZ(0);"></div>

      <div class="relative z-10 w-full max-w-[420px] bg-card text-card-foreground border border-border rounded-[28px] p-5 shadow-2xl space-y-4">
        <!-- Header -->
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-9 h-9 rounded-full gradient-primary text-white flex items-center justify-center shrink-0 shadow-sm">
              <i data-lucide="scan-line" class="w-4 h-4"></i>
            </span>
            <div class="min-w-0">
              <h3 id="smartScannerModalTitle" class="font-bold text-sm sm:text-base text-foreground leading-tight truncate">สแกน QR / แตะบัตร NFC</h3>
              <p id="smartScannerModalSub" class="text-[11px] text-muted-foreground truncate">สแกนบัตรสมาชิก, แตะบัตรนักศึกษา NFC, เช็คชื่อ หรือ QR ทั่วไป</p>
            </div>
          </div>
          <button type="button" onclick="closeSmartQrScannerModal()" aria-label="ปิดหน้าต่างสแกน"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Mode Switcher Pill (Camera QR | Tap NFC Card) -->
        <div class="grid grid-cols-2 gap-1 p-1 rounded-full bg-muted/75 border border-border/70">
          <button type="button" id="btnScannerTabQR" onclick="switchSmartScannerMode('QR')"
            class="h-9 px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer gradient-primary text-white shadow-xs">
            <i data-lucide="camera" class="w-3.5 h-3.5"></i>
            <span>กล้องสแกน QR</span>
          </button>
          <button type="button" id="btnScannerTabNFC" onclick="switchSmartScannerMode('NFC')"
            class="h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer text-muted-foreground hover:text-foreground">
            <i data-lucide="radio" class="w-3.5 h-3.5"></i>
            <span>แตะบัตร NFC</span>
          </button>
        </div>

        <!-- ==================== TAB 1: CAMERA QR MODE ==================== -->
        <div id="smartScannerQrPane" class="space-y-3.5">
          <div id="smartQrCameraStage" class="relative w-full aspect-square max-h-[290px] rounded-[20px] overflow-hidden bg-slate-950 border border-border/80 flex items-center justify-center">
            <div id="smartQrReader" class="w-full h-full"></div>

            <!-- Rounded Inner Corner Brackets & Laser Overlay -->
            <div id="smartQrOverlay" class="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div class="relative w-52 h-52">
                <span class="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-white rounded-tl-xl"></span>
                <span class="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-white rounded-tr-xl"></span>
                <span class="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-white rounded-bl-xl"></span>
                <span class="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-white rounded-br-xl"></span>
                <div class="smart-qr-laser absolute inset-x-2 top-2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399]"></div>
              </div>
            </div>

            <!-- Status / Error Message inside Viewfinder -->
            <div id="smartQrStatusOverlay" class="hidden absolute inset-0 bg-slate-950/85 text-white p-5 flex-col items-center justify-center text-center gap-2.5">
              <i data-lucide="camera-off" class="w-8 h-8 text-amber-400"></i>
              <p id="smartQrStatusMsg" class="text-xs text-white/85 leading-relaxed">กำลังเปิดกล้อง...</p>
              <button type="button" onclick="document.getElementById('smartQrImageInput')?.click()"
                class="px-4 py-2 rounded-full bg-white text-slate-900 text-xs font-bold shadow cursor-pointer">
                เลือกรูป QR จากเครื่องแทน
              </button>
            </div>
          </div>

          <!-- Camera Utility Bar -->
          <div class="flex items-center justify-between gap-2">
            <button type="button" onclick="flipSmartQrCamera()"
              class="flex-1 h-9 px-3 rounded-full border border-border bg-muted/50 hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 transition cursor-pointer">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-primary"></i>
              <span>สลับกล้อง</span>
            </button>
            <button type="button" id="btnSmartQrTorch" onclick="toggleSmartQrTorch()"
              class="hidden h-9 px-3 rounded-full border border-border bg-muted/50 hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 transition cursor-pointer">
              <i data-lucide="flashlight" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>แฟลช</span>
            </button>
            <button type="button" onclick="document.getElementById('smartQrImageInput')?.click()"
              class="flex-1 h-9 px-3 rounded-full border border-border bg-muted/50 hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center justify-center gap-1.5 transition cursor-pointer">
              <i data-lucide="image" class="w-3.5 h-3.5 text-emerald-500"></i>
              <span>สแกนจากรูป</span>
            </button>
            <input id="smartQrImageInput" type="file" accept="image/*" class="hidden" onchange="handleSmartQrFileUpload(event)" />
          </div>
        </div>

        <!-- ==================== TAB 2: NFC TAP READER MODE ==================== -->
        <div id="smartScannerNfcPane" class="hidden space-y-3">
          <!-- Admin Auto-Checkin Toggle (Shown only for Admins during an active meeting) -->
          <div id="smartNfcAdminAutoRow" class="hidden items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08]">
            <div class="min-w-0">
              <div class="text-xs font-bold text-emerald-700 dark:text-emerald-300">เช็คชื่ออัตโนมัติเมื่อแตะบัตร</div>
              <div class="text-[10.5px] text-emerald-700/75 dark:text-emerald-300/75">แตะบัตรนักศึกษาแล้วเช็คชื่อเข้าประชุมรอบนี้ทันที</div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer shrink-0">
              <input type="checkbox" id="smartNfcAutoCheckinToggle" onchange="toggleSmartNfcAutoCheckin(this.checked)" class="sr-only peer" />
              <div class="w-11 h-6 bg-slate-300 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>

          <!-- Continuous Multi-Person NFC Mode Toggle (Shown only in Admin view) -->
          <div id="smartNfcContinuousRow" class="hidden items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border border-primary/25 bg-primary/[0.06]">
            <div class="min-w-0">
              <div class="text-xs font-bold text-foreground">เปิด NFC ค้างไว้</div>
            </div>
            <label class="relative inline-flex items-center cursor-pointer shrink-0">
              <input type="checkbox" id="smartNfcContinuousToggle" checked onchange="toggleSmartNfcContinuousMode(this.checked)" class="sr-only peer" />
              <div class="w-11 h-6 bg-slate-300 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
            </label>
          </div>

          <!-- Live Continuous Session Counter & Recent Tapped Chips -->
          <div id="smartNfcSessionStrip" class="hidden rounded-2xl border border-border/80 bg-muted/40 px-3.5 py-2.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                <span id="smartNfcSessionCountLabel">แตะบัตรแล้ว 0 คน</span>
              </div>
              <button type="button" onclick="clearSmartNfcSessionLog()"
                class="text-[10.5px] font-semibold text-muted-foreground hover:text-foreground transition cursor-pointer whitespace-nowrap">
                ล้างรายการ
              </button>
            </div>
            <div id="smartNfcSessionChips" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"></div>
          </div>

          <div class="rounded-[20px] border border-border/80 bg-muted/30 p-5 flex flex-col items-center text-center gap-3">
            <div class="relative w-24 h-24 flex items-center justify-center">
              <span id="smartNfcPulse1" class="hidden absolute inset-0 rounded-full border-2 border-emerald-500/50 nfc-radar-ring"></span>
              <span id="smartNfcPulse2" class="hidden absolute inset-0 rounded-full border-2 border-indigo-400/40 nfc-radar-ring-delay"></span>
              <div id="smartNfcRadarCore" class="relative z-10 w-16 h-16 rounded-full bg-primary/12 border border-primary/30 text-primary flex items-center justify-center shadow-sm transition-all">
                <svg viewBox="0 0 24 24" class="w-9 h-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6" />
                  <path d="M11.6 6.8a7.4 7.4 0 0 1 0 10.4" />
                  <path d="M14.7 4.4a10.6 10.6 0 0 1 0 15.2" />
                </svg>
              </div>
            </div>

            <div class="space-y-1">
              <p id="smartNfcStatusTitle" class="text-sm font-bold text-foreground">พร้อมรับการแตะบัตร NFC</p>
              <p id="smartNfcStatusDesc" class="text-[11px] text-muted-foreground leading-relaxed">
                นำบัตรนักศึกษาที่เชื่อมไว้แล้วแตะที่ด้านหลังโทรศัพท์ หรือเครื่องอ่าน USB NFC
              </p>
            </div>

            <!-- Instant Live NFC Read Banner inside Scanner -->
            <div id="smartNfcDetectedBanner" class="hidden w-full rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-center space-y-0.5">
              <div class="inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                <svg viewBox="0 0 24 24" class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                <span id="smartNfcDetectedTitle">อ่านบัตร NFC ได้แล้ว!</span>
              </div>
              <div id="smartNfcDetectedUid" class="font-mono text-xs font-bold text-foreground tracking-wider">-</div>
            </div>

            <button type="button" id="btnStartSmartNfcReader" onclick="startWebNfcScanReader()"
              class="w-full h-10 px-4 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-[0.98] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer">
              <i data-lucide="radio" class="w-4 h-4 shrink-0"></i>
              <span id="btnStartSmartNfcReaderLabel">เปิด NFC ค้างไว้</span>
            </button>
          </div>

          <!-- USB NFC Reader Instant Input -->
          <form onsubmit="submitSmartNfcUsbInput(event)" class="flex items-center gap-2">
            <input id="smartNfcUsbInput" type="text" autocomplete="off" placeholder="ช่องรับค่าเครื่องอ่าน USB NFC (แตะบัตรได้เลย)..."
              class="flex-1 h-9 px-3.5 rounded-full border border-border bg-background text-xs font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40" />
            <button type="submit"
              class="h-9 px-4 rounded-full border border-border bg-muted/60 hover:bg-muted text-foreground text-xs font-bold transition cursor-pointer shrink-0">
              อ่านค่า
            </button>
          </form>
        </div>

        <!-- Generic QR / Unlinked NFC Result Card -->
        <div id="smartQrGenericResult" class="hidden rounded-2xl border border-primary/30 bg-primary/[0.06] p-3.5 space-y-2.5"></div>

        <!-- Quick Manual Input (Member ID / Check-in 6-digit code) -->
        <form id="smartQrManualForm" onsubmit="submitSmartQrManualInput(event)" class="flex items-center gap-2 pt-1 border-t border-border/70">
          <input id="smartQrManualInput" type="text" placeholder="พิมพ์รหัสสมาชิก หรือรหัสเช็คชื่อ 6 หลัก..."
            class="flex-1 h-9 px-3.5 rounded-full border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40" />
          <button type="submit"
            class="h-9 px-4 rounded-full gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition active:scale-95 cursor-pointer shrink-0">
            ค้นหา
          </button>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    return modal;
  }

  function stopWebNfcScanReader() {
    if (_nfcScanAbort) {
      try { _nfcScanAbort.abort(); } catch (e) {}
      _nfcScanAbort = null;
    }
    _nfcScanListening = false;
    _nfcHandlingTap = false;
    _nfcLastUid = '';
    _nfcLastTapTs = 0;
    const p1 = document.getElementById('smartNfcPulse1');
    const p2 = document.getElementById('smartNfcPulse2');
    const lbl = document.getElementById('btnStartSmartNfcReaderLabel');
    if (p1) p1.classList.add('hidden');
    if (p2) p2.classList.add('hidden');
    if (lbl) lbl.textContent = getNfcStartButtonLabel();
  }

  function toggleSmartNfcAutoCheckin(checked) {
    _scannerAutoCheckin = isAdminViewNow() ? Boolean(checked) : false;
    if (_nfcScanListening) restoreContinuousNfcWaitingUi();
  }

  function toggleSmartNfcContinuousMode(checked) {
    _nfcContinuousMode = isAdminViewNow() ? Boolean(checked) : false;
    const lbl = document.getElementById('btnStartSmartNfcReaderLabel');
    if (lbl && !_nfcScanListening) {
      lbl.textContent = getNfcStartButtonLabel();
    }
    if (_nfcScanListening) restoreContinuousNfcWaitingUi();
  }

  function renderSmartNfcSessionStrip() {
    const strip = document.getElementById('smartNfcSessionStrip');
    const countEl = document.getElementById('smartNfcSessionCountLabel');
    const chipsEl = document.getElementById('smartNfcSessionChips');
    if (!strip || !countEl || !chipsEl) return;
    if (!isAdminViewNow() || !_nfcSessionLog.length) {
      strip.classList.add('hidden');
      chipsEl.innerHTML = '';
      return;
    }
    strip.classList.remove('hidden');
    const checkedCount = _nfcSessionLog.filter(i => i.status === 'checked_in' || i.status === 'already').length;
    countEl.textContent = checkedCount > 0
      ? `เช็คชื่อด้วย NFC รอบนี้แล้ว ${checkedCount} คน`
      : `สแกนบัตร NFC รอบนี้แล้ว ${_nfcSessionLog.length} คน`;
    chipsEl.innerHTML = _nfcSessionLog.slice(0, 6).map(item => {
      const isOk = item.status === 'checked_in' || item.status === 'already';
      const badgeCls = isOk
        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
        : 'bg-primary/12 border-primary/25 text-primary';
      return `
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10.5px] font-bold whitespace-nowrap shrink-0 ${badgeCls}">
          <span>${isOk ? '✓' : '●'}</span>
          <span>${esc(item.name)}</span>
          <span class="opacity-70 font-mono text-[9.5px]">${esc(item.timeStr)}</span>
        </span>
      `;
    }).join('');
  }

  function clearSmartNfcSessionLog() {
    _nfcSessionLog = [];
    renderSmartNfcSessionStrip();
  }

  function recordSmartNfcSessionEntry(member, status) {
    if (!member || !member.id) return;
    const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const name = member.nickname || member.firstName || member.id;
    // Deduplicate same member so counter reflects unique people in this session
    _nfcSessionLog = [
      { id: member.id, name, timeStr: nowStr, status },
      ..._nfcSessionLog.filter(x => x.id !== member.id)
    ].slice(0, 50);
    renderSmartNfcSessionStrip();
  }

  async function startWebNfcScanReader(options = {}) {
    const silent = Boolean(options && options.silent);
    if (!supportsWebNfc()) {
      if (!silent && typeof showToast === 'function') {
        showToast('Web NFC รองรับบน Android Chrome เท่านั้น — สามารถแตะบัตรผ่านเครื่องอ่าน USB NFC ในช่องด้านล่างได้ครับ', 'info');
      }
      const usbInput = document.getElementById('smartNfcUsbInput');
      if (usbInput) usbInput.focus();
      return;
    }

    if (_nfcScanListening) {
      if (silent) return; // Already continuously listening!
      stopWebNfcScanReader();
      resetNfcRadarVisual('smartNfcRadarCore', 'smartNfcDetectedBanner');
      const t = document.getElementById('smartNfcStatusTitle');
      if (t) t.textContent = 'หยุดรอแตะบัตรแล้ว';
      return;
    }

    stopWebNfcLinkScan();
    resetNfcRadarVisual('smartNfcRadarCore', 'smartNfcDetectedBanner');
    const resBox = document.getElementById('smartQrGenericResult');
    if (resBox) { resBox.classList.add('hidden'); resBox.innerHTML = ''; }
    const p1 = document.getElementById('smartNfcPulse1');
    const p2 = document.getElementById('smartNfcPulse2');
    const core = document.getElementById('smartNfcRadarCore');
    const titleEl = document.getElementById('smartNfcStatusTitle');
    const descEl = document.getElementById('smartNfcStatusDesc');
    const lbl = document.getElementById('btnStartSmartNfcReaderLabel');

    const onCardRead = async (event) => {
      const cardUid = extractNfcUidFromEvent(event);
      if (!cardUid) return;
      const formatted = formatNfcUidDisplay(cardUid);
      const now = Date.now();
      // Prevent duplicate triggers while the SAME card is still held on the back of the phone
      if (formatted && formatted === _nfcLastUid && (now - _nfcLastTapTs) < 2600) return;
      if (_nfcHandlingTap) return;
      _nfcLastUid = formatted;
      _nfcLastTapTs = now;
      await handleNfcCardTapped(cardUid);
    };

    try {
      _nfcScanAbort = new AbortController();
      const reader = new window.NDEFReader();
      // Attach listeners BEFORE scan() so immediate tap fires instantaneously!
      reader.addEventListener('reading', onCardRead);
      reader.addEventListener('readingerror', (ev) => {
        if (ev && ev.serialNumber) {
          onCardRead(ev);
          return;
        }
        if (typeof showToast === 'function') showToast('อ่านบัตรไม่สำเร็จ กรุณาลองแตะบัตรใหม่อีกครั้ง', 'warning');
      });

      await reader.scan({ signal: _nfcScanAbort.signal });
      _nfcScanListening = true;

      if (p1) p1.classList.remove('hidden');
      if (p2) p2.classList.remove('hidden');
      if (core) {
        core.classList.remove('bg-primary/12', 'border-primary/30', 'text-primary');
        core.classList.add('bg-emerald-500/20', 'border-emerald-500/50', 'text-emerald-500');
      }
      if (titleEl) {
        titleEl.textContent = isAdminViewNow() && _nfcContinuousMode
          ? 'เปิด NFC ค้างไว้แล้ว'
          : 'กำลังรอแตะบัตรนักศึกษา...';
      }
      if (descEl) {
        descEl.textContent = isAdminViewNow() && _scannerAutoCheckin && isMeetingLiveNow()
          ? 'แตะบัตรนักศึกษาที่ด้านหลังเครื่องเพื่อเช็คชื่อได้ทันที'
          : 'แตะบัตรนักศึกษาที่ด้านหลังเครื่องเพื่อดูข้อมูลสมาชิก';
      }
      if (lbl) lbl.textContent = getNfcStartButtonLabel();
    } catch (err) {
      stopWebNfcScanReader();
      resetNfcRadarVisual('smartNfcRadarCore', 'smartNfcDetectedBanner');
      if (err && err.name === 'AbortError') return;
      if (!silent && typeof showToast === 'function') {
        showToast('ไม่สามารถเปิด NFC ได้ กรุณาเปิด NFC ในการตั้งค่ามือถือและอนุญาตสิทธิ์', 'error');
      }
    }
  }

  async function submitSmartNfcUsbInput(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('smartNfcUsbInput');
    const val = (input?.value || '').trim();
    if (!val) return;
    input.value = '';
    const formatted = formatNfcUidDisplay(val);
    _nfcLastUid = formatted;
    _nfcLastTapTs = Date.now();
    await handleNfcCardTapped(val);
  }

  async function handleNfcCardTapped(rawUid) {
    const formattedUid = formatNfcUidDisplay(rawUid);
    if (!formattedUid) return;
    _nfcHandlingTap = true;

    try {
      const adminContinuous = isAdminViewNow() && _nfcContinuousMode;
      // Only keep NDEFReader open continuously in Admin view when continuous toggle is ON
      if (!adminContinuous) {
        stopWebNfcScanReader();
      }
      if (navigator.vibrate) {
        try { navigator.vibrate([45, 30, 70]); } catch (e) {}
      }
      if (typeof playNotificationSound === 'function') playNotificationSound('success');

      // Clear any previous generic/unlinked box
      const resBox = document.getElementById('smartQrGenericResult');
      if (resBox) {
        resBox.classList.add('hidden');
        resBox.innerHTML = '';
      }

      showNfcRadarSuccess(
        'smartNfcRadarCore',
        'smartNfcDetectedBanner',
        'smartNfcDetectedTitle',
        'smartNfcDetectedUid',
        'smartNfcStatusTitle',
        'smartNfcStatusDesc',
        formattedUid,
        'อ่านบัตร NFC ได้แล้ว!',
        'กำลังค้นหาข้อมูลเจ้าของบัตร...'
      );

      let member = findMemberByNfcUid(formattedUid);
      if (!member && typeof window.syncAccountsRegistryDirect === 'function') {
        try {
          await Promise.race([
            window.syncAccountsRegistryDirect(true),
            new Promise(resolve => setTimeout(resolve, 2200))
          ]);
        } catch (e) {}
        member = findMemberByNfcUid(formattedUid);
      }

      if (member) {
        const state = window.appState || {};
        const stateUser = (state.users || []).find(u => u && u.id === member.id) || member;
        const isAdminView = isAdminViewNow();
        const isMeetingActive = isMeetingLiveNow();
        const allowAutoCheckin = isAdminView && isMeetingActive && _scannerAutoCheckin;
        const useContinuous = isAdminView && _nfcContinuousMode;
        let checkinStatus = 'scanned';

        showNfcRadarSuccess(
          'smartNfcRadarCore',
          'smartNfcDetectedBanner',
          'smartNfcDetectedTitle',
          'smartNfcDetectedUid',
          'smartNfcStatusTitle',
          'smartNfcStatusDesc',
          formattedUid,
          `พบข้อมูล: ${member.nickname || member.firstName}`,
          allowAutoCheckin
            ? 'กำลังเช็คชื่อและแสดง Virtual ID Card...'
            : 'กำลังเปิด Virtual ID Card...'
        );

        if (allowAutoCheckin) {
          if (!stateUser.checkedIn) {
            const res = await emitSocketAction('admin:checkIn', member.id);
            if (res && res.ok) {
              checkinStatus = 'checked_in';
              if (typeof showToast === 'function') {
                showToast(res.message || `เช็คชื่อ ${member.nickname || member.firstName} ด้วยบัตร NFC สำเร็จ!`, 'success');
              }
              if (typeof window.renderAll === 'function') window.renderAll();
            }
          } else {
            checkinStatus = 'already';
          }
        }

        if (isAdminView) {
          recordSmartNfcSessionEntry(member, checkinStatus);
        }

        const freshMember = findMemberByIdentifier(member.id) || member;
        if (useContinuous) {
          // Pure Card-Only 3D spin-pop reveal on top of the still-open NFC scanner, then auto-return!
          openVirtualIdCardModal({
            user: freshMember,
            org: getActiveOrganization(),
            spinReveal: true,
            isScanned: true,
            pureCardOnly: true,
            continuousReturnMs: 2400
          });
        } else {
          setTimeout(async () => {
            await closeSmartQrScannerModal();
            openVirtualIdCardModal({
              user: freshMember,
              org: getActiveOrganization(),
              spinReveal: true,
              isScanned: true
            });
          }, 360);
        }
        return;
      }

      // Card UID read successfully, but not yet linked to any account -> show immediately
      showNfcRadarSuccess(
        'smartNfcRadarCore',
        'smartNfcDetectedBanner',
        'smartNfcDetectedTitle',
        'smartNfcDetectedUid',
        'smartNfcStatusTitle',
        'smartNfcStatusDesc',
        formattedUid,
        'อ่านบัตร NFC ได้แล้ว (ยังไม่ผูกบัญชี)',
        isAdminViewNow() && _nfcContinuousMode
          ? 'แตะบัตรคนถัดไปได้ทันที หรือผูกบัตรนี้จากปุ่มด้านล่าง'
          : 'สามารถผูกบัตรนี้เข้ากับบัญชีของคุณได้ทันทีจากปุ่มด้านล่าง'
      );
      if (resBox) {
        const me = getCurrentMemberData();
        const canQuickLink = Boolean(me && me.id && !me.nfcUid);
        const encodedUid = encodeURIComponent(formattedUid);
        resBox.classList.remove('hidden');
        resBox.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
              <i data-lucide="radio" class="w-3 h-3"></i>
              <span>ยังไม่พบเจ้าของบัตร NFC นี้</span>
            </span>
          </div>
          <div class="text-xs font-mono text-foreground bg-card border border-border/80 rounded-xl px-3 py-2 flex items-center justify-between">
            <span class="text-muted-foreground">UID</span>
            <span class="font-bold">${esc(formattedUid)}</span>
          </div>
          <div class="flex items-center gap-2">
            ${canQuickLink ? `
              <button type="button" onclick="quickLinkTappedNfcToMe('${encodedUid}')"
                class="flex-1 h-9 px-3 rounded-full gradient-primary text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer">
                <i data-lucide="link-2" class="w-3.5 h-3.5"></i>
                <span>ผูกบัตรนี้กับบัญชีฉันเลย</span>
              </button>
            ` : ''}
            <button type="button" onclick="copySmartQrDecodedText('${encodedUid}')"
              class="${canQuickLink ? 'px-3.5' : 'flex-1'} h-9 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i>
              <span>คัดลอก UID</span>
            </button>
          </div>
        `;
        if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
      }
      if (!supportsWebNfc()) {
        const usbInput = document.getElementById('smartNfcUsbInput');
        if (usbInput) setTimeout(() => { try { usbInput.focus(); } catch (e) {} }, 80);
      }
    } finally {
      _nfcHandlingTap = false;
    }
  }

  async function quickLinkTappedNfcToMe(encodedUid) {
    const uidVal = decodeURIComponent(encodedUid || '');
    if (!uidVal) return;
    const ok = await saveLinkedNfcUidForCurrentUser(uidVal);
    if (ok) {
      await closeSmartQrScannerModal();
      openVirtualIdCardModal({ spinReveal: true });
    }
  }

  async function switchSmartScannerMode(mode) {
    _scannerMode = mode === 'NFC' ? 'NFC' : 'QR';
    const isNfc = _scannerMode === 'NFC';

    const qrPane = document.getElementById('smartScannerQrPane');
    const nfcPane = document.getElementById('smartScannerNfcPane');
    const manualForm = document.getElementById('smartQrManualForm');
    const btnQr = document.getElementById('btnScannerTabQR');
    const btnNfc = document.getElementById('btnScannerTabNFC');
    const resBox = document.getElementById('smartQrGenericResult');

    if (resBox) {
      resBox.classList.add('hidden');
      resBox.innerHTML = '';
    }
    if (qrPane) qrPane.classList.toggle('hidden', isNfc);
    if (nfcPane) nfcPane.classList.toggle('hidden', !isNfc);
    if (manualForm) manualForm.classList.toggle('hidden', isNfc);

    const activeTabCls = 'h-9 px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer gradient-primary text-white shadow-xs';
    const inactiveTabCls = 'h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer text-muted-foreground hover:text-foreground';
    if (btnQr) btnQr.className = isNfc ? inactiveTabCls : activeTabCls;
    if (btnNfc) btnNfc.className = isNfc ? activeTabCls : inactiveTabCls;

    if (isNfc) {
      stopSmartQrScanner(); // Non-blocking stop so switching to NFC tab is instantaneous
      resetNfcRadarVisual('smartNfcRadarCore', 'smartNfcDetectedBanner');

      // Admin-only NFC controls: hide BOTH Auto-Checkin & Continuous toggles completely in User view!
      const autoRow = document.getElementById('smartNfcAdminAutoRow');
      const autoCheck = document.getElementById('smartNfcAutoCheckinToggle');
      const contRow = document.getElementById('smartNfcContinuousRow');
      const contCheck = document.getElementById('smartNfcContinuousToggle');
      const subEl = document.getElementById('smartScannerModalSub');
      const isAdminView = isAdminViewNow();
      const isMeetingActive = isMeetingLiveNow();

      if (!isAdminView) {
        _scannerAutoCheckin = false;
        _nfcContinuousMode = false;
      }

      if (autoRow) {
        autoRow.classList.toggle('hidden', !(isAdminView && isMeetingActive));
        autoRow.classList.toggle('flex', isAdminView && isMeetingActive);
      }
      if (autoCheck) autoCheck.checked = Boolean(_scannerAutoCheckin && isAdminView && isMeetingActive);

      if (contRow) {
        contRow.classList.toggle('hidden', !isAdminView);
        contRow.classList.toggle('flex', isAdminView);
      }
      if (contCheck) contCheck.checked = Boolean(_nfcContinuousMode && isAdminView);

      if (subEl) {
        subEl.textContent = isAdminView
          ? 'สแกนบัตรสมาชิก, แตะบัตรนักศึกษา NFC, เช็คชื่อ หรือ QR ทั่วไป'
          : 'สแกน QR Code หรือแตะบัตรนักศึกษา NFC เพื่อดูข้อมูลสมาชิก';
      }

      renderSmartNfcSessionStrip();

      const titleEl = document.getElementById('smartNfcStatusTitle');
      const descEl = document.getElementById('smartNfcStatusDesc');
      const lbl = document.getElementById('btnStartSmartNfcReaderLabel');
      if (!supportsWebNfc()) {
        if (titleEl) titleEl.textContent = 'พร้อมรับค่าจากเครื่องอ่าน USB NFC';
        if (descEl) {
          descEl.textContent = isAdminView
            ? 'แตะบัตรนักศึกษาที่เครื่องอ่าน USB NFC ได้เลย (Web NFC มือถือรองรับบน Android Chrome)'
            : 'แตะบัตรนักศึกษาเพื่อดูข้อมูลสมาชิก (Web NFC มือถือรองรับบน Android Chrome)';
        }
        if (lbl) lbl.textContent = getNfcStartButtonLabel();
        const usbInput = document.getElementById('smartNfcUsbInput');
        if (usbInput) setTimeout(() => { try { usbInput.focus(); } catch (e) {} }, 100);
      } else if (_nfcScanListening) {
        restoreContinuousNfcWaitingUi();
      } else {
        if (titleEl) titleEl.textContent = isAdminView ? 'พร้อมเปิด NFC ค้างไว้' : 'พร้อมแตะบัตร NFC';
        if (descEl) {
          descEl.textContent = isAdminView
            ? 'กดปุ่มด้านล่างเพื่อเปิดรับการแตะบัตรนักศึกษาที่ด้านหลังโทรศัพท์'
            : 'แตะบัตรนักศึกษาที่ด้านหลังโทรศัพท์เพื่อดูข้อมูลสมาชิก';
        }
        if (lbl) lbl.textContent = getNfcStartButtonLabel();
      }
    } else {
      stopWebNfcScanReader();
      await startSmartQrCamera();
    }
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  let _scannerSessionSeq = 0;

  function forceReleaseScannerVideoTracks(containerId = 'smartQrReader') {
    try {
      const root = document.getElementById(containerId);
      if (!root) return;
      const videos = root.querySelectorAll('video');
      videos.forEach((vid) => {
        try {
          const stream = vid.srcObject;
          if (stream && typeof stream.getTracks === 'function') {
            stream.getTracks().forEach((track) => {
              try { track.stop(); } catch (e) {}
            });
          }
          vid.srcObject = null;
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch (e) {}
      });
    } catch (e) {}
  }

  async function stopSmartQrScanner() {
    _scannerSessionSeq++;
    _scannerTorchOn = false;
    const inst = _scannerInstance;
    _scannerInstance = null;
    _isScannerRunning = false;

    if (inst) {
      try {
        const state = typeof inst.getState === 'function' ? inst.getState() : 2;
        // Html5QrcodeScannerState: 2 = SCANNING, 3 = PAUSED
        if (state === 2 || state === 3) {
          await inst.stop();
        } else {
          await inst.stop().catch(() => {});
        }
      } catch (e) {}
      try {
        inst.clear();
      } catch (e) {}
    }

    // Hard-stop any lingering MediaStream tracks in <video> elements so browser camera LED turns off 100%
    forceReleaseScannerVideoTracks('smartQrReader');
    const readerEl = document.getElementById('smartQrReader');
    if (readerEl) readerEl.innerHTML = '';
  }

  window.addEventListener('pagehide', () => {
    stopSmartQrScanner();
  });

  async function startSmartQrCamera() {
    const statusBox = document.getElementById('smartQrStatusOverlay');
    const statusMsg = document.getElementById('smartQrStatusMsg');
    const torchBtn = document.getElementById('btnSmartQrTorch');
    if (torchBtn) torchBtn.classList.add('hidden');

    await stopSmartQrScanner();
    const mySeq = ++_scannerSessionSeq;

    if (typeof Html5Qrcode === 'undefined') {
      if (statusBox && statusMsg) {
        statusMsg.textContent = 'กำลังโหลดตัวอ่าน QR Code กรุณารอสักครู่หรือสแกนจากรูปภาพ';
        statusBox.classList.remove('hidden');
        statusBox.classList.add('flex');
      }
      return;
    }

    if (statusBox) {
      statusBox.classList.add('hidden');
      statusBox.classList.remove('flex');
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      if (statusBox && statusMsg) {
        statusMsg.textContent = 'อุปกรณ์นี้ไม่รองรับการเปิดกล้องในเบราว์เซอร์ (ใช้ปุ่ม "สแกนจากรูป" หรือแท็บ "แตะบัตร NFC" ได้ครับ)';
        statusBox.classList.remove('hidden');
        statusBox.classList.add('flex');
      }
      return;
    }

    let instance = null;
    try {
      instance = new Html5Qrcode('smartQrReader', { verbose: false });
      _scannerInstance = instance;
      const startPromise = instance.start(
        { facingMode: _scannerFacingMode },
        { fps: 12, qrbox: { width: 210, height: 210 }, aspectRatio: 1.0 },
        (decodedText) => {
          if (_scannerHandlingResult || mySeq !== _scannerSessionSeq) return;
          _scannerHandlingResult = true;
          handleSmartQrDecoded(decodedText);
        },
        () => {}
      );
      // Guard: if startPromise resolves LATE (even after timeout/close), immediately kill camera stream!
      startPromise.then(() => {
        const modalEl = document.getElementById('smartQrScannerModal');
        if (mySeq !== _scannerSessionSeq || !modalEl || modalEl.classList.contains('hidden') || _scannerMode !== 'QR') {
          try { instance.stop().catch(() => {}); } catch (e) {}
          try { instance.clear(); } catch (e) {}
          forceReleaseScannerVideoTracks('smartQrReader');
        }
      }).catch(() => {});

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('CAMERA_START_TIMEOUT')), 6000)
      );
      await Promise.race([startPromise, timeoutPromise]);

      // If user closed modal or switched to NFC while camera was starting, immediately stop stream
      const modalEl = document.getElementById('smartQrScannerModal');
      if (mySeq !== _scannerSessionSeq || !modalEl || modalEl.classList.contains('hidden') || _scannerMode !== 'QR') {
        try { await instance.stop(); } catch (e) {}
        try { instance.clear(); } catch (e) {}
        forceReleaseScannerVideoTracks('smartQrReader');
        if (_scannerInstance === instance) _scannerInstance = null;
        _isScannerRunning = false;
        return;
      }
      _isScannerRunning = true;

      // Detect torch capability if supported on mobile rear camera
      try {
        const caps = instance.getRunningTrackCameraCapabilities && instance.getRunningTrackCameraCapabilities();
        if (caps && caps.torchFeature && caps.torchFeature().isSupported() && torchBtn) {
          torchBtn.classList.remove('hidden');
        }
      } catch (e) {}
    } catch (err) {
      _isScannerRunning = false;
      if (instance) {
        try { await instance.stop(); } catch (e) {}
        try { instance.clear(); } catch (e) {}
      }
      if (_scannerInstance === instance) _scannerInstance = null;
      forceReleaseScannerVideoTracks('smartQrReader');
      if (mySeq !== _scannerSessionSeq) return;
      if (statusBox && statusMsg) {
        statusMsg.textContent = 'ไม่สามารถเปิดกล้องได้ (กรุณาอนุญาตสิทธิ์กล้อง หรือใช้ปุ่ม "สแกนจากรูป" / แท็บ "แตะบัตร NFC" แทน)';
        statusBox.classList.remove('hidden');
        statusBox.classList.add('flex');
      }
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    }
  }

  async function openSmartQrScannerModal(initialMode = 'QR', options = {}) {
    if (_isOpen) closeVirtualIdCardModal(true);
    closeNfcLinkModal();

    const modal = ensureSmartQrScannerDom();
    _scannerHandlingResult = false;
    const mode = (typeof initialMode === 'string' && initialMode.toUpperCase() === 'NFC') ? 'NFC' : 'QR';
    const isAdminView = isAdminViewNow();
    _scannerAutoCheckin = isAdminView && Boolean(options && options.autoCheckin);
    if (!isAdminView) {
      _nfcContinuousMode = false;
    } else if (options && typeof options.continuous === 'boolean') {
      _nfcContinuousMode = options.continuous;
    } else if (mode === 'NFC') {
      _nfcContinuousMode = true;
    }

    const resBox = document.getElementById('smartQrGenericResult');
    if (resBox) {
      resBox.classList.add('hidden');
      resBox.innerHTML = '';
    }
    const manualInput = document.getElementById('smartQrManualInput');
    if (manualInput) manualInput.value = '';

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();

    if (typeof window.syncAccountsRegistryDirect === 'function') {
      window.syncAccountsRegistryDirect(false);
    }

    // Preserve user gesture on Android Chrome by starting Web NFC immediately when launched in NFC mode!
    const shouldAutoStartNfc = mode === 'NFC' && supportsWebNfc() && options.autoStart !== false;
    switchSmartScannerMode(mode);
    if (shouldAutoStartNfc) {
      startWebNfcScanReader({ silent: true });
    }
  }

  async function closeSmartQrScannerModal() {
    clearVirtualIdAutoReturnTimer();
    if (_isOpen) closeVirtualIdCardModal(true);
    // Hide modal synchronously in 0ms FIRST so UI never hangs even if camera teardown is slow
    const modal = document.getElementById('smartQrScannerModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
    _scannerHandlingResult = false;
    stopWebNfcScanReader();
    await stopSmartQrScanner();
  }

  async function flipSmartQrCamera() {
    _scannerFacingMode = _scannerFacingMode === 'environment' ? 'user' : 'environment';
    await startSmartQrCamera();
  }

  async function toggleSmartQrTorch() {
    if (!_scannerInstance || !_isScannerRunning) return;
    try {
      const caps = _scannerInstance.getRunningTrackCameraCapabilities && _scannerInstance.getRunningTrackCameraCapabilities();
      if (caps && caps.torchFeature && caps.torchFeature().isSupported()) {
        _scannerTorchOn = !_scannerTorchOn;
        await caps.torchFeature().apply(_scannerTorchOn);
        const btn = document.getElementById('btnSmartQrTorch');
        if (btn) {
          btn.classList.toggle('bg-amber-500/20', _scannerTorchOn);
          btn.classList.toggle('border-amber-500/40', _scannerTorchOn);
        }
      }
    } catch (e) {}
  }

  async function handleSmartQrFileUpload(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (typeof Html5Qrcode === 'undefined') {
      if (typeof showToast === 'function') showToast('ไม่พบตัวอ่าน QR Code', 'error');
      return;
    }

    await stopSmartQrScanner();
    try {
      const fileScanner = new Html5Qrcode('smartQrReader', { verbose: false });
      const decodedText = await fileScanner.scanFile(file, false);
      try { fileScanner.clear(); } catch (e) {}
      _scannerHandlingResult = true;
      handleSmartQrDecoded(decodedText);
    } catch (err) {
      if (typeof showToast === 'function') showToast('ไม่พบ QR Code ในรูปภาพที่เลือก กรุณาลองรูปที่ชัดเจนขึ้น', 'warning');
      await startSmartQrCamera();
    }
  }

  function submitSmartQrManualInput(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('smartQrManualInput');
    const val = (input?.value || '').trim();
    if (!val) return;
    _scannerHandlingResult = true;
    handleSmartQrDecoded(val);
  }

  // =========================================================================
  // INTELLIGENT QR PAYLOAD ROUTER
  // =========================================================================
  async function handleSmartQrDecoded(rawText) {
    const text = String(rawText || '').trim();
    if (!text) {
      _scannerHandlingResult = false;
      return;
    }

    // Subtle haptic feedback on mobile
    if (navigator.vibrate) {
      try { navigator.vibrate(45); } catch (e) {}
    }

    // 1. Check if it's a Personal Virtual ID Card QR (?vid=... / COMSAN_VID:... / Member ID)
    let vidId = '';
    let vidOrgId = '';

    if (/[?&]vid=/i.test(text)) {
      try {
        const u = new URL(text, window.location.origin);
        vidId = (u.searchParams.get('vid') || '').trim();
        vidOrgId = (u.searchParams.get('org') || '').trim();
      } catch (e) {
        const m = text.match(/[?&]vid=([^&]+)/i);
        if (m) vidId = decodeURIComponent(m[1]);
        const mo = text.match(/[?&]org=([^&]+)/i);
        if (mo) vidOrgId = decodeURIComponent(mo[1]);
      }
    } else if (/^(?:COMSAN_)?VID:/i.test(text)) {
      const parts = text.split(':');
      vidId = (parts[1] || '').trim();
      vidOrgId = (parts[2] || '').trim();
    }

    // Also try matching plain member ID / studentId directly
    let matchedMember = vidId ? findMemberByIdentifier(vidId) : findMemberByIdentifier(text);

    // If vidId was present but member not in local cache yet, try quick cloud sync (2.2s max timeout)
    if (!matchedMember && vidId && typeof window.syncAccountsRegistryDirect === 'function') {
      try {
        await Promise.race([
          window.syncAccountsRegistryDirect(true),
          new Promise(resolve => setTimeout(resolve, 2200))
        ]);
      } catch (e) {}
      matchedMember = findMemberByIdentifier(vidId);
    }

    if (matchedMember) {
      if (typeof playNotificationSound === 'function') playNotificationSound('success');
      await closeSmartQrScannerModal();
      const targetOrg = getActiveOrganization(vidOrgId || undefined);
      openVirtualIdCardModal({
        user: matchedMember,
        org: targetOrg,
        spinReveal: true,
        isScanned: true
      });
      return;
    }

    // 2. Check if it's a Meeting Check-in QR Code (?checkin=... or CS-XXXXXX or 6-digit code)
    const isCheckinQr = /checkin=/i.test(text) || /^CS-\d{6}$/i.test(text) || /^\d{6}$/.test(text);
    if (isCheckinQr && typeof window.processUserAdminQrToken === 'function') {
      await closeSmartQrScannerModal();
      window.processUserAdminQrToken(text);
      return;
    }

    // 3. Any General QR Code (Website URL, Wi-Fi, Contact, Plain Text) -> Actionable Result Card!
    await stopSmartQrScanner();
    if (typeof playNotificationSound === 'function') playNotificationSound('success');
    renderSmartQrGenericResult(text);
  }

  function renderSmartQrGenericResult(decodedText) {
    const box = document.getElementById('smartQrGenericResult');
    if (!box) return;

    const isUrl = /^https?:\/\/\S+$/i.test(decodedText);
    const isWifi = /^WIFI:/i.test(decodedText);
    let badgeText = 'ข้อความ QR Code';
    let displayBody = decodedText;

    if (isUrl) {
      badgeText = 'ลิงก์เว็บไซต์';
    } else if (isWifi) {
      badgeText = 'เครือข่าย Wi-Fi';
      const ssidMatch = decodedText.match(/S:([^;]*)/i);
      const passMatch = decodedText.match(/P:([^;]*)/i);
      displayBody = `Wi-Fi: ${ssidMatch ? ssidMatch[1] : '-'}${passMatch && passMatch[1] ? `\nรหัสผ่าน: ${passMatch[1]}` : ''}`;
    }

    const encodedCopy = encodeURIComponent(decodedText);
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
          <i data-lucide="${isUrl ? 'globe' : isWifi ? 'wifi' : 'qr-code'}" class="w-3 h-3"></i>
          <span>${esc(badgeText)}</span>
        </span>
        <button type="button" onclick="resumeSmartQrScan()"
          class="text-[11px] font-bold text-primary hover:underline cursor-pointer">
          สแกนใหม่
        </button>
      </div>
      <div class="text-xs font-mono text-foreground break-all whitespace-pre-wrap bg-card border border-border/80 rounded-xl p-2.5 max-h-24 overflow-y-auto">${esc(displayBody)}</div>
      <div class="flex items-center gap-2">
        ${isUrl ? `
          <a href="${esc(decodedText)}" target="_blank" rel="noopener noreferrer"
            class="flex-1 h-9 px-3 rounded-full gradient-primary text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95 transition">
            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
            <span>เปิดลิงก์</span>
          </a>
        ` : ''}
        <button type="button" onclick="copySmartQrDecodedText('${encodedCopy}')"
          class="${isUrl ? 'px-4' : 'flex-1'} h-9 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer">
          <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          <span>คัดลอก</span>
        </button>
      </div>
    `;
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  function copySmartQrDecodedText(encoded) {
    const text = decodeURIComponent(encoded || '');
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        if (typeof showToast === 'function') showToast('คัดลอกข้อมูลจาก QR Code เรียบร้อยแล้ว', 'success');
      }).catch(() => {});
    }
  }

  async function resumeSmartQrScan() {
    _scannerHandlingResult = false;
    const box = document.getElementById('smartQrGenericResult');
    if (box) {
      box.classList.add('hidden');
      box.innerHTML = '';
    }
    await startSmartQrCamera();
  }

  // =========================================================================
  // DEEP-LINK AUTO-REVEAL (?vid=<id>&org=<orgId>) WHEN SCANNED BY PHONE CAMERA
  // =========================================================================
  function checkUrlForVirtualIdDeepLink() {
    try {
      const params = new URLSearchParams(window.location.search);
      const vid = (params.get('vid') || '').trim();
      const orgId = (params.get('org') || '').trim();
      if (!vid) return;

      const tryOpen = (attemptsLeft) => {
        const member = findMemberByIdentifier(vid);
        if (member) {
          // Clean query params so refreshing doesn't re-pop endlessly
          try {
            params.delete('vid');
            params.delete('org');
            const qs = params.toString();
            const cleanUrl = window.location.pathname + (qs ? `?${qs}` : '');
            window.history.replaceState({}, document.title, cleanUrl);
          } catch (e) {}

          openVirtualIdCardModal({
            user: member,
            org: getActiveOrganization(orgId || undefined),
            spinReveal: true,
            isScanned: true
          });
        } else if (attemptsLeft > 0) {
          setTimeout(() => tryOpen(attemptsLeft - 1), 600);
        }
      };

      setTimeout(() => tryOpen(8), 600);
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', checkUrlForVirtualIdDeepLink);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const nfcModal = document.getElementById('nfcLinkModal');
      if (nfcModal && !nfcModal.classList.contains('hidden')) {
        closeNfcLinkModal();
        return;
      }
      // Close Virtual ID Card first if it's layered on top of the Continuous NFC Scanner
      if (_isOpen) {
        closeVirtualIdCardModal();
        return;
      }
      const scannerModal = document.getElementById('smartQrScannerModal');
      if (scannerModal && !scannerModal.classList.contains('hidden')) {
        closeSmartQrScannerModal();
        return;
      }
    }
  });

  // Expose Globals
  window.openVirtualIdCardModal = openVirtualIdCardModal;
  window.closeVirtualIdCardModal = closeVirtualIdCardModal;
  window.flipVirtualIdCard = flipVirtualIdCard;
  window.openNfcLinkModal = openNfcLinkModal;
  window.closeNfcLinkModal = closeNfcLinkModal;
  window.startWebNfcLinkScan = startWebNfcLinkScan;
  window.submitUsbNfcLinkInput = submitUsbNfcLinkInput;
  window.unlinkMyNfcCard = unlinkMyNfcCard;
  window.openSmartQrScannerModal = openSmartQrScannerModal;
  window.closeSmartQrScannerModal = closeSmartQrScannerModal;
  window.switchSmartScannerMode = switchSmartScannerMode;
  window.startWebNfcScanReader = startWebNfcScanReader;
  window.submitSmartNfcUsbInput = submitSmartNfcUsbInput;
  window.toggleSmartNfcAutoCheckin = toggleSmartNfcAutoCheckin;
  window.toggleSmartNfcContinuousMode = toggleSmartNfcContinuousMode;
  window.pauseVirtualIdAutoReturn = pauseVirtualIdAutoReturn;
  window.returnToContinuousNfcScanner = returnToContinuousNfcScanner;
  window.clearSmartNfcSessionLog = clearSmartNfcSessionLog;
  window.quickLinkTappedNfcToMe = quickLinkTappedNfcToMe;
  window.flipSmartQrCamera = flipSmartQrCamera;
  window.toggleSmartQrTorch = toggleSmartQrTorch;
  window.handleSmartQrFileUpload = handleSmartQrFileUpload;
  window.submitSmartQrManualInput = submitSmartQrManualInput;
  window.copySmartQrDecodedText = copySmartQrDecodedText;
  window.resumeSmartQrScan = resumeSmartQrScan;
  window.adminCheckInScannedMember = adminCheckInScannedMember;
  window.copyScannedMemberSummary = copyScannedMemberSummary;
})();
