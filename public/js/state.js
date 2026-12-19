/**
 * COMSAN Meeting System - Application State Store
 */

const ADMIN_PASSWORD = 'admincomsan26';
window.ADMIN_PASSWORD = ADMIN_PASSWORD;
const ACTIVE_ORG_ID = (typeof window !== 'undefined' && window.OrgManager) ? window.OrgManager.getActiveOrgId() : 'org_comsan';
const LOCAL_STORAGE_KEY = (typeof window !== 'undefined' && window.OrgManager) ? window.OrgManager.getActiveLocalStorageKey() : 'COMSAN_HYBRID_STATE_V5';
const localSyncChannelName = (typeof window !== 'undefined' && window.OrgManager) ? window.OrgManager.getActiveBroadcastChannelName() : 'comsan_hybrid_channel_v5';
const localSyncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(localSyncChannelName) : null;
function getLocalDateString(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
window.getLocalDateString = getLocalDateString;
const todayISO = getLocalDateString();

const WHEEL_COLORS = ['#4F46E5', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#EF4444', '#06B6D4', '#F97316'];
const CUSTOM_PALETTE = [
  { bg: 'bg-emerald-500 text-slate-950 border-emerald-200', dot: 'bg-emerald-500', hex: '#059669' },
  { bg: 'bg-sky-500 text-white border-sky-200', dot: 'bg-sky-500', hex: '#0284c7' },
  { bg: 'bg-amber-400 text-slate-950 border-amber-200', dot: 'bg-amber-400', hex: '#d97706' },
  { bg: 'bg-rose-500 text-white border-rose-200', dot: 'bg-rose-500', hex: '#e11d48' },
  { bg: 'bg-purple-500 text-white border-purple-200', dot: 'bg-purple-500', hex: '#9333ea' },
  { bg: 'bg-pink-500 text-white border-pink-200', dot: 'bg-pink-500', hex: '#db2777' }
];

const defaultState = {
  meeting: {
    title: '',
    location: '',
    date: todayISO,
    endDate: todayISO,
    startTime: '17:00',
    lateTime: '17:15',
    endTime: '19:00',
    startedAtMs: null,
    isStarted: false,
    isEnded: false,
    realtimeVoting: true,
    showSeatsToUsers: true
  },
  users: [
    {
      id: 'COMSAN-01',
      firstName: 'อิทธิพัทธ์ วัฒนสิริเมธากุล',
      lastName: 'พืชผักหวาน',
      nickname: 'แมทธิว',
      year: '2',
      major: 'ปัญญาประดิษฐ์ ภาคปกติ (AI)',
      position: 'ประธานชมรม',
      password: '683380001-0',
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
    },
    {
      id: 'COMSAN-02',
      firstName: 'กมลชนก',
      lastName: 'ใจดี',
      nickname: 'พลอย',
      year: '2',
      major: 'CS',
      position: 'เลขานุการ',
      password: '683380691-2',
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
    },
    {
      id: 'COMSAN-03',
      firstName: 'ณัฐพงศ์',
      lastName: 'สายฮา',
      nickname: 'เจมส์',
      year: '1',
      major: 'IT',
      position: 'ฝ่ายสันทนาการ',
      password: '683380208-1',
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
    },
    {
      id: 'COMSAN-04',
      firstName: 'ธนกฤต',
      lastName: 'ยอดเยี่ยม',
      nickname: 'บอม',
      year: '2',
      major: 'CS',
      position: 'ฝ่ายกิจกรรม',
      password: '683380576-2',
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
    },
    {
      id: 'COMSAN-05',
      firstName: 'ศุภกร',
      lastName: 'มีสุข',
      nickname: 'ฟีฟ่า',
      year: '1',
      major: 'IT',
      position: 'ฝ่ายเทคโนโลยีสารสนเทศ',
      password: '683380404-1',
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
    }
  ],
  raiseHandQueue: [],
  motions: [],
  chats: [],
  files: [],
  chatLogs: [],
  randomizer: { lastWinner: null, history: [] },
  activeStream: null,
  lastMeetingSummary: null,
  meetingHistory: [],
  calendarEvents: [],
  projects: [],
  googleDrive: {
    scriptUrl: '',
    folderId: '',
    folderUrl: ''
  },
  calendarCategories: [
    { key: 'EVENT', label: 'กิจกรรมชมรม', color: 'indigo', icon: 'star' },
    { key: 'MEETING', label: 'การประชุม', color: 'blue', icon: 'users' },
    { key: 'DEADLINE', label: 'กำหนดส่งงาน', color: 'rose', icon: 'clock' },
    { key: 'WORKSHOP', label: 'เวิร์กช็อป / อบรม', color: 'amber', icon: 'laptop' }
  ],
  pendingAccounts: [],
  deletedUserIds: [],
  systemVersion: '2.0.1',
  versionNotes: null
};

function getDeletedUserIdSet(incomingDeletedIds) {
  const set = new Set();
  if (Array.isArray(incomingDeletedIds)) {
    incomingDeletedIds.forEach(id => { if (id) set.add(String(id)); });
  }
  if (typeof window !== 'undefined' && window.appState && Array.isArray(window.appState.deletedUserIds)) {
    window.appState.deletedUserIds.forEach(id => { if (id) set.add(String(id)); });
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('comsan_deleted_user_ids');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(id => { if (id) set.add(String(id)); });
      }
    } catch (e) {}
  }
  return set;
}

