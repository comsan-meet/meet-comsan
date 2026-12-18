/**
 * COMSAN Meeting System - Unified Authentication & Account Controller (/auth)
 * Supports:
 * - KKU Account Login via Supabase Google OAuth (@kkumail.com / @kku.ac.th -> KKU SSO)
 * - Self-Service Email/Password Account Creation & Login
 * - Mandatory Admin Pending Approval Workflow with Live Auto-Redirect on Approval
 * - Admin Passcode / Org Account Login
 */

(function () {
  'use strict';

  const ALLOWED_KKU_DOMAINS = ['kkumail.com', 'kku.ac.th'];
  const PENDING_EMAIL_KEY = 'comsan_pending_approval_email';
  const TABLE_NAME = (window.COMSAN_SUPABASE_CONFIG && window.COMSAN_SUPABASE_CONFIG.tableName) || 'comsan_meeting_state';
  const ACCOUNTS_ROW_ID = 'accounts_registry';
  const ONBOARDING_ROW_ID = 'auth_onboarding';
  const ONBOARDING_CACHE_KEY = 'comsan_mobile_onboarding_cfg';
  const CHANNEL_NAME = (window.COMSAN_SUPABASE_CONFIG && window.COMSAN_SUPABASE_CONFIG.channelName) || 'comsan-meeting-room';

  let _supabaseClient = null;
  let _kkuOnboardingDraft = null;
  let _lastRejectedAccount = null;
  let _pendingPollTimer = null;
  let _currentPanel = 'LOGIN';
  let _isRegistering = false;
  let _oauthProcessingPromise = null;
  let _pendingOrgSelectSession = null;
  let _onboardingIndex = 0;

  const MOBILE_ONBOARDING_SLIDES = [
    {
      titleHtml: 'จัดการการประชุมชมรม<br />ได้ง่ายและเป็นระบบ',
      desc: 'รวมตารางประชุม สรุปกิจกรรม และข้อมูลสมาชิกชมรมคมสันไว้ครบจบในที่เดียว',
      nextLabel: 'ถัดไป',
      skipLabel: 'ข้าม'
    },
    {
      titleHtml: 'ลงชื่อ โหวตมติ<br />และติดตามวาระเรียลไทม์',
      desc: 'เช็กชื่อเข้าประชุม โหวตมติสำคัญ และอัปเดตงานร่วมกับเพื่อนในชมรมได้ทุกที่ทุกเวลา',
      nextLabel: 'ถัดไป',
      skipLabel: 'ข้าม'
    },
    {
      titleHtml: 'เชื่อมต่อ KKU Account<br />พร้อมเข้าใช้งานทันที',
      desc: 'เข้าสู่ระบบด้วยอีเมล @kkumail.com หรือบัญชีสมาชิกชมรมได้อย่างสะดวกรวดเร็ว',
      nextLabel: 'เริ่มต้นใช้งาน',
      skipLabel: 'สร้างบัญชีใหม่'
    }
  ];

  function goToOnboardingSlide(index) {
    const total = MOBILE_ONBOARDING_SLIDES.length;
    const nextIdx = Math.max(0, Math.min(total - 1, Number(index) || 0));
    _onboardingIndex = nextIdx;
    const slide = MOBILE_ONBOARDING_SLIDES[nextIdx];

    for (let i = 0; i < total; i++) {
      const bg = document.getElementById(`onboardingBg${i}`);
      if (bg) {
        bg.classList.toggle('opacity-100', i === nextIdx);
        bg.classList.toggle('scale-100', i === nextIdx);
        bg.classList.toggle('opacity-0', i !== nextIdx);
        bg.classList.toggle('scale-105', i !== nextIdx);
      }
    }

    const textWrap = document.getElementById('onboardingTextWrap');
    const titleEl = document.getElementById('onboardingTitle');
    const descEl = document.getElementById('onboardingDesc');
    const counterEl = document.getElementById('onboardingStepCounter');
    const nextBtn = document.getElementById('btnOnboardingNext');
    const skipBtn = document.getElementById('btnOnboardingSkip');

    if (textWrap) {
      textWrap.style.opacity = '0';
      setTimeout(() => {
        if (titleEl) titleEl.innerHTML = slide.titleHtml;
        if (descEl) descEl.textContent = slide.desc;
        textWrap.style.opacity = '1';
      }, 120);
    } else {
      if (titleEl) titleEl.innerHTML = slide.titleHtml;
      if (descEl) descEl.textContent = slide.desc;
    }

    if (counterEl) counterEl.textContent = `${nextIdx + 1} / ${total}`;
    if (nextBtn) nextBtn.textContent = slide.nextLabel;
    if (skipBtn) skipBtn.textContent = slide.skipLabel;

    document.querySelectorAll('#onboardingDots .onboarding-dot').forEach((dot, i) => {
      const active = i === nextIdx;
      dot.classList.toggle('w-7', active);
      dot.classList.toggle('bg-white', active);
      dot.classList.toggle('w-1.5', !active);
      dot.classList.toggle('bg-white/40', !active);
    });
  }

  function dismissMobileOnboarding(targetPanel, immediate) {
    const el = document.getElementById('mobileOnboardingScreen');
    if (el && !el.classList.contains('hidden')) {
      if (immediate) {
        el.classList.add('hidden');
      } else {
        el.classList.add('opacity-0', '-translate-y-4', 'pointer-events-none');
        setTimeout(() => {
          el.classList.add('hidden');
          el.classList.remove('opacity-0', '-translate-y-4', 'pointer-events-none');
        }, 300);
      }
    }
    if (targetPanel && targetPanel !== _currentPanel) {
      switchAuthPanel(targetPanel);
    }
  }

  function nextMobileOnboardingSlide() {
    if (_onboardingIndex < MOBILE_ONBOARDING_SLIDES.length - 1) {
      goToOnboardingSlide(_onboardingIndex + 1);
    } else {
      dismissMobileOnboarding('LOGIN');
    }
  }

  function skipMobileOnboarding() {
    if (_onboardingIndex === MOBILE_ONBOARDING_SLIDES.length - 1) {
      dismissMobileOnboarding('REGISTER');
    } else {
      dismissMobileOnboarding('LOGIN');
    }
  }

  function initMobileOnboardingSwipe() {
    const el = document.getElementById('mobileOnboardingScreen');
    if (!el || el.dataset.swipeBound === '1') return;
    el.dataset.swipeBound = '1';
    let startX = 0;
    let startY = 0;
    el.addEventListener('touchstart', (e) => {
      if (!e.touches || !e.touches.length) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (!e.changedTouches || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (dx < 0) nextMobileOnboardingSlide();
      else if (_onboardingIndex > 0) goToOnboardingSlide(_onboardingIndex - 1);
    }, { passive: true });
  }

  function escapeOnboardingHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyCustomMobileOnboardingConfig(rawCfg) {
    if (!rawCfg || typeof rawCfg !== 'object') return;
    if (rawCfg.enabled === false) {
      dismissMobileOnboarding(null, true);
      return;
    }
    if (Array.isArray(rawCfg.slides)) {
      for (let i = 0; i < MOBILE_ONBOARDING_SLIDES.length; i++) {
        const custom = rawCfg.slides[i];
        if (!custom || typeof custom !== 'object') continue;
        if (typeof custom.title === 'string' && custom.title.trim()) {
          MOBILE_ONBOARDING_SLIDES[i].titleHtml = escapeOnboardingHtml(custom.title.trim()).replace(/\n/g, '<br />');
        }
        if (typeof custom.desc === 'string' && custom.desc.trim()) {
          MOBILE_ONBOARDING_SLIDES[i].desc = custom.desc.trim();
        }
        if (typeof custom.bgImage === 'string' && custom.bgImage.trim()) {
          const bgEl = document.getElementById(`onboardingBg${i}`);
          if (bgEl) {
            const safeUrl = custom.bgImage.trim().replace(/"/g, '\\"');
            bgEl.style.backgroundImage = `url("${safeUrl}")`;
          }
        }
      }
      // Refresh currently visible slide text without flicker
      const activeSlide = MOBILE_ONBOARDING_SLIDES[_onboardingIndex];
      const titleEl = document.getElementById('onboardingTitle');
      const descEl = document.getElementById('onboardingDesc');
      if (activeSlide && titleEl) titleEl.innerHTML = activeSlide.titleHtml;
      if (activeSlide && descEl) descEl.textContent = activeSlide.desc;
    }
  }

  async function loadCustomMobileOnboardingConfig() {
    // 1. Apply cached config immediately
    try {
      const cached = JSON.parse(localStorage.getItem(ONBOARDING_CACHE_KEY) || 'null');
      if (cached) applyCustomMobileOnboardingConfig(cached);
    } catch (e) {}

    // 2. Fetch fresh config from Supabase row id = 'auth_onboarding' (5s timeout)
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) return;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
    try {
      const res = await fetch(`${cfg.url}/rest/v1/${TABLE_NAME}?id=eq.${ONBOARDING_ROW_ID}&select=state`, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`
        },
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0] && rows[0].state && typeof rows[0].state === 'object') {
        try {
          localStorage.setItem(ONBOARDING_CACHE_KEY, JSON.stringify(rows[0].state));
        } catch (e) {}
        applyCustomMobileOnboardingConfig(rows[0].state);
      }
    } catch (e) {
      console.warn('loadCustomMobileOnboardingConfig warning:', e);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // --- Theme Management (Default Light like Aura clean card unless user chose dark) ---
  function initTheme() {
    try {
      const savedTheme = localStorage.getItem('comsan_theme') || localStorage.getItem('theme') || localStorage.getItem('COMSAN_THEME');
      const isDark = savedTheme === 'dark';
      document.documentElement.classList.toggle('dark', isDark);
      updateThemeToggleIcons(isDark);
    } catch (e) {}
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    const mode = isDark ? 'dark' : 'light';
    try {
      localStorage.setItem('comsan_theme', mode);
      localStorage.setItem('theme', mode);
      localStorage.setItem('COMSAN_THEME', mode);
    } catch (e) {}
    updateThemeToggleIcons(isDark);
  }

  function updateThemeToggleIcons(isDark) {
    // Match current theme directly: Light mode = Sun, Dark mode = Moon (consistent with main app)
    [
      ['themeSunIcon', 'themeMoonIcon'],
      ['mobileThemeSunIcon', 'mobileThemeMoonIcon']
    ].forEach(([sunId, moonId]) => {
      const sunIcon = document.getElementById(sunId);
      const moonIcon = document.getElementById(moonId);
      if (sunIcon && moonIcon) {
        sunIcon.classList.toggle('hidden', isDark);
        moonIcon.classList.toggle('hidden', !isDark);
      }
    });
  }

  // --- Helpers ---
  function isAllowedKkuEmail(email) {
    if (!email || typeof email !== 'string') return false;
    const parts = email.trim().toLowerCase().split('@');
    return parts.length === 2 && ALLOWED_KKU_DOMAINS.includes(parts[1]);
  }

  function getSupabaseClient() {
    if (_supabaseClient) return _supabaseClient;
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (cfg && cfg.url && cfg.anonKey && window.supabase && typeof window.supabase.createClient === 'function') {
      _supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      return _supabaseClient;
    }
    return null;
  }

  function getRedirectTarget(defaultPath) {
    const params = new URLSearchParams(window.location.search);
    const redirect = params.get('redirect');
    const checkin = params.get('checkin');
    if (checkin) return `/home?checkin=${encodeURIComponent(checkin)}`;
    if (redirect && redirect.startsWith('/') && redirect !== '/auth') return redirect;
    return defaultPath || '/home';
  }

  function splitDisplayName(fullName) {
    const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return { firstName: '', lastName: '' };
    const parts = clean.split(' ');
    if (parts.length === 1) return { firstName: parts[0], lastName: '' };
    return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
  }

  function formatThaiDateTime(isoStr) {
    if (!isoStr) return '-';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return '-';
      return d.toLocaleString('th-TH', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return '-';
    }
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function togglePasswordVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    const icon = btnEl ? btnEl.querySelector('[data-lucide], svg') : null;
    if (icon) {
      icon.setAttribute('data-lucide', isPass ? 'eye' : 'eye-off');
      refreshIcons();
    }
  }

  function showBoxError(containerId, textId, msg) {
    const box = document.getElementById(containerId);
    const textEl = document.getElementById(textId);
    if (textEl) textEl.textContent = msg;
    else if (box) box.textContent = msg;
    if (box) box.classList.remove('hidden');
    refreshIcons();
  }

  function hideAllErrors() {
    ['memberLoginError', 'userRegisterError', 'kkuOnboardingError', 'kkuLinkError', 'adminDirectLoginError'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
  }

  function switchKkuOnboardMode(mode) {
    hideAllErrors();
    const isLink = mode !== 'NEW';
    const linkPanel = document.getElementById('kkuModeLinkPanel');
    const newPanel = document.getElementById('kkuModeNewPanel');
    const tabLink = document.getElementById('kkuSubTab_LINK');
    const tabNew = document.getElementById('kkuSubTab_NEW');
    if (linkPanel) linkPanel.classList.toggle('hidden', !isLink);
    if (newPanel) newPanel.classList.toggle('hidden', isLink);
    const activeCls = 'flex-1 py-2 px-2.5 rounded-full text-xs font-bold transition-all cursor-pointer bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm';
    const inactiveCls = 'flex-1 py-2 px-2.5 rounded-full text-xs font-semibold transition-all cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200';
    if (tabLink) tabLink.className = isLink ? activeCls : inactiveCls;
    if (tabNew) tabNew.className = !isLink ? activeCls : inactiveCls;
    refreshIcons();
  }

  function withTimeout(promise, ms, fallbackVal) {
    let timer = null;
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackVal), ms);
    });
    return Promise.race([
      Promise.resolve(promise).catch(() => fallbackVal),
      timeoutPromise
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  // --- Dedicated Isolated Accounts Registry Sync (immune to meeting state overwrites) ---
  async function fetchAccountsRegistry() {
    const client = getSupabaseClient();
    const empty = { pendingAccounts: [], approvedAccounts: [], deletedAccountIds: [] };
    if (!client) return empty;
    try {
      const resp = await withTimeout(
        client
          .from(TABLE_NAME)
          .select('state, updated_at')
          .eq('id', ACCOUNTS_ROW_ID)
          .maybeSingle(),
        6000,
        { data: null, error: { message: 'timeout' } }
      );
      const { data, error } = resp || {};
      if (!error && data && data.state && typeof data.state === 'object') {
        return {
          pendingAccounts: Array.isArray(data.state.pendingAccounts) ? data.state.pendingAccounts : [],
          approvedAccounts: Array.isArray(data.state.approvedAccounts) ? data.state.approvedAccounts : [],
          deletedAccountIds: Array.isArray(data.state.deletedAccountIds) ? data.state.deletedAccountIds : []
        };
      }
    } catch (e) {
      console.warn('Accounts registry fetch warning:', e);
    }
    try {
      const cachedRaw = localStorage.getItem('comsan_accounts_registry_cache_v1');
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && typeof parsed === 'object') {
          return {
            pendingAccounts: Array.isArray(parsed.pendingAccounts) ? parsed.pendingAccounts : [],
            approvedAccounts: Array.isArray(parsed.approvedAccounts) ? parsed.approvedAccounts : [],
            deletedAccountIds: Array.isArray(parsed.deletedAccountIds) ? parsed.deletedAccountIds : []
          };
        }
      }
    } catch (e) {}
    return empty;
  }

  async function saveAccountsRegistry(registry) {
    const client = getSupabaseClient();
    if (!client) return { ok: false, message: 'ไม่พบการเชื่อมต่อ Supabase' };
    try {
      const payload = {
        id: ACCOUNTS_ROW_ID,
        state: {
          pendingAccounts: Array.isArray(registry.pendingAccounts) ? registry.pendingAccounts : [],
          approvedAccounts: Array.isArray(registry.approvedAccounts) ? registry.approvedAccounts : [],
          deletedAccountIds: Array.isArray(registry.deletedAccountIds) ? registry.deletedAccountIds : []
        },
        updated_at: new Date().toISOString()
      };
      const { error } = await client.from(TABLE_NAME).upsert(payload);
      if (error) {
        console.error('Accounts registry upsert error:', error);
        return { ok: false, message: error.message || 'บันทึกคำขอบนเซิร์ฟเวอร์ไม่สำเร็จ' };
      }
      // Best-effort realtime notification so Admin sees new pending request immediately
      try {
        const ch = client.channel(CHANNEL_NAME);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            ch.send({ type: 'broadcast', event: 'accounts:update', payload: payload.state })
              .finally(() => { setTimeout(() => client.removeChannel(ch), 500); });
          }
        });
      } catch (e) {}
      return { ok: true, state: payload.state };
    } catch (e) {
      console.error('Accounts registry save failed:', e);
      return { ok: false, message: e?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล' };
    }
  }

  function mergeRegistryIntoState(baseState, registry) {
    const state = baseState && typeof baseState === 'object' ? { ...baseState } : {};
    const deletedSet = new Set([
      ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : []),
      ...(Array.isArray(registry?.deletedAccountIds) ? registry.deletedAccountIds : [])
    ].map(String));

    const userMap = new Map();
    (Array.isArray(state.users) ? state.users : []).forEach(u => {
      if (u && u.id && !deletedSet.has(String(u.id))) {
        userMap.set(String(u.id), { ...u });
      }
    });
    (Array.isArray(registry?.approvedAccounts) ? registry.approvedAccounts : []).forEach(acc => {
      if (!acc || !acc.id || deletedSet.has(String(acc.id))) return;
      const existing = userMap.get(String(acc.id));
      if (!existing || Number(acc.accountUpdatedAt || 0) >= Number(existing.accountUpdatedAt || 0)) {
        userMap.set(String(acc.id), { ...(existing || {}), ...acc });
      }
    });
    state.users = Array.from(userMap.values());

    const approvedEmails = new Set(state.users.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
    const pendingMap = new Map();
    [...(Array.isArray(state.pendingAccounts) ? state.pendingAccounts : []), ...(Array.isArray(registry?.pendingAccounts) ? registry.pendingAccounts : [])].forEach(p => {
      if (!p || !p.id || deletedSet.has(String(p.id))) return;
      const em = String(p.email || '').trim().toLowerCase();
      if (em && approvedEmails.has(em)) return;
      const prev = pendingMap.get(String(p.id));
      if (!prev || new Date(p.updatedAt || p.requestedAt || 0).getTime() >= new Date(prev.updatedAt || prev.requestedAt || 0).getTime()) {
        pendingMap.set(String(p.id), { ...p });
      }
    });
    state.pendingAccounts = Array.from(pendingMap.values());
    state.deletedUserIds = Array.from(deletedSet);
    return state;
  }

  // --- Cloud State Sync on /auth (with 6s timeout + cached local fallback) ---
  async function fetchCloudState() {
    const client = getSupabaseClient();
    if (!client) return window.appState || {};
    try {
      const [mainResp, registry] = await Promise.all([
        withTimeout(
          client.from(TABLE_NAME).select('state, updated_at').eq('id', 'current').maybeSingle(),
          6000,
          { data: null, error: { message: 'timeout' } }
        ),
        fetchAccountsRegistry()
      ]);
      let merged = window.appState || {};
      if (mainResp && !mainResp.error && mainResp.data && mainResp.data.state) {
        merged = typeof window.normalizeState === 'function'
          ? window.normalizeState(mainResp.data.state)
          : mainResp.data.state;
      } else {
        try {
          const cachedRaw = localStorage.getItem('COMSAN_HYBRID_STATE_V5');
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached && typeof cached === 'object') {
              merged = typeof window.normalizeState === 'function' ? window.normalizeState(cached) : cached;
            }
          }
        } catch (e) {}
      }
      window.appState = mergeRegistryIntoState(merged, registry);
      if (mainResp && !mainResp.error && mainResp.data && mainResp.data.state) {
        try {
          localStorage.setItem('COMSAN_HYBRID_STATE_V5', JSON.stringify(window.appState));
        } catch (e) {}
      }
    } catch (e) {
      console.warn('Cloud state fetch warning:', e);
    }
    return window.appState || {};
  }

  async function saveCloudStateAndBroadcast(state) {
    try {
      localStorage.setItem('COMSAN_HYBRID_STATE_V5', JSON.stringify(state));
    } catch (e) {}
    // 1. Always persist atomically to dedicated accounts_registry row
    const latestReg = await fetchAccountsRegistry();
    const deletedSet = new Set([
      ...(latestReg.deletedAccountIds || []),
      ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [])
    ].map(String));

    const approvedMap = new Map();
    (latestReg.approvedAccounts || []).forEach(a => {
      if (a && a.id && !deletedSet.has(String(a.id))) approvedMap.set(String(a.id), a);
    });
    (Array.isArray(state.users) ? state.users : []).forEach(u => {
      if (u && u.id && !deletedSet.has(String(u.id)) && (u.email || u.authUid || u.isAdmin || u.accountStatus === 'SUSPENDED' || u.accountUpdatedAt)) {
        const prev = approvedMap.get(String(u.id));
        if (!prev || Number(u.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
          approvedMap.set(String(u.id), u);
        }
      }
    });

    const approvedEmails = new Set(Array.from(approvedMap.values()).map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
    const pendingMap = new Map();
    [...(latestReg.pendingAccounts || []), ...(Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [])].forEach(p => {
      if (!p || !p.id || deletedSet.has(String(p.id))) return;
      const em = String(p.email || '').trim().toLowerCase();
      if (em && approvedEmails.has(em)) return;
      const prev = pendingMap.get(String(p.id));
      if (!prev || new Date(p.updatedAt || p.requestedAt || 0).getTime() >= new Date(prev.updatedAt || prev.requestedAt || 0).getTime()) {
        pendingMap.set(String(p.id), p);
      }
    });

    const regRes = await saveAccountsRegistry({
      pendingAccounts: Array.from(pendingMap.values()),
      approvedAccounts: Array.from(approvedMap.values()),
      deletedAccountIds: Array.from(deletedSet)
    });
    return regRes;
  }

  // --- Panel Navigation ---
  // Panels: 'LOGIN' | 'REGISTER' | 'KKU_ONBOARDING' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'ORG_SELECT'
  function switchAuthPanel(panel, data) {
    _currentPanel = panel;
    hideAllErrors();
    document.body.classList.toggle('is-org-select-mode', panel === 'ORG_SELECT');

    const panels = {
      LOGIN: document.getElementById('authPanelLogin'),
      REGISTER: document.getElementById('authPanelRegister'),
      KKU_ONBOARDING: document.getElementById('authPanelKkuOnboarding'),
      PENDING: document.getElementById('authPanelPending'),
      REJECTED: document.getElementById('authPanelRejected'),
      SUSPENDED: document.getElementById('authPanelSuspended'),
      ORG_SELECT: document.getElementById('authPanelOrgSelect')
    };

    Object.entries(panels).forEach(([key, el]) => {
      if (!el) return;
      el.classList.toggle('hidden', key !== panel);
    });

    const tabBar = document.getElementById('authMainTabBar');
    if (tabBar) {
      tabBar.classList.toggle('hidden', panel !== 'LOGIN' && panel !== 'REGISTER');
    }

    const tabLogin = document.getElementById('authTabBtn_LOGIN');
    const tabRegister = document.getElementById('authTabBtn_REGISTER');
    if (tabLogin && tabRegister) {
      const activeCls = 'flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm';
      const inactiveCls = 'flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200';
      tabLogin.className = panel === 'LOGIN' ? activeCls : inactiveCls;
      tabRegister.className = panel === 'REGISTER' ? activeCls : inactiveCls;
    }

    // Automatically dismiss mobile onboarding overlay if navigating to any specific workflow panel
    if (panel !== 'LOGIN') {
      dismissMobileOnboarding(null, true);
    }

    // Update Mobile Segmented Pill Tab Bar & Dynamic Hero Copy
    const mobileTabBar = document.getElementById('mobileAuthTabBar');
    if (mobileTabBar) {
      mobileTabBar.classList.toggle('hidden', panel !== 'LOGIN' && panel !== 'REGISTER');
    }
    const mTabLogin = document.getElementById('mAuthTab_LOGIN');
    const mTabReg = document.getElementById('mAuthTab_REGISTER');
    if (mTabLogin && mTabReg) {
      const mActive = 'flex-1 py-2.5 px-3 rounded-full text-xs font-bold transition-all cursor-pointer bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs';
      const mInactive = 'flex-1 py-2.5 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer text-slate-500 dark:text-slate-400';
      mTabLogin.className = panel === 'LOGIN' ? mActive : mInactive;
      mTabReg.className = panel === 'REGISTER' ? mActive : mInactive;
    }

    const heroTitle = document.getElementById('mobileHeroTitle');
    const heroSub = document.getElementById('mobileHeroSubtitle');
    if (heroTitle && heroSub) {
      const heroCopy = {
        LOGIN: ['ยินดีต้อนรับ<br />กลับมา', 'เข้าสู่ระบบเพื่อเริ่มต้นการประชุมชมรมของคุณ'],
        REGISTER: ['สร้างบัญชี<br />สมาชิกใหม่', 'กรอกข้อมูลเพื่อส่งคำขออนุมัติเข้าใช้งานระบบ'],
        KKU_ONBOARDING: ['เชื่อมต่อ<br />KKU Account', 'เชื่อมกับบัญชีเดิมหรือสร้างบัญชีสมาชิกใหม่'],
        PENDING: ['รอการอนุมัติ<br />บัญชีของคุณ', 'ระบบจะพาเข้าใช้งานอัตโนมัติเมื่อผู้ดูแลอนุมัติ'],
        REJECTED: ['คำขอไม่ได้รับ<br />การอนุมัติ', 'ตรวจสอบเหตุผลแล้วแก้ไขเพื่อส่งคำขอใหม่ได้'],
        SUSPENDED: ['บัญชีถูกระงับ<br />ชั่วคราว', 'กรุณาติดต่อผู้ดูแลระบบเพื่อเปิดใช้งานอีกครั้ง'],
        ORG_SELECT: ['เลือกองค์กร<br />ที่จะเข้าใช้งาน', 'บัญชีของคุณสังกัดมากกว่า 1 องค์กร เลือกห้องประชุมที่ต้องการ']
      };
      const [tHtml, sText] = heroCopy[panel] || heroCopy.LOGIN;
      heroTitle.innerHTML = tHtml;
      heroSub.textContent = sText;
    }

    if (panel !== 'PENDING') {
      stopPendingStatusPolling();
    }

    if (panel === 'KKU_ONBOARDING' && data) {
      _kkuOnboardingDraft = data;
      const emailEl = document.getElementById('kkuOnboardEmailBadge');
      const avatarEl = document.getElementById('kkuOnboardAvatar');
      if (emailEl) emailEl.textContent = data.email || '';
      if (avatarEl) {
        if (data.avatarUrl) {
          avatarEl.innerHTML = `<img src="${data.avatarUrl}" alt="KKU Avatar" class="w-full h-full object-cover rounded-full" referrerpolicy="no-referrer" />`;
        } else {
          avatarEl.textContent = (data.firstName || data.email || 'K').charAt(0).toUpperCase();
        }
      }
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
      setVal('kkuOnboardFirstName', data.firstName);
      setVal('kkuOnboardLastName', data.lastName);
      setVal('kkuOnboardNickname', data.nickname);
      setVal('kkuOnboardStudentId', data.studentId);
      setVal('kkuOnboardYear', data.year || '1');
      setVal('kkuOnboardMajor', data.major);
      setVal('kkuOnboardPosition', data.position || 'สมาชิกชมรม');
    } else if (panel === 'PENDING' && data) {
      const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v || '-'; };
      setText('pendingAccountName', `${data.firstName || ''} ${data.lastName || ''} (${data.nickname || '-'})`.trim());
      setText('pendingAccountEmail', data.email);
      setText('pendingAccountProvider', data.authProvider === 'kku' ? 'KKU Account' : 'บัญชีอีเมล');
      setText('pendingAccountTime', formatThaiDateTime(data.requestedAt));
      if (data.email) {
        try { sessionStorage.setItem(PENDING_EMAIL_KEY, String(data.email).trim().toLowerCase()); } catch (e) {}
      }
      startPendingStatusPolling();
    } else if (panel === 'REJECTED' && data) {
      _lastRejectedAccount = data;
      const emailEl = document.getElementById('rejectedAccountEmail');
      const reasonEl = document.getElementById('rejectedAccountReason');
      if (emailEl) emailEl.textContent = data.email || '-';
      if (reasonEl) reasonEl.textContent = data.rejectReason || 'ผู้ดูแลระบบยังไม่ได้อนุมัติคำขอในขณะนี้ กรุณาตรวจสอบข้อมูลแล้วส่งคำขอใหม่อีกครั้ง';
    } else if (panel === 'SUSPENDED' && data) {
      const emailEl = document.getElementById('suspendedAccountEmail');
      if (emailEl) emailEl.textContent = data.email || data.nickname || '-';
    } else if (panel === 'ORG_SELECT' && data) {
      renderOrgSelectPanel(data.user, data.orgs);
    }

    refreshIcons();
  }

  function renderRegistrationOrgSelectors() {
    const orgs = (window.OrgManager && typeof window.OrgManager.getOrganizations === 'function')
      ? window.OrgManager.getOrganizations()
      : [{ id: 'org_comsan', name: 'ชมรมคมสัน', badge: 'ชมรม', color: '#4f46e5' }];

    ['regOrgSelectGroup', 'kkuOnboardOrgSelectGroup'].forEach(containerId => {
      const box = document.getElementById(containerId);
      if (!box) return;
      box.innerHTML = orgs.map((org, idx) => {
        const checked = idx === 0 ? 'checked' : '';
        const color = org.color || '#4f46e5';
        return `
          <label class="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-950/70 hover:border-indigo-400 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none transition">
            <input type="checkbox" name="${containerId}_item" value="${escapeOnboardingHtml(org.id)}" ${checked}
              class="w-3.5 h-3.5 rounded-full accent-indigo-600 cursor-pointer" />
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${escapeOnboardingHtml(color)}"></span>
            <span>${escapeOnboardingHtml(org.name)}</span>
          </label>
        `;
      }).join('');
    });
  }

  function readSelectedOrgsFromGroup(containerId) {
    const checked = Array.from(document.querySelectorAll(`input[name="${containerId}_item"]:checked`))
      .map(el => String(el.value || '').trim())
      .filter(Boolean);
    return checked.length > 0 ? checked : ['org_comsan'];
  }

  function renderOrgSelectPanel(user, orgs) {
    const nameEl = document.getElementById('orgSelectUserName');
    const metaEl = document.getElementById('orgSelectUserMeta');
    const avatarEl = document.getElementById('orgSelectUserAvatar');
    const listEl = document.getElementById('orgSelectCardsList');

    const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.nickname || 'สมาชิก';
    if (nameEl) nameEl.textContent = user?.nickname ? `${fullName} (${user.nickname})` : fullName;
    if (metaEl) metaEl.textContent = user?.email || user?.id || '';
    if (avatarEl) {
      if (user?.avatarUrl) {
        avatarEl.innerHTML = `<img src="${escapeOnboardingHtml(user.avatarUrl)}" alt="Avatar" class="w-full h-full object-cover rounded-full" referrerpolicy="no-referrer" />`;
      } else {
        avatarEl.textContent = (user?.nickname || user?.firstName || 'U').charAt(0).toUpperCase();
      }
    }

    if (listEl) {
      listEl.innerHTML = (Array.isArray(orgs) ? orgs : []).map(org => {
        const color = org.color || '#4f46e5';
        const initials = (org.shortName || org.name || 'O').slice(0, 2).toUpperCase();
        const logoHtml = org.logoUrl
          ? `<div class="w-10 h-10 rounded-full bg-white border border-slate-200/80 dark:border-slate-700 overflow-hidden flex items-center justify-center p-1 shrink-0 shadow-xs"><img src="${escapeOnboardingHtml(org.logoUrl)}" alt="${escapeOnboardingHtml(org.name)}" class="w-full h-full object-contain rounded-full" /></div>`
          : `<div class="w-10 h-10 rounded-full text-white font-poppins font-bold text-[11px] flex items-center justify-center shrink-0 shadow-sm" style="background: linear-gradient(135deg, ${escapeOnboardingHtml(color)}, ${escapeOnboardingHtml(color)}cc);">${escapeOnboardingHtml(initials)}</div>`;
        return `
          <button type="button" onclick="selectOrganizationAndEnter('${escapeOnboardingHtml(org.id)}')"
            class="group w-full h-[62px] px-3.5 py-2 rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/90 hover:border-indigo-400 dark:hover:border-indigo-500/70 hover:bg-white dark:hover:bg-slate-800/80 transition-all duration-200 flex items-center gap-3 text-left cursor-pointer shadow-[0_2px_10px_rgba(15,23,42,0.04)] active:scale-[0.99] overflow-hidden">
            ${logoHtml}
            <div class="min-w-0 flex-1 overflow-hidden">
              <div class="flex items-center gap-1.5 flex-nowrap min-w-0">
                <span class="text-[13.5px] font-bold text-slate-900 dark:text-white truncate leading-tight">${escapeOnboardingHtml(org.name)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 leading-none"
                  style="background-color: ${escapeOnboardingHtml(color)}18; color: ${escapeOnboardingHtml(color)}; border-color: ${escapeOnboardingHtml(color)}40;">
                  ${escapeOnboardingHtml(org.badge || 'องค์กร')}
                </span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-tight">${escapeOnboardingHtml(org.subtitle || 'ระบบจัดการการประชุมออนไลน์')}</p>
            </div>
            <div class="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 group-hover:bg-indigo-600 group-hover:text-white text-slate-400 flex items-center justify-center transition shrink-0">
              <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </div>
          </button>
        `;
      }).join('');
      refreshIcons();
    }
  }

  function finalizeLoginRedirect(user, orgId, options = {}) {
    if (!user) return;
    if (window.OrgManager && typeof window.OrgManager.setActiveOrgId === 'function') {
      window.OrgManager.setActiveOrgId(orgId || 'org_comsan');
    } else {
      try { localStorage.setItem('comsan_active_org_id', orgId || 'org_comsan'); } catch (e) {}
    }

    const targetOrgId = orgId || 'org_comsan';
    const isOrgAdmin = (window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function')
      ? window.OrgManager.isUserAdminInOrg(user, targetOrgId)
      : Boolean(user.isAdmin);

    localStorage.setItem('comsan_user_id', user.id);
    localStorage.setItem('comsan_user_auth', 'true');
    if (isOrgAdmin) {
      localStorage.setItem('comsan_admin_auth', 'true');
    } else {
      localStorage.removeItem('comsan_admin_auth');
    }

    const dest = getRedirectTarget('/home');
    const adminPaths = ['/dashboard', '/setconference', '/checkin', '/voting', '/queue', '/summary', '/members', '/customize', '/database'];
    const wantsAdminRoute = adminPaths.some(p => dest === p || dest.startsWith(p + '?'));
    const role = (isOrgAdmin && (options.preferAdmin || wantsAdminRoute)) ? 'ADMIN' : 'USER';
    localStorage.setItem('comsan_role', role);

    window.location.replace(dest);
  }

  function selectOrganizationAndEnter(orgId) {
    if (!_pendingOrgSelectSession || !_pendingOrgSelectSession.user) return;
    const { user, options } = _pendingOrgSelectSession;
    _pendingOrgSelectSession = null;
    finalizeLoginRedirect(user, orgId, options);
  }

  // --- Complete Approved Login & Show Org Picker if User Belongs to > 1 Organization ---
  async function finishApprovedLogin(user, options = {}) {
    if (!user) return;
    if (user.accountStatus === 'SUSPENDED') {
      switchAuthPanel('SUSPENDED', user);
      return;
    }

    try { sessionStorage.removeItem(PENDING_EMAIL_KEY); } catch (e) {}
    stopPendingStatusPolling();

    let orgs = (window.OrgManager && typeof window.OrgManager.getOrganizations === 'function')
      ? window.OrgManager.getOrganizations()
      : [{ id: 'org_comsan', name: 'ชมรมคมสัน', badge: 'ชมรม', color: '#4f46e5' }];

    if (window.OrgManager && typeof window.OrgManager.fetchOrganizationsFromCloud === 'function') {
      try {
        orgs = await window.OrgManager.fetchOrganizationsFromCloud();
      } catch (e) {}
    }

    const accessible = (window.OrgManager && typeof window.OrgManager.getUserAccessibleOrgs === 'function')
      ? window.OrgManager.getUserAccessibleOrgs(user, orgs)
      : orgs.slice(0, 1);

    if (accessible.length > 1) {
      _pendingOrgSelectSession = { user, options, orgs: accessible };
      switchAuthPanel('ORG_SELECT', { user, orgs: accessible });
      return;
    }

    const singleOrgId = (accessible[0] && accessible[0].id) ? accessible[0].id : 'org_comsan';
    finalizeLoginRedirect(user, singleOrgId, options);
  }

  // --- Guard: Check existing authenticated session ---
  function checkExistingSession() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('force') === 'true') return false;
    // Do not auto-redirect while processing OAuth callback or Profile KKU linking
    if (params.get('link_kku') === '1' || localStorage.getItem('comsan_link_kku_user_id')) return false;
    if (window.location.hash.includes('access_token=') || params.has('code')) return false;

    const adminAuth = localStorage.getItem('comsan_admin_auth') === 'true';
    const userAuth = localStorage.getItem('comsan_user_auth') === 'true' && Boolean(localStorage.getItem('comsan_user_id'));
    if (adminAuth || userAuth) {
      const role = localStorage.getItem('comsan_role') || (adminAuth ? 'ADMIN' : 'USER');
      window.location.replace(getRedirectTarget(role === 'ADMIN' ? '/dashboard' : '/home'));
      return true;
    }
    return false;
  }

  // --- KKU Account Login (Google OAuth -> @kkumail.com -> KKU SSO) ---
  async function handleKkuAccountLogin() {
    hideAllErrors();
    const client = getSupabaseClient();
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    const btn = document.getElementById('btnKkuAccountLogin');

    if ((!client || !client.auth) && (!cfg || !cfg.url)) {
      showBoxError('memberLoginError', 'memberLoginErrorText', 'ไม่สามารถเชื่อมต่อระบบยืนยันตัวตน Supabase ได้ กรุณาลองใหม่อีกครั้ง');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.classList.add('opacity-75', 'pointer-events-none');
    }

    const redirectUrl = `${window.location.origin}/auth`;
    const directAuthorizeUrl = (cfg && cfg.url)
      ? `${cfg.url.replace(/\/$/, '')}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}&hd=kkumail.com&prompt=select_account`
      : '';

    try {
      if (client && client.auth && typeof client.auth.signInWithOAuth === 'function') {
        const oauthRes = await withTimeout(
          client.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: redirectUrl,
              skipBrowserRedirect: true,
              queryParams: {
                hd: 'kkumail.com',
                prompt: 'select_account'
              }
            }
          }),
          3000,
          { data: null, error: { message: 'timeout' } }
        );

        if (oauthRes && oauthRes.data && oauthRes.data.url) {
          window.location.assign(oauthRes.data.url);
          return;
        }
        if (oauthRes && oauthRes.error && String(oauthRes.error.message || '').toLowerCase().includes('provider is not enabled')) {
          throw oauthRes.error;
        }
      }

      // Direct zero-lock fallback redirect to Supabase Google OAuth authorize endpoint
      if (directAuthorizeUrl) {
        window.location.assign(directAuthorizeUrl);
        return;
      }
      throw new Error('ไม่สามารถสร้างลิงก์เข้าสู่ระบบ KKU Account ได้');
    } catch (err) {
      console.error('KKU Account OAuth error:', err);
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('provider is not enabled') || msg.toLowerCase().includes('unsupported provider')) {
        showBoxError(
          'memberLoginError',
          'memberLoginErrorText',
          'ยังไม่ได้เปิดใช้งาน Google Provider ใน Supabase Dashboard (Authentication → Providers → Google) กรุณาเปิดใช้งานก่อนใช้ปุ่ม KKU Account'
        );
      } else {
        showBoxError('memberLoginError', 'memberLoginErrorText', `ไม่สามารถเชื่อมต่อ KKU Account ได้: ${msg || 'กรุณาลองใหม่อีกครั้ง'}`);
      }
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('opacity-75', 'pointer-events-none');
      }
    }
  }

  // --- Process KKU OAuth Callback Session ---
  async function processOAuthSession(session) {
    if (!session || !session.user) return;
    const supaUser = session.user;
    const email = String(supaUser.email || '').trim().toLowerCase();
    const meta = supaUser.user_metadata || {};
    const provider = supaUser.app_metadata?.provider || '';

    // Enforce KKU domains for Google OAuth
    if (provider === 'google' && !isAllowedKkuEmail(email)) {
      const client = getSupabaseClient();
      if (client && client.auth) {
        try { await client.auth.signOut(); } catch (e) {}
      }
      switchAuthPanel('LOGIN');
      showBoxError(
        'memberLoginError',
        'memberLoginErrorText',
        `อีเมล "${email}" ไม่ใช่บัญชี KKU Account กรุณาใช้บัญชี @kkumail.com หรือ @kku.ac.th เท่านั้น`
      );
      return;
    }

    const state = await fetchCloudState();
    const users = Array.isArray(state.users) ? state.users : [];
    const pendingList = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];

    // 0. If returning from Profile page "เชื่อมบัญชี KKU Account" flow -> link directly to that logged-in user!
    const linkTargetUserId = localStorage.getItem('comsan_link_kku_user_id');
    if (linkTargetUserId) {
      localStorage.removeItem('comsan_link_kku_user_id');
      const { state: linkedState, result: linkRes } = window.ActionReducer.applyAction(state, 'account:linkKku', {
        userId: linkTargetUserId,
        email,
        authUid: supaUser.id,
        avatarUrl: meta.avatar_url || meta.picture || ''
      });
      if (!linkRes || !linkRes.ok) {
        const errMsg = (linkRes && linkRes.message) || 'ไม่สามารถเชื่อมบัญชี KKU Account ได้';
        window.location.replace(`/profile?kku_error=${encodeURIComponent(errMsg)}`);
        return;
      }
      window.appState = linkedState;
      await saveCloudStateAndBroadcast(linkedState);
      window.location.replace('/profile?kku_linked=1');
      return;
    }

    // 1. Approved / existing account
    const existingUser = users.find(u =>
      u && (
        (u.email && String(u.email).trim().toLowerCase() === email) ||
        (u.authUid && u.authUid === supaUser.id)
      )
    );
    if (existingUser) {
      if (existingUser.accountStatus === 'SUSPENDED') {
        switchAuthPanel('SUSPENDED', existingUser);
        return;
      }
      if ((!existingUser.avatarUrl && (meta.avatar_url || meta.picture)) || !existingUser.authUid) {
        existingUser.avatarUrl = existingUser.avatarUrl || meta.avatar_url || meta.picture || '';
        existingUser.authUid = existingUser.authUid || supaUser.id;
        existingUser.authProvider = existingUser.authProvider === 'legacy' ? 'kku' : existingUser.authProvider;
        existingUser.accountUpdatedAt = Date.now();
        await saveCloudStateAndBroadcast(state);
      }
      finishApprovedLogin(existingUser);
      return;
    }

    // 2. Pending / Rejected request
    const existingPending = pendingList.find(p =>
      p && (
        (p.email && String(p.email).trim().toLowerCase() === email) ||
        (p.authUid && p.authUid === supaUser.id)
      )
    );
    if (existingPending) {
      switchAuthPanel(existingPending.accountStatus === 'REJECTED' ? 'REJECTED' : 'PENDING', existingPending);
      return;
    }

    // 3. First-time KKU user -> Link Existing Account or Create New Account
    if (provider === 'google' || isAllowedKkuEmail(email)) {
      const { firstName, lastName } = splitDisplayName(meta.full_name || meta.name || '');
      switchAuthPanel('KKU_ONBOARDING', {
        email,
        uid: supaUser.id,
        avatarUrl: meta.avatar_url || meta.picture || '',
        firstName,
        lastName
      });
      switchKkuOnboardMode('LINK');
    }
  }

  // --- Member Email / Password Login ---
  async function handleMemberEmailLogin(e) {
    if (e && e.preventDefault) e.preventDefault();
    hideAllErrors();

    const nameInput = (document.getElementById('memberLoginEmail')?.value || '').trim().toLowerCase();
    const passInput = (document.getElementById('memberLoginPass')?.value || '').trim();
    const rememberChecked = document.getElementById('memberRememberMe')?.checked;
    const btn = document.getElementById('btnMemberLoginSubmit');

    try {
      if (rememberChecked && nameInput) localStorage.setItem('comsan_remembered_login', nameInput);
      else localStorage.removeItem('comsan_remembered_login');
    } catch (e) {}

    if (!nameInput) {
      showBoxError('memberLoginError', 'memberLoginErrorText', 'กรุณากรอกอีเมลหรือชื่อผู้ใช้งาน');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'กำลังตรวจสอบบัญชี...';
    }

    try {
      const state = await fetchCloudState();
      const users = Array.isArray(state.users) ? state.users : [];
      const pendingList = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];

      const checkName = (u, q) => {
        if (typeof window.isUserNameMatch === 'function') return window.isUserNameMatch(u, q);
        return (u.email && u.email.toLowerCase() === q) ||
               (u.nickname && u.nickname.toLowerCase() === q) ||
               (u.id && u.id.toLowerCase() === q);
      };
      const checkPass = (u, p) => {
        if (typeof window.isUserPasswordMatch === 'function') return window.isUserPasswordMatch(u, p);
        const up = String(u.password || '').trim();
        const sid = String(u.studentId || '').trim();
        return Boolean((up && p === up) || (sid && p.toLowerCase() === sid.toLowerCase()));
      };

      const candidates = users.filter(u => checkName(u, nameInput));

      if (!candidates.length) {
        const matchedPending = pendingList.find(p =>
          p && (
            (p.email && String(p.email).trim().toLowerCase() === nameInput) ||
            (p.studentId && String(p.studentId).trim().toLowerCase() === nameInput) ||
            (p.nickname && String(p.nickname).trim().toLowerCase() === nameInput)
          )
        );
        if (matchedPending) {
          if (matchedPending.authProvider === 'kku' && !matchedPending.password) {
            switchAuthPanel(matchedPending.accountStatus === 'REJECTED' ? 'REJECTED' : 'PENDING', matchedPending);
            return;
          }
          if (!passInput) {
            showBoxError('memberLoginError', 'memberLoginErrorText', 'กรุณากรอกรหัสผ่านเพื่อตรวจสอบสถานะบัญชีของคุณ');
            return;
          }
          if (checkPass(matchedPending, passInput)) {
            switchAuthPanel(matchedPending.accountStatus === 'REJECTED' ? 'REJECTED' : 'PENDING', matchedPending);
            return;
          }
          showBoxError('memberLoginError', 'memberLoginErrorText', 'รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
          return;
        }
        showBoxError('memberLoginError', 'memberLoginErrorText', 'ไม่พบบัญชีผู้ใช้งานนี้ กรุณาตรวจสอบอีเมลหรือกด "สร้างบัญชีใหม่"');
        return;
      }

      if (!passInput) {
        if (candidates.some(u => u.authProvider === 'kku' && !u.password)) {
          showBoxError('memberLoginError', 'memberLoginErrorText', 'บัญชีนี้เชื่อมต่อด้วย KKU Account กรุณากดปุ่ม "เข้าสู่ระบบด้วย KKU Account" ด้านบน');
        } else {
          showBoxError('memberLoginError', 'memberLoginErrorText', 'กรุณากรอกรหัสผ่าน');
        }
        return;
      }

      const found = candidates.find(u => checkPass(u, passInput));
      if (!found) {
        if (candidates.some(u => u.authProvider === 'kku' && !u.password)) {
          showBoxError('memberLoginError', 'memberLoginErrorText', 'บัญชีนี้ลงทะเบียนด้วย KKU Account กรุณาเข้าสู่ระบบผ่านปุ่ม KKU Account ด้านบน');
        } else {
          showBoxError('memberLoginError', 'memberLoginErrorText', 'รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง');
        }
        return;
      }

      finishApprovedLogin(found);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'เข้าสู่ระบบ';
      }
    }
  }

  // --- Self-Service Account Registration ---
  async function handleAccountRegister(e) {
    if (e && e.preventDefault) e.preventDefault();
    hideAllErrors();

    const email = (document.getElementById('regEmail')?.value || '').trim().toLowerCase();
    const password = (document.getElementById('regPassword')?.value || '').trim();
    const confirmPassword = (document.getElementById('regConfirmPassword')?.value || '').trim();
    const firstName = (document.getElementById('regFirstName')?.value || '').trim();
    const lastName = (document.getElementById('regLastName')?.value || '').trim();
    const nickname = (document.getElementById('regNickname')?.value || '').trim();
    const studentId = (document.getElementById('regStudentId')?.value || '').trim();
    const year = (document.getElementById('regYear')?.value || '').trim();
    const major = (document.getElementById('regMajor')?.value || '').trim();
    const position = (document.getElementById('regPosition')?.value || 'สมาชิกชมรม').trim();

    if (!email || !email.includes('@')) {
      showBoxError('userRegisterError', 'userRegisterErrorText', 'กรุณากรอกอีเมลให้ถูกต้อง');
      return;
    }
    if (password.length < 6) {
      showBoxError('userRegisterError', 'userRegisterErrorText', 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (password !== confirmPassword) {
      showBoxError('userRegisterError', 'userRegisterErrorText', 'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }
    if (!firstName || !lastName || !nickname) {
      showBoxError('userRegisterError', 'userRegisterErrorText', 'กรุณากรอกชื่อ นามสกุล และชื่อเล่นให้ครบถ้วน');
      return;
    }

    const btn = document.getElementById('btnSubmitAccountRegister');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>กำลังส่งคำขอสร้างบัญชี...</span>';
    }

    try {
      _isRegistering = true;
      let authUid = '';
      const client = getSupabaseClient();
      if (client && client.auth) {
        try {
          const { data: suData } = await client.auth.signUp({
            email,
            password,
            options: { data: { firstName, lastName, nickname, studentId, year, major, position } }
          });
          if (suData?.user?.id) authUid = suData.user.id;
        } catch (sbErr) {
          console.warn('Optional Supabase Auth signUp warning:', sbErr?.message || sbErr);
        }
      }

      const state = await fetchCloudState();
      const { state: nextState, result } = window.ActionReducer.applyAction(state, 'account:register', {
        email,
        password,
        firstName,
        lastName,
        nickname,
        studentId,
        year,
        major,
        position,
        orgAccess: readSelectedOrgsFromGroup('regOrgSelectGroup'),
        authProvider: isAllowedKkuEmail(email) ? 'kku' : 'email',
        authUid
      });

      if (!result || !result.ok) {
        if (result && result.code === 'ALREADY_PENDING' && result.account) {
          switchAuthPanel('PENDING', result.account);
          return;
        }
        showBoxError('userRegisterError', 'userRegisterErrorText', (result && result.message) || 'ไม่สามารถสร้างบัญชีได้');
        return;
      }

      window.appState = nextState;
      const saved = await saveCloudStateAndBroadcast(nextState);
      if (!saved || !saved.ok) {
        showBoxError('userRegisterError', 'userRegisterErrorText', (saved && saved.message) || 'ไม่สามารถบันทึกคำขอบนฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
        return;
      }
      switchAuthPanel('PENDING', result.account);
    } finally {
      _isRegistering = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="user-plus" class="w-4 h-4"></i><span>ส่งคำขอสร้างบัญชี</span>';
        refreshIcons();
      }
    }
  }

  // --- Link Verified KKU Account to an Existing Legacy Member Account ---
  async function handleKkuLinkExistingAccount(e) {
    if (e && e.preventDefault) e.preventDefault();
    hideAllErrors();

    if (!_kkuOnboardingDraft || !_kkuOnboardingDraft.email) {
      showBoxError('kkuLinkError', 'kkuLinkErrorText', 'ไม่พบข้อมูล KKU Account กรุณาเข้าสู่ระบบด้วย KKU Account ใหม่อีกครั้ง');
      return;
    }

    const nameInput = (document.getElementById('kkuLinkUsername')?.value || '').trim().toLowerCase();
    const passInput = (document.getElementById('kkuLinkPassword')?.value || '').trim();

    if (!nameInput || !passInput) {
      showBoxError('kkuLinkError', 'kkuLinkErrorText', 'กรุณากรอกชื่อผู้ใช้งานเดิมและรหัสผ่านเดิมให้ครบถ้วน');
      return;
    }

    const btn = document.getElementById('btnSubmitKkuLink');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>กำลังตรวจสอบและเชื่อมบัญชี...</span>';
    }

    try {
      _isRegistering = true;
      const state = await fetchCloudState();
      const users = Array.isArray(state.users) ? state.users : [];

      const checkName = (u, q) => {
        if (typeof window.isUserNameMatch === 'function') return window.isUserNameMatch(u, q);
        return (u.nickname && u.nickname.toLowerCase() === q) ||
               (u.firstName && u.firstName.toLowerCase() === q) ||
               (u.id && u.id.toLowerCase() === q);
      };
      const checkPass = (u, p) => {
        if (typeof window.isUserPasswordMatch === 'function') return window.isUserPasswordMatch(u, p);
        const up = String(u.password || '').trim();
        const sid = String(u.studentId || '').trim();
        return Boolean((up && p === up) || (sid && p.toLowerCase() === sid.toLowerCase()));
      };

      const candidates = users.filter(u => checkName(u, nameInput));
      if (!candidates.length) {
        showBoxError('kkuLinkError', 'kkuLinkErrorText', 'ไม่พบรายชื่อสมาชิกเดิมนี้ กรุณาตรวจสอบชื่อเล่น รหัสสมาชิก หรือเลือกแท็บ "สร้างบัญชีสมาชิกใหม่"');
        return;
      }

      const found = candidates.find(u => checkPass(u, passInput));
      if (!found) {
        showBoxError('kkuLinkError', 'kkuLinkErrorText', 'รหัสผ่านเดิมไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง (ใช้รหัสผ่านเดิมหรือรหัสนักศึกษา)');
        return;
      }

      if (found.email && String(found.email).trim().toLowerCase() !== _kkuOnboardingDraft.email.toLowerCase()) {
        showBoxError('kkuLinkError', 'kkuLinkErrorText', `บัญชี "${found.nickname || found.id}" เชื่อมต่อกับอีเมลอื่น (${found.email}) อยู่แล้ว กรุณาติดต่อผู้ดูแลระบบ`);
        return;
      }

      const { state: nextState, result } = window.ActionReducer.applyAction(state, 'account:linkKku', {
        userId: found.id,
        email: _kkuOnboardingDraft.email,
        authUid: _kkuOnboardingDraft.uid || '',
        avatarUrl: _kkuOnboardingDraft.avatarUrl || ''
      });

      if (!result || !result.ok) {
        showBoxError('kkuLinkError', 'kkuLinkErrorText', (result && result.message) || 'ไม่สามารถเชื่อมบัญชี KKU Account ได้');
        return;
      }

      window.appState = nextState;
      const saved = await saveCloudStateAndBroadcast(nextState);
      if (!saved || !saved.ok) {
        showBoxError('kkuLinkError', 'kkuLinkErrorText', (saved && saved.message) || 'ไม่สามารถบันทึกการเชื่อมบัญชีลงฐานข้อมูลได้ กรุณาลองใหม่');
        return;
      }

      finishApprovedLogin(result.user);
    } finally {
      _isRegistering = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="link-2" class="w-4 h-4"></i><span>เชื่อมบัญชี KKU Account และเข้าสู่ระบบทันที</span>';
        refreshIcons();
      }
    }
  }

  // --- KKU First-Time Profile Submit ---
  async function handleKkuOnboardingSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    hideAllErrors();

    if (!_kkuOnboardingDraft || !_kkuOnboardingDraft.email) {
      showBoxError('kkuOnboardingError', 'kkuOnboardingErrorText', 'ไม่พบข้อมูล KKU Account กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      return;
    }

    const firstName = (document.getElementById('kkuOnboardFirstName')?.value || '').trim();
    const lastName = (document.getElementById('kkuOnboardLastName')?.value || '').trim();
    const nickname = (document.getElementById('kkuOnboardNickname')?.value || '').trim();
    const studentId = (document.getElementById('kkuOnboardStudentId')?.value || '').trim();
    const year = (document.getElementById('kkuOnboardYear')?.value || '').trim();
    const major = (document.getElementById('kkuOnboardMajor')?.value || '').trim();
    const position = (document.getElementById('kkuOnboardPosition')?.value || 'สมาชิกชมรม').trim();

    if (!firstName || !lastName || !nickname) {
      showBoxError('kkuOnboardingError', 'kkuOnboardingErrorText', 'กรุณากรอกชื่อ นามสกุล และชื่อเล่นให้ครบถ้วน');
      return;
    }

    const btn = document.getElementById('btnSubmitKkuOnboarding');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>กำลังบันทึกข้อมูล...</span>';
    }

    try {
      _isRegistering = true;
      const state = await fetchCloudState();
      const { state: nextState, result } = window.ActionReducer.applyAction(state, 'account:register', {
        email: _kkuOnboardingDraft.email,
        authProvider: 'kku',
        authUid: _kkuOnboardingDraft.uid || '',
        avatarUrl: _kkuOnboardingDraft.avatarUrl || '',
        password: '',
        firstName,
        lastName,
        nickname,
        studentId,
        year,
        major,
        position,
        orgAccess: readSelectedOrgsFromGroup('kkuOnboardOrgSelectGroup')
      });

      if (!result || !result.ok) {
        if (result && result.code === 'ALREADY_PENDING' && result.account) {
          switchAuthPanel('PENDING', result.account);
          return;
        }
        if (result && result.existingUser) {
          finishApprovedLogin(result.existingUser);
          return;
        }
        showBoxError('kkuOnboardingError', 'kkuOnboardingErrorText', (result && result.message) || 'ไม่สามารถส่งคำขอได้');
        return;
      }

      window.appState = nextState;
      const saved = await saveCloudStateAndBroadcast(nextState);
      if (!saved || !saved.ok) {
        showBoxError('kkuOnboardingError', 'kkuOnboardingErrorText', (saved && saved.message) || 'ไม่สามารถบันทึกคำขอบนฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
        return;
      }
      switchAuthPanel('PENDING', result.account);
    } finally {
      _isRegistering = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i><span>ยืนยันและส่งคำขออนุมัติบัญชี</span>';
        refreshIcons();
      }
    }
  }

  // --- Pending Approval Live Watcher ---
  async function checkPendingApprovalNow(showFeedback = false) {
    let email = '';
    try { email = (sessionStorage.getItem(PENDING_EMAIL_KEY) || '').trim().toLowerCase(); } catch (e) {}
    if (!email) return;

    const state = await fetchCloudState();
    const approved = (state.users || []).find(u => u && String(u.email || '').trim().toLowerCase() === email);
    if (approved) {
      finishApprovedLogin(approved);
      return;
    }
    const pend = (state.pendingAccounts || []).find(p => p && String(p.email || '').trim().toLowerCase() === email);
    if (pend && pend.accountStatus === 'REJECTED') {
      switchAuthPanel('REJECTED', pend);
      return;
    }
    if (showFeedback) {
      const btn = document.getElementById('btnCheckPendingStatus');
      if (btn) {
        const old = btn.innerHTML;
        btn.innerHTML = '<span>ยังรอการอนุมัติจากผู้ดูแลระบบ...</span>';
        setTimeout(() => { btn.innerHTML = old; refreshIcons(); }, 1800);
      }
    }
  }

  function startPendingStatusPolling() {
    stopPendingStatusPolling();
    _pendingPollTimer = setInterval(() => checkPendingApprovalNow(false), 3500);
  }

  function stopPendingStatusPolling() {
    if (_pendingPollTimer) {
      clearInterval(_pendingPollTimer);
      _pendingPollTimer = null;
    }
  }

  async function manualCheckPendingApprovalStatus() {
    const btn = document.getElementById('btnCheckPendingStatus');
    if (btn) btn.disabled = true;
    try {
      await checkPendingApprovalNow(true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function reapplyRejectedAccount() {
    const rej = _lastRejectedAccount;
    if (!rej) {
      switchAuthPanel('REGISTER');
      return;
    }
    if (rej.authProvider === 'kku') {
      switchAuthPanel('KKU_ONBOARDING', {
        email: rej.email,
        firstName: rej.firstName,
        lastName: rej.lastName,
        nickname: rej.nickname,
        studentId: rej.studentId,
        year: rej.year,
        major: rej.major,
        position: rej.position,
        avatarUrl: rej.avatarUrl,
        uid: rej.authUid
      });
    } else {
      switchAuthPanel('REGISTER');
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
      setVal('regEmail', rej.email);
      setVal('regFirstName', rej.firstName);
      setVal('regLastName', rej.lastName);
      setVal('regNickname', rej.nickname);
      setVal('regStudentId', rej.studentId);
      setVal('regYear', rej.year);
      setVal('regMajor', rej.major);
      setVal('regPosition', rej.position);
    }
  }

  async function signOutPendingOrOAuth() {
    try { sessionStorage.removeItem(PENDING_EMAIL_KEY); } catch (e) {}
    _kkuOnboardingDraft = null;
    stopPendingStatusPolling();
    const client = getSupabaseClient();
    if (client && client.auth) {
      try { await client.auth.signOut(); } catch (e) {}
    }
    switchAuthPanel('LOGIN');
  }

  // --- Help Modal ---
  function showLoginHelpModal() {
    const modal = document.getElementById('loginHelpModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); refreshIcons(); }
  }

  function closeLoginHelpModal() {
    const modal = document.getElementById('loginHelpModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
  }

  // --- Expose Globals ---
  window.initTheme = initTheme;
  window.toggleTheme = toggleTheme;
  window.togglePasswordVisibility = togglePasswordVisibility;
  window.switchAuthPanel = switchAuthPanel;
  window.switchKkuOnboardMode = switchKkuOnboardMode;
  window.handleKkuAccountLogin = handleKkuAccountLogin;
  window.handleKkuLinkExistingAccount = handleKkuLinkExistingAccount;
  window.handleMemberEmailLogin = handleMemberEmailLogin;
  window.handleAccountRegister = handleAccountRegister;
  window.handleKkuOnboardingSubmit = handleKkuOnboardingSubmit;
  window.manualCheckPendingApprovalStatus = manualCheckPendingApprovalStatus;
  window.reapplyRejectedAccount = reapplyRejectedAccount;
  window.signOutPendingOrOAuth = signOutPendingOrOAuth;
  window.showLoginHelpModal = showLoginHelpModal;
  window.closeLoginHelpModal = closeLoginHelpModal;
  window.goToOnboardingSlide = goToOnboardingSlide;
  window.nextMobileOnboardingSlide = nextMobileOnboardingSlide;
  window.skipMobileOnboarding = skipMobileOnboarding;
  window.dismissMobileOnboarding = dismissMobileOnboarding;
  window.selectOrganizationAndEnter = selectOrganizationAndEnter;

  // --- Init on DOM Ready ---
  document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    initMobileOnboardingSwipe();
    loadCustomMobileOnboardingConfig();
    renderRegistrationOrgSelectors();
    if (window.OrgManager && typeof window.OrgManager.fetchOrganizationsFromCloud === 'function') {
      window.OrgManager.fetchOrganizationsFromCloud().then(() => renderRegistrationOrgSelectors()).catch(() => {});
    }
    refreshIcons();

    try {
      const remembered = localStorage.getItem('comsan_remembered_login');
      const emailEl = document.getElementById('memberLoginEmail');
      if (remembered && emailEl && !emailEl.value) emailEl.value = remembered;
    } catch (e) {}

    const params = new URLSearchParams(window.location.search);
    const client = getSupabaseClient();

    // Explicit logout guard: purge any residual Supabase OAuth session and stay on login screen
    if (params.get('logged_out') === '1') {
      try {
        sessionStorage.removeItem(PENDING_EMAIL_KEY);
        localStorage.removeItem('comsan_link_kku_user_id');
        Object.keys(localStorage).forEach(k => {
          if (k && k.startsWith('sb-') && k.includes('auth-token')) localStorage.removeItem(k);
        });
      } catch (e) {}
      if (client && client.auth) {
        try { await client.auth.signOut({ scope: 'local' }); } catch (e) {}
      }
      try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
      switchAuthPanel('LOGIN');
      return;
    }

    if (checkExistingSession()) return;

    if (params.get('mode') === 'register') switchAuthPanel('REGISTER');

    // Surface any OAuth error returned in query/hash instead of failing silently
    const hashParams = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const oauthErr = params.get('error_description') || params.get('error') || hashParams.get('error_description') || hashParams.get('error');
    if (oauthErr) {
      showBoxError('memberLoginError', 'memberLoginErrorText', `เข้าสู่ระบบด้วย KKU Account ไม่สำเร็จ: ${oauthErr}`);
      try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
    }

    // Check for Supabase Google OAuth callback session
    const hasOAuthParams = window.location.hash.includes('access_token=') || params.has('code');
    if (client && client.auth) {
      // Register listener FIRST so we never miss a fast SIGNED_IN event during URL hash/code exchange
      client.auth.onAuthStateChange((event, session) => {
        if (_isRegistering || _currentPanel === 'PENDING') return;
        if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
          if (_oauthProcessingPromise) return;
          _oauthProcessingPromise = Promise.resolve(processOAuthSession(session))
            .finally(() => { _oauthProcessingPromise = null; });
        }
      });

      try {
        // Explicit hash token recovery in case getSession() races with hash parsing
        const hashAccess = hashParams.get('access_token');
        const hashRefresh = hashParams.get('refresh_token');
        if (hashAccess && hashRefresh && typeof client.auth.setSession === 'function') {
          await withTimeout(client.auth.setSession({ access_token: hashAccess, refresh_token: hashRefresh }), 5000, null);
        }

        const sessRes = await withTimeout(client.auth.getSession(), 6000, { data: { session: null } });
        const data = sessRes && sessRes.data;
        if (data && data.session) {
          if (!_oauthProcessingPromise) {
            _oauthProcessingPromise = Promise.resolve(processOAuthSession(data.session))
              .finally(() => { _oauthProcessingPromise = null; });
          }
          await _oauthProcessingPromise;
          if (hasOAuthParams) {
            try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
          }
          return;
        }
      } catch (e) {
        console.warn('OAuth getSession check warning:', e);
      }
    }

    // Restore pending status view if user refreshed while waiting
    try {
      const pendingEmail = (sessionStorage.getItem(PENDING_EMAIL_KEY) || '').trim().toLowerCase();
      if (pendingEmail) {
        const state = await fetchCloudState();
        const approved = (state.users || []).find(u => u && String(u.email || '').trim().toLowerCase() === pendingEmail);
        if (approved) {
          finishApprovedLogin(approved);
          return;
        }
        const pend = (state.pendingAccounts || []).find(p => p && String(p.email || '').trim().toLowerCase() === pendingEmail);
        if (pend) {
          switchAuthPanel(pend.accountStatus === 'REJECTED' ? 'REJECTED' : 'PENDING', pend);
        }
      }
    } catch (e) {}
  });
})();
