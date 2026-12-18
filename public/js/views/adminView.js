/**
 * COMSAN Meeting System - Admin View Controller
 */

function findUserFlexible(users, rawIdentifier) {
  if (!Array.isArray(users) || !rawIdentifier) return null;
  const raw = String(rawIdentifier).trim().toLowerCase();
  if (!raw) return null;
  const rawNoPunct = raw.replace(/[\s_-]/g, '');

  return users.find(u => {
    if (!u) return false;
    const uId = String(u.id || '').trim().toLowerCase();
    const uIdNoPunct = uId.replace(/[\s_-]/g, '');
    const nick = String(u.nickname || '').trim().toLowerCase();
    const fName = String(u.firstName || '').trim().toLowerCase();
    const lName = String(u.lastName || '').trim().toLowerCase();
    const fullName = (fName + ' ' + lName).trim();
    const fullNameNoSpace = (fName + lName);
    const pass = String(u.password || '').trim().toLowerCase();

    return (
      (uId && uId === raw) ||
      (uIdNoPunct && uIdNoPunct === rawNoPunct) ||
      (nick && nick === raw) ||
      (fName && fName === raw) ||
      (lName && lName === raw) ||
      (fullName && fullName === raw) ||
      (fullNameNoSpace && fullNameNoSpace === rawNoPunct) ||
      (pass && pass === raw)
    );
  }) || null;
}
window.findUserFlexible = findUserFlexible;