function mergeUsersAttendanceSafely(localUsers, incomingUsers, meeting, deletedIds) {
  const delSet = deletedIds instanceof Set ? deletedIds : getDeletedUserIdSet(deletedIds);
  const cleanIncoming = Array.isArray(incomingUsers) ? incomingUsers.filter(u => u && u.id && !delSet.has(String(u.id))) : [];
  const cleanLocal = Array.isArray(localUsers) ? localUsers.filter(u => u && u.id && !delSet.has(String(u.id))) : [];

  if (cleanIncoming.length === 0) return cleanLocal;
  if (cleanLocal.length === 0) return cleanIncoming;

  const isLive = Boolean(meeting && meeting.isStarted && !meeting.isEnded);
  const meetingStartMs = Number(meeting?.startedAtMs || 0);
  const userMap = new Map();

  cleanIncoming.forEach(u => {
    if (u && u.id) userMap.set(u.id, { ...u });
  });

  cleanLocal.forEach(localU => {
    if (!localU || !localU.id || delSet.has(String(localU.id))) return;
    const incomingU = userMap.get(localU.id);
    if (!incomingU) {
      userMap.set(localU.id, { ...localU });
      return;
    }

    const localMetaTime = Number(localU.accountUpdatedAt || 0);
    const incomingMetaTime = Number(incomingU.accountUpdatedAt || 0);
    if (localMetaTime > incomingMetaTime) {
      incomingU.firstName = localU.firstName;
      incomingU.lastName = localU.lastName;
      incomingU.nickname = localU.nickname;
      incomingU.studentId = localU.studentId;
      incomingU.year = localU.year;
      incomingU.major = localU.major;
      incomingU.position = localU.position;
      incomingU.email = localU.email;
      incomingU.authProvider = localU.authProvider;
      incomingU.authUid = localU.authUid;
      incomingU.avatarUrl = localU.avatarUrl;
      incomingU.accountStatus = localU.accountStatus;
      incomingU.isAdmin = localU.isAdmin;
      incomingU.password = localU.password;
      if (Array.isArray(localU.orgAccess) && localU.orgAccess.length > 0) incomingU.orgAccess = [...localU.orgAccess];
      if (Array.isArray(localU.adminOrgs)) incomingU.adminOrgs = [...localU.adminOrgs];
      if (localU.orgPositions && typeof localU.orgPositions === 'object') incomingU.orgPositions = { ...localU.orgPositions };
      if (localU.orgMemberIds && typeof localU.orgMemberIds === 'object') incomingU.orgMemberIds = { ...localU.orgMemberIds };
      if (localU.orgMemberNums && typeof localU.orgMemberNums === 'object') incomingU.orgMemberNums = { ...localU.orgMemberNums };
      if (localU.nfcUid !== undefined) incomingU.nfcUid = localU.nfcUid;
      if (localU.nfcLinkedAt !== undefined) incomingU.nfcLinkedAt = localU.nfcLinkedAt;
      incomingU.accountUpdatedAt = localMetaTime;
    } else {
      // Never lose structured multi-org / NFC fields if incoming record omitted them
      if ((!incomingU.orgPositions || Object.keys(incomingU.orgPositions).length === 0) && localU.orgPositions && Object.keys(localU.orgPositions).length > 0) {
        incomingU.orgPositions = { ...localU.orgPositions };
      }
      if (!Array.isArray(incomingU.adminOrgs) && Array.isArray(localU.adminOrgs)) {
        incomingU.adminOrgs = [...localU.adminOrgs];
      }
      if ((!incomingU.orgMemberIds || Object.keys(incomingU.orgMemberIds).length === 0) && localU.orgMemberIds && Object.keys(localU.orgMemberIds).length > 0) {
        incomingU.orgMemberIds = { ...localU.orgMemberIds };
      }
      if ((!incomingU.orgMemberNums || Object.keys(incomingU.orgMemberNums).length === 0) && localU.orgMemberNums && Object.keys(localU.orgMemberNums).length > 0) {
        incomingU.orgMemberNums = { ...localU.orgMemberNums };
      }
      if (!incomingU.nfcUid && localU.nfcUid) {
        incomingU.nfcUid = localU.nfcUid;
        incomingU.nfcLinkedAt = localU.nfcLinkedAt || null;
      }
    }

    // Always preserve whichever classSchedule has the newest updatedAt (never wipe uploaded timetables!)
    const localSchedTs = Number(localU.classSchedule?.updatedAt || 0);
    const incomingSchedTs = Number(incomingU.classSchedule?.updatedAt || 0);
    if (localSchedTs > incomingSchedTs && localU.classSchedule) {
      incomingU.classSchedule = JSON.parse(JSON.stringify(localU.classSchedule));
    }

    if (isLive) {
      const localTime = Number(localU.attendanceUpdatedAt || localU.checkInTimestamp || 0);
      const incomingTime = Number(incomingU.attendanceUpdatedAt || incomingU.checkInTimestamp || 0);

      // Attendance ONLY belongs to the current meeting if it occurred DURING this meeting!
      // If a check-in occurred before the current meeting started, it is from a previous meeting and MUST NOT bleed into the new one!
      const isLocalFromCurrentMeeting = meetingStartMs > 0 ? (localTime >= meetingStartMs - 60000) : true;
      const isIncomingFromCurrentMeeting = meetingStartMs > 0 ? (incomingTime >= meetingStartMs - 60000) : true;

      const localHasAttendance = Boolean(localU.checkedIn || localU.isLeave) && isLocalFromCurrentMeeting;
      const incomingHasAttendance = Boolean(incomingU.checkedIn || incomingU.isLeave) && isIncomingFromCurrentMeeting;

      if (localHasAttendance && !incomingHasAttendance) {
        incomingU.checkedIn = localU.checkedIn;
        incomingU.isLate = localU.isLate;
        incomingU.isLeave = localU.isLeave;
        incomingU.leaveReason = localU.leaveReason || '';
        incomingU.checkInTimeStr = localU.checkInTimeStr;
        incomingU.checkInTimestamp = localU.checkInTimestamp;
        incomingU.attendedMinutes = Math.max(localU.attendedMinutes || 0, incomingU.attendedMinutes || 0);
        incomingU.attendanceUpdatedAt = localU.attendanceUpdatedAt || localU.checkInTimestamp || Date.now();
      } else if (localHasAttendance && incomingHasAttendance) {
        if (localTime > incomingTime) {
          incomingU.checkedIn = localU.checkedIn;
          incomingU.isLate = localU.isLate;
          incomingU.isLeave = localU.isLeave;
          incomingU.leaveReason = localU.leaveReason || '';
          incomingU.checkInTimeStr = localU.checkInTimeStr;
          incomingU.checkInTimestamp = localU.checkInTimestamp;
          incomingU.attendanceUpdatedAt = localTime;
        }
        incomingU.attendedMinutes = Math.max(localU.attendedMinutes || 0, incomingU.attendedMinutes || 0);
      } else if (!incomingHasAttendance && !localHasAttendance) {
        // Neither has attendance for current meeting -> clean state!
        incomingU.checkedIn = false;
        incomingU.isLate = false;
        incomingU.isLeave = false;
        incomingU.leaveReason = '';
        incomingU.checkInTimeStr = '-';
        incomingU.checkInTimestamp = null;
        incomingU.attendedMinutes = 0;
      }
    } else {
      if (localU.note && !incomingU.note) {
        incomingU.note = localU.note;
      }
    }
  });

  return Array.from(userMap.values());
}

