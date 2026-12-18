/**
 * COMSAN Meeting System - Admin Analytics & Interactive Charts Component
 * Supports: Vote Results & Attendance Rates in Doughnut, Pie, and Bar charts.
 * Supports: Real-time and Historical Meeting/Activity Summaries.
 */

let adminChartMetric = 'ATTENDANCE'; // 'ATTENDANCE' | 'VOTE'
window.adminChartMetric = 'ATTENDANCE';
let adminChartType = 'doughnut'; // 'doughnut' | 'pie' | 'bar'
let adminChartSelectedMotionId = null;
let adminChartSelectedMeetingId = 'LATEST';
window.adminChartSelectedMeetingId = 'LATEST';
let adminChartInstance = null;
let _lastAdminChartSig = '';
let _lastAdminChartType = '';
let _lastAdminChartDark = null;
let _lastMeetingDropdownHtml = '';
let _lastMotionDropdownHtml = '';
let _lastMotionBadgeHtml = '';
let _lastSummaryHeaderHtml = '';
let _lastBreakdownHtml = '';

function escapeHtmlSafeText(str) {
  if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function setAdminChartMetric(metric) {
  adminChartMetric = metric;
  window.adminChartMetric = metric;
  updateChartControlButtons();
  renderAdminAnalyticsChart();
}

function setAdminChartType(type) {
  adminChartType = type;
  window.adminChartType = type;
  updateChartControlButtons();
  renderAdminAnalyticsChart();
}

function handleAdminChartMotionChange(motionId) {
  adminChartSelectedMotionId = motionId;
  window.adminChartSelectedMotionId = motionId;
  renderAdminAnalyticsChart();
}

function handleAdminChartMeetingChange(meetingId) {
  adminChartSelectedMeetingId = meetingId;
  window.adminChartSelectedMeetingId = meetingId;
  // Sync with summary tab history view
  if (meetingId && meetingId !== 'LATEST' && meetingId !== 'LIVE') {
    window.selectedHistoryMeetingId = meetingId;
  } else {
    window.selectedHistoryMeetingId = null;
  }
  adminChartSelectedMotionId = null;
  window.adminChartSelectedMotionId = null;
  renderAdminAnalyticsChart();
}

function getAdminChartActiveMeeting() {
  const state = window.appState;
  if (!state) return null;

  const selId = window.adminChartSelectedMeetingId || window.selectedHistoryMeetingId || 'LATEST';

  // 1. Specific past meeting ID selected from history
  if (selId && selId !== 'LATEST' && selId !== 'LIVE' && Array.isArray(state.meetingHistory)) {
    const found = state.meetingHistory.find(m => m.id === selId);
    if (found) {
      return { isHistory: true, isLive: false, data: found };
    }
  }

  // 2. Active live meeting
  const isLive = Boolean(state.meeting && state.meeting.isStarted && !state.meeting.isEnded);
  if (selId === 'LIVE' || (selId === 'LATEST' && isLive)) {
    return {
      isHistory: false,
      isLive: true,
      data: {
        id: 'LIVE',
        title: state.meeting.title || (state.meeting.format === 'ACTIVITY' ? 'กิจกรรมชมรม' : 'การประชุมชมรม'),
        format: state.meeting.format || 'ONSITE',
        location: state.meeting.location || '-',
        date: state.meeting.date,
        users: state.users || [],
        motions: state.motions || []
      }
    };
  }

  // 3. Latest completed meeting summary
  if (state.lastMeetingSummary) {
    return { isHistory: true, isLive: false, isLatestSummary: true, data: state.lastMeetingSummary };
  }

  if (Array.isArray(state.meetingHistory) && state.meetingHistory.length > 0) {
    return { isHistory: true, isLive: false, isLatestSummary: true, data: state.meetingHistory[0] };
  }

  // 4. Default state
  return {
    isHistory: false,
    isLive: false,
    data: {
      id: 'CURRENT',
      title: state.meeting?.title || 'การประชุมชมรม',
      format: state.meeting?.format || 'ONSITE',
      location: state.meeting?.location || '-',
      date: state.meeting?.date,
      users: state.users || [],
      motions: state.motions || []
    }
  };
}

function updateAdminChartMeetingDropdown(state, activeMeeting) {
  const meetingSelect = document.getElementById('adminChartMeetingSelect');
  if (!meetingSelect || !state) return;

  const isLive = Boolean(state.meeting && state.meeting.isStarted && !state.meeting.isEnded);
  const historyList = Array.isArray(state.meetingHistory) ? state.meetingHistory : [];
  const currentSel = window.adminChartSelectedMeetingId || (activeMeeting && activeMeeting.data ? activeMeeting.data.id : 'LATEST');

  let html = '';

  // Top option: Live or Latest
  if (isLive) {
    const isAct = state.meeting.format === 'ACTIVITY';
    const isSel = (currentSel === 'LIVE' || currentSel === 'LATEST') ? 'selected' : '';
    const safeTitle = escapeHtmlSafeText(state.meeting.title || (isAct ? 'กิจกรรม' : 'การประชุม'));
    html += `<option value="LIVE" ${isSel}>กำลังดำเนินอยู่: ${safeTitle}</option>`;
  } else if (state.lastMeetingSummary) {
    const isAct = state.lastMeetingSummary.format === 'ACTIVITY';
    const isSel = (currentSel === 'LATEST' || currentSel === state.lastMeetingSummary.id) ? 'selected' : '';
    const safeTitle = escapeHtmlSafeText(state.lastMeetingSummary.title || (isAct ? 'กิจกรรมล่าสุด' : 'การประชุมล่าสุด'));
    html += `<option value="LATEST" ${isSel}>ล่าสุด: ${safeTitle}</option>`;
  } else {
    html += `<option value="LATEST" selected>ข้อมูลปัจจุบัน</option>`;
  }

  // History list
  if (historyList.length > 0) {
    html += `<optgroup label="ประวัติย้อนหลัง (${historyList.length} รายการ)">`;
    historyList.forEach(rec => {
      const isAct = rec.format === 'ACTIVITY';
      const startThai = (typeof window.formatMeetingDateThai === 'function') ? window.formatMeetingDateThai(rec.date) : (rec.date || '');
      const endThai = rec.endDate ? ((typeof window.formatMeetingDateThai === 'function') ? window.formatMeetingDateThai(rec.endDate) : rec.endDate) : startThai;
      const dateFormatted = (rec.endDate && rec.endDate !== rec.date) ? `${startThai} - ${endThai}` : startThai;
      const isSel = (currentSel === rec.id && currentSel !== 'LATEST') ? 'selected' : '';
      const icon = isAct ? '[กิจกรรม]' : '[การประชุม]';
      const safeTitle = escapeHtmlSafeText(rec.title || 'การประชุม');
      html += `<option value="${rec.id}" ${isSel}>${icon} ${safeTitle} (${dateFormatted})</option>`;
    });
    html += `</optgroup>`;
  }

  if (_lastMeetingDropdownHtml !== html) {
    _lastMeetingDropdownHtml = html;
    meetingSelect.innerHTML = html;
  }
}

function updateChartControlButtons() {
  const btnVote = document.getElementById('btnChartMetric_VOTE');
  const btnAtt = document.getElementById('btnChartMetric_ATTENDANCE');
  if (btnVote) {
    btnVote.className = adminChartMetric === 'VOTE'
      ? 'flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 bg-card text-primary shadow-xs border border-primary/30 ring-1 ring-primary/20'
      : 'flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg text-xs font-medium transition flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground';
  }
  if (btnAtt) {
    btnAtt.className = adminChartMetric === 'ATTENDANCE'
      ? 'flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 bg-card text-primary shadow-xs border border-primary/30 ring-1 ring-primary/20'
      : 'flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg text-xs font-medium transition flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground';
  }

  ['doughnut', 'pie', 'bar'].forEach(type => {
    const btn = document.getElementById(`btnChartType_${type}`);
    if (btn) {
      btn.className = adminChartType === type
        ? 'h-full px-3 rounded-full text-xs font-bold transition inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer bg-primary/12 text-primary border border-primary/30 shadow-2xs'
        : 'h-full px-3 rounded-full text-xs font-medium transition inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer text-muted-foreground hover:text-foreground';
    }
  });

  const state = window.appState;
  const activeMeeting = getAdminChartActiveMeeting();
  const activeData = activeMeeting ? activeMeeting.data : null;
  const isAct = activeData?.format === 'ACTIVITY';

  const attBtnLabel = document.getElementById('btnChartMetricAttendanceLabel');
  if (attBtnLabel) {
    attBtnLabel.textContent = isAct ? 'อัตราการเข้าร่วมกิจกรรม' : 'อัตราการเข้าประชุม';
  }

  const motionBox = document.getElementById('adminChartMotionFilterBox');
  const attBox = document.getElementById('adminChartAttendanceFilterBox');
  if (motionBox) motionBox.classList.toggle('hidden', adminChartMetric !== 'VOTE');
  if (attBox) {
    attBox.classList.toggle('hidden', adminChartMetric === 'VOTE');
    const attCount = document.getElementById('adminChartAttendanceUserCount');
    if (attCount && activeData) {
      const uCount = (activeData.users || []).length || (activeData.stats?.total) || (state?.users || []).length;
      attCount.textContent = `สมาชิกทั้งหมด ${uCount} คน`;
    }
  }

  updateAdminChartMeetingDropdown(state, activeMeeting);
}

function renderAdminAnalyticsChart() {
  const state = window.appState;
  if (!state) return;
  const canvas = document.getElementById('adminAnalyticsChartCanvas');
  const emptyState = document.getElementById('adminChartEmptyState');
  const summaryHeader = document.getElementById('adminChartSummaryHeader');
  const breakdownList = document.getElementById('adminChartBreakdownList');
  if (!canvas) return;

  if (window.adminChartMetric) adminChartMetric = window.adminChartMetric;
  if (window.adminChartType) adminChartType = window.adminChartType;
  if (window.adminChartSelectedMotionId) adminChartSelectedMotionId = window.adminChartSelectedMotionId;
  if (window.adminChartSelectedMeetingId) adminChartSelectedMeetingId = window.adminChartSelectedMeetingId;

  updateChartControlButtons();

  const isDark = document.documentElement.classList.contains('dark');
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

  const activeMeeting = getAdminChartActiveMeeting();
  const activeData = activeMeeting ? activeMeeting.data : null;
  const isAct = activeData?.format === 'ACTIVITY';
  const meetingTitle = activeData?.title || (isAct ? 'กิจกรรมชมรม' : 'การประชุมชมรม');

  let labels = [];
  let dataValues = [];
  let bgColors = [];
  let borderColors = [];
  let headerHTML = '';
  let breakdownHTML = '';
  let hasData = false;

  if (adminChartMetric === 'VOTE') {
    const motions = (activeData && Array.isArray(activeData.motions)) ? activeData.motions : [];
    const motionSelect = document.getElementById('adminChartMotionSelect');
    const motionBadge = document.getElementById('adminChartMotionStatusBadge');

    if (motions.length === 0) {
      hasData = false;
      const emptyOptHtml = `<option value="">ไม่มีญัตติ</option>`;
      if (motionSelect && _lastMotionDropdownHtml !== emptyOptHtml) {
        _lastMotionDropdownHtml = emptyOptHtml;
        motionSelect.innerHTML = emptyOptHtml;
      }
      if (motionBadge && _lastMotionBadgeHtml !== '') {
        _lastMotionBadgeHtml = '';
        motionBadge.innerHTML = '';
      }
      headerHTML = `
        <div>
          <h4 class="text-xs font-bold text-foreground">ไม่มีข้อมูลการโหวต</h4>
          <p class="text-[11px] text-muted-foreground">${escapeHtmlSafeText(meetingTitle)}</p>
        </div>
      `;
      breakdownHTML = `<p class="text-xs text-muted-foreground text-center py-6">ไม่มีข้อมูลญัตติที่เปิดโหวตในรายการนี้</p>`;
    } else {
      hasData = true;
      if (!adminChartSelectedMotionId || !motions.some(m => m.id === adminChartSelectedMotionId)) {
        // Default to first open motion, or the last motion
        const openMot = motions.find(m => m.isOpen);
        adminChartSelectedMotionId = openMot ? openMot.id : motions[motions.length - 1].id;
        window.adminChartSelectedMotionId = adminChartSelectedMotionId;
      }

      if (motionSelect) {
        const motHtml = motions.map(m => {
          const isSel = m.id === adminChartSelectedMotionId ? 'selected' : '';
          const indicator = m.isOpen ? '[เปิดโหวต] ' : '';
          return `<option value="${m.id}" ${isSel}>${indicator}${escapeHtmlSafeText(m.title)}</option>`;
        }).join('');
        if (_lastMotionDropdownHtml !== motHtml) {
          _lastMotionDropdownHtml = motHtml;
          motionSelect.innerHTML = motHtml;
        }
      }

      const currentMotion = motions.find(m => m.id === adminChartSelectedMotionId) || motions[motions.length - 1];
      if (motionBadge) {
        let badgeHtml = '';
        if (activeMeeting.isHistory) {
          badgeHtml = `
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-muted text-muted-foreground border border-border whitespace-nowrap">
              ปิดโหวตแล้ว
            </span>
          `;
        } else {
          badgeHtml = currentMotion.isOpen
            ? `
              <div class="flex items-center gap-1.5">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 whitespace-nowrap flex items-center gap-1">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> เปิดโหวต
                </span>
                <button type="button" onclick="toggleMotionStatus('${currentMotion.id}')"
                  class="px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-bold transition shadow-2xs cursor-pointer"
                  title="คลิกเพื่อปิดรับคะแนนโหวตญัตตินี้">
                  ปิด
                </button>
              </div>
            `
            : `
              <div class="flex items-center gap-1.5">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-muted text-muted-foreground border border-border whitespace-nowrap">
                  ปิดโหวตแล้ว
                </span>
                <button type="button" onclick="toggleMotionStatus('${currentMotion.id}')"
                  class="px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold transition border border-emerald-500/30 cursor-pointer"
                  title="คลิกเพื่อเปิดรับคะแนนโหวตญัตตินี้อีกครั้ง">
                  เปิด
                </button>
              </div>
            `;
        }
        if (_lastMotionBadgeHtml !== badgeHtml) {
          _lastMotionBadgeHtml = badgeHtml;
          motionBadge.innerHTML = badgeHtml;
        }
      }

      const opts = typeof window.getMotionOptions === 'function' ? window.getMotionOptions(currentMotion) : (currentMotion.options || []);
      const votesMap = currentMotion.votes || {};
      const votesValues = Object.values(votesMap);
      const totalVotesCast = votesValues.length;
      const totalUsers = (activeData.users || []).length || (activeData.stats?.total) || (state.users || []).length;
      const turnoutPercent = totalUsers > 0 ? ((totalVotesCast / totalUsers) * 100).toFixed(1) : 0;

      headerHTML = `
        <div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <h4 class="text-xs font-bold text-foreground">${escapeHtmlSafeText(currentMotion.title)} ${currentMotion.isSecret ? '<span class="text-purple-500 font-semibold">(โหวตลับ)</span>' : ''}</h4>
            ${activeMeeting?.isHistory ? '<span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-muted text-muted-foreground border border-border shrink-0">ข้อมูลย้อนหลัง</span>' : ''}
          </div>
          <p class="text-[11px] text-muted-foreground mt-0.5">ใช้สิทธิ์แล้ว ${totalVotesCast} จาก ${totalUsers} คน (${turnoutPercent}%)</p>
        </div>
        <span class="text-xs font-extrabold text-primary">${totalVotesCast} เสียง</span>
      `;

      opts.forEach((opt, idx) => {
        const count = votesValues.filter(v => v === opt.id).length;
        const percent = totalVotesCast > 0 ? ((count / totalVotesCast) * 100).toFixed(1) : 0;
        labels.push(opt.label);
        dataValues.push(count);

        let color = '#6366f1';
        if (opt.id === 'APPROVE') {
          color = '#10b981';
        } else if (opt.id === 'REJECT') {
          color = '#f43f5e';
        } else if (opt.id === 'ABSTAIN') {
          color = '#f59e0b';
        } else {
          const palette = ['#6366f1', '#ec4899', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b'];
          color = palette[idx % palette.length];
        }
        bgColors.push(color);
        borderColors.push(color);

        breakdownHTML += `
          <div class="space-y-1">
            <div class="flex items-center justify-between text-xs">
              <span class="flex items-center gap-1.5 font-medium text-foreground truncate">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${color}"></span>
                <span class="truncate">${escapeHtmlSafeText(opt.label)}</span>
              </span>
              <span class="font-bold text-foreground shrink-0">${count} เสียง <span class="text-muted-foreground font-normal text-[11px]">(${percent}%)</span></span>
            </div>
            <div class="w-full h-2 rounded-full bg-muted/60 overflow-hidden">
              <div class="h-full rounded-full transition-all duration-500" style="width: ${percent}%; background-color: ${color}"></div>
            </div>
          </div>
        `;
      });
    }
  } else {
    // Attendance Metric
    const users = (activeData && Array.isArray(activeData.users) && activeData.users.length > 0)
      ? activeData.users
      : (typeof window.getSummaryUsers === 'function' ? window.getSummaryUsers() : (state.users || []));
    const st = activeData && activeData.stats ? activeData.stats : null;

    let onTime, late, leave, absent, totalUsers;
    if (users && users.length > 0) {
      totalUsers = users.length;
      onTime = users.filter(u => u.checkedIn && !u.isLate && !u.isLeave).length;
      late = users.filter(u => u.checkedIn && u.isLate && !u.isLeave).length;
      leave = users.filter(u => u.isLeave).length;
      absent = users.filter(u => !u.checkedIn && !u.isLeave).length;
    } else if (st) {
      totalUsers = st.total || 0;
      onTime = st.onTime || 0;
      late = st.late || 0;
      leave = st.leave || 0;
      absent = st.absent || 0;
    } else {
      totalUsers = (state.users || []).length;
      onTime = 0; late = 0; leave = 0; absent = totalUsers;
    }

    hasData = totalUsers > 0;
    const totalPresent = onTime + late;
    const presentPercent = totalUsers > 0 ? ((totalPresent / totalUsers) * 100).toFixed(1) : 0;

    headerHTML = `
      <div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <h4 class="text-xs font-bold text-foreground">${isAct ? 'อัตราการเข้าร่วมกิจกรรม' : 'อัตราการเข้าร่วมประชุม'}</h4>
          <span class="text-[11px] text-muted-foreground truncate font-medium">· ${escapeHtmlSafeText(meetingTitle)}</span>
          ${activeMeeting?.isHistory ? '<span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-muted text-muted-foreground border border-border shrink-0">ข้อมูลย้อนหลัง</span>' : ''}
        </div>
        <p class="text-[11px] text-muted-foreground mt-0.5">${isAct ? 'เข้าร่วมจริง' : 'เข้าประชุมจริง'} ${totalPresent} จาก ${totalUsers} คน (${presentPercent}%)</p>
      </div>
      <span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">${presentPercent}%</span>
    `;

    const items = [
      { label: 'มาทันเวลา', count: onTime, color: '#10b981' },
      { label: 'มาสาย', count: late, color: '#f59e0b' },
      { label: 'แจ้งลา', count: leave, color: '#0ea5e9' },
      { label: 'ยังไม่มา / ขาด', count: absent, color: '#f43f5e' }
    ];

    items.forEach(it => {
      const displayLbl = (typeof window.getAppLanguage === 'function' && window.getAppLanguage() === 'en' && window.ComsanI18n)
        ? window.ComsanI18n.translateText(it.label)
        : it.label;
      labels.push(displayLbl);
      dataValues.push(it.count);
      bgColors.push(it.color);
      borderColors.push(it.color);

      const percent = totalUsers > 0 ? ((it.count / totalUsers) * 100).toFixed(1) : 0;
      breakdownHTML += `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="flex items-center gap-1.5 font-medium text-foreground">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${it.color}"></span>
              <span>${it.label}</span>
            </span>
            <span class="font-bold text-foreground">${it.count} คน <span class="text-muted-foreground font-normal text-[11px]">(${percent}%)</span></span>
          </div>
          <div class="w-full h-2 rounded-full bg-muted/60 overflow-hidden">
            <div class="h-full rounded-full transition-all duration-500" style="width: ${percent}%; background-color: ${it.color}"></div>
          </div>
        </div>
      `;
    });
  }

  if (summaryHeader && _lastSummaryHeaderHtml !== headerHTML) {
    _lastSummaryHeaderHtml = headerHTML;
    summaryHeader.innerHTML = headerHTML;
  }
  if (breakdownList && _lastBreakdownHtml !== breakdownHTML) {
    _lastBreakdownHtml = breakdownHTML;
    breakdownList.innerHTML = breakdownHTML;
  }

  if (emptyState) {
    emptyState.classList.toggle('hidden', hasData);
  }
  canvas.classList.toggle('hidden', !hasData);

  if (!hasData) {
    if (typeof Chart !== 'undefined') {
      const existing = Chart.getChart(canvas);
      if (existing) existing.destroy();
    }
    if (adminChartInstance) {
      try { adminChartInstance.destroy(); } catch (e) {}
      adminChartInstance = null;
      window.adminChartInstance = null;
    }
    _lastAdminChartSig = '';
    _lastAdminChartType = '';
    _lastAdminChartDark = null;
    return;
  }

  // Check if Chart.js is loaded
  if (typeof Chart === 'undefined') {
    console.warn('Chart.js library is not yet loaded');
    return;
  }

  const isBar = adminChartType === 'bar';
  const chartSig = JSON.stringify([adminChartType, adminChartMetric, isDark, labels, dataValues, bgColors]);
  const existingChart = Chart.getChart(canvas) || adminChartInstance;

  // 1. Exact same data, type, and theme -> skip re-render completely (prevents constant flashing/flicker)
  if (existingChart && existingChart.canvas === canvas && _lastAdminChartSig === chartSig) {
    return;
  }

  // 2. Same chart type & theme, only data/labels changed -> update smoothly in-place without destroy/recreate flicker
  if (
    existingChart &&
    existingChart.canvas === canvas &&
    _lastAdminChartType === adminChartType &&
    _lastAdminChartDark === isDark
  ) {
    existingChart.data.labels = labels;
    if (existingChart.data.datasets && existingChart.data.datasets[0]) {
      const ds = existingChart.data.datasets[0];
      ds.label = adminChartMetric === 'VOTE' ? 'คะแนนโหวต' : 'จำนวนสมาชิก';
      ds.data = dataValues;
      ds.backgroundColor = bgColors;
      ds.borderColor = isBar ? bgColors : (isDark ? '#0f172a' : '#ffffff');
    }
    existingChart.update('none');
    adminChartInstance = existingChart;
    window.adminChartInstance = existingChart;
    _lastAdminChartSig = chartSig;
    return;
  }

  // 3. Chart type or theme changed (or first render) -> recreate cleanly
  if (existingChart) {
    try { existingChart.destroy(); } catch (e) {}
  }
  if (adminChartInstance && adminChartInstance !== existingChart) {
    try { adminChartInstance.destroy(); } catch (e) {}
  }
  adminChartInstance = null;
  window.adminChartInstance = null;

  const ctx = canvas.getContext('2d');

  adminChartInstance = new Chart(ctx, {
    type: adminChartType,
    data: {
      labels: labels,
      datasets: [{
        label: adminChartMetric === 'VOTE' ? 'คะแนนโหวต' : 'จำนวนสมาชิก',
        data: dataValues,
        backgroundColor: bgColors,
        borderColor: isBar ? bgColors : (isDark ? '#0f172a' : '#ffffff'),
        borderWidth: isBar ? 0 : 2,
        borderRadius: isBar ? 8 : 0,
        hoverOffset: isBar ? 0 : 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 350
      },
      cutout: adminChartType === 'doughnut' ? '65%' : undefined,
      plugins: {
        legend: {
          display: !isBar,
          position: 'bottom',
          labels: {
            color: textColor,
            font: { family: 'Prompt, sans-serif', size: 11 },
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 12
          }
        },
        tooltip: {
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
          titleColor: isDark ? '#ffffff' : '#0f172a',
          bodyColor: isDark ? '#cbd5e1' : '#334155',
          borderColor: isDark ? '#334155' : '#e2e8f0',
          borderWidth: 1,
          padding: 10,
          cornerRadius: 12,
          callbacks: {
            label: function(context) {
              const val = context.raw || 0;
              const sum = context.dataset.data.reduce((a, b) => a + b, 0);
              const pct = sum > 0 ? ((val / sum) * 100).toFixed(1) : 0;
              const unit = adminChartMetric === 'VOTE' ? 'เสียง' : 'คน';
              return ` ${context.label}: ${val} ${unit} (${pct}%)`;
            }
          }
        }
      },
      scales: isBar ? {
        x: {
          grid: { display: false },
          ticks: { color: textColor, font: { family: 'Prompt, sans-serif', size: 10 } }
        },
        y: {
          beginAtZero: true,
          grid: { color: gridColor },
          ticks: { color: textColor, font: { family: 'Prompt, sans-serif', size: 10 }, precision: 0 }
        }
      } : {}
    }
  });
  window.adminChartInstance = adminChartInstance;
  _lastAdminChartSig = chartSig;
  _lastAdminChartType = adminChartType;
  _lastAdminChartDark = isDark;
}

// Window attachments
window.adminChartMetric = adminChartMetric;
window.adminChartType = adminChartType;
window.adminChartSelectedMotionId = adminChartSelectedMotionId;
window.adminChartSelectedMeetingId = adminChartSelectedMeetingId;
window.adminChartInstance = adminChartInstance;
window.setAdminChartMetric = setAdminChartMetric;
window.setAdminChartType = setAdminChartType;
window.handleAdminChartMotionChange = handleAdminChartMotionChange;
window.handleAdminChartMeetingChange = handleAdminChartMeetingChange;
window.getAdminChartActiveMeeting = getAdminChartActiveMeeting;
window.renderAdminAnalyticsChart = renderAdminAnalyticsChart;