function requestAdminAccess() {
  const users = (window.appState && Array.isArray(window.appState.users)) ? window.appState.users : [];
  const me = window.currentUserId ? users.find(u => u && u.id === window.currentUserId) : null;
  const hasAdminRole = Boolean(window.isAdminAuthenticated || (me && me.isAdmin));

  if (hasAdminRole) {
    if (!window.isAdminAuthenticated) {
      if (typeof window.setSessionAdmin === 'function') window.setSessionAdmin(true);
      else { window.isAdminAuthenticated = true; localStorage.setItem('comsan_admin_auth', 'true'); }
    }
    window._pendingAdminTabAfterLogin = 'DASHBOARD';
    if (typeof window.switchRoleView === 'function') {
      window.switchRoleView('ADMIN', true);
    }
    if (typeof window.switchAdminTab === 'function') {
      window.switchAdminTab('DASHBOARD');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (typeof showToast === 'function') {
    showToast('บัญชีของคุณไม่มีสิทธิ์ผู้ดูแลระบบ (กรุณาเข้าสู่ระบบด้วยบัญชีที่ได้รับสิทธิ์ Admin)', 'warning');
  }
}

function closeAdminModal() {
  const modal = document.getElementById('adminLoginModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function handleAdminLogin(e) {
  if (e && e.preventDefault) e.preventDefault();
  closeAdminModal();
  if (typeof showToast === 'function') {
    showToast('ระบบยกเลิกการเข้าสู่ระบบ Admin ด้วยรหัสผ่านแล้ว กรุณาเข้าสู่ระบบด้วยบัญชีสมาชิกที่มีสิทธิ์ผู้ดูแลระบบ', 'info');
  }
}

let currentMeetingFormat = (typeof window !== 'undefined' && window.appState?.meeting?.format === 'ONLINE')
  ? 'ONLINE'
  : ((typeof window !== 'undefined' && window.appState?.meeting?.format === 'ACTIVITY') ? 'ACTIVITY' : 'ONSITE');
if (typeof window !== 'undefined') {
  window.currentMeetingFormat = currentMeetingFormat;
}
let currentOnlinePlatform = 'GOOGLE_MEET';

function setMeetingFormat(format) {
  currentMeetingFormat = (format === 'ONLINE') ? 'ONLINE' : ((format === 'ACTIVITY') ? 'ACTIVITY' : 'ONSITE');
  if (typeof window !== 'undefined') {
    window.currentMeetingFormat = currentMeetingFormat;
    window._lastRenderedMeetingFormat = currentMeetingFormat;

    if (window.appState && window.appState.meeting) {
      const isMeetingActive = Boolean(window.appState.meeting.isStarted && !window.appState.meeting.isEnded);
      if (!isMeetingActive) {
        window.appState.meeting.format = currentMeetingFormat;
        if (typeof window.saveLocalState === 'function') {
          window.saveLocalState();
        }
        if (window.socket && typeof window.socket.emit === 'function') {
          window.socket.emit('admin:updateMeetingFormat', currentMeetingFormat);
        }
        if (window.supabaseAdapter && typeof window.supabaseAdapter.persistState === 'function') {
          window.supabaseAdapter.persistState(window.appState);
        }
      }
    }
  }
  const isAct = currentMeetingFormat === 'ACTIVITY';
  const btnOnsite = document.getElementById('btnFormatOnsite');
  const btnOnline = document.getElementById('btnFormatOnline');
  const btnActivity = document.getElementById('btnFormatActivity');
  const onsiteBox = document.getElementById('cfgMeetingLocationBox');
  const onlineBox = document.getElementById('cfgMeetingOnlineBox');
  const badge = document.getElementById('cfgCurrentFormatBadge');
  const note = document.getElementById('cfgCheckinSummaryNote');
  const titleLabel = document.getElementById('cfgMeetingTitleLabel');
  const titleInput = document.getElementById('cfgMeetingTitle');
  const locationLabel = document.getElementById('cfgMeetingLocationLabel');
  const locationInput = document.getElementById('cfgMeetingLocation');
  const locationDetailLabel = document.getElementById('cfgMeetingLocationDetailLabel');
  const locationDetailInput = document.getElementById('cfgMeetingLocationDetail');

  // Dynamic labels for กิจกรรม vs ประชุม
  const secTitleText = document.getElementById('cfgSettingsSectionTitleText');
  const secSub = document.getElementById('cfgSettingsSectionSub');
  const formatLabel = document.getElementById('cfgFormatSectionLabel');
  const formatSub = document.getElementById('cfgFormatSectionSub');
  const startDateLabel = document.getElementById('cfgMeetingStartDateLabel');
  const endDateLabel = document.getElementById('cfgMeetingEndDateLabel');
  const checkinSummaryTitle = document.getElementById('cfgCheckinSummaryTitle');
  const startTimeLabel = document.getElementById('cfgStartTimeLabel');
  const endTimeLabel = document.getElementById('cfgEndTimeLabel');
  const navSettingsLabel = document.getElementById('adminNavSettingsLabel');

  const isStarted = window.appState?.meeting?.isStarted;
  const isEnded = window.appState?.meeting?.isEnded;
  const adminSetupBadge = document.getElementById('adminSetupStatusBadge');
  const adminMeetingToggleLabel = document.getElementById('adminMeetingToggleLabel');

  if (isAct) {
    if (secTitleText) secTitleText.textContent = 'ตั้งค่าข้อมูลกิจกรรม';
    if (secSub) secSub.textContent = 'กำหนดชื่อ สถานที่ วันที่ และกรอบเวลาของกิจกรรม';
    if (formatLabel) formatLabel.innerHTML = 'รูปแบบกิจกรรม <span class="text-rose-500">*</span>';
    if (formatSub) formatSub.textContent = 'เลือกวิธีการจัดกิจกรรมและการเช็คชื่อของสมาชิก';
    if (startDateLabel) startDateLabel.innerHTML = 'วันที่เริ่มกิจกรรม <span class="text-rose-500">*</span>';
    if (endDateLabel) endDateLabel.innerHTML = 'วันที่สิ้นสุดกิจกรรม <span class="text-[11px] text-muted-foreground font-normal">(กรณีกิจกรรมหลายวัน)</span>';
    if (checkinSummaryTitle) checkinSummaryTitle.textContent = 'สถานะการเช็คชื่อเมื่อเปิดกิจกรรม';
    if (startTimeLabel) startTimeLabel.textContent = 'เวลาเริ่มกิจกรรม';
    if (endTimeLabel) endTimeLabel.textContent = 'เวลาเลิกกิจกรรม (End Time)';
    if (navSettingsLabel) navSettingsLabel.textContent = 'ตั้งค่ากิจกรรม';

    if (adminSetupBadge) {
      if (!isStarted) adminSetupBadge.textContent = 'ยังไม่เริ่มกิจกรรม';
      else if (isEnded) adminSetupBadge.textContent = 'จบกิจกรรมแล้ว';
      else adminSetupBadge.textContent = 'กำลังดำเนินกิจกรรม';
    }
    if (adminMeetingToggleLabel) {
      if (!isStarted) adminMeetingToggleLabel.textContent = 'เปิดกิจกรรม';
      else if (isEnded) adminMeetingToggleLabel.textContent = 'จบกิจกรรมแล้ว';
      else adminMeetingToggleLabel.textContent = 'กำลังจัดกิจกรรม (เปิดอยู่)';
    }
  } else {
    if (secTitleText) secTitleText.textContent = 'ตั้งค่าข้อมูลการประชุม';
    if (secSub) secSub.textContent = 'กำหนดหัวข้อ สถานที่ วันที่ และกรอบเวลาของการประชุม';
    if (formatLabel) formatLabel.innerHTML = 'รูปแบบการประชุม <span class="text-rose-500">*</span>';
    if (formatSub) formatSub.textContent = 'เลือกวิธีการจัดประชุมและการเช็คชื่อของสมาชิก';
    if (startDateLabel) startDateLabel.innerHTML = 'วันที่เริ่มประชุม <span class="text-rose-500">*</span>';
    if (endDateLabel) endDateLabel.innerHTML = 'วันที่สิ้นสุดประชุม <span class="text-[11px] text-muted-foreground font-normal">(กรณีประชุมหลายวัน)</span>';
    if (checkinSummaryTitle) checkinSummaryTitle.textContent = 'สถานะการเช็คชื่อเมื่อเปิดประชุม';
    if (startTimeLabel) startTimeLabel.textContent = 'เวลาเริ่มประชุม';
    if (endTimeLabel) endTimeLabel.textContent = 'เวลาเลิกประชุม (End Time)';
    if (navSettingsLabel) navSettingsLabel.textContent = 'ตั้งค่าการประชุม';

    if (adminSetupBadge) {
      if (!isStarted) adminSetupBadge.textContent = 'ยังไม่เริ่มประชุม';
      else if (isEnded) adminSetupBadge.textContent = 'จบการประชุมแล้ว';
      else adminSetupBadge.textContent = 'กำลังดำเนินการประชุม';
    }
    if (adminMeetingToggleLabel) {
      if (!isStarted) adminMeetingToggleLabel.textContent = 'เปิดการประชุม';
      else if (isEnded) adminMeetingToggleLabel.textContent = 'จบการประชุมแล้ว';
      else adminMeetingToggleLabel.textContent = 'กำลังประชุม (เปิดอยู่)';
    }
  }

  const inactiveBtn = 'py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition bg-card border-border text-muted-foreground hover:text-foreground cursor-pointer';
  const activeBtn = 'py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition bg-primary text-white shadow-xs border-primary cursor-pointer';

  if (btnOnsite) btnOnsite.className = inactiveBtn;
  if (btnOnline) btnOnline.className = inactiveBtn;
  if (btnActivity) btnActivity.className = inactiveBtn;

  if (currentMeetingFormat === 'ONLINE') {
    if (btnOnline) btnOnline.className = activeBtn;
    if (onsiteBox) onsiteBox.classList.add('hidden');
    if (onlineBox) onlineBox.classList.remove('hidden');
    if (badge) {
      badge.textContent = 'Online';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30';
    }
    if (note) {
      note.textContent = 'Online: สมาชิกสแกน QR Code หรือกรอกรหัสเช็คชื่อของผู้ดูแลระบบ';
    }
    if (titleLabel) titleLabel.innerHTML = 'หัวข้อการประชุม <span class="text-rose-500">*</span>';
    if (titleInput && (!titleInput.value || titleInput.value.includes('กิจกรรม'))) {
      titleInput.placeholder = 'เช่น การประชุมชมรมคมสัน ครั้งที่ 1/2569';
    }
  } else if (currentMeetingFormat === 'ACTIVITY') {
    if (btnActivity) btnActivity.className = activeBtn;
    if (onsiteBox) onsiteBox.classList.remove('hidden');
    if (onlineBox) onlineBox.classList.add('hidden');
    if (badge) {
      badge.textContent = 'กิจกรรม';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30';
    }
    if (note) {
      note.textContent = 'กิจกรรม: มีระบบเช็คชื่อสมาชิก สแกน QR Code รายชื่อ และนับสถิติเหมือน On-site ทุกประการ';
    }
    if (titleLabel) titleLabel.innerHTML = 'ชื่อกิจกรรมชมรม <span class="text-rose-500">*</span>';
    if (titleInput && (!titleInput.value || titleInput.value.includes('การประชุม'))) {
      titleInput.placeholder = 'เช่น กิจกรรมค่ายสานสัมพันธ์ คมสัน 2026 หรือ KKU Carnival';
    }
    if (locationLabel) locationLabel.innerHTML = 'สถานที่จัดกิจกรรม <span class="text-rose-500">*</span>';
    if (locationInput) locationInput.placeholder = 'เช่น ลานกิจกรรมริมบึงสีฐาน หรือ อาคารพลศึกษา';
    if (locationDetailLabel) locationDetailLabel.textContent = 'รายละเอียดสถานที่จัดกิจกรรม';
    if (locationDetailInput) locationDetailInput.placeholder = 'เช่น บึงสีฐาน มหาวิทยาลัยขอนแก่น โซน B';
  } else {
    // ONSITE
    if (btnOnsite) btnOnsite.className = activeBtn;
    if (onsiteBox) onsiteBox.classList.remove('hidden');
    if (onlineBox) onlineBox.classList.add('hidden');
    if (badge) {
      badge.textContent = 'On-site';
      badge.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20';
    }
    if (note) {
      note.textContent = 'On-site: ผู้ดูแลระบบสแกน QR Code ประจำตัวสมาชิก หรือเช็คชื่อตามรายชื่อ';
    }
    if (titleLabel) titleLabel.innerHTML = 'หัวข้อการประชุม <span class="text-rose-500">*</span>';
    if (titleInput && (!titleInput.value || titleInput.value.includes('กิจกรรม'))) {
      titleInput.placeholder = 'เช่น การประชุมชมรมคมสัน ครั้งที่ 1/2569';
    }
    if (locationLabel) locationLabel.innerHTML = 'สถานที่ประชุม (ชื่อห้องประชุม) <span class="text-rose-500">*</span>';
    if (locationInput) locationInput.placeholder = 'เช่น ห้องประชุม CP9127 หรือ ห้องประชุมสโมสรนักศึกษา';
    if (locationDetailLabel) locationDetailLabel.textContent = 'รายละเอียดสถานที่ประชุม (สถานที่เต็ม)';
    if (locationDetailInput) locationDetailInput.placeholder = 'เช่น ชั้น 9 อาคารปฏิบัติการรวมทางคอมพิวเตอร์และสารสนเทศ คณะวิศวกรรมศาสตร์';
  }
}

function selectOnlinePlatform(platform) {
  currentOnlinePlatform = platform;
  const buttons = document.querySelectorAll('.platform-select-btn');
  buttons.forEach(btn => {
    const p = btn.getAttribute('data-platform');
    if (p === platform) {
      btn.className = 'platform-select-btn p-2.5 rounded-xl border border-primary bg-primary/10 text-primary text-xs font-bold flex flex-col items-center gap-1.5 transition shadow-2xs';
    } else {
      btn.className = 'platform-select-btn p-2.5 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground text-xs font-medium flex flex-col items-center gap-1.5 transition';
    }
  });
}

function resetAllUsersAttendance(users) {
  if (!Array.isArray(users)) return;
  users.forEach(u => {
    u.checkedIn = false;
    u.checkInTimeStr = '-';
    u.checkInTimestamp = null;
    u.isLate = false;
    u.isLeave = false;
    u.leaveReason = '';
    u.attendedMinutes = 0;
    u.raiseHandCount = 0;
    u.note = '';
    u.noteSubmitted = false;
    u.attendanceUpdatedAt = null;
  });
}

function startOfficialMeeting(e) {
  if (e && e.preventDefault) e.preventDefault();
  const title = (document.getElementById('cfgMeetingTitle')?.value || '').trim();
  const date = document.getElementById('cfgMeetingDate')?.value ||
    ((typeof window.getLocalDateString === 'function') ? window.getLocalDateString() : new Date().toLocaleDateString('en-CA'));
  const endDate = document.getElementById('cfgMeetingEndDate')?.value || date;
  const startTime = document.getElementById('cfgStartTime')?.value || '17:00';
  const lateTime = document.getElementById('cfgLateTime')?.value || '17:15';
  const endTime = document.getElementById('cfgEndTime')?.value || '19:00';

  if (!title) {
    const isAct = currentMeetingFormat === 'ACTIVITY';
    showToast(isAct ? 'กรุณากรอก "ชื่อกิจกรรม" ก่อนเปิดกิจกรรม!' : 'กรุณากรอก "หัวข้อการประชุม" ก่อนเปิดการประชุม!', 'error');
    return false;
  }

  let payload = {
    format: currentMeetingFormat,
    title,
    date,
    endDate: endDate || date,
    startTime,
    lateTime,
    endTime
  };

  if (currentMeetingFormat === 'ONLINE') {
    const onlineUrl = (document.getElementById('cfgOnlineMeetingUrl')?.value || '').trim();
    const onlinePasscode = (document.getElementById('cfgOnlineMeetingPasscode')?.value || '').trim();
    const onlineDetail = (document.getElementById('cfgOnlineMeetingDetail')?.value || '').trim();
    if (!onlineUrl) {
      showToast('กรุณากรอก "ลิงก์ห้องประชุมออนไลน์" ก่อนเปิดการประชุม!', 'error');
      return false;
    }
    payload.onlinePlatform = currentOnlinePlatform;
    payload.onlineUrl = onlineUrl;
    payload.onlinePasscode = onlinePasscode;
    payload.location = `ออนไลน์ (${currentOnlinePlatform})`;
    payload.locationDetail = onlineDetail || `ออนไลน์ (${currentOnlinePlatform})`;
  } else {
    const location = (document.getElementById('cfgMeetingLocation')?.value || '').trim();
    const locationDetail = (document.getElementById('cfgMeetingLocationDetail')?.value || '').trim();
    if (!location) {
      const msg = currentMeetingFormat === 'ACTIVITY'
        ? 'กรุณากรอก "สถานที่จัดกิจกรรม" ก่อนเปิดกิจกรรม!'
        : 'กรุณากรอก "สถานที่ประชุม (ชื่อห้องประชุม)" ก่อนเปิดการประชุม!';
      showToast(msg, 'error');
      return false;
    }
    payload.location = location;
    payload.locationDetail = locationDetail || location;
  }

  window.appState.meeting = {
    ...window.appState.meeting,
    ...payload,
    startedAtMs: Date.now(),
    isStarted: true,
    isEnded: false
  };

  resetAllUsersAttendance(window.appState.users);
  window.appState.raiseHandQueue = [];
  window.saveLocalState();
  window.socket.emit('admin:startMeeting', payload);
  if (typeof window.persistFullStateToCloud === 'function') {
    window.persistFullStateToCloud(true);
  }
  if (typeof window.renderAll === 'function') window.renderAll();
  const isAct = currentMeetingFormat === 'ACTIVITY';
  showToast(isAct ? 'เปิดกิจกรรมชมรมเรียบร้อยแล้ว' : 'เปิดการประชุมเรียบร้อยแล้ว', 'success');
  return true;
}

async function resetMeetingToNotStarted() {
  const isAct = currentMeetingFormat === 'ACTIVITY' || window.appState?.meeting?.format === 'ACTIVITY';
  const confirmed = typeof window.showConfirmDialog === 'function'
    ? await window.showConfirmDialog({
        title: isAct ? 'ยืนยันการรีเซ็ตสถานะกิจกรรม' : 'ยืนยันการรีเซ็ตสถานะการประชุม',
        message: isAct
          ? 'ต้องการตั้งค่าสถานะกลับเป็น "กิจกรรมยังไม่เริ่ม" หรือไม่? ระบบจะรีเซ็ตสถานะการเช็คชื่อของสมาชิกทั้งหมด'
          : 'ต้องการตั้งค่าสถานะกลับเป็น "การประชุมยังไม่เริ่ม" หรือไม่? ระบบจะรีเซ็ตสถานะการเช็คชื่อของสมาชิกทั้งหมด',
        confirmText: 'ยืนยันรีเซ็ต',
        cancelText: 'ยกเลิก',
        isDanger: true,
        icon: 'rotate-ccw'
      })
    : false;
  if (!confirmed) return;
  window.appState.meeting.isStarted = false;
  window.appState.meeting.isEnded = false;
  window.appState.meeting.startedAtMs = null;
  (window.appState.motions || []).forEach(m => {
    m.isOpen = false;
  });
  resetAllUsersAttendance(window.appState.users);
  window.appState.raiseHandQueue = [];
  window.saveLocalState();
  window.socket.emit('admin:resetMeetingStatus');
  if (typeof window.persistFullStateToCloud === 'function') {
    window.persistFullStateToCloud(true);
  }
  const toggleSwitch = document.getElementById('adminMeetingToggleSwitch');
  if (toggleSwitch) toggleSwitch.checked = false;
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast(isAct ? 'รีเซ็ตสถานะกิจกรรมเรียบร้อยแล้ว' : 'รีเซ็ตสถานะการประชุมเรียบร้อยแล้ว', 'info');
}

async function endMeetingNow(skipConfirm = false) {
  const isAct = window.appState?.meeting?.format === 'ACTIVITY';
  if (!skipConfirm) {
    const confirmed = typeof window.showConfirmDialog === 'function'
      ? await window.showConfirmDialog({
          title: isAct ? 'ยืนยันการจบกิจกรรม' : 'ยืนยันการจบการประชุม',
          message: isAct ? 'ยืนยันการจบกิจกรรมและเปิดหน้าสรุปผลกิจกรรมหรือไม่?' : 'ยืนยันการจบการประชุมและเปิดหน้าสรุปผลการประชุมหรือไม่?',
          confirmText: isAct ? 'จบกิจกรรม' : 'จบการประชุม',
          cancelText: 'ยกเลิก',
          isDanger: false,
          icon: isAct ? 'sparkles' : 'flag'
        })
      : false;
    if (!confirmed) return;
  }

  const endedAt = Date.now();
  const nowObj = new Date(endedAt);
  const dateStr = nowObj.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
  const timeStr = nowObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

  window.appState.meeting.isEnded = true;
  (window.appState.motions || []).forEach(m => {
    m.isOpen = false;
  });

  const totalUsers = (window.appState.users || []).length;
  const onTimeCount = (window.appState.users || []).filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
  const lateCount = (window.appState.users || []).filter(u => u.checkedIn && u.isLate && !u.isLeave).length;
  const leaveCount = (window.appState.users || []).filter(u => u.isLeave).length;
  const absentCount = (window.appState.users || []).filter(u => !u.checkedIn && !u.isLeave).length;

  const defaultTitle = isAct ? 'กิจกรรมชมรมสันทนาการ' : 'การประชุมชมรมสันทนาการ';
  const summaryRecord = {
    id: 'MTG-' + endedAt,
    title: window.appState.meeting.title || defaultTitle,
    meetingTitle: window.appState.meeting.title || defaultTitle,
    date: window.appState.meeting.date || new Date().toISOString().slice(0, 10),
    endDate: window.appState.meeting.endDate || window.appState.meeting.date || new Date().toISOString().slice(0, 10),
    meetingDate: window.appState.meeting.date || new Date().toISOString().slice(0, 10),
    meetingEndDate: window.appState.meeting.endDate || window.appState.meeting.date || new Date().toISOString().slice(0, 10),
    location: window.appState.meeting.location || '-',
    format: window.appState.meeting.format || (isAct ? 'ACTIVITY' : 'ONSITE'),
    onlinePlatform: window.appState.meeting.onlinePlatform || null,
    onlineUrl: window.appState.meeting.onlineUrl || '',
    startTime: window.appState.meeting.startTime || '17:00',
    endTime: window.appState.meeting.endTime || '19:00',
    scheduledEndTime: window.appState.meeting.endTime || '19:00',
    actualEndTime: timeStr,
    lateTime: window.appState.meeting.lateTime || '17:15',
    startedAtMs: window.appState.meeting.startedAtMs,
    endedAtMs: endedAt,
    endedDateStr: dateStr,
    endedTimeStr: timeStr,
    stats: {
      total: totalUsers,
      onTime: onTimeCount,
      late: lateCount,
      leave: leaveCount,
      absent: absentCount
    },
    users: JSON.parse(JSON.stringify(window.appState.users || [])),
    motions: JSON.parse(JSON.stringify(window.appState.motions || []))
  };

  window.appState.lastMeetingSummary = summaryRecord;
  if (!Array.isArray(window.appState.meetingHistory)) {
    window.appState.meetingHistory = [];
  }
  const existingIdx = window.appState.meetingHistory.findIndex(m => m.id === summaryRecord.id);
  if (existingIdx >= 0) {
    window.appState.meetingHistory[existingIdx] = summaryRecord;
  } else {
    window.appState.meetingHistory.unshift(summaryRecord);
  }
  if (window.appState.meetingHistory.length > 100) {
    window.appState.meetingHistory = window.appState.meetingHistory.slice(0, 100);
  }

  // Socket emit with snapshot record BEFORE wiping live attendance
  window.socket.emit('admin:endMeeting', summaryRecord);

  // Now reset live attendance for next session
  resetAllUsersAttendance(window.appState.users);
  window.appState.raiseHandQueue = [];
  window.appState.meeting.checkinToken = null;

  window.saveLocalState();
  if (typeof window.persistFullStateToCloud === 'function') {
    window.persistFullStateToCloud(true);
  }
  if (typeof window.switchAdminTab === 'function') window.switchAdminTab('SUMMARY');
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast(isAct ? 'จบกิจกรรมชมรมเรียบร้อยแล้ว และบันทึกประวัติสรุปผลสำเร็จ' : 'จบการประชุมเรียบร้อยแล้ว และบันทึกประวัติสรุปการประชุมสำเร็จ', 'info');
}

async function handleAdminMeetingToggle(isChecked) {
  const toggleSwitch = document.getElementById('adminMeetingToggleSwitch');
  const state = window.appState;
  const isMeetingActive = Boolean(state?.meeting?.isStarted && !state?.meeting?.isEnded);
  const isAct = state?.meeting?.format === 'ACTIVITY';

  if (isChecked) {
    if (!isMeetingActive) {
      const success = startOfficialMeeting();
      if (!success && toggleSwitch) {
        toggleSwitch.checked = false;
      }
    }
  } else {
    if (isMeetingActive) {
      const confirmed = typeof window.showConfirmDialog === 'function'
        ? await window.showConfirmDialog({
            title: isAct ? 'ยืนยันการจบกิจกรรม' : 'ยืนยันการจบการประชุม',
            message: isAct ? 'ยืนยันการจบกิจกรรมและเปิดหน้าสรุปผลกิจกรรมหรือไม่?' : 'ยืนยันการจบการประชุมและเปิดหน้าสรุปผลการประชุมหรือไม่?',
            confirmText: isAct ? 'จบกิจกรรม' : 'จบการประชุม',
            cancelText: 'ยกเลิก',
            isDanger: false,
            icon: isAct ? 'sparkles' : 'flag'
          })
        : false;
      if (confirmed) {
        endMeetingNow(true);
      } else {
        if (toggleSwitch) toggleSwitch.checked = true;
      }
    } else {
      if (toggleSwitch) toggleSwitch.checked = false;
    }
  }
}

function toggleShowSeatsSetting() {
  const checkbox = document.getElementById('toggleShowSeatsToUsers');
  const checked = checkbox ? checkbox.checked : true;
  window.appState.meeting.showSeatsToUsers = checked;
  window.saveLocalState();
  window.socket.emit('admin:toggleShowSeats', checked);
  if (typeof window.renderAll === 'function') window.renderAll();
}

function processUserCheckIn(identifier) {
  const state = window.appState;
  if (!state.meeting || !state.meeting.isStarted) {
    if (typeof playNotificationSound === 'function') playNotificationSound('alert');
    return showToast('การประชุมยังไม่เริ่ม ไม่สามารถเช็คชื่อได้', 'warning');
  }
  if (state.meeting && state.meeting.isEnded) {
    if (typeof playNotificationSound === 'function') playNotificationSound('alert');
    return showToast('การประชุมสิ้นสุดลงแล้ว ไม่สามารถเช็คชื่อได้', 'warning');
  }

  const user = (typeof findUserFlexible === 'function')
    ? findUserFlexible(state.users || [], identifier)
    : (state.users || []).find(
        u => u.id.toLowerCase() === String(identifier || '').trim().toLowerCase() ||
             u.nickname.toLowerCase() === String(identifier || '').trim().toLowerCase()
      );

  if (!user) return showToast(`ไม่พบสมาชิก: "${identifier}"`, 'error');

  const now = new Date();
  const late = (typeof isCurrentlyAfterCutoff === 'function' && state.meeting.lateTime)
    ? isCurrentlyAfterCutoff(state.meeting.lateTime)
    : false;

  user.checkedIn = true;
  user.isLeave = false;
  user.checkInTimestamp = now.getTime();
  user.attendanceUpdatedAt = now.getTime();
  user.checkInTimeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  user.isLate = late;
  user.attendedMinutes = 1;

  if (!state.meeting?.isStarted && state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users)) {
    const sumUser = state.lastMeetingSummary.users.find(u => u.id === user.id);
    if (sumUser) {
      sumUser.checkedIn = true;
      sumUser.isLeave = false;
      sumUser.checkInTimestamp = user.checkInTimestamp;
      sumUser.checkInTimeStr = user.checkInTimeStr;
      sumUser.isLate = user.isLate;
      state.lastMeetingSummary.stats = {
        total: state.lastMeetingSummary.users.length,
        onTime: state.lastMeetingSummary.users.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length,
        late: state.lastMeetingSummary.users.filter(u => u.checkedIn && u.isLate && !u.isLeave).length,
        leave: state.lastMeetingSummary.users.filter(u => u.isLeave).length,
        absent: state.lastMeetingSummary.users.filter(u => !u.checkedIn && !u.isLeave).length
      };
    }
  }

  window.saveLocalState();
  window.socket.emit('admin:checkIn', identifier, (res) => {
    if (res && !res.ok) {
      showToast(res.message || 'ไม่สามารถเช็คชื่อได้', 'error');
    }
  });
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast(`เช็คชื่อสำเร็จ: ${user.nickname} (${late ? 'มาสาย' : 'มาทันเวลา'})`, 'success');
}

function handleManualCheckIn() {
  const state = window.appState;
  if (!state.meeting || !state.meeting.isStarted) {
    if (typeof playNotificationSound === 'function') playNotificationSound('alert');
    return showToast('การประชุมยังไม่เริ่ม ไม่สามารถเช็คชื่อได้', 'warning');
  }
  if (state.meeting && state.meeting.isEnded) {
    if (typeof playNotificationSound === 'function') playNotificationSound('alert');
    return showToast('การประชุมสิ้นสุดลงแล้ว ไม่สามารถเช็คชื่อได้', 'warning');
  }
  const input = document.getElementById('manualQrInput');
  if (!input || !input.value.trim()) return;
  processUserCheckIn(input.value.trim());
  input.value = '';
}

function forceReleaseAdminQrTracks() {
  try {
    const root = document.getElementById('qr-reader');
    if (!root) return;
    root.querySelectorAll('video').forEach((v) => {
      try {
        if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
          v.srcObject.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
        }
        v.srcObject = null;
        v.pause();
      } catch (e) {}
    });
  } catch (e) {}
}

function stopAdminCameraScanner() {
  const container = document.getElementById('qrReaderContainer');
  const btn = document.getElementById('btnToggleScanner');
  const inst = window.html5QrScanner;
  window.html5QrScanner = null;
  window.isScannerRunning = false;
  if (container) container.classList.add('hidden');
  if (btn) {
    btn.innerHTML = '<i data-lucide="camera" class="mr-1.5"></i> เปิดกล้องสแกน QR Code';
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }
  if (inst) {
    Promise.resolve(inst.stop()).catch(() => {}).finally(() => {
      try { inst.clear(); } catch (e) {}
      forceReleaseAdminQrTracks();
    });
  } else {
    forceReleaseAdminQrTracks();
  }
}
window.stopAdminCameraScanner = stopAdminCameraScanner;
window.addEventListener('pagehide', stopAdminCameraScanner);

function toggleCameraScanner() {
  const container = document.getElementById('qrReaderContainer');
  const btn = document.getElementById('btnToggleScanner');
  const state = window.appState;

  if (!window.isScannerRunning) {
    if (!state.meeting || !state.meeting.isStarted) {
      if (typeof playNotificationSound === 'function') playNotificationSound('alert');
      return showToast('การประชุมยังไม่เริ่ม ไม่สามารถเปิดกล้องเช็คชื่อได้', 'warning');
    }
    if (state.meeting && state.meeting.isEnded) {
      if (typeof playNotificationSound === 'function') playNotificationSound('alert');
      return showToast('การประชุมสิ้นสุดลงแล้ว ไม่สามารถเปิดกล้องเช็คชื่อได้', 'warning');
    }
    if (typeof Html5Qrcode !== 'undefined') {
      if (container) container.classList.remove('hidden');
      if (btn) btn.innerHTML = '<i data-lucide="square" class="mr-1.5"></i> ปิดกล้องสแกน QR';
      const inst = new Html5Qrcode('qr-reader');
      window.html5QrScanner = inst;
      window.isScannerRunning = true;
      inst.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (txt) => processUserCheckIn(txt),
        () => {}
      ).then(() => {
        if (!window.isScannerRunning || window.html5QrScanner !== inst) {
          Promise.resolve(inst.stop()).catch(() => {}).finally(() => {
            try { inst.clear(); } catch (e) {}
            forceReleaseAdminQrTracks();
          });
        }
      }).catch(() => {
        stopAdminCameraScanner();
        showToast('เปิดกล้องไม่ได้ (ต้องเปิดผ่าน localhost หรือ HTTPS)', 'error');
      });
    }
  } else {
    stopAdminCameraScanner();
  }
}