function mergeMeetingHistorySafely(localHistory, incomingHistory) {
  const map = new Map();
  (incomingHistory || []).forEach(h => {
    if (!h) return;
    const key = h.id || (h.startedAtMs ? `MTG-${h.startedAtMs}` : (h.endedAtMs ? `MTG-${h.endedAtMs}` : null));
    if (key) {
      if (!h.id) h.id = key;
      map.set(key, { ...h });
    }
  });
  (localHistory || []).forEach(h => {
    if (!h) return;
    const key = h.id || (h.startedAtMs ? `MTG-${h.startedAtMs}` : (h.endedAtMs ? `MTG-${h.endedAtMs}` : null));
    if (key) {
      if (!h.id) h.id = key;
      if (!map.has(key)) {
        map.set(key, { ...h });
      } else {
        const inc = map.get(key);
        const incTime = Number(inc.endedAtMs || 0);
        const locTime = Number(h.endedAtMs || 0);
        if (locTime >= incTime) {
          map.set(key, { ...inc, ...h });
        }
      }
    }
  });
  return Array.from(map.values()).sort((a, b) => {
    const tA = Number(a.endedAtMs || (a.date ? new Date(a.date).getTime() : 0));
    const tB = Number(b.endedAtMs || (b.date ? new Date(b.date).getTime() : 0));
    return tB - tA;
  });
}

