/**
 * COMSAN Meeting System - In-App Organization Switcher & Admin Organization CRUD UI
 * - Renders active organization branding & quick switcher in Sidebar & Mobile Header
 * - Provides Admin CRUD (Add / Edit / Delete organizations) inside /customize
 */

(function () {
  'use strict';

  const ORG_COLOR_PRESETS = [
    { hex: '#4f46e5', name: 'Indigo' },
    { hex: '#0ea5e9', name: 'Sky Blue' },
    { hex: '#10b981', name: 'Emerald' },
    { hex: '#8b5cf6', name: 'Violet' },
    { hex: '#f43f5e', name: 'Rose' },
    { hex: '#f59e0b', name: 'Amber' },
    { hex: '#A63A22', name: 'KKU Terracotta' },
    { hex: '#0f172a', name: 'Obsidian' }
  ];

  let _editingOrgId = null;
  let _selectedOrgColor = '#0ea5e9';

  function esc(str) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
    else alert(msg);
  }

  function getCurrentUserObj() {
    const uid = window.currentUserId || localStorage.getItem('comsan_user_id') || '';
    const regUsers = (window._globalAccountsRegistry && Array.isArray(window._globalAccountsRegistry.approvedAccounts))
      ? window._globalAccountsRegistry.approvedAccounts
      : [];
    const stateUsers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
    const found = regUsers.find(u => u && u.id === uid) || stateUsers.find(u => u && u.id === uid);
    if (found) return found;
    return {
      id: uid,
      isAdmin: Boolean(window.isAdminAuthenticated)
    };
  }

  function getAccessibleOrgsForCurrentUser() {
    if (!window.OrgManager) return [];
    const user = getCurrentUserObj();
    if (window.isAdminAuthenticated) {
      return window.OrgManager.getOrganizations();
    }
    return window.OrgManager.getUserAccessibleOrgs(user);
  }

  // =========================================================================
  // 1. IN-APP ACTIVE ORGANIZATION BRANDING & SWITCHER
  // =========================================================================

  function renderActiveOrgBranding() {
    if (!window.OrgManager) return;
    const activeOrg = window.OrgManager.getActiveOrg();
    if (!activeOrg) return;

    const accessible = getAccessibleOrgsForCurrentUser();
    const canSwitch = accessible.length > 1;
    const color = activeOrg.color || '#4f46e5';

    // 1. Update page title & sidebar subtitle
    document.title = `Meeting · ${activeOrg.name}`;
    const sidebarSub = document.getElementById('sidebarOrgSubtitle');
    if (sidebarSub) {
      sidebarSub.textContent = activeOrg.name;
    }

    // 2. Sidebar Organization Pill Switcher
    const sidebarSlot = document.getElementById('sidebarOrgSwitcherSlot');
    if (sidebarSlot) {
      const initials = (activeOrg.shortName || activeOrg.name || 'O').slice(0, 2).toUpperCase();
      sidebarSlot.innerHTML = `
        <button type="button" ${canSwitch ? 'onclick="openOrgSwitcherModal()"' : ''}
          class="w-full flex items-center gap-2.5 px-3 py-2 rounded-full border border-border/80 bg-background/85 ${canSwitch ? 'hover:bg-muted/70 hover:border-primary/40 cursor-pointer active:scale-[0.99]' : 'cursor-default'} transition text-left shadow-2xs">
          <span class="w-6 h-6 rounded-full text-white font-poppins font-bold text-[10px] flex items-center justify-center shrink-0 shadow-2xs"
            style="background: linear-gradient(135deg, ${esc(color)}, ${esc(color)}cc);">
            ${esc(initials)}
          </span>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-bold text-foreground truncate leading-tight">${esc(activeOrg.name)}</div>
          </div>
          <span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold shrink-0"
            style="background-color: ${esc(color)}18; color: ${esc(color)};">
            ${esc(activeOrg.badge || 'องค์กร')}
          </span>
          ${canSwitch ? '<i data-lucide="chevrons-up-down" class="w-3.5 h-3.5 text-muted-foreground shrink-0"></i>' : ''}
        </button>
      `;
    }

    // 3. Compact Org Switcher Pill in Main Header (visible on Mobile & Desktop when multi-org)
    const mobilePill = document.getElementById('headerOrgSwitcherBtn');
    if (mobilePill) {
      if (canSwitch) {
        mobilePill.classList.remove('hidden');
        mobilePill.classList.add('inline-flex');
        mobilePill.innerHTML = `
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${esc(color)}"></span>
          <span class="max-w-[96px] sm:max-w-[140px] truncate">${esc(activeOrg.name)}</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5 opacity-70 shrink-0"></i>
        `;
      } else {
        mobilePill.classList.add('hidden');
        mobilePill.classList.remove('inline-flex');
      }
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function ensureOrgSwitcherModalDom() {
    let modal = document.getElementById('orgSwitcherModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'orgSwitcherModal';
    modal.className = 'fixed inset-0 z-[95] hidden items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
    modal.onclick = (e) => { if (e.target === modal) closeOrgSwitcherModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-md bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
              <i data-lucide="building-2" class="w-5 h-5 text-primary"></i>
              <span>สลับองค์กรที่ใช้งาน</span>
            </h3>
            <p class="text-xs text-muted-foreground mt-0.5">เลือกองค์กรเพื่อเข้าดูการประชุมและข้อมูลแยกเฉพาะองค์กรนั้น</p>
          </div>
          <button type="button" onclick="closeOrgSwitcherModal()"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div id="orgSwitcherModalList" class="space-y-2.5 max-h-[60dvh] overflow-y-auto pr-0.5"></div>

        ${window.isAdminAuthenticated ? `
          <div class="pt-2 border-t border-border flex items-center justify-between gap-2">
            <span class="text-[11px] text-muted-foreground">สิทธิ์ผู้ดูแลระบบสามารถเพิ่มหรือแก้ไของค์กรได้</span>
            <button type="button" onclick="closeOrgSwitcherModal(); if(typeof switchRoleView==='function') switchRoleView('ADMIN', true); if(typeof switchAdminTab==='function') switchAdminTab('CUSTOMIZE');"
              class="px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition cursor-pointer shrink-0">
              จัดการองค์กร
            </button>
          </div>
        ` : ''}
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  async function openOrgSwitcherModal() {
    if (!window.OrgManager) return;
    const modal = ensureOrgSwitcherModalDom();
    const listEl = document.getElementById('orgSwitcherModalList');

    const renderList = () => {
      const activeId = window.OrgManager.getActiveOrgId();
      const orgs = getAccessibleOrgsForCurrentUser();
      if (!listEl) return;
      listEl.innerHTML = orgs.map(org => {
        const isActive = org.id === activeId;
        const color = org.color || '#4f46e5';
        const initials = (org.shortName || org.name || 'O').slice(0, 2).toUpperCase();
        return `
          <button type="button" onclick="${isActive ? 'closeOrgSwitcherModal()' : `window.OrgManager.switchActiveOrganization('${esc(org.id)}')`}"
            class="w-full p-3.5 rounded-2xl border ${isActive ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25' : 'border-border bg-background/70 hover:bg-muted/60 hover:border-primary/40'} transition-all flex items-center gap-3.5 text-left cursor-pointer active:scale-[0.99]">
            <div class="w-11 h-11 rounded-2xl text-white font-poppins font-bold text-xs flex items-center justify-center shrink-0 shadow-sm"
              style="background: linear-gradient(135deg, ${esc(color)}, ${esc(color)}cc);">
              ${esc(initials)}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-sm font-bold text-foreground truncate">${esc(org.name)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style="background-color: ${esc(color)}18; color: ${esc(color)};">
                  ${esc(org.badge || 'องค์กร')}
                </span>
              </div>
              <p class="text-[11px] text-muted-foreground truncate mt-0.5">${esc(org.subtitle || 'ระบบจัดการการประชุม')}</p>
            </div>
            ${isActive
              ? '<span class="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">กำลังใช้งาน</span>'
              : '<span class="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center shrink-0"><i data-lucide="arrow-right" class="w-4 h-4"></i></span>'
            }
          </button>
        `;
      }).join('');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    };

    renderList();
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    // Refresh latest orgs in background
    window.OrgManager.fetchOrganizationsFromCloud().then(() => {
      renderList();
      renderActiveOrgBranding();
    }).catch(() => {});
  }

  function closeOrgSwitcherModal() {
    const modal = document.getElementById('orgSwitcherModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  // =========================================================================
  // 2. ADMIN ORGANIZATION CRUD UI (Inside /customize)
  // =========================================================================

  function countUsersWithOrgAccess(orgId) {
    const regUsers = (window._globalAccountsRegistry && Array.isArray(window._globalAccountsRegistry.approvedAccounts))
      ? window._globalAccountsRegistry.approvedAccounts
      : [];
    const stateUsers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
    const map = new Map();
    stateUsers.forEach(u => { if (u && u.id) map.set(u.id, u); });
    regUsers.forEach(u => { if (u && u.id) map.set(u.id, { ...(map.get(u.id) || {}), ...u }); });
    let count = 0;
    map.forEach(u => {
      if (window.OrgManager && window.OrgManager.userHasOrgAccess(u, orgId)) count++;
    });
    return count;
  }

  function renderAdminOrganizationsCard() {
    const grid = document.getElementById('adminOrganizationsListGrid');
    const countBadge = document.getElementById('adminOrgCountBadge');
    if (!grid || !window.OrgManager) return;

    const orgs = window.OrgManager.getOrganizations();
    const activeId = window.OrgManager.getActiveOrgId();
    if (countBadge) countBadge.textContent = `${orgs.length} องค์กร`;

    grid.innerHTML = orgs.map(org => {
      const isActive = org.id === activeId;
      const isProtected = org.id === 'org_comsan';
      const color = org.color || '#4f46e5';
      const initials = (org.shortName || org.name || 'O').slice(0, 2).toUpperCase();
      const memberCount = countUsersWithOrgAccess(org.id);

      return `
        <div class="rounded-2xl border ${isActive ? 'border-primary/60 bg-primary/[0.04] ring-1 ring-primary/15' : 'border-border bg-muted/20'} p-4 flex flex-col justify-between gap-3.5 transition">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 rounded-2xl text-white font-poppins font-bold text-xs flex items-center justify-center shrink-0 shadow-sm"
              style="background: linear-gradient(135deg, ${esc(color)}, ${esc(color)}cc);">
              ${esc(initials)}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <h4 class="text-sm font-bold text-foreground truncate">${esc(org.name)}</h4>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style="background-color: ${esc(color)}18; color: ${esc(color)};">
                  ${esc(org.badge || 'องค์กร')}
                </span>
                ${isActive ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">กำลังใช้งาน</span>' : ''}
              </div>
              <p class="text-[11px] text-muted-foreground line-clamp-2 mt-1">${esc(org.subtitle || '-')}</p>
              <div class="flex items-center gap-3 mt-2 text-[11px] text-muted-foreground">
                <span class="inline-flex items-center gap-1 font-medium">
                  <i data-lucide="users" class="w-3 h-3"></i>
                  <span>สิทธิ์เข้าใช้งาน ${memberCount} บัญชี</span>
                </span>
                <span class="font-mono text-[10px] opacity-70">${esc(org.shortName || org.id)}</span>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-border/60">
            ${isActive
              ? `<span class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"><i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> พื้นที่ปัจจุบัน</span>`
              : `<button type="button" onclick="window.OrgManager.switchActiveOrganization('${esc(org.id)}')"
                   class="px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer">
                   <i data-lucide="log-in" class="w-3 h-3"></i>
                   <span>สลับเข้าองค์กรนี้</span>
                 </button>`
            }
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="openAdminOrgEditorModal('${esc(org.id)}')" title="แก้ไของค์กร"
                class="px-2.5 py-1.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer">
                <i data-lucide="pencil" class="w-3 h-3"></i>
                <span>แก้ไข</span>
              </button>
              ${isProtected
                ? `<span title="องค์กรหลักของระบบ ไม่สามารถลบได้" class="px-2 py-1 rounded-full text-[10px] text-muted-foreground bg-muted/60">หลัก</span>`
                : `<button type="button" onclick="deleteAdminOrganization('${esc(org.id)}')" title="ลบองค์กร"
                     class="w-7 h-7 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 flex items-center justify-center transition cursor-pointer">
                     <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                   </button>`
              }
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  async function initAdminOrganizationsUI() {
    if (!window.OrgManager) return;
    renderAdminOrganizationsCard();
    await window.OrgManager.fetchOrganizationsFromCloud();
    renderAdminOrganizationsCard();
    renderActiveOrgBranding();
  }

  function ensureAdminOrgEditorModalDom() {
    let modal = document.getElementById('adminOrgEditorModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'adminOrgEditorModal';
    modal.className = 'fixed inset-0 z-[95] hidden items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
    modal.onclick = (e) => { if (e.target === modal) closeAdminOrgEditorModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-md bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h3 id="adminOrgEditorTitle" class="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
            <i data-lucide="building-2" class="w-5 h-5 text-primary"></i>
            <span>เพิ่มองค์กรใหม่</span>
          </h3>
          <button type="button" onclick="closeAdminOrgEditorModal()"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition cursor-pointer">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form onsubmit="saveAdminOrgEditorForm(event)" class="space-y-3.5">
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-muted-foreground" for="orgFormName">ชื่อองค์กร *</label>
            <input type="text" id="orgFormName" required placeholder="เช่น สโมสรนักศึกษา, ชมรมคมสัน, คณะกรรมการ..."
              class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-muted-foreground" for="orgFormShortName">ชื่อย่อ (Short Code) *</label>
              <input type="text" id="orgFormShortName" required placeholder="เช่น SMO CP"
                class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
            </div>
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-muted-foreground" for="orgFormBadge">ประเภทองค์กร</label>
              <input type="text" id="orgFormBadge" placeholder="เช่น สโมสร, ชมรม" value="องค์กร"
                class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
            </div>
          </div>

          <div class="space-y-1">
            <label class="block text-xs font-semibold text-muted-foreground" for="orgFormSubtitle">คำอธิบาย / สังกัด</label>
            <input type="text" id="orgFormSubtitle" placeholder="เช่น สโมสรนักศึกษา วิทยาลัยการคอมพิวเตอร์ มข."
              class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-muted-foreground">สีประจำองค์กร</label>
            <div id="orgFormColorSwatches" class="flex items-center gap-2 flex-wrap"></div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" onclick="closeAdminOrgEditorModal()"
              class="px-4 py-2 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition cursor-pointer">
              ยกเลิก
            </button>
            <button type="submit" id="btnSaveAdminOrg"
              class="px-5 py-2 rounded-full gradient-primary text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>บันทึกองค์กร</span>
            </button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  function renderOrgColorSwatches() {
    const box = document.getElementById('orgFormColorSwatches');
    if (!box) return;
    box.innerHTML = ORG_COLOR_PRESETS.map(c => {
      const selected = c.hex.toLowerCase() === String(_selectedOrgColor || '').toLowerCase();
      return `
        <button type="button" onclick="selectAdminOrgColor('${c.hex}')" title="${c.name}"
          class="w-7 h-7 rounded-full transition cursor-pointer flex items-center justify-center ${selected ? 'ring-2 ring-offset-2 ring-primary ring-offset-card scale-110' : 'opacity-80 hover:opacity-100'}"
          style="background-color: ${c.hex};">
          ${selected ? '<i data-lucide="check" class="w-3.5 h-3.5 text-white"></i>' : ''}
        </button>
      `;
    }).join('');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }

  function selectAdminOrgColor(hex) {
    _selectedOrgColor = hex;
    renderOrgColorSwatches();
  }

  function openAdminOrgEditorModal(orgId) {
    const modal = ensureAdminOrgEditorModalDom();
    const titleEl = document.getElementById('adminOrgEditorTitle');
    const nameEl = document.getElementById('orgFormName');
    const shortEl = document.getElementById('orgFormShortName');
    const badgeEl = document.getElementById('orgFormBadge');
    const subEl = document.getElementById('orgFormSubtitle');

    if (orgId && window.OrgManager) {
      const org = window.OrgManager.getOrgById(orgId);
      _editingOrgId = org.id;
      _selectedOrgColor = org.color || '#4f46e5';
      if (titleEl) titleEl.innerHTML = '<i data-lucide="pencil" class="w-4 h-4 text-primary"></i><span>แก้ไขข้อมูลองค์กร</span>';
      if (nameEl) nameEl.value = org.name || '';
      if (shortEl) shortEl.value = org.shortName || '';
      if (badgeEl) badgeEl.value = org.badge || 'องค์กร';
      if (subEl) subEl.value = org.subtitle || '';
    } else {
      _editingOrgId = null;
      _selectedOrgColor = '#0ea5e9';
      if (titleEl) titleEl.innerHTML = '<i data-lucide="plus-circle" class="w-5 h-5 text-primary"></i><span>เพิ่มองค์กรใหม่</span>';
      if (nameEl) nameEl.value = '';
      if (shortEl) shortEl.value = '';
      if (badgeEl) badgeEl.value = 'สโมสร';
      if (subEl) subEl.value = 'วิทยาลัยการคอมพิวเตอร์ มหาวิทยาลัยขอนแก่น';
    }

    renderOrgColorSwatches();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
    setTimeout(() => { if (nameEl) nameEl.focus(); }, 60);
  }

  function closeAdminOrgEditorModal() {
    const modal = document.getElementById('adminOrgEditorModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  async function saveAdminOrgEditorForm(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!window.OrgManager) return;

    const name = (document.getElementById('orgFormName')?.value || '').trim();
    const shortName = (document.getElementById('orgFormShortName')?.value || '').trim();
    const badge = (document.getElementById('orgFormBadge')?.value || 'องค์กร').trim();
    const subtitle = (document.getElementById('orgFormSubtitle')?.value || '').trim();

    if (!name || !shortName) {
      toast('กรุณากรอกชื่อองค์กรและชื่อย่อให้ครบถ้วน', 'error');
      return;
    }

    const btn = document.getElementById('btnSaveAdminOrg');
    if (btn) btn.disabled = true;

    try {
      const currentList = await window.OrgManager.fetchOrganizationsFromCloud();
      const nextList = currentList.map(o => ({ ...o }));

      if (_editingOrgId) {
        const target = nextList.find(o => o.id === _editingOrgId);
        if (target) {
          target.name = name;
          target.shortName = shortName;
          target.badge = badge || 'องค์กร';
          target.subtitle = subtitle;
          target.color = _selectedOrgColor || target.color;
        }
      } else {
        const newId = window.OrgManager.slugifyOrgId(shortName || name);
        nextList.push({
          id: newId,
          name,
          shortName,
          badge: badge || 'องค์กร',
          subtitle,
          color: _selectedOrgColor || '#0ea5e9',
          stateRowId: `org_state_${newId}`,
          channelName: `comsan-meeting-room-${newId}`,
          isDefault: false,
          createdAt: new Date().toISOString()
        });
      }

      const res = await window.OrgManager.saveOrganizationsToCloud(nextList);
      if (!res.ok) {
        toast(res.message || 'บันทึกองค์กรไม่สำเร็จ', 'error');
        return;
      }

      closeAdminOrgEditorModal();
      renderAdminOrganizationsCard();
      renderActiveOrgBranding();
      if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager();
      toast(_editingOrgId ? `อัปเดตข้อมูล "${name}" เรียบร้อยแล้ว` : `เพิ่มองค์กร "${name}" เรียบร้อยแล้ว`, 'success');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function deleteAdminOrganization(orgId) {
    if (!window.OrgManager || !orgId || orgId === 'org_comsan') return;
    const org = window.OrgManager.getOrgById(orgId);
    const ok = typeof window.showConfirmDialog === 'function'
      ? await window.showConfirmDialog({
          title: `ลบองค์กร "${org?.name || orgId}"`,
          message: 'ต้องการนำองค์กรนี้ออกจากรายการองค์กรที่ใช้งานได้หรือไม่? (ข้อมูลการประชุมขององค์กรอื่นจะไม่ได้รับผลกระทบ)',
          confirmText: 'ยืนยันลบองค์กร',
          cancelText: 'ยกเลิก',
          isDanger: true,
          icon: 'trash-2'
        })
      : confirm(`ต้องการลบองค์กร "${org?.name || orgId}" หรือไม่?`);
    if (!ok) return;

    const currentList = await window.OrgManager.fetchOrganizationsFromCloud();
    const nextList = currentList.filter(o => o.id !== orgId);
    const res = await window.OrgManager.saveOrganizationsToCloud(nextList);
    if (!res.ok) {
      toast(res.message || 'ลบองค์กรไม่สำเร็จ', 'error');
      return;
    }

    toast(`ลบองค์กร "${org?.name || orgId}" แล้ว`, 'success');
    if (window.OrgManager.getActiveOrgId() === orgId) {
      window.OrgManager.switchActiveOrganization('org_comsan');
      return;
    }
    renderAdminOrganizationsCard();
    renderActiveOrgBranding();
    if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager();
  }

  // Auto-init active org branding on load
  document.addEventListener('DOMContentLoaded', () => {
    renderActiveOrgBranding();
    if (window.OrgManager && typeof window.OrgManager.fetchOrganizationsFromCloud === 'function') {
      window.OrgManager.fetchOrganizationsFromCloud().then(() => {
        renderActiveOrgBranding();
        renderAdminOrganizationsCard();
      }).catch(() => {});
    }
  });

  window.renderActiveOrgBranding = renderActiveOrgBranding;
  window.openOrgSwitcherModal = openOrgSwitcherModal;
  window.closeOrgSwitcherModal = closeOrgSwitcherModal;
  window.initAdminOrganizationsUI = initAdminOrganizationsUI;
  window.renderAdminOrganizationsCard = renderAdminOrganizationsCard;
  window.openAdminOrgEditorModal = openAdminOrgEditorModal;
  window.closeAdminOrgEditorModal = closeAdminOrgEditorModal;
  window.selectAdminOrgColor = selectAdminOrgColor;
  window.saveAdminOrgEditorForm = saveAdminOrgEditorForm;
  window.deleteAdminOrganization = deleteAdminOrganization;
})();
