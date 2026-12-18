/**
 * COMSAN Meeting System - In-App Organization Switcher & Admin Organization CRUD UI
 * - Single clean Org Switcher (Sidebar on Desktop, Header on Mobile — never duplicated!)
 * - Supports custom Organization Logo upload (PNG/JPG/WebP) or URL per organization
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
  let _draftLogoUrl = '';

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

  function renderOrgLogoMark(org, sizeClass = 'w-11 h-11', textClass = 'text-xs') {
    const color = (org && org.color) || '#4f46e5';
    const initials = ((org && (org.shortName || org.name)) || 'O').slice(0, 2).toUpperCase();
    const logoUrl = org && typeof org.logoUrl === 'string' ? org.logoUrl.trim() : '';
    if (logoUrl) {
      return `
        <div class="${sizeClass} rounded-full bg-white border border-border/80 overflow-hidden flex items-center justify-center p-1 shrink-0 shadow-2xs">
          <img src="${esc(logoUrl)}" alt="${esc(org?.name || 'Org')}" class="w-full h-full object-contain rounded-full"
            onerror="this.parentElement.style.background='${esc(color)}';this.parentElement.innerHTML='<span class=\\'font-poppins font-bold ${textClass} text-white\\'>${esc(initials)}</span>';" />
        </div>
      `;
    }
    return `
      <div class="${sizeClass} rounded-full text-white font-poppins font-bold ${textClass} flex items-center justify-center shrink-0 shadow-sm"
        style="background: linear-gradient(135deg, ${esc(color)}, ${esc(color)}cc);">
        ${esc(initials)}
      </div>
    `;
  }

  function compressOrgLogoFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('กรุณาเลือกไฟล์รูปภาพ (PNG, JPG, WebP, SVG)'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์โลโก้ได้'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          try {
            const maxDim = 256;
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
            ctx.clearRect(0, 0, w, h);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);
            // Preserve transparency for PNG/WebP/SVG; compress to JPEG if PNG is large
            let dataUrl = canvas.toDataURL('image/png');
            if (dataUrl.length > 95000) {
              dataUrl = canvas.toDataURL('image/webp', 0.85);
            }
            if (dataUrl.length > 95000) {
              const c2 = document.createElement('canvas');
              c2.width = w; c2.height = h;
              const ctx2 = c2.getContext('2d');
              ctx2.fillStyle = '#ffffff';
              ctx2.fillRect(0, 0, w, h);
              ctx2.drawImage(img, 0, 0, w, h);
              dataUrl = c2.toDataURL('image/jpeg', 0.82);
            }
            if (window.ComsanStorage && typeof window.ComsanStorage.uploadDataUrl === 'function') {
              window.ComsanStorage.uploadDataUrl(dataUrl, 'org-logos', `org_logo_${Date.now()}`)
                .then(uploadedUrl => resolve(uploadedUrl || dataUrl))
                .catch(() => resolve(dataUrl));
            } else {
              resolve(dataUrl);
            }
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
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
  // 1. IN-APP ACTIVE ORGANIZATION BRANDING & SINGLE SWITCHER
  // =========================================================================

  function renderActiveOrgBranding() {
    if (!window.OrgManager) return;
    const activeOrg = window.OrgManager.getActiveOrg();
    if (!activeOrg) return;

    const accessible = getAccessibleOrgsForCurrentUser();
    const canSwitch = accessible.length > 1;
    const color = activeOrg.color || '#4f46e5';

    // 1. Update page title & keep sidebar subtitle static as requested
    document.title = `Meeting · ${activeOrg.name}`;
    const sidebarSub = document.getElementById('sidebarOrgSubtitle');
    if (sidebarSub) {
      sidebarSub.textContent = 'By Computing Entertainer';
    }

    // 2. Sidebar Organization Pill Switcher (Desktop single switcher — hidden when user only has 1 organization)
    const sidebarSlot = document.getElementById('sidebarOrgSwitcherSlot');
    if (sidebarSlot) {
      if (canSwitch) {
        sidebarSlot.classList.remove('hidden');
        sidebarSlot.innerHTML = `
          <button type="button" onclick="openOrgSwitcherModal()"
            class="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-full border border-border/80 bg-background/85 hover:bg-muted/70 hover:border-primary/40 cursor-pointer active:scale-[0.99] transition text-left shadow-2xs">
            ${renderOrgLogoMark(activeOrg, 'w-6 h-6', 'text-[9px]')}
            <div class="min-w-0 flex-1">
              <div class="text-xs font-bold text-foreground truncate leading-tight">${esc(activeOrg.name)}</div>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[9.5px] font-bold leading-none whitespace-nowrap shrink-0"
              style="background-color: ${esc(color)}18; color: ${esc(color)};">
              ${esc(activeOrg.badge || 'องค์กร')}
            </span>
          </button>
        `;
      } else {
        sidebarSlot.classList.add('hidden');
        sidebarSlot.innerHTML = '';
      }
    }

    // 3. Keep mobile header Org Switcher pill permanently hidden (moved to Settings Modal on mobile)
    const mobilePill = document.getElementById('headerOrgSwitcherBtn');
    if (mobilePill) {
      mobilePill.classList.add('hidden');
      mobilePill.classList.remove('inline-flex');
    }

    // 4. Populate Organization Switcher inside Settings Modal (for mobile & convenient switching)
    const settingsOrgSlot = document.getElementById('settingOrgSwitcherSlot');
    if (settingsOrgSlot) {
      if (canSwitch) {
        settingsOrgSlot.classList.remove('hidden');
        settingsOrgSlot.innerHTML = `
          <div class="space-y-2">
            <div class="text-xs font-semibold text-muted-foreground">องค์กรที่กำลังใช้งาน</div>
            <button type="button" onclick="if(typeof closeSettingsModal==='function') closeSettingsModal(); openOrgSwitcherModal();"
              class="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-full border border-border bg-muted/35 hover:bg-muted/70 hover:border-primary/40 transition text-left cursor-pointer active:scale-[0.99]">
              <div class="flex items-center gap-2.5 min-w-0">
                ${renderOrgLogoMark(activeOrg, 'w-8 h-8', 'text-[10px]')}
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground truncate leading-tight">${esc(activeOrg.name)}</div>
                  <div class="text-[11px] text-muted-foreground truncate">แตะเพื่อสลับองค์กร (${accessible.length} องค์กร)</div>
                </div>
              </div>
            </button>
          </div>
        `;
      } else {
        settingsOrgSlot.classList.add('hidden');
        settingsOrgSlot.innerHTML = '';
      }
    }

    // Keep unified Settings card visible whenever org switcher OR admin role switcher is available
    const settingsCard = document.getElementById('settingOrgAndRoleCard');
    if (settingsCard) {
      const showCard = canSwitch || Boolean(window.isAdminAuthenticated);
      settingsCard.classList.toggle('hidden', !showCard);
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
              class="px-3.5 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition cursor-pointer shrink-0">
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
        return `
          <button type="button" onclick="${isActive ? 'closeOrgSwitcherModal()' : `window.OrgManager.switchActiveOrganization('${esc(org.id)}')`}"
            class="w-full h-[66px] px-3.5 py-2.5 rounded-2xl border ${isActive ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25' : 'border-border bg-background/70 hover:bg-muted/60 hover:border-primary/40'} transition-all flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] overflow-hidden">
            ${renderOrgLogoMark(org, 'w-10 h-10', 'text-[11px]')}
            <div class="min-w-0 flex-1 overflow-hidden">
              <div class="flex items-center gap-1.5 flex-nowrap min-w-0">
                <span class="text-[13.5px] font-bold text-foreground truncate leading-tight">${esc(org.name)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 leading-none"
                  style="background-color: ${esc(color)}18; color: ${esc(color)};">
                  ${esc(org.badge || 'องค์กร')}
                </span>
              </div>
              <p class="text-[11px] text-muted-foreground truncate mt-0.5 leading-tight">${esc(org.subtitle || 'ระบบจัดการการประชุม')}</p>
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
  // 2. ADMIN ORGANIZATION CRUD UI (Inside /customize) + LOGO UPLOAD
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
      const memberCount = countUsersWithOrgAccess(org.id);

      return `
        <div class="rounded-[24px] border ${isActive ? 'border-primary/60 bg-primary/[0.04] ring-1 ring-primary/15' : 'border-border bg-muted/20'} p-4 flex flex-col justify-between gap-3.5 transition">
          <div class="flex items-start gap-3">
            ${renderOrgLogoMark(org, 'w-12 h-12', 'text-xs')}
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

          <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-border/60 flex-wrap">
            ${isActive
              ? `<span class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0"><i data-lucide="check-circle-2" class="w-3.5 h-3.5 shrink-0"></i> พื้นที่ปัจจุบัน</span>`
              : `<button type="button" onclick="window.OrgManager.switchActiveOrganization('${esc(org.id)}')"
                   class="px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0">
                   <i data-lucide="log-in" class="w-3 h-3 shrink-0"></i>
                   <span>สลับเข้าองค์กรนี้</span>
                 </button>`
            }
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="openAdminOrgEditorModal('${esc(org.id)}')" title="แก้ไของค์กรและโลโก้"
                class="px-3 py-1.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0">
                <i data-lucide="pencil" class="w-3 h-3 shrink-0"></i>
                <span>แก้ไข</span>
              </button>
              ${isProtected
                ? `<span title="องค์กรหลักของระบบ ไม่สามารถลบได้" class="px-2.5 py-1 rounded-full text-[10px] text-muted-foreground bg-muted/60">หลัก</span>`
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

  function updateOrgEditorLogoPreview() {
    const slot = document.getElementById('orgFormLogoPreviewSlot');
    if (!slot) return;
    const name = document.getElementById('orgFormName')?.value || 'องค์กร';
    const shortName = document.getElementById('orgFormShortName')?.value || 'OR';
    slot.innerHTML = renderOrgLogoMark(
      { name, shortName, color: _selectedOrgColor, logoUrl: _draftLogoUrl },
      'w-14 h-14',
      'text-sm'
    );
  }

  function ensureAdminOrgEditorModalDom() {
    let modal = document.getElementById('adminOrgEditorModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'adminOrgEditorModal';
    modal.className = 'fixed inset-0 z-[95] hidden items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
    modal.onclick = (e) => { if (e.target === modal) closeAdminOrgEditorModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-md bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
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
          <!-- Organization Logo Upload & URL Picker -->
          <div class="p-3.5 rounded-2xl bg-muted/35 border border-border space-y-2.5">
            <label class="block text-xs font-bold text-foreground">โลโก้องค์กร (Organization Logo)</label>
            <div class="flex items-center gap-3">
              <div id="orgFormLogoPreviewSlot" class="shrink-0"></div>
              <div class="flex-1 min-w-0 space-y-2">
                <input type="file" id="orgFormLogoFileInput" accept="image/*" class="hidden" onchange="handleAdminOrgLogoUpload(this)" />
                <div class="flex items-center gap-1.5 flex-wrap">
                  <button type="button" onclick="document.getElementById('orgFormLogoFileInput').click()"
                    class="px-3 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer">
                    <i data-lucide="image-plus" class="w-3.5 h-3.5"></i>
                    <span>อัปโหลดโลโก้</span>
                  </button>
                  <button type="button" onclick="clearAdminOrgLogo()"
                    class="px-2.5 py-1.5 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground transition cursor-pointer">
                    ใช้ตัวอักษรย่อ
                  </button>
                </div>
                <input type="text" id="orgFormLogoUrlInput" placeholder="หรือวางลิงก์รูปโลโก้ (/comsan_logo.png, https://...)"
                  oninput="handleAdminOrgLogoUrlInput(this.value)"
                  class="w-full px-3.5 py-1.5 rounded-full bg-background border border-input text-[11px] text-foreground" />
              </div>
            </div>
          </div>

          <div class="space-y-1">
            <label class="block text-xs font-semibold text-muted-foreground" for="orgFormName">ชื่อองค์กร *</label>
            <input type="text" id="orgFormName" required placeholder="เช่น สโมสรนักศึกษา, ชมรมคมสัน, คณะกรรมการ..."
              oninput="updateOrgEditorLogoPreview()"
              class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-muted-foreground" for="orgFormShortName">ชื่อย่อ (Short Code) *</label>
              <input type="text" id="orgFormShortName" required placeholder="เช่น SMO CP"
                oninput="updateOrgEditorLogoPreview()"
                class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
            </div>
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-muted-foreground" for="orgFormBadge">ประเภทองค์กร</label>
              <input type="text" id="orgFormBadge" placeholder="เช่น สโมสร, ชมรม" value="องค์กร"
                class="w-full px-4 py-2.5 rounded-full bg-background border border-input text-sm text-foreground" />
            </div>
          </div>

          <div class="space-y-1">
            <label class="block text-xs font-semibold text-muted-foreground" for="orgFormMemberPrefix">รหัสนำหน้าสมาชิก (Member ID Prefix) *</label>
            <div class="flex items-center gap-2">
              <input type="text" id="orgFormMemberPrefix" required maxlength="10" placeholder="เช่น COMSAN, SMO, CP"
                oninput="this.value=this.value.toUpperCase().replace(/[^A-Z0-9]/g,''); var p=document.getElementById('orgFormPrefixExample'); if(p) p.textContent=(this.value||'ORG')+'-01';"
                class="flex-1 px-4 py-2.5 rounded-full bg-background border border-input text-sm font-mono uppercase text-foreground" />
              <span id="orgFormPrefixExample" class="h-10 px-3.5 rounded-full bg-primary/10 border border-primary/25 text-primary font-mono text-xs font-bold inline-flex items-center whitespace-nowrap shrink-0">COMSAN-01</span>
            </div>
            <p class="text-[11px] text-muted-foreground pl-1">ใช้เหมือนกันทั้งองค์กร (ตัวอักษรภาษาอังกฤษ A–Z / ตัวเลขเท่านั้น) เพื่อให้ง่ายต่อการดึงและเรียงข้อมูล</p>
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
    updateOrgEditorLogoPreview();
  }

  async function handleAdminOrgLogoUpload(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    try {
      const dataUrl = await compressOrgLogoFile(file);
      _draftLogoUrl = dataUrl;
      const urlInput = document.getElementById('orgFormLogoUrlInput');
      if (urlInput) {
        urlInput.value = '';
        urlInput.placeholder = 'ใช้โลโก้ที่อัปโหลดแล้ว (วาง URL ใหม่เพื่อแทนที่)';
      }
      updateOrgEditorLogoPreview();
      toast('อัปโหลดโลโก้องค์กรแล้ว กด "บันทึกองค์กร" เพื่อใช้งานจริง', 'success');
    } catch (err) {
      toast(err?.message || 'ไม่สามารถอัปโหลดโลโก้ได้', 'error');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  }

  function handleAdminOrgLogoUrlInput(val) {
    _draftLogoUrl = String(val || '').trim();
    updateOrgEditorLogoPreview();
  }

  function clearAdminOrgLogo() {
    _draftLogoUrl = '';
    const urlInput = document.getElementById('orgFormLogoUrlInput');
    if (urlInput) {
      urlInput.value = '';
      urlInput.placeholder = 'หรือวางลิงก์รูปโลโก้ (/comsan_logo.png, https://...)';
    }
    updateOrgEditorLogoPreview();
  }

  function openAdminOrgEditorModal(orgId) {
    const modal = ensureAdminOrgEditorModalDom();
    const titleEl = document.getElementById('adminOrgEditorTitle');
    const nameEl = document.getElementById('orgFormName');
    const shortEl = document.getElementById('orgFormShortName');
    const prefixEl = document.getElementById('orgFormMemberPrefix');
    const prefixExampleEl = document.getElementById('orgFormPrefixExample');
    const badgeEl = document.getElementById('orgFormBadge');
    const subEl = document.getElementById('orgFormSubtitle');
    const logoUrlEl = document.getElementById('orgFormLogoUrlInput');

    if (orgId && window.OrgManager) {
      const org = window.OrgManager.getOrgById(orgId);
      const curPrefix = window.OrgManager.getOrgIdPrefix ? window.OrgManager.getOrgIdPrefix(org) : (org.memberIdPrefix || 'ORG');
      _editingOrgId = org.id;
      _selectedOrgColor = org.color || '#4f46e5';
      _draftLogoUrl = org.logoUrl || '';
      if (titleEl) titleEl.innerHTML = '<i data-lucide="pencil" class="w-4 h-4 text-primary"></i><span>แก้ไขข้อมูลและโลโก้องค์กร</span>';
      if (nameEl) nameEl.value = org.name || '';
      if (shortEl) shortEl.value = org.shortName || '';
      if (prefixEl) prefixEl.value = curPrefix;
      if (prefixExampleEl) prefixExampleEl.textContent = `${curPrefix}-01`;
      if (badgeEl) badgeEl.value = org.badge || 'องค์กร';
      if (subEl) subEl.value = org.subtitle || '';
      if (logoUrlEl) {
        const isData = String(_draftLogoUrl).startsWith('data:image/');
        logoUrlEl.value = isData ? '' : _draftLogoUrl;
        logoUrlEl.placeholder = isData ? 'ใช้โลโก้ที่อัปโหลดอยู่ (วาง URL ใหม่เพื่อแทนที่)' : 'หรือวางลิงก์รูปโลโก้ (/comsan_logo.png, https://...)';
      }
    } else {
      _editingOrgId = null;
      _selectedOrgColor = '#0ea5e9';
      _draftLogoUrl = '';
      if (titleEl) titleEl.innerHTML = '<i data-lucide="plus-circle" class="w-5 h-5 text-primary"></i><span>เพิ่มองค์กรใหม่</span>';
      if (nameEl) nameEl.value = '';
      if (shortEl) shortEl.value = '';
      if (prefixEl) prefixEl.value = '';
      if (prefixExampleEl) prefixExampleEl.textContent = 'ORG-01';
      if (badgeEl) badgeEl.value = 'สโมสร';
      if (subEl) subEl.value = 'วิทยาลัยการคอมพิวเตอร์ มหาวิทยาลัยขอนแก่น';
      if (logoUrlEl) {
        logoUrlEl.value = '';
        logoUrlEl.placeholder = 'หรือวางลิงก์รูปโลโก้ (/comsan_logo.png, https://...)';
      }
    }

    renderOrgColorSwatches();
    updateOrgEditorLogoPreview();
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
    const rawPrefix = (document.getElementById('orgFormMemberPrefix')?.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    const memberIdPrefix = rawPrefix || shortName.split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ORG';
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
          target.memberIdPrefix = memberIdPrefix;
          target.badge = badge || 'องค์กร';
          target.subtitle = subtitle;
          target.color = _selectedOrgColor || target.color;
          target.logoUrl = _draftLogoUrl || '';
        }
      } else {
        const newId = window.OrgManager.slugifyOrgId(shortName || name);
        nextList.push({
          id: newId,
          name,
          shortName,
          memberIdPrefix,
          badge: badge || 'องค์กร',
          subtitle,
          color: _selectedOrgColor || '#0ea5e9',
          logoUrl: _draftLogoUrl || '',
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
      if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager(true);
      if (typeof window.renderAll === 'function') window.renderAll();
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

  document.addEventListener('DOMContentLoaded', () => {
    renderActiveOrgBranding();
    if (window.OrgManager && typeof window.OrgManager.fetchOrganizationsFromCloud === 'function') {
      window.OrgManager.fetchOrganizationsFromCloud().then(() => {
        renderActiveOrgBranding();
        renderAdminOrganizationsCard();
      }).catch(() => {});
    }
  });

  window.renderOrgLogoMark = renderOrgLogoMark;
  window.renderActiveOrgBranding = renderActiveOrgBranding;
  window.openOrgSwitcherModal = openOrgSwitcherModal;
  window.closeOrgSwitcherModal = closeOrgSwitcherModal;
  window.initAdminOrganizationsUI = initAdminOrganizationsUI;
  window.renderAdminOrganizationsCard = renderAdminOrganizationsCard;
  window.openAdminOrgEditorModal = openAdminOrgEditorModal;
  window.closeAdminOrgEditorModal = closeAdminOrgEditorModal;
  window.selectAdminOrgColor = selectAdminOrgColor;
  window.updateOrgEditorLogoPreview = updateOrgEditorLogoPreview;
  window.handleAdminOrgLogoUpload = handleAdminOrgLogoUpload;
  window.handleAdminOrgLogoUrlInput = handleAdminOrgLogoUrlInput;
  window.clearAdminOrgLogo = clearAdminOrgLogo;
  window.saveAdminOrgEditorForm = saveAdminOrgEditorForm;
  window.deleteAdminOrganization = deleteAdminOrganization;
})();