function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return JSON.parse(JSON.stringify(defaultState));

  // Safe meeting merge: if this meeting session was ended anywhere, it is ended!
  let localMeeting = (typeof window !== 'undefined' && window.appState && window.appState.meeting)
    ? window.appState.meeting
    : null;
  if (!localMeeting && typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) localMeeting = JSON.parse(saved).meeting;
    } catch (e) {}
  }

  const rawMeeting = raw.meeting || {};
  const meeting = { ...defaultState.meeting, ...rawMeeting };
  if (!rawMeeting.endDate && meeting.date) {
    meeting.endDate = meeting.date;
  }

  // If local and incoming have the same startedAtMs, and either was ended, it MUST remain ended!
  if (localMeeting && localMeeting.startedAtMs && meeting.startedAtMs && localMeeting.startedAtMs === meeting.startedAtMs) {
    if (localMeeting.isEnded) {
      meeting.isEnded = true;
    }
  }
  const rawMotions = Array.isArray(raw.motions) ? raw.motions : [];
  const motions = meeting.isEnded
    ? rawMotions.map(m => (m.isOpen ? { ...m, isOpen: false } : m))
    : rawMotions;

  let existingUsers = [];
  let existingHistory = [];
  let existingPending = [];
  if (typeof window !== 'undefined' && window.appState) {
    if (Array.isArray(window.appState.users)) existingUsers = window.appState.users;
    if (Array.isArray(window.appState.meetingHistory)) existingHistory = window.appState.meetingHistory;
    if (Array.isArray(window.appState.pendingAccounts)) existingPending = window.appState.pendingAccounts;
  } else if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.users)) existingUsers = parsed.users;
        if (Array.isArray(parsed.meetingHistory)) existingHistory = parsed.meetingHistory;
        if (Array.isArray(parsed.pendingAccounts)) existingPending = parsed.pendingAccounts;
      }
    } catch (e) {}
  }

  const deletedUserIdSet = getDeletedUserIdSet(raw.deletedUserIds);
  const deletedUserIds = Array.from(deletedUserIdSet).slice(-300);
  if (typeof localStorage !== 'undefined' && deletedUserIds.length > 0) {
    try { localStorage.setItem('comsan_deleted_user_ids', JSON.stringify(deletedUserIds)); } catch (e) {}
  }

  const baseUsers = Array.isArray(raw.users) ? raw.users : (ACTIVE_ORG_ID === 'org_comsan' ? defaultState.users : []);
  const mergedUsers = mergeUsersAttendanceSafely(existingUsers, baseUsers, meeting, deletedUserIdSet);

  const rawUsers = mergedUsers
    .filter(u => u && u.id && !deletedUserIdSet.has(String(u.id)))
    .map(u => ({
      isLeave: false,
      leaveReason: '',
      filePermission: 'NONE',
      streamPermission: 'NONE',
      email: '',
      authProvider: 'legacy',
      authUid: '',
      avatarUrl: '',
      accountStatus: 'APPROVED',
      isAdmin: false,
      orgAccess: Array.isArray(u.orgAccess) && u.orgAccess.length > 0 ? u.orgAccess : ['org_comsan'],
      accountUpdatedAt: 0,
      ...u
    }));

  if (ACTIVE_ORG_ID === 'org_comsan' && rawUsers.length === 0 && deletedUserIdSet.size === 0) {
    defaultState.users.forEach(defU => {
      if (!deletedUserIdSet.has(String(defU.id))) {
        rawUsers.push(JSON.parse(JSON.stringify({
          email: '',
          authProvider: 'legacy',
          authUid: '',
          avatarUrl: '',
          accountStatus: 'APPROVED',
          isAdmin: false,
          orgAccess: ['org_comsan'],
          accountUpdatedAt: 0,
          ...defU
        })));
      }
    });
  }

  const approvedEmailSet = new Set(rawUsers.map(u => String(u.email || '').trim().toLowerCase()).filter(Boolean));
  const pendingMap = new Map();
  const incomingPending = Array.isArray(raw.pendingAccounts) ? raw.pendingAccounts : [];
  const mergePendingItem = (acc) => {
    if (!acc || !acc.id) return;
    const pid = String(acc.id);
    if (deletedUserIdSet.has(pid)) return;
    const emailLow = String(acc.email || '').trim().toLowerCase();
    if (emailLow && approvedEmailSet.has(emailLow)) return;
    if (!pendingMap.has(pid)) {
      pendingMap.set(pid, { accountStatus: 'PENDING', authProvider: 'email', ...acc });
    } else {
      const cur = pendingMap.get(pid);
      const curT = new Date(cur.updatedAt || cur.requestedAt || 0).getTime();
      const incT = new Date(acc.updatedAt || acc.requestedAt || 0).getTime();
      if (incT >= curT) pendingMap.set(pid, { ...cur, ...acc });
    }
  };
  existingPending.forEach(mergePendingItem);
  incomingPending.forEach(mergePendingItem);
  const mergedPendingAccounts = Array.from(pendingMap.values()).sort((a, b) => {
    const tA = new Date(a.requestedAt || 0).getTime();
    const tB = new Date(b.requestedAt || 0).getTime();
    return tB - tA;
  });

  const sampleProjectIds = new Set(['PRJ-2569-01', 'PRJ-2568-02', 'PRJ-2569-03']);

  // Universal Safe Project Merger: ensures local created/edited projects are never lost
  let deletedProjectIds = new Set();
  try {
    const rawDel = typeof localStorage !== 'undefined' ? localStorage.getItem('comsan_deleted_project_ids') : null;
    if (rawDel) {
      const parsedDel = JSON.parse(rawDel);
      if (Array.isArray(parsedDel)) deletedProjectIds = new Set(parsedDel);
    }
  } catch (e) {}

  // Gather existing projects from local active memory or local storage
  let existingProjects = [];
  if (typeof window !== 'undefined' && window.appState && Array.isArray(window.appState.projects) && window.appState.projects.length > 0) {
    existingProjects = window.appState.projects;
  } else if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.projects)) existingProjects = parsed.projects;
      }
    } catch (e) {}
  }

  const rawProjects = Array.isArray(raw.projects) ? raw.projects : [];
  const projectMap = new Map();

  function mergeProjectIntoMap(p) {
    if (!p || !p.id) return;
    const pid = String(p.id).trim();
    if (sampleProjectIds.has(pid) || deletedProjectIds.has(pid)) return;

    if (!projectMap.has(pid)) {
      projectMap.set(pid, { ...p });
    } else {
      const current = projectMap.get(pid);
      const currentTime = new Date(current.updatedAt || current.createdAt || 0).getTime();
      const incomingTime = new Date(p.updatedAt || p.createdAt || 0).getTime();

      if (incomingTime >= currentTime) {
        projectMap.set(pid, {
          ...current,
          ...p,
          photoFolderUrl: p.photoFolderUrl || current.photoFolderUrl || '',
          photoCatalog: (Array.isArray(p.photoCatalog) && p.photoCatalog.length > 0) ? p.photoCatalog : (current.photoCatalog || []),
          projectDocument: p.projectDocument || current.projectDocument,
          budgetDocument: p.budgetDocument || current.budgetDocument,
          calendarEvents: (Array.isArray(p.calendarEvents) && p.calendarEvents.length > 0) ? p.calendarEvents : (current.calendarEvents || []),
          showInMainCalendar: p.showInMainCalendar !== undefined ? p.showInMainCalendar : (current.showInMainCalendar !== undefined ? current.showInMainCalendar : true)
        });
      } else {
        projectMap.set(pid, {
          ...p,
          ...current,
          photoFolderUrl: current.photoFolderUrl || p.photoFolderUrl || '',
          photoCatalog: (Array.isArray(current.photoCatalog) && current.photoCatalog.length > 0) ? current.photoCatalog : (p.photoCatalog || []),
          projectDocument: current.projectDocument || p.projectDocument,
          budgetDocument: current.budgetDocument || p.budgetDocument
        });
      }
    }
  }

  // If raw has explicit project list, merge both local and raw
  existingProjects.forEach(mergeProjectIntoMap);
  rawProjects.forEach(mergeProjectIntoMap);

  const uniqueProjects = Array.from(projectMap.values());

  return {
    meeting,
    users: rawUsers,
    pendingAccounts: mergedPendingAccounts,
    deletedUserIds,
    raiseHandQueue: Array.isArray(raw.raiseHandQueue) ? raw.raiseHandQueue : [],
    motions,
    chats: Array.isArray(raw.chats) ? raw.chats : [],
    files: Array.isArray(raw.files) ? raw.files : [],
    chatLogs: Array.isArray(raw.chatLogs) ? raw.chatLogs : [],
    randomizer: (function () {
      const r = raw.randomizer || { lastWinner: null, history: [] };
      const rawHist = Array.isArray(r.history) ? r.history : [];
      const seen = new Set();
      const cleanHist = rawHist.filter(h => {
        if (!h || !h.winnerLabel) return false;
        const key = (h.winnerLabel || '') + '_' + (h.time || '');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return {
        lastWinner: r.lastWinner || null,
        history: cleanHist.slice(0, 15)
      };
    })(),
    activeStream: raw.activeStream || null,
    lastMeetingSummary: raw.lastMeetingSummary || (Array.isArray(raw.meetingHistory) && raw.meetingHistory.length > 0 ? raw.meetingHistory[0] : null) || null,
    meetingHistory: mergeMeetingHistorySafely(existingHistory, Array.isArray(raw.meetingHistory) ? raw.meetingHistory : []),
    calendarEvents: Array.isArray(raw.calendarEvents) ? raw.calendarEvents : (ACTIVE_ORG_ID === 'org_comsan' ? (defaultState.calendarEvents || []) : []),
    calendarCategories: (Array.isArray(raw.calendarCategories) && raw.calendarCategories.length > 0)
      ? raw.calendarCategories
      : (defaultState.calendarCategories || []),
    projects: uniqueProjects,
    googleDrive: (raw && raw.googleDrive && typeof raw.googleDrive === 'object') ? {
      scriptUrl: typeof raw.googleDrive.scriptUrl === 'string' ? raw.googleDrive.scriptUrl.trim() : '',
      folderId: typeof raw.googleDrive.folderId === 'string' ? raw.googleDrive.folderId.trim() : '',
      folderUrl: typeof raw.googleDrive.folderUrl === 'string' ? raw.googleDrive.folderUrl.trim() : ''
    } : { scriptUrl: '', folderId: '', folderUrl: '' },
    systemVersion: (() => {
      try {
        const gRaw = localStorage.getItem('comsan_global_system_version');
        if (gRaw) {
          const g = JSON.parse(gRaw);
          if (g && g.systemVersion && Number(g.versionUpdatedAt || 0) >= Number(raw.versionUpdatedAt || 0)) {
            return g.systemVersion;
          }
        }
      } catch (e) {}
      return raw.systemVersion || defaultState.systemVersion || '2.0.1';
    })(),
    versionNotes: (() => {
      try {
        const gRaw = localStorage.getItem('comsan_global_system_version');
        if (gRaw) {
          const g = JSON.parse(gRaw);
          if (g && g.systemVersion && Number(g.versionUpdatedAt || 0) >= Number(raw.versionUpdatedAt || 0) && g.versionNotes) {
            return g.versionNotes;
          }
        }
      } catch (e) {}
      return raw.versionNotes || defaultState.versionNotes || null;
    })(),
    versionUpdatedAt: (() => {
      try {
        const gRaw = localStorage.getItem('comsan_global_system_version');
        if (gRaw) {
          const g = JSON.parse(gRaw);
          return Math.max(Number(raw.versionUpdatedAt || 0), Number(g?.versionUpdatedAt || 0));
        }
      } catch (e) {}
      return Number(raw.versionUpdatedAt || 0);
    })()
  };
}

let appState = (function () {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) return normalizeState(JSON.parse(saved));
  } catch (e) {}
  if (ACTIVE_ORG_ID !== 'org_comsan' && typeof window !== 'undefined' && window.OrgManager) {
    return normalizeState(window.OrgManager.buildFreshOrgState(window.OrgManager.getActiveOrg(), []));
  }
  return normalizeState(defaultState);
})();

