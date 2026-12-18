/**
 * COMSAN Meeting System - Multi-Organization Registry & Access Controller
 * Supports isolated meeting workspaces per organization (e.g., ชมรมคมสัน, สโมสรนักศึกษา, etc.)
 * while preserving 100% backward compatibility with the existing Club row ('current').
 */

(function () {
  'use strict';

  const ORG_REGISTRY_ROW_ID = 'organizations_registry';
  const ORG_CACHE_KEY = 'comsan_orgs_registry_cache';
  const ORG_CACHE_TS_KEY = 'comsan_orgs_registry_ts';
  const ACTIVE_ORG_KEY = 'comsan_active_org_id';

  const DEFAULT_ORGANIZATIONS = [
    {
      id: 'org_comsan',
      name: 'ชมรมคมสัน',
      shortName: 'COMSAN',
      memberIdPrefix: 'COMSAN',
      subtitle: 'ชมรมสันทนาการ วิทยาลัยการคอมพิวเตอร์ มข.',
      badge: 'ชมรม',
      color: '#4f46e5',
      logoUrl: '/comsan_logo.png',
      stateRowId: 'current',
      channelName: 'comsan-meeting-room',
      isDefault: true,
      createdAt: '2026-01-01T00:00:00.000Z'
    },
    {
      id: 'org_smo',
      name: 'สโมสรนักศึกษา',
      shortName: 'SMO CP',
      memberIdPrefix: 'SMO',
      subtitle: 'สโมสรนักศึกษา วิทยาลัยการคอมพิวเตอร์ มข.',
      badge: 'สโมสร',
      color: '#0ea5e9',
      logoUrl: '',
      stateRowId: 'org_state_org_smo',
      channelName: 'comsan-meeting-room-org_smo',
      isDefault: false,
      createdAt: '2026-12-15T00:00:00.000Z'
    }
  ];

  function cloneDefaults() {
    return DEFAULT_ORGANIZATIONS.map(o => ({ ...o }));
  }

  function slugifyOrgId(name) {
    const clean = String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20);
    const suffix = Date.now().toString(36).slice(-4);
    return `org_${clean || 'unit'}_${suffix}`;
  }

  function normalizeOrg(raw) {
    if (!raw || typeof raw !== 'object' || !raw.id) return null;
    const id = String(raw.id).trim();
    const isComsan = id === 'org_comsan';
    const rawPrefix = String(raw.memberIdPrefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    const defaultPrefix = isComsan ? 'COMSAN' : (id === 'org_smo' ? 'SMO' : '');
    return {
      id,
      name: String(raw.name || (isComsan ? 'ชมรมคมสัน' : id)).trim(),
      shortName: String(raw.shortName || (isComsan ? 'COMSAN' : id.toUpperCase().slice(0, 8))).trim(),
      memberIdPrefix: rawPrefix || defaultPrefix,
      subtitle: String(raw.subtitle || '').trim(),
      badge: String(raw.badge || (isComsan ? 'ชมรม' : 'องค์กร')).trim(),
      color: String(raw.color || (isComsan ? '#4f46e5' : '#0ea5e9')).trim(),
      logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl.trim() : (isComsan ? '/comsan_logo.png' : ''),
      stateRowId: isComsan ? 'current' : (String(raw.stateRowId || '').trim() || `org_state_${id}`),
      channelName: isComsan ? 'comsan-meeting-room' : (String(raw.channelName || '').trim() || `comsan-meeting-room-${id}`),
      isDefault: isComsan || Boolean(raw.isDefault),
      createdAt: raw.createdAt || new Date().toISOString()
    };
  }

  function normalizeOrgList(list) {
    const map = new Map();
    // Always guarantee org_comsan exists first so existing club data is never orphaned
    map.set('org_comsan', { ...DEFAULT_ORGANIZATIONS[0] });

    if (Array.isArray(list) && list.length > 0) {
      list.forEach(item => {
        const norm = normalizeOrg(item);
        if (!norm) return;
        if (norm.id === 'org_comsan') {
          map.set('org_comsan', {
            ...DEFAULT_ORGANIZATIONS[0],
            ...norm,
            stateRowId: 'current',
            channelName: 'comsan-meeting-room',
            isDefault: true
          });
        } else {
          map.set(norm.id, norm);
        }
      });
    } else {
      DEFAULT_ORGANIZATIONS.forEach(o => map.set(o.id, { ...o }));
    }
    return Array.from(map.values());
  }

  function getCachedOrganizations() {
    try {
      const raw = localStorage.getItem(ORG_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return normalizeOrgList(parsed);
        }
      }
    } catch (e) {}
    return cloneDefaults();
  }

  function setCachedOrganizations(orgs) {
    const normalized = normalizeOrgList(orgs);
    try {
      localStorage.setItem(ORG_CACHE_KEY, JSON.stringify(normalized));
    } catch (e) {}
    window._comsanOrganizations = normalized;
    return normalized;
  }

  function getOrganizations() {
    if (Array.isArray(window._comsanOrganizations) && window._comsanOrganizations.length > 0) {
      return window._comsanOrganizations;
    }
    const cached = getCachedOrganizations();
    window._comsanOrganizations = cached;
    return cached;
  }

  function getOrgById(orgId) {
    const list = getOrganizations();
    const found = list.find(o => o.id === orgId);
    return found || list[0];
  }

  function getActiveOrgId() {
    try {
      const saved = localStorage.getItem(ACTIVE_ORG_KEY);
      if (saved) {
        const list = getOrganizations();
        if (list.some(o => o.id === saved)) return saved;
      }
    } catch (e) {}
    return 'org_comsan';
  }

  function getActiveOrg() {
    return getOrgById(getActiveOrgId());
  }

  function setActiveOrgId(orgId) {
    const org = getOrgById(orgId);
    const id = org ? org.id : 'org_comsan';
    try {
      localStorage.setItem(ACTIVE_ORG_KEY, id);
    } catch (e) {}
    return org;
  }

  function getActiveStateRowId() {
    const org = getActiveOrg();
    return org && org.stateRowId ? org.stateRowId : 'current';
  }

  function getActiveChannelName() {
    const org = getActiveOrg();
    return org && org.channelName ? org.channelName : 'comsan-meeting-room';
  }

  function getActiveLocalStorageKey() {
    const id = getActiveOrgId();
    return id === 'org_comsan' ? 'COMSAN_HYBRID_STATE_V5' : `COMSAN_ORG_STATE_${id}_V5`;
  }

  function getActiveBroadcastChannelName() {
    const id = getActiveOrgId();
    return id === 'org_comsan' ? 'comsan_meeting_sync_v5' : `comsan_meeting_sync_${id}_v5`;
  }

  function getUserOrgIds(user) {
    const allOrgs = getOrganizations();
    const validIds = new Set(allOrgs.map(o => o.id));
    if (!user) return ['org_comsan'];
    // Legacy founder account migration: before per-org adminOrgs is explicitly configured,
    // COMSAN-01 keeps access to existing orgs so the founder is never locked out.
    // Once saved with explicit adminOrgs, strict user.orgAccess applies to COMSAN-01 too.
    if (user.id === 'COMSAN-01' && user.isAdmin && !Array.isArray(user.adminOrgs)) {
      return allOrgs.map(o => o.id);
    }
    // Strictly obey user.orgAccess — being an Admin in one org NEVER auto-grants access to all orgs!
    if (Array.isArray(user.orgAccess)) {
      const filtered = user.orgAccess.map(String).filter(id => validIds.has(id));
      return Array.from(new Set(filtered));
    }
    return ['org_comsan'];
  }

  function userHasOrgAccess(user, orgId) {
    if (!user) return orgId === 'org_comsan';
    const ids = getUserOrgIds(user);
    return ids.includes(String(orgId || 'org_comsan'));
  }

  function getUserAccessibleOrgs(user, orgList) {
    const all = Array.isArray(orgList) && orgList.length > 0 ? normalizeOrgList(orgList) : getOrganizations();
    if (!user) return [all[0]];
    const allowedSet = new Set(getUserOrgIds(user));
    const matched = all.filter(o => allowedSet.has(o.id));
    return matched.length > 0 ? matched : [all[0]];
  }

  function getUserAdminOrgIds(user) {
    if (!user) return [];
    const allowedSet = new Set(getUserOrgIds(user));
    if (Array.isArray(user.adminOrgs)) {
      return Array.from(new Set(user.adminOrgs.map(String).filter(id => allowedSet.has(id))));
    }
    // Legacy fallback before per-org adminOrgs was saved
    if (user.isAdmin) {
      return Array.from(allowedSet);
    }
    return [];
  }

  function isUserAdminInOrg(user, orgOrId) {
    if (!user) return false;
    const orgId = (orgOrId && typeof orgOrId === 'object')
      ? String(orgOrId.id || 'org_comsan')
      : String(orgOrId || getActiveOrgId() || 'org_comsan');
    return getUserAdminOrgIds(user).includes(orgId);
  }

  function getMemberPosition(user, orgOrId) {
    if (!user) return 'สมาชิก';
    const orgId = (orgOrId && typeof orgOrId === 'object')
      ? String(orgOrId.id || 'org_comsan')
      : String(orgOrId || getActiveOrgId() || 'org_comsan');
    if (user.orgPositions && typeof user.orgPositions === 'object' && typeof user.orgPositions[orgId] === 'string' && user.orgPositions[orgId].trim()) {
      return user.orgPositions[orgId].trim();
    }
    if (orgId === 'org_comsan') {
      return String(user.position || 'สมาชิกชมรม').trim() || 'สมาชิกชมรม';
    }
    return isUserAdminInOrg(user, orgId) ? 'ผู้ดูแลระบบ' : 'สมาชิก';
  }

  async function fetchOrganizationsFromCloud() {
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) return getOrganizations();
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
    try {
      const table = cfg.tableName || 'comsan_meeting_state';
      const headers = {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`
      };

      // Egress Optimization: Probe lightweight updated_at (~50 bytes) first before downloading org logos/JSON
      let cachedTs = 0;
      let hasCachedOrgs = false;
      try {
        cachedTs = Number(localStorage.getItem(ORG_CACHE_TS_KEY) || 0);
        hasCachedOrgs = Boolean(localStorage.getItem(ORG_CACHE_KEY));
      } catch (e) {}

      if (hasCachedOrgs && cachedTs > 0) {
        const metaUrl = `${cfg.url}/rest/v1/${table}?id=eq.${ORG_REGISTRY_ROW_ID}&select=updated_at`;
        const metaRes = await fetch(metaUrl, { method: 'GET', headers, signal: ctrl ? ctrl.signal : undefined });
        if (!metaRes.ok) return getOrganizations();
        const metaRows = await metaRes.json();
        const remoteMs = metaRows?.[0]?.updated_at ? Date.parse(metaRows[0].updated_at) : 0;
        if (remoteMs > 0 && remoteMs <= cachedTs + 50) {
          return getOrganizations();
        }
      }

      const url = `${cfg.url}/rest/v1/${table}?id=eq.${ORG_REGISTRY_ROW_ID}&select=state,updated_at`;
      const res = await fetch(url, {
        method: 'GET',
        headers,
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) return getOrganizations();
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0] && rows[0].state && Array.isArray(rows[0].state.organizations)) {
        const remoteMs = rows[0].updated_at ? Date.parse(rows[0].updated_at) : Date.now();
        try { if (remoteMs) localStorage.setItem(ORG_CACHE_TS_KEY, String(remoteMs)); } catch (e) {}
        return setCachedOrganizations(rows[0].state.organizations);
      }
      // First-time bootstrap: seed defaults to cloud if row doesn't exist yet
      const defaults = cloneDefaults();
      setCachedOrganizations(defaults);
      return defaults;
    } catch (e) {
      console.warn('fetchOrganizationsFromCloud warning:', e);
      return getOrganizations();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function saveOrganizationsToCloud(orgsList) {
    const normalized = setCachedOrganizations(orgsList);
    const cfg = window.COMSAN_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) {
      return { ok: false, message: 'ไม่พบการตั้งค่า Supabase' };
    }
    try {
      const table = cfg.tableName || 'comsan_meeting_state';
      const payload = {
        id: ORG_REGISTRY_ROW_ID,
        state: {
          organizations: normalized,
          updatedAt: Date.now()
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
        return { ok: false, message: `บันทึกองค์กรไม่สำเร็จ (HTTP ${res.status}) ${errText.slice(0, 80)}` };
      }
      try { localStorage.setItem(ORG_CACHE_TS_KEY, String(Date.parse(payload.updated_at) || Date.now())); } catch (e) {}
      if (window.supabaseSocketAdapter && typeof window.supabaseSocketAdapter.broadcastEvent === 'function') {
        window.supabaseSocketAdapter.broadcastEvent('orgs:update', { organizations: normalized });
      }
      return { ok: true, organizations: normalized };
    } catch (e) {
      return { ok: false, message: e?.message || 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ' };
    }
  }

  function buildFreshOrgState(org, memberUsers) {
    const targetOrg = org || getActiveOrg();
    const todayStr = new Date().toISOString().split('T')[0];
    const cleanUsers = Array.isArray(memberUsers)
      ? memberUsers
          .filter(u => u && u.id && userHasOrgAccess(u, targetOrg.id))
          .map(u => ({
            ...u,
            checkedIn: false,
            checkInTime: null,
            isLate: false,
            isLeave: false,
            leaveReason: '',
            seat: null
          }))
      : [];

    return {
      orgId: targetOrg.id,
      meeting: {
        title: `การประชุม ${targetOrg.name}`,
        date: todayStr,
        endDate: todayStr,
        startTime: '17:00',
        lateCutoffTime: '17:15',
        endTime: '19:00',
        location: 'ห้องประชุมหลัก',
        locationDetail: targetOrg.subtitle || targetOrg.name,
        format: 'ONSITE',
        onlinePlatform: 'GOOGLE_MEET',
        onlineUrl: '',
        onlinePasscode: '',
        onlineDetail: '',
        isStarted: false,
        isEnded: false,
        startedAt: null,
        endedAt: null,
        realtimeVoting: true,
        showSeatsToUsers: true
      },
      users: cleanUsers,
      pendingAccounts: [],
      deletedUserIds: [],
      motions: [],
      raiseHandQueue: [],
      files: [],
      notes: {},
      chats: [],
      chatLogs: [],
      randomizer: { lastWinner: null, history: [] },
      activeStream: null,
      lastMeetingSummary: null,
      meetingHistory: [],
      calendarEvents: [],
      calendarCategories: [
        { id: 'MEETING', label: 'ประชุม', color: '#4f46e5' },
        { id: 'ACTIVITY', label: 'กิจกรรม', color: '#10b981' },
        { id: 'DEADLINE', label: 'กำหนดส่งงาน', color: '#f43f5e' },
        { id: 'OTHER', label: 'อื่นๆ', color: '#f59e0b' }
      ],
      projects: [],
      googleDrive: { scriptUrl: '', folderId: '', folderUrl: '' },
      systemVersion: '2.0.1',
      versionNotes: null
    };
  }

  function getOrgIdPrefix(orgOrId) {
    const org = (orgOrId && typeof orgOrId === 'object')
      ? orgOrId
      : (typeof orgOrId === 'string' && orgOrId ? getOrgById(orgOrId) : getActiveOrg());
    const id = org && org.id ? String(org.id) : 'org_comsan';
    const explicit = String((org && org.memberIdPrefix) || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (explicit) return explicit;
    if (id === 'org_comsan') return 'COMSAN';
    if (id === 'org_smo') return 'SMO';
    const raw = String((org && org.shortName) || '').trim().toUpperCase();
    const firstToken = raw.split(/\s+/)[0] || '';
    const clean = firstToken.replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (clean) return clean;
    const fromId = id.replace(/^org_/i, '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6);
    return fromId || 'ORG';
  }

  function parseNumericSuffix(str) {
    const m = String(str || '').trim().match(/(\d+)\s*$/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function getMemberNumber(user, orgOrId, usersList) {
    if (!user) return 999999;
    const org = (orgOrId && typeof orgOrId === 'object')
      ? orgOrId
      : (typeof orgOrId === 'string' && orgOrId ? getOrgById(orgOrId) : getActiveOrg());
    const orgId = (org && org.id) ? String(org.id) : 'org_comsan';

    if (!userHasOrgAccess(user, orgId)) {
      const userOrgs = getUserOrgIds(user);
      const fallbackOrgId = userOrgs[0] || 'org_comsan';
      if (fallbackOrgId !== orgId) {
        return getMemberNumber(user, fallbackOrgId, usersList);
      }
      return parseNumericSuffix(user.id) || 999999;
    }

    // 1. Explicit numeric member number stored per org
    if (user.orgMemberNums && typeof user.orgMemberNums === 'object' && user.orgMemberNums[orgId] != null) {
      const n = parseInt(user.orgMemberNums[orgId], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }

    // 2. Explicit per-org member ID string stored on user
    if (user.orgMemberIds && typeof user.orgMemberIds === 'object' && user.orgMemberIds[orgId]) {
      const n = parseNumericSuffix(user.orgMemberIds[orgId]);
      if (n) return n;
    }

    // 3. Preserve legacy COMSAN-XX numbering for org_comsan
    if (orgId === 'org_comsan') {
      const legacyNum = parseNumericSuffix(user.id);
      if (legacyNum) return legacyNum;
    }

    // 4. Deterministic sequential number per organization among actual org members
    const list = Array.isArray(usersList)
      ? usersList
      : ((window.appState && Array.isArray(window.appState.users)) ? window.appState.users : []);
    const orgMembers = list.filter(u => u && userHasOrgAccess(u, orgId));
    const usedNums = new Set();
    orgMembers.forEach(u => {
      if (u.orgMemberNums && u.orgMemberNums[orgId] != null) {
        const n = parseInt(u.orgMemberNums[orgId], 10);
        if (Number.isFinite(n) && n > 0) { usedNums.add(n); return; }
      }
      const assigned = u.orgMemberIds && u.orgMemberIds[orgId];
      if (assigned) {
        const n = parseNumericSuffix(assigned);
        if (n) { usedNums.add(n); return; }
      }
      if (orgId === 'org_comsan') {
        const ln = parseNumericSuffix(u.id);
        if (ln) usedNums.add(ln);
      }
    });

    let nextNum = 1;
    for (let i = 0; i < orgMembers.length; i++) {
      const u = orgMembers[i];
      const hasExplicit = (u.orgMemberNums && parseInt(u.orgMemberNums[orgId], 10) > 0) ||
        (u.orgMemberIds && parseNumericSuffix(u.orgMemberIds[orgId])) ||
        (orgId === 'org_comsan' && parseNumericSuffix(u.id));
      if (hasExplicit) continue;
      while (usedNums.has(nextNum)) nextNum++;
      const assignedNum = nextNum;
      usedNums.add(assignedNum);
      nextNum++;
      if (u.id === user.id) return assignedNum;
    }

    return 1;
  }

  function getMemberDisplayId(user, orgOrId, usersList) {
    if (!user) return '-';
    const org = (orgOrId && typeof orgOrId === 'object')
      ? orgOrId
      : (typeof orgOrId === 'string' && orgOrId ? getOrgById(orgOrId) : getActiveOrg());
    const orgId = (org && org.id) ? String(org.id) : 'org_comsan';

    // 1. If user does NOT belong to orgId, NEVER fabricate an ID for orgId — show their primary org's ID!
    if (!userHasOrgAccess(user, orgId)) {
      const userOrgs = getUserOrgIds(user);
      const fallbackOrgId = userOrgs[0] || 'org_comsan';
      if (fallbackOrgId !== orgId) {
        return getMemberDisplayId(user, fallbackOrgId, usersList);
      }
      return String(user.id || '-');
    }

    const prefix = getOrgIdPrefix(org);
    const num = getMemberNumber(user, org, usersList);
    if (Number.isFinite(num) && num > 0 && num < 999999) {
      return `${prefix}-${String(num).padStart(2, '0')}`;
    }
    return String(user.id || `${prefix}-01`);
  }

  function sortUsersByMemberNumber(users, orgOrId) {
    if (!Array.isArray(users)) return [];
    const org = (orgOrId && typeof orgOrId === 'object')
      ? orgOrId
      : (typeof orgOrId === 'string' && orgOrId ? getOrgById(orgOrId) : getActiveOrg());
    const numMap = new Map();
    users.forEach((u, idx) => {
      if (!u) return;
      numMap.set(u, { num: getMemberNumber(u, org, users), idx });
    });
    return [...users].sort((a, b) => {
      const ma = numMap.get(a) || { num: 999999, idx: 0 };
      const mb = numMap.get(b) || { num: 999999, idx: 0 };
      if (ma.num !== mb.num) return ma.num - mb.num;
      const na = String(a?.nickname || a?.firstName || '');
      const nb = String(b?.nickname || b?.firstName || '');
      const cmp = na.localeCompare(nb, 'th');
      return cmp !== 0 ? cmp : (ma.idx - mb.idx);
    });
  }

  function switchActiveOrganization(orgId) {
    const org = setActiveOrgId(orgId);
    if (!org) return;
    if (typeof window.showToast === 'function') {
      window.showToast(`กำลังสลับไปยัง ${org.name}...`, 'info');
    }
    setTimeout(() => {
      window.location.reload();
    }, 120);
  }

  window.getMemberDisplayId = getMemberDisplayId;
  window.getMemberNumber = getMemberNumber;
  window.sortUsersByMemberNumber = sortUsersByMemberNumber;
  window.getMemberPosition = getMemberPosition;
  window.isUserAdminInOrg = isUserAdminInOrg;
  window.OrgManager = {
    ORG_REGISTRY_ROW_ID,
    ORG_CACHE_KEY,
    ACTIVE_ORG_KEY,
    DEFAULT_ORGANIZATIONS,
    slugifyOrgId,
    normalizeOrg,
    normalizeOrgList,
    getOrganizations,
    getOrgById,
    getActiveOrgId,
    getActiveOrg,
    getOrgIdPrefix,
    getMemberNumber,
    getMemberDisplayId,
    sortUsersByMemberNumber,
    setActiveOrgId,
    getActiveStateRowId,
    getActiveChannelName,
    getActiveLocalStorageKey,
    getActiveBroadcastChannelName,
    getUserOrgIds,
    userHasOrgAccess,
    getUserAccessibleOrgs,
    getUserAdminOrgIds,
    isUserAdminInOrg,
    getMemberPosition,
    getOrgIdPrefix,
    getMemberDisplayId,
    fetchOrganizationsFromCloud,
    saveOrganizationsToCloud,
    setCachedOrganizations,
    buildFreshOrgState,
    switchActiveOrganization
  };
})();