window.selectedHistoryMeetingId = null;

function toggleAdminHistoryDrawer() {
  const drawer = document.getElementById('adminHistoryDrawer');
  const chevron = document.getElementById('adminHistoryChevron');
  if (drawer) {
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !isHidden);
    if (chevron) {
      chevron.style.transform = isHidden ? 'rotate(180deg)' : 'rotate(0deg)';
    }
  }
}
window.toggleAdminHistoryDrawer = toggleAdminHistoryDrawer;

function viewHistoryMeetingSummary(id) {
  window.selectedHistoryMeetingId = id;
  renderSummarySection();
  const alertEl = document.getElementById('summaryViewingHistoryAlert');
  if (alertEl) {
    alertEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}
window.viewHistoryMeetingSummary = viewHistoryMeetingSummary;

function returnToCurrentMeetingSummary() {
  window.selectedHistoryMeetingId = null;
  renderSummarySection();
}
window.returnToCurrentMeetingSummary = returnToCurrentMeetingSummary;

async function deleteHistoryMeeting(meetingId) {
  if (!meetingId) return;
  const state = window.appState;
  const matchHist = (state && Array.isArray(state.meetingHistory))
    ? state.meetingHistory.find(m => m.id === meetingId)
    : null;
  const isAct = matchHist?.format === 'ACTIVITY';
  const label = isAct ? 'ประวัติกิจกรรม' : 'ประวัติการประชุม';

  const confirmed = typeof window.showConfirmDialog === 'function'
    ? await window.showConfirmDialog({
        title: `ยืนยันการลบ${label}`,
        message: `คุณต้องการลบ${label}นี้ออกจากระบบใช่หรือไม่? ข้อมูลสรุปและบันทึกจะไม่สามารถกู้คืนได้`,
        confirmText: `ลบ${label}`,
        isDanger: true,
        icon: 'trash-2'
      })
    : false;
  if (!confirmed) return;

  if (window.selectedHistoryMeetingId === meetingId) {
    window.selectedHistoryMeetingId = null;
  }

  // Update local state immediately so UI updates without lag
  if (state && Array.isArray(state.meetingHistory)) {
    state.meetingHistory = state.meetingHistory.filter(m => m.id !== meetingId);
    if (!state.lastMeetingSummary || state.lastMeetingSummary.id === meetingId) {
      state.lastMeetingSummary = state.meetingHistory[0] || null;
    }
    if (state.meetingHistory.length === 0) {
      state.lastMeetingSummary = null;
      if (state.meeting && !state.meeting.isStarted) {
        state.meeting.isEnded = false;
      }
    }
    if (typeof window.saveLocalState === 'function') window.saveLocalState();
    if (typeof window.renderAll === 'function') window.renderAll();
  }

  window.socket.emit('admin:deleteMeetingHistory', meetingId);
  if (typeof showToast === 'function') showToast(`ลบ${label}เรียบร้อยแล้ว`, 'info');
}
window.deleteHistoryMeeting = deleteHistoryMeeting;

function renderMeetingHistoryList() {
  const state = window.appState;
  const listEl = document.getElementById('adminHistoryList');
  const badgeEl = document.getElementById('adminHistoryBadgeCount');
  const history = (state && Array.isArray(state.meetingHistory)) ? state.meetingHistory : [];
  const isLive = Boolean(state && state.meeting && state.meeting.isStarted && !state.meeting.isEnded);

  if (badgeEl) badgeEl.textContent = isLive ? (history.length + 1) : history.length;

  if (!listEl) return;
  if (history.length === 0 && !isLive) {
    listEl.innerHTML = `
      <div class="p-6 text-center text-xs text-muted-foreground bg-card/60 rounded-xl border border-dashed border-border">
        <i data-lucide="folder-open" class="w-8 h-8 text-muted-foreground/40 mb-2 mx-auto block"></i>
        ยังไม่มีประวัติการประชุมที่ถูกบันทึกไว้ในระบบ<br>
        <span class="text-[11px] opacity-75">(ระบบจะบันทึกให้อัตโนมัติเมื่อกด "จบการประชุม" ทุกครั้ง)</span>
      </div>
    `;
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }
    return;
  }

  let liveCardHtml = '';
  if (isLive) {
    const isOnline = state.meeting.format === 'ONLINE';
    const isActivity = state.meeting.format === 'ACTIVITY';
    const liveUsers = state.users || [];
    const liveTotal = liveUsers.length;
    const liveOnTime = liveUsers.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
    const liveLate = liveUsers.filter(u => u.checkedIn && u.isLate && !u.isLeave).length;
    const liveLeave = liveUsers.filter(u => u.isLeave).length;
    const liveAbsent = liveUsers.filter(u => !u.checkedIn && !u.isLeave).length;
    const isViewingLive = !window.selectedHistoryMeetingId;

    liveCardHtml = `
      <div class="p-3.5 rounded-xl border transition-all ${
        isViewingLive
          ? (isActivity ? 'bg-amber-500/[0.08] border-amber-500/40 shadow-xs' : 'bg-rose-500/[0.08] border-rose-500/40 shadow-xs')
          : 'bg-card border-border hover:border-amber-500/30'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2.5">
        <div class="min-w-0 space-y-1.5 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
              isActivity
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
            } animate-pulse">
              <span class="w-1.5 h-1.5 rounded-full ${isActivity ? 'bg-amber-500' : 'bg-rose-500'}"></span> ${isActivity ? 'กำลังจัดกิจกรรม (Live)' : 'กำลังประชุมอยู่ (Live)'}
            </span>
            <span class="font-bold text-xs sm:text-sm text-foreground truncate">${state.meeting.title || (isActivity ? 'กิจกรรมชมรม' : 'การประชุมชมรม')}</span>
            ${isViewingLive ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground shrink-0">กำลังแสดงผล</span>` : ''}
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
              isActivity
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : isOnline
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }">
              <i data-lucide="${isActivity ? 'sparkles' : (isOnline ? 'globe' : 'map-pin')}" class="w-3 h-3"></i>
              ${isActivity ? `กิจกรรม (${state.meeting.location || '-'})` : (isOnline ? `ออนไลน์ (${state.meeting.onlinePlatform || 'Online'})` : `ออนไซต์ (${state.meeting.location || '-'})`)}
            </span>
          </div>
          <div class="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
            <span class="inline-flex items-center gap-1"><i data-lucide="calendar" class="w-3 h-3"></i>${state.meeting.date || '-'}</span>
            <span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i>เวลา ${state.meeting.startTime || '17:00'} - ${state.meeting.endTime || '19:00'} น.</span>
          </div>
          <div class="flex items-center gap-1.5 text-[11px] flex-wrap pt-0.5">
            <span class="text-muted-foreground">เข้าแล้ว <strong>${liveOnTime + liveLate}</strong> / ${liveTotal}</span>
            <span class="text-border">•</span>
            <span class="text-emerald-600 dark:text-emerald-400 font-semibold">ทัน ${liveOnTime}</span>
            <span class="text-border">•</span>
            <span class="text-amber-600 dark:text-amber-400 font-semibold">สาย ${liveLate}</span>
            <span class="text-border">•</span>
            <span class="text-sky-600 dark:text-sky-400 font-semibold">ลา ${liveLeave}</span>
            <span class="text-border">•</span>
            <span class="text-rose-600 dark:text-rose-400 font-semibold">ยังไม่เช็คชื่อ ${liveAbsent}</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button type="button" onclick="returnToCurrentMeetingSummary()"
            class="px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              isViewingLive
                ? (isActivity ? 'bg-amber-600 text-white shadow-2xs' : 'bg-rose-600 text-white shadow-2xs')
                : 'bg-muted hover:bg-muted/80 text-foreground'
            }">
            <i data-lucide="eye" class="w-3.5 h-3.5"></i> <span>${isViewingLive ? 'กำลังดูสด' : 'ดูสรุปผลสด'}</span>
          </button>
          <button type="button" onclick="exportHistoryMeetingExcel('LIVE_CURRENT')" title="ดาวน์โหลดสรุปผลสด"
            class="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition flex items-center gap-1 cursor-pointer">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> <span>Excel</span>
          </button>
        </div>
      </div>
    `;
  }

  const pastCardsHtml = history.map(rec => {
    const isSelected = window.selectedHistoryMeetingId === rec.id;
    const isOnline = rec.format === 'ONLINE';
    const isActivity = rec.format === 'ACTIVITY';
    const st = rec.stats || { total: 0, onTime: 0, late: 0, leave: 0, absent: 0 };
    const startThai = (typeof formatMeetingDateThai === 'function') ? formatMeetingDateThai(rec.date) : (rec.date || '-');
    const endThai = rec.endDate ? ((typeof formatMeetingDateThai === 'function') ? formatMeetingDateThai(rec.endDate) : rec.endDate) : startThai;
    const dateFormatted = (rec.endDate && rec.endDate !== rec.date)
      ? `${startThai} ถึง ${endThai}`
      : (startThai !== '-' ? startThai : (rec.endedDateStr || '-'));
    const schedTime = rec.scheduledEndTime || rec.endTime || '-';
    const actualTime = rec.actualEndTime || rec.endedTimeStr || '-';

    return `
      <div class="p-3 rounded-xl border transition-all ${
        isSelected
          ? 'bg-primary/[0.08] border-primary shadow-xs'
          : 'bg-card border-border hover:border-border/80'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0 space-y-1.5 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-xs sm:text-sm text-foreground truncate">${rec.title || (isActivity ? 'กิจกรรมชมรม' : 'การประชุมชมรม')}</span>
            ${isSelected ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground shrink-0">กำลังแสดงผล</span>` : ''}
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
              isActivity
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : isOnline
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }">
              <i data-lucide="${isActivity ? 'sparkles' : (isOnline ? 'globe' : 'map-pin')}" class="w-3 h-3"></i>
              ${isActivity ? `กิจกรรม (${rec.location || '-'})` : (isOnline ? `ออนไลน์ (${rec.onlinePlatform || 'Online'})` : `ออนไซต์ (${rec.location || '-'})`)}
            </span>
          </div>
          <div class="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
            <span class="inline-flex items-center gap-1"><i data-lucide="calendar" class="w-3 h-3"></i>${dateFormatted}</span>
            <span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i>กำหนดเลิก: ${schedTime} น. • ปิดจริง: ${actualTime} น.</span>
          </div>
          <div class="flex items-center gap-1.5 text-[11px] flex-wrap pt-0.5">
            <span class="text-muted-foreground">ทั้งหมด <strong>${st.total}</strong></span>
            <span class="text-border">•</span>
            <span class="text-emerald-600 dark:text-emerald-400 font-semibold">ทัน ${st.onTime}</span>
            <span class="text-border">•</span>
            <span class="text-amber-600 dark:text-amber-400 font-semibold">สาย ${st.late}</span>
            <span class="text-border">•</span>
            <span class="text-sky-600 dark:text-sky-400 font-semibold">ลา ${st.leave}</span>
            <span class="text-border">•</span>
            <span class="text-rose-600 dark:text-rose-400 font-semibold">ขาด ${st.absent}</span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button type="button" onclick="viewHistoryMeetingSummary('${rec.id}')"
            class="px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              isSelected
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'bg-muted hover:bg-muted/80 text-foreground'
            }">
            <i data-lucide="eye" class="w-3.5 h-3.5"></i> <span>${isSelected ? 'กำลังดู' : 'ดูสรุปผล'}</span>
          </button>
          <button type="button" onclick="exportHistoryMeetingExcel('${rec.id}')" title="ดาวน์โหลดรายงานสรุปรอบนี้"
            class="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition flex items-center gap-1 cursor-pointer">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> <span>Excel</span>
          </button>
          <button type="button" onclick="deleteHistoryMeeting('${rec.id}')" title="ลบประวัติรอบนี้"
            class="w-7 h-7 rounded-lg hover:bg-rose-500/15 text-muted-foreground hover:text-rose-600 flex items-center justify-center transition cursor-pointer">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');

  listEl.innerHTML = liveCardHtml + pastCardsHtml;
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  }
}
window.renderMeetingHistoryList = renderMeetingHistoryList;