function saveLocalState(skipChannelBroadcast = false) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(appState));
    if (!skipChannelBroadcast && localSyncChannel) {
      localSyncChannel.postMessage({ type: 'SYNC', state: appState });
    }
    const isBridge = window.socket && (window.socket.isHttpBridge || (window.socket.engine && window.socket.engine.isHttpBridge));
    if (isBridge) {
      if (typeof window.socket.syncStateToServer === 'function') {
        window.socket.syncStateToServer('saveLocalState', appState);
      } else if (window.socket.engine && typeof window.socket.engine.syncStateToServer === 'function') {
        window.socket.engine.syncStateToServer('saveLocalState', appState);
      }
    }
    // IMPORTANT: Never auto-push to Supabase Cloud from saveLocalState()!
    // Read/sync paths (syncInitialState, pollRemoteState, Realtime state:update, attendanceTimer)
    // call saveLocalState() strictly to persist local cache. Pushing back to cloud here caused
    // idle/stale tabs & secondary-org tabs to overwrite newer cloud data (classSchedule, orgs, etc.).
    // Real user/admin writes persist via socket.emit(...) -> scheduleSaveToSupabase() or explicit persistFullStateToCloud().
  } catch (e) {}
}

async function emergencyResetCache() {
  const confirmed = typeof window.showConfirmDialog === 'function'
    ? await window.showConfirmDialog({
        title: 'ล้างแคชระบบ',
        message: 'ต้องการล้างแคชหน้าเว็บและรีเฟรชหน้าจอใหม่หรือไม่? (ข้อมูลบนเซิร์ฟเวอร์จะไม่หาย)',
        confirmText: 'ล้างแคชและรีเฟรช',
        cancelText: 'ยกเลิก',
        isDanger: true,
        icon: 'rotate-ccw'
      })
    : false;
  if (!confirmed) return;
  localStorage.removeItem(LOCAL_STORAGE_KEY);
  localStorage.removeItem('COMSAN_HYBRID_STATE_V4');
  localStorage.removeItem('COMSAN_HYBRID_STATE_V3');
  location.reload();
}

