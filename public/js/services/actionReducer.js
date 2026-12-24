/**
 * COMSAN Meeting System - Unified Action Reducer
 * Pure reducer function for all meeting mutations across Client (Supabase) and Server (Node.js)
 */

(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = mod;
  }
  if (typeof root !== 'undefined') {
    root.ActionReducer = mod;
  }
  if (typeof window !== 'undefined') {
    window.ActionReducer = mod;
  }
})(typeof self !== 'undefined' ? self : this, function () {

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
    const orgIdVals = (u.orgMemberIds && typeof u.orgMemberIds === 'object')
      ? Object.values(u.orgMemberIds).map(v => String(v || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const activeDispId = (typeof window !== 'undefined' && typeof window.getMemberDisplayId === 'function')
      ? String(window.getMemberDisplayId(u, undefined, users) || '').trim().toLowerCase()
      : '';
    if (activeDispId && !orgIdVals.includes(activeDispId)) orgIdVals.push(activeDispId);
    const orgIdMatched = orgIdVals.some(v => v === raw || v.replace(/[\s_-]/g, '') === rawNoPunct);

    return (
      (uId && uId === raw) ||
      (uIdNoPunct && uIdNoPunct === rawNoPunct) ||
      orgIdMatched ||
      (nick && nick === raw) ||
      (fName && fName === raw) ||
      (lName && lName === raw) ||
      (fullName && fullName === raw) ||
      (fullNameNoSpace && fullNameNoSpace === rawNoPunct) ||
      (pass && pass === raw)
    );
  }) || null;
  }

  function recalculateMeetingStats(meetingObj) {
    if (!meetingObj || !Array.isArray(meetingObj.users)) return;
    const users = meetingObj.users;
    meetingObj.stats = {
      total: users.length,
      onTime: users.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length,
      late: users.filter(u => u.checkedIn && u.isLate && !u.isLeave).length,
      leave: users.filter(u => u.isLeave).length,
      absent: users.filter(u => !u.checkedIn && !u.isLeave).length
    };
  }

  function isCurrentlyAfterCutoff(cutoffHHMM) {
    if (!cutoffHHMM) return false;
    const now = new Date();
    const parts = cutoffHHMM.split(':').map(Number);
    if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return false;
    const cutoffDate = new Date();
    cutoffDate.setHours(parts[0], parts[1], 0, 0);
    return now > cutoffDate;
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

  /**
   * Applies an action to the current state.
   * @param {Object} state - The current application state.
   * @param {string} action - Action name (e.g. 'admin:checkIn', 'chat:send', etc.)
   * @param {any} payload - The action payload.
   * @param {Function} [emitBroadcast] - Callback to broadcast specific events: emitBroadcast(eventName, eventPayload)
   * @returns {{ state: Object, result: any, shouldPersist: boolean }}
   */
  function applyAction(state, action, payload, emitBroadcast) {
    const notify = typeof emitBroadcast === 'function' ? emitBroadcast : () => {};
    let result = undefined;
    let shouldPersist = true;

    if (!state) return { state, result: null, shouldPersist: false };

    // Ensure array safeguards
    state.users = Array.isArray(state.users) ? state.users : [];
    state.motions = Array.isArray(state.motions) ? state.motions : [];
    state.chats = Array.isArray(state.chats) ? state.chats : [];
    state.chatLogs = Array.isArray(state.chatLogs) ? state.chatLogs : [];
    state.files = Array.isArray(state.files) ? state.files : [];
    state.raiseHandQueue = Array.isArray(state.raiseHandQueue) ? state.raiseHandQueue : [];
    state.calendarEvents = Array.isArray(state.calendarEvents) ? state.calendarEvents : [];
    state.projects = Array.isArray(state.projects) ? state.projects : [];
    state.meetingHistory = Array.isArray(state.meetingHistory) ? state.meetingHistory : [];
    state.meeting = state.meeting || {};
    state.randomizer = state.randomizer || { lastWinner: null, history: [] };

    const todayISO = (typeof window !== 'undefined' && typeof window.getLocalDateString === 'function')
      ? window.getLocalDateString()
      : (() => {
          const d = new Date();
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        })();

    switch (action) {
      // ==========================================
      // 1. MEETING MANAGEMENT
      // ==========================================
      case 'admin:startMeeting': {
        const info = payload || {};
        resetAllUsersAttendance(state.users);
        state.raiseHandQueue = [];

        const format = (info && info.format === 'ONLINE') ? 'ONLINE' : ((info && info.format === 'ACTIVITY') ? 'ACTIVITY' : 'ONSITE');
        state.meeting.format = format;
        state.meeting.title = (info.title && String(info.title).trim()) ? String(info.title).trim() : (format === 'ACTIVITY' ? 'กิจกรรมชมรมสันทนาการ' : 'การประชุมชมรมสันทนาการ');
        state.meeting.date = info.date || todayISO;
        state.meeting.endDate = info.endDate || state.meeting.date;
        state.meeting.startTime = info.startTime || '17:00';
        state.meeting.lateTime = info.lateTime || '17:15';
        state.meeting.endTime = info.endTime || '19:00';

        const platformDisplayNames = {
          'GOOGLE_MEET': 'Google Meet',
          'ZOOM': 'Zoom',
          'MS_TEAMS': 'Microsoft Teams',
          'TEAMS': 'Microsoft Teams',
          'DISCORD': 'Discord',
          'LINE_MEETING': 'LINE Meeting',
          'OTHER': 'ออนไลน์'
        };

        if (format === 'ONLINE') {
          state.meeting.onlinePlatform = info.onlinePlatform || 'GOOGLE_MEET';
          state.meeting.onlineUrl = info.onlineUrl ? String(info.onlineUrl).trim() : '';
          state.meeting.onlinePasscode = info.onlinePasscode ? String(info.onlinePasscode).trim() : '';
          const platformLabel = platformDisplayNames[state.meeting.onlinePlatform] || state.meeting.onlinePlatform;
          state.meeting.location = platformLabel && platformLabel !== 'ออนไลน์' ? `ออนไลน์ (${platformLabel})` : 'ออนไลน์';
          state.meeting.locationDetail = '';
          const randomDigits = Math.floor(100000 + Math.random() * 900000);
          state.meeting.checkinToken = `CS-${randomDigits}`;
        } else if (format === 'ACTIVITY') {
          state.meeting.location = info.location ? String(info.location).trim() : 'สถานที่จัดกิจกรรมชมรม';
          state.meeting.locationDetail = info.locationDetail ? String(info.locationDetail).trim() : state.meeting.location;
          state.meeting.onlinePlatform = null;
          state.meeting.onlineUrl = '';
          state.meeting.onlinePasscode = '';
          const randomDigits = Math.floor(100000 + Math.random() * 900000);
          state.meeting.checkinToken = 'ACT-' + randomDigits;
        } else {
          state.meeting.format = 'ONSITE';
          state.meeting.location = info.location ? String(info.location).trim() : 'ห้องประชุมชมรมคมสัน';
          state.meeting.locationDetail = info.locationDetail ? String(info.locationDetail).trim() : state.meeting.location;
          state.meeting.onlinePlatform = 'GOOGLE_MEET';
          state.meeting.onlineUrl = '';
          state.meeting.onlinePasscode = '';
          const randomDigits = Math.floor(100000 + Math.random() * 900000);
          state.meeting.checkinToken = 'CS-' + randomDigits;
        }

        state.meeting.startedAtMs = Date.now();
        state.meeting.isStarted = true;
        state.meeting.isEnded = false;
        resetAllUsersAttendance(state.users);
        state.raiseHandQueue = [];
        state.motions.forEach(m => { m.isOpen = false; });

        const isAct = format === 'ACTIVITY';
        notify('notify:event', {
          type: 'info',
          text: isAct
            ? `ผู้ดูแลระบบได้เริ่มกิจกรรมรอบใหม่แล้ว (${state.meeting.title})`
            : `ผู้ดูแลระบบได้เริ่มการประชุมรอบใหม่แล้ว (${state.meeting.title})`
        });
        result = { ok: true };
        break;
      }

      case 'admin:resetMeetingStatus': {
        state.meeting.isStarted = false;
        state.meeting.isEnded = false;
        state.meeting.startedAtMs = null;
        state.meeting.checkinToken = null;
        resetAllUsersAttendance(state.users);
        state.raiseHandQueue = [];
        state.motions.forEach(m => { m.isOpen = false; });
        notify('notify:event', {
          type: 'warning',
          text: 'ผู้ดูแลระบบได้รีเซ็ตสถานะการประชุมกลับเป็นค่าเริ่มต้น'
        });
        result = { ok: true };
        break;
      }

      case 'admin:endMeeting': {
        state.meeting.isEnded = true;
        state.users.forEach(u => {
          if (u.note && u.note.trim() !== '') u.noteSubmitted = true;
        });

        const endedAt = Date.now();
        const nowObj = new Date(endedAt);
        const dateStr = nowObj.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
        const timeStr = nowObj.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

        // If payload has users snapshot or lastMeetingSummary has attendance, preserve them
        let usersSnapshot = JSON.parse(JSON.stringify(state.users || []));
        if (payload && Array.isArray(payload.users) && payload.users.some(u => u.checkedIn || u.isLeave)) {
          usersSnapshot = JSON.parse(JSON.stringify(payload.users));
        } else if (state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users) && state.lastMeetingSummary.users.some(u => u.checkedIn || u.isLeave)) {
          usersSnapshot = JSON.parse(JSON.stringify(state.lastMeetingSummary.users));
        }

        const totalUsers = usersSnapshot.length;
        const onTimeCount = usersSnapshot.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
        const lateCount = usersSnapshot.filter(u => u.checkedIn && u.isLate && !u.isLeave).length;
        const leaveCount = usersSnapshot.filter(u => u.isLeave).length;
        const absentCount = usersSnapshot.filter(u => !u.checkedIn && !u.isLeave).length;

        if (Array.isArray(state.motions)) {
          state.motions.forEach(m => {
            if (m && m.isOpen) m.isOpen = false;
          });
        }

        const summaryRecord = {
          id: (payload && payload.id) || ('MTG-' + endedAt),
          title: (payload && payload.title) || state.meeting.title || 'การประชุมชมรมสันทนาการ',
          meetingTitle: (payload && payload.title) || state.meeting.title || 'การประชุมชมรมสันทนาการ',
          date: (payload && payload.date) || state.meeting.date || todayISO,
          endDate: (payload && payload.endDate) || state.meeting.endDate || state.meeting.date || todayISO,
          meetingDate: (payload && payload.date) || state.meeting.date || todayISO,
          meetingEndDate: (payload && payload.endDate) || state.meeting.endDate || state.meeting.date || todayISO,
          location: (payload && payload.location) || state.meeting.location || '-',
          format: (payload && payload.format) || state.meeting.format || 'ONSITE',
          onlinePlatform: (payload && payload.onlinePlatform) || state.meeting.onlinePlatform || null,
          onlineUrl: (payload && payload.onlineUrl) || state.meeting.onlineUrl || '',
          startTime: (payload && payload.startTime) || state.meeting.startTime || '17:00',
          endTime: (payload && payload.endTime) || state.meeting.endTime || '19:00',
          scheduledEndTime: (payload && payload.endTime) || state.meeting.endTime || '19:00',
          actualEndTime: timeStr,
          lateTime: (payload && payload.lateTime) || state.meeting.lateTime || '17:15',
          startedAtMs: state.meeting.startedAtMs,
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
          users: JSON.parse(JSON.stringify(usersSnapshot || [])),
          motions: JSON.parse(JSON.stringify(state.motions || []))
        };

        state.lastMeetingSummary = summaryRecord;
        if (!Array.isArray(state.meetingHistory)) {
          state.meetingHistory = [];
        }
        const existingIdx = state.meetingHistory.findIndex(m => m.id === summaryRecord.id);
        if (existingIdx >= 0) {
          state.meetingHistory[existingIdx] = summaryRecord;
        } else {
          state.meetingHistory.unshift(summaryRecord);
        }
        if (state.meetingHistory.length > 100) {
          state.meetingHistory = state.meetingHistory.slice(0, 100);
        }

        resetAllUsersAttendance(state.users);
        state.raiseHandQueue = [];
        state.meeting.checkinToken = null;

        const isAct = summaryRecord.format === 'ACTIVITY';
        notify('notify:event', {
          type: 'warning',
          text: isAct
            ? `ผู้ดูแลระบบได้จบกิจกรรม "${summaryRecord.title}" และบันทึกประวัติสรุปผลเรียบร้อยแล้ว`
            : 'ผู้ดูแลระบบได้สั่งจบการประชุม และบันทึกประวัติสรุปการประชุมย้อนหลังเรียบร้อยแล้ว'
        });
        result = { ok: true, summary: summaryRecord };
        break;
      }

      case 'admin:updateMeetingFormat': {
        const newFormat = (payload === 'ONLINE') ? 'ONLINE' : ((payload === 'ACTIVITY') ? 'ACTIVITY' : 'ONSITE');
        if (state.meeting) {
          state.meeting.format = newFormat;
        }
        result = { ok: true, format: newFormat };
        break;
      }

      case 'admin:toggleShowSeats': {
        state.meeting.showSeatsToUsers = Boolean(payload);
        result = { ok: true };
        break;
      }

      case 'admin:deleteMeetingHistory': {
        const meetingId = payload;
        if (!meetingId) break;
        const match = (state.meetingHistory || []).find(m => m.id === meetingId);
        const isAct = match?.format === 'ACTIVITY';
        state.meetingHistory = (state.meetingHistory || []).filter(m => m.id !== meetingId);
        if (!state.lastMeetingSummary || state.lastMeetingSummary.id === meetingId) {
          state.lastMeetingSummary = state.meetingHistory[0] || null;
        } else {
          const exists = state.meetingHistory.some(m => m.id === state.lastMeetingSummary.id);
          if (!exists) {
            state.lastMeetingSummary = state.meetingHistory[0] || null;
          }
        }
        if (state.meetingHistory.length === 0) {
          state.lastMeetingSummary = null;
          if (state.meeting && !state.meeting.isStarted) {
            state.meeting.isEnded = false;
          }
        }
        notify('notify:event', {
          type: 'info',
          text: isAct ? 'ลบประวัติกิจกรรมออกจากระบบเรียบร้อยแล้ว' : 'ลบประวัติการประชุมออกจากระบบเรียบร้อยแล้ว'
        });
        result = { ok: true };
        break;
      }

      case 'admin:updateMeetingHistory': {
        const updatedRecord = payload;
        if (!updatedRecord || !updatedRecord.id) break;
        const idx = state.meetingHistory.findIndex(m => m.id === updatedRecord.id);
        if (idx !== -1) {
          state.meetingHistory[idx] = { ...state.meetingHistory[idx], ...updatedRecord };
          if (state.lastMeetingSummary && state.lastMeetingSummary.id === updatedRecord.id) {
            state.lastMeetingSummary = state.meetingHistory[idx];
          }
        }
        result = { ok: true };
        break;
      }

      case 'admin:updateSystemVersion': {
        if (payload && payload.version) {
          const ver = String(payload.version).trim();
          const releaseDate = (payload.notes && payload.notes.releaseDate)
            || payload.releaseDate
            || new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
          const features = Array.isArray(payload.features)
            ? payload.features
            : (Array.isArray(payload.notes?.features) ? payload.notes.features : []);
          const bugFixes = Array.isArray(payload.bugFixes)
            ? payload.bugFixes
            : (Array.isArray(payload.notes?.bugFixes) ? payload.notes.bugFixes : []);
          const notesObj = { version: ver, releaseDate, features, bugFixes };
          const updatedAtMs = Date.now();

          state.systemVersion = ver;
          state.versionNotes = notesObj;
          state.versionUpdatedAt = updatedAtMs;

          try {
            localStorage.setItem('comsan_global_system_version', JSON.stringify({
              systemVersion: ver,
              versionNotes: notesObj,
              versionUpdatedAt: updatedAtMs
            }));
            if (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getOrganizations === 'function') {
              window.OrgManager.getOrganizations().forEach(org => {
                if (!org || !org.id) return;
                const key = org.id === 'org_comsan' ? 'COMSAN_HYBRID_STATE_V5' : `COMSAN_ORG_STATE_${org.id}_V5`;
                const rawCached = localStorage.getItem(key);
                if (!rawCached) return;
                try {
                  const parsed = JSON.parse(rawCached);
                  if (parsed && typeof parsed === 'object') {
                    parsed.systemVersion = ver;
                    parsed.versionNotes = notesObj;
                    parsed.versionUpdatedAt = updatedAtMs;
                    localStorage.setItem(key, JSON.stringify(parsed));
                  }
                } catch (e2) {}
              });
            }
          } catch (e) {}

          result = { ok: true, systemVersion: ver, versionNotes: notesObj };
        } else {
          result = { ok: false, message: 'กรุณาระบุเลขเวอร์ชันระบบ' };
          shouldPersist = false;
        }
        break;
      }

      // ==========================================
      // 2. ATTENDANCE, ACCOUNTS & CHECK-IN
      // ==========================================
      case 'account:register': {
        const data = payload || {};
        const email = String(data.email || '').trim().toLowerCase();
        const firstName = String(data.firstName || '').trim();
        const lastName = String(data.lastName || '').trim();
        const nickname = String(data.nickname || '').trim();
        const studentId = String(data.studentId || '').trim();
        const year = String(data.year || '').trim();
        const major = String(data.major || '').trim();
        const position = String(data.position || 'สมาชิกชมรม').trim();
        const authProvider = data.authProvider === 'kku' ? 'kku' : 'email';
        const authUid = String(data.authUid || '').trim();
        const avatarUrl = String(data.avatarUrl || '').trim();
        const password = String(data.password || '').trim();

        if (!email || !firstName || !nickname) {
          result = { ok: false, message: 'กรุณากรอกอีเมล ชื่อจริง และชื่อเล่นให้ครบถ้วน' };
          shouldPersist = false;
          break;
        }
        if (authProvider === 'email' && password.length < 6) {
          result = { ok: false, message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร' };
          shouldPersist = false;
          break;
        }

        state.users = Array.isArray(state.users) ? state.users : [];
        state.pendingAccounts = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
        state.deletedUserIds = Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [];

        const existingActive = state.users.find(u => u && String(u.email || '').trim().toLowerCase() === email);
        if (existingActive) {
          result = { ok: false, message: 'อีเมลนี้มีบัญชีอยู่ในระบบแล้ว กรุณาเข้าสู่ระบบแทน', existingUser: existingActive };
          shouldPersist = false;
          break;
        }

        const nowISO = new Date().toISOString();
        const existingPendingIdx = state.pendingAccounts.findIndex(p => p && String(p.email || '').trim().toLowerCase() === email);

        if (existingPendingIdx !== -1) {
          const existingP = state.pendingAccounts[existingPendingIdx];
          if (existingP.accountStatus === 'PENDING') {
            result = { ok: false, code: 'ALREADY_PENDING', message: 'อีเมลนี้ได้ส่งคำขอสร้างบัญชีไว้แล้ว และกำลังรอผู้ดูแลระบบอนุมัติ', account: existingP };
            shouldPersist = false;
            break;
          }
          const refreshed = {
            ...existingP,
            email,
            authProvider,
            authUid: authUid || existingP.authUid || '',
            password: password || existingP.password || '',
            firstName,
            lastName,
            nickname,
            studentId,
            year,
            major,
            position,
            orgAccess: (Array.isArray(data.orgAccess) && data.orgAccess.length > 0) ? Array.from(new Set(data.orgAccess.map(String))) : ['org_comsan'],
            avatarUrl: avatarUrl || existingP.avatarUrl || '',
            accountStatus: 'PENDING',
            rejectReason: '',
            requestedAt: nowISO,
            updatedAt: nowISO
          };
          state.pendingAccounts[existingPendingIdx] = refreshed;
          state.deletedUserIds = state.deletedUserIds.filter(id => id !== refreshed.id);
          result = { ok: true, account: refreshed };
          break;
        }

        const newReq = {
          id: `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          email,
          authProvider,
          authUid,
          password,
          firstName,
          lastName,
          nickname,
          studentId,
          year,
          major,
          position,
          orgAccess: (Array.isArray(data.orgAccess) && data.orgAccess.length > 0) ? Array.from(new Set(data.orgAccess.map(String))) : ['org_comsan'],
          avatarUrl,
          accountStatus: 'PENDING',
          rejectReason: '',
          requestedAt: nowISO,
          updatedAt: nowISO
        };
        state.pendingAccounts.unshift(newReq);
        result = { ok: true, account: newReq };
        break;
      }

      case 'admin:approveAccount': {
        const { requestId, position, isAdmin, orgAccess } = payload || {};
        state.pendingAccounts = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
        state.users = Array.isArray(state.users) ? state.users : [];
        state.deletedUserIds = Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [];

        const idx = state.pendingAccounts.findIndex(p => p && p.id === requestId);
        if (idx === -1) {
          result = { ok: false, message: 'ไม่พบคำขอสร้างบัญชีนี้ในระบบ' };
          shouldPersist = false;
          break;
        }

        const req = state.pendingAccounts[idx];
        state.pendingAccounts.splice(idx, 1);

        const assignedOrgs = (Array.isArray(orgAccess) && orgAccess.length > 0)
          ? Array.from(new Set(orgAccess.map(String)))
          : ((Array.isArray(req.orgAccess) && req.orgAccess.length > 0) ? Array.from(new Set(req.orgAccess.map(String))) : ['org_comsan']);

        // Compute per-organization sequential member IDs (e.g. COMSAN-54, SMO-03, etc.)
        const nextNumForOrg = (oid, prefix) => {
          let maxN = 0;
          const re = new RegExp(`^${prefix}-(\\d+)$`, 'i');
          (state.users || []).forEach(u => {
            if (!u) return;
            const candidate = (u.orgMemberIds && u.orgMemberIds[oid]) || (oid === 'org_comsan' ? u.id : '');
            const m = String(candidate || '').match(re);
            if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
          });
          return `${prefix}-${String(maxN + 1).padStart(2, '0')}`;
        };

        const orgMemberIds = {};
        assignedOrgs.forEach(oid => {
          const prefix = (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getOrgIdPrefix === 'function')
            ? window.OrgManager.getOrgIdPrefix(oid)
            : (oid === 'org_smo' ? 'SMO' : (oid === 'org_comsan' ? 'COMSAN' : 'ORG'));
          orgMemberIds[oid] = nextNumForOrg(oid, prefix);
        });

        const primaryOrgId = assignedOrgs[0] || 'org_comsan';
        const newId = orgMemberIds[primaryOrgId] || nextNumForOrg('org_comsan', 'COMSAN');
        const nowISO = new Date().toISOString();

        const newUser = {
          id: newId,
          orgMemberIds,
          email: req.email || '',
          authProvider: req.authProvider || 'email',
          authUid: req.authUid || '',
          avatarUrl: req.avatarUrl || '',
          firstName: req.firstName || '',
          lastName: req.lastName || '',
          nickname: req.nickname || req.firstName || 'สมาชิก',
          studentId: req.studentId || '',
          year: req.year || '',
          major: req.major || '',
          position: (position && String(position).trim()) || req.position || 'สมาชิกชมรม',
          password: req.password || req.studentId || '',
          accountStatus: 'APPROVED',
          isAdmin: Boolean(isAdmin),
          orgAccess: assignedOrgs,
          createdAt: req.requestedAt || nowISO,
          approvedAt: nowISO,
          accountUpdatedAt: Date.now(),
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

        state.users.push(newUser);
        if (!state.deletedUserIds.includes(req.id)) {
          state.deletedUserIds.push(req.id);
        }
        result = { ok: true, user: newUser };
        break;
      }

      case 'admin:rejectAccount': {
        const { requestId, reason } = payload || {};
        state.pendingAccounts = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
        const req = state.pendingAccounts.find(p => p && p.id === requestId);
        if (!req) {
          result = { ok: false, message: 'ไม่พบคำขอสร้างบัญชีนี้' };
          shouldPersist = false;
          break;
        }
        req.accountStatus = 'REJECTED';
        req.rejectReason = String(reason || '').trim();
        req.updatedAt = new Date().toISOString();
        result = { ok: true, account: req };
        break;
      }

      case 'admin:deletePendingAccount': {
        const { requestId } = payload || {};
        state.pendingAccounts = Array.isArray(state.pendingAccounts) ? state.pendingAccounts : [];
        state.deletedUserIds = Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [];
        state.pendingAccounts = state.pendingAccounts.filter(p => p && p.id !== requestId);
        if (requestId && !state.deletedUserIds.includes(requestId)) {
          state.deletedUserIds.push(requestId);
        }
        result = { ok: true, requestId };
        break;
      }

      case 'admin:updateAccount': {
        const data = payload || {};
        const userId = data.userId || data.id;
        const user = (state.users || []).find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        if (data.email !== undefined) {
          const cleanEmail = String(data.email).trim().toLowerCase();
          if (cleanEmail) {
            const dup = (state.users || []).find(u => u && u.id !== userId && String(u.email || '').trim().toLowerCase() === cleanEmail);
            if (dup) {
              result = { ok: false, message: `อีเมล "${cleanEmail}" ถูกเชื่อมกับบัญชี ${dup.nickname || dup.id} อยู่แล้ว` };
              shouldPersist = false;
              break;
            }
          }
          user.email = cleanEmail;
          if (cleanEmail.endsWith('@kkumail.com') || cleanEmail.endsWith('@kku.ac.th')) {
            user.authProvider = 'kku';
          } else if (cleanEmail) {
            if (!user.authProvider || user.authProvider === 'legacy' || user.authProvider === 'kku') {
              user.authProvider = 'email';
            }
          } else {
            user.authProvider = 'legacy';
            user.authUid = '';
          }
          if (cleanEmail && Array.isArray(state.pendingAccounts)) {
            state.pendingAccounts = state.pendingAccounts.filter(p => !(p && String(p.email || '').trim().toLowerCase() === cleanEmail));
          }
        }
        if (data.firstName !== undefined) user.firstName = String(data.firstName).trim();
        if (data.lastName !== undefined) user.lastName = String(data.lastName).trim();
        if (data.nickname !== undefined) user.nickname = String(data.nickname).trim();
        if (data.studentId !== undefined) user.studentId = String(data.studentId).trim();
        if (data.year !== undefined) user.year = String(data.year).trim();
        if (data.major !== undefined) user.major = String(data.major).trim();
        const targetOrgId = String(
          data.orgId ||
          (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function'
            ? window.OrgManager.getActiveOrgId()
            : 'org_comsan')
        );
        if (data.position !== undefined) {
          const cleanPos = String(data.position).trim() || (targetOrgId === 'org_comsan' ? 'สมาชิกชมรม' : 'สมาชิก');
          if (!user.orgPositions || typeof user.orgPositions !== 'object') user.orgPositions = {};
          user.orgPositions[targetOrgId] = cleanPos;
          if (targetOrgId === 'org_comsan') user.position = cleanPos;
        }
        if (data.accountStatus !== undefined) user.accountStatus = data.accountStatus;
        if (Array.isArray(data.orgAccess) && data.orgAccess.length > 0) {
          user.orgAccess = Array.from(new Set(data.orgAccess.map(String)));
        }
        const allowedOrgs = Array.isArray(user.orgAccess) ? user.orgAccess : ['org_comsan'];
        if (data.isAdmin !== undefined || Array.isArray(data.adminOrgs)) {
          let nextAdminOrgs = Array.isArray(data.adminOrgs)
            ? Array.from(new Set(data.adminOrgs.map(String)))
            : (Array.isArray(user.adminOrgs)
                ? [...user.adminOrgs]
                : (user.isAdmin ? [...allowedOrgs] : []));
          if (data.isAdmin !== undefined && !Array.isArray(data.adminOrgs)) {
            if (Boolean(data.isAdmin)) {
              if (!nextAdminOrgs.includes(targetOrgId)) nextAdminOrgs.push(targetOrgId);
            } else {
              nextAdminOrgs = nextAdminOrgs.filter(id => id !== targetOrgId);
            }
          }
          user.adminOrgs = nextAdminOrgs.filter(id => allowedOrgs.includes(id));
          user.isAdmin = user.adminOrgs.length > 0;
        } else if (Array.isArray(user.adminOrgs)) {
          user.adminOrgs = user.adminOrgs.filter(id => allowedOrgs.includes(id));
          user.isAdmin = user.adminOrgs.length > 0;
        }
        // Keep orgMemberIds & orgMemberNums in sync with allowedOrgs
        if (!user.orgMemberIds || typeof user.orgMemberIds !== 'object') user.orgMemberIds = {};
        if (!user.orgMemberNums || typeof user.orgMemberNums !== 'object') user.orgMemberNums = {};
        if (data.memberNum !== undefined && data.memberNum !== null && String(data.memberNum).trim() !== '' && allowedOrgs.includes(targetOrgId)) {
          const parsedNum = parseInt(String(data.memberNum).replace(/[^0-9]/g, ''), 10);
          if (!Number.isFinite(parsedNum) || parsedNum < 1) {
            result = { ok: false, message: 'เลขที่สมาชิกต้องเป็นตัวเลขจำนวนเต็มบวกเท่านั้น (ตั้งแต่ 1 ขึ้นไป)' };
            shouldPersist = false;
            break;
          }
          const dupNumUser = (state.users || []).find(u => {
            if (!u || u.id === userId) return false;
            if (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.userHasOrgAccess === 'function') {
              if (!window.OrgManager.userHasOrgAccess(u, targetOrgId)) return false;
              return window.OrgManager.getMemberNumber(u, targetOrgId, state.users) === parsedNum;
            }
            return false;
          });
          if (dupNumUser) {
            result = { ok: false, message: `เลขที่สมาชิก ${String(parsedNum).padStart(2, '0')} ซ้ำกับ "${dupNumUser.nickname || dupNumUser.firstName}" ในองค์กรนี้` };
            shouldPersist = false;
            break;
          }
          const prefix = (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getOrgIdPrefix === 'function')
            ? window.OrgManager.getOrgIdPrefix(targetOrgId)
            : (targetOrgId === 'org_comsan' ? 'COMSAN' : 'ORG');
          user.orgMemberNums[targetOrgId] = parsedNum;
          user.orgMemberIds[targetOrgId] = `${prefix}-${String(parsedNum).padStart(2, '0')}`;
        }
        Object.keys(user.orgMemberIds).forEach(oid => {
          if (!allowedOrgs.includes(oid)) delete user.orgMemberIds[oid];
        });
        Object.keys(user.orgMemberNums).forEach(oid => {
          if (!allowedOrgs.includes(oid)) delete user.orgMemberNums[oid];
        });
        if (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.sortUsersByMemberNumber === 'function' && Array.isArray(state.users)) {
          state.users = window.OrgManager.sortUsersByMemberNumber(state.users);
        }
        if (data.password && String(data.password).trim()) user.password = String(data.password).trim();
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'account:linkKku': {
        const data = payload || {};
        const userId = data.userId || data.id;
        const cleanEmail = String(data.email || '').trim().toLowerCase();
        const authUid = String(data.authUid || '').trim();
        const avatarUrl = String(data.avatarUrl || '').trim();

        if (!userId || !cleanEmail) {
          result = { ok: false, message: 'ข้อมูลสำหรับเชื่อมบัญชี KKU ไม่ครบถ้วน' };
          shouldPersist = false;
          break;
        }
        if (!cleanEmail.endsWith('@kkumail.com') && !cleanEmail.endsWith('@kku.ac.th')) {
          result = { ok: false, message: 'กรุณาใช้อีเมล @kkumail.com หรือ @kku.ac.th เท่านั้น' };
          shouldPersist = false;
          break;
        }

        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีสมาชิกเดิมนี้ในระบบ' };
          shouldPersist = false;
          break;
        }
        if (user.accountStatus === 'SUSPENDED') {
          result = { ok: false, message: 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว ไม่สามารถเชื่อมบัญชีได้' };
          shouldPersist = false;
          break;
        }

        const dup = state.users.find(u => u && u.id !== userId && String(u.email || '').trim().toLowerCase() === cleanEmail);
        if (dup) {
          result = { ok: false, message: `บัญชี KKU "${cleanEmail}" ถูกเชื่อมต่อกับบัญชี ${dup.nickname || dup.id} อยู่แล้ว` };
          shouldPersist = false;
          break;
        }

        user.email = cleanEmail;
        user.authProvider = 'kku';
        if (authUid) user.authUid = authUid;
        if (avatarUrl) user.avatarUrl = avatarUrl;
        user.accountStatus = user.accountStatus || 'APPROVED';
        user.accountUpdatedAt = Date.now();

        // Remove any matching pending request for this email
        if (Array.isArray(state.pendingAccounts)) {
          state.deletedUserIds = Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [];
          state.pendingAccounts = state.pendingAccounts.filter(p => {
            if (p && String(p.email || '').trim().toLowerCase() === cleanEmail) {
              if (p.id && !state.deletedUserIds.includes(p.id)) state.deletedUserIds.push(p.id);
              return false;
            }
            return true;
          });
        }

        result = { ok: true, user };
        break;
      }

      case 'account:unlinkKku': {
        const { userId } = payload || {};
        const user = (state.users || []).find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        user.email = '';
        user.authUid = '';
        user.avatarUrl = '';
        user.authProvider = 'legacy';
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'user:updateSelfProfile': {
        const data = payload || {};
        const userId = data.userId || data.id;
        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        const firstName = String(data.firstName || '').trim();
        const lastName = String(data.lastName || '').trim();
        const nickname = String(data.nickname || '').trim();
        const studentId = String(data.studentId || '').trim();
        const year = String(data.year || '').trim();
        const major = String(data.major || '').trim();
        const position = String(data.position || '').trim();
        const newPassword = String(data.newPassword || '').trim();

        if (!firstName || !nickname) {
          result = { ok: false, message: 'กรุณากรอกชื่อจริงและชื่อเล่นให้ครบถ้วน' };
          shouldPersist = false;
          break;
        }
        if (newPassword && newPassword.length < 4) {
          result = { ok: false, message: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' };
          shouldPersist = false;
          break;
        }

        user.firstName = firstName;
        user.lastName = lastName;
        user.nickname = nickname;
        user.studentId = studentId;
        if (year) user.year = year;
        user.major = major;
        if (position) {
          const activeOrgId = String(
            data.orgId ||
            (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function'
              ? window.OrgManager.getActiveOrgId()
              : 'org_comsan')
          );
          if (!user.orgPositions || typeof user.orgPositions !== 'object') user.orgPositions = {};
          user.orgPositions[activeOrgId] = position;
          if (activeOrgId === 'org_comsan') user.position = position;
        }
        if (newPassword) user.password = newPassword;
        user.accountUpdatedAt = Date.now();

        result = { ok: true, user };
        break;
      }

      case 'user:saveClassSchedule': {
        const data = payload || {};
        const userId = data.userId || data.id;
        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        const majorCode = String(data.majorCode || '').trim();
        const major = String(data.major || majorCode).trim();
        const year = String(data.year || '').trim();
        if (!majorCode || !year) {
          result = { ok: false, message: 'กรุณาเลือกสาขาวิชาและชั้นปีมาตรฐานให้ครบถ้วน' };
          shouldPersist = false;
          break;
        }
        const rawSlots = (data.slots && typeof data.slots === 'object') ? data.slots : {};
        const cleanSlots = {};
        ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].forEach(dk => {
          const arr = Array.isArray(rawSlots[dk]) ? rawSlots[dk] : [];
          cleanSlots[dk] = Array.from(new Set(arr.map(Number).filter(h => Number.isInteger(h) && h >= 7 && h <= 21))).sort((a, b) => a - b);
        });
        user.major = major;
        user.year = year;
        const cleanFile = (data.uploadedFile && typeof data.uploadedFile === 'object' && data.uploadedFile.previewUrl)
          ? {
              name: String(data.uploadedFile.name || 'schedule.jpg').slice(0, 120),
              mime: String(data.uploadedFile.mime || 'image/jpeg').slice(0, 60),
              previewUrl: String(data.uploadedFile.previewUrl),
              uploadedAt: Number(data.uploadedFile.uploadedAt || Date.now())
            }
          : (user.classSchedule && user.classSchedule.uploadedFile && data.clearUploadedFile !== true
              ? user.classSchedule.uploadedFile
              : null);
        user.classSchedule = {
          majorCode,
          major,
          year,
          slots: cleanSlots,
          source: String(data.source || 'MANUAL'),
          uploadedFile: cleanFile,
          updatedBy: String(data.updatedBy || userId),
          updatedAt: Number(data.updatedAt || Date.now())
        };
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'user:updateAvatar': {
        const data = payload || {};
        const userId = data.userId || data.id;
        const avatarUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl.trim() : '';
        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        user.avatarUrl = avatarUrl;
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'user:linkNfcCard': {
        const data = payload || {};
        const userId = data.userId || data.id;
        const rawUid = String(data.nfcUid || '').trim().toUpperCase();
        if (!userId || !rawUid || rawUid.length < 4) {
          result = { ok: false, message: 'รหัส NFC UID ของบัตรไม่ถูกต้อง' };
          shouldPersist = false;
          break;
        }
        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        const normalizedClean = rawUid.replace(/[:\-\s]/g, '');
        const dup = state.users.find(u =>
          u && u.id !== userId && u.nfcUid &&
          String(u.nfcUid).trim().toUpperCase().replace(/[:\-\s]/g, '') === normalizedClean
        );
        if (dup) {
          result = { ok: false, message: `บัตรนักศึกษาใบนี้ถูกเชื่อมกับบัญชี ${dup.nickname || dup.firstName || dup.id} อยู่แล้ว` };
          shouldPersist = false;
          break;
        }
        user.nfcUid = rawUid;
        user.nfcLinkedAt = Date.now();
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'user:unlinkNfcCard': {
        const data = payload || {};
        const userId = data.userId || data.id;
        state.users = Array.isArray(state.users) ? state.users : [];
        const user = state.users.find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        user.nfcUid = '';
        user.nfcLinkedAt = null;
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'admin:toggleAdminRole': {
        const { userId, isAdmin, orgId } = payload || {};
        const targetOrgId = String(
          orgId ||
          (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function'
            ? window.OrgManager.getActiveOrgId()
            : 'org_comsan')
        );
        const user = (state.users || []).find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        const allowedOrgs = Array.isArray(user.orgAccess) ? user.orgAccess : ['org_comsan'];
        let nextAdminOrgs = Array.isArray(user.adminOrgs)
          ? [...user.adminOrgs]
          : (user.isAdmin ? [...allowedOrgs] : []);
        const currentlyAdmin = nextAdminOrgs.includes(targetOrgId);
        const makeAdmin = isAdmin !== undefined ? Boolean(isAdmin) : !currentlyAdmin;
        if (makeAdmin) {
          if (!nextAdminOrgs.includes(targetOrgId)) nextAdminOrgs.push(targetOrgId);
        } else {
          nextAdminOrgs = nextAdminOrgs.filter(id => id !== targetOrgId);
        }
        user.adminOrgs = nextAdminOrgs.filter(id => allowedOrgs.includes(id));
        user.isAdmin = user.adminOrgs.length > 0;
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user, isAdminInOrg: user.adminOrgs.includes(targetOrgId) };
        break;
      }

      case 'admin:removeFromOrg': {
        const { userId, orgId } = payload || {};
        const targetOrgId = String(
          orgId ||
          (typeof window !== 'undefined' && window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function'
            ? window.OrgManager.getActiveOrgId()
            : 'org_comsan')
        );
        const user = (state.users || []).find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        const currentOrgs = Array.isArray(user.orgAccess) ? [...user.orgAccess] : ['org_comsan'];
        user.orgAccess = currentOrgs.filter(id => id !== targetOrgId);
        if (Array.isArray(user.adminOrgs)) {
          user.adminOrgs = user.adminOrgs.filter(id => id !== targetOrgId);
          user.isAdmin = user.adminOrgs.length > 0;
        }
        if (user.orgMemberIds && typeof user.orgMemberIds === 'object') {
          delete user.orgMemberIds[targetOrgId];
        }
        if (user.orgPositions && typeof user.orgPositions === 'object') {
          delete user.orgPositions[targetOrgId];
        }
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user, removedOrgId: targetOrgId };
        break;
      }

      case 'admin:toggleAccountStatus': {
        const { userId, accountStatus } = payload || {};
        const user = (state.users || []).find(u => u && u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบบัญชีผู้ใช้นี้' };
          shouldPersist = false;
          break;
        }
        user.accountStatus = accountStatus || (user.accountStatus === 'SUSPENDED' ? 'APPROVED' : 'SUSPENDED');
        user.accountUpdatedAt = Date.now();
        result = { ok: true, user };
        break;
      }

      case 'admin:deleteAccount': {
        const { userId } = payload || {};
        state.users = Array.isArray(state.users) ? state.users : [];
        state.deletedUserIds = Array.isArray(state.deletedUserIds) ? state.deletedUserIds : [];
        const beforeLen = state.users.length;
        state.users = state.users.filter(u => u && u.id !== userId);
        if (Array.isArray(state.raiseHandQueue)) {
          state.raiseHandQueue = state.raiseHandQueue.filter(q => q && q.userId !== userId);
        }
        if (userId && !state.deletedUserIds.includes(userId)) {
          state.deletedUserIds.push(userId);
        }
        result = { ok: state.users.length !== beforeLen, userId };
        break;
      }

      case 'admin:importUsers': {
        const newUsers = payload;
        if (Array.isArray(newUsers) && newUsers.length > 0) {
          state.users = newUsers.map(u => ({
            isLeave: false,
            leaveReason: '',
            filePermission: 'NONE',
            streamPermission: 'NONE',
            ...u
          }));
          state.raiseHandQueue = [];
        }
        result = { ok: true, count: state.users.length };
        break;
      }

      case 'admin:checkIn': {
        const identifier = payload;
        if (!state.meeting || !state.meeting.isStarted) {
          result = { ok: false, message: 'การประชุมยังไม่เริ่ม ไม่สามารถเช็คชื่อได้' };
          shouldPersist = false;
          break;
        }
        if (state.meeting && state.meeting.isEnded) {
          result = { ok: false, message: 'การประชุมสิ้นสุดลงแล้ว ไม่สามารถเช็คชื่อได้' };
          shouldPersist = false;
          break;
        }

        const user = findUserFlexible(state.users, identifier);
        if (!user) {
          result = { ok: false, message: `ไม่พบข้อมูลสมาชิก: "${identifier}"` };
          shouldPersist = false;
          break;
        }

        const now = new Date();
        const late = isCurrentlyAfterCutoff(state.meeting.lateTime);
                user.checkedIn = true;
        user.isLeave = false;
        user.checkInTimestamp = now.getTime();
        user.checkInTimeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        user.isLate = late;
        user.attendedMinutes = 1;

        if (state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users)) {
          const sumUser = state.lastMeetingSummary.users.find(u => u.id === user.id);
          if (sumUser) {
            sumUser.checkedIn = true;
            sumUser.isLeave = false;
            sumUser.checkInTimestamp = user.checkInTimestamp;
            sumUser.checkInTimeStr = user.checkInTimeStr;
            sumUser.isLate = user.isLate;
            recalculateMeetingStats(state.lastMeetingSummary);
          }
        }

        result = { ok: true, message: `เช็คชื่อสำเร็จ: ${user.nickname} (${late ? 'มาสาย' : 'มาทันเวลา'})`, user };
        break;
      }

      case 'user:checkInWithAdminQr': {
        const { userId, token } = payload || {};
        if (!state.meeting || !state.meeting.isStarted) {
          result = { ok: false, message: 'การประชุมยังไม่เริ่ม ไม่สามารถเช็คชื่อได้' };
          shouldPersist = false;
          break;
        }
        if (state.meeting && state.meeting.isEnded) {
          result = { ok: false, message: 'การประชุมสิ้นสุดลงแล้ว ไม่สามารถเช็คชื่อได้' };
          shouldPersist = false;
          break;
        }
        // Allow checkin regardless of meeting format if token matches

        let cleanToken = String(token || '').trim().toUpperCase();
        const expectedToken = String(state.meeting.checkinToken || '').trim().toUpperCase();

        if (cleanToken.includes('CHECKIN=')) {
          const match = cleanToken.match(/CHECKIN=([^&]+)/);
          if (match) cleanToken = decodeURIComponent(match[1]).trim().toUpperCase();
        }
        const cleanDigits = cleanToken.replace(/^CS-/, '');
        const expectedDigits = expectedToken.replace(/^CS-/, '');

        if (!cleanToken || (cleanToken !== expectedToken && cleanDigits !== expectedDigits)) {
          result = { ok: false, message: 'รหัสเช็คชื่อหรือ QR Code ไม่ถูกต้อง หรือไม่ใช่ของการประชุมรอบนี้' };
          shouldPersist = false;
          break;
        }

        const user = findUserFlexible(state.users, userId) || state.users.find(u => u.id === userId);
        if (!user) {
          result = { ok: false, message: 'ไม่พบข้อมูลสมาชิกของคุณในระบบ' };
          shouldPersist = false;
          break;
        }

        if (user.checkedIn) {
          result = { ok: true, already: true, message: `คุณได้เช็คชื่อไปแล้วเมื่อ ${user.checkInTimeStr} น.` };
          shouldPersist = false;
          break;
        }

        const now = new Date();
        const late = isCurrentlyAfterCutoff(state.meeting.lateTime);
                user.checkedIn = true;
        user.isLeave = false;
        user.checkInTimestamp = now.getTime();
        user.checkInTimeStr = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        user.isLate = late;
        user.attendedMinutes = 1;

        if (state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users)) {
          const sumUser = state.lastMeetingSummary.users.find(u => u.id === user.id);
          if (sumUser) {
            sumUser.checkedIn = true;
            sumUser.isLeave = false;
            sumUser.checkInTimestamp = user.checkInTimestamp;
            sumUser.checkInTimeStr = user.checkInTimeStr;
            sumUser.isLate = user.isLate;
            recalculateMeetingStats(state.lastMeetingSummary);
          }
        }

        notify('notify:event', {
          type: 'success',
          text: `${user.nickname} (${user.firstName}) สแกนเช็คชื่อเข้าประชุมออนไลน์แล้ว (${late ? 'มาสาย' : 'ทันเวลา'})`
        });

        result = {
          ok: true,
          message: `เช็คชื่อเข้าประชุมออนไลน์สำเร็จ! (${late ? 'มาสาย' : 'มาทันเวลา'})`,
          user: { id: user.id, nickname: user.nickname, time: user.checkInTimeStr, isLate: late }
        };
        break;
      }

      case 'user:requestLeave': {
        const { userId, reason } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.isLeave = true;
          user.checkedIn = false;
          user.isLate = false;
          user.leaveReason = reason || 'ติดภารกิจส่วนตัว';
          user.checkInTimeStr = 'แจ้งลา';
          notify('notify:event', {
            type: 'info',
            targetRole: 'ADMIN',
            text: `${user.nickname} (${user.firstName}) แจ้งลาประชุม: ${user.leaveReason}`
          });
        }
        result = { ok: true };
        break;
      }

      case 'admin:setAttendanceStatus': {
        const { userId, status, reason, attendanceUpdatedAt } = payload || {};
        const updateTs = attendanceUpdatedAt || Date.now();
        const user = state.users.find(u => u.id === userId);
        const isLive = Boolean(state.meeting && state.meeting.isStarted && !state.meeting.isEnded);
        const summaryUser = (!isLive && state.lastMeetingSummary && Array.isArray(state.lastMeetingSummary.users))
          ? state.lastMeetingSummary.users.find(u => u.id === userId)
          : null;

        const targets = isLive ? [user].filter(Boolean) : [user, summaryUser].filter(Boolean);
        targets.forEach(tgt => {
          tgt.attendanceUpdatedAt = updateTs;
          if (status === 'LEAVE') {
            tgt.isLeave = true;
            tgt.checkedIn = false;
            tgt.isLate = false;
            tgt.leaveReason = reason || 'ผู้ดูแลระบบบันทึกสถานะลา';
            tgt.checkInTimeStr = 'ลาประชุม';
          } else if (status === 'ABSENT') {
            tgt.isLeave = false;
            tgt.checkedIn = false;
            tgt.isLate = false;
            tgt.leaveReason = '';
            tgt.checkInTimeStr = '-';
            tgt.attendedMinutes = 0;
          } else if (status === 'ONTIME') {
            tgt.isLeave = false;
            tgt.checkedIn = true;
            tgt.isLate = false;
            if (!tgt.checkInTimestamp) tgt.checkInTimestamp = updateTs;
            if (['-', 'ลาประชุม', 'แจ้งลา'].includes(tgt.checkInTimeStr)) {
              tgt.checkInTimeStr = new Date(updateTs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
            }
          } else if (status === 'LATE') {
            tgt.isLeave = false;
            tgt.checkedIn = true;
            tgt.isLate = true;
            if (!tgt.checkInTimestamp) tgt.checkInTimestamp = updateTs;
            if (['-', 'ลาประชุม', 'แจ้งลา'].includes(tgt.checkInTimeStr)) {
              tgt.checkInTimeStr = new Date(updateTs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
            }
          }
        });

        if (!isLive && state.lastMeetingSummary) {
          recalculateMeetingStats(state.lastMeetingSummary);
        }

        if (!isLive && Array.isArray(state.meetingHistory)) {
          state.meetingHistory.forEach(hist => {
            if (Array.isArray(hist.users)) {
              const hUser = hist.users.find(u => u.id === userId);
              if (hUser) {
                hUser.attendanceUpdatedAt = updateTs;
                if (status === 'LEAVE') {
                  hUser.isLeave = true; hUser.checkedIn = false; hUser.isLate = false; hUser.leaveReason = reason || 'ผู้ดูแลระบบบันทึกสถานะลา'; hUser.checkInTimeStr = 'ลาประชุม';
                } else if (status === 'ABSENT') {
                  hUser.isLeave = false; hUser.checkedIn = false; hUser.isLate = false; hUser.leaveReason = ''; hUser.checkInTimeStr = '-'; hUser.attendedMinutes = 0;
                } else if (status === 'ONTIME') {
                  hUser.isLeave = false; hUser.checkedIn = true; hUser.isLate = false;
                  if (['-', 'ลาประชุม', 'แจ้งลา'].includes(hUser.checkInTimeStr)) hUser.checkInTimeStr = new Date(updateTs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                } else if (status === 'LATE') {
                  hUser.isLeave = false; hUser.checkedIn = true; hUser.isLate = true;
                  if (['-', 'ลาประชุม', 'แจ้งลา'].includes(hUser.checkInTimeStr)) hUser.checkInTimeStr = new Date(updateTs).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                }
                recalculateMeetingStats(hist);
              }
            }
          });
        }

        result = { ok: true };
        break;
      }

      case 'user:updateNote': {
        const { userId, note } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.note = note || '';
          user.noteSubmitted = true;
        }
        result = { ok: true };
        break;
      }

      case 'user:statusNote': {
        const { userId, statusNote } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.statusNote = statusNote ? String(statusNote).trim().slice(0, 60) : '';
          user.statusNoteUpdatedAt = user.statusNote ? Date.now() : null;
        }
        notify('user:statusNote', {
          userId,
          statusNote: user ? user.statusNote : '',
          updatedAt: user ? user.statusNoteUpdatedAt : null
        });
        result = { ok: true, userId, statusNote: user ? user.statusNote : '' };
        break;
      }

      case 'user:raiseHand': {
        const userId = payload;
        if (!state.meeting || !state.meeting.isStarted || state.meeting.isEnded) {
          shouldPersist = false;
          result = { ok: false, error: 'Meeting is not active' };
          break;
        }
        const user = state.users.find(u => u.id === userId);
        if (user) {
          if (!user.checkedIn) {
            shouldPersist = false;
            result = { ok: false, error: 'User not checked in' };
            break;
          }
          user.raiseHandCount = (user.raiseHandCount || 0) + 1;
          const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          const alertData = {
            queueId: Date.now() + Math.floor(Math.random() * 1000),
            userId: user.id,
            nickname: user.nickname,
            fullName: `${user.firstName} ${user.lastName}`,
            position: user.position,
            time: nowStr
          };
          if (!state.raiseHandQueue.some(q => q.userId === user.id)) {
            state.raiseHandQueue.push(alertData);
          }
          notify('alert:raiseHand', alertData);
        }
        result = { ok: true };
        break;
      }

      case 'user:lowerHand': {
        const userId = payload;
        state.raiseHandQueue = state.raiseHandQueue.filter(q => q.userId !== userId);
        result = { ok: true };
        break;
      }

      case 'admin:removeQueue': {
        const queueId = payload;
        state.raiseHandQueue = state.raiseHandQueue.filter(q => q.queueId !== queueId);
        result = { ok: true };
        break;
      }

      case 'admin:clearQueue': {
        state.raiseHandQueue = [];
        result = { ok: true };
        break;
      }

      // ==========================================
      // 3. MOTIONS & VOTING
      // ==========================================
      case 'admin:createMotion': {
        const motionPayload = payload || {};
        if (!motionPayload.title) {
          shouldPersist = false;
          break;
        }
        if (!state.meeting || !state.meeting.isStarted || state.meeting.isEnded) {
          notify('notify:event', {
            type: 'warning',
            text: 'กรุณาเปิดการประชุมก่อน จึงจะสามารถสร้างและเปิดญัตติได้'
          });
          shouldPersist = false;
          result = { ok: false, error: 'Meeting not started or ended' };
          break;
        }
        const defaultStandardOptions = [
          { id: 'APPROVE', label: 'เห็นด้วย', image: null },
          { id: 'REJECT', label: 'ไม่เห็นด้วย', image: null },
          { id: 'ABSTAIN', label: 'งดออกเสียง', image: null }
        ];
        const newMotion = {
          id: motionPayload.id || `M-${Date.now().toString().slice(-4)}`,
          title: String(motionPayload.title).trim(),
          type: motionPayload.type === 'CUSTOM' ? 'CUSTOM' : 'STANDARD',
          isSecret: Boolean(motionPayload.isSecret),
          options: (motionPayload.type === 'CUSTOM' && Array.isArray(motionPayload.options) && motionPayload.options.length > 0)
            ? motionPayload.options
            : defaultStandardOptions,
          isOpen: true,
          votes: {}
        };
        state.motions = Array.isArray(state.motions) ? state.motions : [];
        const existingIdx = state.motions.findIndex(m => m.id === newMotion.id);
        if (existingIdx !== -1) {
          state.motions[existingIdx] = newMotion;
        } else {
          state.motions.push(newMotion);
        }
        notify('notify:event', {
          type: 'motion',
          text: `เปิดญัตติโหวตใหม่${newMotion.isSecret ? ' (โหวตลับ)' : ''}: "${newMotion.title}"`
        });
        result = { ok: true, motion: newMotion };
        break;
      }

      case 'admin:deleteMotion': {
        const motionId = payload;
        state.motions = state.motions.filter(m => m.id !== motionId);
        result = { ok: true };
        break;
      }

      case 'admin:toggleMotion': {
        const payloadObj = (typeof payload === 'object' && payload !== null) ? payload : { motionId: payload };
        const motionId = payloadObj.motionId;
        const targetOpen = payloadObj.isOpen;
        const m = (state.motions || []).find(item => item.id === motionId);
        if (m) {
          const nextState = (targetOpen !== undefined) ? Boolean(targetOpen) : !m.isOpen;
          if (nextState && (!state.meeting || !state.meeting.isStarted || state.meeting.isEnded)) {
            notify('notify:event', {
              type: 'warning',
              text: 'กรุณาเปิดการประชุมก่อน จึงจะสามารถเปิดรับคะแนนโหวตญัตติได้'
            });
            shouldPersist = false;
            result = { ok: false, error: 'Meeting not started or ended' };
            break;
          }
          m.isOpen = nextState;
        }
        result = { ok: true };
        break;
      }

      case 'admin:toggleRealtime': {
        state.meeting.realtimeVoting = Boolean(payload);
        result = { ok: true };
        break;
      }

      case 'user:vote': {
        const { userId, motionId, choice } = payload || {};
        if (!state.meeting || !state.meeting.isStarted || state.meeting.isEnded) {
          shouldPersist = false;
          result = { ok: false, error: 'Meeting is not active' };
          break;
        }
        const user = state.users.find(u => u.id === userId);
        if (!user || !user.checkedIn) {
          shouldPersist = false;
          result = { ok: false, error: 'User not checked in' };
          break;
        }
        const m = state.motions.find(item => item.id === motionId);
        if (!m || !m.isOpen || !userId) {
          shouldPersist = false;
          result = { ok: false, error: 'Motion is closed or unavailable' };
          break;
        }
        if (!m.votes) m.votes = {};
        m.votes[userId] = choice;
        result = { ok: true };
        break;
      }

      // ==========================================
      // 4. CHAT SYSTEM
      // ==========================================
      case 'chat:send': {
        const msgPayload = payload;
        if (!msgPayload) {
          shouldPersist = false;
          break;
        }
        const hasText = msgPayload.text && String(msgPayload.text).trim().length > 0;
        const hasMedia = msgPayload.mediaUrl && String(msgPayload.mediaUrl).length > 0;
        if (!hasText && !hasMedia) {
          shouldPersist = false;
          break;
        }

        const now = Date.now();
        const newMsg = {
          id: msgPayload.id || (now + Math.floor(Math.random() * 1000)),
          timestamp: msgPayload.timestamp || now,
          sender: msgPayload.sender,
          senderId: msgPayload.senderId || null,
          target: msgPayload.target || 'ALL',
          text: hasText ? String(msgPayload.text).trim() : '',
          mediaUrl: hasMedia ? msgPayload.mediaUrl : null,
          mediaType: hasMedia ? (msgPayload.mediaType || 'image') : null,
          mediaName: hasMedia ? (msgPayload.mediaName || '') : null,
          time: msgPayload.time || new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
        };
        state.chats = Array.isArray(state.chats) ? state.chats : [];
        if (!state.chats.some(c => String(c.id) === String(newMsg.id))) {
          state.chats.push(newMsg);
        }

        state.chatLogs = Array.isArray(state.chatLogs) ? state.chatLogs : [];
        if (!state.chatLogs.some(l => String(l.msgId) === String(newMsg.id))) {
          state.chatLogs.push({
            id: 'LOG-' + newMsg.id,
            msgId: String(newMsg.id),
            timestamp: newMsg.timestamp,
            sender: newMsg.sender,
            senderId: newMsg.senderId || null,
            target: newMsg.target || 'ALL',
            text: newMsg.text || '',
            mediaUrl: newMsg.mediaUrl || null,
            mediaType: newMsg.mediaType || null,
            mediaName: newMsg.mediaName || null,
            time: newMsg.time,
            dateStr: new Date(newMsg.timestamp).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }),
            deleted: false,
            deletedAt: null
          });
        }

        notify('notify:chat', newMsg);
        result = { ok: true, message: newMsg };
        break;
      }

      case 'chat:delete': {
        const msgId = payload;
        state.chats = state.chats.filter(c => String(c.id) !== String(msgId));
        const targetLog = state.chatLogs.find(l => String(l.msgId) === String(msgId));
        if (targetLog) {
          targetLog.deleted = true;
          targetLog.deletedAt = Date.now();
          targetLog.deletedTimeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        }
        result = { ok: true };
        break;
      }

      case 'admin:getChatLogs': {
        result = state.chatLogs || [];
        shouldPersist = false;
        break;
      }

      // ==========================================
      // 5. RANDOMIZER WHEEL
      // ==========================================
      case 'admin:startRandomSpin': {
        const spinPayload = payload;
        if (!spinPayload || !Array.isArray(spinPayload.items) || spinPayload.items.length === 0) {
          shouldPersist = false;
          break;
        }
        if (!state.randomizer) state.randomizer = { lastWinner: null, history: [] };
        if (!Array.isArray(state.randomizer.history)) state.randomizer.history = [];

        const recordId = spinPayload.recordId || Date.now();
        const timeStr = spinPayload.time || new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

        const record = {
          id: recordId,
          mode: spinPayload.mode || 'WHEEL',
          winnerLabel: spinPayload.winnerLabel,
          time: timeStr
        };

        state.randomizer.lastWinner = record;

        // Idempotency & deduplication guard
        const isDuplicate = state.randomizer.history.some(h => 
          (h.id && h.id === record.id) || 
          (h.winnerLabel === record.winnerLabel && h.time === record.time)
        );

        if (!isDuplicate) {
          state.randomizer.history.unshift(record);
          state.randomizer.history = state.randomizer.history.slice(0, 15);
        }

        notify('random:spin', spinPayload);
        result = { ok: true, record };
        break;
      }

      // ==========================================
      // 6. FILES & STREAM
      // ==========================================
      case 'file:requestPermission': {
        const userId = typeof payload === 'string' ? payload : (payload && payload.userId);
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.filePermission = 'PENDING';
          notify('file:permission', { userId, status: 'PENDING' });
          notify('notify:event', {
            type: 'fileReq',
            targetRole: 'ADMIN',
            text: `${user.nickname} ส่งคำขออนุญาตดรอปไฟล์`
          });
        }
        result = { ok: true, userId, status: 'PENDING' };
        break;
      }

      case 'admin:setFilePermission': {
        const { userId, status } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.filePermission = status || 'NONE';
          notify('file:permission', { userId, status: user.filePermission });
          notify('notify:event', {
            type: status === 'APPROVED' ? 'success' : 'warning',
            targetUserId: user.id,
            text: status === 'APPROVED' ? 'ADMIN อนุมัติให้คุณดรอปไฟล์ได้แล้ว!' : 'สิทธิ์การดรอปไฟล์ถูกยกเลิก'
          });
        }
        result = { ok: true, userId, status: user ? user.filePermission : 'NONE' };
        break;
      }

      case 'file:upload': {
        const fileObj = payload;
        if (!fileObj || !fileObj.name || (!fileObj.dataUrl && !fileObj.hasContent && !fileObj.driveUrl && !fileObj.driveFileId)) {
          shouldPersist = false;
          break;
        }
        const now = Date.now();
        const item = {
          id: fileObj.id || ('FILE-' + now),
          name: fileObj.name,
          size: fileObj.size || 0,
          type: fileObj.type || 'application/octet-stream',
          storageType: fileObj.storageType || (fileObj.driveUrl || fileObj.driveFileId ? 'GOOGLE_DRIVE' : 'LOCAL'),
          driveFileId: fileObj.driveFileId || null,
          driveUrl: fileObj.driveUrl || null,
          downloadUrl: fileObj.downloadUrl || null,
          previewUrl: fileObj.previewUrl || null,
          dataUrl: fileObj.dataUrl || null,
          hasContent: Boolean(fileObj.dataUrl || fileObj.hasContent || fileObj.driveUrl || fileObj.driveFileId),
          uploaderId: fileObj.uploaderId || 'ADMIN',
          uploaderName: fileObj.uploaderName || 'ADMIN',
          time: fileObj.time || new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
          uploadedAt: fileObj.uploadedAt || now,
          isPinned: Boolean(fileObj.isPinned),
          pinnedAt: fileObj.pinnedAt || null
        };
        state.files = Array.isArray(state.files) ? state.files : [];
        const existingIdx = state.files.findIndex(f => f.id === item.id);
        if (existingIdx !== -1) {
          state.files[existingIdx] = {
            ...state.files[existingIdx],
            ...item,
            dataUrl: item.dataUrl || state.files[existingIdx].dataUrl
          };
        } else {
          state.files.push(item);
        }
        notify('file:upload', item);
        notify('notify:event', {
          type: 'fileDrop',
          text: `${item.uploaderName} แนบเอกสารใหม่: "${item.name}"`
        });
        result = { ok: true, file: item };
        break;
      }

      case 'admin:updateGoogleDriveConfig': {
        const cfg = payload || {};
        state.googleDrive = {
          scriptUrl: (cfg.scriptUrl || '').trim(),
          folderId: (cfg.folderId || '').trim(),
          folderUrl: (cfg.folderUrl || '').trim()
        };
        notify('googleDrive:config', state.googleDrive);
        result = { ok: true, googleDrive: state.googleDrive };
        break;
      }

      case 'admin:togglePinFile': {
        const fileId = (typeof payload === 'object' && payload && payload.fileId) ? payload.fileId : payload;
        const targetPinned = (typeof payload === 'object' && payload && payload.isPinned !== undefined) ? payload.isPinned : null;
        state.files = Array.isArray(state.files) ? state.files : [];
        const file = state.files.find(f => f.id === fileId);
        if (file) {
          file.isPinned = targetPinned !== null ? targetPinned : !file.isPinned;
          file.pinnedAt = file.isPinned ? Date.now() : null;
          if (file.isPinned) {
            notify('notify:event', {
              type: 'info',
              text: `ผู้ดูแลระบบได้ปักหมุดเอกสาร: "${file.name}" ไว้ด้านบนสุด`
            });
          }
        }
        result = { ok: true };
        break;
      }

      case 'file:delete': {
        const fileId = payload;
        state.files = state.files.filter(f => f.id !== fileId);
        result = { ok: true };
        break;
      }

      case 'stream:requestPermission': {
        const userId = typeof payload === 'string' ? payload : (payload && payload.userId);
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.streamPermission = 'PENDING';
          notify('stream:permission', { userId, status: 'PENDING' });
          notify('notify:event', {
            type: 'info',
            targetRole: 'ADMIN',
            text: `${user.nickname} (${user.firstName}) ขออนุญาตเปิดกล้อง/แชร์หน้าจอ`
          });
        }
        result = { ok: true, userId, status: 'PENDING' };
        break;
      }

      case 'admin:setStreamPermission': {
        const { userId, status } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          user.streamPermission = status || 'NONE';
          if (status !== 'APPROVED') {
            if (state.activeStream && (state.activeStream.streamerId === userId || !state.activeStream.streamerId)) {
              state.activeStream = null;
              notify('stream:stopped');
              notify('stream:forceStop');
            }
          }
          notify('stream:permission', { userId, status: user.streamPermission });
          notify('notify:event', {
            type: status === 'APPROVED' ? 'success' : 'warning',
            targetUserId: user.id,
            text: status === 'APPROVED'
              ? 'ADMIN อนุมัติให้คุณเปิดกล้องและแชร์หน้าจอได้แล้ว!'
              : 'สิทธิ์การเปิดกล้อง/แชร์หน้าจอถูกยกเลิก'
          });
        }
        result = { ok: true, userId, status: user ? user.streamPermission : 'NONE' };
        break;
      }

      case 'admin:stopAllStreams': {
        state.activeStream = null;
        if (Array.isArray(state.users)) {
          state.users.forEach(u => {
            if (u.streamPermission === 'APPROVED' || u.streamPermission === 'PENDING') {
              u.streamPermission = 'NONE';
            }
          });
        }
        notify('stream:stopped');
        notify('stream:forceStop');
        result = { ok: true };
        break;
      }

      case 'stream:frame': {
        const framePayload = payload;
        if (!framePayload || !framePayload.frameDataUrl) {
          shouldPersist = false;
          break;
        }
        if (framePayload.streamerId && framePayload.streamerId !== 'ADMIN') {
          const streamer = state.users.find(u => u.id === framePayload.streamerId);
          if (!streamer || streamer.streamPermission !== 'APPROVED') {
            shouldPersist = false;
            break; // Reject unauthorized streamer frames
          }
        }
        state.activeStream = {
          streamerId: framePayload.streamerId,
          streamerName: framePayload.streamerName,
          mode: framePayload.mode || 'CAMERA',
          frameDataUrl: framePayload.frameDataUrl,
          updatedAt: Date.now()
        };
        notify('stream:frameUpdate', state.activeStream);
        shouldPersist = false; // Don't save transient video frames to DB
        result = { ok: true };
        break;
      }

      case 'stream:stop': {
        state.activeStream = null;
        notify('stream:stopped');
        notify('stream:forceStop');
        shouldPersist = false;
        result = { ok: true };
        break;
      }

      case 'user:finishPermission': {
        const { userId, permType } = payload || {};
        const user = state.users.find(u => u.id === userId);
        if (user) {
          if (permType === 'STREAM') {
            user.streamPermission = 'NONE';
            if (state.activeStream && (state.activeStream.streamerId === userId || !state.activeStream.streamerId)) {
              state.activeStream = null;
              notify('stream:stopped');
              notify('stream:forceStop');
            }
            notify('stream:permission', { userId, status: 'NONE' });
          } else if (permType === 'FILE') {
            user.filePermission = 'NONE';
            notify('file:permission', { userId, status: 'NONE' });
          }
        }
        result = { ok: true };
        break;
      }

      // ==========================================
      // 7. CALENDAR & EVENTS
      // ==========================================
      case 'admin:addCalendarEvent': {
        const data = payload || {};
        const newEvent = {
          id: data.id || `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          title: (data.title || 'กิจกรรมใหม่').trim(),
          description: (data.description || '').trim(),
          startDate: data.startDate || todayISO,
          startTime: data.startTime || '09:00',
          endDate: data.endDate || data.startDate || todayISO,
          endTime: data.endTime || '12:00',
          isAllDay: Boolean(data.isAllDay),
          location: (data.location || '').trim(),
          category: data.category || 'EVENT',
          color: data.color || 'indigo',
          assignees: Array.isArray(data.assignees) ? data.assignees : [],
          createdSource: data.createdSource || 'MANUAL',
          createdAt: new Date().toISOString()
        };
        state.calendarEvents.unshift(newEvent);
        result = { success: true, event: newEvent };
        break;
      }

      case 'admin:updateCalendarEvent': {
        const data = payload || {};
        const idx = state.calendarEvents.findIndex(e => e.id === data.id);
        if (idx !== -1) {
          state.calendarEvents[idx] = {
            ...state.calendarEvents[idx],
            title: (data.title || state.calendarEvents[idx].title).trim(),
            description: (data.description !== undefined ? data.description : state.calendarEvents[idx].description).trim(),
            startDate: data.startDate || state.calendarEvents[idx].startDate,
            startTime: data.startTime || state.calendarEvents[idx].startTime,
            endDate: data.endDate || state.calendarEvents[idx].endDate,
            endTime: data.endTime || state.calendarEvents[idx].endTime,
            isAllDay: data.isAllDay !== undefined ? Boolean(data.isAllDay) : state.calendarEvents[idx].isAllDay,
            location: (data.location !== undefined ? data.location : state.calendarEvents[idx].location).trim(),
            category: data.category || state.calendarEvents[idx].category,
            color: data.color || state.calendarEvents[idx].color,
            assignees: Array.isArray(data.assignees) ? data.assignees : state.calendarEvents[idx].assignees,
            updatedAt: new Date().toISOString()
          };
          result = { success: true, event: state.calendarEvents[idx] };
        } else {
          result = { success: false, message: 'ไม่พบกิจกรรมที่ต้องการแก้ไข' };
          shouldPersist = false;
        }
        break;
      }

      case 'admin:deleteCalendarEvent': {
        const { eventId } = payload || {};
        state.calendarEvents = state.calendarEvents.filter(e => e.id !== eventId);
        result = { success: true, eventId };
        break;
      }

      case 'admin:updateCalendarCategories': {
        const { categories } = payload || {};
        if (Array.isArray(categories)) {
          state.calendarCategories = categories;
          result = { success: true, categories };
        }
        break;
      }

      case 'admin:importCalendarEvents': {
        const { events } = payload || {};
        if (Array.isArray(events)) {
          events.forEach(raw => {
            if (!raw || !raw.title) return;
            state.calendarEvents.push({
              id: raw.id || `evt_ics_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              title: String(raw.title || 'กิจกรรมชมรม').trim(),
              description: String(raw.description || '').trim(),
              startDate: raw.startDate || todayISO,
              startTime: raw.startTime || '09:00',
              endDate: raw.endDate || raw.startDate || todayISO,
              endTime: raw.endTime || '10:00',
              isAllDay: Boolean(raw.isAllDay),
              location: String(raw.location || '').trim(),
              category: raw.category || 'EVENT',
              color: raw.color || 'indigo',
              assignees: Array.isArray(raw.assignees) ? raw.assignees : [],
              createdSource: 'ICS_IMPORT',
              createdAt: new Date().toISOString()
            });
          });
          result = { success: true, addedCount: events.length };
        } else {
          result = { success: false };
          shouldPersist = false;
        }
        break;
      }

      case 'admin:clearAllCalendarEvents': {
        state.calendarEvents = [];
        result = { success: true };
        break;
      }

      // ==========================================
      // 8. PROJECTS MANAGEMENT
      // ==========================================
      case 'admin:createProject': {
        const data = payload || {};
        const targetId = (data.id ? String(data.id).trim() : '') || `PRJ-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const nowISO = new Date().toISOString();
        const newProject = {
          id: targetId,
          title: (data.title || 'โครงการใหม่').trim(),
          code: (data.code || '').trim(),
          academicYear: (data.academicYear || '').trim(),
          status: data.status || 'IN_PROGRESS', // 'IN_PROGRESS' | 'COMPLETED' | 'PLANNING'
          startDate: data.startDate || todayISO,
          endDate: data.endDate || data.startDate || todayISO,
          location: (data.location || '').trim(),
          budget: (data.budget || '').trim(),
          summary: (data.summary || '').trim(),
          description: (data.description || '').trim(),
          googleDriveUrl: (data.googleDriveUrl || '').trim(),
          photoFolderUrl: (data.photoFolderUrl || '').trim(),
          photoCatalog: Array.isArray(data.photoCatalog) ? data.photoCatalog : [],
          projectDocument: data.projectDocument || { title: '', url: '', updatedAt: todayISO },
          budgetDocument: data.budgetDocument || { title: '', url: '', totalBudget: '', updatedAt: todayISO },
          leaders: Array.isArray(data.leaders) ? data.leaders : [],
          members: Array.isArray(data.members) ? data.members : [],
          advisors: Array.isArray(data.advisors) ? data.advisors : [],
          smoOfficers: Array.isArray(data.smoOfficers) ? data.smoOfficers : [],
          departmentColorConfig: data.departmentColorConfig || null,
          createdAt: data.createdAt || nowISO,
          updatedAt: nowISO
        };

        const existingIdx = state.projects.findIndex(p => p && p.id === targetId);
        if (existingIdx !== -1) {
          state.projects[existingIdx] = {
            ...state.projects[existingIdx],
            ...newProject,
            createdAt: state.projects[existingIdx].createdAt || nowISO,
            updatedAt: nowISO
          };
          result = { success: true, project: state.projects[existingIdx] };
        } else {
          state.projects.unshift(newProject);
          result = { success: true, project: newProject };
        }

        // Deduplicate projects to guarantee integrity
        const uniquePrjs = [];
        const seenIds = new Set();
        state.projects.forEach(p => {
          if (p && p.id && !seenIds.has(p.id)) {
            seenIds.add(p.id);
            uniquePrjs.push(p);
          }
        });
        state.projects = uniquePrjs;
        break;
      }

      case 'admin:updateProject': {
        const data = payload || {};
        const targetId = data.id ? String(data.id).trim() : '';
        const nowISO = new Date().toISOString();
        const idx = state.projects.findIndex(p => p && p.id === targetId);

        if (idx !== -1) {
          state.projects[idx] = {
            ...state.projects[idx],
            title: data.title !== undefined ? String(data.title).trim() : state.projects[idx].title,
            code: data.code !== undefined ? String(data.code).trim() : state.projects[idx].code,
            academicYear: data.academicYear !== undefined ? String(data.academicYear).trim() : state.projects[idx].academicYear,
            status: data.status || state.projects[idx].status,
            startDate: data.startDate || state.projects[idx].startDate,
            endDate: data.endDate || state.projects[idx].endDate,
            location: data.location !== undefined ? String(data.location).trim() : state.projects[idx].location,
            budget: data.budget !== undefined ? String(data.budget).trim() : state.projects[idx].budget,
            summary: data.summary !== undefined ? String(data.summary).trim() : state.projects[idx].summary,
            description: data.description !== undefined ? String(data.description).trim() : state.projects[idx].description,
            googleDriveUrl: data.googleDriveUrl !== undefined ? String(data.googleDriveUrl).trim() : state.projects[idx].googleDriveUrl,
            photoFolderUrl: data.photoFolderUrl !== undefined ? String(data.photoFolderUrl).trim() : (state.projects[idx].photoFolderUrl || ''),
            photoCatalog: Array.isArray(data.photoCatalog) ? data.photoCatalog : (state.projects[idx].photoCatalog || []),
            projectDocument: data.projectDocument || state.projects[idx].projectDocument,
            budgetDocument: data.budgetDocument || state.projects[idx].budgetDocument,
            leaders: Array.isArray(data.leaders) ? data.leaders : state.projects[idx].leaders,
            members: Array.isArray(data.members) ? data.members : state.projects[idx].members,
            advisors: Array.isArray(data.advisors) ? data.advisors : state.projects[idx].advisors,
            smoOfficers: Array.isArray(data.smoOfficers) ? data.smoOfficers : state.projects[idx].smoOfficers,
            departmentColorConfig: data.departmentColorConfig !== undefined ? data.departmentColorConfig : state.projects[idx].departmentColorConfig,
            calendarEvents: Array.isArray(data.calendarEvents) ? data.calendarEvents : (state.projects[idx].calendarEvents || []),
            showInMainCalendar: data.showInMainCalendar !== undefined ? Boolean(data.showInMainCalendar) : (state.projects[idx].showInMainCalendar !== undefined ? state.projects[idx].showInMainCalendar : true),
            updatedAt: nowISO
          };
          result = { success: true, project: state.projects[idx] };
        } else {
          // If not found, create it so updates are never lost
          const fallbackPrj = {
            id: targetId || `PRJ-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            title: (data.title || 'โครงการใหม่').trim(),
            code: (data.code || '').trim(),
            academicYear: (data.academicYear || '').trim(),
            status: data.status || 'IN_PROGRESS',
            startDate: data.startDate || todayISO,
            endDate: data.endDate || data.startDate || todayISO,
            location: (data.location || '').trim(),
            budget: (data.budget || '').trim(),
            summary: (data.summary || '').trim(),
            description: (data.description || '').trim(),
            googleDriveUrl: (data.googleDriveUrl || '').trim(),
            photoFolderUrl: (data.photoFolderUrl || '').trim(),
            photoCatalog: Array.isArray(data.photoCatalog) ? data.photoCatalog : [],
            projectDocument: data.projectDocument || { title: '', url: '', updatedAt: todayISO },
            budgetDocument: data.budgetDocument || { title: '', url: '', totalBudget: '', updatedAt: todayISO },
            leaders: Array.isArray(data.leaders) ? data.leaders : [],
            members: Array.isArray(data.members) ? data.members : [],
            advisors: Array.isArray(data.advisors) ? data.advisors : [],
            smoOfficers: Array.isArray(data.smoOfficers) ? data.smoOfficers : [],
            departmentColorConfig: data.departmentColorConfig || null,
            createdAt: nowISO,
            updatedAt: nowISO
          };
          state.projects.unshift(fallbackPrj);
          result = { success: true, project: fallbackPrj };
        }

        // Deduplicate projects
        const uniquePrjs = [];
        const seenIds = new Set();
        state.projects.forEach(p => {
          if (p && p.id && !seenIds.has(p.id)) {
            seenIds.add(p.id);
            uniquePrjs.push(p);
          }
        });
        state.projects = uniquePrjs;
        break;
      }

      case 'admin:deleteProject': {
        const targetId = (payload && typeof payload === 'object') ? payload.projectId : payload;
        const beforeLen = state.projects.length;
        state.projects = state.projects.filter(p => p && p.id !== targetId);
        result = { success: state.projects.length !== beforeLen, projectId: targetId };
        break;
      }

      case 'admin:updateProjectCalendar': {
        const { projectId, calendarEvents, showInMainCalendar } = payload || {};
        const prj = (state.projects || []).find(p => p && p.id === projectId);
        if (prj) {
          if (Array.isArray(calendarEvents)) prj.calendarEvents = calendarEvents;
          if (showInMainCalendar !== undefined) prj.showInMainCalendar = Boolean(showInMainCalendar);
          prj.updatedAt = new Date().toISOString();
          result = { success: true, project: prj };
        }
        break;
      }

      default:
        console.warn('Unknown action:', action);
        shouldPersist = false;
        break;
    }

    return { state, result, shouldPersist };
  }

  return {
    applyAction,
    reduce: function(state, actionObj, emitBroadcast) {
      if (!actionObj) return { state, result: null, shouldPersist: false };
      return applyAction(state, actionObj.type || actionObj.action, actionObj.payload, emitBroadcast);
    },
    isCurrentlyAfterCutoff,
    resetAllUsersAttendance
  };
});