function getSummaryUsers() {
  const state = window.appState;
  if (!state) return [];
  if (window.selectedHistoryMeetingId && Array.isArray(state.meetingHistory)) {
    const hist = state.meetingHistory.find(m => m.id === window.selectedHistoryMeetingId);
    if (hist && Array.isArray(hist.users)) {
      return hist.users;
    }
  }
  if (state.meeting && state.meeting.isStarted && !state.meeting.isEnded) {
    return state.users || [];
  }
  if (state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users) && state.lastMeetingSummary.users.length > 0) {
    return state.lastMeetingSummary.users;
  }
  return state.users || [];
}
window.getSummaryUsers = getSummaryUsers;

async function adminChangeUserStatus(userId, newStatus) {
  const state = window.appState;
  if (!state) return false;

  const isLive = Boolean(state.meeting && state.meeting.isStarted && !state.meeting.isEnded);
  const isEditingHistory = Boolean(window.selectedHistoryMeetingId);

  // If not editing past history and the live meeting/activity is not active, LOCK IT!
  if (!isEditingHistory && !isLive) {
    const isAct = state.meeting?.format === 'ACTIVITY';
    if (typeof window.showToast === 'function') {
      window.showToast(isAct ? 'กิจกรรมยังไม่เริ่ม กรุณากดเปิดกิจกรรมก่อนเช็คชื่อ' : 'การประชุมยังไม่เริ่ม กรุณากดเปิดการประชุมก่อนเช็คชื่อ', 'warning');
    }
    return false;
  }

  if (window.selectedHistoryMeetingId && Array.isArray(state.meetingHistory)) {
    const hist = state.meetingHistory.find(m => m.id === window.selectedHistoryMeetingId);
    if (hist && Array.isArray(hist.users)) {
      const u = hist.users.find(usr => usr.id === userId);
      if (u) {
        let reason = u.leaveReason || '';
        if (newStatus === 'LEAVE') {
          const isAct = hist?.format === 'ACTIVITY';
          const inputReason = typeof window.showPromptDialog === 'function'
            ? await window.showPromptDialog({
                title: isAct ? 'ระบุเหตุผลการลากิจกรรม' : 'ระบุเหตุผลการลาประชุม',
                message: isAct ? `ระบุเหตุผลการลากิจกรรมของ ${u.nickname}:` : `ระบุเหตุผลการลาประชุมของ ${u.nickname}:`,
                defaultValue: u.leaveReason || 'ลาป่วย / ติดภารกิจ',
                placeholder: 'กรอกเหตุผลการลา...',
                confirmText: 'บันทึกการลา',
                cancelText: 'ยกเลิก'
              })
            : (u.leaveReason || 'ผู้ดูแลระบบอนุมัติลา');
          // If cancelled, closed, or null => ABORT!
          if (inputReason === null || typeof inputReason === 'undefined') {
            return false;
          }
          reason = String(inputReason).trim();
          if (!reason) {
            if (typeof window.showToast === 'function') {
              window.showToast('กรุณาระบุเหตุผลการลา หรือกดยกเลิก', 'warning');
            }
            return false;
          }
        }
        const nowTimeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        if (newStatus === 'LEAVE') {
          u.isLeave = true; u.checkedIn = false; u.isLate = false; u.leaveReason = reason; u.checkInTimeStr = 'ลาประชุม';
        } else if (newStatus === 'ABSENT') {
          u.isLeave = false; u.checkedIn = false; u.isLate = false; u.leaveReason = ''; u.checkInTimeStr = '-'; u.attendedMinutes = 0;
        } else if (newStatus === 'LATE') {
          u.isLeave = false; u.checkedIn = true; u.isLate = true; if (['-', 'ลาประชุม', 'แจ้งลา'].includes(u.checkInTimeStr)) u.checkInTimeStr = nowTimeStr;
        } else if (newStatus === 'ONTIME') {
          u.isLeave = false; u.checkedIn = true; u.isLate = false; if (['-', 'ลาประชุม', 'แจ้งลา'].includes(u.checkInTimeStr)) u.checkInTimeStr = nowTimeStr;
        }
        hist.stats = {
          total: hist.users.length,
          onTime: hist.users.filter(usr => usr.checkedIn && !usr.isLate && !usr.isLeave).length,
          late: hist.users.filter(usr => usr.checkedIn && usr.isLate && !usr.isLeave).length,
          leave: hist.users.filter(usr => usr.isLeave).length,
          absent: hist.users.filter(usr => !usr.checkedIn && !usr.isLeave).length
        };
        window.saveLocalState();
        window.socket.emit('admin:updateMeetingHistory', hist);
        renderSummarySection();
        return true;
      }
    }
  }

  const user = (state.users || []).find(u => u.id === userId);
  const summaryUser = (!isLive && state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users))
    ? state.lastMeetingSummary.users.find(u => u.id === userId)
    : null;
  if (!user && !summaryUser) return false;
  const targetUser = user || summaryUser;
  let reason = targetUser.leaveReason || '';
  if (newStatus === 'LEAVE') {
    const isAct = state.meeting?.format === 'ACTIVITY';
    const inputReason = typeof window.showPromptDialog === 'function'
      ? await window.showPromptDialog({
          title: isAct ? 'ระบุเหตุผลการลากิจกรรม' : 'ระบุเหตุผลการลาประชุม',
          message: isAct ? `ระบุเหตุผลการลากิจกรรมของ ${targetUser.nickname}:` : `ระบุเหตุผลการลาประชุมของ ${targetUser.nickname}:`,
          defaultValue: targetUser.leaveReason || 'ลาป่วย / ติดภารกิจ',
          placeholder: 'กรอกเหตุผลการลา...',
          confirmText: 'บันทึกการลา',
          cancelText: 'ยกเลิก'
        })
      : (targetUser.leaveReason || 'ผู้ดูแลระบบอนุมัติลา');
    // If cancelled, closed, or null => ABORT!
    if (inputReason === null || typeof inputReason === 'undefined') {
      return false;
    }
    reason = String(inputReason).trim();
    if (!reason) {
      if (typeof window.showToast === 'function') {
        window.showToast('กรุณาระบุเหตุผลการลา หรือกดยกเลิก', 'warning');
      }
      return false;
    }
  }
  const nowMs = Date.now();
  const nowTimeStr = new Date(nowMs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

  const targets = isLive ? [user].filter(Boolean) : [user, summaryUser].filter(Boolean);
  targets.forEach(u => {
    u.attendanceUpdatedAt = nowMs;
    if (newStatus === 'LEAVE') {
      u.isLeave = true;
      u.checkedIn = false;
      u.isLate = false;
      u.leaveReason = reason;
      u.checkInTimeStr = 'ลาประชุม';
    } else if (newStatus === 'ABSENT') {
      u.isLeave = false;
      u.checkedIn = false;
      u.isLate = false;
      u.leaveReason = '';
      u.checkInTimeStr = '-';
      u.attendedMinutes = 0;
    } else if (newStatus === 'LATE') {
      u.isLeave = false;
      u.checkedIn = true;
      u.isLate = true;
      if (!u.checkInTimestamp) u.checkInTimestamp = nowMs;
      if (['-', 'ลาประชุม', 'แจ้งลา'].includes(u.checkInTimeStr)) u.checkInTimeStr = nowTimeStr;
    } else if (newStatus === 'ONTIME') {
      u.isLeave = false;
      u.checkedIn = true;
      u.isLate = false;
      if (!u.checkInTimestamp) u.checkInTimestamp = nowMs;
      if (['-', 'ลาประชุม', 'แจ้งลา'].includes(u.checkInTimeStr)) u.checkInTimeStr = nowTimeStr;
    }
  });

  if (!isLive && state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users)) {
    const lUsers = state.lastMeetingSummary.users;
    state.lastMeetingSummary.stats = {
      total: lUsers.length,
      onTime: lUsers.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length,
      late: lUsers.filter(u => u.checkedIn && u.isLate && !u.isLeave).length,
      leave: lUsers.filter(u => u.isLeave).length,
      absent: lUsers.filter(u => !u.checkedIn && !u.isLeave).length
    };
    if (Array.isArray(state.meetingHistory)) {
      const matchHist = state.meetingHistory.find(h => h.id === state.lastMeetingSummary.id);
      if (matchHist) {
        matchHist.users = JSON.parse(JSON.stringify(lUsers));
        matchHist.stats = JSON.parse(JSON.stringify(state.lastMeetingSummary.stats));
        window.socket.emit('admin:updateMeetingHistory', matchHist);
      }
    }
  }

  window.saveLocalState();
  window.socket.emit('admin:setAttendanceStatus', { userId, status: newStatus, reason, attendanceUpdatedAt: nowMs });
  if (typeof window.renderAll === 'function') window.renderAll();
  return true;
}

