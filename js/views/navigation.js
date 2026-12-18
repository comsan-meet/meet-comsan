/**
 * COMSAN Meeting System - Navigation View Controller (Comsan Choice Unified Sister-Site Edition)
 */

function syncSidebarTopOffset() {
  const sidebar = document.getElementById('appSidebar');
  if (sidebar) {
    sidebar.style.paddingTop = '0px';
  }
}

function updateChatFloatingButtons() {
  const adminFloatBtn = document.getElementById('adminMobileChatFloatBtnWrapper');
  const userFloatBtn = document.getElementById('userChatFloatBtnWrapper');
  const authScreen = document.getElementById('authScreen');
  const isAuthVisible = authScreen && !authScreen.classList.contains('hidden');
  const isAdminLogged = Boolean(window.isAdminAuthenticated);
  const isUserLogged = Boolean(window.isUserAuthenticated) && Boolean(window.currentUserId);
  const isAuthenticated = isAdminLogged || isUserLogged;

  if (!isAuthenticated || isAuthVisible) {
    if (adminFloatBtn) adminFloatBtn.classList.add('hidden');
    if (userFloatBtn) userFloatBtn.classList.add('hidden');
    return;
  }

  if (window.currentRole === 'ADMIN') {
    if (userFloatBtn) userFloatBtn.classList.add('hidden');
    if (adminFloatBtn) {
      if (window.activeAdminTab === 'CHAT' || !window.isAdminAuthenticated) {
        adminFloatBtn.classList.add('hidden');
      } else {
        adminFloatBtn.classList.remove('hidden');
      }
    }
  } else {
    if (adminFloatBtn) adminFloatBtn.classList.add('hidden');
    if (userFloatBtn) {
      const isMobile = window.innerWidth < 768;
      if (window.activeUserTab !== 'CHAT' && !isMobile) {
        userFloatBtn.classList.remove('hidden');
      } else {
        userFloatBtn.classList.add('hidden');
      }
    }
  }
}

function updateSidebarActiveStates() {
  const activeClass = 'sidebar-nav-btn flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 group bg-primary/10 text-primary cursor-pointer';
  const inactiveClass = 'sidebar-nav-btn flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 group text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer';

  const userNavIds = ['HOME', 'VOTE', 'RAISE', 'CHAT', 'PROFILE'];
  const adminNavIds = ['DASHBOARD', 'SETTINGS', 'CHECKIN', 'VOTING', 'QUEUE', 'RANDOM', 'STREAM', 'FILES', 'NOTES', 'CALENDAR', 'AVAILABILITY', 'PROJECTS', 'SUMMARY', 'MEMBERS', 'CUSTOMIZE', 'DATABASE'];

  const isAdminMode = window.currentRole === 'ADMIN';

  // 1. Sidebar User Menu
  userNavIds.forEach(id => {
    const btn = document.getElementById(`uNav_${id}`);
    if (btn) {
      const isActive = !isAdminMode && id === window.activeUserTab;
      btn.className = isActive ? activeClass : inactiveClass;
    }
  });

  // 2. Sidebar Admin Menu
  adminNavIds.forEach(id => {
    const btn = document.getElementById(`aNav_${id}`);
    if (btn) {
      const isActive = isAdminMode && id === window.activeAdminTab;
      btn.className = isActive ? activeClass : inactiveClass;
    }
  });

  // 3. Mobile Bottom Nav (HOME, VOTE, RAISE, CHAT, PROFILE)
  ['HOME', 'VOTE', 'CHAT', 'PROFILE'].forEach(t => {
    const mBtn = document.getElementById(`mNav_${t}`);
    const mPill = document.getElementById(`mNavPill_${t}`);
    const isActive = !isAdminMode && t === window.activeUserTab;
    if (mBtn) {
      mBtn.className = isActive
        ? 'flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 transition-all h-full text-primary'
        : 'flex-1 flex flex-col items-center justify-center gap-1 py-1 px-1 transition-all h-full text-muted-foreground hover:text-foreground';
    }
    if (mPill) {
      mPill.className = 'flex items-center justify-center transition relative';
    }
  });

  const mRaiseBtn = document.getElementById('mNav_RAISE');
  if (mRaiseBtn) {
    const state = window.appState;
    const queue = (state && state.raiseHandQueue) || [];
    const qIdx = queue.findIndex(q => q.userId === window.currentUserId);
    const isInQueue = qIdx !== -1;
    const isSpeaker = state && state.activeSpeaker === window.currentUserId;
    const isRaiseActive = !isAdminMode && window.activeUserTab === 'RAISE';

    if (isInQueue) {
      if (qIdx === 0 || isSpeaker) {
        // ถึงคิวแล้ว / เป็นผู้พูด -> สีเขียว
        mRaiseBtn.className = `absolute -top-5 inset-x-0 mx-auto w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 bg-emerald-500 text-white active:scale-95 shadow-[0_4px_16px_rgba(16,185,129,0.5)] ring-4 ring-emerald-400/40 animate-pulse cursor-pointer ${isRaiseActive ? 'ring-offset-2 ring-offset-background' : ''}`;
      } else {
        // กำลังรอคิว -> สีเหลือง
        mRaiseBtn.className = `absolute -top-5 inset-x-0 mx-auto w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 bg-amber-500 text-slate-950 active:scale-95 shadow-[0_4px_16px_rgba(245,158,11,0.45)] ring-4 ring-amber-400/30 cursor-pointer ${isRaiseActive ? 'ring-offset-2 ring-offset-background' : ''}`;
      }
    } else {
      // ไม่ได้ยกมือ -> สีเดิม
      mRaiseBtn.className = isRaiseActive
        ? 'absolute -top-5 inset-x-0 mx-auto w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 bg-primary text-primary-foreground active:scale-95 shadow-[0_4px_14px_hsl(var(--primary)/0.35)] ring-2 ring-primary ring-offset-2 ring-offset-background cursor-pointer'
        : 'absolute -top-5 inset-x-0 mx-auto w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 bg-primary text-primary-foreground active:scale-95 shadow-[0_4px_14px_hsl(var(--primary)/0.25)] hover:scale-105 cursor-pointer';
    }
  }
}

