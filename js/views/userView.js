/**
 * COMSAN Meeting System - User View Controller
 */

function renderUserQrCode(userId) {
  const uid = userId || window.currentUserId;
  if (!uid) return;

  const qrBox = document.getElementById('userQrCodeBox');
  const qrText = document.getElementById('userQrCodeText');
  const heroMemCode = document.getElementById('heroMemberCodeTop');

  if (qrText) qrText.textContent = uid;
  if (heroMemCode) heroMemCode.textContent = `CM • ${uid}`;
  if (!qrBox) return;

  // Don't re-generate if already rendered for this exact user
  if (qrBox.dataset.renderedUser === uid && qrBox.children.length > 0) {
    return;
  }

  if (typeof QRCode === 'undefined') {
    setTimeout(() => renderUserQrCode(uid), 200);
    return;
  }

  qrBox.innerHTML = '';
  try {
    new QRCode(qrBox, {
      text: uid,
      width: 92,
      height: 92,
      colorDark: '#1e1b4b',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
    qrBox.dataset.renderedUser = uid;
  } catch (err) {
    console.error('Error rendering user QR code:', err);
  }
}

function handleUserLogin(e) {
  if (e && e.preventDefault) e.preventDefault();
  const nameInput = (document.getElementById('userLoginName')?.value || '').trim().toLowerCase();
  const passInput = (document.getElementById('userLoginPass')?.value || '').trim();
  const state = window.appState;

  // 1. รองรับบัญชีองค์กร Meeting / Choice (comsan.meet@gmail.com / comsan.choice@gmail.com) และ Admin
  const validAdminPass = window.ADMIN_PASSWORD || (typeof ADMIN_PASSWORD !== 'undefined' ? ADMIN_PASSWORD : 'admincomsan26');
  const isChoiceOrgLogin = (nameInput === 'comsan.meet@gmail.com' || nameInput === 'comsan.meet' || nameInput === 'meet' ||
                            nameInput === 'comsan.choice@gmail.com' || nameInput === 'comsan.choice' || nameInput === 'choice') &&
                           (passInput === validAdminPass);
  const isAdminLogin = ['admin', 'ผู้ดูแลระบบ', 'admincomsan'].includes(nameInput) &&
                       (passInput === validAdminPass);

  if (isChoiceOrgLogin || isAdminLogin) {
    const defaultUser = (state?.users && state.users[0]) ? state.users[0].id : 'COMSAN-01';
    if (typeof window.setSessionAdmin === 'function') window.setSessionAdmin(true);
    else { window.isAdminAuthenticated = true; localStorage.setItem('comsan_admin_auth', 'true'); }

    if (typeof window.setSessionUser === 'function') window.setSessionUser(defaultUser, true);
    else {
      window.currentUserId = defaultUser;
      window.isUserAuthenticated = true;
      localStorage.setItem('comsan_user_id', defaultUser);
      localStorage.setItem('comsan_user_auth', 'true');
    }

    const targetRole = isChoiceOrgLogin && nameInput.includes('choice') ? 'USER' : 'ADMIN';
    if (typeof window.setSessionRole === 'function') window.setSessionRole(targetRole);
    else { window.currentRole = targetRole; localStorage.setItem('comsan_role', targetRole); }

    const authScreen = document.getElementById('authScreen');
    const appLayout = document.getElementById('appLayout');
    const loginCard = document.getElementById('userLoginCard');
    const dashboard = document.getElementById('userDashboard');
    if (authScreen) authScreen.classList.add('hidden');
    if (loginCard) loginCard.classList.add('hidden');
    if (dashboard) dashboard.classList.remove('hidden');
    if (appLayout) {
      appLayout.classList.remove('hidden');
      appLayout.classList.add('flex');
    }

    renderUserQrCode(defaultUser);
    if (targetRole === 'USER') {
      if (typeof window.openUserSection === 'function') window.openUserSection('HOME');
      else if (typeof window.switchRoleView === 'function') window.switchRoleView('USER');
    } else {
      if (typeof window.switchRoleView === 'function') window.switchRoleView('ADMIN');
    }
    if (typeof window.updateSidebarVisibility === 'function') window.updateSidebarVisibility();
    if (typeof window.renderAll === 'function') window.renderAll();
    showToast('เข้าสู่ระบบสำเร็จ', 'success');
    return;
  }

  // 2. ตรวจสอบสมาชิกทั่วไป (ชื่อเล่น, ชื่อ-นามสกุล, รหัสประจำตัว, หรือรหัสนักศึกษา)
  const users = state?.users || [];

  const checkNameMatch = (u, input) => {
    if (typeof window.isUserNameMatch === 'function') return window.isUserNameMatch(u, input);
    return (u.nickname && u.nickname.trim().toLowerCase() === input) ||
           (u.firstName && u.firstName.trim().toLowerCase() === input) ||
           (u.id && u.id.trim().toLowerCase() === input);
  };
  const checkPassMatch = (u, pass) => {
    if (typeof window.isUserPasswordMatch === 'function') return window.isUserPasswordMatch(u, pass);
    const uPass = String(u.password || '').trim();
    const sid = String(u.studentId || '').trim();
    return Boolean((uPass && pass === uPass) || (sid && pass.toLowerCase() === sid.toLowerCase()));
  };

  let matchedCandidates = users.filter(u => checkNameMatch(u, nameInput));

  // หากเป็นชื่อสมาชิกตัวอย่าง บอม หรือ ฟีฟ่า แล้วยังไม่มีในฐานข้อมูล ให้สร้างสมาชิกนี้ทันที
  if (!matchedCandidates.length && (nameInput === 'บอม' || nameInput === 'ฟีฟ่า' || nameInput === 'bomb' || nameInput === 'fifa')) {
    const isBomb = nameInput === 'บอม' || nameInput === 'bomb';
    const demoUser = {
      id: isBomb ? 'COMSAN-BOMB' : 'COMSAN-FIFA',
      firstName: isBomb ? 'ธนกฤต' : 'ศุภกร',
      lastName: isBomb ? 'ยอดเยี่ยม' : 'มีสุข',
      nickname: isBomb ? 'บอม' : 'ฟีฟ่า',
      year: isBomb ? '2' : '1',
      major: isBomb ? 'CS' : 'IT',
      position: isBomb ? 'ฝ่ายกิจกรรม' : 'ฝ่ายเทคโนโลยีสารสนเทศ',
      password: '123',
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
    if (state) {
      state.users = state.users || [];
      state.users.push(demoUser);
      if (typeof window.saveLocalState === 'function') window.saveLocalState();
    }
    matchedCandidates = [demoUser];
  }

  if (!matchedCandidates.length) {
    const err = document.getElementById('userLoginError');
    if (err) {
      err.textContent = 'ไม่พบชื่อผู้ใช้งานนี้ กรุณาตรวจสอบชื่อเล่น ชื่อ-นามสกุล หรือรหัสประจำตัว';
      err.classList.remove('hidden');
    }
    return;
  }

  // ตรวจสอบว่ากรอกรหัสผ่านหรือไม่
  if (!passInput) {
    const err = document.getElementById('userLoginError');
    if (err) {
      err.textContent = 'กรุณากรอกรหัสผ่าน';
      err.classList.remove('hidden');
    }
    return;
  }

  // ตรวจสอบรหัสผ่าน: ค้นหาผู้ใช้ในกลุ่ม candidates ที่รหัสผ่านตรงกัน (รองรับกรณีชื่อเล่นซ้ำกัน เช่น แก้ม, จีจี้)
  const found = matchedCandidates.find(u => checkPassMatch(u, passInput));

  if (!found) {
    const err = document.getElementById('userLoginError');
    if (err) {
      err.textContent = 'รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง';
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

  if (typeof window.setSessionRole === 'function') window.setSessionRole('USER');
  else { window.currentRole = 'USER'; localStorage.setItem('comsan_role', 'USER'); }

  const loginErr = document.getElementById('userLoginError');
  const loginCard = document.getElementById('userLoginCard');
  const dashboard = document.getElementById('userDashboard');
  const authScreen = document.getElementById('authScreen');
  const appLayout = document.getElementById('appLayout');

  if (loginErr) loginErr.classList.add('hidden');
  if (loginCard) loginCard.classList.add('hidden');
  if (dashboard) dashboard.classList.remove('hidden');
  if (authScreen) authScreen.classList.add('hidden');
  if (appLayout) {
    appLayout.classList.remove('hidden');
    appLayout.classList.add('flex');
  }

  renderUserQrCode(found.id);

  const qrText = document.getElementById('userQrCodeText');
  if (qrText) qrText.textContent = found.id;
  if (typeof loadUserNoteToEditor === 'function') {
    loadUserNoteToEditor(found.note || '');
  } else {
    const noteTa = document.getElementById('userNoteTextarea');
    if (noteTa) noteTa.value = found.note || '';
  }

  window.activeUserToolSubTab = 'OVERVIEW';
  if (typeof window.switchRoleView === 'function') window.switchRoleView('USER');
  if (typeof window.openUserSection === 'function') window.openUserSection('HOME');
  if (typeof window.updateSidebarVisibility === 'function') window.updateSidebarVisibility();
  if (typeof window.initRecommendedFeaturesCarousel === 'function') window.initRecommendedFeaturesCarousel();
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast(`สวัสดีคุณ${found.nickname} เข้าสู่ระบบสำเร็จ!`, 'success');

  if (window.pendingCheckinToken) {
    const pToken = window.pendingCheckinToken;
    window.pendingCheckinToken = null;
    setTimeout(() => {
      if (typeof processUserAdminQrToken === 'function') {
        processUserAdminQrToken(pToken);
      }
    }, 400);
  }
}

async function logoutUser() {
  if (typeof window.stopAndReleaseStream === 'function') window.stopAndReleaseStream();
  if (typeof window.stopRecommendedCarousel === 'function') window.stopRecommendedCarousel();
  try { localStorage.removeItem('comsan_active_org_id'); } catch (e) {}

  if (typeof window.setSessionUser === 'function') window.setSessionUser(null);
  else { 
    window.currentUserId = null; 
    window.isUserAuthenticated = false;
    localStorage.removeItem('comsan_user_id'); 
    localStorage.removeItem('comsan_user_auth');
  }

  if (typeof window.setSessionAdmin === 'function') window.setSessionAdmin(false);
  else { 
    window.isAdminAuthenticated = false; 
    localStorage.removeItem('comsan_admin_auth'); 
  }

  if (typeof window.setSessionRole === 'function') window.setSessionRole(null);
  else { 
    window.currentRole = null; 
    localStorage.removeItem('comsan_role'); 
  }

  if (typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
  try {
    sessionStorage.removeItem('comsan_pending_approval_email');
    localStorage.removeItem('comsan_link_kku_user_id');
    // Immediately purge Supabase OAuth session keys from localStorage so /auth never auto-relogins
    Object.keys(localStorage).forEach(k => {
      if (k && k.startsWith('sb-') && k.includes('auth-token')) {
        localStorage.removeItem(k);
      }
    });
  } catch (e) {}

  try {
    const sbClient = window.comsanSupabaseClient || (window.supabaseSocketAdapter && window.supabaseSocketAdapter.supabase);
    if (sbClient && sbClient.auth && typeof sbClient.auth.signOut === 'function') {
      await Promise.race([
        sbClient.auth.signOut({ scope: 'local' }),
        new Promise(r => setTimeout(r, 800))
      ]);
    }
  } catch (e) {}

  // Clean redirect to dedicated auth page with logged_out guard
  window.location.replace('/auth?logged_out=1');
}

function triggerRaiseHand() {
  const userId = window.currentUserId;
  const state = window.appState;
  if (!userId || !state) return;
  const inQueueIndex = (state.raiseHandQueue || []).findIndex(q => q.userId === userId);

  if (inQueueIndex !== -1) {
    state.raiseHandQueue = state.raiseHandQueue.filter(q => q.userId !== userId);
    window.saveLocalState();
    window.socket.emit('user:lowerHand', userId);
    if (typeof window.renderAll === 'function') window.renderAll();
    showToast('ยกเลิกการยกมือขอพูดแล้ว', 'info');
    return;
  }

  const m = state.meeting || {};
  if (m.isEnded) {
    if (typeof showToast === 'function') showToast('การประชุมเสร็จสิ้นแล้ว ไม่สามารถยกมือได้', 'warning');
    return;
  }

  const me = (state.users || []).find(u => u.id === userId);
  if (!me || !me.checkedIn) {
    if (typeof showToast === 'function') showToast('กรุณาเช็คชื่อเข้าประชุมก่อนยกมือขอพูด', 'warning');
    return;
  }
  if (me && !window.socket.connected) {
    me.raiseHandCount = (me.raiseHandCount || 0) + 1;
    state.raiseHandQueue.push({
      queueId: Date.now(),
      userId: me.id,
      nickname: me.nickname,
      fullName: `${me.firstName} ${me.lastName}`,
      position: me.position,
      time: new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    });
    window.saveLocalState();
  }
  playNotificationSound('hand');
  window.socket.emit('user:raiseHand', userId);
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast('ส่งคำขอยกมือเข้าคิวเรียบร้อยแล้ว!', 'success');
}

function openLeaveModal() {
  if (!window.currentUserId) return;
  const input = document.getElementById('leaveReasonInput');
  if (input) input.value = '';
  const modal = document.getElementById('leaveRequestModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function closeLeaveModal() {
  const modal = document.getElementById('leaveRequestModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function submitLeaveRequest(e) {
  if (e && e.preventDefault) e.preventDefault();
  const userId = window.currentUserId;
  const state = window.appState;
  if (!userId || !state) return;
  const input = document.getElementById('leaveReasonInput');
  const reason = (input ? input.value.trim() : '') || 'ติดภารกิจส่วนตัว';
  const me = (state.users || []).find(u => u.id === userId);
  if (me) {
    me.isLeave = true;
    me.checkedIn = false;
    me.isLate = false;
    me.leaveReason = reason;
    me.checkInTimeStr = 'แจ้งลา';
  }
  window.saveLocalState();
  window.socket.emit('user:requestLeave', { userId, reason });
  closeLeaveModal();
  if (typeof window.renderAll === 'function') window.renderAll();
  showToast('บันทึกการแจ้งลาประชุมเรียบร้อยแล้ว', 'info');
}

function loadUserNoteToEditor(noteContent) {
  const ed = document.getElementById('userNoteEditor');
  const ta = document.getElementById('userNoteTextarea');
  const content = noteContent || '';
  if (ta) ta.value = content;
  if (ed) {
    if (content.includes('<') && content.includes('>')) {
      ed.innerHTML = content;
    } else {
      ed.innerHTML = content ? content.replace(/\n/g, '<br>') : '';
    }
    try {
      const savedFont = localStorage.getItem('comsan_note_font');
      if (savedFont) {
        ed.style.fontFamily = savedFont;
        const fontSel = document.getElementById('noteFontFamilySelect');
        if (fontSel) fontSel.value = savedFont;
      }
    } catch (e) {}
  }
  const pill = document.getElementById('noteMetaLocationPill');
  if (pill && typeof getNoteDocMeta === 'function') {
    pill.textContent = getNoteDocMeta().location;
  }
}
window.loadUserNoteToEditor = loadUserNoteToEditor;

function updateNotePageGuides() {
  const ed = document.getElementById('userNoteEditor');
  const overlay = document.getElementById('noteEditorPageGuides');
  const badge = document.getElementById('notePageCounterBadge');
  if (!ed) return;

  const contentHeight = Math.max(ed.scrollHeight, ed.clientHeight);
  // Standard A4 printable height at ~720px width is ~960px
  const pageHeight = 960;
  const totalPages = Math.max(1, Math.ceil(contentHeight / pageHeight));

  if (badge) {
    badge.innerHTML = `<i data-lucide="file-text" class="w-3.5 h-3.5 inline-block text-primary"></i> <span>ความยาวเอกสาร: ประมาณ <strong>${totalPages}</strong> หน้า (A4)</span>`;
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  }

  if (!overlay) return;
  overlay.innerHTML = '';

  // Draw visual page boundary separators matching Word/Docs sheet view
  for (let p = 1; p < totalPages; p++) {
    const topPos = p * pageHeight;
    const divider = document.createElement('div');
    divider.className = 'note-page-boundary-guide';
    divider.style.cssText = `
      position: absolute;
      top: ${topPos}px;
      left: 0;
      right: 0;
      height: 32px;
      background: rgba(148, 163, 184, 0.14);
      border-top: 1px dashed rgba(148, 163, 184, 0.5);
      border-bottom: 1px dashed rgba(148, 163, 184, 0.5);
      box-shadow: inset 0 2px 4px rgba(0,0,0,0.03);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      pointer-events: none;
      user-select: none;
      z-index: 10;
    `;
    divider.innerHTML = `
      <span style="font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: 0.5px;">─── สิ้นสุดหน้า ${p} ───</span>
      <span style="font-size: 10.5px; font-weight: 600; padding: 2px 10px; border-radius: 9999px; background: #ffffff; color: #4338ca; border: 1px solid #cbd5e1; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">A4 แผ่นที่ ${p} • ขึ้นหน้าใหม่แผ่นที่ ${p + 1}</span>
      <span style="font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: 0.5px;">─── เริ่มต้นหน้า ${p + 1} ───</span>
    `;
    overlay.appendChild(divider);
  }
}
window.updateNotePageGuides = updateNotePageGuides;

function applyNoteFontFamily(font) {
  const ed = document.getElementById('userNoteEditor');
  if (ed) {
    ed.style.fontFamily = font;
    // Strip rogue inline fonts & <font> tags from all descendants so entire note inherits selected font
    ed.querySelectorAll('*').forEach(el => {
      el.style.fontFamily = '';
      el.removeAttribute('face');
    });
    ed.querySelectorAll('font').forEach(f => {
      const parent = f.parentNode;
      if (parent) {
        while (f.firstChild) parent.insertBefore(f.firstChild, f);
        parent.removeChild(f);
      }
    });
  }
  try {
    localStorage.setItem('comsan_note_font', font);
  } catch (e) {}
  if (ed) ed.focus();
  saveUserNoteDraft();
  updateNotePageGuides();
}
window.applyNoteFontFamily = applyNoteFontFamily;

function getNoteDocMeta() {
  const state = window.appState || {};
  const m = state.meeting || {};
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('comsan_note_meta') || 'null');
  } catch (e) {}

  const defaultLocation = m.location || 'ห้องประชุมชมรมสันทนาการ';
  const now = new Date();
  const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const defaultDate = `วันที่ ${now.getDate()} ${months[now.getMonth()]} พ.ศ. ${now.getFullYear() + 543}`;

  return {
    location: (saved && saved.location) ? saved.location : defaultLocation,
    date: (saved && saved.date) ? saved.date : defaultDate
  };
}
window.getNoteDocMeta = getNoteDocMeta;

function openNoteMetaModal() {
  const meta = getNoteDocMeta();
  const locInput = document.getElementById('noteDocMetaLocationInput');
  const dateInput = document.getElementById('noteDocMetaDateInput');
  const modal = document.getElementById('noteDocMetaModal');
  if (locInput) locInput.value = meta.location;
  if (dateInput) dateInput.value = meta.date;
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  }
}
window.openNoteMetaModal = openNoteMetaModal;

function closeNoteMetaModal() {
  const modal = document.getElementById('noteDocMetaModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}
window.closeNoteMetaModal = closeNoteMetaModal;

function saveNoteDocMeta() {
  const locInput = document.getElementById('noteDocMetaLocationInput');
  const dateInput = document.getElementById('noteDocMetaDateInput');
  const loc = locInput ? locInput.value.trim() : '';
  const dt = dateInput ? dateInput.value.trim() : '';

  const meta = {
    location: loc || 'ห้องประชุมชมรมสันทนาการ',
    date: dt || getNoteDocMeta().date
  };
  try {
    localStorage.setItem('comsan_note_meta', JSON.stringify(meta));
  } catch (e) {}

  const pill = document.getElementById('noteMetaLocationPill');
  if (pill) pill.textContent = meta.location;
  closeNoteMetaModal();
  if (typeof showToast === 'function') {
    showToast('บันทึกข้อมูลหัวเอกสารเรียบร้อยแล้ว', 'success');
  }
}
window.saveNoteDocMeta = saveNoteDocMeta;

function formatNoteDoc(cmd, val = null) {
  document.execCommand(cmd, false, val);
  const ed = document.getElementById('userNoteEditor');
  if (ed) ed.focus();
  saveUserNoteDraft();
}
window.formatNoteDoc = formatNoteDoc;

function applyNoteHeading(val) {
  if (val === 'p') {
    document.execCommand('formatBlock', false, '<p>');
  } else if (val === 'small') {
    document.execCommand('fontSize', false, '2');
  } else {
    document.execCommand('formatBlock', false, `<${val}>`);
  }
  const ed = document.getElementById('userNoteEditor');
  if (ed) ed.focus();
  saveUserNoteDraft();
}
window.applyNoteHeading = applyNoteHeading;

function applyNoteTextColor(color) {
  document.execCommand('foreColor', false, color);
  const bar = document.getElementById('noteTextColorBar');
  if (bar) bar.style.backgroundColor = color;
  const ed = document.getElementById('userNoteEditor');
  if (ed) ed.focus();
  saveUserNoteDraft();
}
window.applyNoteTextColor = applyNoteTextColor;

function applyNoteHighlightColor(color) {
  document.execCommand('hiliteColor', false, color);
  const ed = document.getElementById('userNoteEditor');
  if (ed) ed.focus();
  saveUserNoteDraft();
}
window.applyNoteHighlightColor = applyNoteHighlightColor;

let savedNoteSelectionRange = null;

function saveCurrentNoteSelection() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const ed = document.getElementById('userNoteEditor');
    const range = sel.getRangeAt(0);
    if (ed && ed.contains(range.commonAncestorContainer)) {
      savedNoteSelectionRange = range.cloneRange();
      return;
    }
  }
  savedNoteSelectionRange = null;
}

function triggerNoteImageUpload() {
  saveCurrentNoteSelection();
  const input = document.getElementById('userNoteImageInput');
  if (input) input.click();
}
window.triggerNoteImageUpload = triggerNoteImageUpload;

function compressNoteImageDataUrl(rawDataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const MAX = 960;
        let w = img.naturalWidth || img.width || 1;
        let h = img.naturalHeight || img.height || 1;
        if (w > MAX || h > MAX) {
          const r = Math.min(MAX / w, MAX / h);
          w = Math.max(1, Math.round(w * r));
          h = Math.max(1, Math.round(h * r));
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.78));
      } catch (e) {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function resolveNoteImageUrl(rawDataUrl) {
  const compressed = await compressNoteImageDataUrl(rawDataUrl);
  if (window.ComsanStorage && typeof window.ComsanStorage.uploadDataUrl === 'function') {
    return await window.ComsanStorage.uploadDataUrl(compressed, 'note-images', `note_${Date.now()}`);
  }
  return compressed;
}

function handleNoteImageSelected(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    if (typeof showToast === 'function') showToast('กรุณาเลือกไฟล์รูปภาพเท่านั้น', 'warning');
    return;
  }
  const reader = new FileReader();
  reader.onload = async function(e) {
    const finalUrl = await resolveNoteImageUrl(e.target.result);
    const imgHtml = `<div style="margin: 12px 0; text-align: center;"><img src="${finalUrl}" alt="รูปภาพประกอบ" style="max-width:100%; border-radius:10px; max-height:450px; display:inline-block;" /></div><p><br></p>`;
    insertHtmlInNoteEditor(imgHtml);
  };
  reader.readAsDataURL(file);
  event.target.value = '';
}
window.handleNoteImageSelected = handleNoteImageSelected;

function insertHtmlInNoteEditor(html) {
  const ed = document.getElementById('userNoteEditor');
  if (!ed) return;
  ed.focus();

  let targetRange = savedNoteSelectionRange;
  const sel = window.getSelection();

  if (!targetRange && sel && sel.rangeCount > 0) {
    const currentRange = sel.getRangeAt(0);
    if (ed.contains(currentRange.commonAncestorContainer)) {
      targetRange = currentRange;
    }
  }

  if (targetRange && ed.contains(targetRange.commonAncestorContainer)) {
    targetRange.deleteContents();
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    const frag = document.createDocumentFragment();
    let node, lastNode;
    while ((node = tempDiv.firstChild)) {
      lastNode = frag.appendChild(node);
    }
    targetRange.insertNode(frag);
    if (lastNode && sel) {
      const newRange = document.createRange();
      newRange.setStartAfter(lastNode);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }
  } else {
    ed.insertAdjacentHTML('beforeend', html);
  }

  savedNoteSelectionRange = null;
  saveUserNoteDraft();
  if (typeof updateNotePageGuides === 'function') {
    updateNotePageGuides();
  }
}
window.insertHtmlInNoteEditor = insertHtmlInNoteEditor;

function insertNoteKeyPoint() {
  insertHtmlInNoteEditor('<p class="note-keypoint-box" style="padding: 8px 14px; background: rgba(245, 158, 11, 0.12); border-left: 4px solid #f59e0b; border-radius: 4px; margin: 10px 0; font-weight: 600; color: #b45309;">ประเด็นสำคัญ: </p><p><br></p>');
}
window.insertNoteKeyPoint = insertNoteKeyPoint;

function insertNotePrefix(prefix) {
  insertHtmlInNoteEditor(`<p>${prefix}</p>`);
}
window.insertNotePrefix = insertNotePrefix;

// Clipboard paste listener to handle images and sanitize web-pasted HTML
document.addEventListener('paste', function(e) {
  const ed = document.getElementById('userNoteEditor');
  if (!ed || !ed.contains(document.activeElement)) return;
  const items = (e.clipboardData || (e.originalEvent && e.originalEvent.clipboardData))?.items;
  if (!items) return;

  // 1. Check for pasted image/screenshot file
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      const reader = new FileReader();
      reader.onload = async function(event) {
        const finalUrl = await resolveNoteImageUrl(event.target.result);
        insertHtmlInNoteEditor(`<div style="margin: 12px 0; text-align: center;"><img src="${finalUrl}" alt="รูปภาพวางจากคลิปบอร์ด" style="max-width:100%; border-radius:10px; max-height:450px; display:inline-block;" /></div><p><br></p>`);
      };
      reader.readAsDataURL(blob);
      e.preventDefault();
      return;
    }
  }

  // 2. Sanitize rich HTML pasted from websites/Word so rogue fonts and negative positions don't corrupt editor
  const pastedHtml = (e.clipboardData || window.clipboardData)?.getData('text/html');
  if (pastedHtml) {
    e.preventDefault();
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = pastedHtml;
    tempDiv.querySelectorAll('script, style, iframe').forEach(el => el.remove());
    tempDiv.querySelectorAll('font').forEach(f => {
      const p = f.parentNode;
      if (p) {
        while (f.firstChild) p.insertBefore(f.firstChild, f);
        p.removeChild(f);
      }
    });
    tempDiv.querySelectorAll('*').forEach(el => {
      el.style.fontFamily = '';
      el.style.position = '';
      el.style.top = '';
      el.style.bottom = '';
      el.style.left = '';
      el.style.right = '';
      el.style.float = '';
      el.style.lineHeight = '1.7';
      el.removeAttribute('face');
    });
    insertHtmlInNoteEditor(tempDiv.innerHTML);
  }
});

function saveUserNoteDraft() {
  const userId = window.currentUserId;
  const state = window.appState;
  if (!userId || !state) return;
  const ed = document.getElementById('userNoteEditor');
  const ta = document.getElementById('userNoteTextarea');
  const noteHtml = ed ? ed.innerHTML : (ta ? ta.value : '');
  if (ta && ed && ta.value !== noteHtml) ta.value = noteHtml;

  const me = (state.users || []).find(u => u.id === userId);
  if (me) me.note = noteHtml;
  const statusEl = document.getElementById('noteAutoSaveStatus');
  if (statusEl) {
    const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    statusEl.textContent = `บันทึกอัตโนมัติแล้ว • ${nowStr} น.`;
  }
  if (typeof updateNotePageGuides === 'function') {
    updateNotePageGuides();
  }
  clearTimeout(window.noteSyncTimeout);
  window.noteSyncTimeout = setTimeout(() => {
    if (typeof window.saveLocalState === 'function') window.saveLocalState();
    if (window.socket && typeof window.socket.emit === 'function') {
      window.socket.emit('user:updateNote', { userId, note: noteHtml });
    }
  }, 400);
}

function renderUserProfile() {
  const userId = window.currentUserId;
  const state = window.appState;
  if (!userId || !state) return;
  const me = (state.users || []).find(u => u.id === userId);
  if (!me) return;

  const titleEl = document.getElementById('userProfileTitle');
  const subEl = document.getElementById('userProfileSub');
  const avatarEl = document.getElementById('userAvatarText');
  const memberIdEl = document.getElementById('profileMemberIdText');
  const majorEl = document.getElementById('profileMajorYearText');
  const checkinStatusEl = document.getElementById('profileCheckinStatusText');

  const statMembersEl = document.getElementById('profileStatTotalMembers');
  const statVotesEl = document.getElementById('profileStatTotalVotes');
  const statRaiseEl = document.getElementById('profileStatRaiseCount');
  const statAttendedEl = document.getElementById('profileStatAttendedMinutes');

  const activeOrg = (window.OrgManager && typeof window.OrgManager.getActiveOrg === 'function')
    ? window.OrgManager.getActiveOrg()
    : { name: 'ชมรมคมสัน' };
  const displayMemberId = (typeof window.getMemberDisplayId === 'function')
    ? window.getMemberDisplayId(me)
    : me.id;

  const displayPos = (typeof window.getMemberPosition === 'function')
    ? window.getMemberPosition(me, activeOrg)
    : (me.position || 'ผู้เข้าร่วมประชุม');

  if (titleEl) titleEl.textContent = `${me.nickname} (${me.firstName} ${me.lastName || ''})`;
  if (subEl) subEl.textContent = `${displayPos} • ${activeOrg.name || 'ชมรมคมสัน'}`;
  if (avatarEl) {
    if (typeof window.updateAvatarElement === 'function') {
      window.updateAvatarElement(avatarEl, me);
    } else {
      avatarEl.textContent = (me.nickname || me.firstName || 'U').charAt(0);
    }
  }
  if (memberIdEl) memberIdEl.textContent = displayMemberId;
  if (majorEl) majorEl.textContent = me.major ? `${me.major} (${me.faculty || 'วิทยาลัยการคอมพิวเตอร์'})` : `${activeOrg.name || 'ชมรมคมสัน'} วิทยาลัยการคอมพิวเตอร์`;

  const checkinIconBox = document.getElementById('profileCheckinIconBox');
  const checkinIconEl = document.getElementById('profileCheckinStatusIcon');

  if (checkinStatusEl) {
    if (me.isLeave) {
      checkinStatusEl.textContent = me.leaveReason ? `แจ้งลา (${me.leaveReason})` : 'แจ้งลาการประชุม';
      checkinStatusEl.className = 'font-medium text-sky-600 dark:text-sky-400';
      if (checkinIconBox) checkinIconBox.className = 'flex items-center justify-center shrink-0 transition-colors';
      if (checkinIconEl) {
        if (typeof window.updateIcon === 'function') window.updateIcon(checkinIconEl, 'clipboard-check', 'h-5 w-5 text-sky-600 dark:text-sky-400');
        else { checkinIconEl.setAttribute('data-lucide', 'clipboard-check'); checkinIconEl.className = 'h-5 w-5 text-sky-600 dark:text-sky-400'; }
      }
    } else if (me.checkedIn && me.isLate) {
      checkinStatusEl.textContent = `เช็คชื่อแล้ว (มาสาย • ${me.checkInTimeStr || '-'})`;
      checkinStatusEl.className = 'font-medium text-amber-600 dark:text-amber-400';
      if (checkinIconBox) checkinIconBox.className = 'flex items-center justify-center shrink-0 transition-colors';
      if (checkinIconEl) {
        if (typeof window.updateIcon === 'function') window.updateIcon(checkinIconEl, 'clock', 'h-5 w-5 text-amber-600 dark:text-amber-400');
        else { checkinIconEl.setAttribute('data-lucide', 'clock'); checkinIconEl.className = 'h-5 w-5 text-amber-600 dark:text-amber-400'; }
      }
    } else if (me.checkedIn) {
      checkinStatusEl.textContent = `เช็คชื่อแล้ว (มาทันเวลา • ${me.checkInTimeStr || '-'})`;
      checkinStatusEl.className = 'font-medium text-emerald-600 dark:text-emerald-400';
      if (checkinIconBox) checkinIconBox.className = 'flex items-center justify-center shrink-0 transition-colors';
      if (checkinIconEl) {
        if (typeof window.updateIcon === 'function') window.updateIcon(checkinIconEl, 'user-check', 'h-5 w-5 text-emerald-600 dark:text-emerald-400');
        else { checkinIconEl.setAttribute('data-lucide', 'user-check'); checkinIconEl.className = 'h-5 w-5 text-emerald-600 dark:text-emerald-400'; }
      }
    } else if (!state.meeting || !state.meeting.isStarted) {
      checkinStatusEl.textContent = 'ยังไม่เริ่มประชุม';
      checkinStatusEl.className = 'font-medium text-muted-foreground';
      if (checkinIconBox) checkinIconBox.className = 'flex items-center justify-center shrink-0 transition-colors';
      if (checkinIconEl) {
        if (typeof window.updateIcon === 'function') window.updateIcon(checkinIconEl, 'clock', 'h-5 w-5 text-muted-foreground');
        else { checkinIconEl.setAttribute('data-lucide', 'clock'); checkinIconEl.className = 'h-5 w-5 text-muted-foreground'; }
      }
    } else {
      checkinStatusEl.textContent = 'ยังไม่ได้เช็คชื่อ';
      checkinStatusEl.className = 'font-medium text-rose-600 dark:text-rose-400';
      if (checkinIconBox) checkinIconBox.className = 'flex items-center justify-center shrink-0 transition-colors';
      if (checkinIconEl) {
        if (typeof window.updateIcon === 'function') window.updateIcon(checkinIconEl, 'user-x', 'h-5 w-5 text-rose-600 dark:text-rose-400');
        else { checkinIconEl.setAttribute('data-lucide', 'user-x'); checkinIconEl.className = 'h-5 w-5 text-rose-600 dark:text-rose-400'; }
      }
    }
  }

  if (statMembersEl) statMembersEl.textContent = (state.users || []).length;
  if (statVotesEl) statVotesEl.textContent = (state.motions || []).length;
  if (statRaiseEl) statRaiseEl.textContent = (state.raiseHandQueue || []).filter(q => q.userId === userId).length;
  if (statAttendedEl) statAttendedEl.textContent = me.checkedIn ? `${me.attendedMinutes || 1} นาที` : '0 นาที';
}

// =============================================================================
// AUTO-SLIDING RECOMMENDED FEATURES CAROUSEL
// Holds for 2 seconds, then smoothly slides to the left to recommend next feature
// =============================================================================
let recommendedCarouselTimer = null;
let recommendedCurrentIndex = 0;
let recommendedIsPaused = false;
const RECOMMENDED_TOTAL_SLIDES = 6;
const RECOMMENDED_HOLD_MS = 2000;

function initRecommendedFeaturesCarousel() {
  const track = document.getElementById('recommendedCarouselTrack');
  if (!track) return;

  // Append clone of slide 0 to the end for seamless infinite leftward sliding
  if (!track.querySelector('.rec-slide-clone')) {
    const firstSlide = track.children[0];
    if (firstSlide) {
      const clone = firstSlide.cloneNode(true);
      clone.classList.add('rec-slide-clone');
      track.appendChild(clone);
    }
  }

  // Ensure transitionend listener is wired up once
  if (!track._recTransitionAttached) {
    track.addEventListener('transitionend', () => {
      if (recommendedCurrentIndex >= RECOMMENDED_TOTAL_SLIDES) {
        track.style.transition = 'none';
        recommendedCurrentIndex = 0;
        track.style.transform = 'translateX(0)';
        void track.offsetWidth; // Force reflow
        track.style.transition = '';
      }
      scheduleNextRecommendedSlide();
    });
    track._recTransitionAttached = true;
  }

  updateRecommendedDots(recommendedCurrentIndex % RECOMMENDED_TOTAL_SLIDES);
  startRecommendedCarousel();
}

function scheduleNextRecommendedSlide() {
  stopRecommendedCarousel();
  if (recommendedIsPaused) return;
  recommendedCarouselTimer = setTimeout(() => {
    slideRecommendedNext();
  }, RECOMMENDED_HOLD_MS);
}

function startRecommendedCarousel() {
  recommendedIsPaused = false;
  scheduleNextRecommendedSlide();
}

function stopRecommendedCarousel() {
  if (recommendedCarouselTimer) {
    clearTimeout(recommendedCarouselTimer);
    recommendedCarouselTimer = null;
  }
}

function pauseRecommendedCarousel() {
  recommendedIsPaused = true;
  stopRecommendedCarousel();
}

function resumeRecommendedCarousel() {
  recommendedIsPaused = false;
  scheduleNextRecommendedSlide();
}

function slideRecommendedNext() {
  const track = document.getElementById('recommendedCarouselTrack');
  if (!track) return;
  recommendedCurrentIndex++;
  track.style.transition = 'transform 500ms cubic-bezier(0.25, 1, 0.5, 1)';
  track.style.transform = `translateX(-${recommendedCurrentIndex * 100}%)`;
  updateRecommendedDots(recommendedCurrentIndex % RECOMMENDED_TOTAL_SLIDES);
}

function goToRecommendedSlide(index) {
  const track = document.getElementById('recommendedCarouselTrack');
  if (!track) return;
  recommendedCurrentIndex = index;
  track.style.transition = 'transform 500ms cubic-bezier(0.25, 1, 0.5, 1)';
  track.style.transform = `translateX(-${recommendedCurrentIndex * 100}%)`;
  updateRecommendedDots(recommendedCurrentIndex % RECOMMENDED_TOTAL_SLIDES);
  startRecommendedCarousel();
}

function updateRecommendedDots(activeIndex) {
  const dotsContainer = document.getElementById('recommendedCarouselDots');
  if (!dotsContainer) return;
  const dots = dotsContainer.querySelectorAll('.rec-dot');
  dots.forEach((dot, idx) => {
    if (idx === activeIndex) {
      dot.className = 'rec-dot h-1.5 rounded-full transition-all duration-300 w-4 bg-primary';
    } else {
      dot.className = 'rec-dot h-1.5 rounded-full transition-all duration-300 w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50';
    }
  });
}

function handleRecommendedFeatureClick(action) {
  if (action === 'NOTE') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('HOME');
    if (typeof window.switchUserToolSubTab === 'function') window.switchUserToolSubTab('NOTE');
    const noteArea = document.getElementById('userNoteTextarea');
    if (noteArea) {
      setTimeout(() => {
        noteArea.scrollIntoView({ behavior: 'smooth', block: 'center' });
        noteArea.focus();
      }, 100);
    }
  } else if (action === 'STREAM') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('HOME');
    if (typeof window.switchUserToolSubTab === 'function') window.switchUserToolSubTab('STREAM');
    const streamSec = document.getElementById('uToolSec_STREAM');
    if (streamSec) streamSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (action === 'FILES') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('HOME');
    if (typeof window.switchUserToolSubTab === 'function') window.switchUserToolSubTab('FILES');
    const filesSec = document.getElementById('uToolSec_FILES');
    if (filesSec) filesSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (action === 'VOTE') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('VOTE');
  } else if (action === 'RANDOM') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('HOME');
    if (typeof window.switchUserToolSubTab === 'function') window.switchUserToolSubTab('RANDOM');
    const randomSec = document.getElementById('uToolSec_RANDOM');
    if (randomSec) randomSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (action === 'SEATS') {
    if (typeof window.switchUserTab === 'function') window.switchUserTab('HOME');
    if (typeof window.switchUserToolSubTab === 'function') window.switchUserToolSubTab('SEATS');
    const seatsSec = document.getElementById('uToolSec_SEATS');
    if (seatsSec) seatsSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

let userAdminQrScanner = null;
let isUserAdminScannerRunning = false;

function openUserScanAdminQrModal() {
  const state = window.appState;
  if (!state || !state.meeting || !state.meeting.isStarted || state.meeting.isEnded) {
    if (typeof showToast === 'function') {
      showToast('ต้องเปิดการประชุมก่อนจึงจะสามารถเช็คชื่อเข้าประชุมได้', 'warning');
    }
    return;
  }
  const modal = document.getElementById('userScanAdminQrModal');
  const input = document.getElementById('userManualCheckinCodeInput');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
  if (input) {
    input.value = '';
    setTimeout(() => input.focus(), 150);
  }
}

function closeUserScanAdminQrModal() {
  const modal = document.getElementById('userScanAdminQrModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  if (isUserAdminScannerRunning && userAdminQrScanner) {
    userAdminQrScanner.stop().then(() => {
      const container = document.getElementById('user-admin-qr-reader-container');
      const btn = document.getElementById('btnToggleUserScanner');
      if (container) container.classList.add('hidden');
      if (btn) btn.innerHTML = '<i data-lucide="camera" class="mr-1.5"></i> <span>เปิดกล้องสแกน QR Code ของการประชุม</span>';
      isUserAdminScannerRunning = false;
    }).catch(err => console.error('Error stopping scanner:', err));
  }
}

function forceReleaseUserQrTracks() {
  try {
    const root = document.getElementById('user-admin-qr-reader');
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

function stopUserCameraScannerHard() {
  const container = document.getElementById('user-admin-qr-reader-container');
  const btn = document.getElementById('btnToggleUserScanner');
  const inst = userAdminQrScanner;
  userAdminQrScanner = null;
  isUserAdminScannerRunning = false;
  if (container) container.classList.add('hidden');
  if (btn) {
    btn.innerHTML = '<i data-lucide="camera" class="mr-1.5"></i> <span>เปิดกล้องสแกน QR Code ของการประชุม</span>';
    if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  }
  if (inst) {
    Promise.resolve(inst.stop()).catch(() => {}).finally(() => {
      try { inst.clear(); } catch (e) {}
      forceReleaseUserQrTracks();
    });
  } else {
    forceReleaseUserQrTracks();
  }
}
window.addEventListener('pagehide', stopUserCameraScannerHard);

function toggleUserCameraScanner() {
  const container = document.getElementById('user-admin-qr-reader-container');
  const btn = document.getElementById('btnToggleUserScanner');

  if (!isUserAdminScannerRunning) {
    if (typeof Html5Qrcode !== 'undefined') {
      if (container) container.classList.remove('hidden');
      if (btn) btn.innerHTML = '<i data-lucide="square" class="mr-1.5"></i> <span>ปิดกล้องสแกน</span>';
      const inst = new Html5Qrcode('user-admin-qr-reader');
      userAdminQrScanner = inst;
      isUserAdminScannerRunning = true;
      inst.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 200, height: 200 } },
        (decodedText) => {
          processUserAdminQrToken(decodedText);
          stopUserCameraScannerHard();
        },
        () => {}
      ).then(() => {
        if (!isUserAdminScannerRunning || userAdminQrScanner !== inst) {
          Promise.resolve(inst.stop()).catch(() => {}).finally(() => {
            try { inst.clear(); } catch (e) {}
            forceReleaseUserQrTracks();
          });
        }
      }).catch(() => {
        stopUserCameraScannerHard();
        if (typeof showToast === 'function') showToast('เปิดกล้องไม่ได้ (ต้องใช้งานผ่าน HTTPS หรือ localhost)', 'error');
      });
    } else {
      if (typeof showToast === 'function') showToast('ระบบสแกน QR ยังไม่พร้อมใช้งาน', 'error');
    }
  } else {
    stopUserCameraScannerHard();
  }
}

function submitUserAdminCheckinCode() {
  const input = document.getElementById('userManualCheckinCodeInput');
  const code = (input?.value || '').trim();
  if (!code) {
    if (typeof showToast === 'function') showToast('กรุณากรอกรหัสเช็คชื่อ 6 หลัก', 'warning');
    return;
  }
  processUserAdminQrToken(code);
}

function processUserAdminQrToken(token) {
  if (!token) return;
  const uid = window.currentUserId;
  if (!uid) {
    if (typeof showToast === 'function') showToast('กรุณาเข้าสู่ระบบก่อนเช็คชื่อ', 'warning');
    return;
  }

  let cleanToken = String(token).trim();
  if (cleanToken.includes('checkin=')) {
    try {
      const parsedUrl = new URL(cleanToken, window.location.origin);
      cleanToken = parsedUrl.searchParams.get('checkin') || cleanToken;
    } catch (e) {
      const match = cleanToken.match(/checkin=([^&]+)/i);
      if (match) cleanToken = decodeURIComponent(match[1]);
    }
  }
  cleanToken = cleanToken.trim().toUpperCase();
  if (/^\d{6}$/.test(cleanToken)) {
    cleanToken = `CS-${cleanToken}`;
  }

  if (window.socket) {
    window.socket.emit('user:checkInWithAdminQr', { userId: uid, token: cleanToken }, (res) => {
      if (res && res.ok) {
        if (typeof playNotificationSound === 'function') playNotificationSound('success');
        if (typeof showToast === 'function') showToast(res.message || 'เช็คชื่อสำเร็จ!', 'success');
        closeUserScanAdminQrModal();
        if (typeof window.renderAll === 'function') window.renderAll();
      } else {
        if (typeof playNotificationSound === 'function') playNotificationSound('alert');
        if (typeof showToast === 'function') showToast(res?.message || 'รหัสเช็คชื่อไม่ถูกต้อง', 'error');
      }
    });
  }
}

function copyOnlinePasscode() {
  const passcodeText = document.getElementById('userBannerPasscodeText')?.textContent?.trim();
  if (!passcodeText) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(passcodeText).then(() => {
      if (typeof showToast === 'function') showToast(`คัดลอกรหัสผ่าน ${passcodeText} เรียบร้อยแล้ว`, 'success');
    }).catch(() => {
      fallbackCopyText(passcodeText);
    });
  } else {
    fallbackCopyText(passcodeText);
  }
}