function removeQueueItem(queueId) {
  window.appState.raiseHandQueue = (window.appState.raiseHandQueue || []).filter(q => q.queueId !== queueId);
  window.saveLocalState();
  window.socket.emit('admin:removeQueue', queueId);
  if (typeof window.renderAll === 'function') window.renderAll();
}

async function clearRaiseHandQueue() {
  const queueCount = (window.appState?.raiseHandQueue || []).length;
  if (queueCount === 0) {
    if (typeof showToast === 'function') showToast('ไม่มีคิวยกมือในขณะนี้', 'info');
    return;
  }
  const confirmed = typeof window.showConfirmDialog === 'function'
    ? await window.showConfirmDialog({
        title: 'ยืนยันการล้างคิวยกมือ',
        message: `คุณต้องการล้างคิวผู้ขอยกมือทั้งหมด (${queueCount} คน) หรือไม่?`,
        confirmText: 'ล้างคิวทั้งหมด',
        isDanger: true,
        icon: 'trash-2'
      })
    : false;
  if (!confirmed) return;
  window.appState.raiseHandQueue = [];
  window.saveLocalState();
  window.socket.emit('admin:clearQueue');
  if (typeof window.renderAll === 'function') window.renderAll();
  if (typeof showToast === 'function') showToast('ล้างคิวยกมือทั้งหมดเรียบร้อยแล้ว', 'info');
}