function updateSidebarVisibility() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const mobileBottomNav = document.getElementById('mobileBottomNav');
  const mobileHeader = document.getElementById('mobileHeader');
  const desktopHeader = document.getElementById('desktopMainHeader');
  const sidebarUser = document.getElementById('sidebarUserMenu');
  const sidebarAdmin = document.getElementById('sidebarAdminMenu');
  const authScreen = document.getElementById('authScreen');
  const appLayout = document.getElementById('appLayout');

  const isDesktop = window.innerWidth >= 768;
  const isAdminLogged = Boolean(window.isAdminAuthenticated);
  const isUserLogged = Boolean(window.isUserAuthenticated) && Boolean(window.currentUserId);
  const isAuthenticated = isAdminLogged || isUserLogged;

  // 1. Not authenticated -> redirect to /auth
  if (!isAuthenticated) {
    const searchParams = window.location.search || '';
    window.location.replace('/auth' + searchParams);
    return;
  }

  // 2. Authenticated -> show App Layout
  if (authScreen) authScreen.classList.add('hidden');
  if (appLayout) {
    appLayout.classList.remove('hidden');
    appLayout.classList.add('flex');
  }

  // Toggle User vs Admin menus in sidebar based on currentRole
  if (window.currentRole === 'ADMIN') {
    if (sidebarAdmin) sidebarAdmin.classList.remove('hidden');
    if (sidebarUser) sidebarUser.classList.add('hidden');
  } else {
    if (sidebarUser) sidebarUser.classList.remove('hidden');
    if (sidebarAdmin) sidebarAdmin.classList.add('hidden');
  }

  const isChatActive = (window.currentRole === 'ADMIN' && window.activeAdminTab === 'CHAT') ||
                       (window.currentRole !== 'ADMIN' && window.activeUserTab === 'CHAT');

  document.body.classList.toggle('chat-open', isChatActive);
  if (isChatActive) {
    window.scrollTo(0, 0);
  }

  if (isDesktop) {
    // Desktop layout
    if (mobileHeader) {
      mobileHeader.classList.add('hidden');
      mobileHeader.classList.remove('flex');
    }
    if (mobileBottomNav) {
      mobileBottomNav.classList.add('hidden');
      mobileBottomNav.classList.remove('flex');
    }
    if (desktopHeader) {
      if (isChatActive) {
        desktopHeader.classList.add('hidden');
        desktopHeader.classList.remove('flex');
      } else {
        desktopHeader.classList.remove('hidden');
        desktopHeader.classList.add('flex');
      }
    }
    if (sidebar) {
      if (isChatActive) {
        sidebar.classList.add('hidden');
        sidebar.classList.remove('flex', 'md:flex');
      } else {
        sidebar.classList.remove('hidden', 'mobile-drawer-open');
        sidebar.classList.add('flex', 'md:flex');
        sidebar.classList.toggle('sidebar-collapsed', !!window.isSidebarCollapsed);
      }
    }
    const desktopExpandBtn = document.getElementById('btnDesktopSidebarExpand');
    if (desktopExpandBtn) {
      const showExpand = !isChatActive && !!window.isSidebarCollapsed;
      desktopExpandBtn.classList.toggle('hidden', !showExpand);
      desktopExpandBtn.classList.toggle('inline-flex', showExpand);
    }
    const desktopCollapseBtn = document.getElementById('btnDesktopSidebarCollapse');
    if (desktopCollapseBtn) {
      desktopCollapseBtn.classList.remove('hidden');
      desktopCollapseBtn.classList.add('inline-flex');
    }
    if (backdrop) {
      backdrop.classList.remove('is-visible');
    }
  } else {
    // Mobile layout: Unified clean Aura header (#desktopMainHeader) for BOTH User and Admin modes!
    if (desktopHeader) {
      if (isChatActive) {
        desktopHeader.classList.add('hidden');
        desktopHeader.classList.remove('flex');
      } else {
        desktopHeader.classList.remove('hidden');
        desktopHeader.classList.add('flex');
      }
    }
    if (mobileHeader) {
      mobileHeader.classList.add('hidden');
      mobileHeader.classList.remove('flex');
    }
    const headerAdminMenuBtn = document.getElementById('btnHeaderMobileAdminMenu');
    if (headerAdminMenuBtn) {
      if (window.currentRole === 'ADMIN' && !isChatActive) {
        headerAdminMenuBtn.classList.remove('hidden');
        headerAdminMenuBtn.classList.add('inline-flex');
      } else {
        headerAdminMenuBtn.classList.add('hidden');
        headerAdminMenuBtn.classList.remove('inline-flex');
      }
    }
    if (mobileBottomNav) {
      if (isChatActive || window.currentRole === 'ADMIN') {
        mobileBottomNav.classList.add('hidden');
        mobileBottomNav.classList.remove('flex');
      } else {
        mobileBottomNav.classList.remove('hidden');
        mobileBottomNav.classList.add('flex');
      }
    }
    const desktopExpandBtn = document.getElementById('btnDesktopSidebarExpand');
    if (desktopExpandBtn) {
      desktopExpandBtn.classList.add('hidden');
      desktopExpandBtn.classList.remove('inline-flex');
    }
    const desktopCollapseBtn = document.getElementById('btnDesktopSidebarCollapse');
    if (desktopCollapseBtn) {
      desktopCollapseBtn.classList.add('hidden');
      desktopCollapseBtn.classList.remove('inline-flex');
    }
    if (sidebar) {
      sidebar.classList.remove('sidebar-collapsed', 'hidden');
      sidebar.classList.add('flex');
      if (window.isMobileSidebarOpen && !isChatActive) {
        sidebar.classList.add('mobile-drawer-open');
        if (backdrop) backdrop.classList.add('is-visible');
      } else {
        sidebar.classList.remove('mobile-drawer-open');
        if (backdrop) backdrop.classList.remove('is-visible');
      }
    }
  }

  const mobileToggleBtn = document.getElementById('btnMobileSidebarToggle');
  if (mobileToggleBtn) {
    mobileToggleBtn.classList.remove('hidden');
    mobileToggleBtn.classList.add('flex');
  }

  updateSidebarActiveStates();
  updateSidebarProfile();
  updateHeaderRoleSwitcherVisibility();
  updateChatFloatingButtons();
}

function updateSidebarProfile() {
  updateDesktopHeader();
  const nameEl = document.getElementById('sidebarProfileName');
  const roleEl = document.getElementById('sidebarProfileRole');
  const initialEl = document.getElementById('sidebarUserInitials');
  const verified = document.getElementById('sidebarVerifiedIcon');
  const avatarContainer = document.getElementById('sidebarAvatarContainer');

  if (!nameEl) return;

  const userId = window.currentUserId;
  const state = window.appState;
  const me = state && (state.users || []).find(u => u.id === userId);

  if (window.currentRole === 'ADMIN') {
    nameEl.textContent = 'ผู้ดูแลระบบ';
    if (roleEl) roleEl.textContent = me ? `${me.nickname || me.firstName} • ผู้ดำเนินการ` : 'ผู้ดำเนินการประชุม (ADMIN)';
    if (initialEl) initialEl.textContent = me ? (me.nickname || me.firstName || 'A').charAt(0) : 'A';
    if (avatarContainer && typeof window.updateAvatarElement === 'function') {
      window.updateAvatarElement(avatarContainer, me || { nickname: 'ADMIN', id: 'ADMIN' });
    }
    if (verified) verified.classList.remove('hidden');
    return;
  }

  if (me) {
    const displayPos = (typeof window.getMemberPosition === 'function')
      ? window.getMemberPosition(me)
      : (me.position || 'ผู้เข้าร่วมประชุม');
    nameEl.textContent = me.nickname ? `${me.nickname} (${me.firstName})` : me.id;
    if (roleEl) roleEl.textContent = displayPos;
    if (initialEl) initialEl.textContent = (me.nickname || me.firstName || 'U').charAt(0);
    if (avatarContainer && typeof window.updateAvatarElement === 'function') {
      window.updateAvatarElement(avatarContainer, me);
    }
    if (verified) {
      verified.classList.remove('hidden');
    }
  } else {
    nameEl.textContent = 'Comsan Official';
    if (roleEl) roleEl.textContent = 'ผู้ดูแลระบบ';
    if (initialEl) initialEl.textContent = 'C';
    if (avatarContainer && typeof window.updateAvatarElement === 'function') {
      window.updateAvatarElement(avatarContainer, 'C');
    }
    if (verified) verified.classList.remove('hidden');
  }
}