function fallbackCopyText(text) {
  const textArea = document.createElement('textarea');
  textArea.value = text;
  document.body.appendChild(textArea);
  textArea.select();
  try {
    document.execCommand('copy');
    if (typeof showToast === 'function') showToast(`คัดลอกรหัสผ่าน ${text} เรียบร้อยแล้ว`, 'success');
  } catch (err) {
    if (typeof showToast === 'function') showToast('ไม่สามารถคัดลอกรหัสผ่านได้', 'error');
  }
  document.body.removeChild(textArea);
}

// Window attachments
window.handleUserLogin = handleUserLogin;
window.logoutUser = logoutUser;
function showLoginHelpModal() {
  const modal = document.getElementById('loginHelpModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (typeof lucide !== 'undefined' && lucide.createIcons) lucide.createIcons();
  } else if (typeof window.showAlertDialog === 'function') {
    window.showAlertDialog({
      title: 'ช่วยเหลือการเข้าสู่ระบบ',
      message: 'หากลืมรหัสผ่านหรือต้องการความช่วยเหลือ กรุณาติดต่อผู้ดูแลระบบที่ comsan.meet@gmail.com',
      confirmText: 'รับทราบ',
      icon: 'help-circle'
    });
  } else if (typeof window.showToast === 'function') {
    window.showToast('ติดต่อผู้ดูแลระบบที่ comsan.meet@gmail.com', 'info');
  }
}