function handleExcelImport(e) {
  const file = e.target.files[0];
  if (!file || typeof XLSX === 'undefined') return;
  const reader = new FileReader();
  reader.onload = function (evt) {
    const workbook = XLSX.read(new Uint8Array(evt.target.result), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
    if (!rows.length) return;
    const importedUsers = rows.map((r, idx) => {
      const studentId = String(r['รหัสนักศึกษา'] || r['รหัสประจำตัว'] || r['studentId'] || r['student_id'] || '').trim();
      const rawPass = String(r['รหัสผ่าน'] || r['รหัสผ่านการเข้าระบบ'] || r['password'] || '1234').trim();
      return {
        id: `COMSAN-${String(idx + 1).padStart(2, '0')}`,
        firstName: String(r['ชื่อ'] || '').trim(),
        lastName: String(r['นามสกุล'] || '').trim(),
        nickname: String(r['ชื่อเล่น'] || '').trim(),
        year: String(r['ชั้นปี'] || '').trim(),
        major: String(r['สาขา'] || '').trim(),
        position: String(r['ตำแหน่งในชมรม'] || 'สมาชิก').trim(),
        studentId: studentId || (rawPass.match(/^\d{8,12}/) ? rawPass : ''),
        password: rawPass,
        checkedIn: false,
        checkInTimeStr: '-',
        checkInTimestamp: null,
        isLate: false,
        isLeave: false,
        leaveReason: '',
        attendedMinutes: 0,
        raiseHandCount: 0,
        note: '',
        noteSubmitted: false,
        filePermission: 'NONE',
        streamPermission: 'NONE'
      };
    });
    window.appState.users = importedUsers;
    window.selectedRolesForRandom = null;
    window.saveLocalState();
    window.socket.emit('admin:importUsers', importedUsers);
    if (typeof window.renderAll === 'function') window.renderAll();
    showToast(`นำเข้าสมาชิกสำเร็จ ${importedUsers.length} คน!`, 'success');
  };
  reader.readAsArrayBuffer(file);
}

function setSummaryFilter(mode) {
  window.summaryFilterMode = mode;
  renderSummarySection();
}

function renderSummarySection() {
  const state = window.appState;
  if (!state) return;

  // Always update history list
  renderMeetingHistoryList();

  const isViewingHistory = Boolean(window.selectedHistoryMeetingId && Array.isArray(state.meetingHistory));
  const histMeeting = isViewingHistory
    ? state.meetingHistory.find(m => m.id === window.selectedHistoryMeetingId)
    : null;

  const headerInfo = document.getElementById('summaryMeetingHeaderInfo');
  const alertBanner = document.getElementById('summaryViewingHistoryAlert');
  const viewTitle = document.getElementById('viewingHistoryTitle');
  const viewDate = document.getElementById('viewingHistoryDate');
  const dlBtnText = document.getElementById('summaryDownloadBtnText');

  if (histMeeting) {
    const isAct = histMeeting.format === 'ACTIVITY';
    const histDateDisplay = (histMeeting.endDate && histMeeting.endDate !== histMeeting.date)
      ? `${histMeeting.date} ถึง ${histMeeting.endDate}`
      : (histMeeting.date || '-');
    const histSchedTime = histMeeting.scheduledEndTime || histMeeting.endTime || '-';
    const histActualTime = histMeeting.actualEndTime || histMeeting.endedTimeStr || '-';
    if (headerInfo) {
      headerInfo.textContent = `ประวัติย้อนหลัง: ${histMeeting.title} • วันที่: ${histDateDisplay} • กำหนดเลิก: ${histSchedTime} น. • ปิดจริง: ${histActualTime} น.`;
    }
    if (alertBanner) alertBanner.classList.remove('hidden');
    if (viewTitle) viewTitle.textContent = histMeeting.title || (isAct ? 'กิจกรรมย้อนหลัง' : 'การประชุมย้อนหลัง');
    if (viewDate) viewDate.textContent = `(วันที่: ${histDateDisplay} • กำหนดเลิก ${histSchedTime} น. • ปิดจริง ${histActualTime} น.)`;
    if (dlBtnText) dlBtnText.textContent = 'ดาวน์โหลด (.xlsx)';
  } else {
    if (headerInfo) {
      const isLive = Boolean(state.meeting && state.meeting.isStarted && !state.meeting.isEnded);
      const isAct = (isLive ? state.meeting?.format : state.lastMeetingSummary?.format) === 'ACTIVITY';
      const isBefore = isLive && (typeof isMeetingBeforeScheduledTime === 'function' && isMeetingBeforeScheduledTime(state.meeting));
      headerInfo.textContent = isLive
        ? (isBefore
            ? `${isAct ? 'กิจกรรมปัจจุบัน' : 'การประชุมปัจจุบัน'}: ${state.meeting.title || 'ชมรมสันทนาการ'} (เปิดล่วงหน้า - เริ่ม ${state.meeting.startTime || '07:00'} น.)`
            : `${isAct ? 'กิจกรรมปัจจุบัน' : 'การประชุมปัจจุบัน'}: ${state.meeting.title || 'ชมรมสันทนาการ'} (${isAct ? 'กำลังจัดกิจกรรม' : 'กำลังดำเนินการประชุม'})`)
        : (state.lastMeetingSummary
            ? `${isAct ? 'สรุปผลกิจกรรมล่าสุด' : 'สรุปผลการประชุมล่าสุด'}: ${state.lastMeetingSummary.title || 'ชมรมสันทนาการ'} (เสร็จสิ้นแล้ว)`
            : 'สามารถเปลี่ยนสถานะสมาชิก (ลา / ขาด / มาสาย / มาทัน) ได้โดยตรงก่อนส่งออกไฟล์ Excel');
    }
    if (alertBanner) alertBanner.classList.add('hidden');
    if (dlBtnText) dlBtnText.textContent = 'ดาวน์โหลด (.xlsx)';
  }

  const users = getSummaryUsers();
  const total = users.length;
  const onTime = users.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
  const late = users.filter(u => u.checkedIn && u.isLate && !u.isLeave).length;
  const leave = users.filter(u => u.isLeave).length;
  const absent = users.filter(u => !u.checkedIn && !u.isLeave).length;

  // Filter Buttons Style Update
  const btnAll = document.getElementById('sumBtn_ALL');
  const btnAbsent = document.getElementById('sumBtn_ABSENT_LEAVE');
  if (btnAll) {
    btnAll.className = window.summaryFilterMode === 'ALL'
      ? 'px-3 py-1.5 rounded-xl font-bold bg-primary text-primary-foreground shadow-xs transition'
      : 'px-3 py-1.5 rounded-xl font-semibold bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition';
  }
  if (btnAbsent) {
    btnAbsent.className = window.summaryFilterMode === 'ABSENT_LEAVE'
      ? 'px-3 py-1.5 rounded-xl font-bold bg-rose-500 text-white shadow-xs transition'
      : 'px-3 py-1.5 rounded-xl font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition';
  }

  // Stat Cards (Card 5 spans 2 cols on mobile for balanced layout)
  const statCards = document.getElementById('summaryStatCards');
  if (statCards) {
    statCards.innerHTML = `
      <div class="p-3.5 sm:p-4 rounded-2xl bg-muted/40 border border-border"><p class="text-xs text-muted-foreground font-semibold">ทั้งหมด</p><p class="text-xl sm:text-2xl font-bold mt-1 text-foreground">${total} คน</p></div>
      <div class="p-3.5 sm:p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20"><p class="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">มาทันเวลา</p><p class="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">${onTime} คน</p></div>
      <div class="p-3.5 sm:p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20"><p class="text-xs text-amber-600 dark:text-amber-400 font-semibold">มาสาย</p><p class="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">${late} คน</p></div>
      <div class="p-3.5 sm:p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20"><p class="text-xs text-sky-600 dark:text-sky-400 font-semibold">ลาประชุม</p><p class="text-xl sm:text-2xl font-bold text-sky-600 dark:text-sky-400 mt-1">${leave} คน</p></div>
      <div class="col-span-2 sm:col-span-1 p-3.5 sm:p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20"><p class="text-xs text-rose-600 dark:text-rose-400 font-semibold">ขาดประชุม</p><p class="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">${absent} คน</p></div>
    `;
  }

  const rawFiltered = window.summaryFilterMode === 'ABSENT_LEAVE' ? users.filter(u => !u.checkedIn || u.isLeave) : users;
  const filtered = (window.OrgManager && typeof window.OrgManager.sortUsersByMemberNumber === 'function')
    ? window.OrgManager.sortUsersByMemberNumber(rawFiltered)
    : rawFiltered;

  // 1. Mobile Cards Render (#summaryMembersMobileList)
  const mobileList = document.getElementById('summaryMembersMobileList');
  if (mobileList) {
    mobileList.innerHTML = filtered.length === 0
      ? `<div class="p-6 text-center text-xs text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border">ไม่มีรายชื่อสมาชิกที่ตรงกับเงื่อนไข</div>`
      : filtered.map(u => {
          const isLeave = Boolean(u.isLeave);
          const isLate = Boolean(u.checkedIn && u.isLate && !u.isLeave);
          const isOnTime = Boolean(u.checkedIn && !u.isLate && !u.isLeave);
          const isAbsent = Boolean(!u.checkedIn && !u.isLeave);
          const badge = isLeave
            ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-600 dark:text-sky-400 whitespace-nowrap">ลาประชุม</span>`
            : isLate
            ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-600 dark:text-amber-400 whitespace-nowrap">มาสาย</span>`
            : isOnTime
            ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 whitespace-nowrap">มาทันเวลา</span>`
            : `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-600 dark:text-rose-400 whitespace-nowrap">ขาดประชุม</span>`;

          const detailInfo = isLeave
            ? `<div class="text-[11px] text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg">เหตุผลลา: <span class="font-medium text-foreground">${u.leaveReason || 'แจ้งลา'}</span></div>`
            : (u.checkedIn && u.checkInTimeStr && u.checkInTimeStr !== '-')
            ? `<div class="text-[11px] text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg">เวลาเข้า: <span class="font-medium text-foreground">${u.checkInTimeStr}</span></div>`
            : '';

          return `
            <div class="p-3.5 rounded-2xl bg-card border border-border shadow-2xs space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="w-8 h-8 rounded-full overflow-hidden bg-primary/10 shrink-0 border border-primary/20 shadow-2xs">
                    ${typeof window.getAvatarImageHtml === 'function' ? window.getAvatarImageHtml(u) : ''}
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="font-bold text-xs text-foreground truncate">${(typeof window.getMemberDisplayId === 'function' ? window.getMemberDisplayId(u) : u.id)} • ${u.nickname}</span>
                      <span class="text-[11px] text-muted-foreground shrink-0">(${u.position || 'สมาชิก'})</span>
                    </div>
                    <p class="text-xs text-muted-foreground mt-0.5 truncate">${u.firstName} ${u.lastName}</p>
                  </div>
                </div>
                <div class="shrink-0">${badge}</div>
              </div>
              ${detailInfo}
              <div class="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
                <span class="text-[11px] text-muted-foreground font-medium shrink-0">เปลี่ยนสถานะ:</span>
                <div class="grid grid-cols-4 gap-1.5 flex-1 max-w-[280px]">
                  <button type="button" onclick="adminChangeUserStatus('${u.id}', 'LEAVE')"
                    class="py-1.5 px-1 rounded-lg text-xs font-bold transition text-center shadow-2xs ${isLeave ? 'bg-sky-600 text-white' : 'bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20'}">
                    ลา
                  </button>
                  <button type="button" onclick="adminChangeUserStatus('${u.id}', 'ABSENT')"
                    class="py-1.5 px-1 rounded-lg text-xs font-bold transition text-center shadow-2xs ${isAbsent ? 'bg-rose-600 text-white' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'}">
                    ขาด
                  </button>
                  <button type="button" onclick="adminChangeUserStatus('${u.id}', 'LATE')"
                    class="py-1.5 px-1 rounded-lg text-xs font-bold transition text-center shadow-2xs ${isLate ? 'bg-amber-500 text-slate-950' : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'}">
                    มาสาย
                  </button>
                  <button type="button" onclick="adminChangeUserStatus('${u.id}', 'ONTIME')"
                    class="py-1.5 px-1 rounded-lg text-xs font-bold transition text-center shadow-2xs ${isOnTime ? 'bg-emerald-600 text-white' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'}">
                    มาทัน
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('');
  }

  // 2. Desktop Table Render (#summaryMembersTableBody)
  const tbody = document.getElementById('summaryMembersTableBody');
  if (tbody) {
    tbody.innerHTML = filtered.map(u => {
      const isLeave = Boolean(u.isLeave);
      const isLate = Boolean(u.checkedIn && u.isLate && !u.isLeave);
      const isOnTime = Boolean(u.checkedIn && !u.isLate && !u.isLeave);
      const isAbsent = Boolean(!u.checkedIn && !u.isLeave);
      const badge = isLeave
        ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-600 dark:text-sky-400 whitespace-nowrap">ลาประชุม</span>`
        : isLate
        ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-600 dark:text-amber-400 whitespace-nowrap">มาสาย</span>`
        : isOnTime
        ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 whitespace-nowrap">มาทันเวลา</span>`
        : `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-600 dark:text-rose-400 whitespace-nowrap">ขาดประชุม</span>`;
      return `
        <tr class="hover:bg-muted/30 transition-colors">
          <td class="py-3 px-4 font-bold text-foreground whitespace-nowrap">
            <div class="flex items-center gap-2.5">
              <span class="w-7 h-7 rounded-full overflow-hidden shrink-0 inline-flex items-center justify-center bg-primary/10 border border-primary/20 shadow-2xs">
                ${typeof window.getAvatarImageHtml === 'function' ? window.getAvatarImageHtml(u) : ''}
              </span>
              <span>${(typeof window.getMemberDisplayId === 'function' ? window.getMemberDisplayId(u) : u.id)} • ${u.nickname}</span>
            </div>
          </td>
          <td class="py-3 px-4 text-muted-foreground">${u.firstName} ${u.lastName} <span class="text-xs">(${u.position})</span></td>
          <td class="py-3 px-4">${badge}</td>
          <td class="py-3 px-4 text-muted-foreground whitespace-nowrap">${isLeave ? (u.leaveReason || 'แจ้งลา') : (u.checkInTimeStr || '-')}</td>
          <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
            <button type="button" onclick="adminChangeUserStatus('${u.id}', 'LEAVE')" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${isLeave ? 'bg-sky-600 text-white' : 'bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25'}">ลา</button>
            <button type="button" onclick="adminChangeUserStatus('${u.id}', 'ABSENT')" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${isAbsent ? 'bg-rose-600 text-white' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25'}">ขาด</button>
            <button type="button" onclick="adminChangeUserStatus('${u.id}', 'LATE')" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${isLate ? 'bg-amber-500 text-slate-950' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'}">มาสาย</button>
            <button type="button" onclick="adminChangeUserStatus('${u.id}', 'ONTIME')" class="px-2.5 py-1 rounded-lg text-xs font-bold transition ${isOnTime ? 'bg-emerald-600 text-white' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'}">มาทัน</button>
          </td>
        </tr>
      `;
    }).join('');
  }
}

function renderAdminOnlineMeetingQr() {
  const state = window.appState;
  const qrBox = document.getElementById('adminOnlineQrBox');
  if (!qrBox || !state || !state.meeting) return;
  const token = state.meeting.checkinToken || '';
  if (!token) return;

  const checkinUrl = `${window.location.origin}/?checkin=${encodeURIComponent(token)}`;
  qrBox.innerHTML = '';
  if (typeof QRCode !== 'undefined') {
    new QRCode(qrBox, {
      text: checkinUrl,
      width: 190,
      height: 190,
      colorDark: '#0f172a',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  }
}

function openAdminQrFullscreen() {
  const state = window.appState;
  const modal = document.getElementById('adminFullscreenQrModal');
  const canvas = document.getElementById('adminFullscreenQrCanvas');
  const title = document.getElementById('adminFsQrMeetingTitle');
  const tokenDisplay = document.getElementById('adminFullscreenTokenDisplay');
  if (!modal || !state || !state.meeting) return;

  if (!state.meeting.isStarted || state.meeting.isEnded) {
    if (typeof showToast === 'function') {
      showToast('ต้องเปิดการประชุมก่อนจึงจะสามารถเปิด QR Code เช็คชื่อได้', 'warning');
    }
    return;
  }

  const token = state.meeting.checkinToken || '';
  if (title) title.textContent = state.meeting.title || 'การประชุมออนไลน์';
  if (tokenDisplay) tokenDisplay.textContent = token || 'CS-XXXXXX';

  if (canvas && token) {
    const checkinUrl = `${window.location.origin}/?checkin=${encodeURIComponent(token)}`;
    canvas.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(canvas, {
        text: checkinUrl,
        width: 250,
        height: 250,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.H
      });
    }
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeAdminQrFullscreen() {
  const modal = document.getElementById('adminFullscreenQrModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function copyAdminCheckinToken() {
  const state = window.appState;
  const token = state.meeting?.checkinToken || '';
  if (!token) return;
  navigator.clipboard.writeText(token).then(() => {
    showToast(`คัดลอกรหัสเช็คชื่อ "${token}" เรียบร้อยแล้ว`, 'success');
  }).catch(() => {
    if (typeof window.showPromptDialog === 'function') {
      window.showPromptDialog({
        title: 'รหัสเช็คชื่อการประชุม',
        message: 'คุณสามารถคัดลอกรหัสด้านล่างนี้เพื่อส่งให้สมาชิก:',
        defaultValue: token,
        confirmText: 'ปิด',
        icon: 'key'
      });
    } else {
      showToast(`รหัสเช็คชื่อ: ${token}`, 'info');
    }
  });
}

function copyAdminCheckinLink() {
  const state = window.appState;
  const token = state.meeting?.checkinToken || '';
  if (!token) return;
  const url = `${window.location.origin}/?checkin=${encodeURIComponent(token)}`;
  navigator.clipboard.writeText(url).then(() => {
    showToast('คัดลอกลิงก์เช็คชื่ออัตโนมัติเรียบร้อยแล้ว', 'success');
  }).catch(() => {
    if (typeof window.showPromptDialog === 'function') {
      window.showPromptDialog({
        title: 'ลิงก์เช็คชื่ออัตโนมัติ',
        message: 'คุณสามารถคัดลอกลิงก์ด้านล่างนี้เพื่อส่งให้สมาชิก:',
        defaultValue: url,
        confirmText: 'ปิด',
        icon: 'link'
      });
    } else {
      showToast('คัดลอกลิงก์เช็คชื่อเรียบร้อยแล้ว', 'info');
    }
  });
}

// =========================================================================
// ADMIN CLOUD DATABASE (SUPABASE) SETTINGS CONTROLLER
// =========================================================================

function updateSupabaseStatusBadge(isConnected, message) {
  const badges = document.querySelectorAll('.supabase-status-badge');
  badges.forEach(badge => {
    if (isConnected) {
      badge.className = 'supabase-status-badge inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';
      badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>Supabase เชื่อมต่อแล้ว</span>';
      badge.title = message || 'เชื่อมต่อ Supabase Realtime & Database เรียบร้อย';
    } else {
      badge.className = 'supabase-status-badge inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20';
      badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span><span>ออฟไลน์</span>';
      badge.title = message || 'ยังไม่ได้เชื่อมต่อ Supabase';
    }
  });
}

async function initAdminSupabaseSettingsUI() {
  const urlInput = document.getElementById('settingSupabaseUrl');
  const keyInput = document.getElementById('settingSupabaseKey');
  if (!urlInput || !keyInput) return;

  let url = '';
  let anonKey = '';
  let isConfigured = false;

  if (typeof window.SupabaseConfigManager !== 'undefined') {
    const creds = await window.SupabaseConfigManager.getCredentials();
    if (creds) {
      url = creds.url || '';
      anonKey = creds.anonKey || '';
      isConfigured = Boolean(creds.isConfigured);
    }
  } else {
    try {
      url = localStorage.getItem('comsan_supabase_url') || '';
      anonKey = localStorage.getItem('comsan_supabase_anon_key') || '';
      isConfigured = Boolean(url && anonKey);
    } catch (e) {}
  }

  if (url && !urlInput.value) urlInput.value = url;
  if (anonKey && !keyInput.value) keyInput.value = anonKey;

  updateSupabaseStatusBadge(isConfigured, isConfigured ? 'เชื่อมต่อ Supabase สำเร็จ' : 'ออฟไลน์');

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

async function saveSupabaseSettingsFromModal() {
  const urlInput = document.getElementById('settingSupabaseUrl');
  const keyInput = document.getElementById('settingSupabaseKey');
  const url = urlInput ? urlInput.value.trim() : '';
  const key = keyInput ? keyInput.value.trim() : '';

  if (!url || !key) {
    if (typeof window.showToast === 'function') {
      window.showToast('กรุณากรอก Supabase URL และ Anon Key ให้ครบถ้วน', 'warning');
    }
    return;
  }

  if (typeof window.SupabaseConfigManager !== 'undefined') {
    await window.SupabaseConfigManager.saveCredentials(url, key);
  } else {
    localStorage.setItem('comsan_supabase_url', url);
    localStorage.setItem('comsan_supabase_anon_key', key);
  }

  if (window.SupabaseSocketAdapter) {
    try {
      const adapter = new window.SupabaseSocketAdapter();
      const ok = await adapter.init({ url, anonKey: key });
      if (ok) {
        if (window.socket && typeof window.socket.setEngine === 'function') {
          window.socket.setEngine(adapter);
        } else {
          window.socket = adapter;
        }
      }
    } catch (e) {
      console.warn('Supabase adapter reinit failed:', e);
    }
  }

  updateSupabaseStatusBadge(true, 'บันทึกและเชื่อมต่อแล้ว');
  if (typeof window.showToast === 'function') {
    window.showToast('บันทึกการตั้งค่า Supabase เรียบร้อยแล้ว', 'success');
  }
}

async function testSupabaseConnectionFromModal() {
  const urlInput = document.getElementById('settingSupabaseUrl');
  const keyInput = document.getElementById('settingSupabaseKey');
  const url = urlInput ? urlInput.value.trim() : '';
  const key = keyInput ? keyInput.value.trim() : '';

  if (!url || !key) {
    if (typeof window.showToast === 'function') {
      window.showToast('กรุณากรอก Supabase URL และ Anon Key ก่อนทดสอบ', 'warning');
    }
    return;
  }

  if (typeof window.showToast === 'function') {
    window.showToast('กำลังทดสอบการเชื่อมต่อกับ Supabase...', 'info');
  }

  try {
    const cleanUrl = url.replace(/\/+$/, '');
    const testEndpoint = `${cleanUrl}/rest/v1/comsan_meeting_state?select=id&limit=1`;
    const resp = await fetch(testEndpoint, {
      method: 'GET',
      headers: {
        'apikey': key,
        'Authorization': `Bearer ${key}`
      }
    });

    if (resp.status === 401 || resp.status === 403) {
      updateSupabaseStatusBadge(false, 'Anon Key ไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึง');
      if (typeof window.showToast === 'function') {
        window.showToast('Anon Key ไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึง กรุณาตรวจสอบอีกครั้ง', 'error');
      }
      return;
    }

    if (!resp.ok && resp.status !== 404) {
      updateSupabaseStatusBadge(false, 'เชื่อมต่อไม่สำเร็จ (' + resp.status + ')');
      if (typeof window.showToast === 'function') {
        window.showToast('เชื่อมต่อไม่สำเร็จ (HTTP ' + resp.status + ')', 'error');
      }
      return;
    }

    updateSupabaseStatusBadge(true, 'เชื่อมต่อ Supabase สำเร็จ');
    if (typeof window.showToast === 'function') {
      window.showToast('ทดสอบการเชื่อมต่อ Supabase สำเร็จ พร้อมใช้งาน!', 'success');
    }
  } catch (err) {
    console.error('Supabase test connection error:', err);
    updateSupabaseStatusBadge(false, 'เชื่อมต่อไม่สำเร็จ');
    if (typeof window.showToast === 'function') {
      window.showToast('ไม่สามารถเชื่อมต่อ Supabase ได้: ' + (err.message || 'Network error'), 'error');
    }
  }
}

async function uploadLocalStateToSupabase() {
  const urlInput = document.getElementById('settingSupabaseUrl');
  const keyInput = document.getElementById('settingSupabaseKey');
  const url = urlInput ? urlInput.value.trim() : '';
  const key = keyInput ? keyInput.value.trim() : '';

  if (!url || !key) {
    if (typeof window.showToast === 'function') {
      window.showToast('กรุณากรอกและบันทึกการตั้งค่า Supabase ก่อนซิงค์', 'warning');
    }
    return;
  }

  if (!window.appState) {
    if (typeof window.showToast === 'function') {
      window.showToast('ไม่พบข้อมูลสถานะการประชุมที่จะซิงค์', 'warning');
    }
    return;
  }

  if (typeof window.showToast === 'function') {
    window.showToast('กำลังซิงค์ข้อมูลขึ้น Supabase Cloud...', 'info');
  }

  try {
    const activeRowId = (window.OrgManager && typeof window.OrgManager.getActiveStateRowId === 'function')
      ? window.OrgManager.getActiveStateRowId()
      : 'current';
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      const client = window.supabase.createClient(url, key);
      const { error } = await client
        .from('comsan_meeting_state')
        .upsert({
          id: activeRowId,
          state: window.appState,
          updated_at: new Date().toISOString()
        });
      if (error) throw error;
    } else {
      const cleanUrl = url.replace(/\/+$/, '');
      const endpoint = `${cleanUrl}/rest/v1/comsan_meeting_state`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'apikey': key,
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          id: activeRowId,
          state: window.appState,
          updated_at: new Date().toISOString()
        })
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(errText || `HTTP status ${resp.status}`);
      }
    }

    updateSupabaseStatusBadge(true, 'ซิงค์ข้อมูลสำเร็จ');
    if (typeof window.showToast === 'function') {
      window.showToast('ซิงค์ข้อมูลขึ้น Supabase Cloud เรียบร้อยแล้ว', 'success');
    }
  } catch (err) {
    console.error('Upload to Supabase error:', err);
    if (typeof window.showToast === 'function') {
      window.showToast('การซิงค์ข้อมูลล้มเหลว: ' + (err.message || 'Error'), 'error');
    }
  }
}

function disconnectSupabaseFromModal() {
  if (typeof window.SupabaseConfigManager !== 'undefined') {
    window.SupabaseConfigManager.clearCredentials();
  } else {
    localStorage.removeItem('comsan_supabase_url');
    localStorage.removeItem('comsan_supabase_anon_key');
  }

  const urlInput = document.getElementById('settingSupabaseUrl');
  const keyInput = document.getElementById('settingSupabaseKey');
  if (urlInput) urlInput.value = '';
  if (keyInput) keyInput.value = '';

  updateSupabaseStatusBadge(false, 'ออฟไลน์');
  if (typeof window.showToast === 'function') {
    window.showToast('ตัดการเชื่อมต่อ Supabase เรียบร้อยแล้ว', 'info');
  }
}

// ========================================================
// MySQL / MariaDB Database Connection Settings
// ========================================================
async function initDbConfigUI() {
  const hostInput = document.getElementById('dbCfgHost');
  const portInput = document.getElementById('dbCfgPort');
  const nameInput = document.getElementById('dbCfgName');
  const userInput = document.getElementById('dbCfgUser');
  const passInput = document.getElementById('dbCfgPass');
  if (!hostInput) return;

  // Set default InfinityFree credentials if inputs are default/empty
  if (!hostInput.value || hostInput.value === 'localhost') {
    hostInput.value = 'sql204.infinityfree.com';
    if (portInput) portInput.value = '3306';
    if (nameInput) nameInput.value = 'if0_43235981_meet';
    if (userInput) userInput.value = 'if0_43235981';
    if (passInput) passInput.value = 'meet2026';
  }

  const saved = localStorage.getItem('comsan_db_config');
  if (saved) {
    try {
      const cfg = JSON.parse(saved);
      if (cfg.host) hostInput.value = cfg.host;
      if (cfg.port) portInput.value = cfg.port;
      if (cfg.dbname) nameInput.value = cfg.dbname;
      if (cfg.user) userInput.value = cfg.user;
      if (cfg.pass !== undefined) passInput.value = cfg.pass;
      if (cfg.lastStatus) {
        updateDbStatusBadge(cfg.lastStatus === 'success', cfg.lastStatusText || 'บันทึกไว้แล้ว');
      }
    } catch (e) {
      console.warn('Failed to parse saved DB config', e);
    }
  }

  // Fetch shared config from legacy PHP server only when Supabase Cloud is not configured
  if (window.COMSAN_SUPABASE_CONFIG && window.COMSAN_SUPABASE_CONFIG.url) return;
  try {
    const endpoints = ['api/db_config.php', '/api/db_config.php', '../api/db_config.php'];
    for (const ep of endpoints) {
      try {
        const r = await fetch(ep);
        if (r.ok) {
          const res = await r.json();
          if (res && res.data) {
            if (res.data.host) hostInput.value = res.data.host;
            if (res.data.port) portInput.value = res.data.port;
            if (res.data.dbname) nameInput.value = res.data.dbname;
            if (res.data.user) userInput.value = res.data.user;
            if (res.data.pass !== undefined) passInput.value = res.data.pass;
            updateDbStatusBadge(true, 'ซิงค์จากเซิร์ฟเวอร์');
          }
          break;
        }
      } catch (err) {}
    }
  } catch (e) {}
}

async function saveDbConfig() {
  const host = document.getElementById('dbCfgHost')?.value.trim() || 'localhost';
  const port = document.getElementById('dbCfgPort')?.value.trim() || '3306';
  const dbname = document.getElementById('dbCfgName')?.value.trim() || 'comsan_meeting';
  const user = document.getElementById('dbCfgUser')?.value.trim() || 'root';
  const pass = document.getElementById('dbCfgPass')?.value ?? '';

  const cfg = {
    host,
    port,
    dbname,
    user,
    pass,
    updatedAt: new Date().toISOString()
  };

  localStorage.setItem('comsan_db_config', JSON.stringify(cfg));

  // Sync to server via PHP API so all devices share the configuration
  // Supports POST with seamless GET fallback if InfinityFree blocks POST with 403
  try {
    const endpoints = ['api/db_config.php', '/api/db_config.php', '../api/db_config.php'];
    for (const ep of endpoints) {
      let saved = false;
      // 1. Try POST
      try {
        const r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cfg)
        });
        if (r.ok) {
          saved = true;
          break;
        }
      } catch (err) {}

      // 2. Fallback to GET query parameters
      if (!saved) {
        try {
          const getUrl = `${ep}?action=save&host=${encodeURIComponent(host)}&port=${encodeURIComponent(port)}&dbname=${encodeURIComponent(dbname)}&user=${encodeURIComponent(user)}&pass=${encodeURIComponent(pass)}&_t=${Date.now()}`;
          const r2 = await fetch(getUrl);
          if (r2.ok) {
            saved = true;
            break;
          }
        } catch (err2) {}
      }
    }
  } catch (e) {}

  if (typeof window.showToast === 'function') {
    window.showToast('บันทึกการตั้งค่าฐานข้อมูลสำเร็จ (ซิงค์ทุกอุปกรณ์)!', 'success');
  }
}