function updateDesktopHeader() {
  const titleEl = document.getElementById('desktopHeadingTitle');
  const subEl = document.getElementById('desktopHeadingSubtitle');
  const primaryBtn = document.getElementById('headerPrimaryActionBtn');
  const primaryLabel = document.getElementById('headerPrimaryActionLabel');
  if (!titleEl) return;

  const totalMembers = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users.length : 60;

  if (window.currentRole === 'ADMIN') {
    const adminTitles = {
      DASHBOARD: ['จัดการการประชุม', 'ควบคุมสถานะการประชุม วาระ และภาพรวมแบบเรียลไทม์'],
      CHAT: ['ห้องแชททางการ (Admin)', 'ติดต่อสื่อสารกับสมาชิกและห้องประชุมรวมในฐานะผู้ดำเนินการ'],
      CHECKIN: ['เช็คชื่อผู้เข้าร่วม', 'สแกน QR Code และตรวจสอบสถานะการเข้าร่วมประชุม'],
      VOTING: ['สร้างการลงคะแนน', 'เปิดญัตติใหม่และควบคุมการลงมติในที่ประชุม'],
      QUEUE: ['คิวผู้ขอพูด', 'จัดลำดับผู้ยกมือขออภิปรายและจับเวลา'],
      CALENDAR: ['จัดการปฏิทิน', 'เพิ่มและแก้ไขกำหนดการประชุมขององค์กร'],
      AVAILABILITY: ['ตารางเรียน & เวลาว่าง', 'วิเคราะห์ช่วงเวลาว่างของสมาชิกแยกตามสาขา ชั้นปี และรายบุคคล'],
      PROJECTS: ['โครงการของชมรม', 'จัดการและติดตามความคืบหน้าโครงการ เล่มโครงการ งบประมาณ และผู้เกี่ยวข้อง'],
      FILES: ['จัดการเอกสาร', 'อัปโหลดเอกสารประกอบการประชุมสำหรับสมาชิก'],
      STREAM: ['ตั้งค่าถ่ายทอดสด', 'จัดการลิงก์สัญญาณภาพสดและห้องประชุมออนไลน์'],
      MEMBERS: ['จัดการบัญชีผู้ใช้', `อนุมัติคำขอสร้างบัญชี แก้ไขข้อมูล และจัดการสิทธิ์สมาชิก (${totalMembers} บัญชี)`],
      NOTES: ['โน้ตสรุปสมาชิก', 'ตรวจสอบบันทึกการประชุมที่สมาชิกส่งเข้ามา'],
      RANDOM: ['วงล้อสุ่มชื่อ', 'สุ่มชื่อสมาชิกในที่ประชุมพร้อมเอฟเฟกต์เสียง'],
      SUMMARY: ['ประวัติและสรุปผล', 'รายงานผลการประชุมและส่งออกข้อมูล'],
      SETTINGS: ['ตั้งค่าระบบ', 'จัดการรหัสผ่านและการตั้งค่าผู้ดูแลระบบ'],
      CUSTOMIZE: ['ปรับแต่งระบบ', 'ปรับแต่งหน้าต้อนรับบนมือถือ ภาพพื้นหลัง และข้อความของระบบ'],
      DATABASE: ['เชื่อมต่อฐานข้อมูล', 'จัดการการเชื่อมต่อ Supabase (Cloud) และ MySQL / MariaDB']
    };
    const [t, s] = adminTitles[window.activeAdminTab] || ['จัดการการประชุม', 'ระบบจัดการการประชุม COMSAN'];
    titleEl.textContent = t;
    if (subEl) subEl.textContent = s;
    if (primaryBtn) {
      primaryBtn.classList.remove('hidden');
      primaryBtn.classList.add('inline-flex');
      if (primaryLabel) primaryLabel.textContent = 'กลับหน้าหลัก';
      primaryBtn.dataset.action = 'BACK_HOME';
    }
    return;
  }

  const currentTab = window.activeUserTab || 'HOME';

  // Find user greeting name for HOME tab
  let greetingName = 'สมาชิก';
  const uid = window.currentUserId;
  if (window.appState && uid) {
    const me = (window.appState.users || []).find(u => u.id === uid);
    if (me) {
      if (me.nickname) {
        greetingName = `คุณ${me.nickname}`;
      } else if (me.name) {
        greetingName = me.name.split(' ')[0];
      }
    }
  }

  const pageMeta = {
    HOME: {
      title: `สวัสดี, ${greetingName}`,
      sub: 'ระบบจัดการการประชุม',
      cta: null
    },
    VOTE: {
      title: 'การลงมติ (โหวต)',
      sub: 'รายการการลงคะแนนทั้งหมดในระบบ',
      cta: null
    },
    RAISE: {
      title: 'ยกมือขอพูด',
      sub: 'ส่งคำขออภิปรายและตรวจสอบลำดับคิวในที่ประชุม',
      cta: null
    },
    CHAT: {
      title: 'แชตห้องประชุม',
      sub: 'พูดคุยแลกเปลี่ยนความคิดเห็นระหว่างการประชุม',
      cta: null
    },
    PROFILE: {
      title: 'โปรไฟล์ของฉัน',
      sub: 'จัดการข้อมูลของคุณ',
      cta: null
    }
  };

  const meta = pageMeta[currentTab] || pageMeta.HOME;
  titleEl.textContent = meta.title;
  titleEl.className = 'text-2xl sm:text-3xl font-medium font-prompt text-foreground truncate';
  if (subEl) {
    subEl.textContent = meta.sub;
    subEl.className = 'text-muted-foreground mt-1 text-xs sm:text-sm md:text-base truncate font-prompt';
  }

  if (primaryBtn) {
    if (meta.cta) {
      primaryBtn.classList.remove('hidden');
      primaryBtn.classList.add('inline-flex');
      if (primaryLabel) primaryLabel.textContent = meta.cta;
      primaryBtn.dataset.action = meta.action || '';
    } else {
      primaryBtn.classList.add('hidden');
      primaryBtn.classList.remove('inline-flex');
      primaryBtn.dataset.action = '';
    }
  }

  if (typeof updateHeaderRoleSwitcherVisibility === 'function') {
    updateHeaderRoleSwitcherVisibility();
  }
}

function toggleSidebarCreateMenu(e) {
  if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
  const dropdown = document.getElementById('sidebarCreateDropdown');
  if (!dropdown) return;
  dropdown.classList.toggle('hidden');
}