if (localSyncChannel) {
  localSyncChannel.onmessage = (ev) => {
    if (ev.data && ev.data.state) {
      appState = normalizeState(ev.data.state);
      if (typeof window.renderAll === 'function') window.renderAll();
    }
  };
}

// Session restoration from localStorage
const savedUserAuth = typeof localStorage !== 'undefined' ? localStorage.getItem('comsan_user_auth') === 'true' : false;
const savedAdminAuth = typeof localStorage !== 'undefined' ? localStorage.getItem('comsan_admin_auth') === 'true' : false;
const savedUserId = (savedUserAuth && typeof localStorage !== 'undefined') ? localStorage.getItem('comsan_user_id') : null;
const savedRole = typeof localStorage !== 'undefined' ? localStorage.getItem('comsan_role') : null;

// Global active UI state
let isUserAuthenticated = savedUserAuth && Boolean(savedUserId);
let isAdminAuthenticated = savedAdminAuth;
let currentUserId = isUserAuthenticated ? savedUserId : null;
let currentRole = savedRole || (isAdminAuthenticated ? 'ADMIN' : (isUserAuthenticated ? 'USER' : null));
let isSidebarCollapsed = false;
let isMobileSidebarOpen = false;

function setSessionUser(userId, isAuthenticated = true) {
  currentUserId = userId || null;
  window.currentUserId = currentUserId;
  isUserAuthenticated = Boolean(userId && isAuthenticated);
  window.isUserAuthenticated = isUserAuthenticated;
  if (typeof localStorage !== 'undefined') {
    if (userId && isAuthenticated) {
      localStorage.setItem('comsan_user_id', userId);
      localStorage.setItem('comsan_user_auth', 'true');
    } else {
      localStorage.removeItem('comsan_user_id');
      localStorage.removeItem('comsan_user_auth');
    }
  }
}