function updateDbStatusBadge(isSuccess, text) {
  const badge = document.getElementById('dbConnStatusBadge');
  if (!badge) return;
  badge.className = isSuccess
    ? 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 whitespace-nowrap'
    : 'px-3 py-1 rounded-full text-xs font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 whitespace-nowrap';
  badge.textContent = text || (isSuccess ? 'เชื่อมต่อสำเร็จ' : 'เชื่อมต่อล้มเหลว');
}

function toggleDbPassVisibility() {
  const passInput = document.getElementById('dbCfgPass');
  const eyeIcon = document.getElementById('dbPassEyeIcon');
  if (!passInput) return;
  if (passInput.type === 'password') {
    passInput.type = 'text';
    if (eyeIcon) eyeIcon.setAttribute('data-lucide', 'eye-off');
  } else {
    passInput.type = 'password';
    if (eyeIcon) eyeIcon.setAttribute('data-lucide', 'eye');
  }
  if (typeof lucide !== 'undefined' && lucide.createIcons) {
    lucide.createIcons();
  }
}

async function testDbConnection() {
  const host = document.getElementById('dbCfgHost')?.value.trim() || 'localhost';
  const port = document.getElementById('dbCfgPort')?.value.trim() || '3306';
  const dbname = document.getElementById('dbCfgName')?.value.trim() || 'comsan_meeting';
  const user = document.getElementById('dbCfgUser')?.value.trim() || 'root';
  const pass = document.getElementById('dbCfgPass')?.value ?? '';

  const resultBox = document.getElementById('dbTestResultBox');
  const badge = document.getElementById('dbConnStatusBadge');
  if (badge) {
    badge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 whitespace-nowrap animate-pulse';
    badge.textContent = 'กำลังทดสอบ...';
  }

  if (resultBox) {
    resultBox.className = 'p-3.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-xs text-indigo-700 dark:text-indigo-300 font-medium flex items-start gap-2.5';
    resultBox.innerHTML = '<span>กำลังส่งคำขอทดสอบการเชื่อมต่อไปยังฐานข้อมูล...</span>';
    resultBox.classList.remove('hidden');
  }

  try {
    const testEndpoints = ['/api/test_db.php', 'api/test_db.php', '../api/test_db.php'];
    let data = null;
    let lastError = null;

    for (const ep of testEndpoints) {
      // 1. Try POST
      try {
        const r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host, port, dbname, user, pass })
        });
        if (r.ok || r.status === 500 || r.status === 400) {
          data = await r.json();
          break;
        }
      } catch (err) {
        lastError = err;
      }

      // 2. If POST fails or blocked with 403 on InfinityFree, fallback to GET query
      if (!data) {
        try {
          const getUrl = `${ep}?host=${encodeURIComponent(host)}&port=${encodeURIComponent(port)}&dbname=${encodeURIComponent(dbname)}&user=${encodeURIComponent(user)}&pass=${encodeURIComponent(pass)}&_t=${Date.now()}`;
          const r2 = await fetch(getUrl);
          if (r2.ok || r2.status === 500 || r2.status === 400) {
            data = await r2.json();
            break;
          }
        } catch (err2) {
          lastError = err2;
        }
      }
    }

    if (data && data.status === 'success') {
      updateDbStatusBadge(true, 'เชื่อมต่อสำเร็จ');
      if (resultBox) {
        resultBox.className = 'p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-start gap-2.5';
        resultBox.innerHTML = `<div>
          <b class="text-emerald-600 dark:text-emerald-400">${data.message || 'เชื่อมต่อสำเร็จ!'}</b>
          <div class="mt-1 text-[11px] opacity-90 space-y-0.5">
            <div>• Database: <span class="font-mono font-bold">${data.data?.database || dbname}</span></div>
            <div>• Host: <span class="font-mono">${data.data?.host || host}:${data.data?.port || port}</span></div>
            <div>• Version: <span class="font-mono">${data.data?.version || 'N/A'}</span></div>
          </div>
        </div>`;
      }
      if (typeof window.showToast === 'function') {
        window.showToast('เชื่อมต่อฐานข้อมูล MySQL สำเร็จ!', 'success');
      }
      const saved = localStorage.getItem('comsan_db_config');
      const cfg = saved ? JSON.parse(saved) : {};
      cfg.lastStatus = 'success';
      cfg.lastStatusText = 'เชื่อมต่อสำเร็จ';
      localStorage.setItem('comsan_db_config', JSON.stringify(cfg));
    } else {
      const errMsg = data?.message || lastError?.message || 'ไม่สามารถติดต่อ PHP API เพื่อทดสอบการเชื่อมต่อได้';
      updateDbStatusBadge(false, 'เชื่อมต่อไม่สำเร็จ');
      if (resultBox) {
        resultBox.className = 'p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 font-medium flex items-start gap-2.5';
        resultBox.innerHTML = `<div>
          <b class="text-rose-600 dark:text-rose-400">การเชื่อมต่อล้มเหลว</b>
          <p class="mt-1 text-[11px]">${errMsg}</p>
          <p class="mt-1.5 text-[11px] opacity-80">ตรวจสอบว่าได้อัปโหลดไฟล์ <code class="font-mono bg-rose-500/20 px-1 rounded">config.php</code> และ <code class="font-mono bg-rose-500/20 px-1 rounded">api/test_db.php</code> ไปยัง Hosting หรือ XAMPP หรือยัง</p>
        </div>`;
      }
      if (typeof window.showToast === 'function') {
        window.showToast('การเชื่อมต่อล้มเหลว ตรวจสอบข้อมูลอีกครั้ง', 'error');
      }
    }
  } catch (err) {
    updateDbStatusBadge(false, 'ข้อผิดพลาด');
    if (resultBox) {
      resultBox.className = 'p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 font-medium flex items-start gap-2.5';
      resultBox.innerHTML = `<div>
        <b class="text-rose-600 dark:text-rose-400">ข้อผิดพลาดในการเชื่อมต่อ</b>
        <p class="mt-1 text-[11px]">${err.message || 'Network Error'}</p>
      </div>`;
    }
  }
}

function generateConfigPhp() {
  const host = document.getElementById('dbCfgHost')?.value.trim() || 'localhost';
  const port = document.getElementById('dbCfgPort')?.value.trim() || '3306';
  const dbname = document.getElementById('dbCfgName')?.value.trim() || 'comsan_meeting';
  const user = document.getElementById('dbCfgUser')?.value.trim() || 'root';
  const pass = document.getElementById('dbCfgPass')?.value ?? '';

  const phpCode = `<?php
/**
 * Database Configuration (config.php)
 * ระบบจัดการฐานข้อมูล COMSAN Meeting System
 */

date_default_timezone_set('Asia/Bangkok');

define('DB_HOST', '${host}');
define('DB_PORT', '${port}');
define('DB_NAME', '${dbname}');
define('DB_USER', '${user}');
define('DB_PASS', '${pass}');
define('DB_CHARSET', 'utf8mb4');

try {
    $dsn = "mysql:host=" . DB_HOST . ";port=" . DB_PORT . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES " . DB_CHARSET
    ];
    $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
    $conn = $pdo;
} catch (PDOException $e) {
    error_log("Database Connection Error: " . $e->getMessage());
    die(json_encode([
        'status' => 'error',
        'message' => 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้: ' . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE));
}
`;

  navigator.clipboard.writeText(phpCode).then(() => {
    if (typeof window.showToast === 'function') {
      window.showToast('คัดลอกโค้ด config.php ลงคลิปบอร์ดแล้ว!', 'success');
    }
  }).catch(() => {
    if (typeof window.showPromptDialog === 'function') {
      window.showPromptDialog({
        title: 'โค้ดการเชื่อมต่อฐานข้อมูล config.php',
        message: 'คุณสามารถคัดลอกโค้ดด้านล่างนี้ไปวางในไฟล์ config.php:',
        defaultValue: phpCode,
        confirmText: 'ปิด',
        icon: 'database'
      });
    } else if (typeof window.showToast === 'function') {
      window.showToast('กรุณาคัดลอกโค้ด config.php จากหน้านี้', 'info');
    }
  });
}


// =========================================================================
// SELECT MEETING/ACTIVITY FROM CLUB CALENDAR CONTROLLER
// =========================================================================
window.selectCalendarEventFilter = 'ALL';

function openSelectFromCalendarModal() {
  const modal = document.getElementById('selectFromCalendarModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');

  const searchInput = document.getElementById('calendarEventSearchInput');
  if (searchInput) searchInput.value = '';
  window.selectCalendarEventFilter = 'ALL';
  updateSelectCalendarFilterTabs();
  renderSelectableCalendarEvents();

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    setTimeout(() => window.lucide.createIcons(), 50);
  }
}

