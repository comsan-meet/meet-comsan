/**
 * COMSAN Meeting System - Member Class Schedule & Free-Time Availability Analyzer
 * Allows members to upload/parse their class timetable (Image screenshot, .ics, Reg text, or interactive grid)
 * with fixed standardized Major & Year fields for clean organization-wide, per-major, per-year, and individual analytics.
 */
(function () {
  'use strict';

  const FIXED_MAJORS = [
    { code: 'CS', label: 'วิทยาการคอมพิวเตอร์ ภาคปกติ (CS)', short: 'CS', color: '#3b82f6' },
    { code: 'CS-VIP', label: 'วิทยาการคอมพิวเตอร์ ภาคพิเศษ (CS-VIP)', short: 'CS-VIP', color: '#2563eb' },
    { code: 'IT', label: 'เทคโนโลยีสารสนเทศและนวัตกรรมอัจฉริยะ (IT / ITII)', short: 'IT / ITII', color: '#10b981' },
    { code: 'AI', label: 'ปัญญาประดิษฐ์ ภาคปกติ (AI)', short: 'AI', color: '#8b5cf6' },
    { code: 'AI-VIP', label: 'ปัญญาประดิษฐ์ ภาคพิเศษ (AI-VIP)', short: 'AI-VIP', color: '#7c3aed' },
    { code: 'CY', label: 'ความมั่นคงปลอดภัยไซเบอร์ ภาคปกติ (CY)', short: 'CY', color: '#f43f5e' },
    { code: 'CY-VIP', label: 'ความมั่นคงปลอดภัยไซเบอร์ ภาคพิเศษ (CY-VIP)', short: 'CY-VIP', color: '#e11d48' },
    { code: 'GIS', label: 'ภูมิสารสนเทศศาสตร์ ภาคปกติ (GIS)', short: 'GIS', color: '#f59e0b' },
    { code: 'GIS-VIP', label: 'ภูมิสารสนเทศศาสตร์ ภาคพิเศษ (GIS-VIP)', short: 'GIS-VIP', color: '#d97706' }
  ];

  const FIXED_YEARS = [
    { code: '1', label: 'ปี 1' },
    { code: '2', label: 'ปี 2' },
    { code: '3', label: 'ปี 3' },
    { code: '4', label: 'ปี 4' },
    { code: '5+', label: 'ปี 5 ขึ้นไป / อื่นๆ' }
  ];

  const DAYS = [
    { key: 'MON', thShort: 'จ.', thFull: 'จันทร์', enShort: 'Mon', enFull: 'Monday', color: '#eab308' },
    { key: 'TUE', thShort: 'อ.', thFull: 'อังคาร', enShort: 'Tue', enFull: 'Tuesday', color: '#ec4899' },
    { key: 'WED', thShort: 'พ.', thFull: 'พุธ', enShort: 'Wed', enFull: 'Wednesday', color: '#10b981' },
    { key: 'THU', thShort: 'พฤ.', thFull: 'พฤหัสบดี', enShort: 'Thu', enFull: 'Thursday', color: '#f97316' },
    { key: 'FRI', thShort: 'ศ.', thFull: 'ศุกร์', enShort: 'Fri', enFull: 'Friday', color: '#0ea5e9' },
    { key: 'SAT', thShort: 'ส.', thFull: 'เสาร์', enShort: 'Sat', enFull: 'Saturday', color: '#8b5cf6' },
    { key: 'SUN', thShort: 'อา.', thFull: 'อาทิตย์', enShort: 'Sun', enFull: 'Sunday', color: '#ef4444' }
  ];

  const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]; // 07:00..22:00

  // Local UI state
  let _viewMode = 'HEATMAP'; // 'HEATMAP' | 'INDIVIDUAL' | 'STATS'
  let _heatMetric = 'FREE'; // 'FREE' | 'BUSY'
  let _filterMajor = 'ALL';
  let _filterYear = 'ALL';
  let _searchQuery = '';
  let _selectedCell = null; // { dayKey, hour }
  let _selectedMemberId = null;

  // Draft editor state (inside upload/edit modal)
  let _editingTargetUserId = null;
  let _draftSlots = createEmptySlots();
  let _draftSource = 'MANUAL';
  let _draftUploadedFile = null; // { name, mime, localDataUrl, previewUrl, uploadedAt, isNew }
  let _isPainting = false;
  let _paintTargetState = true;

  function isCurrentSessionAdmin() {
    return window.currentRole === 'ADMIN' && window.isAdminAuthenticated === true;
  }

  function createEmptySlots() {
    const s = {};
    DAYS.forEach(d => { s[d.key] = []; });
    return s;
  }

  function cloneSlots(slots) {
    const out = createEmptySlots();
    if (!slots || typeof slots !== 'object') return out;
    DAYS.forEach(d => {
      const arr = Array.isArray(slots[d.key]) ? slots[d.key] : [];
      out[d.key] = Array.from(new Set(arr.map(Number).filter(h => HOURS.includes(h)))).sort((a, b) => a - b);
    });
    return out;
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

  function normalizeMajorCode(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const upper = s.toUpperCase();
    const direct = FIXED_MAJORS.find(m => m.code === upper || m.label.toUpperCase() === upper);
    if (direct) return direct.code;
    const parenMatch = upper.match(/\(([A-Z\-]+)\)/);
    if (parenMatch) {
      const byParen = FIXED_MAJORS.find(m => m.code === parenMatch[1]);
      if (byParen) return byParen.code;
    }
    const isVip = upper.includes('VIP') || s.includes('พิเศษ');
    if (upper.includes('ITII') || s.includes('นวัตกรรม') || upper === 'IT' || /\bIT\b/.test(upper) || s.includes('เทคโนโลยีสารสนเทศ')) return 'IT';
    if (upper.includes('CY') || s.includes('ไซเบอร์')) return isVip ? 'CY-VIP' : 'CY';
    if (upper.includes('GIS') || s.includes('ภูมิสารสนเทศ')) return isVip ? 'GIS-VIP' : 'GIS';
    if (upper.includes('AI') || s.includes('ปัญญาประดิษฐ์')) return isVip ? 'AI-VIP' : 'AI';
    if (upper.includes('CS') || s.includes('วิทยาการคอม')) return isVip ? 'CS-VIP' : 'CS';
    return '';
  }

  function getMajorObj(codeOrRaw) {
    const code = normalizeMajorCode(codeOrRaw);
    return FIXED_MAJORS.find(m => m.code === code) || null;
  }

  function normalizeYearCode(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/([1-4])/);
    if (m) return m[1];
    if (/[5-9]/.test(s) || s.includes('อื่น')) return '5+';
    return '';
  }

  function formatHourRange(h) {
    const hh = String(h).padStart(2, '0');
    const next = String(h + 1).padStart(2, '0');
    return `${hh}:00–${next}:00`;
  }

  function formatHourShort(h) {
    return `${String(h).padStart(2, '0')}:00`;
  }

  function countBusyHours(slots) {
    if (!slots || typeof slots !== 'object') return 0;
    return DAYS.reduce((acc, d) => acc + (Array.isArray(slots[d.key]) ? slots[d.key].length : 0), 0);
  }

  function hasUploadedSchedule(user) {
    return Boolean(user && user.classSchedule && user.classSchedule.updatedAt);
  }

  function getOrgUsers() {
    const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
      ? window.OrgManager.getActiveOrgId()
      : 'org_comsan';

    const map = new Map();
    const stateUsers = Array.isArray(window.appState?.users) ? window.appState.users : [];
    const regUsers = Array.isArray(window._globalAccountsRegistry?.approvedAccounts)
      ? window._globalAccountsRegistry.approvedAccounts
      : [];

    stateUsers.forEach(u => {
      if (u && u.id) map.set(String(u.id), { ...u });
    });
    regUsers.forEach(u => {
      if (!u || !u.id) return;
      const prev = map.get(String(u.id));
      if (!prev) {
        map.set(String(u.id), { ...u });
      } else {
        const merged = { ...prev, ...u };
        // Preserve whichever classSchedule is newer
        const prevTs = Number(prev.classSchedule?.updatedAt || 0);
        const nextTs = Number(u.classSchedule?.updatedAt || 0);
        if (prevTs > nextTs) merged.classSchedule = prev.classSchedule;
        map.set(String(u.id), merged);
      }
    });

    let list = Array.from(map.values()).filter(u => {
      if (!u || u.accountStatus === 'SUSPENDED') return false;
      if (window.OrgManager && typeof window.OrgManager.userHasOrgAccess === 'function') {
        return window.OrgManager.userHasOrgAccess(u, activeOrgId);
      }
      return true;
    });

    if (window.OrgManager && typeof window.OrgManager.sortUsersByMemberNumber === 'function') {
      list = window.OrgManager.sortUsersByMemberNumber(list, activeOrgId);
    }
    return list;
  }

  function getUserMajorCode(user) {
    if (user?.classSchedule?.majorCode) return normalizeMajorCode(user.classSchedule.majorCode);
    if (user?.classSchedule?.major) return normalizeMajorCode(user.classSchedule.major);
    return normalizeMajorCode(user?.major || '');
  }

  function getUserYearCode(user) {
    if (user?.classSchedule?.year) return normalizeYearCode(user.classSchedule.year);
    return normalizeYearCode(user?.year || '');
  }

  function isUserBusyAt(user, dayKey, hour) {
    const arr = user?.classSchedule?.slots?.[dayKey];
    return Array.isArray(arr) && arr.includes(hour);
  }

  // =========================================================================
  // SMART MULTI-FORMAT KKU TIMETABLE PARSERS
  // 1. KKU Reg Mirror (reg-mirror.kku.ac.th - cropped & full-screen)
  // 2. KKU Reg New UI (reg4.kku.ac.th/register/timetable - cropped & full-screen)
  // 3. KKU Official PDF (ตารางเรียน.pdf via lazy PDF.js + screenshot of PDF)
  // 4. Generic Timetable Screenshot fallback, 5. .ICS Calendar, 6. Reg Text
  // =========================================================================

  function rgbToHue(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const mx = Math.max(rn, gn, bn), mn = Math.min(rn, gn, bn);
    const d = mx - mn;
    if (d < 0.001) return -1;
    let h = 0;
    if (mx === rn) h = ((gn - bn) / d) % 6;
    else if (mx === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    return h < 0 ? h + 360 : h;
  }

  function detectRegMirror(getRgb, w, h) {
    const isCharcoal = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return mx - mn <= 24 && r >= 42 && r <= 128 && g >= 42 && g <= 128 && b >= 42 && b <= 128;
    };
    const isLeftGray = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return mx - mn <= 24 && r >= 115 && r <= 192 && g >= 115 && g <= 192 && b >= 115 && b <= 192;
    };

    const maxBridgeGap = Math.max(48, Math.round(w * 0.08));
    const candRows = [];
    for (let y = 0; y < Math.floor(h * 0.80); y++) {
      let bestSpan = 0, bestX0 = 0, bestX1 = 0, bestCharc = 0;
      let curX0 = -1, lastCharcX = -1, curCharc = 0;
      for (let x = 0; x < w; x++) {
        const [r, g, b] = getRgb(x, y);
        if (isCharcoal(r, g, b)) {
          if (curX0 < 0) curX0 = x;
          lastCharcX = x;
          curCharc++;
        } else if (curX0 >= 0 && (x - lastCharcX) > maxBridgeGap) {
          const span = lastCharcX - curX0 + 1;
          if (span > bestSpan) { bestSpan = span; bestX0 = curX0; bestX1 = lastCharcX; bestCharc = curCharc; }
          curX0 = -1; lastCharcX = -1; curCharc = 0;
        }
      }
      if (curX0 >= 0) {
        const span = lastCharcX - curX0 + 1;
        if (span > bestSpan) { bestSpan = span; bestX0 = curX0; bestX1 = lastCharcX; bestCharc = curCharc; }
      }
      if (bestSpan >= w * 0.28 && bestCharc >= bestSpan * 0.28) {
        candRows.push({ y, x0: bestX0, x1: bestX1 });
      }
    }
    if (candRows.length < 8) return null;

    const clusters = [];
    let cur = [candRows[0]];
    for (let i = 1; i < candRows.length; i++) {
      const prev = candRows[i - 1];
      const now = candRows[i];
      if (now.y - prev.y <= 3 && Math.abs(now.x0 - prev.x0) <= 30 && Math.abs(now.x1 - prev.x1) <= 30) {
        cur.push(now);
      } else {
        clusters.push(cur);
        cur = [now];
      }
    }
    clusters.push(cur);

    let chosen = null;
    for (const cl of clusters) {
      if (cl.length < 10) continue;
      const hdrY0 = cl[0].y;
      const hdrY1 = cl[cl.length - 1].y;
      const hdrH = hdrY1 - hdrY0 + 1;

      let tx0 = w, tx1 = 0;
      for (let x = 0; x < w; x++) {
        let darkCnt = 0;
        for (let y = hdrY0 + 2; y <= hdrY1 - 2; y += 2) {
          const [r, g, b] = getRgb(x, y);
          if (isCharcoal(r, g, b)) darkCnt++;
        }
        if (darkCnt >= Math.max(3, (hdrH / 2) * 0.40)) {
          if (x < tx0) tx0 = x;
          if (x > tx1) tx1 = x;
        }
      }
      if (tx1 - tx0 < w * 0.25) continue;

      const rawDivs = [tx0];
      let inDiv = false, dStart = 0;
      for (let x = tx0 + 6; x <= tx1 - 6; x++) {
        let brightRows = 0, n = 0;
        for (let y = hdrY0 + 2; y <= hdrY1 - 2; y++) {
          const [r, g, b] = getRgb(x, y);
          if ((r + g + b) / 3 >= 115) brightRows++;
          n++;
        }
        const isDiv = n > 0 && (brightRows / n) >= 0.78;
        if (isDiv && !inDiv) { inDiv = true; dStart = x; }
        else if (!isDiv && inDiv) {
          inDiv = false;
          const cx = Math.round((dStart + x - 1) / 2);
          if (cx - rawDivs[rawDivs.length - 1] >= 18) rawDivs.push(cx);
        }
      }
      rawDivs.push(tx1);

      let divXs = rawDivs;
      if (rawDivs.length >= 6) {
        const gaps = [];
        for (let i = 2; i < rawDivs.length; i++) gaps.push(rawDivs[i] - rawDivs[i - 1]);
        gaps.sort((a, b) => a - b);
        const step = gaps[Math.floor(gaps.length * 0.35)] || gaps[0];
        if (step >= 18) {
          const filled = [rawDivs[0], rawDivs[1]];
          for (let i = 2; i < rawDivs.length; i++) {
            const prevX = filled[filled.length - 1];
            const nextX = rawDivs[i];
            const gap = nextX - prevX;
            if (gap > step * 1.55) {
              const sub = Math.round(gap / step);
              for (let k = 1; k < sub; k++) {
                filled.push(Math.round(prevX + (gap * k) / sub));
              }
            }
            filled.push(nextX);
          }
          divXs = filled;
        }
      }

      if (divXs.length >= 7 && (!chosen || divXs.length > chosen.divXs.length)) {
        chosen = { hdrY0, hdrY1, tx0, tx1, divXs };
      }
    }
    if (!chosen) return null;

    const { hdrY1, divXs } = chosen;
    const dayColX0 = divXs[0];
    const dayColX1 = divXs[1];

    const rowDivs = [hdrY1 + 1];
    let inWhiteLine = false, wlStart = 0;
    let tableBottomY = h - 1;
    let nonGrayStreak = 0;

    for (let y = hdrY1 + 2; y < h; y++) {
      let leftGray = 0, leftWhite = 0, leftN = 0;
      for (let x = dayColX0 + 3; x <= dayColX1 - 3; x += 2) {
        const [r, g, b] = getRgb(x, y);
        leftN++;
        if (isLeftGray(r, g, b)) leftGray++;
        if (r >= 205 && g >= 205 && b >= 205) leftWhite++;
      }
      let leftAbove170 = 0, leftDivN = 0;
      for (let x = dayColX0 + 2; x <= dayColX1 - 2; x++) {
        const [r, g, b] = getRgb(x, y);
        leftDivN++;
        if ((r + g + b) / 3 >= 170) leftAbove170++;
      }
      const isFullDivider = leftDivN > 0 && (leftAbove170 / leftDivN) >= 0.90;

      if (isFullDivider) {
        if (!inWhiteLine) { inWhiteLine = true; wlStart = y; }
      } else {
        if (inWhiteLine) {
          inWhiteLine = false;
          const cy = Math.round((wlStart + y - 1) / 2);
          if (cy - rowDivs[rowDivs.length - 1] >= 24) rowDivs.push(cy);
        }
        const isLeftValid = leftN > 0 && ((leftGray + leftWhite) / leftN) >= 0.65 && leftGray >= 1;
        if (isLeftValid) {
          nonGrayStreak = 0;
          tableBottomY = y;
        } else {
          nonGrayStreak++;
          if (nonGrayStreak >= 10 && rowDivs.length >= 4) break;
        }
      }
    }
    if (tableBottomY - rowDivs[rowDivs.length - 1] >= 24) rowDivs.push(tableBottomY);

    const rows = [];
    for (let i = 0; i < rowDivs.length - 1; i++) {
      const y0 = rowDivs[i] + 1;
      const y1 = rowDivs[i + 1] - 1;
      if (y1 - y0 < 20) continue;
      let grayPx = 0, n = 0;
      for (let y = y0 + 3; y <= y1 - 3; y += 2) {
        for (let x = dayColX0 + 3; x <= dayColX1 - 3; x += 2) {
          const [r, g, b] = getRgb(x, y);
          n++;
          if (isLeftGray(r, g, b)) grayPx++;
        }
      }
      if (n > 0 && (grayPx / n) >= 0.45) rows.push({ y0, y1 });
    }
    if (rows.length < 3) return null;

    let curDayIdx = -1;
    const slots = createEmptySlots();
    let total = 0;

    rows.forEach((row) => {
      let textPx = 0, cellPx = 0;
      const yA = row.y0 + 3;
      const yB = Math.min(row.y1 - 3, row.y0 + 48);
      for (let y = yA; y <= yB; y++) {
        for (let x = dayColX0 + 3; x <= dayColX1 - 3; x++) {
          const [r, g, b] = getRgb(x, y);
          cellPx++;
          if (r >= 200 && g >= 200 && b >= 200) textPx++;
        }
      }
      const hasLabel = cellPx > 0 && (textPx / cellPx) >= 0.012;
      if (hasLabel || curDayIdx === -1) curDayIdx++;
      if (curDayIdx >= DAYS.length) return;
      const dayKey = DAYS[curDayIdx].key;

      for (let c = 1; c < divXs.length - 1; c++) {
        const hour = 8 + (c - 1);
        if (!HOURS.includes(hour)) continue;
        const cx0 = divXs[c] + 2;
        const cx1 = divXs[c + 1] - 2;
        const cy0 = row.y0 + 3;
        const cy1 = row.y1 - 3;
        let classPx = 0, cnt = 0;
        for (let y = cy0; y <= cy1; y += 2) {
          for (let x = cx0; x <= cx1; x += 2) {
            const [r, g, b] = getRgb(x, y);
            cnt++;
            const isBlueBlock = (b - r >= 18 && b >= 175 && g >= 160);
            const isGreenBlock = (g - r >= 22 && g >= 160);
            if (isBlueBlock || isGreenBlock) classPx++;
          }
        }
        if (cnt > 0 && (classPx / cnt) >= 0.15) {
          if (!slots[dayKey].includes(hour)) {
            slots[dayKey].push(hour);
            total++;
          }
        }
      }
    });

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { format: 'KKU_REG_MIRROR', formatLabel: 'KKU Reg (Mirror)', slots, count: total };
  }

  function detectReg4New(getRgb, w, h) {
    const isPastelStripe = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      return mx >= 170 && sat >= 0.13 && sat <= 0.76 && (r + g + b) >= 420;
    };

    const minSegH = Math.max(14, Math.round(h * 0.022));
    let bestStripeX = -1, bestSegments = [];
    // Step x += 1 so we NEVER jump over thin 1-2px vertical stripes on iPad/mobile screenshots!
    for (let x = 0; x < Math.floor(w * 0.46); x += 1) {
      const segs = [];
      let inSeg = false, sStart = 0, sumR = 0, sumG = 0, sumB = 0, cnt = 0;
      for (let y = Math.floor(h * 0.03); y < h - 3; y++) {
        const [r, g, b] = getRgb(x, y);
        if (isPastelStripe(r, g, b)) {
          if (!inSeg) { inSeg = true; sStart = y; sumR = 0; sumG = 0; sumB = 0; cnt = 0; }
          sumR += r; sumG += g; sumB += b; cnt++;
        } else {
          if (inSeg) {
            if (y - sStart >= minSegH) segs.push({ y0: sStart, y1: y - 1, r: sumR / cnt, g: sumG / cnt, b: sumB / cnt });
            inSeg = false;
          }
        }
      }
      if (inSeg && h - 3 - sStart >= minSegH) segs.push({ y0: sStart, y1: h - 4, r: sumR / cnt, g: sumG / cnt, b: sumB / cnt });

      if (segs.length >= 3) {
        let lightRight = 0, checkCnt = 0;
        segs.forEach(sg => {
          const my = Math.floor((sg.y0 + sg.y1) / 2);
          for (let dx = 12; dx <= 44; dx += 4) {
            if (x + dx < w) {
              const [r, g, b] = getRgb(x + dx, my);
              const avg = (r + g + b) / 3;
              const spread = Math.max(r, g, b) - Math.min(r, g, b);
              checkCnt++;
              // Tolerant to iPad True Tone / Night Shift / slight off-white JPEG compression
              if (avg >= 218 && spread <= 26) lightRight++;
            }
          }
        });
        if (checkCnt > 0 && (lightRight / checkCnt) >= 0.65) {
          if (segs.length > bestSegments.length) {
            bestSegments = segs;
            bestStripeX = x;
          }
        }
      }
    }
    if (bestStripeX < 0 || bestSegments.length < 3) return null;

    // Filter out tiny sliver segments (e.g. taskbar/avatar edge fragments < 55% of median row height)
    const segHeights = bestSegments.map(sg => sg.y1 - sg.y0 + 1).sort((a, b) => a - b);
    const medianSegH = segHeights[Math.floor(segHeights.length / 2)] || 40;
    bestSegments = bestSegments.filter(sg => (sg.y1 - sg.y0 + 1) >= Math.max(22, medianSegH * 0.55));
    if (bestSegments.length < 3) return null;

    const classifyStripeDay = (r, g, b, prevDayIdx) => {
      const hue = rgbToHue(r, g, b);
      if (hue >= 38 && hue <= 72) return 0; // Yellow -> MON
      if (hue >= 100 && hue <= 172) return 2; // Green -> WED
      if (hue >= 12 && hue < 38) return 3; // Orange -> THU
      if (hue >= 182 && hue <= 238) return 4; // Sky Blue -> FRI
      if (hue >= 245 && hue <= 310) return 5; // Purple -> SAT
      if (hue >= 310 || hue < 12) return prevDayIdx >= 4 ? 6 : 1; // Pink=TUE / Red=SUN
      return Math.max(0, prevDayIdx);
    };

    let tableRightX = w - 2;
    const minRightBound = bestStripeX + Math.max(140, Math.floor(w * 0.35));
    for (let x = w - 4; x > minRightBound; x--) {
      let gridHit = 0;
      for (let i = 0; i < Math.min(4, bestSegments.length); i++) {
        const y = bestSegments[i].y0 + Math.min(10, Math.floor((bestSegments[i].y1 - bestSegments[i].y0) / 2));
        const [r, g, b] = getRgb(x, y);
        const avg = (r + g + b) / 3;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (avg >= 215 && avg <= 243 && spread <= 8) gridHit++;
      }
      if (gridHit >= Math.min(3, bestSegments.length)) { tableRightX = x; break; }
    }

    const colLineScores = new Array(w).fill(0);
    const sampleYs = [];
    bestSegments.forEach(sg => {
      for (let y = sg.y0 + 6; y <= sg.y1 - 6; y += 3) sampleYs.push(y);
    });
    for (let x = bestStripeX + 20; x <= tableRightX; x++) {
      let grayCnt = 0;
      for (let k = 0; k < sampleYs.length; k++) {
        const [r, g, b] = getRgb(x, sampleYs[k]);
        const avg = (r + g + b) / 3;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (spread <= 10 && avg >= 215 && avg <= 246) grayCnt++;
      }
      colLineScores[x] = sampleYs.length > 0 ? (grayCnt / sampleYs.length) : 0;
    }

    const peaks = [];
    for (let x = bestStripeX + 25; x <= tableRightX; x++) {
      if (colLineScores[x] >= 0.40 && colLineScores[x] >= colLineScores[x - 1] && colLineScores[x] >= (colLineScores[x + 1] || 0)) {
        if (peaks.length === 0 || x - peaks[peaks.length - 1] >= 25) peaks.push(x);
      }
    }

    let colXs = [];
    if (peaks.length >= 10) {
      const diffs = [];
      for (let i = 1; i < peaks.length; i++) {
        const d = peaks[i] - peaks[i - 1];
        if (d >= 30 && d <= 140) diffs.push(d);
      }
      diffs.sort((a, b) => a - b);
      const step = diffs.length > 0 ? diffs[Math.floor(diffs.length / 2)] : Math.round((tableRightX - bestStripeX) / 13);
      let startX = peaks[0];
      while (startX - step > bestStripeX + step * 0.75) startX -= step;
      for (let c = 0; c <= 14; c++) {
        const cx = Math.round(startX + c * step);
        if (cx <= tableRightX + 12 && cx <= w) colXs.push(cx);
      }
    } else {
      const tblW = tableRightX - bestStripeX;
      const startX = bestStripeX + Math.round(tblW * 0.095);
      const step = (tableRightX - startX) / 12;
      for (let c = 0; c <= 12; c++) colXs.push(Math.round(startX + c * step));
    }

    const slots = createEmptySlots();
    let total = 0;
    let prevDayIdx = 0;

    bestSegments.forEach(sg => {
      const dIdx = classifyStripeDay(sg.r, sg.g, sg.b, prevDayIdx);
      prevDayIdx = dIdx;
      const dayKey = DAYS[dIdx].key;
      const cy0 = sg.y0 + Math.max(4, Math.floor((sg.y1 - sg.y0) * 0.10));
      const cy1 = sg.y1 - Math.max(4, Math.floor((sg.y1 - sg.y0) * 0.10));

      for (let c = 0; c < colXs.length - 1; c++) {
        const hour = 8 + c;
        if (!HOURS.includes(hour)) continue;
        const cx0 = colXs[c] + 4;
        const cx1 = colXs[c + 1] - 4;
        if (cx1 <= cx0) continue;

        let pastelCardPx = 0, vividOverlayPx = 0, orangeMascotPx = 0, cnt = 0;
        for (let y = cy0; y <= cy1; y += 2) {
          for (let x = cx0; x <= cx1; x += 2) {
            const [r, g, b] = getRgb(x, y);
            cnt++;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            const spread = mx - mn;
            const sat = mx === 0 ? 0 : spread / mx;
            const avg = (r + g + b) / 3;
            if (r >= 175 && (r - b) >= 110 && g <= 185) {
              orangeMascotPx++;
              vividOverlayPx++;
            } else if (sat > 0.55 && avg < 210) {
              vividOverlayPx++;
            } else if (spread >= 7 || avg < 236) {
              pastelCardPx++;
            }
          }
        }
        if (cnt > 0 && ((vividOverlayPx / cnt) > 0.08 || (orangeMascotPx / cnt) > 0.03)) continue;
        if (cnt > 0 && (pastelCardPx / cnt) >= 0.18) {
          if (!slots[dayKey].includes(hour)) {
            slots[dayKey].push(hour);
            total++;
          }
        }
      }
    });

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { format: 'KKU_REG4_NEW', formatLabel: 'KKU Reg (รุ่นใหม่)', slots, count: total };
  }

  /**
   * Detects Official KKU Reg PDF timetable screenshots (iPad, iPhone, PC, or PDF.js fallback)
   * Uses the light-gray #D9D9D9 header bar + black vertical dividers + left-column horizontal black dividers
   * (zero interference from red course-box borders!), samples blue/green class blocks only, ignores white & peach Sat/Sun rows.
   */
  function detectKkuPdfGrid(getRgb, w, h) {
    const isHeaderGray = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const avg = (r + g + b) / 3;
      return (mx - mn) <= 26 && avg >= 175 && avg <= 238;
    };
    const isPeachDay = (r, g, b) => r >= 220 && g >= 165 && g <= 220 && b >= 120 && b <= 185 && (r - b) >= 45;

    // 1. Locate the #D9D9D9 light-gray header bar (bridging text & thin vertical black lines <= 28px)
    const maxGap = Math.max(26, Math.round(w * 0.045));
    const candRows = [];
    for (let y = 0; y < Math.floor(h * 0.65); y++) {
      let bestSpan = 0, bestX0 = 0, bestX1 = 0, bestGray = 0;
      let curX0 = -1, lastGrayX = -1, curGray = 0;
      for (let x = 0; x < w; x++) {
        const [r, g, b] = getRgb(x, y);
        if (isHeaderGray(r, g, b)) {
          if (curX0 < 0) curX0 = x;
          lastGrayX = x;
          curGray++;
        } else if (curX0 >= 0 && (x - lastGrayX) > maxGap) {
          const span = lastGrayX - curX0 + 1;
          if (span > bestSpan) { bestSpan = span; bestX0 = curX0; bestX1 = lastGrayX; bestGray = curGray; }
          curX0 = -1; lastGrayX = -1; curGray = 0;
        }
      }
      if (curX0 >= 0) {
        const span = lastGrayX - curX0 + 1;
        if (span > bestSpan) { bestSpan = span; bestX0 = curX0; bestX1 = lastGrayX; bestGray = curGray; }
      }
      if (bestSpan >= w * 0.42 && bestGray >= bestSpan * 0.42) {
        candRows.push({ y, x0: bestX0, x1: bestX1 });
      }
    }
    if (candRows.length < 10) return null;

    // Group into vertical clusters
    const clusters = [];
    let cur = [candRows[0]];
    for (let i = 1; i < candRows.length; i++) {
      const prev = candRows[i - 1], now = candRows[i];
      if (now.y - prev.y <= 3 && Math.abs(now.x0 - prev.x0) <= 30 && Math.abs(now.x1 - prev.x1) <= 30) {
        cur.push(now);
      } else {
        clusters.push(cur);
        cur = [now];
      }
    }
    clusters.push(cur);

    // Pick the cluster with the most crisp dark vertical dividers inside [hdrY0..hdrY1]
    let chosen = null;
    for (const cl of clusters) {
      if (cl.length < 12) continue;
      const hdrY0 = cl[0].y;
      const hdrY1 = cl[cl.length - 1].y;
      const tx0 = Math.min(...cl.map(r => r.x0));
      const tx1 = Math.max(...cl.map(r => r.x1));
      if (tx1 - tx0 < w * 0.40) continue;

      const rawCols = [tx0];
      let inCol = false, cStart = 0;
      for (let x = tx0 + 6; x <= tx1 - 6; x++) {
        let darkCnt = 0, n = 0;
        for (let y = hdrY0 + 2; y <= hdrY1 - 2; y++) {
          const [r, g, b] = getRgb(x, y);
          n++;
          if ((r + g + b) / 3 <= 165) darkCnt++;
        }
        const isLine = n > 0 && (darkCnt / n) >= 0.72;
        if (isLine && !inCol) { inCol = true; cStart = x; }
        else if (!isLine && inCol) {
          inCol = false;
          const cx = Math.round((cStart + x - 1) / 2);
          if (cx - rawCols[rawCols.length - 1] >= 16) rawCols.push(cx);
        }
      }
      rawCols.push(tx1);

      // Auto-fill any anti-aliased missed vertical divider inside the header using median column step
      let divXs = rawCols;
      if (rawCols.length >= 6) {
        const gaps = [];
        for (let i = 2; i < rawCols.length; i++) gaps.push(rawCols[i] - rawCols[i - 1]);
        gaps.sort((a, b) => a - b);
        const step = gaps[Math.floor(gaps.length * 0.35)] || gaps[0];
        if (step >= 16) {
          const filled = [rawCols[0], rawCols[1]];
          for (let i = 2; i < rawCols.length; i++) {
            const prevX = filled[filled.length - 1];
            const nextX = rawCols[i];
            const gap = nextX - prevX;
            if (gap > step * 1.55) {
              const sub = Math.round(gap / step);
              for (let k = 1; k < sub; k++) filled.push(Math.round(prevX + (gap * k) / sub));
            }
            filled.push(nextX);
          }
          divXs = filled;
        }
      }

      if (divXs.length >= 10 && (!chosen || divXs.length > chosen.divXs.length)) {
        chosen = { hdrY0, hdrY1, tx0, tx1, divXs };
      }
    }
    if (!chosen) return null;

    const { hdrY1, divXs } = chosen;
    const dayColX0 = divXs[0];
    const dayColX1 = divXs[1];

    // 2. Find horizontal black dividers INSIDE the left day column [dayColX0..dayColX1] (zero red-border interference!)
    const rowDivs = [hdrY1 + 1];
    let inLine = false, lStart = 0;
    let tableBottomY = hdrY1 + 1;
    let whiteMarginStreak = 0;

    for (let y = hdrY1 + 2; y < h; y++) {
      let darkPx = 0, grayOrPeachPx = 0, pureWhitePx = 0, n = 0;
      for (let x = dayColX0 + 2; x <= dayColX1 - 2; x++) {
        const [r, g, b] = getRgb(x, y);
        const avg = (r + g + b) / 3;
        n++;
        if (avg <= 165) darkPx++;
        if (isHeaderGray(r, g, b) || isPeachDay(r, g, b)) grayOrPeachPx++;
        if (r >= 242 && g >= 242 && b >= 242) pureWhitePx++;
      }
      const isRowDivider = n > 0 && (darkPx / n) >= 0.78;
      if (isRowDivider) {
        if (!inLine) { inLine = true; lStart = y; }
        whiteMarginStreak = 0;
      } else {
        if (inLine) {
          inLine = false;
          const cy = Math.round((lStart + y - 1) / 2);
          if (cy - rowDivs[rowDivs.length - 1] >= 18) rowDivs.push(cy);
        }
        if (n > 0 && (grayOrPeachPx / n) >= 0.45) {
          whiteMarginStreak = 0;
          tableBottomY = y;
        } else if (n > 0 && (pureWhitePx / n) >= 0.85) {
          whiteMarginStreak++;
          if (whiteMarginStreak >= 10 && rowDivs.length >= 5) break;
        }
      }
    }
    if (tableBottomY - rowDivs[rowDivs.length - 1] >= 18) rowDivs.push(tableBottomY);
    if (rowDivs.length < 5) return null;

    // 3. Scan every data row
    const slots = createEmptySlots();
    let total = 0;
    let curDayIdx = -1;

    for (let r = 0; r < rowDivs.length - 1; r++) {
      const y0 = rowDivs[r] + 2;
      const y1 = rowDivs[r + 1] - 2;
      if (y1 - y0 < 14) continue;

      // Verify row left cell is still table gray/peach (not white margin)
      let validBg = 0, bgN = 0, textPx = 0;
      for (let y = y0 + 3; y <= y1 - 3; y++) {
        for (let x = dayColX0 + 3; x <= dayColX1 - 3; x++) {
          const [rr, gg, bb] = getRgb(x, y);
          bgN++;
          if (isHeaderGray(rr, gg, bb) || isPeachDay(rr, gg, bb)) validBg++;
          if ((rr + gg + bb) / 3 <= 150) textPx++;
        }
      }
      if (bgN === 0 || (validBg / bgN) < 0.35) continue;

      const hasLabel = textPx >= 8;
      if (hasLabel || curDayIdx === -1) curDayIdx++;
      if (curDayIdx >= DAYS.length) break;
      const dayKey = DAYS[curDayIdx].key;

      for (let c = 1; c < divXs.length - 1; c++) {
        const hour = 8 + (c - 1);
        if (!HOURS.includes(hour)) continue;
        const cx0 = divXs[c] + 3;
        const cx1 = divXs[c + 1] - 3;
        if (cx1 <= cx0) continue;
        let classPx = 0, cnt = 0;
        for (let y = y0 + 2; y <= y1 - 2; y += 2) {
          for (let x = cx0; x <= cx1; x += 2) {
            const [rr, gg, bb] = getRgb(x, y);
            cnt++;
            const isBlueBlock = (bb - rr >= 14 && bb >= 170 && gg >= 150);
            const isGreenBlock = (gg - rr >= 20 && gg >= 145);
            if (isBlueBlock || isGreenBlock) classPx++;
          }
        }
        if (cnt > 0 && (classPx / cnt) >= 0.13) {
          if (!slots[dayKey].includes(hour)) {
            slots[dayKey].push(hour);
            total++;
          }
        }
      }
    }

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { format: 'KKU_PDF', formatLabel: 'ตารางเรียน KKU (PDF)', slots, count: total };
  }

  function detectGenericGrid(getRgb, w, h) {
    const satOf = (r, g, b) => {
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return mx === 0 ? 0 : (mx - mn) / mx;
    };
    const bgR = [], bgG = [], bgB = [];
    for (let y = Math.floor(h * 0.10); y < Math.floor(h * 0.90); y += 6) {
      for (let x = Math.floor(w * 0.10); x < Math.floor(w * 0.94); x += 8) {
        const [r, g, b] = getRgb(x, y);
        if (satOf(r, g, b) < 0.10) { bgR.push(r); bgG.push(g); bgB.push(b); }
      }
    }
    const med = (arr, def) => {
      if (!arr.length) return def;
      const s = arr.slice().sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)];
    };
    const mR = med(bgR, 250), mG = med(bgG, 250), mB = med(bgB, 250);
    const bgAvg = (mR + mG + mB) / 3;

    // Auto-crop to active content bounding box (avoids portrait A4 empty margins!)
    let minX = w, maxX = 0, minY = h, maxY = 0;
    for (let y = Math.floor(h * 0.04); y < Math.floor(h * 0.96); y += 3) {
      let rowHits = 0;
      for (let x = Math.floor(w * 0.02); x < Math.floor(w * 0.98); x += 3) {
        const [r, g, b] = getRgb(x, y);
        const dist = Math.abs(r - mR) + Math.abs(g - mG) + Math.abs(b - mB);
        if (dist >= 22) {
          rowHits++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      if (rowHits >= Math.max(8, Math.floor((w / 3) * 0.12))) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX - minX < w * 0.35 || maxY - minY < h * 0.20) {
      minX = Math.floor(w * 0.02); maxX = Math.floor(w * 0.98);
      minY = Math.floor(h * 0.05); maxY = Math.floor(h * 0.95);
    }

    const boxW = maxX - minX;
    const boxH = maxY - minY;
    const gridX0 = minX + Math.floor(boxW * 0.09);
    const gridW = Math.max(80, maxX - gridX0);
    const gridY0 = minY + Math.floor(boxH * 0.11);
    const gridH = Math.max(60, maxY - gridY0);
    const numDays = (gridW / gridH) < 1.95 ? 7 : 5;
    const genericHours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    const cellW = gridW / genericHours.length;
    const cellH = gridH / numDays;

    const slots = createEmptySlots();
    let count = 0;
    for (let dIdx = 0; dIdx < numDays; dIdx++) {
      const dayKey = DAYS[dIdx].key;
      for (let cIdx = 0; cIdx < genericHours.length; cIdx++) {
        const cx0 = Math.floor(gridX0 + cIdx * cellW + cellW * 0.14);
        const cx1 = Math.floor(gridX0 + (cIdx + 1) * cellW - cellW * 0.14);
        const cy0 = Math.floor(gridY0 + dIdx * cellH + cellH * 0.16);
        const cy1 = Math.floor(gridY0 + (dIdx + 1) * cellH - cellH * 0.16);
        let totalPx = 0, coloredPx = 0, pastelPx = 0, textPx = 0;
        let topText = 0, botText = 0;
        const midY = (cy0 + cy1) / 2;
        for (let y = cy0; y <= cy1; y += 2) {
          for (let x = cx0; x <= cx1; x += 2) {
            const [r, g, b] = getRgb(x, y);
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            const spread = mx - mn;
            const sat = mx === 0 ? 0 : spread / mx;
            const avg = (r + g + b) / 3;
            const dist = Math.abs(r - mR) + Math.abs(g - mG) + Math.abs(b - mB);
            totalPx++;
            if (sat >= 0.11 && dist >= 20) coloredPx++;
            if (spread >= 6 && dist >= 10) pastelPx++;
            if (Math.abs(avg - bgAvg) >= 42) {
              textPx++;
              if (y < midY) topText++; else botText++;
            }
          }
        }
        const hasColor = totalPx > 0 && (coloredPx / totalPx) >= 0.14;
        const hasPastel = totalPx > 0 && (pastelPx / totalPx) >= 0.24;
        const hasTextBlock = totalPx > 0 && (textPx / totalPx) >= 0.032 && topText >= 3 && botText >= 3;
        if (hasColor || hasPastel || hasTextBlock) {
          slots[dayKey].push(genericHours[cIdx]);
          count++;
        }
      }
    }
    return { format: 'GENERIC', formatLabel: 'ภาพตารางเรียนทั่วไป', slots, count };
  }

  function analyzeTimetableCanvas(canvas, preferPdf = false) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const getRgb = (x, y) => {
      const xx = Math.min(w - 1, Math.max(0, x));
      const yy = Math.min(h - 1, Math.max(0, y));
      const idx = (yy * w + xx) * 4;
      return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
    };

    if (preferPdf) {
      const pdfRes = detectKkuPdfGrid(getRgb, w, h);
      if (pdfRes && pdfRes.count >= 1) return pdfRes;
    }

    const mirrorRes = detectRegMirror(getRgb, w, h);
    if (mirrorRes && mirrorRes.count >= 1) return mirrorRes;

    const reg4Res = detectReg4New(getRgb, w, h);
    if (reg4Res && reg4Res.count >= 1) return reg4Res;

    if (!preferPdf) {
      const pdfRes = detectKkuPdfGrid(getRgb, w, h);
      if (pdfRes && pdfRes.count >= 1) return pdfRes;
    }

    return detectGenericGrid(getRgb, w, h);
  }

  function parseScheduleImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          try {
            const maxW = 1200;
            const scale = img.naturalWidth > maxW ? (maxW / img.naturalWidth) : 1;
            const w = Math.max(120, Math.round(img.naturalWidth * scale));
            const h = Math.max(80, Math.round(img.naturalHeight * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, w, h);
            const res = analyzeTimetableCanvas(canvas, false);
            const compactPreview = (() => {
              try { return canvas.toDataURL('image/jpeg', 0.84); } catch (e) { return ev.target.result; }
            })();
            resolve({ ...res, previewUrl: compactPreview });
          } catch (err) {
            reject(err);
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  let _pdfJsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_pdfJsPromise) return _pdfJsPromise;
    _pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      s.async = true;
      s.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('ไม่สามารถโหลดตัวอ่านไฟล์ PDF ได้'));
        }
      };
      s.onerror = () => reject(new Error('ไม่สามารถเชื่อมต่อไลบรารี PDF.js ได้'));
      document.head.appendChild(s);
    });
    return _pdfJsPromise;
  }

  /**
   * Exact Vector-Coordinate + Canvas-Color KKU PDF Parser
   * Uses PDF.js text coordinates of time headers ("08.00-".."21.00-") & day labels ("จันทร์".."อาทิตย์")
   * to lock exact cell geometry to sub-pixel precision, then samples rendered canvas for blue/green class blocks.
   * Handles multi-row overflow days (e.g. Friday blue + green rows) and ignores peach Sat/Sun empty rows cleanly!
   */
  function parseKkuPdfByTextCoords(textItems, viewport, canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const getRgb = (x, y) => {
      const xx = Math.min(w - 1, Math.max(0, Math.round(x)));
      const yy = Math.min(h - 1, Math.max(0, Math.round(y)));
      const idx = (yy * w + xx) * 4;
      return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
    };

    const items = (textItems || []).map(it => {
      const str = String(it.str || '').trim();
      if (!str || !Array.isArray(it.transform)) return null;
      const [vx, vy] = viewport.convertToViewportPoint(it.transform[4], it.transform[5]);
      const vw = (it.width || 0) * (viewport.scale || 1);
      return { str, x: vx, cx: vx + vw / 2, y: vy, w: vw };
    }).filter(Boolean);

    // 1. Locate time column headers: "08.00-", "09.00-", ..., "21.00-" (or "08:00-")
    const hourCols = new Map();
    items.forEach(it => {
      const m = it.str.match(/^(\d{2})[.:]00\s*[-–—]?$/);
      if (m && it.str.includes('-')) {
        const hr = parseInt(m[1], 10);
        if (HOURS.includes(hr) && !hourCols.has(hr)) {
          hourCols.set(hr, it.cx);
        }
      }
    });
    // Fallback if "08.00-" and "09.00" are in the same token ("08.00-09.00")
    if (hourCols.size < 8) {
      items.forEach(it => {
        const m = it.str.match(/^(\d{2})[.:]00\s*[-–—]\s*\d{2}[.:]00$/);
        if (m) {
          const hr = parseInt(m[1], 10);
          if (HOURS.includes(hr) && !hourCols.has(hr)) hourCols.set(hr, it.cx);
        }
      });
    }
    if (hourCols.size < 8) return null;

    const sortedHours = Array.from(hourCols.entries()).sort((a, b) => a[0] - b[0]);
    const steps = [];
    for (let i = 1; i < sortedHours.length; i++) {
      const dh = sortedHours[i][0] - sortedHours[i - 1][0];
      if (dh === 1) steps.push(sortedHours[i][1] - sortedHours[i - 1][1]);
    }
    steps.sort((a, b) => a - b);
    const colStep = steps.length ? steps[Math.floor(steps.length / 2)] : 50;
    const minTimeX = sortedHours[0][1] - colStep * 0.55;

    // 2. Locate day labels in left column (cx < minTimeX)
    const dayMatchers = [
      { idx: 0, re: /^จันทร์$/ },
      { idx: 1, re: /^อังคาร$/ },
      { idx: 2, re: /^พุธ$/ },
      { idx: 3, re: /^พฤหัสบดี$/ },
      { idx: 4, re: /^ศุกร์$/ },
      { idx: 5, re: /^เสาร์$/ },
      { idx: 6, re: /^อาทิตย์$/ }
    ];
    const dayYs = [];
    dayMatchers.forEach(dm => {
      const hit = items.find(it => it.x < minTimeX && dm.re.test(it.str));
      if (hit) dayYs.push({ dayIdx: dm.idx, y: hit.y });
    });
    if (dayYs.length < 5) return null;
    dayYs.sort((a, b) => a.y - b.y);

    // Standard single-row height = smallest gap between consecutive days (e.g. Mon->Tue)
    const yDiffs = [];
    for (let i = 1; i < dayYs.length; i++) {
      const dy = dayYs[i].y - dayYs[i - 1].y;
      if (dy > 20) yDiffs.push(dy);
    }
    yDiffs.sort((a, b) => a - b);
    const baseRowH = yDiffs.length ? yDiffs[0] : 80;

    // 3. Sample blue/green course blocks in every (day, sub-row, hour) cell!
    const slots = createEmptySlots();
    let total = 0;

    for (let i = 0; i < dayYs.length; i++) {
      const dayKey = DAYS[dayYs[i].dayIdx].key;
      const yTop = dayYs[i].y - baseRowH * 0.46;
      const yBot = (i < dayYs.length - 1)
        ? (dayYs[i + 1].y - baseRowH * 0.46)
        : (dayYs[i].y + baseRowH * 0.46);
      const bandH = Math.max(20, yBot - yTop);
      const numSubRows = Math.max(1, Math.round(bandH / baseRowH));
      const subH = bandH / numSubRows;

      for (let sr = 0; sr < numSubRows; sr++) {
        const sy0 = Math.round(yTop + sr * subH + subH * 0.14);
        const sy1 = Math.round(yTop + (sr + 1) * subH - subH * 0.14);

        sortedHours.forEach(([hour, cx]) => {
          const sx0 = Math.round(cx - colStep * 0.40);
          const sx1 = Math.round(cx + colStep * 0.40);
          let classPx = 0, cnt = 0;
          for (let y = sy0; y <= sy1; y += 2) {
            for (let x = sx0; x <= sx1; x += 2) {
              const [r, g, b] = getRgb(x, y);
              cnt++;
              const isBlueBlock = (b - r >= 15 && b >= 175 && g >= 155);
              const isGreenBlock = (g - r >= 22 && g >= 150);
              if (isBlueBlock || isGreenBlock) classPx++;
            }
          }
          if (cnt > 0 && (classPx / cnt) >= 0.14) {
            if (!slots[dayKey].includes(hour)) {
              slots[dayKey].push(hour);
              total++;
            }
          }
        });
      }
    }

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { format: 'KKU_PDF', formatLabel: 'ตารางเรียน KKU (PDF)', slots, count: total };
  }

  async function parseSchedulePdfFile(file) {
    const pdfjsLib = await loadPdfJs();
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const previewUrl = (() => {
      try { return canvas.toDataURL('image/jpeg', 0.80); } catch (e) { return ''; }
    })();

    try {
      const tc = await page.getTextContent();
      const exactRes = parseKkuPdfByTextCoords(tc.items, viewport, canvas);
      if (exactRes && exactRes.count >= 1) return { ...exactRes, previewUrl };
    } catch (e) {
      console.warn('PDF text-coord scan fallback to canvas:', e);
    }

    return { ...analyzeTimetableCanvas(canvas, true), previewUrl };
  }

  /**
   * Parse copied KKU Reg text or simple schedule text:
   * e.g. "จ. 09:00-12:00", "พฤ. 13:00-16:00", "Mon 08:30-10:30", "WE 10:30-12:00", "Tu 13:00-15:00"
   */
  function parseScheduleText(rawText) {
    const slots = createEmptySlots();
    const text = String(rawText || '');
    if (!text.trim()) return { slots, count: 0 };

    const dayAliases = [
      { key: 'THU', tokens: ['พฤหัสบดี', 'พฤหัส', 'พฤ.', 'พฤ', 'thursday', 'thur', 'thu', 'th'] },
      { key: 'MON', tokens: ['จันทร์', 'จ.', 'monday', 'mon', 'mo'] },
      { key: 'TUE', tokens: ['อังคาร', 'อ.', 'tuesday', 'tues', 'tue', 'tu'] },
      { key: 'WED', tokens: ['พุธ', 'พ.', 'wednesday', 'wed', 'we'] },
      { key: 'FRI', tokens: ['ศุกร์', 'ศ.', 'friday', 'fri', 'fr'] },
      { key: 'SAT', tokens: ['เสาร์', 'ส.', 'saturday', 'sat', 'sa'] },
      { key: 'SUN', tokens: ['อาทิตย์', 'อา.', 'อา', 'sunday', 'sun', 'su'] }
    ];

    const addRange = (dayKey, startH, startM, endH, endM) => {
      const s = startH + (startM / 60);
      const e = endH + (endM / 60);
      HOURS.forEach(h => {
        // Overlap with [h, h+1)
        if (s < h + 1 && e > h + 0.05) {
          if (!slots[dayKey].includes(h)) slots[dayKey].push(h);
        }
      });
    };

    const lines = text.split(/\r?\n|;|,/);
    let currentDay = null;
    lines.forEach(line => {
      const low = line.toLowerCase();
      // Find day mention in this line
      let matchedDays = [];
      dayAliases.forEach(da => {
        for (const tok of da.tokens) {
          const isAscii = /^[a-z]+$/i.test(tok);
          const re = isAscii
            ? new RegExp(`(?:^|[^a-z])${tok}(?:[^a-z]|$)`, 'i')
            : new RegExp(tok.replace('.', '\\.'), 'i');
          if (re.test(low)) {
            if (!matchedDays.includes(da.key)) matchedDays.push(da.key);
            break;
          }
        }
      });
      if (matchedDays.length > 0) currentDay = matchedDays[0];
      const daysToApply = matchedDays.length > 0 ? matchedDays : (currentDay ? [currentDay] : []);
      if (daysToApply.length === 0) return;

      // Match HH:MM - HH:MM or HH.MM - HH.MM
      const timeRe = /(\d{1,2})[:.](\d{2})\s*[-–—ถึงto]+\s*(\d{1,2})[:.](\d{2})/gi;
      let m;
      while ((m = timeRe.exec(line))) {
        const sh = parseInt(m[1], 10);
        const sm = parseInt(m[2], 10);
        const eh = parseInt(m[3], 10);
        const em = parseInt(m[4], 10);
        if (sh >= 6 && eh <= 23 && (eh > sh || (eh === sh && em > sm))) {
          daysToApply.forEach(dk => addRange(dk, sh, sm, eh, em));
        }
      }
    });

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { slots, count: countBusyHours(slots) };
  }

  /**
   * Parse standard .ics calendar timetable file (DTSTART/DTEND + RRULE BYDAY or weekday of DTSTART)
   */
  function parseScheduleIcs(icsText) {
    const slots = createEmptySlots();
    const blocks = String(icsText || '').split(/BEGIN:VEVENT/i).slice(1);
    const icsDayMap = { MO: 'MON', TU: 'TUE', WE: 'WED', TH: 'THU', FR: 'FRI', SA: 'SAT', SU: 'SUN' };
    const jsDayKeys = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

    const parseIcsDt = (line) => {
      const m = String(line || '').match(/:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
      if (!m) return null;
      return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10));
    };

    blocks.forEach(blk => {
      const dtStartLine = (blk.match(/DTSTART[^\r\n]*/i) || [''])[0];
      const dtEndLine = (blk.match(/DTEND[^\r\n]*/i) || [''])[0];
      const rruleLine = (blk.match(/RRULE[^\r\n]*/i) || [''])[0];
      const ds = parseIcsDt(dtStartLine);
      const de = parseIcsDt(dtEndLine);
      if (!ds || !de) return;

      const s = ds.getHours() + ds.getMinutes() / 60;
      const e = de.getHours() + de.getMinutes() / 60;
      if (e <= s) return;

      let dayKeys = [];
      const byDayMatch = rruleLine.match(/BYDAY=([A-Z,]+)/i);
      if (byDayMatch) {
        byDayMatch[1].split(',').forEach(code => {
          const dk = icsDayMap[code.trim().toUpperCase().slice(-2)];
          if (dk && !dayKeys.includes(dk)) dayKeys.push(dk);
        });
      }
      if (dayKeys.length === 0) {
        dayKeys = [jsDayKeys[ds.getDay()]];
      }

      dayKeys.forEach(dk => {
        HOURS.forEach(h => {
          if (s < h + 1 && e > h + 0.05) {
            if (!slots[dk].includes(h)) slots[dk].push(h);
          }
        });
      });
    });

    DAYS.forEach(d => slots[d.key].sort((a, b) => a - b));
    return { slots, count: countBusyHours(slots) };
  }

  // =========================================================================
  // ANALYTICS COMPUTATIONS
  // =========================================================================

  function isStatEligibleSlot(dayKey, hour) {
    return dayKey !== 'SAT' && dayKey !== 'SUN' && hour >= 8 && hour < 20;
  }

  function computeHeatmapData(filteredUsers) {
    const uploadedUsers = filteredUsers.filter(hasUploadedSchedule);
    const total = uploadedUsers.length;
    const matrix = {};
    const slotScores = [];

    DAYS.forEach(d => {
      matrix[d.key] = {};
      HOURS.forEach(h => {
        const busy = [];
        const free = [];
        uploadedUsers.forEach(u => {
          if (isUserBusyAt(u, d.key, h)) busy.push(u);
          else free.push(u);
        });
        const freePct = total > 0 ? Math.round((free.length / total) * 100) : 0;
        const cell = { dayKey: d.key, day: d, hour: h, free, busy, total, freePct };
        matrix[d.key][h] = cell;
        // Statistics & recommendations exclude 07:00-08:00, 20:00+, Saturday, and Sunday
        // while still keeping all slots rendered normally in the Heatmap table.
        if (total > 0 && isStatEligibleSlot(d.key, h)) {
          slotScores.push(cell);
        }
      });
    });

    // Rank best meeting windows strictly within Mon-Fri 08:00-20:00
    const bestSlots = slotScores
      .slice()
      .sort((a, b) => {
        if (b.free.length !== a.free.length) return b.free.length - a.free.length;
        return a.hour - b.hour;
      })
      .slice(0, 4);

    return { uploadedUsers, total, matrix, bestSlots };
  }

  function lerpStopsColor(stops, ratio) {
    const t = Math.max(0, Math.min(1, Number(ratio) || 0));
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1].p) i++;
    const a = stops[i];
    const b = stops[i + 1];
    const span = Math.max(0.0001, b.p - a.p);
    const localT = Math.max(0, Math.min(1, (t - a.p) / span));
    const r = Math.round(a.c[0] + (b.c[0] - a.c[0]) * localT);
    const g = Math.round(a.c[1] + (b.c[1] - a.c[1]) * localT);
    const bl = Math.round(a.c[2] + (b.c[2] - a.c[2]) * localT);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
    return {
      bg: `rgb(${r}, ${g}, ${bl})`,
      fg: lum >= 0.50 ? '#0f172a' : '#ffffff'
    };
  }

  function getHeatmapCellVars(freePct, hasData) {
    if (!hasData) return '';
    const freeRatio = Math.max(0, Math.min(1, Number(freePct || 0) / 100));
    const busyRatio = 1 - freeRatio;

    if (_heatMetric === 'BUSY') {
      // Cool mint/slate (0% busy) -> Amber -> Deep Crimson (100% busy)
      const lightBusyStops = [
        { p: 0.00, c: [236, 253, 245] },
        { p: 0.25, c: [254, 240, 138] },
        { p: 0.55, c: [251, 146, 60] },
        { p: 0.80, c: [244, 63, 94] },
        { p: 1.00, c: [190, 18, 60] }
      ];
      const darkBusyStops = [
        { p: 0.00, c: [20, 38, 48] },
        { p: 0.25, c: [133, 77, 14] },
        { p: 0.55, c: [194, 65, 12] },
        { p: 0.80, c: [225, 29, 72] },
        { p: 1.00, c: [159, 18, 57] }
      ];
      const l = lerpStopsColor(lightBusyStops, busyRatio);
      const d = lerpStopsColor(darkBusyStops, busyRatio);
      return `--heat-bg-light:${l.bg};--heat-fg-light:${l.fg};--heat-bg-dark:${d.bg};--heat-fg-dark:${d.fg};`;
    }

    // Default FREE Heatmap: Crimson (0% free) -> Coral/Orange -> Amber -> Lime -> Saturated Emerald (100% free)
    const lightFreeStops = [
      { p: 0.00, c: [225, 29, 72] },
      { p: 0.30, c: [251, 146, 60] },
      { p: 0.55, c: [253, 224, 71] },
      { p: 0.80, c: [110, 231, 183] },
      { p: 1.00, c: [16, 185, 129] }
    ];
    const darkFreeStops = [
      { p: 0.00, c: [190, 18, 60] },
      { p: 0.30, c: [194, 65, 12] },
      { p: 0.55, c: [202, 138, 4] },
      { p: 0.80, c: [16, 185, 129] },
      { p: 1.00, c: [5, 150, 105] }
    ];
    const l = lerpStopsColor(lightFreeStops, freeRatio);
    const d = lerpStopsColor(darkFreeStops, freeRatio);
    return `--heat-bg-light:${l.bg};--heat-fg-light:${l.fg};--heat-bg-dark:${d.bg};--heat-fg-dark:${d.fg};`;
  }

  function getCellColorClasses(freePct, hasData, isSelected) {
    const sel = isSelected ? 'sched-cell-selected' : '';
    return hasData ? `sched-heat-cell font-bold ${sel}` : `bg-muted/20 text-muted-foreground/60 ${sel}`;
  }

  // =========================================================================
  // MAIN RENDERER (Used for BOTH Admin #aTab_AVAILABILITY & User #uToolSec_AVAILABILITY)
  // =========================================================================

  function renderAvailabilityInto(containerId, asAdmin = null) {
    const root = document.getElementById(containerId);
    if (!root) return;

    const isAdminView = (asAdmin !== null ? Boolean(asAdmin) : (containerId === 'aTab_AVAILABILITY')) && isCurrentSessionAdmin();

    const orgUsers = getOrgUsers();
    const myUid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const me = orgUsers.find(u => u && u.id === myUid) || (window.appState?.users || []).find(u => u && u.id === myUid);
    const myUploaded = hasUploadedSchedule(me);
    const myBusyHours = myUploaded ? countBusyHours(me.classSchedule.slots) : 0;

    // Aggregate calculations: User view ALWAYS uses full orgUsers (no per-member filtering or individual leakage);
    // Admin view supports searching & filtering by major / year.
    const uploadedAll = orgUsers.filter(hasUploadedSchedule);
    const majorCounts = {};
    const yearCounts = {};
    uploadedAll.forEach(u => {
      const mc = getUserMajorCode(u);
      const yc = getUserYearCode(u);
      if (mc) majorCounts[mc] = (majorCounts[mc] || 0) + 1;
      if (yc) yearCounts[yc] = (yearCounts[yc] || 0) + 1;
    });

    const q = isAdminView ? _searchQuery.trim().toLowerCase() : '';
    const filteredUsers = isAdminView
      ? orgUsers.filter(u => {
          if (_filterMajor !== 'ALL' && getUserMajorCode(u) !== _filterMajor) return false;
          if (_filterYear !== 'ALL' && getUserYearCode(u) !== _filterYear) return false;
          if (q) {
            const hay = [
              u.nickname, u.firstName, u.lastName, u.studentId,
              (typeof window.getMemberDisplayId === 'function' ? window.getMemberDisplayId(u) : u.id),
              getUserMajorCode(u)
            ].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
      : orgUsers;

    const heat = computeHeatmapData(filteredUsers);
    const bestSlot = heat.bestSlots[0] || null;
    const activeMajorsCount = Object.keys(majorCounts).length;
    const activeYearsCount = Object.keys(yearCounts).length;

    if (isAdminView && !_selectedCell && bestSlot) {
      _selectedCell = { dayKey: bestSlot.dayKey, hour: bestSlot.hour };
    }

    const activeOrg = (window.OrgManager && window.OrgManager.getActiveOrg) ? window.OrgManager.getActiveOrg() : { name: 'องค์กร' };

    // =========================================================================
    // USER VIEW: STRICTLY ONLY Upload/Edit My Schedule Card + Combined Heatmap
    // (No KPI cards, no member names, no individual schedules, no stats tabs)
    // =========================================================================
    if (!isAdminView) {
      const userHeatmapHtml = renderHeatmapMatrixCardHtml(heat, false);
      root.innerHTML = `
        <div class="space-y-5">
          <div class="bg-card text-card-foreground border border-border rounded-2xl p-4 sm:p-6 shadow-sm">
            <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div class="flex items-start gap-3.5 w-full lg:w-auto lg:flex-1 min-w-0">
                <span class="w-11 h-11 rounded-2xl bg-primary/15 text-primary border border-primary/25 flex items-center justify-center shrink-0 mt-0.5">
                  <i data-lucide="calendar-clock" class="h-5 w-5"></i>
                </span>
                <div class="min-w-0 flex-1 w-full space-y-1.5">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h2 class="text-lg sm:text-xl font-extrabold text-foreground leading-snug">ตารางเรียน</h2>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap shrink-0">${esc(activeOrg.name)}</span>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border ${myUploaded ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-muted/70 border-border text-muted-foreground'}">
                      <i data-lucide="${myUploaded ? 'check-circle-2' : 'clock'}" class="w-3 h-3 shrink-0"></i>
                      <span>${myUploaded ? `อัปโหลดแล้ว · เรียน ${myBusyHours} ชม./สัปดาห์` : 'ยังไม่ได้อัปโหลดตารางเรียน'}</span>
                    </span>
                  </div>
                  <p class="text-xs text-muted-foreground leading-relaxed">อัปโหลดตารางเรียนของคุณเพื่อนำมารวมคำนวณใน Heatmap เวลาว่างขององค์กร</p>
                </div>
              </div>
              <div class="flex items-center gap-2 w-full lg:w-auto lg:shrink-0">
                <button type="button" onclick="openScheduleUploadModal()"
                  class="w-full sm:w-auto h-10 px-5 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
                  <i data-lucide="${myUploaded ? 'calendar-check' : 'upload'}" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>${myUploaded ? 'แก้ไขตารางเรียนของฉัน' : 'อัปโหลดตารางเรียนของฉัน'}</span>
                </button>
              </div>
            </div>
          </div>

          ${userHeatmapHtml}
        </div>
      `;
      if (window.lucide && typeof window.lucide.createIcons === 'function') {
        try { window.lucide.createIcons({ nodes: [root] }); } catch (e) { window.lucide.createIcons(); }
      }
      return;
    }

    // =========================================================================
    // ADMIN VIEW: Full Analytics, Individual Schedule Viewer/Editor, Saved Proof & Stats
    // =========================================================================
    const majorOptionsHtml = [
      `<option value="ALL" ${_filterMajor === 'ALL' ? 'selected' : ''}>ทุกสาขา (${uploadedAll.length})</option>`,
      ...FIXED_MAJORS.map(m => {
        const c = majorCounts[m.code] || 0;
        return `<option value="${esc(m.code)}" ${_filterMajor === m.code ? 'selected' : ''}>${esc(m.short)} · ${esc(m.label.replace(/\s*\([^)]+\)\s*$/, ''))} (${c})</option>`;
      })
    ].join('');

    const yearOptionsHtml = [
      `<option value="ALL" ${_filterYear === 'ALL' ? 'selected' : ''}>ทุกชั้นปี (${uploadedAll.length})</option>`,
      ...FIXED_YEARS.map(y => {
        const c = yearCounts[y.code] || 0;
        return `<option value="${esc(y.code)}" ${_filterYear === y.code ? 'selected' : ''}>${esc(y.label)} (${c})</option>`;
      })
    ].join('');

    let bodyHtml = '';

    if (_viewMode === 'HEATMAP') {
      bodyHtml = renderHeatmapViewHtml(heat);
    } else if (_viewMode === 'INDIVIDUAL') {
      bodyHtml = renderIndividualViewHtml(filteredUsers);
    } else {
      bodyHtml = renderStatsViewHtml(orgUsers, uploadedAll, majorCounts, yearCounts);
    }

    root.innerHTML = `
      <div class="space-y-5">
        <!-- Header Card (Full-width title/description on < lg; sleek single action button) -->
        <div class="bg-card text-card-foreground border border-border rounded-2xl p-4 sm:p-6 shadow-sm">
          <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div class="flex items-start gap-3.5 w-full lg:w-auto lg:flex-1 min-w-0">
              <span class="w-11 h-11 rounded-2xl bg-primary/15 text-primary border border-primary/25 flex items-center justify-center shrink-0 mt-0.5">
                <i data-lucide="calendar-clock" class="h-5 w-5"></i>
              </span>
              <div class="min-w-0 flex-1 w-full space-y-1.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <h2 class="text-lg sm:text-xl font-extrabold text-foreground leading-snug">ตารางเรียน</h2>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap shrink-0">${esc(activeOrg.name)}</span>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border ${myUploaded ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-muted/70 border-border text-muted-foreground'}">
                    <i data-lucide="${myUploaded ? 'check-circle-2' : 'clock'}" class="w-3 h-3 shrink-0"></i>
                    <span>${myUploaded ? `อัปโหลดแล้ว · เรียน ${myBusyHours} ชม./สัปดาห์` : 'ยังไม่ได้อัปโหลดตารางเรียน'}</span>
                  </span>
                </div>
                <p class="text-xs text-muted-foreground leading-relaxed">วิเคราะห์ช่วงเวลาว่าง ตรวจดูและแก้ไขตารางเรียนรายบุคคล แยกตามสาขา และชั้นปี</p>
              </div>
            </div>
            <div class="flex items-center gap-2 w-full lg:w-auto lg:shrink-0">
              <button type="button" onclick="openScheduleUploadModal()"
                class="w-full sm:w-auto h-10 px-5 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
                <i data-lucide="${myUploaded ? 'calendar-check' : 'upload'}" class="w-3.5 h-3.5 shrink-0"></i>
                <span>${myUploaded ? 'แก้ไขตารางเรียนของฉัน' : 'อัปโหลดตารางเรียนของฉัน'}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 4 KPI Stat Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-1">
            <div class="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>ส่งตารางเรียนแล้ว</span>
              <i data-lucide="users" class="w-4 h-4 text-primary"></i>
            </div>
            <p class="text-2xl font-extrabold text-foreground">${heat.total} <span class="text-xs font-medium text-muted-foreground">/ ${filteredUsers.length} คน</span></p>
            <p class="text-[11px] text-muted-foreground">${filteredUsers.length > 0 ? Math.round((heat.total / filteredUsers.length) * 100) : 0}% ของกลุ่มที่กรอง</p>
          </div>

          <div class="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-1">
            <div class="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>เวลาที่ว่างมากที่สุด</span>
              <i data-lucide="sparkles" class="w-4 h-4 text-emerald-500"></i>
            </div>
            <p class="text-base sm:text-lg font-extrabold text-emerald-600 dark:text-emerald-400 truncate">${bestSlot ? `${bestSlot.day.thFull} ${formatHourRange(bestSlot.hour)}` : 'รอข้อมูลตารางเรียน'}</p>
            <p class="text-[11px] text-muted-foreground">${bestSlot ? `ว่าง ${bestSlot.free.length}/${bestSlot.total} คน (${bestSlot.freePct}%)` : 'อัปโหลดตารางเพื่อเริ่มวิเคราะห์'}</p>
          </div>

          <div class="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-1">
            <div class="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>สาขาที่มีข้อมูล</span>
              <i data-lucide="graduation-cap" class="w-4 h-4 text-violet-500"></i>
            </div>
            <p class="text-2xl font-extrabold text-foreground">${activeMajorsCount} <span class="text-xs font-medium text-muted-foreground">/ ${FIXED_MAJORS.length} สาขา</span></p>
            <p class="text-[11px] text-muted-foreground">ใช้รหัสสาขามาตรฐานคงที่</p>
          </div>

          <div class="bg-card border border-border rounded-2xl p-4 shadow-2xs space-y-1">
            <div class="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>ชั้นปีที่มีข้อมูล</span>
              <i data-lucide="layers" class="w-4 h-4 text-amber-500"></i>
            </div>
            <p class="text-2xl font-extrabold text-foreground">${activeYearsCount} <span class="text-xs font-medium text-muted-foreground">ชั้นปี</span></p>
            <p class="text-[11px] text-muted-foreground">แยกกรองดูสถิติได้ทันที</p>
          </div>
        </div>

        <!-- Edge-to-Edge Balanced Filter & View Mode Toolbar -->
        <div class="bg-card border border-border rounded-2xl p-3 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div class="relative w-full lg:w-auto lg:flex-1 min-w-0">
            <i data-lucide="search" class="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input type="text" value="${esc(_searchQuery)}" oninput="setAvailabilitySearch(this.value)"
              placeholder="ค้นหาชื่อเล่น, ชื่อจริง หรือรหัสสมาชิก..."
              class="w-full h-10 pl-10 pr-4 rounded-full border border-border bg-background text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>

          <div class="grid grid-cols-2 lg:flex lg:items-center gap-2 w-full lg:w-auto shrink-0">
            <select onchange="setAvailabilityMajorFilter(this.value)"
              class="w-full lg:w-[170px] xl:w-[215px] h-10 px-3 rounded-full border border-border bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
              ${majorOptionsHtml}
            </select>
            <select onchange="setAvailabilityYearFilter(this.value)"
              class="w-full lg:w-[130px] xl:w-[140px] h-10 px-3 rounded-full border border-border bg-background text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
              ${yearOptionsHtml}
            </select>
          </div>

          <div class="grid grid-cols-3 bg-muted/60 p-1 rounded-full border border-border/80 w-full lg:w-auto lg:min-w-[290px] h-10 shrink-0 gap-0.5">
            <button type="button" onclick="setAvailabilityViewMode('HEATMAP')"
              class="h-full px-3 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${_viewMode === 'HEATMAP' ? 'bg-card text-primary shadow-2xs border border-primary/25' : 'text-muted-foreground hover:text-foreground'}">
              Heatmap
            </button>
            <button type="button" onclick="setAvailabilityViewMode('INDIVIDUAL')"
              class="h-full px-3 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${_viewMode === 'INDIVIDUAL' ? 'bg-card text-primary shadow-2xs border border-primary/25' : 'text-muted-foreground hover:text-foreground'}">
              ดูรายบุคคล
            </button>
            <button type="button" onclick="setAvailabilityViewMode('STATS')"
              class="h-full px-3 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${_viewMode === 'STATS' ? 'bg-card text-primary shadow-2xs border border-primary/25' : 'text-muted-foreground hover:text-foreground'}">
              สถิติสาขา/ชั้นปี
            </button>
          </div>
        </div>

        <!-- Active View Body -->
        ${bodyHtml}
      </div>
    `;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons({ nodes: [root] }); } catch (e) { window.lucide.createIcons(); }
    }
  }

  function renderHeatmapMatrixCardHtml(heat, interactiveForAdmin = true) {
    const bestKeySet = new Set(heat.bestSlots.map(s => `${s.dayKey}:${s.hour}`));
    const isBusyMode = _heatMetric === 'BUSY';
    const scaleGradient = isBusyMode
      ? 'linear-gradient(90deg, #a7f3d0 0%, #fde047 30%, #fb923c 60%, #e11d48 100%)'
      : 'linear-gradient(90deg, #e11d48 0%, #fb923c 30%, #fde047 55%, #6ee7b7 80%, #10b981 100%)';

    const subtitle = interactiveForAdmin
      ? `สีเข้มสดตามสัดส่วนจริง (${isBusyMode ? 'สีแดงเข้ม = ติดเรียนหนาแน่น' : 'สีเขียวสด = ว่างตรงกันมากที่สุด · สีแดง = ติดเรียนเยอะ'}) · แตะช่องเพื่อดูรายชื่อ`
      : `ภาพรวมเวลาว่างของสมาชิกทั้งหมด (${heat.total} คนที่ส่งข้อมูล · คิดสถิติ จ.–ศ. 08:00–20:00) · สีเขียว = ว่างมาก · สีแดง = ติดเรียนเยอะ`;

    return `
      <div class="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div class="w-full lg:w-auto lg:flex-1 min-w-0">
            <h3 class="text-sm sm:text-base font-extrabold text-foreground flex items-center gap-2">
              <i data-lucide="grid" class="w-4 h-4 text-emerald-500 shrink-0"></i>
              <span>Heatmap ตารางเรียน & เวลาว่างรายสัปดาห์ (07:00 – 22:00)</span>
            </h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">${subtitle}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5 w-full lg:w-auto lg:shrink-0">
            <div class="inline-flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
              <span>${isBusyMode ? '0% ว่าง' : '0%'}</span>
              <span class="w-24 sm:w-28 h-2.5 rounded-full border border-border/60 inline-block" style="background:${scaleGradient}"></span>
              <span>${isBusyMode ? '100% เรียน' : '100% ว่าง'}</span>
            </div>
            <div class="inline-flex bg-muted/70 p-0.5 rounded-full border border-border/80 h-8 gap-0.5">
              <button type="button" onclick="setAvailabilityHeatMetric('FREE')"
                class="h-full px-2.5 rounded-full text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${!isBusyMode ? 'bg-card text-emerald-600 dark:text-emerald-400 shadow-2xs border border-emerald-500/30' : 'text-muted-foreground hover:text-foreground'}">
                สีตามคนว่าง
              </button>
              <button type="button" onclick="setAvailabilityHeatMetric('BUSY')"
                class="h-full px-2.5 rounded-full text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${isBusyMode ? 'bg-card text-rose-600 dark:text-rose-400 shadow-2xs border border-rose-500/30' : 'text-muted-foreground hover:text-foreground'}">
                สีตามคนเรียน
              </button>
            </div>
          </div>
        </div>

        <div class="sched-table-wrap">
          <table class="sched-table min-w-[650px] text-center">
            <thead>
              <tr>
                <th class="sched-day-col w-[58px] text-[10px] font-bold text-muted-foreground text-center">วัน</th>
                ${HOURS.map(h => `<th class="text-[10px] font-mono font-bold text-muted-foreground leading-tight">${formatHourShort(h)}<div class="text-[8px] font-normal opacity-60 hidden xl:block">–${formatHourShort(h + 1)}</div></th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${DAYS.map(d => `
                <tr>
                  <td class="sched-day-col">
                    <div class="h-11 px-1.5 flex items-center justify-center gap-1.5 text-xs font-bold text-foreground whitespace-nowrap">
                      <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${d.color}"></span>
                      <span>${esc(d.thShort)}</span>
                    </div>
                  </td>
                  ${HOURS.map(h => {
                    const cell = heat.matrix[d.key][h];
                    const isSel = interactiveForAdmin && Boolean(_selectedCell && _selectedCell.dayKey === d.key && _selectedCell.hour === h);
                    const isBest = heat.total > 0 && bestKeySet.has(`${d.key}:${h}`);
                    const cls = getCellColorClasses(cell.freePct, heat.total > 0, isSel);
                    const styleVars = getHeatmapCellVars(cell.freePct, heat.total > 0);
                    const busyPct = heat.total > 0 ? (100 - cell.freePct) : 0;
                    const primaryNum = heat.total > 0 ? (isBusyMode ? `${cell.busy.length}/${cell.total}` : `${cell.free.length}/${cell.total}`) : '-';
                    const primaryPct = heat.total > 0 ? `${isBusyMode ? busyPct : cell.freePct}%` : '';
                    const clickAttr = interactiveForAdmin ? `onclick="selectAvailabilityCell('${d.key}', ${h})"` : '';
                    const cursorCls = interactiveForAdmin ? 'cursor-pointer' : 'cursor-default';
                    return `
                      <td>
                        <button type="button" ${clickAttr}
                          style="${styleVars}"
                          title="${esc(d.thFull)} ${formatHourRange(h)} · ว่าง ${cell.free.length}/${cell.total} คน (${cell.freePct}%) · ติดเรียน ${cell.busy.length} คน"
                          class="sched-grid-cell h-11 flex-col relative ${cursorCls} ${cls}">
                          ${isBest && !isBusyMode ? '<span class="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-white/90 shadow-2xs pointer-events-none"></span>' : ''}
                          <span class="text-[11px] font-extrabold leading-none">${primaryNum}</span>
                          <span class="text-[9px] font-semibold opacity-90 mt-0.5 leading-none">${primaryPct}</span>
                        </button>
                      </td>
                    `;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderHeatmapViewHtml(heat) {
    const bestHtml = heat.bestSlots.length > 0
      ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          ${heat.bestSlots.map((slot, i) => `
            <button type="button" onclick="selectAvailabilityCell('${slot.dayKey}', ${slot.hour})"
              class="text-left p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-2.5 ${_selectedCell && _selectedCell.dayKey === slot.dayKey && _selectedCell.hour === slot.hour ? 'bg-emerald-500/15 border-emerald-500/50 shadow-xs' : 'bg-muted/25 border-border hover:border-emerald-500/40'}">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">อันดับ ${i + 1}</span>
                  <span class="text-xs font-bold text-foreground truncate">${esc(slot.day.thFull)}</span>
                </div>
                <p class="text-xs font-mono font-semibold text-muted-foreground mt-1">${formatHourRange(slot.hour)}</p>
              </div>
              <div class="text-right shrink-0">
                <p class="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">${slot.freePct}%</p>
                <p class="text-[10px] text-muted-foreground">ว่าง ${slot.free.length}/${slot.total} คน</p>
              </div>
            </button>
          `).join('')}
        </div>
      `
      : `
        <div class="p-6 rounded-2xl bg-muted/25 border border-dashed border-border text-center space-y-2">
          <p class="text-sm font-bold text-foreground">ยังไม่มีสมาชิกในกลุ่มนี้ส่งตารางเรียน</p>
          <p class="text-xs text-muted-foreground">กดปุ่ม "อัปโหลดตารางเรียนของฉัน" ด้านบนเพื่ออัปโหลดภาพตารางเรียนหรือเลือกเวลาเรียนของคุณได้เลย</p>
        </div>
      `;

    const selData = (_selectedCell && heat.matrix[_selectedCell.dayKey])
      ? heat.matrix[_selectedCell.dayKey][_selectedCell.hour]
      : null;

    const inspectorHtml = selData && heat.total > 0
      ? `
        <div class="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/70">
            <div class="flex items-center gap-2.5">
              <span class="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <i data-lucide="clock" class="w-4 h-4"></i>
              </span>
              <div>
                <h3 class="text-sm font-bold text-foreground">วัน${esc(selData.day.thFull)} · ${formatHourRange(selData.hour)}</h3>
                <p class="text-[11px] text-muted-foreground">ว่าง ${selData.free.length} คน (${selData.freePct}%) · ติดเรียน ${selData.busy.length} คน</p>
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">ว่าง ${selData.free.length} คน</span>
              <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 whitespace-nowrap">ติดเรียน ${selData.busy.length} คน</span>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="space-y-2">
              <h4 class="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                <span>สมาชิกที่ว่าง (${selData.free.length} คน)</span>
              </h4>
              <div class="flex flex-wrap gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                ${selData.free.length === 0
                  ? '<p class="text-xs text-muted-foreground">ไม่มีสมาชิกว่างในช่วงเวลานี้</p>'
                  : selData.free.map(u => renderMemberMiniChip(u, 'free')).join('')}
              </div>
            </div>

            <div class="space-y-2">
              <h4 class="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
                <span>สมาชิกที่ติดเรียน (${selData.busy.length} คน)</span>
              </h4>
              <div class="flex flex-wrap gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                ${selData.busy.length === 0
                  ? '<p class="text-xs text-muted-foreground">ไม่มีใครติดเรียนในช่วงเวลานี้</p>'
                  : selData.busy.map(u => renderMemberMiniChip(u, 'busy')).join('')}
              </div>
            </div>
          </div>
        </div>
      `
      : '';

    return `
      <!-- Weekly Availability Heatmap Matrix (Primary Hero View) -->
      ${renderHeatmapMatrixCardHtml(heat, true)}

      <!-- Clicked Cell Detail Panel (Admin Only) -->
      ${inspectorHtml}

      <!-- Best Meeting Times -->
      <div class="space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-500"></i>
            <span>ช่วงเวลาที่สมาชิกว่างมากที่สุด</span>
          </h3>
          <span class="text-[11px] font-medium text-muted-foreground">คิดสถิติเฉพาะ จ.–ศ. · 08:00–20:00</span>
        </div>
        ${bestHtml}
      </div>
    `;
  }

  function renderMemberMiniChip(user, mode) {
    const mc = getUserMajorCode(user);
    const yc = getUserYearCode(user);
    const tag = [mc, yc ? `ปี ${yc}` : ''].filter(Boolean).join(' · ');
    const borderCls = mode === 'free'
      ? 'border-emerald-500/30 bg-emerald-500/8 hover:bg-emerald-500/15'
      : 'border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/15';
    return `
      <button type="button" onclick="inspectMemberSchedule('${esc(user.id)}')"
        class="h-8 px-3 rounded-full border ${borderCls} text-xs font-semibold text-foreground inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap">
        <span>${esc(user.nickname || user.firstName)}</span>
        ${tag ? `<span class="text-[10px] text-muted-foreground font-normal">(${esc(tag)})</span>` : ''}
      </button>
    `;
  }

  function renderIndividualViewHtml(filteredUsers) {
    const sorted = filteredUsers.slice().sort((a, b) => Number(hasUploadedSchedule(b)) - Number(hasUploadedSchedule(a)));
    if (!_selectedMemberId || !sorted.some(u => u.id === _selectedMemberId)) {
      _selectedMemberId = (sorted.find(hasUploadedSchedule) || sorted[0])?.id || null;
    }
    const activeUser = sorted.find(u => u.id === _selectedMemberId) || null;
    const activeUploaded = hasUploadedSchedule(activeUser);
    const activeMajorObj = activeUser ? getMajorObj(getUserMajorCode(activeUser)) : null;
    const activeYear = activeUser ? getUserYearCode(activeUser) : '';

    return `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- Left Roster Picker -->
        <div class="lg:col-span-4 bg-card border border-border rounded-2xl p-4 shadow-sm space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-bold text-foreground">รายชื่อสมาชิก (${sorted.length} คน)</h3>
            <span class="text-[11px] text-muted-foreground">ส่งแล้ว ${sorted.filter(hasUploadedSchedule).length} คน</span>
          </div>
          <div class="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
            ${sorted.length === 0
              ? '<p class="text-xs text-muted-foreground text-center py-8">ไม่พบสมาชิกตามเงื่อนไขที่เลือก</p>'
              : sorted.map(u => {
                  const hasSched = hasUploadedSchedule(u);
                  const isSel = u.id === _selectedMemberId;
                  const mc = getUserMajorCode(u);
                  const yc = getUserYearCode(u);
                  const hrs = hasSched ? countBusyHours(u.classSchedule.slots) : 0;
                  return `
                    <button type="button" onclick="inspectMemberSchedule('${esc(u.id)}')"
                      class="w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${isSel ? 'bg-primary/10 border-primary/40 shadow-2xs' : 'bg-muted/20 border-border/70 hover:bg-muted/50'}">
                      <div class="min-w-0">
                        <p class="text-xs font-bold text-foreground truncate">${esc(u.nickname || u.firstName)} <span class="font-normal text-muted-foreground">(${esc(u.firstName)})</span></p>
                        <p class="text-[10px] text-muted-foreground truncate mt-0.5">${mc ? esc(mc) : 'ยังไม่ระบุสาขา'}${yc ? ` · ปี ${esc(yc)}` : ''}</p>
                      </div>
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${hasSched ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}">
                        ${hasSched ? `${hrs} ชม.` : 'ยังไม่ส่ง'}
                      </span>
                    </button>
                  `;
                }).join('')}
          </div>
        </div>

        <!-- Right Individual Timetable -->
        <div class="lg:col-span-8 bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          ${activeUser ? `
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/70">
              <div class="min-w-0">
                <h3 class="text-base font-extrabold text-foreground">${esc(activeUser.nickname || activeUser.firstName)} <span class="text-sm font-normal text-muted-foreground">(${esc(activeUser.firstName)} ${esc(activeUser.lastName || '')})</span></h3>
                <div class="flex flex-wrap items-center gap-1.5 mt-1">
                  <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/12 text-primary border border-primary/25">${esc(activeMajorObj ? activeMajorObj.label : (activeUser.major || 'ยังไม่ระบุสาขา'))}</span>
                  ${activeYear ? `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-muted text-foreground border border-border">ปี ${esc(activeYear)}</span>` : ''}
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <span class="px-3 py-1 rounded-full text-xs font-bold ${activeUploaded ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}">
                  ${activeUploaded ? `มีเรียน ${countBusyHours(activeUser.classSchedule.slots)} ชม./สัปดาห์` : 'ยังไม่ได้อัปโหลดตารางเรียน'}
                </span>
                <button type="button" onclick="openScheduleUploadModal('${esc(activeUser.id)}')"
                  class="h-9 px-3.5 rounded-full gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition active:scale-95 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                  <i data-lucide="pencil" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>แก้ไขตารางเรียน</span>
                </button>
              </div>
            </div>

            ${activeUploaded ? `
              <div class="sched-table-wrap">
                <table class="sched-table min-w-[820px] text-center">
                  <thead>
                    <tr>
                      <th class="sched-day-col w-[66px] text-[10px] font-bold text-muted-foreground text-center">วัน</th>
                      ${HOURS.map(h => `<th class="text-[10px] font-mono font-bold text-muted-foreground leading-tight">${formatHourShort(h)}</th>`).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${DAYS.map(d => `
                      <tr>
                        <td class="sched-day-col">
                          <div class="h-10 px-1.5 flex items-center justify-center gap-1.5 text-xs font-bold text-foreground whitespace-nowrap">
                            <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${d.color}"></span>
                            <span>${esc(d.thShort)}</span>
                          </div>
                        </td>
                        ${HOURS.map(h => {
                          const busy = isUserBusyAt(activeUser, d.key, h);
                          return `
                            <td>
                              <div title="${esc(d.thFull)} ${formatHourRange(h)} · ${busy ? 'มีเรียน' : 'ว่าง'}"
                                class="sched-grid-cell h-10 text-[10px] font-bold ${busy ? 'bg-rose-500/24 text-rose-700 dark:text-rose-200' : 'bg-emerald-500/[0.06] text-emerald-700/65 dark:text-emerald-300/65'}">
                                ${busy ? 'เรียน' : 'ว่าง'}
                              </div>
                            </td>
                          `;
                        }).join('')}
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
              ${activeUser.classSchedule?.uploadedFile?.previewUrl ? `
                <div class="rounded-2xl border border-border/80 bg-muted/20 p-3 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <i data-lucide="file-image" class="w-4 h-4 text-primary shrink-0"></i>
                      <span>ไฟล์ตารางเรียนที่บันทึกในระบบหลังบ้าน${activeUser.classSchedule.uploadedFile.name ? ` · ${esc(activeUser.classSchedule.uploadedFile.name)}` : ''}</span>
                    </span>
                    <a href="${esc(activeUser.classSchedule.uploadedFile.previewUrl)}" target="_blank" rel="noopener noreferrer"
                      class="h-7 px-3 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold text-foreground inline-flex items-center gap-1 whitespace-nowrap">
                      <i data-lucide="external-link" class="w-3 h-3"></i>
                      <span>เปิดภาพขนาดเต็ม</span>
                    </a>
                  </div>
                  <div class="overflow-hidden rounded-xl border border-border/70 bg-background">
                    <img src="${esc(activeUser.classSchedule.uploadedFile.previewUrl)}" alt="Saved member timetable" class="w-full max-h-[260px] object-contain mx-auto" />
                  </div>
                </div>
              ` : ''}
            ` : `
              <div class="py-10 text-center space-y-3 rounded-2xl bg-muted/20 border border-dashed border-border">
                <div class="space-y-1">
                  <p class="text-sm font-bold text-foreground">${esc(activeUser.nickname || activeUser.firstName)} ยังไม่ได้อัปโหลดตารางเรียน</p>
                  <p class="text-xs text-muted-foreground">เมื่อสมาชิกอัปโหลดตารางเรียน หรือ Admin กรอกข้อมูลให้ ระบบจะแสดงผลที่นี่ทันที</p>
                </div>
                <button type="button" onclick="openScheduleUploadModal('${esc(activeUser.id)}')"
                  class="h-9 px-4 rounded-full gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                  <i data-lucide="plus-circle" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>อัปโหลด / กรอกตารางเรียนให้สมาชิกนี้</span>
                </button>
              </div>
            `}
          ` : '<p class="text-xs text-muted-foreground text-center py-12">เลือกสมาชิกจากรายการด้านซ้ายเพื่อดูตารางเรียน</p>'}
        </div>
      </div>
    `;
  }

  function renderStatsViewHtml(orgUsers, uploadedAll, majorCounts, yearCounts) {
    const totalUp = uploadedAll.length;
    return `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- Major Breakdown -->
        <div class="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2">
              <i data-lucide="graduation-cap" class="w-4 h-4 text-primary"></i>
              <span>สถิติแยกตามสาขา</span>
            </h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">คลิกที่สาขาใดก็ได้เพื่อกรองดูตารางเวลาว่างของสาขานั้นทันที</p>
          </div>
          <div class="space-y-2.5">
            ${FIXED_MAJORS.map(m => {
              const upCount = majorCounts[m.code] || 0;
              const orgMajorCount = orgUsers.filter(u => getUserMajorCode(u) === m.code).length;
              const pct = totalUp > 0 ? Math.round((upCount / totalUp) * 100) : 0;
              return `
                <button type="button" onclick="quickFilterByMajor('${esc(m.code)}')"
                  class="w-full text-left p-2.5 rounded-xl hover:bg-muted/40 transition cursor-pointer space-y-1.5 border border-transparent hover:border-border">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-foreground truncate flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${m.color}"></span>
                      <span class="truncate">${esc(m.label)}</span>
                    </span>
                    <span class="font-bold text-foreground whitespace-nowrap shrink-0">${upCount} <span class="text-muted-foreground font-normal text-[11px]">/ ${orgMajorCount} คน</span></span>
                  </div>
                  <div class="w-full h-2 rounded-full bg-muted overflow-hidden">
                    <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background-color:${m.color}"></div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Year Breakdown -->
        <div class="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
          <div>
            <h3 class="text-sm font-bold text-foreground flex items-center gap-2">
              <i data-lucide="layers" class="w-4 h-4 text-amber-500"></i>
              <span>สถิติแยกตามชั้นปี</span>
            </h3>
            <p class="text-[11px] text-muted-foreground mt-0.5">คลิกที่ชั้นปีเพื่อกรองดูตารางเวลาว่างของชั้นปีนั้นทันที</p>
          </div>
          <div class="space-y-2.5">
            ${FIXED_YEARS.map((y, idx) => {
              const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];
              const col = colors[idx % colors.length];
              const upCount = yearCounts[y.code] || 0;
              const orgYearCount = orgUsers.filter(u => getUserYearCode(u) === y.code).length;
              const pct = totalUp > 0 ? Math.round((upCount / totalUp) * 100) : 0;
              return `
                <button type="button" onclick="quickFilterByYear('${esc(y.code)}')"
                  class="w-full text-left p-2.5 rounded-xl hover:bg-muted/40 transition cursor-pointer space-y-1.5 border border-transparent hover:border-border">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-foreground flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${col}"></span>
                      <span>${esc(y.label)}</span>
                    </span>
                    <span class="font-bold text-foreground whitespace-nowrap shrink-0">${upCount} <span class="text-muted-foreground font-normal text-[11px]">/ ${orgYearCount} คน</span></span>
                  </div>
                  <div class="w-full h-2 rounded-full bg-muted overflow-hidden">
                    <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background-color:${col}"></div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // SCHEDULE UPLOAD & INTERACTIVE EDITOR MODAL
  // =========================================================================

  function ensureScheduleUploadModalDom() {
    let modal = document.getElementById('classScheduleUploadModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'classScheduleUploadModal';
    modal.className = 'fixed inset-0 z-[96] hidden items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4';
    modal.onclick = (e) => { if (e.target === modal) closeScheduleUploadModal(); };
    modal.innerHTML = `
      <div class="w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-card text-card-foreground border border-border rounded-[28px] p-5 sm:p-6 shadow-2xl space-y-5">
        <div class="flex items-center justify-between gap-3 pb-3 border-b border-border/70">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-10 h-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <i data-lucide="calendar-clock" class="w-5 h-5"></i>
            </span>
            <div class="min-w-0">
              <h3 id="schedModalTitle" class="text-base sm:text-lg font-extrabold text-foreground leading-tight">อัปโหลดตารางเรียนของฉัน</h3>
              <p class="text-[11px] text-muted-foreground mt-0.5">เลือกสาขาและชั้นปีมาตรฐาน จากนั้นอัปโหลดภาพตารางเรียน, ไฟล์ PDF, ไฟล์ .ics หรือแตะเลือกเวลาเรียนได้เลย</p>
            </div>
          </div>
          <button type="button" onclick="closeScheduleUploadModal()" aria-label="ปิดหน้าต่าง"
            class="w-8 h-8 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Step 1: Fixed Standardized Major & Year -->
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 rounded-2xl bg-muted/30 border border-border/70">
          <div class="sm:col-span-8 space-y-1">
            <label for="schedFormMajor" class="block text-xs font-bold text-foreground pl-1">สาขาวิชา *</label>
            <select id="schedFormMajor" required
              class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-xs sm:text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
              <option value="">-- กรุณาเลือกสาขาวิชา --</option>
              ${FIXED_MAJORS.map(m => `<option value="${esc(m.code)}">${esc(m.label)}</option>`).join('')}
            </select>
          </div>
          <div class="sm:col-span-4 space-y-1">
            <label for="schedFormYear" class="block text-xs font-bold text-foreground pl-1">ชั้นปี *</label>
            <select id="schedFormYear" required
              class="w-full h-10 px-3.5 rounded-full border border-border bg-background text-xs sm:text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
              <option value="">-- เลือกชั้นปี --</option>
              ${FIXED_YEARS.map(y => `<option value="${esc(y.code)}">${esc(y.label)}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Step 2: Upload Timetable Image / .ics / Paste Reg Text -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="p-3.5 rounded-2xl border border-dashed border-primary/40 bg-primary/[0.04] space-y-2.5 flex flex-col justify-between">
            <div class="space-y-1">
              <p class="text-xs font-bold text-foreground flex items-center gap-1.5">
                <i data-lucide="image" class="w-4 h-4 text-primary"></i>
                <span>อัปโหลดรูปตารางเรียน / ไฟล์ PDF / .ics</span>
              </p>
              <p class="text-[11px] text-muted-foreground">รองรับภาพแคปหน้าจอ KKU Reg (ทั้งรุ่นเก่า & รุ่นใหม่), ไฟล์ตารางเรียน PDF (.pdf) หรือไฟล์ปฏิทิน (.ics) ระบบจะสแกนช่องที่มีเรียนให้อัตโนมัติ</p>
            </div>
            <input id="schedUploadFileInput" type="file" accept="image/*,.pdf,.ics" class="hidden" onchange="handleScheduleFileUpload(this)" />
            <div class="flex items-center gap-2">
              <button type="button" onclick="document.getElementById('schedUploadFileInput')?.click()"
                class="flex-1 h-9 px-3.5 rounded-full bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:opacity-95 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
                <i data-lucide="scan-line" class="w-3.5 h-3.5"></i>
                <span>เลือกไฟล์เพื่อสแกน</span>
              </button>
              <button type="button" onclick="clearDraftScheduleSlots()"
                class="h-9 px-3 rounded-full border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition whitespace-nowrap cursor-pointer">
                ล้างตาราง
              </button>
            </div>
            <p id="schedParseStatusText" class="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hidden"></p>
          </div>

          <div class="p-3.5 rounded-2xl border border-border bg-muted/20 space-y-2 flex flex-col justify-between">
            <div class="space-y-1">
              <p class="text-xs font-bold text-foreground flex items-center gap-1.5">
                <i data-lucide="clipboard-paste" class="w-4 h-4 text-primary"></i>
                <span>หรือวางข้อความเวลาเรียน (เช่น จ. 09:00-12:00)</span>
              </p>
              <textarea id="schedPasteTextInput" rows="2" placeholder="ตัวอย่าง: จ. 09:00-12:00, พ. 13:00-16:00, Thu 10:30-12:00"
                class="w-full p-2.5 rounded-xl border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"></textarea>
            </div>
            <button type="button" onclick="parsePastedScheduleText()"
              class="w-full h-9 px-3.5 rounded-full border border-border bg-card hover:bg-muted text-foreground text-xs font-bold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
              <i data-lucide="wand-2" class="w-3.5 h-3.5 text-primary"></i>
              <span>อ่านเวลาเรียนจากข้อความ</span>
            </button>
          </div>
        </div>

        <!-- Uploaded File Preview (shown after image/PDF upload so user can verify 100%) -->
        <div id="schedUploadedPreviewWrap" class="hidden rounded-2xl border border-border bg-muted/20 p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-foreground flex items-center gap-1.5">
              <i data-lucide="eye" class="w-3.5 h-3.5 text-primary"></i>
              <span>ภาพตารางเรียนที่อัปโหลด (เทียบกับตารางด้านล่าง)</span>
            </span>
            <button type="button" onclick="document.getElementById('schedUploadedPreviewImgWrap')?.classList.toggle('hidden')"
              class="h-7 px-3 rounded-full border border-border bg-card hover:bg-muted text-[11px] font-semibold text-muted-foreground hover:text-foreground transition cursor-pointer whitespace-nowrap">
              ซ่อน / แสดงภาพ
            </button>
          </div>
          <div id="schedUploadedPreviewImgWrap" class="overflow-hidden rounded-xl border border-border/70 bg-background">
            <img id="schedUploadedPreviewImg" src="" alt="Uploaded timetable preview" class="w-full max-h-[260px] object-contain mx-auto" />
          </div>
        </div>

        <!-- Step 3: Interactive Verification & Paint Grid -->
        <div class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 class="text-xs font-bold text-foreground">ตรวจสอบ / แตะเลือกช่องที่มีเรียน (สีแดง = มีเรียน · สีเขียว = ว่าง)</h4>
              <p class="text-[11px] text-muted-foreground">สามารถคลิกหรือลากผ่านช่องเวลาเพื่อปรับแก้ให้ตรง 100% ก่อนกดบันทึก</p>
            </div>
            <span id="schedDraftBusyCountBadge" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 whitespace-nowrap">มีเรียน 0 ชม./สัปดาห์</span>
          </div>
          <div id="schedInteractiveGridWrap" class="overflow-x-auto pb-1 select-none"></div>
        </div>

        <div class="pt-3 border-t border-border/70 flex items-center justify-end gap-2">
          <button type="button" onclick="closeScheduleUploadModal()"
            class="h-10 px-4 rounded-full border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition cursor-pointer">
            ยกเลิก
          </button>
          <button type="button" id="btnSaveMySchedule" onclick="saveMyClassSchedule()"
            class="h-10 px-5 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <i data-lucide="check" class="w-4 h-4"></i>
            <span>บันทึกตารางเรียน</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    window.addEventListener('pointerup', () => { _isPainting = false; });
    return modal;
  }

  function renderDraftInteractiveGrid() {
    const wrap = document.getElementById('schedInteractiveGridWrap');
    if (!wrap) return;

    const busyCount = countBusyHours(_draftSlots);
    const badge = document.getElementById('schedDraftBusyCountBadge');
    if (badge) badge.textContent = `มีเรียน ${busyCount} ชม./สัปดาห์`;

    wrap.innerHTML = `
      <div class="sched-table-wrap">
        <table class="sched-table min-w-[820px] text-center">
          <thead>
            <tr>
              <th class="sched-day-col w-[64px] text-[10px] font-bold text-muted-foreground text-center">วัน</th>
              ${HOURS.map(h => `<th class="text-[10px] font-mono font-bold text-muted-foreground leading-tight">${formatHourShort(h)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${DAYS.map(d => `
              <tr>
                <td class="sched-day-col">
                  <div class="h-10 px-1.5 flex items-center justify-center gap-1.5 text-xs font-bold text-foreground whitespace-nowrap">
                    <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${d.color}"></span>
                    <span>${esc(d.thShort)}</span>
                  </div>
                </td>
                ${HOURS.map(h => {
                  const busy = _draftSlots[d.key].includes(h);
                  return `
                    <td>
                      <button type="button"
                        data-sched-day="${d.key}" data-sched-hour="${h}"
                        onpointerdown="startPaintDraftSlot('${d.key}', ${h})"
                        onpointerenter="continuePaintDraftSlot('${d.key}', ${h})"
                        class="sched-grid-cell h-10 text-[10px] font-bold transition cursor-pointer touch-none ${busy ? 'bg-rose-500/26 hover:bg-rose-500/34 text-rose-700 dark:text-rose-200' : 'bg-emerald-500/[0.06] hover:bg-emerald-500/18 text-emerald-700/70 dark:text-emerald-300/70'}">
                        ${busy ? 'เรียน' : 'ว่าง'}
                      </button>
                    </td>
                  `;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function applyDraftSlotVisual(dayKey, hour, isBusy) {
    const arr = _draftSlots[dayKey];
    const idx = arr.indexOf(hour);
    if (isBusy && idx === -1) arr.push(hour);
    if (!isBusy && idx !== -1) arr.splice(idx, 1);
    arr.sort((a, b) => a - b);

    const btn = document.querySelector(`button[data-sched-day="${dayKey}"][data-sched-hour="${hour}"]`);
    if (btn) {
      btn.textContent = isBusy ? 'เรียน' : 'ว่าง';
      btn.className = `sched-grid-cell h-10 text-[10px] font-bold transition cursor-pointer touch-none ${isBusy ? 'bg-rose-500/26 hover:bg-rose-500/34 text-rose-700 dark:text-rose-200' : 'bg-emerald-500/[0.06] hover:bg-emerald-500/18 text-emerald-700/70 dark:text-emerald-300/70'}`;
    }
    const badge = document.getElementById('schedDraftBusyCountBadge');
    if (badge) badge.textContent = `มีเรียน ${countBusyHours(_draftSlots)} ชม./สัปดาห์`;
  }

  function startPaintDraftSlot(dayKey, hour) {
    const currentlyBusy = _draftSlots[dayKey].includes(hour);
    _isPainting = true;
    _paintTargetState = !currentlyBusy;
    applyDraftSlotVisual(dayKey, hour, _paintTargetState);
  }

  function continuePaintDraftSlot(dayKey, hour) {
    if (!_isPainting) return;
    applyDraftSlotVisual(dayKey, hour, _paintTargetState);
  }

  function clearDraftScheduleSlots() {
    _draftSlots = createEmptySlots();
    _draftSource = 'MANUAL';
    _draftUploadedFile = null;
    const previewWrap = document.getElementById('schedUploadedPreviewWrap');
    if (previewWrap) previewWrap.classList.add('hidden');
    const previewImg = document.getElementById('schedUploadedPreviewImg');
    if (previewImg) previewImg.removeAttribute('src');
    renderDraftInteractiveGrid();
  }

  async function handleScheduleFileUpload(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const statusEl = document.getElementById('schedParseStatusText');
    const previewWrap = document.getElementById('schedUploadedPreviewWrap');
    const previewImg = document.getElementById('schedUploadedPreviewImg');
    const previewImgWrap = document.getElementById('schedUploadedPreviewImgWrap');
    const setStatus = (msg, isWarn = false) => {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.className = isWarn
        ? 'text-[11px] font-medium text-amber-600 dark:text-amber-400'
        : 'text-[11px] font-medium text-emerald-600 dark:text-emerald-400';
      statusEl.classList.remove('hidden');
    };
    const showPreview = (url, expanded = false) => {
      if (!previewWrap || !previewImg) return;
      if (url) {
        previewImg.src = url;
        previewWrap.classList.remove('hidden');
        if (previewImgWrap) previewImgWrap.classList.toggle('hidden', !expanded);
      } else {
        previewWrap.classList.add('hidden');
      }
    };
    setStatus('กำลังวิเคราะห์ตารางเรียน...', false);
    try {
      const lowerName = (file.name || '').toLowerCase();
      const isIcs = lowerName.endsWith('.ics') || file.type === 'text/calendar';
      const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
      const isImg = (file.type && file.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(lowerName);

      if (isIcs) {
        const text = await file.text();
        const res = parseScheduleIcs(text);
        _draftSlots = cloneSlots(res.slots);
        _draftSource = 'ICS';
        _draftUploadedFile = null;
        showPreview('');
        renderDraftInteractiveGrid();
        if (res.count > 0) {
          setStatus(`อ่านไฟล์ .ics สำเร็จ · พบเวลาเรียน ${res.count} ชม./สัปดาห์ (ตรวจสอบและปรับแก้ด้านล่างได้)`, false);
          if (typeof window.showToast === 'function') window.showToast(`อ่านตารางเรียนจากไฟล์ .ics พบ ${res.count} ชม./สัปดาห์`, 'success');
        } else {
          setStatus('ไม่พบคาบเรียนในไฟล์ .ics นี้ — สามารถแตะเลือกช่องเวลาด้านล่างได้ทันที', true);
          if (typeof window.showToast === 'function') window.showToast('ไม่พบคาบเรียนในไฟล์ .ics สามารถแตะเลือกช่องเวลาด้านล่างได้', 'warning');
        }
      } else if (isPdf) {
        const res = await parseSchedulePdfFile(file);
        _draftSlots = cloneSlots(res.slots);
        _draftSource = 'PDF';
        _draftUploadedFile = res.previewUrl
          ? { name: file.name || 'schedule.pdf', mime: 'application/pdf', localDataUrl: res.previewUrl, previewUrl: res.previewUrl, uploadedAt: Date.now(), isNew: true }
          : null;
        showPreview(res.previewUrl || '', res.count === 0);
        renderDraftInteractiveGrid();
        if (res.count > 0) {
          setStatus(`สแกนไฟล์ PDF สำเร็จ (${res.formatLabel || 'KKU PDF'}) · พบเวลาเรียน ${res.count} ชม./สัปดาห์`, false);
          if (typeof window.showToast === 'function') window.showToast(`อ่านตารางเรียน PDF สำเร็จ พบ ${res.count} ชม./สัปดาห์`, 'success');
        } else {
          setStatus('ยังไม่พบช่องเรียนจากไฟล์ PDF นี้โดยอัตโนมัติ — ดูภาพตัวอย่างด้านล่างแล้วแตะเลือกช่องเวลาได้ทันที', true);
          if (typeof window.showToast === 'function') window.showToast('ไม่พบช่องเรียนอัตโนมัติจาก PDF สามารถดูภาพตัวอย่างและแตะเลือกเวลาด้านล่างได้', 'warning');
        }
      } else if (isImg) {
        const res = await parseScheduleImageFile(file);
        _draftSlots = cloneSlots(res.slots);
        _draftSource = res.format || 'IMAGE';
        _draftUploadedFile = res.previewUrl
          ? { name: file.name || 'schedule.jpg', mime: file.type || 'image/jpeg', localDataUrl: res.previewUrl, previewUrl: res.previewUrl, uploadedAt: Date.now(), isNew: true }
          : null;
        showPreview(res.previewUrl || '', res.count === 0);
        renderDraftInteractiveGrid();
        if (res.count > 0) {
          setStatus(`สแกนภาพสำเร็จ (${res.formatLabel || 'ตารางเรียน'}) · พบเวลาเรียน ${res.count} ชม./สัปดาห์ (แตะช่องเพื่อปรับแก้ได้)`, false);
          if (typeof window.showToast === 'function') window.showToast(`สแกนตารางเรียน (${res.formatLabel || 'ภาพ'}) พบ ${res.count} ชม./สัปดาห์`, 'success');
        } else {
          setStatus('ยังไม่พบช่องเรียนจากภาพนี้โดยอัตโนมัติ (แนะนำอัปโหลดไฟล์ PDF ตารางเรียนจาก KKU Reg หรือภาพแคปแนวนอน) — ดูภาพด้านล่างแล้วแตะเลือกช่องเวลาได้เลย', true);
          if (typeof window.showToast === 'function') window.showToast('ระบบยังไม่พบช่องเรียนอัตโนมัติจากภาพนี้ แนะนำใช้ไฟล์ PDF ตารางเรียน หรือแตะเลือกช่องเวลาด้านล่าง', 'warning');
        }
      } else {
        setStatus('รองรับไฟล์รูปภาพ (.png, .jpg), ไฟล์ PDF (.pdf) หรือไฟล์ปฏิทิน (.ics)', true);
        if (typeof window.showToast === 'function') window.showToast('รองรับไฟล์รูปภาพ (.png, .jpg), ไฟล์ PDF (.pdf) หรือไฟล์ปฏิทิน (.ics)', 'warning');
      }
    } catch (err) {
      console.error('Schedule parse error:', err);
      setStatus('ไม่สามารถอ่านไฟล์ได้ กรุณาแตะเลือกช่องเวลาด้านล่างด้วยตนเอง', true);
      if (typeof window.showToast === 'function') window.showToast('อ่านไฟล์ตารางเรียนไม่สำเร็จ สามารถแตะเลือกช่องเวลาด้านล่างได้ทันที', 'warning');
    } finally {
      inputEl.value = '';
    }
  }

  function parsePastedScheduleText() {
    const ta = document.getElementById('schedPasteTextInput');
    const raw = ta ? ta.value : '';
    if (!raw.trim()) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาวางข้อความเวลาเรียนก่อนกดอ่าน', 'warning');
      return;
    }
    const res = parseScheduleText(raw);
    if (res.count === 0) {
      if (typeof window.showToast === 'function') window.showToast('ไม่พบรูปแบบวันและเวลา เช่น "จ. 09:00-12:00" หรือ "Mon 13:00-16:00"', 'warning');
      return;
    }
    // Merge into draft slots
    DAYS.forEach(d => {
      res.slots[d.key].forEach(h => {
        if (!_draftSlots[d.key].includes(h)) _draftSlots[d.key].push(h);
      });
      _draftSlots[d.key].sort((a, b) => a - b);
    });
    _draftSource = 'TEXT';
    renderDraftInteractiveGrid();
    const statusEl = document.getElementById('schedParseStatusText');
    if (statusEl) {
      statusEl.textContent = `อ่านจากข้อความสำเร็จ · เพิ่มเวลาเรียน ${res.count} ชม./สัปดาห์`;
      statusEl.classList.remove('hidden');
    }
    if (typeof window.showToast === 'function') window.showToast(`อ่านเวลาเรียนจากข้อความสำเร็จ (${res.count} ชม./สัปดาห์)`, 'success');
  }

  function openScheduleUploadModal(requestedTargetUserId = null) {
    const modal = ensureScheduleUploadModalDom();
    const myUid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const canEditOthers = isCurrentSessionAdmin();
    const targetUid = (canEditOthers && requestedTargetUserId) ? String(requestedTargetUserId) : myUid;
    _editingTargetUserId = targetUid;

    const orgUsers = getOrgUsers();
    const targetUser = orgUsers.find(u => u && u.id === targetUid) || (window.appState?.users || []).find(u => u && u.id === targetUid);

    const titleEl = document.getElementById('schedModalTitle');
    if (titleEl) {
      if (canEditOthers && targetUser && targetUid !== myUid) {
        const dName = targetUser.nickname || targetUser.firstName || targetUid;
        titleEl.textContent = `แก้ไขตารางเรียน · ${dName}`;
      } else {
        titleEl.textContent = 'อัปโหลดตารางเรียนของฉัน';
      }
    }

    const majorEl = document.getElementById('schedFormMajor');
    const yearEl = document.getElementById('schedFormYear');
    const statusEl = document.getElementById('schedParseStatusText');
    const pasteEl = document.getElementById('schedPasteTextInput');

    if (majorEl) majorEl.value = targetUser ? getUserMajorCode(targetUser) : '';
    if (yearEl) yearEl.value = targetUser ? getUserYearCode(targetUser) : '';
    if (statusEl) { statusEl.textContent = ''; statusEl.classList.add('hidden'); }
    if (pasteEl) pasteEl.value = '';

    const savedFile = targetUser?.classSchedule?.uploadedFile;
    const previewWrap = document.getElementById('schedUploadedPreviewWrap');
    const previewImg = document.getElementById('schedUploadedPreviewImg');
    const previewImgWrap = document.getElementById('schedUploadedPreviewImgWrap');
    if (savedFile && savedFile.previewUrl && previewWrap && previewImg) {
      _draftUploadedFile = { ...savedFile, isNew: false };
      previewImg.src = savedFile.previewUrl;
      previewWrap.classList.remove('hidden');
      if (previewImgWrap) previewImgWrap.classList.add('hidden');
    } else {
      _draftUploadedFile = null;
      if (previewWrap) previewWrap.classList.add('hidden');
      if (previewImg) previewImg.removeAttribute('src');
    }

    _draftSlots = hasUploadedSchedule(targetUser) ? cloneSlots(targetUser.classSchedule.slots) : createEmptySlots();
    _draftSource = targetUser?.classSchedule?.source || 'MANUAL';
    renderDraftInteractiveGrid();

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons({ nodes: [modal] }); } catch (e) { window.lucide.createIcons(); }
    }
  }

  function closeScheduleUploadModal() {
    const modal = document.getElementById('classScheduleUploadModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  async function saveMyClassSchedule() {
    const myUid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const canEditOthers = isCurrentSessionAdmin();
    const targetUid = (canEditOthers && _editingTargetUserId) ? _editingTargetUserId : myUid;
    if (!targetUid) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเข้าสู่ระบบก่อนบันทึกตารางเรียน', 'warning');
      return;
    }

    const majorCode = (document.getElementById('schedFormMajor')?.value || '').trim();
    const yearCode = (document.getElementById('schedFormYear')?.value || '').trim();
    if (!majorCode || !yearCode) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกสาขาวิชาและชั้นปีมาตรฐานให้ครบถ้วน', 'warning');
      return;
    }

    const btn = document.getElementById('btnSaveMySchedule');
    const btnLabelEl = btn ? btn.querySelector('span') : null;
    if (btn) btn.disabled = true;
    if (btnLabelEl) btnLabelEl.textContent = 'กำลังบันทึก...';

    try {
      // Upload schedule image/PDF render to Supabase Storage backend ('comsan-media/schedules/')
      let savedFileMeta = null;
      if (_draftUploadedFile && _draftUploadedFile.previewUrl) {
        let finalPreviewUrl = _draftUploadedFile.previewUrl;
        if (_draftUploadedFile.isNew && _draftUploadedFile.localDataUrl && window.ComsanStorage && typeof window.ComsanStorage.uploadDataUrl === 'function') {
          const activeOrgId = (window.OrgManager && typeof window.OrgManager.getActiveOrgId === 'function')
            ? window.OrgManager.getActiveOrgId()
            : 'org_comsan';
          const uploadedUrl = await window.ComsanStorage.uploadDataUrl(
            _draftUploadedFile.localDataUrl,
            'schedules',
            `${activeOrgId}_${targetUid}`
          );
          if (uploadedUrl && /^https?:\/\//i.test(uploadedUrl)) {
            finalPreviewUrl = uploadedUrl;
          }
        }
        // Only persist remote CDN URLs (never bloat Postgres JSON with raw large base64 dataUrls)
        if (finalPreviewUrl && (/^https?:\/\//i.test(finalPreviewUrl) || finalPreviewUrl.length <= 28000)) {
          savedFileMeta = {
            name: _draftUploadedFile.name || 'schedule.jpg',
            mime: _draftUploadedFile.mime || 'image/jpeg',
            previewUrl: finalPreviewUrl,
            uploadedAt: _draftUploadedFile.uploadedAt || Date.now()
          };
        }
      }

      const majorObj = FIXED_MAJORS.find(m => m.code === majorCode);
      const schedulePayload = {
        userId: targetUid,
        majorCode,
        major: majorObj ? majorObj.label : majorCode,
        year: yearCode,
        slots: cloneSlots(_draftSlots),
        source: _draftSource,
        uploadedFile: savedFileMeta,
        clearUploadedFile: !_draftUploadedFile,
        updatedBy: myUid || targetUid,
        updatedAt: Date.now()
      };

      const dispatch = () => new Promise((resolve) => {
        if (window.socket && typeof window.socket.emit === 'function') {
          window.socket.emit('user:saveClassSchedule', schedulePayload, (res) => resolve(res || { ok: true }));
        } else if (window.ActionReducer && typeof window.ActionReducer.applyAction === 'function') {
          const { state: nextState, result } = window.ActionReducer.applyAction(window.appState || {}, 'user:saveClassSchedule', schedulePayload);
          if (nextState) {
            window.appState = nextState;
            if (typeof window.saveLocalState === 'function') window.saveLocalState();
          }
          resolve(result || { ok: true });
        } else {
          resolve({ ok: false, message: 'ไม่สามารถบันทึกข้อมูลได้' });
        }
      });

      const res = await dispatch();
      if (res && res.ok) {
        if (typeof window.saveAccountsRegistryDirect === 'function') {
          await window.saveAccountsRegistryDirect(window.appState, res.user);
        }
        closeScheduleUploadModal();
        renderAllAvailabilityViews();
        if (typeof window.showToast === 'function') {
          window.showToast(`บันทึกตารางเรียนสำเร็จ (${majorObj ? majorObj.short : majorCode} ปี ${yearCode} · เรียน ${countBusyHours(schedulePayload.slots)} ชม./สัปดาห์)`, 'success');
        }
      } else {
        if (typeof window.showToast === 'function') window.showToast(res?.message || 'ไม่สามารถบันทึกตารางเรียนได้', 'error');
      }
    } finally {
      if (btn) btn.disabled = false;
      if (btnLabelEl) btnLabelEl.textContent = 'บันทึกตารางเรียน';
    }
  }

  // =========================================================================
  // INTERACTIVE FILTER & NAVIGATION HANDLERS
  // =========================================================================

  function renderAllAvailabilityViews() {
    if (isCurrentSessionAdmin() && window.activeAdminTab === 'AVAILABILITY') {
      renderAvailabilityInto('aTab_AVAILABILITY', true);
    } else if (window.currentRole !== 'ADMIN' && window.activeUserToolSubTab === 'AVAILABILITY') {
      renderAvailabilityInto('uToolSec_AVAILABILITY', false);
    }
  }

  function renderAdminAvailabilitySection() {
    if (!isCurrentSessionAdmin()) return;
    renderAvailabilityInto('aTab_AVAILABILITY', true);
  }

  function renderUserAvailabilitySection() {
    renderAvailabilityInto('uToolSec_AVAILABILITY', false);
  }

  function setAvailabilityViewMode(mode) {
    if (!isCurrentSessionAdmin()) {
      _viewMode = 'HEATMAP';
    } else {
      _viewMode = mode || 'HEATMAP';
    }
    renderAllAvailabilityViews();
  }

  function setAvailabilityHeatMetric(metric) {
    _heatMetric = metric === 'BUSY' ? 'BUSY' : 'FREE';
    renderAllAvailabilityViews();
  }

  function setAvailabilityMajorFilter(code) {
    _filterMajor = code || 'ALL';
    _selectedCell = null;
    renderAllAvailabilityViews();
  }

  function setAvailabilityYearFilter(code) {
    _filterYear = code || 'ALL';
    _selectedCell = null;
    renderAllAvailabilityViews();
  }

  function setAvailabilitySearch(q) {
    _searchQuery = String(q || '');
    renderAllAvailabilityViews();
  }

  function selectAvailabilityCell(dayKey, hour) {
    if (!isCurrentSessionAdmin()) return;
    _selectedCell = { dayKey, hour: Number(hour) };
    renderAllAvailabilityViews();
  }

  function inspectMemberSchedule(userId) {
    if (!isCurrentSessionAdmin()) return;
    _selectedMemberId = userId;
    _viewMode = 'INDIVIDUAL';
    renderAllAvailabilityViews();
  }

  function quickFilterByMajor(code) {
    _filterMajor = code || 'ALL';
    _viewMode = 'HEATMAP';
    _selectedCell = null;
    renderAllAvailabilityViews();
  }

  function quickFilterByYear(code) {
    _filterYear = code || 'ALL';
    _viewMode = 'HEATMAP';
    _selectedCell = null;
    renderAllAvailabilityViews();
  }

  // Expose Globals
  window.COMSAN_FIXED_MAJORS = FIXED_MAJORS;
  window.COMSAN_FIXED_YEARS = FIXED_YEARS;
  window.renderAdminAvailabilitySection = renderAdminAvailabilitySection;
  window.renderUserAvailabilitySection = renderUserAvailabilitySection;
  window.openScheduleUploadModal = openScheduleUploadModal;
  window.closeScheduleUploadModal = closeScheduleUploadModal;
  window.handleScheduleFileUpload = handleScheduleFileUpload;
  window.parsePastedScheduleText = parsePastedScheduleText;
  window.clearDraftScheduleSlots = clearDraftScheduleSlots;
  window.startPaintDraftSlot = startPaintDraftSlot;
  window.continuePaintDraftSlot = continuePaintDraftSlot;
  window.saveMyClassSchedule = saveMyClassSchedule;
  window.setAvailabilityViewMode = setAvailabilityViewMode;
  window.setAvailabilityHeatMetric = setAvailabilityHeatMetric;
  window.setAvailabilityMajorFilter = setAvailabilityMajorFilter;
  window.setAvailabilityYearFilter = setAvailabilityYearFilter;
  window.setAvailabilitySearch = setAvailabilitySearch;
  window.selectAvailabilityCell = selectAvailabilityCell;
  window.inspectMemberSchedule = inspectMemberSchedule;
  window.quickFilterByMajor = quickFilterByMajor;
  window.quickFilterByYear = quickFilterByYear;
})();