function closeLoginHelpModal() {
  const modal = document.getElementById('loginHelpModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

window.showLoginHelpModal = showLoginHelpModal;
window.closeLoginHelpModal = closeLoginHelpModal;

window.openLeaveModal = openLeaveModal;
window.closeLeaveModal = closeLeaveModal;
window.submitLeaveRequest = submitLeaveRequest;
window.insertNotePrefix = insertNotePrefix;
window.saveUserNoteDraft = saveUserNoteDraft;
window.renderUserProfile = renderUserProfile;
window.renderUserQrCode = renderUserQrCode;
window.initRecommendedFeaturesCarousel = initRecommendedFeaturesCarousel;
window.startRecommendedCarousel = startRecommendedCarousel;
window.stopRecommendedCarousel = stopRecommendedCarousel;
window.pauseRecommendedCarousel = pauseRecommendedCarousel;
window.resumeRecommendedCarousel = resumeRecommendedCarousel;
window.slideRecommendedNext = slideRecommendedNext;
function openUserMeetingHistoryModal() {
  const modal = document.getElementById('userMeetingHistoryModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderUserMeetingHistoryList();
  }
}

function closeUserMeetingHistoryModal() {
  const modal = document.getElementById('userMeetingHistoryModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function renderUserMeetingHistoryList() {
  const state = window.appState;
  const listEl = document.getElementById('userMeetingHistoryList');
  if (!listEl) return;
  const history = (state && Array.isArray(state.meetingHistory)) ? state.meetingHistory : [];
  const isLive = Boolean(state && state.meeting && state.meeting.isStarted && !state.meeting.isEnded);

  if (history.length === 0 && !isLive) {
    listEl.innerHTML = `
      <div class="p-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border">
        <i data-lucide="folder-open" class="w-8 h-8 text-muted-foreground/40 mb-2 mx-auto block"></i>
        ยังไม่มีประวัติการประชุมที่ผ่านมาในระบบ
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
    const myRecord = window.currentUserId ? liveUsers.find(u => u.id === window.currentUserId) : null;
    let myBadge = '';
    if (myRecord) {
      if (myRecord.isLeave) {
        myBadge = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400">ฉัน: ลา${isActivity ? 'กิจกรรม' : 'ประชุม'} (${myRecord.leaveReason || 'แจ้งลา'})</span>`;
      } else if (myRecord.checkedIn && myRecord.isLate) {
        myBadge = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">ฉัน: เช็คชื่อแล้ว (มาสาย • ${myRecord.checkInTimeStr} น.)</span>`;
      } else if (myRecord.checkedIn) {
        myBadge = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">ฉัน: เช็คชื่อแล้ว (มาทันเวลา • ${myRecord.checkInTimeStr} น.)</span>`;
      } else {
        myBadge = `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">ฉัน: ยังไม่ได้เช็คชื่อ (${isActivity ? 'กิจกรรมกำลังดำเนินอยู่' : 'การประชุมกำลังดำเนินอยู่'})</span>`;
      }
    }
    const liveOnTime = liveUsers.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
    const liveLate = liveUsers.filter(u => u.checkedIn && u.isLate && !u.isLeave).length;

    liveCardHtml = `
      <div class="p-3.5 rounded-2xl bg-card border-2 ${isActivity ? 'border-amber-500/40' : 'border-rose-500/40'} shadow-xs space-y-2.5">
        <div class="space-y-1.5">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
              isActivity ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
            } animate-pulse">
              <span class="w-1.5 h-1.5 rounded-full ${isActivity ? 'bg-amber-500' : 'bg-rose-500'}"></span> ${isActivity ? 'กำลังจัดกิจกรรม (Live)' : 'กำลังประชุมอยู่ (Live)'}
            </span>
            <h4 class="font-bold text-xs sm:text-sm text-foreground leading-snug">${state.meeting.title || (isActivity ? 'กิจกรรมชมรมสันทนาการ' : 'การประชุมชมรมสันทนาการ')}</h4>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              isActivity
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : isOnline
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }">
              <i data-lucide="${isActivity ? 'sparkles' : (isOnline ? 'globe' : 'map-pin')}" class="w-3 h-3"></i>
              ${isActivity ? `กิจกรรม (${state.meeting.location || '-'})` : (isOnline ? `ออนไลน์ (${state.meeting.onlinePlatform || 'Online'})` : `ออนไซต์ (${state.meeting.location || '-'})`)}
            </span>
            ${myBadge}
            <span class="text-[10px] text-muted-foreground ml-auto inline-flex items-center gap-1">
              <i data-lucide="clock" class="w-3 h-3"></i>เวลา ${state.meeting.startTime || '17:00'} - ${state.meeting.endTime || '19:00'} น.
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div class="text-[11px] text-muted-foreground">
            ${isActivity ? 'เข้าร่วมกิจกรรมแล้ว' : 'เข้าประชุมแล้ว'} <strong>${liveOnTime + liveLate}</strong> / ${liveUsers.length} คน
          </div>
          <button type="button" onclick="exportHistoryMeetingExcel('LIVE_CURRENT')"
            class="px-3 py-1.5 rounded-xl gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition flex items-center gap-1.5 active:scale-95 cursor-pointer">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> <span>ดาวน์โหลดสรุปสด (.xlsx)</span>
          </button>
        </div>
      </div>
    `;
  }

  const pastCardsHtml = history.map(rec => {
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
    const myRecord = window.currentUserId && Array.isArray(rec.users) ? rec.users.find(u => u.id === window.currentUserId) : null;
    let myBadge = '';
    if (myRecord) {
      if (myRecord.isLeave) myBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400">ฉัน: ลา${isActivity ? 'กิจกรรม' : 'ประชุม'}</span>`;
      else if (myRecord.checkedIn && myRecord.isLate) myBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">ฉัน: มาสาย</span>`;
      else if (myRecord.checkedIn) myBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">ฉัน: มาทันเวลา</span>`;
      else myBadge = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">ฉัน: ขาด${isActivity ? 'กิจกรรม' : 'ประชุม'}</span>`;
    }

    return `
      <div class="p-3.5 rounded-2xl bg-card border border-border shadow-2xs space-y-2.5">
        <div class="space-y-1.5">
          <h4 class="font-bold text-xs sm:text-sm text-foreground leading-snug">${rec.title || (isActivity ? 'กิจกรรมชมรม' : 'การประชุมชมรม')}</h4>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              isActivity
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : isOnline
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }">
              <i data-lucide="${isActivity ? 'sparkles' : (isOnline ? 'globe' : 'map-pin')}" class="w-3 h-3"></i>
              ${isActivity ? `กิจกรรม (${rec.location || '-'})` : (isOnline ? `ออนไลน์ (${rec.onlinePlatform || 'Online'})` : `ออนไซต์ (${rec.location || '-'})`)}
            </span>
            ${myBadge}
            <span class="text-[10px] text-muted-foreground ml-auto inline-flex items-center gap-1">
              <i data-lucide="calendar" class="w-3 h-3"></i>${dateFormatted} • กำหนดเลิก ${schedTime} น. (ปิดจริง ${actualTime} น.)
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div class="text-[11px] text-muted-foreground">
            ${isActivity ? 'เข้าร่วมกิจกรรม' : 'เข้าประชุม'} <strong>${st.onTime + st.late}</strong> / ${st.total} คน
          </div>
          <button type="button" onclick="exportHistoryMeetingExcel('${rec.id}')"
            class="px-3 py-1.5 rounded-xl gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition flex items-center gap-1.5 active:scale-95 cursor-pointer">
            <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> <span>ดาวน์โหลดสรุป (.xlsx)</span>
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

window.openUserMeetingHistoryModal = openUserMeetingHistoryModal;
window.closeUserMeetingHistoryModal = closeUserMeetingHistoryModal;
window.renderUserMeetingHistoryList = renderUserMeetingHistoryList;
window.goToRecommendedSlide = goToRecommendedSlide;
window.updateRecommendedDots = updateRecommendedDots;
window.handleRecommendedFeatureClick = handleRecommendedFeatureClick;
window.openUserScanAdminQrModal = openUserScanAdminQrModal;
window.closeUserScanAdminQrModal = closeUserScanAdminQrModal;
window.toggleUserCameraScanner = toggleUserCameraScanner;
window.submitUserAdminCheckinCode = submitUserAdminCheckinCode;
window.processUserAdminQrToken = processUserAdminQrToken;
window.copyOnlinePasscode = copyOnlinePasscode;






