/**
 * COMSAN Meeting System - Admin Account Management Controller
 * Replaces legacy Excel member import with full self-registration approval & account lifecycle management
 */

(function () {
  'use strict';

  const REGISTRY_CACHE_KEY = 'comsan_accounts_registry_cache_v1';

  function loadRegistryCache() {
    try {
      const raw = localStorage.getItem(REGISTRY_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function persistRegistryCache(regState) {
    if (!regState || typeof regState !== 'object') return;
    try {
      localStorage.setItem(REGISTRY_CACHE_KEY, JSON.stringify(regState));
    } catch (e) {}
  }

  if (!window._globalAccountsRegistry) {
    const cachedReg = loadRegistryCache();
    if (cachedReg) window._globalAccountsRegistry = cachedReg;
  }

  window.adminAccountFilterMode = window.adminAccountFilterMode || 'ALL';
  if (!window.adminAccountOrgFilter) {
    window.adminAccountOrgFilter = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'ALL';
  }
  window.adminAccountSearchQuery = window.adminAccountSearchQuery || '';
  let _cachedLegacyComsanUsers = null;

  function renderOrgAccessBadges(user) {
    if (!window.OrgManager) return '';
    const orgs = window.OrgManager.getOrganizations();
    const ids = window.OrgManager.getUserOrgIds(user);
    if (!ids || ids.length === 0) {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border">ยังไม่สังกัดองค์กร</span>`;
    }
    return ids.map(id => {
      const org = orgs.find(o => o.id === id);
      if (!org) return '';
      const color = org.color || '#4f46e5';
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border" style="background-color:${esc(color)}16;color:${esc(color)};border-color:${esc(color)}38;"><span class="w-1.5 h-1.5 rounded-full" style="background-color:${esc(color)}"></span>${esc(org.name)}</span>`;
    }).join('');
  }

  function getGlobalAccountUsersList() {
    const state = window.appState || {};
    const deletedSet = new Set([
      ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : []),
      ...(Array.isArray(window._globalAccountsRegistry?.deletedAccountIds) ? window._globalAccountsRegistry.deletedAccountIds : [])
    ].map(String));

    const map = new Map();
    // 1. Legacy org_comsan users (fetched if viewing a secondary org)
    (Array.isArray(_cachedLegacyComsanUsers) ? _cachedLegacyComsanUsers : []).forEach(u => {
      if (u && u.id && !deletedSet.has(String(u.id))) map.set(String(u.id), { ...u });
    });
    // 2. Active org users
    (Array.isArray(state.users) ? state.users : []).forEach(u => {
      if (u && u.id && !deletedSet.has(String(u.id))) {
        const prev = map.get(String(u.id));
        map.set(String(u.id), { ...(prev || {}), ...u });
      }
    });
    // 3. Global accounts_registry overrides (source of truth for email, isAdmin, orgAccess, status)
    (Array.isArray(window._globalAccountsRegistry?.approvedAccounts) ? window._globalAccountsRegistry.approvedAccounts : []).forEach(acc => {
      if (!acc || !acc.id || deletedSet.has(String(acc.id))) return;
      const prev = map.get(String(acc.id));
      if (!prev || Number(acc.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
        map.set(String(acc.id), { ...(prev || {}), ...acc });
      }
    });
    return Array.from(map.values());
  }

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateShort(iso) {
    if (!iso) return '-';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '-';
      return d.toLocaleString('th-TH', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return '-';
    }
  }

  function renderAccountAvatar(acc, sizeClass = 'w-10 h-10') {
    const px = sizeClass.includes('w-11') ? 44 : 40;
    const styleBox = `width:${px}px;height:${px}px;min-width:${px}px;min-height:${px}px;max-width:${px}px;max-height:${px}px;`;
    let imgUrl = '';
    if (acc && acc.avatarUrl) {
      imgUrl = acc.avatarUrl;
    } else if (typeof window.getUserAvatarUrl === 'function') {
      imgUrl = window.getUserAvatarUrl(acc);
    }
    if (imgUrl) {
      return `<div class="${sizeClass} rounded-full overflow-hidden border border-border bg-muted/40 shrink-0 flex items-center justify-center" style="${styleBox}"><img src="${esc(imgUrl)}" alt="${esc(acc?.nickname || acc?.firstName || 'User')}" class="w-full h-full object-cover rounded-full block" style="width:100%;height:100%;object-fit:cover;" referrerpolicy="no-referrer" loading="lazy" /></div>`;
    }
    const ch = (acc?.nickname || acc?.firstName || acc?.email || 'U').charAt(0).toUpperCase();
    return `<div class="${sizeClass} rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0" style="${styleBox}">${esc(ch)}</div>`;
  }

  function renderProviderBadge(provider) {
    if (provider === 'kku') {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#A63A22]/15 text-[#A63A22] dark:text-amber-300 border border-[#A63A22]/30">KKU Account</span>`;
    }
    if (provider === 'email') {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">Email</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border">สมาชิกเดิม</span>`;
  }

  async function saveAccountsRegistryDirect(state, extraUpdatedUser = null) {
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey || !state) return;
    try {
      // Fetch existing registry first so edits from a secondary org never drop accounts from other orgs
      let existingReg = window._globalAccountsRegistry || {};
      try {
        const prevResp = await fetch(
          `${cfg.url}/rest/v1/${cfg.tableName || 'comsan_meeting_state'}?id=eq.accounts_registry&select=state`,
          { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` } }
        );
        if (prevResp.ok) {
          const prevRows = await prevResp.json();
          if (prevRows && prevRows[0] && prevRows[0].state) existingReg = prevRows[0].state;
        }
      } catch (e) {}

      const deletedSet = new Set([
        ...(Array.isArray(existingReg.deletedAccountIds) ? existingReg.deletedAccountIds : []),
        ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [])
      ].map(String));

      const accMap = new Map();
      (Array.isArray(existingReg.approvedAccounts) ? existingReg.approvedAccounts : []).forEach(u => {
        if (u && u.id && !deletedSet.has(String(u.id))) accMap.set(String(u.id), { ...u });
      });
      (Array.isArray(state.users) ? state.users : []).forEach(u => {
        if (!u || !u.id || deletedSet.has(String(u.id))) return;
        const isManaged = Boolean(
          u.email || u.authUid || u.isAdmin || u.accountStatus === 'SUSPENDED' ||
          Array.isArray(u.orgAccess) ||
          Array.isArray(u.adminOrgs) ||
          (u.orgPositions && Object.keys(u.orgPositions).length > 0) ||
          (u.orgMemberNums && Object.keys(u.orgMemberNums).length > 0) ||
          (u.classSchedule && u.classSchedule.updatedAt) ||
          Number(u.accountUpdatedAt || 0) > 0
        );
        if (!isManaged) return;
        const prev = accMap.get(String(u.id));
        if (!prev || Number(u.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
          const merged = { ...(prev || {}), ...u };
          const prevSchedTs = Number(prev?.classSchedule?.updatedAt || 0);
          const curSchedTs = Number(u.classSchedule?.updatedAt || 0);
          if (prevSchedTs > curSchedTs && prev?.classSchedule) {
            merged.classSchedule = JSON.parse(JSON.stringify(prev.classSchedule));
          }
          accMap.set(String(u.id), merged);
        } else if (prev) {
          const prevSchedTs = Number(prev.classSchedule?.updatedAt || 0);
          const curSchedTs = Number(u.classSchedule?.updatedAt || 0);
          if (curSchedTs > prevSchedTs && u.classSchedule) {
            accMap.set(String(u.id), { ...prev, classSchedule: JSON.parse(JSON.stringify(u.classSchedule)) });
          }
        }
      });
      if (extraUpdatedUser && extraUpdatedUser.id && !deletedSet.has(String(extraUpdatedUser.id))) {
        const prev = accMap.get(String(extraUpdatedUser.id));
        const merged = { ...(prev || {}), ...extraUpdatedUser };
        const prevSchedTs = Number(prev?.classSchedule?.updatedAt || 0);
        const curSchedTs = Number(extraUpdatedUser.classSchedule?.updatedAt || 0);
        if (prevSchedTs > curSchedTs && prev?.classSchedule) {
          merged.classSchedule = JSON.parse(JSON.stringify(prev.classSchedule));
        }
        accMap.set(String(extraUpdatedUser.id), merged);
      }

      const approvedAccounts = Array.from(accMap.values());
      const approvedEmails = new Set(approvedAccounts.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
      const pendingAccounts = (Array.isArray(state.pendingAccounts) ? state.pendingAccounts : []).filter(p => {
        if (!p || !p.id || deletedSet.has(String(p.id))) return false;
        const em = String(p.email || '').trim().toLowerCase();
        if (em && approvedEmails.has(em)) return false;
        return true;
      });
      const regState = {
        pendingAccounts,
        approvedAccounts,
        deletedAccountIds: Array.from(deletedSet).slice(-300)
      };
      window._globalAccountsRegistry = regState;
      persistRegistryCache(regState);
      if (window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.applyAccountsRegistryToState === 'function') {
        window.supabaseSocketAdapter.lastAccountsRegistryMs = Date.now();
        window.supabaseSocketAdapter.applyAccountsRegistryToState(regState);
      }
      if (typeof window.saveLocalState === 'function') window.saveLocalState();

      const updatedAtIso = new Date().toISOString();
      const payload = {
        id: 'accounts_registry',
        state: regState,
        updated_at: updatedAtIso
      };
      const saveResp = await fetch(`${cfg.url}/rest/v1/${cfg.tableName || 'comsan_meeting_state'}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(payload)
      });
      if (saveResp.ok && window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.setPersistedSyncMs === 'function') {
        const tsMs = Date.parse(updatedAtIso) || Date.now();
        window.supabaseSocketAdapter.lastAccountsRegistryMs = tsMs;
        window.supabaseSocketAdapter.setPersistedSyncMs('accounts_registry', tsMs);
      }
      if (window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.broadcastEvent === 'function') {
        window.supabaseSocketAdapter.broadcastEvent('accounts:update', regState);
      }
    } catch (e) {
      console.warn('saveAccountsRegistryDirect warning:', e);
    }
  }

  let _lastDirectFetchAt = 0;
  let _lastDirectRegistryMs = 0;
  let _lastOrgFilterHtml = '';
  let _lastPendingHtml = '';
  let _lastRosterHtml = '';

  async function syncAccountsRegistryDirect(force = false) {
    const now = Date.now();
    if (!force && now - _lastDirectFetchAt < 15000) return;
    _lastDirectFetchAt = now;
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey || !window.appState) return;
    try {
      const table = cfg.tableName || 'comsan_meeting_state';
      const headers = { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` };

      if (!force) {
        const metaResp = await fetch(`${cfg.url}/rest/v1/${table}?id=eq.accounts_registry&select=updated_at`, { headers });
        if (!metaResp.ok) return;
        const metaRows = await metaResp.json();
        const remoteMs = metaRows?.[0]?.updated_at ? Date.parse(metaRows[0].updated_at) : 0;
        if (remoteMs && remoteMs <= (_lastDirectRegistryMs || 0) + 50) return;
      }

      const resp = await fetch(
        `${cfg.url}/rest/v1/${table}?id=eq.accounts_registry&select=state,updated_at`,
        { headers }
      );
      if (!resp.ok) return;
      const rows = await resp.json();
      const reg = rows && rows[0] && rows[0].state;
      if (!reg || typeof reg !== 'object') return;
      const fetchedMs = rows?.[0]?.updated_at ? Date.parse(rows[0].updated_at) : Date.now();
      if (!force && fetchedMs && fetchedMs <= (_lastDirectRegistryMs || 0) + 50) return;
      _lastDirectRegistryMs = fetchedMs || Date.now();
      if (window.supabaseSocketAdapter) {
        window.supabaseSocketAdapter.lastAccountsRegistryMs = Math.max(
          window.supabaseSocketAdapter.lastAccountsRegistryMs || 0,
          _lastDirectRegistryMs
        );
      }
      window._globalAccountsRegistry = reg;
      persistRegistryCache(reg);

      // If currently viewing a non-default org, also load org_comsan's legacy users once for Admin /members global access management
      const activeOrgId = (window.OrgManager && window.OrgManager.getActiveOrgId) ? window.OrgManager.getActiveOrgId() : 'org_comsan';
      if (activeOrgId !== 'org_comsan' && !_cachedLegacyComsanUsers && window.isAdminAuthenticated) {
        try {
          const legResp = await fetch(
            `${cfg.url}/rest/v1/${cfg.tableName || 'comsan_meeting_state'}?id=eq.current&select=state`,
            { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` } }
          );
          if (legResp.ok) {
            const legRows = await legResp.json();
            if (legRows?.[0]?.state && Array.isArray(legRows[0].state.users)) {
              _cachedLegacyComsanUsers = legRows[0].state.users;
            }
          }
        } catch (e) {}
      }

      if (window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.applyAccountsRegistryToState === 'function') {
        window.supabaseSocketAdapter.applyAccountsRegistryToState(reg);
      } else {
        const state = window.appState;
        const deletedSet = new Set([
          ...(Array.isArray(state.deletedUserIds) ? state.deletedUserIds : []),
          ...(Array.isArray(reg.deletedAccountIds) ? reg.deletedAccountIds : [])
        ].map(String));
        const userMap = new Map();
        (Array.isArray(state.users) ? state.users : []).forEach(u => {
          if (u && u.id && !deletedSet.has(String(u.id))) userMap.set(String(u.id), { ...u });
        });
        (Array.isArray(reg.approvedAccounts) ? reg.approvedAccounts : []).forEach(acc => {
          if (!acc || !acc.id || deletedSet.has(String(acc.id))) return;
          const prev = userMap.get(String(acc.id));
          if (!prev || Number(acc.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
            userMap.set(String(acc.id), { ...(prev || {}), ...acc });
          }
        });
        state.users = Array.from(userMap.values());
        const approvedEmails = new Set(state.users.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
        state.pendingAccounts = (Array.isArray(reg.pendingAccounts) ? reg.pendingAccounts : []).filter(p => {
          if (!p || !p.id || deletedSet.has(String(p.id))) return false;
          const em = String(p.email || '').trim().toLowerCase();
          return !(em && approvedEmails.has(em));
        });
        state.deletedUserIds = Array.from(deletedSet).slice(-300);
      }
      if (typeof window.updateAdminSidebarBadges === 'function') window.updateAdminSidebarBadges(window.appState);
      renderAdminAccountsManager(true);
    } catch (e) {
      console.warn('syncAccountsRegistryDirect warning:', e);
    }
  }

  function emitAccountAction(eventName, payload) {
    return new Promise((resolve) => {
      const finalize = (res) => {
        if (window.appState) {
          saveAccountsRegistryDirect(window.appState);
        }
        resolve(res || { ok: true });
      };
      if (window.socket && typeof window.socket.emit === 'function') {
        window.socket.emit(eventName, payload, (res) => finalize(res));
      } else if (window.ActionReducer && typeof window.ActionReducer.applyAction === 'function') {
        const { state: newState, result } = window.ActionReducer.applyAction(window.appState || {}, eventName, payload);
        if (newState) {
          window.appState = newState;
          if (typeof window.saveLocalState === 'function') window.saveLocalState();
          if (typeof window.renderAll === 'function') window.renderAll();
        }
        finalize(result);
      } else {
        resolve({ ok: false, message: 'ไม่สามารถบันทึกข้อมูลได้' });
      }
    });
  }

  function setAdminAccountFilter(mode) {
    window.adminAccountFilterMode = mode || 'ALL';
    renderAdminAccountsManager();
  }

  function setAdminAccountOrgFilter(orgId) {
    window.adminAccountOrgFilter = orgId || 'ALL';
    renderAdminAccountsManager(true);
  }

  function handleAdminAccountSearch(val) {
    window.adminAccountSearchQuery = String(val || '').trim().toLowerCase();
    renderAdminAccountsManager();
  }

  function matchesSearch(acc, q) {
    if (!q) return true;
    const haystack = [
      acc.id,
      (typeof window.getMemberDisplayId === 'function' ? window.getMemberDisplayId(acc) : ''),
      acc.firstName,
      acc.lastName,
      acc.nickname,
      acc.email,
      acc.studentId,
      acc.major,
      acc.position,
      acc.year ? `ปี ${acc.year}` : ''
    ].join(' ').toLowerCase();
    return haystack.includes(q);
  }

  function renderAdminAccountsManager(skipDirectSync = false) {
    const state = window.appState;
    if (!state) return;
    const changedIconContainers = [];

    const users = getGlobalAccountUsersList();
    const allPending = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
    const pendingWaiting = allPending.filter(p => p && p.accountStatus === 'PENDING');
    const pendingRejected = allPending.filter(p => p && p.accountStatus === 'REJECTED');

    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const orgFilter = window.adminAccountOrgFilter || activeOrgId || 'ALL';
    const targetOrgForScope = (orgFilter && orgFilter !== 'ALL') ? orgFilter : activeOrgId;

    const scopedUsers = (orgFilter !== 'ALL' && window.OrgManager && typeof window.OrgManager.userHasOrgAccess === 'function')
      ? users.filter(u => u && window.OrgManager.userHasOrgAccess(u, orgFilter))
      : users;

    const approvedCount = scopedUsers.filter(u => u && u.accountStatus !== 'SUSPENDED').length;
    const suspendedCount = scopedUsers.filter(u => u && u.accountStatus === 'SUSPENDED').length;
    const adminCount = scopedUsers.filter(u => {
      if (!u) return false;
      if (orgFilter !== 'ALL' && window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function') {
        return window.OrgManager.isUserAdminInOrg(u, orgFilter);
      }
      if (window.OrgManager && typeof window.OrgManager.getUserAdminOrgIds === 'function') {
        return window.OrgManager.getUserAdminOrgIds(u).length > 0;
      }
      return Boolean(u.isAdmin);
    }).length;
    const kkuCount = scopedUsers.filter(u => u && u.authProvider === 'kku').length;

    // 1. Update KPI Stat Counters
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setText('accStatPending', pendingWaiting.length);
    setText('accStatApproved', approvedCount);
    setText('accStatKku', kkuCount);
    setText('accStatAdmin', adminCount);
    setText('totalImportedUsers', scopedUsers.length);

    const pendingPillBadge = document.getElementById('accTabPendingCount');
    if (pendingPillBadge) {
      pendingPillBadge.textContent = String(pendingWaiting.length);
      pendingPillBadge.classList.toggle('hidden', pendingWaiting.length === 0);
    }

    // 2. Update Filter Tab Button Styling (only mutate className if actually changed)
    const mode = window.adminAccountFilterMode || 'ALL';
    ['ALL', 'PENDING', 'APPROVED', 'KKU', 'ADMIN', 'SUSPENDED'].forEach(m => {
      const btn = document.getElementById(`accFilterBtn_${m}`);
      if (!btn) return;
      const isActive = m === mode;
      const nextCls = isActive
        ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground shadow-xs transition cursor-pointer flex items-center gap-1.5'
        : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer flex items-center gap-1.5';
      if (btn.className !== nextCls) btn.className = nextCls;
    });

    // 2b. Render Organization Filter Bar inside /members (HTML-diffed so buttons never flicker!)
    const orgFilterBar = document.getElementById('adminAccountsOrgFilterBar');
    if (orgFilterBar && window.OrgManager) {
      const orgs = window.OrgManager.getOrganizations();
      const nextOrgFilterHtml = [
        `<button type="button" onclick="setAdminAccountOrgFilter('ALL')" class="px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${orgFilter === 'ALL' ? 'bg-foreground text-background shadow-xs' : 'bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground'}">ทุกองค์กร</button>`,
        ...orgs.map(org => {
          const active = orgFilter === org.id;
          const color = org.color || '#4f46e5';
          return `<button type="button" onclick="setAdminAccountOrgFilter('${esc(org.id)}')" class="px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1.5 border ${active ? 'text-white shadow-xs border-transparent' : 'bg-card hover:bg-muted text-foreground border-border'}" style="${active ? `background-color:${esc(color)};` : ''}"><span class="w-2 h-2 rounded-full ${active ? 'bg-white' : ''}" style="${active ? '' : `background-color:${esc(color)};`}"></span><span>${esc(org.name)}</span></button>`;
        })
      ].join('');
      if (nextOrgFilterHtml !== _lastOrgFilterHtml || !orgFilterBar.innerHTML) {
        _lastOrgFilterHtml = nextOrgFilterHtml;
        orgFilterBar.innerHTML = nextOrgFilterHtml;
      }
    }

    const q = (window.adminAccountSearchQuery || '').trim().toLowerCase();

    // 3. Render Pending Approval Section
    const pendingWrap = document.getElementById('adminPendingAccountsSection');
    const pendingListEl = document.getElementById('adminPendingAccountsList');
    const filteredPending = pendingWaiting.filter(p => matchesSearch(p, q));
    const filteredRejected = pendingRejected.filter(p => matchesSearch(p, q));

    if (pendingWrap && pendingListEl) {
      const showPendingBlock = (mode === 'PENDING') || (mode === 'ALL' && pendingWaiting.length > 0);
      pendingWrap.classList.toggle('hidden', !showPendingBlock);

      if (showPendingBlock) {
        let nextPendingHtml = '';
        if (filteredPending.length === 0 && (mode !== 'PENDING' || filteredRejected.length === 0)) {
          nextPendingHtml = `
            <div class="text-center py-8 px-4 rounded-2xl bg-muted/20 border border-dashed border-border">
              <p class="text-xs font-semibold text-muted-foreground">ไม่มีคำขอสร้างบัญชีที่รออนุมัติในขณะนี้</p>
            </div>`;
        } else {
          const pendingHtml = filteredPending.map(p => `
            <div class="p-3.5 sm:p-4 rounded-2xl bg-amber-500/[0.06] border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                ${renderAccountAvatar(p, 'w-11 h-11')}
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <p class="text-sm font-bold text-foreground truncate">${esc(p.nickname)} <span class="font-normal text-muted-foreground">(${esc(p.firstName)} ${esc(p.lastName)})</span></p>
                    ${renderProviderBadge(p.authProvider)}
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300">รออนุมัติ</span>
                  </div>
                  <p class="text-xs font-mono text-muted-foreground truncate">${esc(p.email || '-')}</p>
                  <p class="text-[11px] text-muted-foreground">
                    ${p.studentId ? `รหัส: <strong class="text-foreground">${esc(p.studentId)}</strong> • ` : ''}${esc(p.position || 'สมาชิกชมรม')} • ${esc(p.major || '-')} ${p.year ? `ปี ${esc(p.year)}` : ''} • ส่งเมื่อ ${formatDateShort(p.requestedAt)}
                  </p>
                  <div class="flex flex-wrap items-center gap-1 pt-0.5">${renderOrgAccessBadges(p)}</div>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button type="button" onclick="approvePendingAccount('${esc(p.id)}')"
                  class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer flex items-center gap-1.5">
                  <i data-lucide="check" class="w-3.5 h-3.5"></i>
                  <span>อนุมัติ</span>
                </button>
                <button type="button" onclick="rejectPendingAccount('${esc(p.id)}')"
                  class="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold transition active:scale-95 cursor-pointer flex items-center gap-1">
                  <i data-lucide="x" class="w-3.5 h-3.5"></i>
                  <span>ปฏิเสธ</span>
                </button>
              </div>
            </div>
          `).join('');

          const rejectedHtml = (mode === 'PENDING' && filteredRejected.length > 0) ? `
            <div class="pt-3 mt-3 border-t border-border/60 space-y-2">
              <p class="text-[11px] font-bold text-rose-500 uppercase tracking-wider">คำขอที่ถูกปฏิเสธ (${filteredRejected.length})</p>
              ${filteredRejected.map(p => `
                <div class="p-3 rounded-xl bg-rose-500/[0.04] border border-rose-500/20 flex flex-wrap items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-foreground truncate">${esc(p.nickname)} (${esc(p.firstName)} ${esc(p.lastName)}) • <span class="font-mono font-normal text-muted-foreground">${esc(p.email)}</span></p>
                    <p class="text-[11px] text-rose-600 dark:text-rose-400 truncate">เหตุผล: ${esc(p.rejectReason || 'ไม่ระบุ')}</p>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button type="button" onclick="approvePendingAccount('${esc(p.id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer">อนุมัติภายหลัง</button>
                    <button type="button" onclick="deletePendingAccount('${esc(p.id)}')" class="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer" title="ลบคำขอ"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '';

          nextPendingHtml = pendingHtml + rejectedHtml;
        }
        if (nextPendingHtml !== _lastPendingHtml || !pendingListEl.innerHTML) {
          _lastPendingHtml = nextPendingHtml;
          pendingListEl.innerHTML = nextPendingHtml;
          changedIconContainers.push(pendingListEl);
        }
      }
    }

    // 4. Render Active/Registered Accounts Roster
    const rosterSection = document.getElementById('adminActiveAccountsSection');
    const rosterEl = document.getElementById('adminMembersRosterList');
    if (rosterSection) {
      rosterSection.classList.toggle('hidden', mode === 'PENDING');
    }

    if (rosterEl && mode !== 'PENDING') {
      let filteredUsers = users.filter(u => {
        if (!u) return false;
        if (mode === 'APPROVED' && u.accountStatus === 'SUSPENDED') return false;
        if (mode === 'SUSPENDED' && u.accountStatus !== 'SUSPENDED') return false;
        if (mode === 'ADMIN') {
          const isAdm = (orgFilter !== 'ALL' && window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function')
            ? window.OrgManager.isUserAdminInOrg(u, orgFilter)
            : ((window.OrgManager && typeof window.OrgManager.getUserAdminOrgIds === 'function')
              ? window.OrgManager.getUserAdminOrgIds(u).length > 0
              : Boolean(u.isAdmin));
          if (!isAdm) return false;
        }
        if (mode === 'KKU' && u.authProvider !== 'kku') return false;
        if (orgFilter !== 'ALL' && window.OrgManager && !window.OrgManager.userHasOrgAccess(u, orgFilter)) return false;
        return matchesSearch(u, q);
      });

      if (window.OrgManager && typeof window.OrgManager.sortUsersByMemberNumber === 'function') {
        filteredUsers = window.OrgManager.sortUsersByMemberNumber(filteredUsers, targetOrgForScope);
      }

      const countEl = document.getElementById('adminAccountsFilteredCount');
      if (countEl) countEl.textContent = `${filteredUsers.length} บัญชี`;

      let nextRosterHtml = '';
      if (filteredUsers.length === 0) {
        nextRosterHtml = `
          <div class="text-center py-10 px-4 rounded-2xl bg-muted/20 border border-dashed border-border">
            <p class="text-xs font-semibold text-muted-foreground">ไม่พบบัญชีผู้ใช้ที่ตรงกับเงื่อนไข</p>
          </div>`;
      } else {
        const trashBtnTitle = (orgFilter !== 'ALL') ? 'นำออกจากองค์กรนี้' : 'ลบบัญชีผู้ใช้ถาวร';
        nextRosterHtml = filteredUsers.map(u => {
          const isSuspended = u.accountStatus === 'SUSPENDED';
          const displayMemberId = (typeof window.getMemberDisplayId === 'function')
            ? window.getMemberDisplayId(u, targetOrgForScope, users)
            : u.id;
          const displayPosition = (typeof window.getMemberPosition === 'function')
            ? window.getMemberPosition(u, targetOrgForScope)
            : (u.position || 'สมาชิกชมรม');
          const isOrgAdmin = (window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function')
            ? window.OrgManager.isUserAdminInOrg(u, targetOrgForScope)
            : Boolean(u.isAdmin);
          return `
            <div class="p-3 sm:p-3.5 rounded-2xl ${isSuspended ? 'bg-rose-500/[0.04] border-rose-500/25 opacity-85' : 'bg-muted/25 border-border hover:border-primary/30'} border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
              <div class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer" onclick="openMemberProfilePopup('${esc(u.id)}')" title="คลิกดูรายละเอียด ${esc(u.nickname)}">
                ${renderAccountAvatar(u, 'w-10 h-10')}
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-xs sm:text-sm font-bold text-foreground truncate hover:underline">${esc(u.nickname)} <span class="font-normal text-muted-foreground">(${esc(u.firstName)} ${esc(u.lastName)})</span></span>
                    <span class="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold">${esc(displayMemberId)}</span>
                    ${renderProviderBadge(u.authProvider)}
                    ${isOrgAdmin ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30"><i data-lucide="shield" class="w-2.5 h-2.5"></i> ADMIN</span>` : ''}
                    ${isSuspended ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">ถูกระงับ</span>` : ''}
                  </div>
                  <p class="text-[11px] text-muted-foreground truncate">
                    ${u.email ? `<span class="font-mono text-foreground/80">${esc(u.email)}</span> • ` : ''}${u.studentId ? `รหัส ${esc(u.studentId)} • ` : ''}${esc(displayPosition)} • ${esc(u.major || '-')} ${u.year ? `ปี ${esc(u.year)}` : ''}
                  </p>
                  <div class="flex flex-wrap items-center gap-1 pt-0.5">${renderOrgAccessBadges(u)}</div>
                </div>
              </div>

              <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                <button type="button" onclick="openEditAccountModal('${esc(u.id)}')" title="แก้ไขข้อมูล / ฝ่าย / รหัสผ่าน"
                  class="px-2.5 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-[11px] font-semibold transition cursor-pointer flex items-center gap-1">
                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  <span>แก้ไข</span>
                </button>
                <button type="button" onclick="toggleUserAdminRole('${esc(u.id)}')" title="${isOrgAdmin ? 'ถอดสิทธิ์ Admin ในองค์กรนี้' : 'แต่งตั้งเป็น Admin ในองค์กรนี้'}"
                  class="p-1.5 rounded-xl border ${isOrgAdmin ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400' : 'border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground'} transition cursor-pointer">
                  <i data-lucide="shield" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" onclick="toggleUserSuspendStatus('${esc(u.id)}')" title="${isSuspended ? 'เปิดใช้งานบัญชีอีกครั้ง' : 'ระงับการใช้งานชั่วคราว'}"
                  class="p-1.5 rounded-xl border ${isSuspended ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600' : 'border-border bg-card hover:bg-amber-500/10 text-muted-foreground hover:text-amber-600'} transition cursor-pointer">
                  <i data-lucide="${isSuspended ? 'check-circle-2' : 'ban'}" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" onclick="deleteUserAccount('${esc(u.id)}')" title="${esc(trashBtnTitle)}"
                  class="p-1.5 rounded-xl border border-border bg-card hover:bg-rose-500/10 hover:border-rose-500/30 text-muted-foreground hover:text-rose-600 transition cursor-pointer">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
      if (nextRosterHtml !== _lastRosterHtml || !rosterEl.innerHTML) {
        _lastRosterHtml = nextRosterHtml;
        rosterEl.innerHTML = nextRosterHtml;
        changedIconContainers.push(rosterEl);
      }
    }

    if (changedIconContainers.length > 0 && window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons({ nodes: changedIconContainers });
      } catch (e) {
        window.lucide.createIcons();
      }
    }
  }

  // --- Admin Actions ---
  async function approvePendingAccount(requestId) {
    const res = await emitAccountAction('admin:approveAccount', { requestId });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') {
        window.showToast(`อนุมัติบัญชี "${res.user?.nickname || res.user?.firstName || ''}" เรียบร้อยแล้ว (${res.user?.id || ''})`, 'success');
      }
      renderAdminAccountsManager();
    } else if (typeof window.showToast === 'function') {
      window.showToast(res?.message || 'ไม่สามารถอนุมัติบัญชีได้', 'error');
    }
  }

  async function rejectPendingAccount(requestId) {
    let reason = '';
    if (typeof window.showPromptDialog === 'function') {
      const input = await window.showPromptDialog({
        title: 'ปฏิเสธคำขอสร้างบัญชี',
        message: 'ระบุเหตุผลในการไม่อนุมัติคำขอนี้ (เว้นว่างได้):',
        placeholder: 'เช่น ข้อมูลไม่ครบถ้วน หรือไม่ใช่สมาชิกชมรม',
        confirmText: 'ยืนยันปฏิเสธ',
        icon: 'user-x'
      });
      if (input === null) return;
      reason = String(input || '').trim();
    }
    const res = await emitAccountAction('admin:rejectAccount', { requestId, reason });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') {
        window.showToast('ปฏิเสธคำขอสร้างบัญชีแล้ว', 'info');
      }
      renderAdminAccountsManager();
    }
  }

  async function deletePendingAccount(requestId) {
    const res = await emitAccountAction('admin:deletePendingAccount', { requestId });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') window.showToast('ลบรายการคำขอเรียบร้อยแล้ว', 'info');
      renderAdminAccountsManager();
    }
  }

  function openEditAccountModal(userId) {
    const allUsers = getGlobalAccountUsersList();
    const user = allUsers.find(u => u && u.id === userId);
    if (!user) return;

    const modal = document.getElementById('adminEditAccountModal');
    if (!modal) return;

    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const targetOrgId = (window.adminAccountOrgFilter && window.adminAccountOrgFilter !== 'ALL')
      ? window.adminAccountOrgFilter
      : activeOrgId;
    const targetOrg = (window.OrgManager && typeof window.OrgManager.getOrgById === 'function')
      ? (window.OrgManager.getOrgById(targetOrgId) || { id: targetOrgId, name: 'องค์กรปัจจุบัน' })
      : { id: targetOrgId, name: 'ชมรมคมสัน' };
    modal.dataset.targetOrgId = targetOrg.id;

    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = v != null ? String(v) : '';
      if (el.tagName === 'SELECT') {
        el.dispatchEvent(new Event('change', { bubbles: false }));
      }
    };
    const orgPosition = (typeof window.getMemberPosition === 'function')
      ? window.getMemberPosition(user, targetOrg)
      : (user.position || 'สมาชิกชมรม');
    const orgPrefix = (window.OrgManager && typeof window.OrgManager.getOrgIdPrefix === 'function')
      ? window.OrgManager.getOrgIdPrefix(targetOrg)
      : 'COMSAN';
    const curMemberNum = (window.OrgManager && typeof window.OrgManager.getMemberNumber === 'function')
      ? window.OrgManager.getMemberNumber(user, targetOrg, allUsers)
      : 1;

    setVal('editAccUserId', user.id);
    setVal('editAccMemberNum', (Number.isFinite(curMemberNum) && curMemberNum > 0 && curMemberNum < 999999) ? String(curMemberNum).padStart(2, '0') : '');
    setVal('editAccEmail', user.email || '');
    setVal('editAccFirstName', user.firstName || '');
    setVal('editAccLastName', user.lastName || '');
    setVal('editAccNickname', user.nickname || '');
    setVal('editAccStudentId', user.studentId || '');
    setVal('editAccYear', user.year || '1');
    setVal('editAccMajor', user.major || '');
    setVal('editAccPosition', orgPosition);
    setVal('editAccNewPassword', '');
    setVal('editAccStatus', user.accountStatus || 'APPROVED');

    const numLabel = document.getElementById('editAccMemberNumLabel');
    if (numLabel) numLabel.textContent = `เลขที่สมาชิกใน ${targetOrg.name} (ตัวเลขเท่านั้น · ห้ามซ้ำ)`;
    const prefixTag = document.getElementById('editAccMemberPrefixTag');
    if (prefixTag) prefixTag.textContent = `${orgPrefix}-`;

    const posLabel = document.getElementById('editAccPositionLabel');
    if (posLabel) posLabel.textContent = `ฝ่าย / ตำแหน่ง (${targetOrg.name})`;

    const adminTitle = document.getElementById('editAccIsAdminTitle');
    if (adminTitle) adminTitle.textContent = `แต่งตั้งสิทธิ์ผู้ดูแลระบบ (ADMIN) · ${targetOrg.name}`;
    const adminDesc = document.getElementById('editAccIsAdminDesc');
    if (adminDesc) adminDesc.textContent = `ให้สิทธิ์ผู้ดูแลระบบเฉพาะใน "${targetOrg.name}" (แยกสิทธิ์อิสระจากองค์กรอื่น)`;

    const adminCb = document.getElementById('editAccIsAdmin');
    if (adminCb) {
      adminCb.checked = (window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function')
        ? window.OrgManager.isUserAdminInOrg(user, targetOrg.id)
        : Boolean(user.isAdmin);
    }

    // Populate Organization Access Checkboxes (global Aura circular checkboxes)
    const orgBox = document.getElementById('editAccOrgAccessBox');
    if (orgBox && window.OrgManager) {
      const orgs = window.OrgManager.getOrganizations();
      const userOrgIds = new Set(window.OrgManager.getUserOrgIds(user));
      orgBox.innerHTML = orgs.map(org => {
        const checked = userOrgIds.has(org.id) ? 'checked' : '';
        const color = org.color || '#4f46e5';
        return `
          <label class="w-full h-10 px-3.5 rounded-full border border-border bg-background hover:border-primary/50 text-xs font-semibold text-foreground cursor-pointer select-none transition flex items-center gap-2.5 min-w-0 overflow-hidden">
            <input type="checkbox" name="editAccOrgAccessItem" value="${esc(org.id)}" ${checked} class="cursor-pointer shrink-0" />
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${esc(color)}"></span>
            <span class="truncate">${esc(org.name)}</span>
          </label>
        `;
      }).join('');
    }

    const codeLabel = document.getElementById('editAccCodeBadge');
    if (codeLabel) codeLabel.textContent = (typeof window.getMemberDisplayId === 'function') ? window.getMemberDisplayId(user, targetOrg.id, allUsers) : user.id;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function closeEditAccountModal() {
    const modal = document.getElementById('adminEditAccountModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  async function saveEditAccountModal(e) {
    if (e && e.preventDefault) e.preventDefault();
    const userId = document.getElementById('editAccUserId')?.value;
    if (!userId) return;

    const modal = document.getElementById('adminEditAccountModal');
    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const targetOrgId = (modal && modal.dataset && modal.dataset.targetOrgId)
      ? modal.dataset.targetOrgId
      : activeOrgId;

    const selectedOrgs = Array.from(document.querySelectorAll('input[name="editAccOrgAccessItem"]:checked'))
      .map(el => String(el.value || '').trim())
      .filter(Boolean);
    if (selectedOrgs.length === 0) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกอย่างน้อย 1 องค์กรสำหรับบัญชีนี้', 'error');
      return;
    }

    const rawMemberNumStr = (document.getElementById('editAccMemberNum')?.value || '').replace(/[^0-9]/g, '');
    let parsedMemberNum = null;
    if (rawMemberNumStr) {
      parsedMemberNum = parseInt(rawMemberNumStr, 10);
      if (!Number.isFinite(parsedMemberNum) || parsedMemberNum < 1) {
        if (typeof window.showToast === 'function') window.showToast('เลขที่สมาชิกต้องเป็นตัวเลขตั้งแต่ 1 ขึ้นไปเท่านั้น', 'error');
        return;
      }
      if (selectedOrgs.includes(targetOrgId)) {
        const allUsers = getGlobalAccountUsersList();
        const dupUser = allUsers.find(u => {
          if (!u || u.id === userId) return false;
          if (!window.OrgManager || !window.OrgManager.userHasOrgAccess(u, targetOrgId)) return false;
          return window.OrgManager.getMemberNumber(u, targetOrgId, allUsers) === parsedMemberNum;
        });
        if (dupUser) {
          const prefix = (window.OrgManager && window.OrgManager.getOrgIdPrefix) ? window.OrgManager.getOrgIdPrefix(targetOrgId) : 'ORG';
          if (typeof window.showToast === 'function') {
            window.showToast(`เลขที่สมาชิก ${prefix}-${String(parsedMemberNum).padStart(2, '0')} ซ้ำกับ "${dupUser.nickname || dupUser.firstName}" ในองค์กรนี้ กรุณาใช้เลขอื่น`, 'error');
          }
          return;
        }
      }
    }

    const payload = {
      userId,
      orgId: targetOrgId,
      memberNum: parsedMemberNum,
      email: document.getElementById('editAccEmail')?.value || '',
      firstName: document.getElementById('editAccFirstName')?.value || '',
      lastName: document.getElementById('editAccLastName')?.value || '',
      nickname: document.getElementById('editAccNickname')?.value || '',
      studentId: document.getElementById('editAccStudentId')?.value || '',
      year: document.getElementById('editAccYear')?.value || '',
      major: document.getElementById('editAccMajor')?.value || '',
      position: document.getElementById('editAccPosition')?.value || 'สมาชิก',
      accountStatus: document.getElementById('editAccStatus')?.value || 'APPROVED',
      isAdmin: Boolean(document.getElementById('editAccIsAdmin')?.checked),
      orgAccess: selectedOrgs
    };

    const newPass = (document.getElementById('editAccNewPassword')?.value || '').trim();
    if (newPass) payload.password = newPass;

    // If user is not currently in this org's local state.users, update directly in global accounts_registry!
    const existsInActiveOrg = (window.appState?.users || []).some(u => u && u.id === userId);
    if (!existsInActiveOrg) {
      const existingGlobal = getGlobalAccountUsersList().find(u => u && u.id === userId);
      if (existingGlobal) {
        const cleanEmail = String(payload.email || '').trim().toLowerCase();
        const nextOrgPositions = (existingGlobal.orgPositions && typeof existingGlobal.orgPositions === 'object')
          ? { ...existingGlobal.orgPositions }
          : {};
        const cleanPos = payload.position.trim() || 'สมาชิก';
        nextOrgPositions[targetOrgId] = cleanPos;

        let nextAdminOrgs = (window.OrgManager && typeof window.OrgManager.getUserAdminOrgIds === 'function')
          ? [...window.OrgManager.getUserAdminOrgIds(existingGlobal)]
          : (Array.isArray(existingGlobal.adminOrgs) ? [...existingGlobal.adminOrgs] : (existingGlobal.isAdmin ? [targetOrgId] : []));
        if (payload.isAdmin) {
          if (!nextAdminOrgs.includes(targetOrgId)) nextAdminOrgs.push(targetOrgId);
        } else {
          nextAdminOrgs = nextAdminOrgs.filter(id => id !== targetOrgId);
        }
        nextAdminOrgs = nextAdminOrgs.filter(id => selectedOrgs.includes(id));

        const nextOrgMemberIds = (existingGlobal.orgMemberIds && typeof existingGlobal.orgMemberIds === 'object')
          ? { ...existingGlobal.orgMemberIds }
          : {};
        const nextOrgMemberNums = (existingGlobal.orgMemberNums && typeof existingGlobal.orgMemberNums === 'object')
          ? { ...existingGlobal.orgMemberNums }
          : {};
        if (parsedMemberNum && selectedOrgs.includes(targetOrgId)) {
          const prefix = (window.OrgManager && window.OrgManager.getOrgIdPrefix) ? window.OrgManager.getOrgIdPrefix(targetOrgId) : 'ORG';
          nextOrgMemberNums[targetOrgId] = parsedMemberNum;
          nextOrgMemberIds[targetOrgId] = `${prefix}-${String(parsedMemberNum).padStart(2, '0')}`;
        }
        Object.keys(nextOrgMemberIds).forEach(oid => {
          if (!selectedOrgs.includes(oid)) delete nextOrgMemberIds[oid];
        });
        Object.keys(nextOrgMemberNums).forEach(oid => {
          if (!selectedOrgs.includes(oid)) delete nextOrgMemberNums[oid];
        });

        const updatedGlobal = {
          ...existingGlobal,
          email: cleanEmail,
          authProvider: (cleanEmail.endsWith('@kkumail.com') || cleanEmail.endsWith('@kku.ac.th')) ? 'kku' : (cleanEmail ? 'email' : 'legacy'),
          firstName: payload.firstName.trim(),
          lastName: payload.lastName.trim(),
          nickname: payload.nickname.trim(),
          studentId: payload.studentId.trim(),
          year: payload.year.trim(),
          major: payload.major.trim(),
          position: targetOrgId === 'org_comsan' ? cleanPos : (existingGlobal.position || 'สมาชิกชมรม'),
          orgPositions: nextOrgPositions,
          accountStatus: payload.accountStatus,
          adminOrgs: nextAdminOrgs,
          isAdmin: nextAdminOrgs.length > 0,
          orgAccess: selectedOrgs,
          orgMemberIds: nextOrgMemberIds,
          orgMemberNums: nextOrgMemberNums,
          ...(payload.password ? { password: payload.password } : {}),
          accountUpdatedAt: Date.now()
        };
        if (selectedOrgs.includes(activeOrgId) && window.appState && Array.isArray(window.appState.users)) {
          window.appState.users.push(updatedGlobal);
        }
        await saveAccountsRegistryDirect(window.appState, updatedGlobal);
        closeEditAccountModal();
        if (typeof window.showToast === 'function') window.showToast('บันทึกข้อมูลและสิทธิ์องค์กรสำเร็จ!', 'success');
        if (typeof window.renderAdminOrganizationsCard === 'function') window.renderAdminOrganizationsCard();
        renderAdminAccountsManager(true);
        return;
      }
    }

    const res = await emitAccountAction('admin:updateAccount', payload);
    if (res && res.ok) {
      await saveAccountsRegistryDirect(window.appState, res.user);
      closeEditAccountModal();
      if (typeof window.showToast === 'function') window.showToast('บันทึกข้อมูลและสิทธิ์องค์กรสำเร็จ!', 'success');
      if (typeof window.renderAdminOrganizationsCard === 'function') window.renderAdminOrganizationsCard();
      renderAdminAccountsManager(true);
    } else if (typeof window.showToast === 'function') {
      window.showToast(res?.message || 'ไม่สามารถบันทึกการแก้ไขได้', 'error');
    }
  }

  async function toggleUserAdminRole(userId) {
    const user = getGlobalAccountUsersList().find(u => u && u.id === userId);
    if (!user) return;
    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const targetOrgId = (window.adminAccountOrgFilter && window.adminAccountOrgFilter !== 'ALL')
      ? window.adminAccountOrgFilter
      : activeOrgId;
    const targetOrg = (window.OrgManager && typeof window.OrgManager.getOrgById === 'function')
      ? (window.OrgManager.getOrgById(targetOrgId) || { id: targetOrgId, name: 'องค์กรนี้' })
      : { id: targetOrgId, name: 'องค์กรนี้' };
    const isCurrentlyAdmin = (window.OrgManager && typeof window.OrgManager.isUserAdminInOrg === 'function')
      ? window.OrgManager.isUserAdminInOrg(user, targetOrgId)
      : Boolean(user.isAdmin);
    const nextAdmin = !isCurrentlyAdmin;

    const existsInActiveOrg = (window.appState?.users || []).some(u => u && u.id === userId);
    if (!existsInActiveOrg) {
      let nextAdminOrgs = (window.OrgManager && typeof window.OrgManager.getUserAdminOrgIds === 'function')
        ? [...window.OrgManager.getUserAdminOrgIds(user)]
        : [];
      if (nextAdmin) {
        if (!nextAdminOrgs.includes(targetOrgId)) nextAdminOrgs.push(targetOrgId);
      } else {
        nextAdminOrgs = nextAdminOrgs.filter(id => id !== targetOrgId);
      }
      const updatedUser = {
        ...user,
        adminOrgs: nextAdminOrgs,
        isAdmin: nextAdminOrgs.length > 0,
        accountUpdatedAt: Date.now()
      };
      await saveAccountsRegistryDirect(window.appState, updatedUser);
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextAdmin ? `แต่งตั้ง "${user.nickname}" เป็น Admin ใน ${targetOrg.name} แล้ว` : `ถอดสิทธิ์ Admin ของ "${user.nickname}" ใน ${targetOrg.name} แล้ว`,
          'success'
        );
      }
      renderAdminAccountsManager(true);
      return;
    }

    const res = await emitAccountAction('admin:toggleAdminRole', { userId, isAdmin: nextAdmin, orgId: targetOrgId });
    if (res && res.ok) {
      await saveAccountsRegistryDirect(window.appState, res.user);
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextAdmin ? `แต่งตั้ง "${user.nickname}" เป็น Admin ใน ${targetOrg.name} แล้ว` : `ถอดสิทธิ์ Admin ของ "${user.nickname}" ใน ${targetOrg.name} แล้ว`,
          'success'
        );
      }
      renderAdminAccountsManager(true);
    }
  }

  async function toggleUserSuspendStatus(userId) {
    const user = getGlobalAccountUsersList().find(u => u && u.id === userId);
    if (!user) return;
    const nextStatus = user.accountStatus === 'SUSPENDED' ? 'APPROVED' : 'SUSPENDED';
    const res = await emitAccountAction('admin:toggleAccountStatus', { userId, accountStatus: nextStatus });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextStatus === 'SUSPENDED' ? `ระงับการใช้งานบัญชี "${user.nickname}" ชั่วคราวแล้ว` : `เปิดใช้งานบัญชี "${user.nickname}" อีกครั้งแล้ว`,
          nextStatus === 'SUSPENDED' ? 'warning' : 'success'
        );
      }
      renderAdminAccountsManager(true);
    }
  }

  async function deleteUserAccount(userId) {
    const user = getGlobalAccountUsersList().find(u => u && u.id === userId);
    if (!user) return;

    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const orgFilter = window.adminAccountOrgFilter || activeOrgId || 'ALL';
    const isPerOrgRemove = orgFilter !== 'ALL';

    if (isPerOrgRemove) {
      const targetOrg = (window.OrgManager && typeof window.OrgManager.getOrgById === 'function')
        ? (window.OrgManager.getOrgById(orgFilter) || { id: orgFilter, name: 'องค์กรนี้' })
        : { id: orgFilter, name: 'องค์กรนี้' };
      const msg = `นำ "${user.nickname} (${user.firstName} ${user.lastName})" ออกจาก ${targetOrg.name} หรือไม่?\n(จะลบสิทธิ์ออกจากองค์กรนี้เท่านั้น ไม่กระทบข้อมูลบัญชีในองค์กรอื่น)`;
      let confirmed = false;
      if (typeof window.showConfirmDialog === 'function') {
        confirmed = await window.showConfirmDialog({
          title: `นำสมาชิกออกจาก ${targetOrg.name}`,
          message: msg,
          confirmText: 'นำออกจากองค์กรนี้',
          type: 'danger'
        });
      } else {
        confirmed = window.confirm(msg);
      }
      if (!confirmed) return;

      const existsInActiveOrg = (window.appState?.users || []).some(u => u && u.id === userId);
      if (existsInActiveOrg) {
        const res = await emitAccountAction('admin:removeFromOrg', { userId, orgId: orgFilter });
        if (res && res.ok) {
          await saveAccountsRegistryDirect(window.appState, res.user);
          if (typeof window.showToast === 'function') window.showToast(`นำ "${user.nickname}" ออกจาก ${targetOrg.name} เรียบร้อยแล้ว`, 'info');
          if (typeof window.renderAdminOrganizationsCard === 'function') window.renderAdminOrganizationsCard();
          renderAdminAccountsManager(true);
        }
      } else {
        const currentAccess = (window.OrgManager && typeof window.OrgManager.getUserOrgIds === 'function')
          ? window.OrgManager.getUserOrgIds(user)
          : (Array.isArray(user.orgAccess) ? user.orgAccess : []);
        const nextAccess = currentAccess.filter(id => id !== orgFilter);
        const currentAdminOrgs = (window.OrgManager && typeof window.OrgManager.getUserAdminOrgIds === 'function')
          ? window.OrgManager.getUserAdminOrgIds(user)
          : [];
        const nextAdminOrgs = currentAdminOrgs.filter(id => id !== orgFilter);
        const nextOrgIds = (user.orgMemberIds && typeof user.orgMemberIds === 'object') ? { ...user.orgMemberIds } : {};
        delete nextOrgIds[orgFilter];
        const nextOrgPositions = (user.orgPositions && typeof user.orgPositions === 'object') ? { ...user.orgPositions } : {};
        delete nextOrgPositions[orgFilter];
        const updatedUser = {
          ...user,
          orgAccess: nextAccess,
          adminOrgs: nextAdminOrgs,
          isAdmin: nextAdminOrgs.length > 0,
          orgMemberIds: nextOrgIds,
          orgPositions: nextOrgPositions,
          accountUpdatedAt: Date.now()
        };
        await saveAccountsRegistryDirect(window.appState, updatedUser);
        if (typeof window.showToast === 'function') window.showToast(`นำ "${user.nickname}" ออกจาก ${targetOrg.name} เรียบร้อยแล้ว`, 'info');
        if (typeof window.renderAdminOrganizationsCard === 'function') window.renderAdminOrganizationsCard();
        renderAdminAccountsManager(true);
      }
      return;
    }

    const msg = `ยืนยันการลบบัญชี "${user.nickname} (${user.firstName} ${user.lastName})" ออกจากระบบทุกองค์กรถาวรหรือไม่?`;
    let confirmed = false;
    if (typeof window.showConfirmDialog === 'function') {
      confirmed = await window.showConfirmDialog({
        title: 'ยืนยันการลบบัญชีผู้ใช้ถาวร',
        message: msg,
        confirmText: 'ลบบัญชีถาวร',
        type: 'danger'
      });
    } else {
      confirmed = window.confirm(msg);
    }
    if (!confirmed) return;

    const res = await emitAccountAction('admin:deleteAccount', { userId });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') window.showToast(`ลบบัญชี "${user.nickname}" เรียบร้อยแล้ว`, 'info');
      renderAdminAccountsManager(true);
    }
  }

  // --- Member Profile KKU Account Linking ---
  function renderUserProfileKkuLinkCard(user) {
    if (!user) return;
    const pill = document.getElementById('profileKkuStatusPill');
    const sub = document.getElementById('profileKkuLinkSub');
    const linkedInfo = document.getElementById('profileKkuLinkedInfo');
    const emailDisp = document.getElementById('profileKkuEmailDisplay');
    const linkBtn = document.getElementById('btnProfileLinkKku');

    const em = String(user.email || '').trim().toLowerCase();
    const isKkuLinked = Boolean(em && (em.endsWith('@kkumail.com') || em.endsWith('@kku.ac.th')));

    if (isKkuLinked) {
      if (pill) {
        pill.textContent = 'เชื่อมต่อแล้ว';
        pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0';
      }
      if (sub) sub.textContent = 'สามารถใช้ปุ่ม KKU Account เพื่อเข้าสู่ระบบบัญชีนี้ได้ทันที';
      if (emailDisp) emailDisp.textContent = em;
      if (linkedInfo) linkedInfo.classList.remove('hidden');
      if (linkBtn) linkBtn.classList.add('hidden');
    } else {
      if (pill) {
        pill.textContent = 'ยังไม่เชื่อมต่อ';
        pill.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-muted text-muted-foreground shrink-0';
      }
      if (sub) sub.textContent = 'ผูกบัญชี @kkumail.com เพื่อล็อกอินครั้งถัดไปได้ในคลิกเดียว';
      if (linkedInfo) linkedInfo.classList.add('hidden');
      if (linkBtn) linkBtn.classList.remove('hidden');
    }
  }

  async function startLinkKkuFromProfile() {
    const userId = window.currentUserId;
    if (!userId) {
      if (typeof window.showToast === 'function') window.showToast('ไม่พบข้อมูลผู้ใช้งานปัจจุบัน', 'error');
      return;
    }

    let client = window.comsanSupabaseClient || (window.supabaseSocketAdapter && window.supabaseSocketAdapter.supabase);
    if (!client && window.COMSAN_SUPABASE_CONFIG && window.supabase && typeof window.supabase.createClient === 'function') {
      client = window.supabase.createClient(window.COMSAN_SUPABASE_CONFIG.url, window.COMSAN_SUPABASE_CONFIG.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      window.comsanSupabaseClient = client;
    }
    if (!client || !client.auth) {
      if (typeof window.showToast === 'function') window.showToast('ไม่สามารถเชื่อมต่อ Supabase Auth ได้ กรุณาลองใหม่อีกครั้ง', 'error');
      return;
    }

    try {
      localStorage.setItem('comsan_link_kku_user_id', userId);
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth?link_kku=1`,
          queryParams: {
            hd: 'kkumail.com',
            prompt: 'select_account'
          }
        }
      });
      if (error) throw error;
    } catch (err) {
      localStorage.removeItem('comsan_link_kku_user_id');
      if (typeof window.showToast === 'function') {
        window.showToast(`ไม่สามารถเชื่อมต่อ KKU Account ได้: ${err?.message || ''}`, 'error');
      }
    }
  }

  async function unlinkKkuFromProfile() {
    const userId = window.currentUserId;
    if (!userId) return;
    let confirmed = false;
    if (typeof window.showConfirmDialog === 'function') {
      confirmed = await window.showConfirmDialog({
        title: 'ยกเลิกการเชื่อมต่อ KKU Account',
        message: 'ต้องการยกเลิกการผูกบัญชี KKU Mail ออกจากบัญชีสมาชิกนี้หรือไม่?',
        confirmText: 'ยกเลิกการเชื่อมต่อ',
        type: 'danger'
      });
    } else {
      confirmed = window.confirm('ต้องการยกเลิกการผูกบัญชี KKU Mail ออกจากบัญชีสมาชิกนี้หรือไม่?');
    }
    if (!confirmed) return;

    const res = await emitAccountAction('account:unlinkKku', { userId });
    if (res && res.ok) {
      if (window.comsanSupabaseClient && window.comsanSupabaseClient.auth) {
        window.comsanSupabaseClient.auth.signOut().catch(() => {});
      }
      renderUserProfileKkuLinkCard(res.user);
      refreshSelfProfileConnectionRows(res.user);
      if (typeof window.renderAll === 'function') window.renderAll();
      if (typeof window.showToast === 'function') window.showToast('ยกเลิกการเชื่อมต่อ KKU Account เรียบร้อยแล้ว', 'info');
    }
  }

  // =========================================================================
  // SELF-SERVICE PROFILE AVATAR UPLOAD & CIRCULAR CROPPER
  // =========================================================================
  let _avatarCropImg = null;
  let _avatarCropZoom = 1;
  let _avatarCropPanX = 0;
  let _avatarCropPanY = 0;
  let _avatarDragging = false;
  let _avatarDragStartX = 0;
  let _avatarDragStartY = 0;
  let _avatarHasCustomUpload = false;

  function ensureProfileAvatarModalDom() {
    let modal = document.getElementById('profileAvatarEditorModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'profileAvatarEditorModal';
    modal.className = 'fixed inset-0 z-[98] hidden items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 select-none';
    modal.onclick = (e) => { if (e.target === modal) closeProfileAvatarEditorModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-sm bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-base text-foreground flex items-center gap-2">
              <i data-lucide="camera" class="w-4 h-4 text-primary"></i>
              <span>เปลี่ยนรูปโปรไฟล์</span>
            </h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">ลากและซูมเพื่อปรับตำแหน่งรูปของคุณให้พอดี</p>
          </div>
          <button type="button" onclick="closeProfileAvatarEditorModal()"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Circular Interactive Crop Preview -->
        <div class="flex flex-col items-center gap-3">
          <div id="profileAvatarCropStage"
            class="relative w-52 h-52 rounded-full overflow-hidden border-2 border-primary/50 bg-muted/40 shadow-inner cursor-grab active:cursor-grabbing touch-none flex items-center justify-center">
            <canvas id="profileAvatarCropCanvas" width="260" height="260" class="w-full h-full block"></canvas>
          </div>

          <!-- Zoom Slider (visible once an image is picked) -->
          <div id="profileAvatarZoomWrap" class="hidden w-full flex items-center gap-2.5 px-1">
            <i data-lucide="zoom-out" class="w-4 h-4 text-muted-foreground shrink-0"></i>
            <input id="profileAvatarZoomRange" type="range" min="1" max="3" step="0.02" value="1"
              class="w-full accent-indigo-600 cursor-pointer" />
            <i data-lucide="zoom-in" class="w-4 h-4 text-muted-foreground shrink-0"></i>
          </div>

          <input id="profileAvatarFileInput" type="file" accept="image/*" class="hidden" />

          <div class="w-full flex items-center gap-2">
            <button type="button" onclick="document.getElementById('profileAvatarFileInput')?.click()"
              class="flex-1 h-10 px-4 rounded-full border border-border bg-muted/50 hover:bg-muted text-foreground font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer">
              <i data-lucide="image-plus" class="w-4 h-4 text-primary"></i>
              <span>เลือกรูปภาพใหม่</span>
            </button>
            <button type="button" onclick="resetProfileAvatarToDefault()" title="รีเซ็ตกลับเป็นรูปเริ่มต้น"
              class="h-10 px-3.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold text-xs inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
              <span>รีเซ็ต</span>
            </button>
          </div>
        </div>

        <div class="pt-2 border-t border-border flex items-center justify-end gap-2">
          <button type="button" onclick="closeProfileAvatarEditorModal()"
            class="h-10 px-4 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition cursor-pointer">
            ยกเลิก
          </button>
          <button type="button" id="btnSaveProfileAvatar" onclick="saveProfileAvatarEdit()"
            class="h-10 px-5 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <i data-lucide="check" class="w-4 h-4"></i>
            <span>บันทึกรูปโปรไฟล์</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const fileInput = modal.querySelector('#profileAvatarFileInput');
    const zoomRange = modal.querySelector('#profileAvatarZoomRange');
    const stage = modal.querySelector('#profileAvatarCropStage');

    if (fileInput) {
      fileInput.addEventListener('change', (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
          if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกไฟล์รูปภาพเท่านั้น', 'warning');
          return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            _avatarCropImg = img;
            _avatarCropZoom = 1;
            _avatarCropPanX = 0;
            _avatarCropPanY = 0;
            _avatarHasCustomUpload = true;
            if (zoomRange) zoomRange.value = '1';
            const zw = document.getElementById('profileAvatarZoomWrap');
            if (zw) zw.classList.remove('hidden');
            drawProfileAvatarCropCanvas();
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
        fileInput.value = '';
      });
    }

    if (zoomRange) {
      zoomRange.addEventListener('input', () => {
        _avatarCropZoom = parseFloat(zoomRange.value) || 1;
        clampAvatarPan();
        drawProfileAvatarCropCanvas();
      });
    }

    if (stage) {
      stage.addEventListener('pointerdown', (e) => {
        if (!_avatarCropImg || !_avatarHasCustomUpload) return;
        _avatarDragging = true;
        _avatarDragStartX = e.clientX - _avatarCropPanX;
        _avatarDragStartY = e.clientY - _avatarCropPanY;
        try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      });
      stage.addEventListener('pointermove', (e) => {
        if (!_avatarDragging || !_avatarCropImg) return;
        _avatarCropPanX = e.clientX - _avatarDragStartX;
        _avatarCropPanY = e.clientY - _avatarDragStartY;
        clampAvatarPan();
        drawProfileAvatarCropCanvas();
      });
      const endDrag = (e) => {
        _avatarDragging = false;
        if (e && e.pointerId !== undefined) {
          try { stage.releasePointerCapture(e.pointerId); } catch (err) {}
        }
      };
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);
    }

    return modal;
  }

  function clampAvatarPan() {
    if (!_avatarCropImg) return;
    const canvasSize = 260;
    const iw = _avatarCropImg.naturalWidth || _avatarCropImg.width || 1;
    const ih = _avatarCropImg.naturalHeight || _avatarCropImg.height || 1;
    const baseScale = Math.max(canvasSize / iw, canvasSize / ih);
    const drawW = iw * baseScale * _avatarCropZoom;
    const drawH = ih * baseScale * _avatarCropZoom;
    const maxPanX = Math.max(0, (drawW - canvasSize) / 2);
    const maxPanY = Math.max(0, (drawH - canvasSize) / 2);
    _avatarCropPanX = Math.max(-maxPanX, Math.min(maxPanX, _avatarCropPanX));
    _avatarCropPanY = Math.max(-maxPanY, Math.min(maxPanY, _avatarCropPanY));
  }

  function drawProfileAvatarCropCanvas(targetCanvas = null, size = 260) {
    const canvas = targetCanvas || document.getElementById('profileAvatarCropCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    if (!_avatarCropImg) return;
    const iw = _avatarCropImg.naturalWidth || _avatarCropImg.width || 1;
    const ih = _avatarCropImg.naturalHeight || _avatarCropImg.height || 1;
    const baseScale = Math.max(size / iw, size / ih);
    const scaleRatio = size / 260;
    const drawW = iw * baseScale * _avatarCropZoom;
    const drawH = ih * baseScale * _avatarCropZoom;
    const dx = (size - drawW) / 2 + _avatarCropPanX * scaleRatio;
    const dy = (size - drawH) / 2 + _avatarCropPanY * scaleRatio;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(_avatarCropImg, dx, dy, drawW, drawH);
  }

  function openProfileAvatarEditorModal() {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const me = (window.appState?.users || []).find(u => u && u.id === uid);
    if (!me) {
      if (typeof window.showToast === 'function') window.showToast('ไม่พบข้อมูลบัญชีผู้ใช้งาน', 'warning');
      return;
    }

    const modal = ensureProfileAvatarModalDom();
    _avatarCropImg = null;
    _avatarCropZoom = 1;
    _avatarCropPanX = 0;
    _avatarCropPanY = 0;
    _avatarHasCustomUpload = false;

    const zoomWrap = document.getElementById('profileAvatarZoomWrap');
    const zoomRange = document.getElementById('profileAvatarZoomRange');
    if (zoomWrap) zoomWrap.classList.add('hidden');
    if (zoomRange) zoomRange.value = '1';

    // Load current avatar into canvas preview
    const curUrl = (typeof window.getUserAvatarUrl === 'function') ? window.getUserAvatarUrl(me) : (me.avatarUrl || '');
    const canvas = document.getElementById('profileAvatarCropCanvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 260, 260);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 260, 260);
    }
    if (curUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        _avatarCropImg = img;
        drawProfileAvatarCropCanvas();
      };
      img.src = curUrl;
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  function closeProfileAvatarEditorModal() {
    const modal = document.getElementById('profileAvatarEditorModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  async function persistUserAvatarUrl(newAvatarUrl) {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    if (!uid) return;
    const res = await emitAccountAction('user:updateAvatar', { userId: uid, avatarUrl: newAvatarUrl });
    if (res && res.ok) {
      await saveAccountsRegistryDirect(window.appState, res.user);
      // Force update DOM avatar immediately
      const avEl = document.getElementById('userAvatarText');
      if (avEl && typeof window.updateAvatarElement === 'function') {
        window.updateAvatarElement(avEl, res.user);
      }
      const editAvEl = document.getElementById('selfEditAvatarPreview');
      if (editAvEl && typeof window.updateAvatarElement === 'function') {
        window.updateAvatarElement(editAvEl, res.user);
      }
      const sidebarAvEl = document.getElementById('sidebarAvatarContainer');
      if (sidebarAvEl && typeof window.updateAvatarElement === 'function') {
        window.updateAvatarElement(sidebarAvEl, res.user);
      }
      if (typeof window.updateSidebarProfile === 'function') window.updateSidebarProfile();
      if (typeof window.renderAll === 'function') window.renderAll();
      if (typeof window.showToast === 'function') {
        window.showToast(newAvatarUrl ? 'อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว' : 'รีเซ็ตรูปโปรไฟล์เป็นค่าเริ่มต้นแล้ว', 'success');
      }
      closeProfileAvatarEditorModal();
    } else {
      if (typeof window.showToast === 'function') window.showToast(res?.message || 'ไม่สามารถบันทึกรูปโปรไฟล์ได้', 'error');
    }
  }

  async function saveProfileAvatarEdit() {
    if (!_avatarHasCustomUpload || !_avatarCropImg) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกรูปภาพใหม่ก่อนบันทึก', 'info');
      return;
    }
    const btn = document.getElementById('btnSaveProfileAvatar');
    if (btn) btn.disabled = true;
    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = 240;
      outCanvas.height = 240;
      drawProfileAvatarCropCanvas(outCanvas, 240);
      let finalUrl = outCanvas.toDataURL('image/jpeg', 0.78);
      if (window.ComsanStorage && typeof window.ComsanStorage.uploadDataUrl === 'function') {
        const uid = window.currentUserId || localStorage.getItem('comsan_user_id') || 'user';
        finalUrl = await window.ComsanStorage.uploadDataUrl(finalUrl, 'avatars', `avatar_${uid}`);
      }
      await persistUserAvatarUrl(finalUrl);
    } catch (err) {
      console.error('saveProfileAvatarEdit error:', err);
      if (typeof window.showToast === 'function') window.showToast('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function resetProfileAvatarToDefault() {
    await persistUserAvatarUrl('');
  }

  // =========================================================================
  // SELF-SERVICE PROFILE DETAILS EDITOR MODAL
  // =========================================================================
  function ensureSelfProfileEditorModalDom() {
    let modal = document.getElementById('selfProfileEditorModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'selfProfileEditorModal';
    modal.className = 'fixed inset-0 z-[97] hidden items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 select-none';
    modal.onclick = (e) => { if (e.target === modal) closeSelfProfileEditorModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
              <i data-lucide="user-pen" class="w-5 h-5 text-primary"></i>
              <span>แก้ไขโปรไฟล์</span>
            </h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">อัปเดตข้อมูลส่วนตัวของคุณ (ซิงก์อัตโนมัติทุกองค์กร)</p>
          </div>
          <button type="button" onclick="closeSelfProfileEditorModal()" aria-label="ปิดหน้าต่าง"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Centered Interactive Profile Avatar with Camera Badge -->
        <div class="flex items-center gap-4 p-3.5 rounded-2xl bg-muted/35 border border-border/70">
          <div onclick="openProfileAvatarEditorModal()" role="button" tabindex="0" title="แตะเพื่อเปลี่ยนรูปโปรไฟล์"
            onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProfileAvatarEditorModal();}"
            class="relative group cursor-pointer shrink-0 select-none">
            <div id="selfEditAvatarPreview"
              class="w-16 h-16 rounded-full overflow-hidden ring-2 ring-primary/60 bg-primary/10 text-primary font-bold text-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-[1.03]">
              U
            </div>
            <div class="absolute inset-0 rounded-full bg-slate-950/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white pointer-events-none">
              <i data-lucide="camera" class="w-4 h-4"></i>
            </div>
            <span class="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-primary text-primary-foreground ring-2 ring-card shadow-md flex items-center justify-center transition-transform group-hover:scale-110">
              <i data-lucide="camera" class="w-3 h-3"></i>
            </span>
          </div>
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span id="selfEditMemberIdBadge" class="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-mono text-[10.5px] font-bold">-</span>
            </div>
            <p id="selfEditEmailDisplay" class="text-xs font-mono text-foreground/85 truncate">-</p>
            <p class="text-[11px] text-muted-foreground">แตะที่รูปโปรไฟล์เพื่อเปลี่ยนรูปภาพ</p>
          </div>
        </div>

        <!-- Editable Form Fields -->
        <form id="selfProfileEditorForm" onsubmit="saveSelfProfileEdit(event)" class="space-y-3.5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div class="space-y-1 min-w-0">
              <label for="selfEditFirstName" class="block text-xs font-semibold text-muted-foreground pl-1">ชื่อจริง *</label>
              <input id="selfEditFirstName" type="text" required placeholder="ชื่อจริง"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
            </div>
            <div class="space-y-1 min-w-0">
              <label for="selfEditLastName" class="block text-xs font-semibold text-muted-foreground pl-1">นามสกุล</label>
              <input id="selfEditLastName" type="text" placeholder="นามสกุล"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div class="space-y-1 min-w-0">
              <label for="selfEditNickname" class="block text-xs font-semibold text-muted-foreground pl-1">ชื่อเล่น *</label>
              <input id="selfEditNickname" type="text" required placeholder="ชื่อเล่น"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
            </div>
            <div class="space-y-1 min-w-0">
              <label for="selfEditStudentId" class="block text-xs font-semibold text-muted-foreground pl-1">รหัสนักศึกษา</label>
              <input id="selfEditStudentId" type="text" placeholder="เช่น 683380137-8"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
            </div>
          </div>

          <div class="grid grid-cols-12 gap-3.5">
            <div class="col-span-5 sm:col-span-4 space-y-1 min-w-0">
              <label for="selfEditYear" class="block text-xs font-semibold text-muted-foreground pl-1">ชั้นปี</label>
              <select id="selfEditYear"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35 cursor-pointer">
                <option value="1">ปี 1</option>
                <option value="2">ปี 2</option>
                <option value="3">ปี 3</option>
                <option value="4">ปี 4</option>
                <option value="อื่นๆ">อื่นๆ</option>
              </select>
            </div>
            <div class="col-span-7 sm:col-span-8 space-y-1 min-w-0">
              <label for="selfEditMajor" class="block text-xs font-semibold text-muted-foreground pl-1">สาขาวิชา</label>
              <input id="selfEditMajor" type="text" placeholder="เช่น CS, IT, AI, GIS, CySec"
                class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
            </div>
          </div>

          <div class="space-y-1">
            <label for="selfEditPosition" class="block text-xs font-semibold text-muted-foreground pl-1">ตำแหน่ง / ฝ่าย</label>
            <input id="selfEditPosition" type="text" placeholder="เช่น สมาชิกชมรม, ฝ่ายกิจกรรม"
              class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
          </div>

          <div class="space-y-1 pt-1 border-t border-border/60">
            <label for="selfEditNewPassword" class="block text-xs font-semibold text-muted-foreground pl-1">
              เปลี่ยนรหัสผ่านใหม่ <span class="font-normal opacity-75">(เว้นว่างหากไม่ต้องการเปลี่ยน)</span>
            </label>
            <div class="relative flex items-center">
              <input id="selfEditNewPassword" type="password" autocomplete="new-password" placeholder="กรอกรหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)"
                class="w-full h-10 pl-3.5 pr-10 rounded-full border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/35" />
              <button type="button" onclick="toggleSelfProfilePassVis()" aria-label="แสดงหรือซ่อนรหัสผ่าน"
                class="absolute right-2.5 w-7 h-7 rounded-full hover:bg-muted text-muted-foreground flex items-center justify-center transition cursor-pointer">
                <i data-lucide="eye-off" id="selfEditPassEye" class="w-4 h-4"></i>
              </button>
            </div>
          </div>

          <!-- Account Connections: KKU Account & Student ID NFC -->
          <div class="space-y-2.5 pt-2 border-t border-border/60">
            <div class="text-xs font-bold text-muted-foreground pl-1">การเชื่อมต่อบัญชี</div>

            <!-- KKU Mail Row -->
            <div class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-muted/35 border border-border/75">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-9 h-9 rounded-full bg-[#A63A22]/15 border border-[#A63A22]/30 text-[#A63A22] dark:text-amber-300 flex items-center justify-center shrink-0">
                  <i data-lucide="graduation-cap" class="w-4 h-4"></i>
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-bold text-foreground truncate">KKU Mail</span>
                    <span id="selfEditKkuStatusBadge" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground whitespace-nowrap shrink-0">ยังไม่เชื่อม</span>
                  </div>
                  <p id="selfEditKkuSubText" class="text-[11px] text-muted-foreground truncate mt-0.5">ผูกบัญชี @kkumail.com เพื่อล็อกอิน</p>
                </div>
              </div>
              <button type="button" id="btnSelfEditKkuAction" onclick="startLinkKkuFromProfile()"
                class="h-9 px-3.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer">
                <span>เชื่อมต่อ</span>
              </button>
            </div>

            <!-- NFC Student Card Row -->
            <div class="flex items-center justify-between gap-3 p-3 rounded-2xl bg-muted/35 border border-border/75">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-9 h-9 rounded-full bg-primary/15 border border-primary/25 text-primary flex items-center justify-center shrink-0">
                  <i data-lucide="radio" class="w-4 h-4"></i>
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-bold text-foreground truncate">บัตรนักศึกษา (NFC)</span>
                    <span id="selfEditNfcStatusBadge" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground whitespace-nowrap shrink-0">ยังไม่เชื่อม</span>
                  </div>
                  <p id="selfEditNfcSubText" class="text-[11px] text-muted-foreground truncate mt-0.5">แตะบัตรนักศึกษาเพื่อผูกกับโปรไฟล์</p>
                </div>
              </div>
              <button type="button" id="btnSelfEditNfcAction" onclick="if(typeof openNfcLinkModal==='function') openNfcLinkModal()"
                class="h-9 px-3.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer">
                <span>เชื่อมบัตร</span>
              </button>
            </div>
          </div>

          <div class="pt-3 flex items-center justify-end gap-2">
            <button type="button" onclick="closeSelfProfileEditorModal()"
              class="h-10 px-4 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition cursor-pointer">
              ยกเลิก
            </button>
            <button type="submit" id="btnSaveSelfProfile"
              class="h-10 px-5 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <i data-lucide="check" class="w-4 h-4"></i>
              <span>บันทึกการเปลี่ยนแปลง</span>
            </button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);
    return modal;
  }

  function refreshSelfProfileConnectionRows(userObj) {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const me = userObj || (window.appState?.users || []).find(u => u && u.id === uid);
    if (!me) return;

    // 1. KKU Mail status
    const kkuBadge = document.getElementById('selfEditKkuStatusBadge');
    const kkuSub = document.getElementById('selfEditKkuSubText');
    const kkuBtn = document.getElementById('btnSelfEditKkuAction');
    const em = String(me.email || '').trim().toLowerCase();
    const isKkuLinked = Boolean(em && (em.endsWith('@kkumail.com') || em.endsWith('@kku.ac.th')));
    if (kkuBadge) {
      kkuBadge.textContent = isKkuLinked ? 'เชื่อมแล้ว' : 'ยังไม่เชื่อม';
      kkuBadge.className = isKkuLinked
        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 whitespace-nowrap shrink-0'
        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground whitespace-nowrap shrink-0';
    }
    if (kkuSub) {
      kkuSub.textContent = isKkuLinked ? em : 'ผูกบัญชี @kkumail.com เพื่อล็อกอิน';
      kkuSub.classList.toggle('font-mono', isKkuLinked);
    }
    if (kkuBtn) {
      if (isKkuLinked) {
        kkuBtn.innerHTML = '<span>ยกเลิก</span>';
        kkuBtn.onclick = () => unlinkKkuFromProfile();
        kkuBtn.className = 'h-9 px-3.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer';
      } else {
        kkuBtn.innerHTML = '<span>เชื่อมต่อ</span>';
        kkuBtn.onclick = () => startLinkKkuFromProfile();
        kkuBtn.className = 'h-9 px-3.5 rounded-full gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 inline-flex items-center justify-center whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer';
      }
    }

    // 2. NFC Card status
    const nfcBadge = document.getElementById('selfEditNfcStatusBadge');
    const nfcSub = document.getElementById('selfEditNfcSubText');
    const nfcBtn = document.getElementById('btnSelfEditNfcAction');
    const nfcUid = String(me.nfcUid || '').trim();
    const hasNfc = Boolean(nfcUid);
    if (nfcBadge) {
      nfcBadge.textContent = hasNfc ? 'เชื่อมแล้ว' : 'ยังไม่เชื่อม';
      nfcBadge.className = hasNfc
        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 whitespace-nowrap shrink-0'
        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground whitespace-nowrap shrink-0';
    }
    if (nfcSub) {
      nfcSub.textContent = hasNfc ? `UID: ${nfcUid}` : 'แตะบัตรนักศึกษาเพื่อผูกกับโปรไฟล์';
      nfcSub.classList.toggle('font-mono', hasNfc);
    }
    if (nfcBtn) {
      nfcBtn.innerHTML = hasNfc ? '<span>จัดการ</span>' : '<span>เชื่อมบัตร</span>';
      nfcBtn.className = hasNfc
        ? 'h-9 px-3.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer'
        : 'h-9 px-3.5 rounded-full gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 inline-flex items-center justify-center whitespace-nowrap shrink-0 transition active:scale-95 cursor-pointer';
    }
  }

  function openSelfProfileEditorModal() {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const me = (window.appState?.users || []).find(u => u && u.id === uid);
    if (!me) {
      if (typeof window.showToast === 'function') window.showToast('ไม่พบข้อมูลบัญชีผู้ใช้งาน', 'warning');
      return;
    }

    const modal = ensureSelfProfileEditorModalDom();
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v != null ? String(v) : ''; };

    setVal('selfEditFirstName', me.firstName || '');
    setVal('selfEditLastName', me.lastName || '');
    setVal('selfEditNickname', me.nickname || '');
    setVal('selfEditStudentId', me.studentId || '');
    setVal('selfEditMajor', me.major || '');
    setVal('selfEditPosition', (typeof window.getMemberPosition === 'function') ? window.getMemberPosition(me) : (me.position || ''));
    setVal('selfEditNewPassword', '');

    const yearEl = document.getElementById('selfEditYear');
    if (yearEl) {
      const yr = String(me.year || '1');
      const hasOpt = Array.from(yearEl.options).some(o => o.value === yr);
      yearEl.value = hasOpt ? yr : 'อื่นๆ';
      yearEl.dispatchEvent(new Event('change', { bubbles: false }));
    }

    const idBadge = document.getElementById('selfEditMemberIdBadge');
    const emailDisp = document.getElementById('selfEditEmailDisplay');
    const avPreview = document.getElementById('selfEditAvatarPreview');
    if (idBadge) idBadge.textContent = (typeof window.getMemberDisplayId === 'function') ? window.getMemberDisplayId(me) : (me.id || '-');
    if (emailDisp) emailDisp.textContent = me.email || 'ยังไม่ได้ผูกอีเมล';
    if (avPreview && typeof window.updateAvatarElement === 'function') {
      window.updateAvatarElement(avPreview, me);
    }

    const passInput = document.getElementById('selfEditNewPassword');
    if (passInput) passInput.type = 'password';

    refreshSelfProfileConnectionRows(me);

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) {
      try { window.lucide.createIcons({ nodes: [modal] }); } catch (e) { window.lucide.createIcons(); }
    }
  }

  function closeSelfProfileEditorModal() {
    const modal = document.getElementById('selfProfileEditorModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  function toggleSelfProfilePassVis() {
    const input = document.getElementById('selfEditNewPassword');
    const eye = document.getElementById('selfEditPassEye');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    if (eye) {
      eye.setAttribute('data-lucide', show ? 'eye' : 'eye-off');
      if (window.lucide && window.lucide.createIcons) {
        try { window.lucide.createIcons({ nodes: [eye.parentElement] }); } catch (e) {}
      }
    }
  }

  async function saveSelfProfileEdit(event) {
    if (event) event.preventDefault();
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id');
    if (!uid) return;

    const btn = document.getElementById('btnSaveSelfProfile');
    if (btn) btn.disabled = true;

    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';
    const payload = {
      userId: uid,
      orgId: activeOrgId,
      firstName: (document.getElementById('selfEditFirstName')?.value || '').trim(),
      lastName: (document.getElementById('selfEditLastName')?.value || '').trim(),
      nickname: (document.getElementById('selfEditNickname')?.value || '').trim(),
      studentId: (document.getElementById('selfEditStudentId')?.value || '').trim(),
      year: (document.getElementById('selfEditYear')?.value || '').trim(),
      major: (document.getElementById('selfEditMajor')?.value || '').trim(),
      position: (document.getElementById('selfEditPosition')?.value || '').trim(),
      newPassword: (document.getElementById('selfEditNewPassword')?.value || '').trim()
    };

    try {
      const res = await emitAccountAction('user:updateSelfProfile', payload);
      if (res && res.ok) {
        await saveAccountsRegistryDirect(window.appState, res.user);
        if (typeof window.renderAll === 'function') window.renderAll();
        if (typeof window.showToast === 'function') {
          window.showToast('บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว', 'success');
        }
        closeSelfProfileEditorModal();
      } else {
        if (typeof window.showToast === 'function') {
          window.showToast(res?.message || 'ไม่สามารถบันทึกข้อมูลโปรไฟล์ได้', 'error');
        }
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // --- Expose Globals ---
  window.openSelfProfileEditorModal = openSelfProfileEditorModal;
  window.closeSelfProfileEditorModal = closeSelfProfileEditorModal;
  window.refreshSelfProfileConnectionRows = refreshSelfProfileConnectionRows;
  window.toggleSelfProfilePassVis = toggleSelfProfilePassVis;
  window.saveSelfProfileEdit = saveSelfProfileEdit;
  window.openProfileAvatarEditorModal = openProfileAvatarEditorModal;
  window.closeProfileAvatarEditorModal = closeProfileAvatarEditorModal;
  window.saveProfileAvatarEdit = saveProfileAvatarEdit;
  window.resetProfileAvatarToDefault = resetProfileAvatarToDefault;
  window.renderAdminAccountsManager = renderAdminAccountsManager;
  window.syncAccountsRegistryDirect = syncAccountsRegistryDirect;
  window.saveAccountsRegistryDirect = saveAccountsRegistryDirect;
  window.setAdminAccountFilter = setAdminAccountFilter;
  window.setAdminAccountOrgFilter = setAdminAccountOrgFilter;
  window.renderUserProfileKkuLinkCard = renderUserProfileKkuLinkCard;
  window.startLinkKkuFromProfile = startLinkKkuFromProfile;
  window.unlinkKkuFromProfile = unlinkKkuFromProfile;

  document.addEventListener('DOMContentLoaded', () => {
    // Only fetch directly if SupabaseSocketAdapter hasn't already synced initial state
    setTimeout(() => {
      if (!window.supabaseSocketAdapter || !window.supabaseSocketAdapter.lastAccountsRegistryMs) {
        syncAccountsRegistryDirect(true);
      }
    }, 1500);
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('kku_linked') === '1') {
        setTimeout(() => {
          if (typeof window.showToast === 'function') window.showToast('เชื่อมต่อบัญชี KKU Account (@kkumail.com) สำเร็จ!', 'success');
          if (typeof window.renderAll === 'function') window.renderAll();
        }, 500);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (params.get('kku_error')) {
        const msg = params.get('kku_error');
        setTimeout(() => {
          if (typeof window.showToast === 'function') window.showToast(msg, 'error');
        }, 500);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (e) {}
  });
  window.handleAdminAccountSearch = handleAdminAccountSearch;
  window.approvePendingAccount = approvePendingAccount;
  window.rejectPendingAccount = rejectPendingAccount;
  window.deletePendingAccount = deletePendingAccount;
  window.openEditAccountModal = openEditAccountModal;
  window.closeEditAccountModal = closeEditAccountModal;
  window.saveEditAccountModal = saveEditAccountModal;
  window.toggleUserAdminRole = toggleUserAdminRole;
  window.toggleUserSuspendStatus = toggleUserSuspendStatus;
  window.deleteUserAccount = deleteUserAccount;
})();