function setSessionRole(role) {
  currentRole = role || null;
  window.currentRole = currentRole;
  if (typeof localStorage !== 'undefined') {
    if (role) localStorage.setItem('comsan_role', role);
    else localStorage.removeItem('comsan_role');
  }
}

function setSessionAdmin(auth) {
  isAdminAuthenticated = Boolean(auth);
  window.isAdminAuthenticated = Boolean(auth);
  if (typeof localStorage !== 'undefined') {
    if (auth) localStorage.setItem('comsan_admin_auth', 'true');
    else localStorage.removeItem('comsan_admin_auth');
  }
}

let activeUserTab = 'HOME'; // 'HOME' | 'VOTE' | 'RAISE' | 'CHAT' | 'PROFILE'
let activeUserToolSubTab = 'FILES'; // 'FILES' | 'STREAM' | 'NOTE' | 'CALENDAR' | 'PROJECTS' | 'SEATS' | 'RANDOM'
let activeAdminTab = 'DASHBOARD';
let parliamentMode = 'ATTENDANCE';
let summaryFilterMode = 'ALL';

let isUserSeatingCollapsed = false;
let isAdminSeatingCollapsed = false;

let isMemberDropdownOpen = false;
let activeChatPartner = 'ALL';
let adminSelectedChatPartner = 'ALL';

let pendingVoteChoices = {};
let seenOpenMotionIds = new Set((appState && appState.motions ? appState.motions : []).filter(m => m.isOpen).map(m => m.id));
let currentPopupMotionId = null;

let html5QrScanner = null;
let isScannerRunning = false;
let noteSyncTimeout = null;

let draftCustomOptions = [
  { id: 'OPT-1', label: '', image: null },
  { id: 'OPT-2', label: '', image: null }
];

let randomizerMode = 'WHEEL';
let randomizerSource = 'MEMBERS';
let selectedRolesForRandom = null;
let isSecretBiasOpen = false;
let randomPool = [];
let customRandomItems = [
  { id: 'C-1', label: 'รางวัลที่ 1', weight: 1, enabled: true },
  { id: 'C-2', label: 'รางวัลที่ 2', weight: 1, enabled: true },
  { id: 'C-3', label: 'ร้องเพลงหมอลำ 1 เพลง', weight: 1, enabled: true }
];

let localMediaStream = null;
let streamInterval = null;
let currentStreamMode = null;
let selectedCameraDeviceId = 'user';
let selectedStreamRes = 640;
let selectedStreamFps = 5;
let currentQrSizePx = 180;
let activeFullscreenSourceId = null;