function closeSelectFromCalendarModal() {
  const modal = document.getElementById('selectFromCalendarModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function setSelectCalendarFilter(filter) {
  window.selectCalendarEventFilter = filter || 'ALL';
  updateSelectCalendarFilterTabs();
  renderSelectableCalendarEvents();
}

function updateSelectCalendarFilterTabs() {
  const tabs = ['ALL', 'MEETING', 'EVENT', 'PROJECT'];
  tabs.forEach(t => {
    const btn = document.getElementById(`calPickTab_${t}`);
    if (!btn) return;
    const isActive = window.selectCalendarEventFilter === t;
    btn.className = isActive
      ? 'cal-pick-tab px-3 py-1 rounded-lg font-bold bg-primary text-primary-foreground shadow-2xs transition cursor-pointer'
      : 'cal-pick-tab px-3 py-1 rounded-lg font-medium bg-muted/60 text-muted-foreground hover:text-foreground transition cursor-pointer';
  });
}

function renderSelectableCalendarEvents() {
  const container = document.getElementById('calendarEventsSelectList');
  const countLabel = document.getElementById('calendarEventsCountLabel');
  if (!container) return;

  const events = (typeof window.getAllCalendarEventsForMain === 'function')
    ? window.getAllCalendarEventsForMain()
    : ((window.appState && Array.isArray(window.appState.calendarEvents)) ? window.appState.calendarEvents : []);

  const searchInput = document.getElementById('calendarEventSearchInput');
  const query = (searchInput?.value || '').trim().toLowerCase();
  const filter = window.selectCalendarEventFilter || 'ALL';

  let filtered = events.filter(evt => {
    if (!evt || !evt.title) return false;
    
    // Filter by tab
    if (filter === 'MEETING') {
      const isMtg = evt.category === 'MEETING' || (evt.title || '').includes('ประชุม');
      if (!isMtg) return false;
    }
    if (filter === 'EVENT') {
      const isEvt = evt.category === 'EVENT' || evt.isProjectEvent || String(evt.category || '').startsWith('CAT_') || (evt.title || '').includes('กิจกรรม');
      if (!isEvt) return false;
    }
    if (filter === 'PROJECT' && !evt.isProjectEvent && !evt.projectId) return false;

    // Filter by search query
    if (query) {
      const matchTitle = (evt.title || '').toLowerCase().includes(query);
      const matchDesc = (evt.description || '').toLowerCase().includes(query);
      const matchLoc = (evt.location || '').toLowerCase().includes(query);
      const matchPrj = (evt.projectTitle || '').toLowerCase().includes(query);
      if (!matchTitle && !matchDesc && !matchLoc && !matchPrj) return false;
    }
    return true;
  });

  if (countLabel) countLabel.textContent = `พบ ${filtered.length} รายการ`;

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="p-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border space-y-2">
        <i data-lucide="calendar-x" class="w-8 h-8 text-muted-foreground/40 mx-auto block"></i>
        <p class="font-semibold text-foreground">ไม่พบรายการในปฏิทินที่ตรงกับเงื่อนไข</p>
        <p class="text-[11px] opacity-75">คุณสามารถเพิ่มกิจกรรมหรือการประชุมใหม่ได้ที่เมนูปฏิทินงาน</p>
      </div>
    `;
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
    return;
  }

  container.innerHTML = filtered.map(evt => {
    const isMeeting = evt.category === 'MEETING';
    const isEvent = evt.category === 'EVENT' || evt.isProjectEvent || String(evt.category || '').startsWith('CAT_');
    const catLabel = isEvent ? 'กิจกรรมชมรม' : (isMeeting ? 'การประชุม' : (evt.category || 'กำหนดการ'));
    const catBadgeClass = isEvent
      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
      : (isMeeting ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30' : 'bg-primary/10 text-primary border border-primary/20');
    const catIcon = isEvent ? 'sparkles' : (isMeeting ? 'users' : 'calendar');

    const dateFormatted = (evt.endDate && evt.endDate !== evt.startDate)
      ? `${evt.startDate} ถึง ${evt.endDate}`
      : (evt.startDate || '-');
    const timeFormatted = (evt.startTime && evt.startTime !== '00:00')
      ? `${evt.startTime} - ${evt.endTime || '19:00'} น.`
      : 'ตลอดทั้งวัน';

    const safeId = encodeURIComponent(String(evt.id));

    return `
      <div class="p-3.5 rounded-2xl bg-card border border-border hover:border-primary/50 transition shadow-2xs space-y-2 group">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div class="min-w-0 space-y-1.5 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${catBadgeClass}">
                <i data-lucide="${catIcon}" class="w-3 h-3"></i> ${catLabel}
              </span>
              ${evt.isProjectEvent ? `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground border border-border">
                  <i data-lucide="folder-kanban" class="w-2.5 h-2.5"></i> ${evt.projectTitle || 'โครงการ'}
                </span>
              ` : ''}
              <h4 class="font-bold text-xs sm:text-sm text-foreground group-hover:text-primary transition-colors">${evt.title}</h4>
            </div>

            <div class="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
              <span class="inline-flex items-center gap-1">
                <i data-lucide="calendar" class="w-3 h-3 text-muted-foreground"></i> ${dateFormatted}
              </span>
              <span class="inline-flex items-center gap-1">
                <i data-lucide="clock" class="w-3 h-3 text-muted-foreground"></i> ${timeFormatted}
              </span>
              ${evt.location ? `
                <span class="inline-flex items-center gap-1 text-foreground/80 font-medium truncate max-w-[260px]">
                  <i data-lucide="map-pin" class="w-3 h-3 text-rose-500 shrink-0"></i> ${evt.location}
                </span>
              ` : ''}
            </div>

            ${evt.description && evt.description !== evt.title ? `
              <p class="text-xs text-muted-foreground line-clamp-2 bg-muted/30 p-2 rounded-xl border border-border/50">
                ${evt.description}
              </p>
            ` : ''}
          </div>

          <button type="button" onclick="applyCalendarEventToMeetingSetup(decodeURIComponent('${safeId}'))"
            class="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 shadow-2xs active:scale-95 cursor-pointer self-end sm:self-center">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>เลือกใช้งาน</span>
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function applyCalendarEventToMeetingSetup(eventId) {
  const events = (typeof window.getAllCalendarEventsForMain === 'function')
    ? window.getAllCalendarEventsForMain()
    : ((window.appState && Array.isArray(window.appState.calendarEvents)) ? window.appState.calendarEvents : []);

  const evt = events.find(e => String(e.id) === String(eventId));
  if (!evt) {
    if (typeof showToast === 'function') showToast('ไม่พบข้อมูลรายการในปฏิทิน', 'error');
    return;
  }

  // 1. Determine format
  const isEventCat = evt.category === 'EVENT' || evt.isProjectEvent || String(evt.category || '').startsWith('CAT_');
  const hasActivityWord = (evt.title || '').toLowerCase().includes('กิจกรรม') || (evt.title || '').toLowerCase().includes('activity');
  const isOnlineHint = (evt.title || '').toLowerCase().includes('online') ||
    (evt.title || '').includes('ออนไลน์') ||
    (evt.location && (evt.location.startsWith('http') || evt.location.toLowerCase().includes('meet.google') || evt.location.toLowerCase().includes('zoom')));

  let targetFormat = 'ONSITE';
  if (isEventCat || hasActivityWord || currentMeetingFormat === 'ACTIVITY') {
    targetFormat = 'ACTIVITY';
  } else if (isOnlineHint) {
    targetFormat = 'ONLINE';
  }

  setMeetingFormat(targetFormat);

  // 2. Title
  const titleInput = document.getElementById('cfgMeetingTitle');
  if (titleInput) titleInput.value = evt.title || '';

  // 3. Dates
  const dateInput = document.getElementById('cfgMeetingDate');
  const endDateInput = document.getElementById('cfgMeetingEndDate');
  if (dateInput && evt.startDate) dateInput.value = evt.startDate;
  if (endDateInput) endDateInput.value = evt.endDate || evt.startDate || dateInput?.value || '';

  // 4. Times
  const startInput = document.getElementById('cfgStartTime');
  const endInput = document.getElementById('cfgEndTime');
  const lateInput = document.getElementById('cfgLateTime');
  let calculatedLateTime = '17:15';
  if (startInput && evt.startTime && evt.startTime !== '00:00') {
    startInput.value = evt.startTime;
    // Calculate 15 mins late cutoff
    const parts = evt.startTime.split(':').map(Number);
    if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      const total = parts[0] * 60 + parts[1] + 15;
      const lh = String(Math.floor(total / 60) % 24).padStart(2, '0');
      const lm = String(total % 60).padStart(2, '0');
      calculatedLateTime = `${lh}:${lm}`;
      if (lateInput) lateInput.value = calculatedLateTime;
    }
  }
  if (endInput && evt.endTime && evt.endTime !== '00:00') {
    endInput.value = evt.endTime;
  }

  // 5. Locations
  const locInput = document.getElementById('cfgMeetingLocation');
  const locDetailInput = document.getElementById('cfgMeetingLocationDetail');
  const onlineUrlInput = document.getElementById('cfgOnlineMeetingUrl');
  const onlineDetailInput = document.getElementById('cfgOnlineMeetingDetail');

  let assignedLocation = '';
  let assignedLocationDetail = '';

  if (evt.location) {
    if (evt.location.startsWith('http')) {
      if (onlineUrlInput) onlineUrlInput.value = evt.location;
      if (onlineDetailInput) onlineDetailInput.value = evt.description || '';
      assignedLocation = evt.location;
      assignedLocationDetail = evt.description || '';
    } else {
      if (locInput) locInput.value = evt.location;
      assignedLocation = evt.location;
      assignedLocationDetail = (evt.description && evt.description !== evt.title) ? evt.description : evt.location;
      if (locDetailInput) locDetailInput.value = assignedLocationDetail;
    }
  } else if (evt.description) {
    assignedLocationDetail = evt.description;
    if (locDetailInput && !locDetailInput.value) locDetailInput.value = evt.description;
    if (onlineDetailInput && !onlineDetailInput.value) onlineDetailInput.value = evt.description;
  }

  // 6. CRITICAL: Persist to appState.meeting so renderAll() never wipes it out!
  if (window.appState && window.appState.meeting) {
    const m = window.appState.meeting;
    m.title = evt.title || '';
    m.date = evt.startDate || m.date || '';
    m.endDate = evt.endDate || evt.startDate || m.date || '';
    m.format = targetFormat;
    if (evt.startTime && evt.startTime !== '00:00') {
      m.startTime = evt.startTime;
      m.lateTime = calculatedLateTime;
    }
    if (evt.endTime && evt.endTime !== '00:00') {
      m.endTime = evt.endTime;
    }
    if (assignedLocation) m.location = assignedLocation;
    if (assignedLocationDetail) m.locationDetail = assignedLocationDetail;
    if (typeof window.saveLocalState === 'function') window.saveLocalState();
  }

  closeSelectFromCalendarModal();

  if (typeof window.renderAll === 'function') {
    window.renderAll();
  }

  if (typeof showToast === 'function') {
    showToast(`ดึงข้อมูล "${evt.title}" จากปฏิทินชมรมเรียบร้อยแล้ว`, 'success');
  }
}

// Window attachments
window.openSelectFromCalendarModal = openSelectFromCalendarModal;
window.closeSelectFromCalendarModal = closeSelectFromCalendarModal;
window.setSelectCalendarFilter = setSelectCalendarFilter;
window.renderSelectableCalendarEvents = renderSelectableCalendarEvents;
window.applyCalendarEventToMeetingSetup = applyCalendarEventToMeetingSetup;
window.setMeetingFormat = setMeetingFormat;
window.selectOnlinePlatform = selectOnlinePlatform;
window.renderAdminOnlineMeetingQr = renderAdminOnlineMeetingQr;
window.openAdminQrFullscreen = openAdminQrFullscreen;
window.closeAdminQrFullscreen = closeAdminQrFullscreen;
window.copyAdminCheckinToken = copyAdminCheckinToken;
window.copyAdminCheckinLink = copyAdminCheckinLink;
window.requestAdminAccess = requestAdminAccess;
window.closeAdminModal = closeAdminModal;
window.handleAdminLogin = handleAdminLogin;
window.startOfficialMeeting = startOfficialMeeting;
window.resetMeetingToNotStarted = resetMeetingToNotStarted;
window.endMeetingNow = endMeetingNow;
window.handleAdminMeetingToggle = handleAdminMeetingToggle;
window.toggleShowSeatsSetting = toggleShowSeatsSetting;
window.processUserCheckIn = processUserCheckIn;
window.handleManualCheckIn = handleManualCheckIn;
window.toggleCameraScanner = toggleCameraScanner;
window.adminChangeUserStatus = adminChangeUserStatus;
window.removeQueueItem = removeQueueItem;
window.clearRaiseHandQueue = clearRaiseHandQueue;
window.handleExcelImport = handleExcelImport;
window.setSummaryFilter = setSummaryFilter;
window.renderSummarySection = renderSummarySection;
window.updateSupabaseStatusBadge = updateSupabaseStatusBadge;
window.initAdminSupabaseSettingsUI = initAdminSupabaseSettingsUI;
window.saveSupabaseSettingsFromModal = saveSupabaseSettingsFromModal;
window.testSupabaseConnectionFromModal = testSupabaseConnectionFromModal;
window.uploadLocalStateToSupabase = uploadLocalStateToSupabase;
window.disconnectSupabaseFromModal = disconnectSupabaseFromModal;
window.initDbConfigUI = initDbConfigUI;
window.saveDbConfig = saveDbConfig;
window.testDbConnection = testDbConnection;
window.toggleDbPassVisibility = toggleDbPassVisibility;
window.generateConfigPhp = generateConfigPhp;