// Close sidebar create dropdown on outside click
document.addEventListener('click', (e) => {
  const dropdown = document.getElementById('sidebarCreateDropdown');
  const btn = document.getElementById('sidebarQuickActionBtn');
  if (dropdown && !dropdown.classList.contains('hidden')) {
    if ((!btn || !btn.contains(e.target)) && !dropdown.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  }
});

function handleQuickCreateAction(type) {
  const dropdown = document.getElementById('sidebarCreateDropdown');
  if (dropdown) dropdown.classList.add('hidden');

  if (type === 'VOTE') {
    openAdminSection('VOTING');
  } else if (type === 'MEETING') {
    openAdminSection('DASHBOARD');
  } else if (type === 'EVENT') {
    openAdminSection('CALENDAR');
  }
}

function handleHeaderPrimaryAction(e) {
  const btn = document.getElementById('headerPrimaryActionBtn');
  const action = btn ? btn.dataset.action : '';
  if (action === 'BACK_HOME') {
    openUserSection('HOME');
  } else if (action === 'CREATE_VOTE') {
    openAdminSection('VOTING');
  } else if (action === 'CREATE_EVENT') {
    openAdminSection('CALENDAR');
  } else if (action === 'ADMIN_FILES') {
    openAdminSection('FILES');
  } else {
    toggleSidebarCreateMenu(e);
  }
}

function openUserSection(section) {
  // Admin-only (no member login) -> force member login popup
  if (window.isAdminAuthenticated && !window.isUserAuthenticated) {
    showUserLoginPopup();
    return;
  }
  // Ensure we are in USER role view
  if (window.currentRole === 'ADMIN') {
    window.currentRole = 'USER';
    if (typeof window.setSessionRole === 'function') window.setSessionRole('USER');
    if (typeof updateRoleSwitcherPill === 'function') updateRoleSwitcherPill('USER');
    const adminView = document.getElementById('adminView');
    const userView = document.getElementById('userView');
    if (adminView) adminView.classList.add('hidden');
    if (userView) userView.classList.remove('hidden');
  }

  const toolSubSections = ['SEATS', 'CALENDAR', 'AVAILABILITY', 'PROJECTS', 'NOTE', 'FILES', 'STREAM', 'RANDOM'];

  if (section === 'HOME') {
    switchUserTab('HOME');
  } else if (toolSubSections.includes(section)) {
    window.activeUserToolSubTab = section;
    if (window.activeUserTab !== 'HOME') {
      actuallySwitchUserTab('HOME');
    }
    switchUserToolSubTab(section);
  } else {
    switchUserTab(section);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAdminSection(tab) {
  const targetTab = tab || 'DASHBOARD';
  if (!window.isAdminAuthenticated) {
    window._pendingAdminTabAfterLogin = targetTab;
    if (typeof window.requestAdminAccess === 'function') {
      window.requestAdminAccess();
    }
    return;
  }
  if (window.currentRole !== 'ADMIN') {
    switchRoleView('ADMIN');
  }
  switchAdminTab(targetTab);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleSidebarQuickAction() {
  toggleSidebarCreateMenu();
}

function handleSidebarToggle() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (!sidebar) return;

  if (window.innerWidth < 768) {
    window.isMobileSidebarOpen = !window.isMobileSidebarOpen;
    if (window.isMobileSidebarOpen) {
      sidebar.classList.remove('hidden');
      sidebar.classList.add('flex');
      if (backdrop) backdrop.classList.remove('hidden');
      requestAnimationFrame(() => {
        if (!window.isMobileSidebarOpen) return;
        sidebar.classList.add('mobile-drawer-open');
        if (backdrop) backdrop.classList.add('is-visible');
      });
    } else {
      closeMobileSidebar();
    }
  } else {
    window.isSidebarCollapsed = !window.isSidebarCollapsed;
    sidebar.classList.toggle('sidebar-collapsed', window.isSidebarCollapsed);
    const desktopExpandBtn = document.getElementById('btnDesktopSidebarExpand');
    if (desktopExpandBtn) {
      desktopExpandBtn.classList.toggle('hidden', !window.isSidebarCollapsed);
      desktopExpandBtn.classList.toggle('inline-flex', window.isSidebarCollapsed);
    }
    syncSidebarTopOffset();
  }
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  window.isMobileSidebarOpen = false;
  if (sidebar) {
    sidebar.classList.remove('mobile-drawer-open');
  }
  if (backdrop) {
    backdrop.classList.remove('is-visible');
  }
}

// Smooth swipe-left-to-close gesture on mobile sidebar drawer
(function bindSidebarSwipeClose() {
  if (typeof document === 'undefined') return;
  let startX = 0;
  let startY = 0;
  let tracking = false;
  document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('appSidebar');
    if (!sidebar || sidebar.dataset.swipeBound === '1') return;
    sidebar.dataset.swipeBound = '1';
    sidebar.addEventListener('touchstart', (e) => {
      if (!window.isMobileSidebarOpen || !e.touches || !e.touches[0]) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    sidebar.addEventListener('touchend', (e) => {
      if (!tracking || !e.changedTouches || !e.changedTouches[0]) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = Math.abs(e.changedTouches[0].clientY - startY);
      if (dx < -55 && dy < 70) {
        closeMobileSidebar();
      }
    }, { passive: true });
  });
})();

// =========================================================================
// ADMIN ACCESS VIA SETTINGS & QUICK ROLE SWITCHER
// =========================================================================
function updateRoleSwitcherPill(role, immediate) {
  const currentRole = role || window.currentRole || 'USER';
  const isAdmin = currentRole === 'ADMIN';

  // Desktop
  const glider = document.getElementById('roleSwitcherGlider');
  const btnUser = document.getElementById('btnRoleUser');
  const btnAdmin = document.getElementById('btnRoleAdmin');

  if (glider) {
    if (immediate) {
      glider.style.transition = 'none';
      glider.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
      void glider.offsetHeight;
      glider.style.transition = '';
    } else {
      glider.style.transition = '';
      glider.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
    }
  }

  if (btnUser) {
    btnUser.classList.toggle('text-white', !isAdmin);
    btnUser.classList.toggle('text-muted-foreground', isAdmin);
  }
  if (btnAdmin) {
    btnAdmin.classList.toggle('text-white', isAdmin);
    btnAdmin.classList.toggle('text-muted-foreground', !isAdmin);
  }

  // Mobile
  const gliderMobile = document.getElementById('roleSwitcherGliderMobile');
  const btnUserMobile = document.getElementById('btnRoleUserMobile');
  const btnAdminMobile = document.getElementById('btnRoleAdminMobile');

  if (gliderMobile) {
    if (immediate) {
      gliderMobile.style.transition = 'none';
      gliderMobile.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
      void gliderMobile.offsetHeight;
      gliderMobile.style.transition = '';
    } else {
      gliderMobile.style.transition = '';
      gliderMobile.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
    }
  }

  // Settings Modal Role Switcher
  const gliderSettings = document.getElementById('settingRoleGlider');
  const btnUserSettings = document.getElementById('settingBtnRoleUser');
  const btnAdminSettings = document.getElementById('settingBtnRoleAdmin');
  if (gliderSettings) {
    if (immediate) {
      gliderSettings.style.transition = 'none';
      gliderSettings.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
      void gliderSettings.offsetHeight;
      gliderSettings.style.transition = '';
    } else {
      gliderSettings.style.transition = '';
      gliderSettings.style.transform = isAdmin ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
    }
  }
  if (btnUserSettings) {
    btnUserSettings.classList.toggle('text-white', !isAdmin);
    btnUserSettings.classList.toggle('text-muted-foreground', isAdmin);
  }
  if (btnAdminSettings) {
    btnAdminSettings.classList.toggle('text-white', isAdmin);
    btnAdminSettings.classList.toggle('text-muted-foreground', !isAdmin);
  }
}
window.updateRoleSwitcherPill = updateRoleSwitcherPill;

function updateHeaderRoleSwitcherVisibility() {
  const switcher = document.getElementById('userHeaderRoleSwitcher');
  const titleBox = document.getElementById('desktopMainHeaderTitleBox');
  const mobileSpacer = document.getElementById('desktopMainHeaderMobileLeftSpacer');
  const settingsBtn = document.getElementById('userHeaderSettingsBtn');
  const settingRoleWrap = document.getElementById('settingRoleSwitcherWrap');
  const settingOrgAndRoleCard = document.getElementById('settingOrgAndRoleCard');
  const settingOrgSlot = document.getElementById('settingOrgSwitcherSlot');
  if (!switcher) return;

  const isAdminAuth = Boolean(window.isAdminAuthenticated);
  document.body.classList.remove('has-role-switcher-mobile');

  // Always keep page title visible and settings gear accessible on mobile
  if (titleBox) {
    titleBox.classList.remove('hidden', 'md:block');
  }
  if (mobileSpacer) {
    mobileSpacer.classList.remove('block');
    mobileSpacer.classList.add('hidden');
  }
  if (settingsBtn) {
    settingsBtn.classList.remove('!hidden');
  }

  if (isAdminAuth) {
    const wasHidden = switcher.classList.contains('hidden');
    switcher.classList.remove('hidden');
    switcher.classList.add('grid');
    if (settingRoleWrap) settingRoleWrap.classList.remove('hidden');
    if (wasHidden) {
      updateRoleSwitcherPill(window.currentRole, true);
    }
  } else {
    switcher.classList.add('hidden');
    switcher.classList.remove('grid', 'flex');
    if (settingRoleWrap) settingRoleWrap.classList.add('hidden');
  }

  if (settingOrgAndRoleCard) {
    const hasOrgSwitcher = settingOrgSlot && !settingOrgSlot.classList.contains('hidden');
    settingOrgAndRoleCard.classList.toggle('hidden', !(isAdminAuth || hasOrgSwitcher));
  }
}

function updateSettingsAdminCardState() {
  const adminCard = document.getElementById('settingAdminCard');
  const badge = document.getElementById('settingAdminStatusBadge');
  const loginForm = document.getElementById('settingAdminLoginForm');
  const loggedBox = document.getElementById('settingAdminLoggedBox');
  const passInput = document.getElementById('settingAdminPassInput');
  const errText = document.getElementById('settingAdminErrorText');

  const isAdminAuth = Boolean(window.isAdminAuthenticated);

  // Legacy Admin switch card is replaced by the unified #settingOrgAndRoleCard at top of Settings
  if (adminCard) {
    adminCard.classList.add('hidden');
  }

  if (errText) {
    errText.classList.add('hidden');
    errText.classList.remove('flex');
  }
  if (passInput) passInput.value = '';

  if (badge) {
    if (isAdminAuth) {
      badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 shrink-0';
      badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>เข้าสู่ระบบแล้ว</span>';
    } else {
      badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border border-border shrink-0';
      badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span><span>ยังไม่ได้ล็อกอิน</span>';
    }
  }

  if (isAdminAuth) {
    if (loginForm) loginForm.classList.add('hidden');
    if (loggedBox) {
      loggedBox.classList.remove('hidden');
      loggedBox.classList.add('space-y-3');
    }
  } else {
    if (loginForm) {
      loginForm.classList.remove('hidden');
      loginForm.classList.add('space-y-3');
    }
    if (loggedBox) loggedBox.classList.add('hidden');
  }

  const dbCard = document.getElementById('settingAdminDatabaseCard');
  if (dbCard && (isAdminAuth || window.currentRole === 'ADMIN')) {
    dbCard.classList.remove('hidden');
    if (typeof window.initAdminSupabaseSettingsUI === 'function') {
      window.initAdminSupabaseSettingsUI();
    }
  }

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function toggleSettingAdminPassVis() {
  const input = document.getElementById('settingAdminPassInput');
  const eye = document.getElementById('settingAdminPassEye');
  if (!input) return;

  if (input.type === 'password') {
    input.type = 'text';
    if (eye) eye.setAttribute('data-lucide', 'eye-off');
  } else {
    input.type = 'password';
    if (eye) eye.setAttribute('data-lucide', 'eye');
  }

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function submitAdminLoginFromSettings() {
  const input = document.getElementById('settingAdminPassInput');
  const errText = document.getElementById('settingAdminErrorText');
  const pass = input ? input.value.trim() : '';
  const validPass = window.ADMIN_PASSWORD || (typeof ADMIN_PASSWORD !== 'undefined' ? ADMIN_PASSWORD : 'admincomsan26');

  if (pass === validPass) {
    if (errText) {
      errText.classList.add('hidden');
      errText.classList.remove('flex');
    }
    if (typeof window.setSessionAdmin === 'function') {
      window.setSessionAdmin(true);
    } else {
      window.isAdminAuthenticated = true;
      if (typeof localStorage !== 'undefined') localStorage.setItem('comsan_admin_auth', 'true');
    }

    if (!window.currentUserId) {
      if (typeof window.setSessionUser === 'function') window.setSessionUser('COMSAN-01', false);
      else window.currentUserId = 'COMSAN-01';
    }

    updateSettingsAdminCardState();
    updateHeaderRoleSwitcherVisibility();
    if (typeof closeSettingsModal === 'function') closeSettingsModal();

    window._pendingAdminTabAfterLogin = 'DASHBOARD';
    if (typeof switchRoleView === 'function') {
      switchRoleView('ADMIN', true);
    }
    if (typeof switchAdminTab === 'function') {
      switchAdminTab('DASHBOARD');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (typeof window.showToast === 'function') {
      window.showToast('เข้าสู่ระบบผู้ดูแลระบบ (ADMIN) สำเร็จแล้ว', 'success');
    }
  } else {
    if (errText) {
      errText.classList.remove('hidden');
      errText.classList.add('flex');
    }
    if (input) {
      input.classList.add('border-rose-500', 'focus:ring-rose-500');
      input.focus();
      setTimeout(() => {
        input.classList.remove('border-rose-500', 'focus:ring-rose-500');
      }, 2000);
    }
    if (typeof window.showToast === 'function') {
      window.showToast('รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง', 'error');
    }
  }
}

function logoutAdminFromSettings() {
  window.isDatabaseUnlocked = false;
  if (typeof window.setSessionAdmin === 'function') {
    window.setSessionAdmin(false);
  } else {
    window.isAdminAuthenticated = false;
    if (typeof localStorage !== 'undefined') localStorage.removeItem('comsan_admin_auth');
  }

  if (window.currentRole === 'ADMIN') {
    const hasUser = Boolean(window.isUserAuthenticated && window.currentUserId);
    if (hasUser && typeof switchRoleView === 'function') {
      switchRoleView('USER');
    } else {
      try {
        Object.keys(localStorage).forEach(k => {
          if (k && k.startsWith('sb-') && k.includes('auth-token')) localStorage.removeItem(k);
        });
      } catch (e) {}
      window.location.replace('/auth?logged_out=1');
      return;
    }
  }

  updateSettingsAdminCardState();
  updateHeaderRoleSwitcherVisibility();
  if (typeof updateSidebarVisibility === 'function') updateSidebarVisibility();

  if (typeof window.showToast === 'function') {
    window.showToast('ออกจากระบบ Admin เรียบร้อยแล้ว', 'info');
  }
}

function handleRoleAdminClick() {
  if (window.isAdminAuthenticated) {
    switchRoleView('ADMIN');
  } else {
    if (typeof window.openSettingsModal === 'function') {
      window.openSettingsModal();
    } else if (typeof window.requestAdminAccess === 'function') {
      window.requestAdminAccess();
    }
  }
}

function showUserLoginPopup() {
  const modal = document.getElementById('userLoginPopupModal');
  if (!modal) return;
  const err = document.getElementById('popupUserLoginError');
  const nameInput = document.getElementById('popupUserLoginName');
  const passInput = document.getElementById('popupUserLoginPass');
  if (err) err.classList.add('hidden');
  if (nameInput) nameInput.value = '';
  if (passInput) passInput.value = '';
  if (typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof window.refreshIcons === 'function') window.refreshIcons();
  else if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
  if (nameInput) setTimeout(() => nameInput.focus(), 80);
}

function closeUserLoginPopup() {
  const modal = document.getElementById('userLoginPopupModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function handleUserLoginFromPopup(e) {
  if (e && e.preventDefault) e.preventDefault();
  const nameVal = (document.getElementById('popupUserLoginName')?.value || '').trim();
  const passVal = (document.getElementById('popupUserLoginPass')?.value || '').trim();
  const users = (window.appState && window.appState.users) || [];
  const err = document.getElementById('popupUserLoginError');

  if (!nameVal || !passVal) {
    if (err) {
      err.textContent = 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน';
      err.classList.remove('hidden');
    }
    return;
  }

  const checkNameMatch = (u, input) => {
    if (typeof window.isUserNameMatch === 'function') return window.isUserNameMatch(u, input);
    const low = input.toLowerCase();
    return (u.nickname && u.nickname.toLowerCase() === low) ||
           (u.firstName && u.firstName.toLowerCase() === low) ||
           (u.id && u.id.toLowerCase() === low);
  };
  const checkPassMatch = (u, pass) => {
    if (typeof window.isUserPasswordMatch === 'function') return window.isUserPasswordMatch(u, pass);
    const uPass = String(u.password || '').trim();
    const sid = String(u.studentId || '').trim();
    return Boolean((uPass && pass === uPass) || (sid && pass.toLowerCase() === sid.toLowerCase()));
  };

  const matchedCandidates = users.filter(u => checkNameMatch(u, nameVal));

  if (!matchedCandidates.length) {
    if (err) {
      err.textContent = 'ไม่พบชื่อผู้ใช้งานนี้ กรุณาตรวจสอบชื่อเล่น ชื่อ-นามสกุล หรือรหัสประจำตัว';
      err.classList.remove('hidden');
    }
    return;
  }

  const found = matchedCandidates.find(u => checkPassMatch(u, passVal));

  if (!found) {
    if (err) {
      err.textContent = 'รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง';
      err.classList.remove('hidden');
    }
    return;
  }

  if (found.accountStatus === 'SUSPENDED') {
    if (err) {
      err.textContent = 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ';
      err.classList.remove('hidden');
    }
    return;
  }

  if (typeof window.setSessionUser === 'function') window.setSessionUser(found.id, true);
  else {
    window.currentUserId = found.id;
    window.isUserAuthenticated = true;
    localStorage.setItem('comsan_user_id', found.id);
    localStorage.setItem('comsan_user_auth', 'true');
  }

  closeUserLoginPopup();
  if (typeof window.renderUserQrCode === 'function') window.renderUserQrCode(found.id);
  switchRoleView('USER');
  if (typeof window.showToast === 'function') window.showToast(`สวัสดีคุณ${found.nickname || found.firstName || ''} เข้าสู่ระบบสำเร็จ!`, 'success');
}

function switchRoleView(role, force) {
  if (role === 'ADMIN' && !window.isAdminAuthenticated) {
    if (typeof window.openSettingsModal === 'function') {
      window.openSettingsModal();
    } else if (typeof window.requestAdminAccess === 'function') {
      window.requestAdminAccess();
    }
    return;
  }
  if (role === 'USER' && !window.isUserAuthenticated && !window.isAdminAuthenticated) {
    updateSidebarVisibility();
    return;
  }
  // Admin-only mode: force user login popup instead of silently assigning dummy user
  if (role === 'USER' && !window.isUserAuthenticated && window.isAdminAuthenticated) {
    showUserLoginPopup();
    return;
  }

  const adminViewEl = document.getElementById('adminView');
  const userViewEl = document.getElementById('userView');
  const isViewAlreadyVisible = (role === 'ADMIN' && adminViewEl && !adminViewEl.classList.contains('hidden')) ||
                               (role === 'USER' && userViewEl && !userViewEl.classList.contains('hidden'));

  // If already on the requested role, view is already visible, and not forced, nothing to do
  if (!force && role === window.currentRole && isViewAlreadyVisible) return;

  window.currentRole = role;
  if (typeof window.setSessionRole === 'function') {
    window.setSessionRole(role);
  }

  // 1. Immediately trigger the GPU glider animation (0ms latency!)
  updateRoleSwitcherPill(role, false);

  if (role === 'USER') {
    window.isDatabaseUnlocked = false;
    if (typeof window.closeVersionPasscodeModal === 'function') window.closeVersionPasscodeModal();
    if (typeof window.closeAdminVersionEditModal === 'function') window.closeAdminVersionEditModal();
  }

  const adminView = document.getElementById('adminView');
  const userView = document.getElementById('userView');

  // 2. Instant view toggle
  if (role === 'ADMIN') {
    if (adminView) adminView.classList.remove('hidden');
    if (userView) userView.classList.add('hidden');

    const uChat = document.getElementById('uTab_CHAT');
    if (uChat) uChat.classList.add('hidden');

    const nextAdminTab = window._pendingAdminTabAfterLogin || window.activeAdminTab || 'DASHBOARD';
    window._pendingAdminTabAfterLogin = null;
    switchAdminTab(nextAdminTab);
  } else {
    if (adminView) adminView.classList.add('hidden');
    if (userView) userView.classList.remove('hidden');

    const aChat = document.getElementById('aTab_CHAT');
    if (aChat) aChat.classList.add('hidden');

    switchUserTab(window.activeUserTab || 'HOME', true);
  }

  // Fast UI sync
  updateSidebarVisibility();
  if (typeof window.updateAdminSidebarBadges === 'function' && window.appState) {
    window.updateAdminSidebarBadges(window.appState);
  }

  // 3. Defer background components until AFTER the 200ms glider animation completes
  setTimeout(() => {
    if (role === 'USER' && window.currentUserId && typeof window.renderUserQrCode === 'function') {
      window.renderUserQrCode(window.currentUserId);
    }
    if (typeof window.renderAll === 'function') {
      window.renderAll();
    }
  }, 220);
}

let isChatSplashActive = false;
function showChatSplashScreen(onCovered) {
  const splash = document.getElementById('chatInstagramSplashScreen');
  const logo = document.getElementById('chatInstagramSplashLogo');
  if (!splash || isChatSplashActive) {
    if (typeof onCovered === 'function') onCovered();
    return;
  }

  isChatSplashActive = true;
  splash.style.transition = 'none';
  splash.style.opacity = '1';
  splash.classList.remove('hidden');
  splash.classList.remove('pointer-events-none');
  splash.classList.add('flex');

  if (logo) {
    logo.style.transition = 'transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)';
    logo.style.transform = 'scale(0.92)';
    requestAnimationFrame(() => {
      logo.style.transform = 'scale(1)';
    });
  }

  if (typeof onCovered === 'function') {
    setTimeout(onCovered, 50);
  }

  setTimeout(() => {
    splash.style.transition = 'opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)';
    splash.style.opacity = '0';

    setTimeout(() => {
      splash.classList.add('hidden');
      splash.classList.remove('flex');
      splash.classList.add('pointer-events-none');
      splash.style.transition = '';
      if (logo) {
        logo.style.transition = '';
        logo.style.transform = '';
      }
      isChatSplashActive = false;
    }, 300);
  }, 1300);
}

// --- URL Routing & History Management ---
const ADMIN_TAB_TO_PATH = {
  DASHBOARD: '/dashboard',
  SETTINGS: '/setconference',
  CHECKIN: '/checkin',
  VOTING: '/voting',
  QUEUE: '/queue',
  RANDOM: '/random',
  STREAM: '/stream',
  FILES: '/files',
  NOTES: '/notes',
  CALENDAR: '/calendar',
  AVAILABILITY: '/availability',
  PROJECTS: '/projects',
  SUMMARY: '/summary',
  MEMBERS: '/members',
  CUSTOMIZE: '/customize',
  DATABASE: '/database',
  CHAT: '/chat'
};

const USER_TAB_TO_PATH = {
  HOME: '/home',
  VOTE: '/vote',
  RAISE: '/raise',
  CHAT: '/chat',
  PROFILE: '/profile'
};

const USER_TOOL_TO_PATH = {
  FILES: '/files',
  STREAM: '/stream',
  NOTE: '/notes',
  CALENDAR: '/calendar',
  AVAILABILITY: '/availability',
  PROJECTS: '/projects',
  SEATS: '/seats',
  RANDOM: '/random'
};

function updateBrowserUrl(path) {
  if (!path) return;
  try {
    const currentPath = window.location.pathname || '/';
    if (currentPath.toLowerCase() === path.toLowerCase()) return;
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    if (window.history && window.history.pushState) {
      window.history.pushState({ path }, '', path + search + hash);
    }
  } catch (e) {
    console.warn('updateBrowserUrl error:', e);
  }
}

function switchUserTab(tab, skipRenderAll, updateUrl = true) {
  if (tab === 'CHAT' && window.currentRole === 'ADMIN') {
    switchAdminTab('CHAT', updateUrl);
    return;
  }

  // Support aliases for subtabs
  const toolSubTabs = ['FILES', 'STREAM', 'NOTE', 'CALENDAR', 'AVAILABILITY', 'PROJECTS', 'SEATS', 'RANDOM'];
  if (toolSubTabs.includes(tab)) {
    window.activeUserToolSubTab = tab;
    switchUserTab('HOME', skipRenderAll, false);
    switchUserToolSubTab(tab, updateUrl);
    return;
  }

  if (tab === 'CHAT' && window.activeUserTab !== 'CHAT') {
    showChatSplashScreen(() => {
      actuallySwitchUserTab('CHAT', skipRenderAll, updateUrl);
    });
    return;
  }
  if (tab === 'HOME' && !window.activeUserToolSubTab) {
    window.activeUserToolSubTab = 'FILES';
  }
  actuallySwitchUserTab(tab, skipRenderAll, updateUrl);
}

function actuallySwitchUserTab(tab, skipRenderAll, updateUrl = true) {
  if (window.isAdminAuthenticated && !window.isUserAuthenticated) {
    showUserLoginPopup();
    return;
  }
  window.activeUserTab = tab;
  const tabs = ['HOME', 'VOTE', 'RAISE', 'CHAT', 'PROFILE'];

  tabs.forEach(t => {
    const sec = document.getElementById(`uTab_${t}`);
    if (sec) sec.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'CHAT') {
    const aChat = document.getElementById('aTab_CHAT');
    if (aChat) aChat.classList.add('hidden');
    const uChat = document.getElementById('uTab_CHAT');
    if (uChat) uChat.classList.remove('hidden');
  }

  if (tab === 'HOME') {
    const subTab = window.activeUserToolSubTab || 'FILES';
    switchUserToolSubTab(subTab, false);
    if (updateUrl !== false) {
      updateBrowserUrl('/home');
    }
  } else if (updateUrl !== false) {
    const targetPath = USER_TAB_TO_PATH[tab] || '/home';
    updateBrowserUrl(targetPath);
  }

  const isMobile = window.innerWidth < 768;
  const mobileBottomNav = document.getElementById('mobileBottomNav');
  const mobileHeader = document.getElementById('mobileHeader');

  if (tab === 'CHAT') {
    const b1 = document.getElementById('floatingChatBadge');
    const b2 = document.getElementById('uBadge_CHAT');
    const ub = document.getElementById('userDesktopChatBadge');
    if (b1) b1.classList.add('hidden');
    if (b2) b2.classList.add('hidden');
    if (ub) ub.classList.add('hidden');
    if (typeof window.closeIgChatRoom === 'function') window.closeIgChatRoom();
    if (typeof window.renderFloatingChat === 'function') window.renderFloatingChat(true);

    if (isMobile) {
      if (mobileBottomNav) {
        mobileBottomNav.classList.add('hidden');
        mobileBottomNav.classList.remove('flex');
      }
      if (mobileHeader) {
        mobileHeader.classList.add('hidden');
        mobileHeader.classList.remove('flex');
      }
    }
  } else {
    if (isMobile) {
      if (mobileBottomNav && window.currentRole !== 'ADMIN') {
        mobileBottomNav.classList.remove('hidden');
        mobileBottomNav.classList.add('flex');
      }
      if (mobileHeader) {
        mobileHeader.classList.add('hidden');
        mobileHeader.classList.remove('flex');
      }
    }
  }

  if (tab === 'HOME') {
    if (typeof window.startRecommendedCarousel === 'function') window.startRecommendedCarousel();
    if (typeof window.renderTodayEventsBanner === 'function') window.renderTodayEventsBanner();
    if (window.currentUserId && typeof window.renderUserQrCode === 'function') {
      window.renderUserQrCode(window.currentUserId);
    }
  } else {
    if (typeof window.stopRecommendedCarousel === 'function') window.stopRecommendedCarousel();
  }

  closeMobileSidebar();
  updateSidebarVisibility();
  updateDesktopHeader();
  updateChatFloatingButtons();
  if (!skipRenderAll && typeof window.renderAll === 'function') window.renderAll();
}

function switchUserToolSubTab(subTab, updateUrl = true) {
  const targetSub = subTab || 'FILES';
  window.activeUserToolSubTab = targetSub;

  if (window.activeUserTab !== 'HOME') {
    window.activeUserTab = 'HOME';
    ['HOME', 'VOTE', 'RAISE', 'CHAT', 'PROFILE'].forEach(t => {
      const sec = document.getElementById(`uTab_${t}`);
      if (sec) sec.classList.toggle('hidden', t !== 'HOME');
    });
  }

  if (updateUrl !== false) {
    const targetPath = USER_TOOL_TO_PATH[targetSub] || '/home';
    updateBrowserUrl(targetPath);
  }

  ['FILES', 'STREAM', 'NOTE', 'CALENDAR', 'AVAILABILITY', 'PROJECTS', 'SEATS', 'RANDOM'].forEach(st => {
    const sec = document.getElementById(`uToolSec_${st}`);
    const btn = document.getElementById(`uToolBtn_${st}`);
    if (sec) sec.classList.toggle('hidden', st !== targetSub);
    if (btn) {
      btn.className = st === targetSub
        ? 'flex-1 min-w-max lg:min-w-0 lg:flex-initial lg:col-span-1 py-2.5 px-3 sm:px-3 lg:px-1.5 xl:px-3 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 sm:gap-2 bg-card text-primary shadow-xs border border-primary/30 ring-1 ring-primary/20 cursor-pointer whitespace-nowrap'
        : 'flex-1 min-w-max lg:min-w-0 lg:flex-initial lg:col-span-1 py-2.5 px-3 sm:px-3 lg:px-1.5 xl:px-3 rounded-xl text-xs font-medium transition flex items-center justify-center gap-1.5 sm:gap-2 bg-card/70 hover:bg-card text-muted-foreground hover:text-foreground border border-border/70 hover:border-border shadow-2xs cursor-pointer whitespace-nowrap';
      if (st === targetSub && typeof btn.scrollIntoView === 'function') {
        try { btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); } catch (e) {}
      }
    }
  });

  if (targetSub === 'NOTE') {
    const uid = window.currentUserId;
    if (window.appState && uid) {
      const me = (window.appState.users || []).find(u => u.id === uid);
      if (me && me.note) {
        if (typeof window.loadUserNoteToEditor === 'function') {
          window.loadUserNoteToEditor(me.note);
        } else {
          const noteTa = document.getElementById('userNoteTextarea');
          if (noteTa) noteTa.value = me.note;
        }
      }
    }
  } else if (targetSub === 'STREAM') {
    if (typeof window.renderStreamSection === 'function') window.renderStreamSection();
  } else if (targetSub === 'FILES') {
    if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
  } else if (targetSub === 'SEATS') {
    if (typeof window.renderParliamentSeats === 'function') window.renderParliamentSeats();
  } else if (targetSub === 'RANDOM') {
    if (typeof window.rebuildRandomMemberPool === 'function') window.rebuildRandomMemberPool();
  } else if (targetSub === 'CALENDAR') {
    if (typeof window.renderUserCalendarSection === 'function') window.renderUserCalendarSection();
  } else if (targetSub === 'AVAILABILITY') {
    if (typeof window.renderUserAvailabilitySection === 'function') window.renderUserAvailabilitySection();
  } else if (targetSub === 'PROJECTS') {
    if (typeof window.renderUserProjectsSection === 'function') window.renderUserProjectsSection();
  }

  updateSidebarActiveStates();
  updateDesktopHeader();
  if (typeof window.refreshIcons === 'function') window.refreshIcons();
}

window.isDatabaseUnlocked = false;

function openDatabaseUnlockModal() {
  const modal = document.getElementById('databaseUnlockModal');
  const input = document.getElementById('databaseUnlockPassInput');
  const err = document.getElementById('databaseUnlockError');
  if (err) err.classList.add('hidden');
  if (input) {
    input.value = '';
    input.classList.remove('border-destructive');
  }
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => { if (input) input.focus(); }, 100);
  }
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons();
  }
}

function closeDatabaseUnlockModal() {
  const modal = document.getElementById('databaseUnlockModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function handleDatabaseUnlock(e) {
  if (e && e.preventDefault) e.preventDefault();
  const input = document.getElementById('databaseUnlockPassInput');
  const err = document.getElementById('databaseUnlockError');
  const pass = input ? input.value.trim() : '';
  const validPass = window.ADMIN_PASSWORD || (typeof ADMIN_PASSWORD !== 'undefined' ? ADMIN_PASSWORD : 'admincomsan26');

  if (pass === validPass) {
    window.isDatabaseUnlocked = true;
    closeDatabaseUnlockModal();
    actuallySwitchAdminTab('DATABASE');
    if (typeof showToast === 'function') {
      showToast('ปลดล็อกหน้าจัดการฐานข้อมูลสำเร็จ', 'success');
    }
  } else {
    if (err) err.classList.remove('hidden');
    if (input) {
      input.classList.add('border-destructive');
      input.focus();
    }
    if (typeof showToast === 'function') {
      showToast('รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง! กรุณาลองใหม่อีกครั้ง', 'error');
    }
  }
}

function lockDatabaseTab() {
  window.isDatabaseUnlocked = false;
  actuallySwitchAdminTab('SETTINGS');
  if (typeof showToast === 'function') {
    showToast('ล็อกหน้าจัดการฐานข้อมูลเรียบร้อยแล้ว', 'info');
  }
}

function switchAdminTab(tab, updateUrl = true) {
  if (tab === 'DATABASE' && !window.isDatabaseUnlocked) {
    openDatabaseUnlockModal();
    return;
  }
  if (tab === 'CHAT' && window.activeAdminTab !== 'CHAT') {
    showChatSplashScreen(() => {
      actuallySwitchAdminTab('CHAT', updateUrl);
    });
    return;
  }
  actuallySwitchAdminTab(tab, updateUrl);
}

function actuallySwitchAdminTab(tab, updateUrl = true) {
  if (tab === 'DATABASE' && !window.isDatabaseUnlocked) {
    openDatabaseUnlockModal();
    return;
  }
  window.activeAdminTab = tab;
  ['DASHBOARD', 'CHAT', 'SETTINGS', 'CHECKIN', 'VOTING', 'QUEUE', 'RANDOM', 'STREAM', 'FILES', 'NOTES', 'CALENDAR', 'AVAILABILITY', 'PROJECTS', 'SUMMARY', 'MEMBERS', 'CUSTOMIZE', 'DATABASE'].forEach(t => {
    const sec = document.getElementById(`aTab_${t}`);
    if (sec) sec.classList.toggle('hidden', t !== tab);
  });
  if (tab === 'CHAT') {
    const uChat = document.getElementById('uTab_CHAT');
    if (uChat) uChat.classList.add('hidden');
    const aChat = document.getElementById('aTab_CHAT');
    if (aChat) aChat.classList.remove('hidden');
  }

  if (updateUrl !== false) {
    const targetPath = ADMIN_TAB_TO_PATH[tab] || '/dashboard';
    updateBrowserUrl(targetPath);
  }

  if (tab === 'CALENDAR') {
    if (typeof window.renderAdminCalendarSection === 'function') window.renderAdminCalendarSection();
  }

  if (tab === 'AVAILABILITY') {
    if (typeof window.renderAdminAvailabilitySection === 'function') window.renderAdminAvailabilitySection();
  }

  if (tab === 'PROJECTS') {
    if (typeof window.renderAdminProjectsSection === 'function') window.renderAdminProjectsSection();
  }

  if (tab === 'STREAM') {
    if (typeof window.renderStreamSection === 'function') window.renderStreamSection();
  }

  if (tab === 'FILES') {
    if (typeof window.renderFileDropSection === 'function') window.renderFileDropSection();
  }

  if (typeof window.updateAdminSidebarBadges === 'function' && window.appState) {
    window.updateAdminSidebarBadges(window.appState);
  }

  if (tab === 'CHAT') {
    const b = document.getElementById('aBadge_CHAT');
    if (b) b.classList.add('hidden');
    const mb = document.getElementById('adminMobileChatBadge');
    if (mb) mb.classList.add('hidden');
    if (window.adminIgChatViewMode !== 'ROOM' && typeof window.closeAdminIgChatRoom === 'function') {
      window.closeAdminIgChatRoom();
    }
    if (typeof window.renderAdminChatSection === 'function') window.renderAdminChatSection(true);
  }

  if (tab === 'RANDOM') {
    if (typeof window.rebuildRandomMemberPool === 'function') window.rebuildRandomMemberPool();
  }

  if (tab === 'MEMBERS') {
    if (typeof window.renderAdminAccountsManager === 'function') window.renderAdminAccountsManager();
  }

  if (tab === 'SETTINGS') {
    if (typeof window.initAdminSupabaseSettingsUI === 'function') window.initAdminSupabaseSettingsUI();
  }

  if (tab === 'CUSTOMIZE') {
    if (typeof window.initAdminOrganizationsUI === 'function') window.initAdminOrganizationsUI();
    if (typeof window.initAdminOnboardingSettingsUI === 'function') window.initAdminOnboardingSettingsUI();
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      setTimeout(() => lucide.createIcons(), 50);
    }
  }

  if (tab === 'DATABASE') {
    const dbCard = document.getElementById('settingAdminDatabaseCard');
    if (dbCard) dbCard.classList.remove('hidden');
    if (typeof window.initAdminSupabaseSettingsUI === 'function') window.initAdminSupabaseSettingsUI();
    if (typeof window.initDbConfigUI === 'function') window.initDbConfigUI();
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      setTimeout(() => lucide.createIcons(), 50);
    }
  }

  closeMobileSidebar();
  updateSidebarVisibility();
  updateSidebarActiveStates();
  updateChatFloatingButtons();
  if (typeof window.renderAll === 'function') window.renderAll();
}

function handleCurrentRoute(isInitial = false) {
  let rawPath = (window.location.pathname || '/').toLowerCase().trim();
  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    rawPath = rawPath.slice(0, -1);
  }

  // On explicit browser reload (F5 / refresh button), always return cleanly to the active role's home page
  if (isInitial) {
    let isBrowserReload = false;
    try {
      const navEntries = performance.getEntriesByType && performance.getEntriesByType('navigation');
      if (navEntries && navEntries[0] && navEntries[0].type === 'reload') {
        isBrowserReload = true;
      } else if (performance.navigation && performance.navigation.type === 1) {
        isBrowserReload = true;
      }
    } catch (e) {}

    if (isBrowserReload) {
      const inAdminRole = window.currentRole === 'ADMIN' && Boolean(window.isAdminAuthenticated);
      if (inAdminRole) {
        window.activeAdminTab = 'DASHBOARD';
        actuallySwitchAdminTab('DASHBOARD', true);
      } else {
        window.activeUserTab = 'HOME';
        actuallySwitchUserTab('HOME', false, true);
      }
      return;
    }
  }

  if (!rawPath || rawPath === '/' || rawPath === '/auth') {
    return;
  }

  // Respect the active role for shared routes (/files, /calendar, /projects, etc.) so USER mode never gets hijacked into ADMIN
  const isAdmin = window.currentRole === 'ADMIN' && Boolean(window.isAdminAuthenticated);

  // Direct Admin Routes
  if (rawPath === '/setconference' || rawPath === '/settings') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'SETTINGS';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('SETTINGS', false);
    return;
  }
  if (rawPath === '/dashboard' || rawPath === '/admin') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'DASHBOARD';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('DASHBOARD', false);
    return;
  }
  if (rawPath === '/checkin') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'CHECKIN';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('CHECKIN', false);
    return;
  }
  if (rawPath === '/voting') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'VOTING';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('VOTING', false);
    return;
  }
  if (rawPath === '/queue') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'QUEUE';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('QUEUE', false);
    return;
  }
  if (rawPath === '/summary') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'SUMMARY';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('SUMMARY', false);
    return;
  }
  if (rawPath === '/members') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'MEMBERS';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('MEMBERS', false);
    return;
  }
  if (rawPath === '/customize') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'CUSTOMIZE';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('CUSTOMIZE', false);
    return;
  }
  if (rawPath === '/database') {
    if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeAdminTab = 'DATABASE';
      window.switchRoleView('ADMIN', true);
    }
    actuallySwitchAdminTab('DATABASE', false);
    return;
  }

  // Direct User Routes
  if (rawPath === '/vote') {
    if (window.currentRole === 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeUserTab = 'VOTE';
      window.switchRoleView('USER', true);
    }
    actuallySwitchUserTab('VOTE', false, false);
    return;
  }
  if (rawPath === '/raise') {
    if (window.currentRole === 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeUserTab = 'RAISE';
      window.switchRoleView('USER', true);
    }
    actuallySwitchUserTab('RAISE', false, false);
    return;
  }
  if (rawPath === '/profile') {
    if (window.currentRole === 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeUserTab = 'PROFILE';
      window.switchRoleView('USER', true);
    }
    actuallySwitchUserTab('PROFILE', false, false);
    return;
  }
  if (rawPath === '/home') {
    if (window.currentRole === 'ADMIN' && typeof window.switchRoleView === 'function') {
      window.activeUserTab = 'HOME';
      window.switchRoleView('USER', true);
    }
    actuallySwitchUserTab('HOME', false, false);
    return;
  }

  // Shared Routes (User Tool sub-tabs vs Admin Tabs)
  if (rawPath === '/random') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'RANDOM';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('RANDOM', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('RANDOM', false);
    }
    return;
  }
  if (rawPath === '/calendar') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'CALENDAR';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('CALENDAR', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('CALENDAR', false);
    }
    return;
  }
  if (rawPath === '/availability') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'AVAILABILITY';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('AVAILABILITY', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('AVAILABILITY', false);
    }
    return;
  }
  if (rawPath === '/projects') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'PROJECTS';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('PROJECTS', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('PROJECTS', false);
    }
    return;
  }
  if (rawPath === '/files') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'FILES';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('FILES', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('FILES', false);
    }
    return;
  }
  if (rawPath === '/stream') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'STREAM';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('STREAM', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('STREAM', false);
    }
    return;
  }
  if (rawPath === '/notes') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'NOTES';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('NOTES', false);
    } else {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('NOTE', false);
    }
    return;
  }
  if (rawPath === '/seats') {
    if (!isAdmin) {
      if (window.activeUserTab !== 'HOME') actuallySwitchUserTab('HOME', true, false);
      switchUserToolSubTab('SEATS', false);
    }
    return;
  }
  if (rawPath === '/chat') {
    if (isAdmin) {
      if (window.currentRole !== 'ADMIN' && typeof window.switchRoleView === 'function') {
        window.activeAdminTab = 'CHAT';
        window.switchRoleView('ADMIN', true);
      }
      actuallySwitchAdminTab('CHAT', false);
    } else {
      actuallySwitchUserTab('CHAT', false, false);
    }
    return;
  }
}