// Expose on window for global modular access
window.ADMIN_PASSWORD = ADMIN_PASSWORD;
window.LOCAL_STORAGE_KEY = LOCAL_STORAGE_KEY;
window.WHEEL_COLORS = WHEEL_COLORS;
window.CUSTOM_PALETTE = CUSTOM_PALETTE;
window.defaultState = defaultState;
window.normalizeState = normalizeState;
window.mergeUsersAttendanceSafely = mergeUsersAttendanceSafely;
window.mergeMeetingHistorySafely = mergeMeetingHistorySafely;
window.mergeProjectsSafely = function (localProjects, incomingProjects) {
  const sampleProjectIds = new Set(['PRJ-2569-01', 'PRJ-2568-02', 'PRJ-2569-03']);
  let deletedProjectIds = new Set();
  try {
    const rawDel = typeof localStorage !== 'undefined' ? localStorage.getItem('comsan_deleted_project_ids') : null;
    if (rawDel) {
      const parsedDel = JSON.parse(rawDel);
      if (Array.isArray(parsedDel)) deletedProjectIds = new Set(parsedDel);
    }
  } catch (e) {}

  const map = new Map();
  function processP(p) {
    if (!p || !p.id) return;
    const pid = String(p.id).trim();
    if (sampleProjectIds.has(pid) || deletedProjectIds.has(pid)) return;
    if (!map.has(pid)) {
      map.set(pid, { ...p });
    } else {
      const current = map.get(pid);
      const currentTime = new Date(current.updatedAt || current.createdAt || 0).getTime();
      const incomingTime = new Date(p.updatedAt || p.createdAt || 0).getTime();
      if (incomingTime >= currentTime) {
        map.set(pid, {
          ...current,
          ...p,
          photoFolderUrl: p.photoFolderUrl || current.photoFolderUrl || '',
          photoCatalog: (Array.isArray(p.photoCatalog) && p.photoCatalog.length > 0) ? p.photoCatalog : (current.photoCatalog || []),
          projectDocument: p.projectDocument || current.projectDocument,
          budgetDocument: p.budgetDocument || current.budgetDocument,
          departmentColorConfig: p.departmentColorConfig || current.departmentColorConfig || null
        });
      } else {
        map.set(pid, {
          ...p,
          ...current,
          photoFolderUrl: current.photoFolderUrl || p.photoFolderUrl || '',
          photoCatalog: (Array.isArray(current.photoCatalog) && current.photoCatalog.length > 0) ? current.photoCatalog : (p.photoCatalog || []),
          projectDocument: current.projectDocument || p.projectDocument,
          budgetDocument: current.budgetDocument || p.budgetDocument,
          departmentColorConfig: current.departmentColorConfig || p.departmentColorConfig || null
        });
      }
    }
  }
  if (Array.isArray(localProjects)) localProjects.forEach(processP);
  if (Array.isArray(incomingProjects)) incomingProjects.forEach(processP);
  return Array.from(map.values());
};
window.saveLocalState = saveLocalState;
window.emergencyResetCache = emergencyResetCache;

window.appState = appState;
window.getAppState = () => appState;
window.setAppState = (newState) => { appState = normalizeState(newState); window.appState = appState; };

window.currentRole = currentRole;
window.isAdminAuthenticated = isAdminAuthenticated;
window.isUserAuthenticated = isUserAuthenticated;
window.currentUserId = currentUserId;
window.isSidebarCollapsed = isSidebarCollapsed;
window.isMobileSidebarOpen = isMobileSidebarOpen;

window.setSessionUser = setSessionUser;
window.setSessionRole = setSessionRole;
window.setSessionAdmin = setSessionAdmin;

window.activeUserTab = activeUserTab;
window.activeUserToolSubTab = activeUserToolSubTab;
window.activeAdminTab = activeAdminTab;
window.parliamentMode = parliamentMode;
window.summaryFilterMode = summaryFilterMode;

window.isUserSeatingCollapsed = isUserSeatingCollapsed;
window.isAdminSeatingCollapsed = isAdminSeatingCollapsed;

window.isMemberDropdownOpen = isMemberDropdownOpen;
window.activeChatPartner = activeChatPartner;
window.adminSelectedChatPartner = adminSelectedChatPartner;

window.pendingVoteChoices = pendingVoteChoices;
window.seenOpenMotionIds = seenOpenMotionIds;
window.currentPopupMotionId = currentPopupMotionId;

window.html5QrScanner = html5QrScanner;
window.isScannerRunning = isScannerRunning;
window.noteSyncTimeout = noteSyncTimeout;

window.draftCustomOptions = draftCustomOptions;
window.randomizerMode = randomizerMode;
window.randomizerSource = randomizerSource;
window.selectedRolesForRandom = selectedRolesForRandom;
window.isSecretBiasOpen = isSecretBiasOpen;
window.randomPool = randomPool;
window.customRandomItems = customRandomItems;

window.localMediaStream = localMediaStream;
window.streamInterval = streamInterval;
window.currentStreamMode = currentStreamMode;
window.selectedCameraDeviceId = selectedCameraDeviceId;
window.selectedStreamRes = selectedStreamRes;
window.selectedStreamFps = selectedStreamFps;
window.currentQrSizePx = currentQrSizePx;
window.activeFullscreenSourceId = activeFullscreenSourceId;
