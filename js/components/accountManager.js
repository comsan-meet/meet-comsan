/**
 * COMSAN Meeting System - Admin Account Management Controller
 * Replaces legacy Excel member import with full self-registration approval & account lifecycle management
 */

(function () {
  'use strict';

  window.adminAccountFilterMode = window.adminAccountFilterMode || 'ALL';
  window.adminAccountOrgFilter = window.adminAccountOrgFilter || 'ALL';
  window.adminAccountSearchQuery = window.adminAccountSearchQuery || '';
  let _cachedLegacyComsanUsers = null;

  function renderOrgAccessBadges(user) {
    if (!window.OrgManager) return '';
    const orgs = window.OrgManager.getOrganizations();
    if (user && user.isAdmin) {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">ทุกองค์กร (${orgs.length})</span>`;
    }
    const ids = window.OrgManager.getUserOrgIds(user);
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
          (Array.isArray(u.orgAccess) && u.orgAccess.length > 0) ||
          Number(u.accountUpdatedAt || 0) > 0
        );
        if (!isManaged) return;
        const prev = accMap.get(String(u.id));
        if (!prev || Number(u.accountUpdatedAt || 0) >= Number(prev.accountUpdatedAt || 0)) {
          accMap.set(String(u.id), { ...(prev || {}), ...u });
        }
      });
      if (extraUpdatedUser && extraUpdatedUser.id && !deletedSet.has(String(extraUpdatedUser.id))) {
        const prev = accMap.get(String(extraUpdatedUser.id));
        accMap.set(String(extraUpdatedUser.id), { ...(prev || {}), ...extraUpdatedUser });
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

      const payload = {
        id: 'accounts_registry',
        state: regState,
        updated_at: new Date().toISOString()
      };
      await fetch(`${cfg.url}/rest/v1/${cfg.tableName || 'comsan_meeting_state'}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(payload)
      });
      if (window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.applyAccountsRegistryToState === 'function') {
        window.supabaseSocketAdapter.applyAccountsRegistryToState(regState);
      }
    } catch (e) {
      console.warn('saveAccountsRegistryDirect warning:', e);
    }
  }

  let _lastDirectFetchAt = 0;
  async function syncAccountsRegistryDirect(force = false) {
    const now = Date.now();
    if (!force && now - _lastDirectFetchAt < 4000) return;
    _lastDirectFetchAt = now;
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey || !window.appState) return;
    try {
      const resp = await fetch(
        `${cfg.url}/rest/v1/${cfg.tableName || 'comsan_meeting_state'}?id=eq.accounts_registry&select=state,updated_at`,
        { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}` } }
      );
      if (!resp.ok) return;
      const rows = await resp.json();
      const reg = rows && rows[0] && rows[0].state;
      if (!reg || typeof reg !== 'object') return;
      window._globalAccountsRegistry = reg;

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
    if (!skipDirectSync) {
      syncAccountsRegistryDirect(false);
    }

    const users = getGlobalAccountUsersList();
    const allPending = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
    const pendingWaiting = allPending.filter(p => p && p.accountStatus === 'PENDING');
    const pendingRejected = allPending.filter(p => p && p.accountStatus === 'REJECTED');

    const approvedCount = users.filter(u => u && u.accountStatus !== 'SUSPENDED').length;
    const suspendedCount = users.filter(u => u && u.accountStatus === 'SUSPENDED').length;
    const adminCount = users.filter(u => u && u.isAdmin).length;
    const kkuCount = users.filter(u => u && u.authProvider === 'kku').length;

    // 1. Update KPI Stat Counters
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setText('accStatPending', pendingWaiting.length);
    setText('accStatApproved', approvedCount);
    setText('accStatKku', kkuCount);
    setText('accStatAdmin', adminCount);
    setText('totalImportedUsers', users.length);

    const pendingPillBadge = document.getElementById('accTabPendingCount');
    if (pendingPillBadge) {
      pendingPillBadge.textContent = String(pendingWaiting.length);
      pendingPillBadge.classList.toggle('hidden', pendingWaiting.length === 0);
    }

    // 2. Update Filter Tab Button Styling
    const mode = window.adminAccountFilterMode || 'ALL';
    ['ALL', 'PENDING', 'APPROVED', 'KKU', 'ADMIN', 'SUSPENDED'].forEach(m => {
      const btn = document.getElementById(`accFilterBtn_${m}`);
      if (!btn) return;
      const isActive = m === mode;
      btn.className = isActive
        ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground shadow-xs transition cursor-pointer flex items-center gap-1.5'
        : 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer flex items-center gap-1.5';
    });

    // 2b. Render Organization Filter Bar inside /members
    const orgFilterBar = document.getElementById('adminAccountsOrgFilterBar');
    const orgFilter = window.adminAccountOrgFilter || 'ALL';
    if (orgFilterBar && window.OrgManager) {
      const orgs = window.OrgManager.getOrganizations();
      orgFilterBar.innerHTML = [
        `<button type="button" onclick="setAdminAccountOrgFilter('ALL')" class="px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${orgFilter === 'ALL' ? 'bg-foreground text-background shadow-xs' : 'bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground'}">ทุกองค์กร</button>`,
        ...orgs.map(org => {
          const active = orgFilter === org.id;
          const color = org.color || '#4f46e5';
          return `<button type="button" onclick="setAdminAccountOrgFilter('${esc(org.id)}')" class="px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1.5 border ${active ? 'text-white shadow-xs border-transparent' : 'bg-card hover:bg-muted text-foreground border-border'}" style="${active ? `background-color:${esc(color)};` : ''}"><span class="w-2 h-2 rounded-full ${active ? 'bg-white' : ''}" style="${active ? '' : `background-color:${esc(color)};`}"></span><span>${esc(org.name)}</span></button>`;
        })
      ].join('');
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
        if (filteredPending.length === 0 && (mode !== 'PENDING' || filteredRejected.length === 0)) {
          pendingListEl.innerHTML = `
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

          pendingListEl.innerHTML = pendingHtml + rejectedHtml;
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
      const filteredUsers = users.filter(u => {
        if (!u) return false;
        if (mode === 'APPROVED' && u.accountStatus === 'SUSPENDED') return false;
        if (mode === 'SUSPENDED' && u.accountStatus !== 'SUSPENDED') return false;
        if (mode === 'ADMIN' && !u.isAdmin) return false;
        if (mode === 'KKU' && u.authProvider !== 'kku') return false;
        if (orgFilter !== 'ALL' && window.OrgManager && !window.OrgManager.userHasOrgAccess(u, orgFilter)) return false;
        return matchesSearch(u, q);
      });

      const countEl = document.getElementById('adminAccountsFilteredCount');
      if (countEl) countEl.textContent = `${filteredUsers.length} บัญชี`;

      if (filteredUsers.length === 0) {
        rosterEl.innerHTML = `
          <div class="text-center py-10 px-4 rounded-2xl bg-muted/20 border border-dashed border-border">
            <p class="text-xs font-semibold text-muted-foreground">ไม่พบบัญชีผู้ใช้ที่ตรงกับเงื่อนไข</p>
          </div>`;
      } else {
        rosterEl.innerHTML = filteredUsers.map(u => {
          const isSuspended = u.accountStatus === 'SUSPENDED';
          return `
            <div class="p-3 sm:p-3.5 rounded-2xl ${isSuspended ? 'bg-rose-500/[0.04] border-rose-500/25 opacity-85' : 'bg-muted/25 border-border hover:border-primary/30'} border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
              <div class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer" onclick="openMemberProfilePopup('${esc(u.id)}')" title="คลิกดูรายละเอียด ${esc(u.nickname)}">
                ${renderAccountAvatar(u, 'w-10 h-10')}
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-xs sm:text-sm font-bold text-foreground truncate hover:underline">${esc(u.nickname)} <span class="font-normal text-muted-foreground">(${esc(u.firstName)} ${esc(u.lastName)})</span></span>
                    <span class="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold">${esc(u.id)}</span>
                    ${renderProviderBadge(u.authProvider)}
                    ${u.isAdmin ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30"><i data-lucide="shield" class="w-2.5 h-2.5"></i> ADMIN</span>` : ''}
                    ${isSuspended ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">ถูกระงับ</span>` : ''}
                  </div>
                  <p class="text-[11px] text-muted-foreground truncate">
                    ${u.email ? `<span class="font-mono text-foreground/80">${esc(u.email)}</span> • ` : ''}${u.studentId ? `รหัส ${esc(u.studentId)} • ` : ''}${esc(u.position || 'สมาชิกชมรม')} • ${esc(u.major || '-')} ${u.year ? `ปี ${esc(u.year)}` : ''}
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
                <button type="button" onclick="toggleUserAdminRole('${esc(u.id)}')" title="${u.isAdmin ? 'ถอดสิทธิ์ Admin' : 'แต่งตั้งเป็น Admin'}"
                  class="p-1.5 rounded-xl border ${u.isAdmin ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400' : 'border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground'} transition cursor-pointer">
                  <i data-lucide="shield" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" onclick="toggleUserSuspendStatus('${esc(u.id)}')" title="${isSuspended ? 'เปิดใช้งานบัญชีอีกครั้ง' : 'ระงับการใช้งานชั่วคราว'}"
                  class="p-1.5 rounded-xl border ${isSuspended ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600' : 'border-border bg-card hover:bg-amber-500/10 text-muted-foreground hover:text-amber-600'} transition cursor-pointer">
                  <i data-lucide="${isSuspended ? 'check-circle-2' : 'ban'}" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" onclick="deleteUserAccount('${esc(u.id)}')" title="ลบบัญชีผู้ใช้ถาวร"
                  class="p-1.5 rounded-xl border border-border bg-card hover:bg-rose-500/10 hover:border-rose-500/30 text-muted-foreground hover:text-rose-600 transition cursor-pointer">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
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
    const user = getGlobalAccountUsersList().find(u => u && u.id === userId);
    if (!user) return;

    const modal = document.getElementById('adminEditAccountModal');
    if (!modal) return;

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setVal('editAccUserId', user.id);
    setVal('editAccEmail', user.email || '');
    setVal('editAccFirstName', user.firstName || '');
    setVal('editAccLastName', user.lastName || '');
    setVal('editAccNickname', user.nickname || '');
    setVal('editAccStudentId', user.studentId || '');
    setVal('editAccYear', user.year || '1');
    setVal('editAccMajor', user.major || '');
    setVal('editAccPosition', user.position || 'สมาชิกชมรม');
    setVal('editAccNewPassword', '');
    setVal('editAccStatus', user.accountStatus || 'APPROVED');

    const adminCb = document.getElementById('editAccIsAdmin');
    if (adminCb) adminCb.checked = Boolean(user.isAdmin);

    // Populate Organization Access Checkboxes
    const orgBox = document.getElementById('editAccOrgAccessBox');
    if (orgBox && window.OrgManager) {
      const orgs = window.OrgManager.getOrganizations();
      const userOrgIds = new Set(window.OrgManager.getUserOrgIds(user));
      orgBox.innerHTML = orgs.map(org => {
        const checked = userOrgIds.has(org.id) ? 'checked' : '';
        const color = org.color || '#4f46e5';
        return `
          <label class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-background hover:border-primary/50 text-xs font-semibold text-foreground cursor-pointer select-none transition">
            <input type="checkbox" name="editAccOrgAccessItem" value="${esc(org.id)}" ${checked} class="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer" />
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${esc(color)}"></span>
            <span>${esc(org.name)}</span>
          </label>
        `;
      }).join('');
    }

    const codeLabel = document.getElementById('editAccCodeBadge');
    if (codeLabel) codeLabel.textContent = user.id;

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

    const selectedOrgs = Array.from(document.querySelectorAll('input[name="editAccOrgAccessItem"]:checked'))
      .map(el => String(el.value || '').trim())
      .filter(Boolean);
    if (selectedOrgs.length === 0) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกอย่างน้อย 1 องค์กรสำหรับบัญชีนี้', 'error');
      return;
    }

    const payload = {
      userId,
      email: document.getElementById('editAccEmail')?.value || '',
      firstName: document.getElementById('editAccFirstName')?.value || '',
      lastName: document.getElementById('editAccLastName')?.value || '',
      nickname: document.getElementById('editAccNickname')?.value || '',
      studentId: document.getElementById('editAccStudentId')?.value || '',
      year: document.getElementById('editAccYear')?.value || '',
      major: document.getElementById('editAccMajor')?.value || '',
      position: document.getElementById('editAccPosition')?.value || 'สมาชิกชมรม',
      accountStatus: document.getElementById('editAccStatus')?.value || 'APPROVED',
      isAdmin: Boolean(document.getElementById('editAccIsAdmin')?.checked),
      orgAccess: selectedOrgs
    };

    const newPass = (document.getElementById('editAccNewPassword')?.value || '').trim();
    if (newPass) payload.password = newPass;

    // If user is not currently in this org's local state.users (e.g., editing a Club-only member while viewing SMO), update directly in global accounts_registry!
    const existsInActiveOrg = (window.appState?.users || []).some(u => u && u.id === userId);
    if (!existsInActiveOrg) {
      const existingGlobal = getGlobalAccountUsersList().find(u => u && u.id === userId);
      if (existingGlobal) {
        const cleanEmail = String(payload.email || '').trim().toLowerCase();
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
          position: payload.position.trim() || 'สมาชิกชมรม',
          accountStatus: payload.accountStatus,
          isAdmin: payload.isAdmin,
          orgAccess: selectedOrgs,
          ...(payload.password ? { password: payload.password } : {}),
          accountUpdatedAt: Date.now()
        };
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
    const user = (window.appState?.users || []).find(u => u && u.id === userId);
    if (!user) return;
    const nextAdmin = !user.isAdmin;
    const res = await emitAccountAction('admin:toggleAdminRole', { userId, isAdmin: nextAdmin });
    if (res && res.ok) {
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextAdmin ? `แต่งตั้ง "${user.nickname}" เป็นผู้ดูแลระบบ (ADMIN) แล้ว` : `ถอดสิทธิ์ Admin ของ "${user.nickname}" แล้ว`,
          'success'
        );
      }
      renderAdminAccountsManager();
    }
  }

  async function toggleUserSuspendStatus(userId) {
    const user = (window.appState?.users || []).find(u => u && u.id === userId);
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
      renderAdminAccountsManager();
    }
  }

  async function deleteUserAccount(userId) {
    const user = (window.appState?.users || []).find(u => u && u.id === userId);
    if (!user) return;
    const msg = `ยืนยันการลบบัญชี "${user.nickname} (${user.firstName} ${user.lastName})" ออกจากระบบถาวรหรือไม่?`;
    let confirmed = false;
    if (typeof window.showConfirmDialog === 'function') {
      confirmed = await window.showConfirmDialog({
        title: 'ยืนยันการลบบัญชีผู้ใช้',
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
      renderAdminAccountsManager();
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
      if (typeof window.renderAll === 'function') window.renderAll();
      if (typeof window.showToast === 'function') window.showToast('ยกเลิกการเชื่อมต่อ KKU Account เรียบร้อยแล้ว', 'info');
    }
  }

  // --- Expose Globals ---
  window.renderAdminAccountsManager = renderAdminAccountsManager;
  window.syncAccountsRegistryDirect = syncAccountsRegistryDirect;
  window.setAdminAccountFilter = setAdminAccountFilter;
  window.setAdminAccountOrgFilter = setAdminAccountOrgFilter;
  window.renderUserProfileKkuLinkCard = renderUserProfileKkuLinkCard;
  window.startLinkKkuFromProfile = startLinkKkuFromProfile;
  window.unlinkKkuFromProfile = unlinkKkuFromProfile;

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => syncAccountsRegistryDirect(true), 400);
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
