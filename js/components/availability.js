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
    { code: 'IT', label: 'เทคโนโลยีสารสนเทศ (IT)', short: 'IT', color: '#10b981' },
    { code: 'ITII', label: 'เทคโนโลยีสารสนเทศและนวัตกรรมอัจฉริยะ (ITII)', short: 'ITII', color: '#14b8a6' },
    { code: 'AI', label: 'ปัญญาประดิษฐ์ ภาคปกติ (AI)', short: 'AI', color: '#8b5cf6' },
    { code: 'AI-VIP', label: 'ปัญญาประดิษฐ์ ภาคพิเศษ (AI-VIP)', short: 'AI-VIP', color: '#7c3aed' },
    { code: 'CY', label: 'ความมั่นคงปลอดภัยไซเบอร์ ภาคปกติ (CY)', short: 'CY', color: '#f43f5e' },
    { code: 'CY-VIP', label: 'ความมั่นคงปลอดภัยไซเบอร์ ภาคพิเศษ (CY-VIP)', short: 'CY-VIP', color: '#e11d48' },
    { code: 'GIS', label: 'ภูมิสารสนเทศศาสตร์ ภาคปกติ (GIS)', short: 'GIS', color: '#f59e0b' },
    { code: 'GIS-VIP', label: 'ภูมิสารสนเทศศาสตร์ ภาคพิเศษ (GIS-VIP)', short: 'GIS-VIP', color: '#d97706' },
    { code: 'DS', label: 'วิทยาการข้อมูล (DS)', short: 'DS', color: '#06b6d4' }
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

  const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]; // 08:00..20:00

  // Local UI state
  let _viewMode = 'HEATMAP'; // 'HEATMAP' | 'INDIVIDUAL' | 'STATS'
  let _filterMajor = 'ALL';
  let _filterYear = 'ALL';
  let _searchQuery = '';
  let _selectedCell = null; // { dayKey, hour }
  let _selectedMemberId = null;

  // Draft editor state (inside upload/edit modal)
  let _draftSlots = createEmptySlots();
  let _draftSource = 'MANUAL';
  let _isPainting = false;
  let _paintTargetState = true;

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
    if (upper.includes('ITII') || s.includes('นวัตกรรม')) return 'ITII';
    if (upper.includes('CY') || s.includes('ไซเบอร์')) return isVip ? 'CY-VIP' : 'CY';
    if (upper.includes('GIS') || s.includes('ภูมิสารสนเทศ')) return isVip ? 'GIS-VIP' : 'GIS';
    if (upper.includes('AI') || s.includes('ปัญญาประดิษฐ์')) return isVip ? 'AI-VIP' : 'AI';
    if (upper.includes('CS') || s.includes('วิทยาการคอม')) return isVip ? 'CS-VIP' : 'CS';
    if (upper.includes('IT') || s.includes('เทคโนโลยีสารสนเทศ')) return 'IT';
    if (upper.includes('DS') || s.includes('วิทยาการข้อมูล')) return 'DS';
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
  // SMART PARSERS (1. Timetable Image Grid Detector, 2. .ICS, 3. Reg Text)
  // =========================================================================

  /**
   * Visual Timetable Screenshot Analyzer (Canvas Pixel Grid Detector)
   * Works on KKU Reg (reg.kku.ac.th), Google Calendar, and standard weekly timetable screenshots
   * in BOTH Light and Dark themes! Automatically detects colored class blocks across Mon-Fri/Sun x 08:00-20:00.
   */
  function parseScheduleImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          try {
            const maxW = 1100;
            const scale = img.naturalWidth > maxW ? (maxW / img.naturalWidth) : 1;
            const w = Math.max(120, Math.round(img.naturalWidth * scale));
            const h = Math.max(80, Math.round(img.naturalHeight * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h).data;

            const px = (x, y) => {
              const idx = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
              return [imgData[idx], imgData[idx + 1], imgData[idx + 2]];
            };

            const satOf = (r, g, b) => {
              const mx = Math.max(r, g, b);
              const mn = Math.min(r, g, b);
              return mx === 0 ? 0 : (mx - mn) / mx;
            };

            // 1. Estimate dominant neutral background color (from low-saturation pixels across the interior)
            const bgSamplesR = [];
            const bgSamplesG = [];
            const bgSamplesB = [];
            for (let y = Math.floor(h * 0.12); y < Math.floor(h * 0.92); y += 6) {
              for (let x = Math.floor(w * 0.12); x < Math.floor(w * 0.96); x += 8) {
                const [r, g, b] = px(x, y);
                if (satOf(r, g, b) < 0.10) {
                  bgSamplesR.push(r);
                  bgSamplesG.push(g);
                  bgSamplesB.push(b);
                }
              }
            }
            const median = (arr, def) => {
              if (!arr.length) return def;
              const s = arr.slice().sort((a, b) => a - b);
              return s[Math.floor(s.length / 2)];
            };
            const bgR = median(bgSamplesR, 250);
            const bgG = median(bgSamplesG, 250);
            const bgB = median(bgSamplesB, 250);

            // 2. Auto-detect table grid bounds (skip left day-header column ~9-12% and top time-header row ~10-16%)
            let xStart = Math.floor(w * 0.09);
            let xEnd = Math.floor(w * 0.985);
            let yStart = Math.floor(h * 0.13);
            let yEnd = Math.floor(h * 0.97);

            // Refine bounding box using gridlines or colored block extents
            const rowActivity = new Array(h).fill(0);
            const colActivity = new Array(w).fill(0);
            for (let y = Math.floor(h * 0.05); y < Math.floor(h * 0.98); y += 2) {
              for (let x = Math.floor(w * 0.05); x < Math.floor(w * 0.98); x += 2) {
                const [r, g, b] = px(x, y);
                const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
                const sat = satOf(r, g, b);
                if (dist > 32 || sat > 0.14) {
                  rowActivity[y]++;
                  colActivity[x]++;
                }
              }
            }

            // Detect top header bar vs grid body (KKU Reg header row sits at ~8-15% height)
            let firstActiveY = yStart;
            for (let y = Math.floor(h * 0.05); y < Math.floor(h * 0.40); y += 2) {
              if (rowActivity[y] > w * 0.15) {
                firstActiveY = y;
                break;
              }
            }
            let lastActiveY = yEnd;
            for (let y = Math.floor(h * 0.98); y > Math.floor(h * 0.55); y -= 2) {
              if (rowActivity[y] > w * 0.06) {
                lastActiveY = y;
                break;
              }
            }
            let firstActiveX = xStart;
            for (let x = Math.floor(w * 0.03); x < Math.floor(w * 0.25); x += 2) {
              if (colActivity[x] > h * 0.15) {
                firstActiveX = x;
                break;
              }
            }
            let lastActiveX = xEnd;
            for (let x = Math.floor(w * 0.99); x > Math.floor(w * 0.70); x -= 2) {
              if (colActivity[x] > h * 0.10) {
                lastActiveX = x;
                break;
              }
            }

            const totalTableW = Math.max(100, lastActiveX - firstActiveX);
            const totalTableH = Math.max(80, lastActiveY - firstActiveY);
            // Skip left day-label column (~8.5% of table width) and top time-label row (~11% of table height)
            const gridX0 = firstActiveX + Math.floor(totalTableW * 0.085);
            const gridW = Math.max(80, lastActiveX - gridX0);
            const gridY0 = firstActiveY + Math.floor(totalTableH * 0.11);
            const gridH = Math.max(60, lastActiveY - gridY0);

            // Detect whether screenshot has 5 days (Mon-Fri) or 7 days (Mon-Sun) from aspect ratio
            const aspect = gridW / gridH;
            const numDays = aspect < 1.95 ? 7 : 5;
            const numCols = HOURS.length; // 12 hours (08:00..20:00)

            const cellW = gridW / numCols;
            const cellH = gridH / numDays;
            const detected = createEmptySlots();
            let totalDetected = 0;

            for (let dIdx = 0; dIdx < numDays; dIdx++) {
              const dayKey = DAYS[dIdx].key;
              for (let cIdx = 0; cIdx < numCols; cIdx++) {
                const cx0 = Math.floor(gridX0 + cIdx * cellW + cellW * 0.16);
                const cx1 = Math.floor(gridX0 + (cIdx + 1) * cellW - cellW * 0.16);
                const cy0 = Math.floor(gridY0 + dIdx * cellH + cellH * 0.18);
                const cy1 = Math.floor(gridY0 + (dIdx + 1) * cellH - cellH * 0.18);

                let totalPx = 0;
                let coloredPx = 0;
                let nonBgPx = 0;
                for (let y = cy0; y <= cy1; y += 2) {
                  for (let x = cx0; x <= cx1; x += 2) {
                    const [r, g, b] = px(x, y);
                    const sat = satOf(r, g, b);
                    const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
                    totalPx++;
                    if (sat >= 0.13 && dist >= 22) coloredPx++;
                    if (dist >= 42) nonBgPx++;
                  }
                }
                const coloredRatio = totalPx > 0 ? (coloredPx / totalPx) : 0;
                const nonBgRatio = totalPx > 0 ? (nonBgPx / totalPx) : 0;
                // A real class block has either a colored tile fill (>=20%) or dense text+tinted box (>=28%)
                if (coloredRatio >= 0.20 || nonBgRatio >= 0.30) {
                  detected[dayKey].push(HOURS[cIdx]);
                  totalDetected++;
                }
              }
            }

            resolve({
              slots: detected,
              count: totalDetected,
              detectedDays: numDays,
              previewUrl: ev.target.result
            });
          } catch (err) {
            reject(err);
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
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
        if (total > 0) slotScores.push(cell);
      });
    });

    // Rank best meeting windows (prefer weekdays or high free%, then earlier reasonable hours 09..19)
    const bestSlots = slotScores
      .slice()
      .sort((a, b) => {
        if (b.free.length !== a.free.length) return b.free.length - a.free.length;
        const aWknd = (a.dayKey === 'SAT' || a.dayKey === 'SUN') ? 1 : 0;
        const bWknd = (b.dayKey === 'SAT' || b.dayKey === 'SUN') ? 1 : 0;
        if (aWknd !== bWknd) return aWknd - bWknd;
        return a.hour - b.hour;
      })
      .slice(0, 4);

    return { uploadedUsers, total, matrix, bestSlots };
  }

  function getCellColorClasses(freePct, hasData, isSelected) {
    const ring = isSelected ? 'ring-2 ring-primary ring-offset-1 ring-offset-card scale-[1.03] z-10' : '';
    if (!hasData) {
      return `bg-muted/30 text-muted-foreground/60 border-border/50 ${ring}`;
    }
    if (freePct >= 85) {
      return `bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 ${ring}`;
    }
    if (freePct >= 65) {
      return `bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 ${ring}`;
    }
    if (freePct >= 45) {
      return `bg-amber-500/18 hover:bg-amber-500/28 text-amber-700 dark:text-amber-300 border-amber-500/35 ${ring}`;
    }
    return `bg-rose-500/18 hover:bg-rose-500/28 text-rose-700 dark:text-rose-300 border-rose-500/35 ${ring}`;
  }

  // =========================================================================
  // MAIN RENDERER (Used for BOTH Admin #aTab_AVAILABILITY & User #uToolSec_AVAILABILITY)
  // =========================================================================

  function renderAvailabilityInto(containerId) {
    const root = document.getElementById(containerId);
    if (!root) return;

    const orgUsers = getOrgUsers();
    const myUid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const me = orgUsers.find(u => u && u.id === myUid) || (window.appState?.users || []).find(u => u && u.id === myUid);
    const myUploaded = hasUploadedSchedule(me);
    const myBusyHours = myUploaded ? countBusyHours(me.classSchedule.slots) : 0;

    // Count per major & per year across orgUsers with uploaded schedules
    const uploadedAll = orgUsers.filter(hasUploadedSchedule);
    const majorCounts = {};
    const yearCounts = {};
    uploadedAll.forEach(u => {
      const mc = getUserMajorCode(u);
      const yc = getUserYearCode(u);
      if (mc) majorCounts[mc] = (majorCounts[mc] || 0) + 1;
      if (yc) yearCounts[yc] = (yearCounts[yc] || 0) + 1;
    });

    // Apply active filters
    const q = _searchQuery.trim().toLowerCase();
    const filteredUsers = orgUsers.filter(u => {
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
    });

    const heat = computeHeatmapData(filteredUsers);
    const bestSlot = heat.bestSlots[0] || null;
    const activeMajorsCount = Object.keys(majorCounts).length;
    const activeYearsCount = Object.keys(yearCounts).length;

    // Default selected cell to best slot if none selected yet
    if (!_selectedCell && bestSlot) {
      _selectedCell = { dayKey: bestSlot.dayKey, hour: bestSlot.hour };
    }

    const activeOrg = (window.OrgManager && window.OrgManager.getActiveOrg) ? window.OrgManager.getActiveOrg() : { name: 'องค์กร' };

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
        <!-- Header Card (Consistent Stacked Vertical Buttons Layout) -->
        <div class="bg-card text-card-foreground border border-border rounded-2xl p-4 sm:p-6 shadow-sm">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div class="flex items-start gap-3.5 min-w-0 flex-1">
              <span class="w-11 h-11 rounded-2xl bg-primary/15 text-primary border border-primary/25 flex items-center justify-center shrink-0 mt-0.5">
                <i data-lucide="calendar-clock" class="h-5 w-5"></i>
              </span>
              <div class="min-w-0 space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <h2 class="text-lg sm:text-xl font-extrabold text-foreground leading-snug">ตารางเรียน & เวลาว่างสมาชิก</h2>
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap shrink-0">${esc(activeOrg.name)}</span>
                </div>
                <p class="text-xs text-muted-foreground leading-relaxed">อัปโหลดตารางเรียนเพื่อวิเคราะห์ช่วงเวลาว่างของสมาชิกทั้งองค์กร แยกตามสาขา ชั้นปี หรือดูรายบุคคลสำหรับนัดประชุมและทำกิจกรรม</p>
              </div>
            </div>
            <div class="flex flex-col gap-2 w-full sm:w-[216px] shrink-0">
              <button type="button" onclick="openScheduleUploadModal()"
                class="w-full h-9 px-4 rounded-full gradient-primary text-white text-xs font-bold shadow-sm hover:opacity-95 transition active:scale-95 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer">
                <i data-lucide="${myUploaded ? 'calendar-check' : 'upload'}" class="w-3.5 h-3.5 shrink-0"></i>
                <span>${myUploaded ? 'แก้ไขตารางเรียนของฉัน' : 'อัปโหลดตารางเรียนของฉัน'}</span>
              </button>
              <div class="w-full h-9 px-3.5 rounded-full ${myUploaded ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-muted/70 border-border text-muted-foreground'} border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                <i data-lucide="${myUploaded ? 'check-circle-2' : 'clock'}" class="w-3.5 h-3.5 shrink-0"></i>
                <span>${myUploaded ? `อัปโหลดแล้ว · เรียน ${myBusyHours} ชม./สัปดาห์` : 'คุณยังไม่ได้อัปโหลดตารางเรียน'}</span>
              </div>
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
          <div class="relative flex-1 min-w-0 w-full">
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
              ภาพรวมเวลาว่าง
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
      <!-- Best Meeting Times -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
            <i data-lucide="sparkles" class="w-3.5 h-3.5 text-emerald-500"></i>
            <span>ช่วงเวลาที่สมาชิกว่างมากที่สุด (แนะนำสำหรับนัดประชุม)</span>
          </h3>
        </div>
        ${bestHtml}
      </div>

      <!-- Weekly Availability Heatmap Table -->
      <div class="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-foreground">ตารางภาพรวมเวลาว่างรายสัปดาห์ (08:00 – 20:00)</h3>
            <p class="text-[11px] text-muted-foreground">แตะที่ช่องเวลาใดก็ได้เพื่อดูรายชื่อคนที่ว่างและคนที่ติดเรียนในเวลานั้น</p>
          </div>
          <div class="flex items-center gap-2 text-[10px] font-semibold text-muted-foreground flex-wrap">
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500/35 border border-emerald-500/50"></span> ว่างมาก (≥85%)</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500/25 border border-amber-500/40"></span> ปานกลาง</span>
            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-rose-500/25 border border-rose-500/40"></span> ติดเรียนเยอะ</span>
          </div>
        </div>

        <div class="overflow-x-auto pb-1">
          <table class="w-full min-w-[740px] border-separate border-spacing-1 text-center">
            <thead>
              <tr>
                <th class="w-16 py-1.5 text-[11px] font-bold text-muted-foreground text-left pl-1">วัน / เวลา</th>
                ${HOURS.map(h => `<th class="py-1.5 text-[10px] font-mono font-bold text-muted-foreground">${formatHourShort(h)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${DAYS.map(d => `
                <tr>
                  <td class="text-left pl-1 pr-2 py-1">
                    <span class="inline-flex items-center gap-1.5 text-xs font-bold text-foreground whitespace-nowrap">
                      <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${d.color}"></span>
                      <span>${esc(d.thShort)}</span>
                    </span>
                  </td>
                  ${HOURS.map(h => {
                    const cell = heat.matrix[d.key][h];
                    const isSel = Boolean(_selectedCell && _selectedCell.dayKey === d.key && _selectedCell.hour === h);
                    const cls = getCellColorClasses(cell.freePct, heat.total > 0, isSel);
                    return `
                      <td class="p-0">
                        <button type="button" onclick="selectAvailabilityCell('${d.key}', ${h})"
                          title="${esc(d.thFull)} ${formatHourRange(h)} · ว่าง ${cell.free.length}/${cell.total} คน"
                          class="w-full h-11 rounded-xl border transition flex flex-col items-center justify-center cursor-pointer ${cls}">
                          <span class="text-[11px] font-extrabold leading-none">${heat.total > 0 ? `${cell.free.length}/${cell.total}` : '-'}</span>
                          <span class="text-[9px] opacity-80 mt-0.5 leading-none">${heat.total > 0 ? `${cell.freePct}%` : ''}</span>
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

      <!-- Clicked Cell Detail Panel -->
      ${inspectorHtml}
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
              <div class="text-right">
                <span class="px-3 py-1 rounded-full text-xs font-bold ${activeUploaded ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'}">
                  ${activeUploaded ? `มีเรียน ${countBusyHours(activeUser.classSchedule.slots)} ชม./สัปดาห์` : 'ยังไม่ได้อัปโหลดตารางเรียน'}
                </span>
              </div>
            </div>

            ${activeUploaded ? `
              <div class="overflow-x-auto pb-1">
                <table class="w-full min-w-[620px] border-separate border-spacing-1 text-center">
                  <thead>
                    <tr>
                      <th class="w-14 py-1 text-[10px] font-bold text-muted-foreground text-left pl-1">วัน</th>
                      ${HOURS.map(h => `<th class="py-1 text-[10px] font-mono font-bold text-muted-foreground">${formatHourShort(h)}</th>`).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${DAYS.map(d => `
                      <tr>
                        <td class="text-left pl-1 text-xs font-bold text-foreground whitespace-nowrap">${esc(d.thShort)}</td>
                        ${HOURS.map(h => {
                          const busy = isUserBusyAt(activeUser, d.key, h);
                          return `
                            <td class="p-0">
                              <div title="${esc(d.thFull)} ${formatHourRange(h)} · ${busy ? 'มีเรียน' : 'ว่าง'}"
                                class="w-full h-9 rounded-lg border flex items-center justify-center text-[10px] font-bold ${busy ? 'bg-rose-500/22 border-rose-500/45 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700/70 dark:text-emerald-300/70'}">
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
            ` : `
              <div class="py-12 text-center space-y-2 rounded-2xl bg-muted/20 border border-dashed border-border">
                <p class="text-sm font-bold text-foreground">${esc(activeUser.nickname || activeUser.firstName)} ยังไม่ได้อัปโหลดตารางเรียน</p>
                <p class="text-xs text-muted-foreground">เมื่อสมาชิกอัปโหลดตารางเรียน ระบบจะแสดงตารางเวลาเรียนและเวลาว่างที่นี่ทันที</p>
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
              <span>สถิติแยกตามสาขา (รหัสสาขามาตรฐาน)</span>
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
              <h3 class="text-base sm:text-lg font-extrabold text-foreground leading-tight">อัปโหลดตารางเรียนของฉัน</h3>
              <p class="text-[11px] text-muted-foreground mt-0.5">เลือกสาขาและชั้นปีมาตรฐาน จากนั้นอัปโหลดภาพตารางเรียน, ไฟล์ .ics หรือแตะเลือกเวลาเรียนได้เลย</p>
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
            <label for="schedFormMajor" class="block text-xs font-bold text-foreground pl-1">สาขาวิชา (เลือกจากรายการมาตรฐาน) *</label>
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
                <span>อัปโหลดรูปตารางเรียน / ไฟล์ .ics</span>
              </p>
              <p class="text-[11px] text-muted-foreground">รองรับภาพแคปหน้าจอตารางเรียนจาก KKU Reg (.png, .jpg) หรือไฟล์ปฏิทิน (.ics) ระบบจะสแกนช่องที่มีเรียนให้อัตโนมัติ</p>
            </div>
            <input id="schedUploadFileInput" type="file" accept="image/*,.ics" class="hidden" onchange="handleScheduleFileUpload(this)" />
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
      <table class="w-full min-w-[620px] border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            <th class="w-14 py-1 text-[10px] font-bold text-muted-foreground text-left pl-1">วัน</th>
            ${HOURS.map(h => `<th class="py-1 text-[10px] font-mono font-bold text-muted-foreground">${formatHourShort(h)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${DAYS.map(d => `
            <tr>
              <td class="text-left pl-1 text-xs font-bold text-foreground whitespace-nowrap">
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full" style="background-color:${d.color}"></span>
                  <span>${esc(d.thShort)}</span>
                </span>
              </td>
              ${HOURS.map(h => {
                const busy = _draftSlots[d.key].includes(h);
                return `
                  <td class="p-0">
                    <button type="button"
                      data-sched-day="${d.key}" data-sched-hour="${h}"
                      onpointerdown="startPaintDraftSlot('${d.key}', ${h})"
                      onpointerenter="continuePaintDraftSlot('${d.key}', ${h})"
                      class="w-full h-9 rounded-lg border text-[10px] font-bold transition cursor-pointer touch-none ${busy ? 'bg-rose-500/25 border-rose-500/50 text-rose-700 dark:text-rose-200 shadow-2xs' : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25 text-emerald-700/75 dark:text-emerald-300/75'}">
                      ${busy ? 'เรียน' : 'ว่าง'}
                    </button>
                  </td>
                `;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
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
      btn.className = `w-full h-9 rounded-lg border text-[10px] font-bold transition cursor-pointer touch-none ${isBusy ? 'bg-rose-500/25 border-rose-500/50 text-rose-700 dark:text-rose-200 shadow-2xs' : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25 text-emerald-700/75 dark:text-emerald-300/75'}`;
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
    renderDraftInteractiveGrid();
  }

  async function handleScheduleFileUpload(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const statusEl = document.getElementById('schedParseStatusText');
    if (statusEl) {
      statusEl.textContent = 'กำลังวิเคราะห์ตารางเรียน...';
      statusEl.classList.remove('hidden');
    }
    try {
      if (file.name.toLowerCase().endsWith('.ics') || file.type === 'text/calendar') {
        const text = await file.text();
        const res = parseScheduleIcs(text);
        _draftSlots = cloneSlots(res.slots);
        _draftSource = 'ICS';
        renderDraftInteractiveGrid();
        if (statusEl) statusEl.textContent = `อ่านไฟล์ .ics สำเร็จ · พบเวลาเรียน ${res.count} ชม./สัปดาห์ (ตรวจสอบและปรับแก้ด้านล่างได้)`;
        if (typeof window.showToast === 'function') window.showToast(`อ่านตารางเรียนจากไฟล์ .ics พบ ${res.count} ชม./สัปดาห์`, 'success');
      } else if (file.type.startsWith('image/')) {
        const res = await parseScheduleImageFile(file);
        _draftSlots = cloneSlots(res.slots);
        _draftSource = 'IMAGE';
        renderDraftInteractiveGrid();
        if (statusEl) statusEl.textContent = `สแกนภาพตารางเรียนสำเร็จ · ตรวจพบช่องที่มีเรียน ${res.count} ชม./สัปดาห์ (แตะช่องเพื่อปรับแก้ให้ตรง 100%)`;
        if (typeof window.showToast === 'function') window.showToast(`สแกนภาพตารางเรียนพบ ${res.count} ชม./สัปดาห์ กรุณาตรวจสอบความถูกต้องก่อนบันทึก`, 'success');
      } else {
        if (typeof window.showToast === 'function') window.showToast('รองรับเฉพาะไฟล์รูปภาพ (.png, .jpg) หรือไฟล์ปฏิทิน (.ics)', 'warning');
      }
    } catch (err) {
      console.error('Schedule parse error:', err);
      if (statusEl) statusEl.textContent = 'ไม่สามารถอ่านไฟล์ได้ กรุณาแตะเลือกช่องเวลาด้านล่างด้วยตนเอง';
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

  function openScheduleUploadModal() {
    const modal = ensureScheduleUploadModalDom();
    const myUid = window.currentUserId || localStorage.getItem('comsan_user_id');
    const orgUsers = getOrgUsers();
    const me = orgUsers.find(u => u && u.id === myUid) || (window.appState?.users || []).find(u => u && u.id === myUid);

    const majorEl = document.getElementById('schedFormMajor');
    const yearEl = document.getElementById('schedFormYear');
    const statusEl = document.getElementById('schedParseStatusText');
    const pasteEl = document.getElementById('schedPasteTextInput');

    if (majorEl) majorEl.value = me ? getUserMajorCode(me) : '';
    if (yearEl) yearEl.value = me ? getUserYearCode(me) : '';
    if (statusEl) { statusEl.textContent = ''; statusEl.classList.add('hidden'); }
    if (pasteEl) pasteEl.value = '';

    _draftSlots = hasUploadedSchedule(me) ? cloneSlots(me.classSchedule.slots) : createEmptySlots();
    _draftSource = me?.classSchedule?.source || 'MANUAL';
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
    if (!myUid) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเข้าสู่ระบบก่อนบันทึกตารางเรียน', 'warning');
      return;
    }

    const majorCode = (document.getElementById('schedFormMajor')?.value || '').trim();
    const yearCode = (document.getElementById('schedFormYear')?.value || '').trim();
    if (!majorCode || !yearCode) {
      if (typeof window.showToast === 'function') window.showToast('กรุณาเลือกสาขาวิชาและชั้นปีมาตรฐานให้ครบถ้วน', 'warning');
      return;
    }

    const majorObj = FIXED_MAJORS.find(m => m.code === majorCode);
    const schedulePayload = {
      userId: myUid,
      majorCode,
      major: majorObj ? majorObj.label : majorCode,
      year: yearCode,
      slots: cloneSlots(_draftSlots),
      source: _draftSource,
      updatedAt: Date.now()
    };

    const btn = document.getElementById('btnSaveMySchedule');
    if (btn) btn.disabled = true;

    try {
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
    }
  }

  // =========================================================================
  // INTERACTIVE FILTER & NAVIGATION HANDLERS
  // =========================================================================

  function renderAllAvailabilityViews() {
    if (window.currentRole === 'ADMIN' && window.activeAdminTab === 'AVAILABILITY') {
      renderAvailabilityInto('aTab_AVAILABILITY');
    } else if (window.currentRole !== 'ADMIN' && window.activeUserToolSubTab === 'AVAILABILITY') {
      renderAvailabilityInto('uToolSec_AVAILABILITY');
    }
  }

  function renderAdminAvailabilitySection() {
    renderAvailabilityInto('aTab_AVAILABILITY');
  }

  function renderUserAvailabilitySection() {
    renderAvailabilityInto('uToolSec_AVAILABILITY');
  }

  function setAvailabilityViewMode(mode) {
    _viewMode = mode || 'HEATMAP';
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
    _selectedCell = { dayKey, hour: Number(hour) };
    renderAllAvailabilityViews();
  }

  function inspectMemberSchedule(userId) {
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
  window.setAvailabilityMajorFilter = setAvailabilityMajorFilter;
  window.setAvailabilityYearFilter = setAvailabilityYearFilter;
  window.setAvailabilitySearch = setAvailabilitySearch;
  window.selectAvailabilityCell = selectAvailabilityCell;
  window.inspectMemberSchedule = inspectMemberSchedule;
  window.quickFilterByMajor = quickFilterByMajor;
  window.quickFilterByYear = quickFilterByYear;
})();