window.addEventListener('popstate', () => {
  handleCurrentRoute(false);
});

// Global ESC shortcut to exit chat on desktop
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (window.currentRole === 'ADMIN' && window.activeAdminTab === 'CHAT') {
      const room = document.getElementById('adminIgChatRoomView');
      if (room && !room.classList.contains('hidden')) {
        if (typeof window.closeAdminIgChatRoom === 'function') window.closeAdminIgChatRoom();
      } else {
        switchAdminTab('DASHBOARD');
      }
    } else if (window.currentRole !== 'ADMIN' && window.activeUserTab === 'CHAT') {
      const room = document.getElementById('igChatRoomView');
      if (room && !room.classList.contains('hidden')) {
        if (typeof window.closeIgChatRoom === 'function') window.closeIgChatRoom();
      } else {
        openUserSection('HOME');
      }
    }
  }
});

// Window attachments
window.syncSidebarTopOffset = syncSidebarTopOffset;
window.updateSidebarVisibility = updateSidebarVisibility;
window.updateSidebarActiveStates = updateSidebarActiveStates;
window.updateSidebarProfile = updateSidebarProfile;
window.updateChatFloatingButtons = updateChatFloatingButtons;
window.handleSidebarToggle = handleSidebarToggle;
window.closeMobileSidebar = closeMobileSidebar;
window.handleRoleAdminClick = handleRoleAdminClick;
window.switchRoleView = switchRoleView;
window.showUserLoginPopup = showUserLoginPopup;
window.closeUserLoginPopup = closeUserLoginPopup;
window.handleUserLoginFromPopup = handleUserLoginFromPopup;
window.switchUserTab = switchUserTab;
window.switchUserToolSubTab = switchUserToolSubTab;
window.switchAdminTab = switchAdminTab;
window.openUserSection = openUserSection;
window.openAdminSection = openAdminSection;
window.toggleSidebarCreateMenu = toggleSidebarCreateMenu;
window.handleQuickCreateAction = handleQuickCreateAction;
window.handleHeaderPrimaryAction = handleHeaderPrimaryAction;
window.handleSidebarQuickAction = handleSidebarQuickAction;
window.showChatSplashScreen = showChatSplashScreen;
window.updateDesktopHeader = updateDesktopHeader;
window.updateHeaderRoleSwitcherVisibility = updateHeaderRoleSwitcherVisibility;
window.updateSettingsAdminCardState = updateSettingsAdminCardState;
window.toggleSettingAdminPassVis = toggleSettingAdminPassVis;
window.submitAdminLoginFromSettings = submitAdminLoginFromSettings;
window.logoutAdminFromSettings = logoutAdminFromSettings;
window.openDatabaseUnlockModal = openDatabaseUnlockModal;
window.closeDatabaseUnlockModal = closeDatabaseUnlockModal;
window.handleDatabaseUnlock = handleDatabaseUnlock;
window.lockDatabaseTab = lockDatabaseTab;
window.handleCurrentRoute = handleCurrentRoute;
window.updateBrowserUrl = updateBrowserUrl;
window.ADMIN_TAB_TO_PATH = ADMIN_TAB_TO_PATH;
window.USER_TAB_TO_PATH = USER_TAB_TO_PATH;
window.USER_TOOL_TO_PATH = USER_TOOL_TO_PATH;
