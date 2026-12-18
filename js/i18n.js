/**
 * COMSAN Meeting System - Bilingual Internationalization Engine (TH <-> EN)
 * Translates static HTML and dynamically rendered UI seamlessly with zero-overhead Thai default
 * and instant reversible switching via WeakMap + debounced MutationObserver.
 */
(function () {
  'use strict';

  const LANG_STORAGE_KEY = 'comsan_lang';
  const origTextMap = new WeakMap();
  const origAttrMap = new WeakMap();
  let _observer = null;
  let _pendingNodes = new Set();
  let _rafId = null;
  let _isApplying = false;

  function getAppLanguage() {
    try {
      const saved = String(localStorage.getItem(LANG_STORAGE_KEY) || 'th').toLowerCase();
      return saved === 'en' ? 'en' : 'th';
    } catch (e) {
      return 'th';
    }
  }

  // Exact Thai -> English dictionary (UI labels, headings, buttons, statuses, placeholders)
  const EXACT_DICT = {
    // --- Navigation & Sidebar ---
    'เมนูหลัก': 'Main Menu',
    'ระบบจัดการ (ADMIN)': 'Admin Console',
    'หน้าหลัก': 'Home',
    'การลงมติ (โหวต)': 'Voting',
    'ยกมือขอพูด': 'Raise Hand',
    'โปรไฟล์': 'Profile',
    'โปรไฟล์ของฉัน': 'My Profile',
    'ตั้งค่าการประชุม': 'Meeting Setup',
    'ตั้งค่าข้อมูลการประชุม': 'Meeting Configuration',
    'เช็คชื่อ': 'Check-In',
    'เช็คชื่อเข้าประชุม': 'Meeting Check-In',
    'การโหวต': 'Voting',
    'คิวยกมือ': 'Speaker Queue',
    'สุ่มหรรษา': 'Randomizer',
    'การถ่ายทอดสด': 'Live Stream',
    'ถ่ายทอดสด': 'Live Stream',
    'เอกสารแนบ': 'Files',
    'จัดการเอกสาร': 'File Management',
    'เอกสารการประชุม': 'Meeting Files',
    'เอกสารการประชุมทั้งหมด': 'All Meeting Files',
    'โน้ต': 'Notes',
    'โน้ตสรุปการประชุม': 'Meeting Notes',
    'โน้ตสรุปการประชุมของสมาชิก (PDF)': 'Member Meeting Notes (PDF)',
    'ปฏิทินงาน': 'Calendar',
    'ตารางเรียน': 'Class Schedule',
    'เวลาว่าง': 'Availability',
    'ตารางเรียน & เวลาว่าง': 'Class Schedule & Availability',
    'ตารางเรียน & เวลาว่างสมาชิก': 'Member Schedules & Availability',
    'วิเคราะห์ช่วงเวลาว่างของสมาชิกแยกตามสาขา ชั้นปี และรายบุคคล': 'Analyze member free time by major, academic year, or individual',
    'อัปโหลดตารางเรียนเพื่อวิเคราะห์ช่วงเวลาว่างของสมาชิกทั้งองค์กร แยกตามสาขา ชั้นปี หรือดูรายบุคคลสำหรับนัดประชุมและทำกิจกรรม': 'Upload your class schedule to analyze free time across your organization, by major, year, or individual',
    'อัปโหลดตารางเรียนของฉัน': 'Upload My Schedule',
    'แก้ไขตารางเรียนของฉัน': 'Edit My Schedule',
    'บันทึกตารางเรียน': 'Save Schedule',
    'คุณยังไม่ได้อัปโหลดตารางเรียน': 'Not uploaded yet',
    'ส่งตารางเรียนแล้ว': 'Schedules Submitted',
    'เวลาที่ว่างมากที่สุด': 'Best Free Slot',
    'รอข้อมูลตารางเรียน': 'Waiting for data',
    'อัปโหลดตารางเพื่อเริ่มวิเคราะห์': 'Upload schedules to analyze',
    'สาขาที่มีข้อมูล': 'Majors Covered',
    'ใช้รหัสสาขามาตรฐานคงที่': 'Standardized major codes',
    'ชั้นปีที่มีข้อมูล': 'Years Covered',
    'แยกกรองดูสถิติได้ทันที': 'Instant breakdown filtering',
    'ภาพรวมเวลาว่าง': 'Heatmap',
    'ดูรายบุคคล': 'Individual',
    'สถิติสาขา/ชั้นปี': 'Major / Year Stats',
    'อัปโหลดตารางเรียนของคุณเพื่อนำมารวมคำนวณใน Heatmap เวลาว่างขององค์กร': 'Upload your class schedule to include it in the combined organization Heatmap',
    'วิเคราะห์ช่วงเวลาว่าง ตรวจดูและแก้ไขตารางเรียนรายบุคคล แยกตามสาขา และชั้นปี': 'Analyze availability, inspect and edit member schedules, filter by major & year',
    'แก้ไขตารางเรียน': 'Edit Schedule',
    'อัปโหลด / กรอกตารางเรียนให้สมาชิกนี้': 'Upload / Fill Schedule for Member',
    'เปิดภาพขนาดเต็ม': 'Open Full Image',
    'ไฟล์ตารางเรียนที่บันทึกในระบบหลังบ้าน': 'Saved Schedule File (Backend)',
    'ช่วงเวลาที่สมาชิกว่างมากที่สุด (แนะนำสำหรับนัดประชุม)': 'Top Recommended Meeting Times',
    'คิดสถิติเฉพาะ จ.–ศ. · 08:00–20:00': 'Stats calculated for Mon–Fri · 08:00–20:00 only',
    'ตารางภาพรวมเวลาว่างรายสัปดาห์ (07:00 – 22:00)': 'Weekly Free-Time Heatmap (07:00 – 22:00)',
    'Heatmap ตารางเรียน & เวลาว่างรายสัปดาห์ (07:00 – 22:00)': 'Weekly Class & Free-Time Heatmap (07:00 – 22:00)',
    'สีตามคนว่าง': 'Free % Scale',
    'สีตามคนเรียน': 'Busy % Scale',
    '100% ว่าง': '100% Free',
    '100% เรียน': '100% Busy',
    '0% ว่าง': '0% Free',
    'สีเข้มสดตามสัดส่วนจริง (สีเขียวสด = ว่างตรงกันมากที่สุด · สีแดง = ติดเรียนเยอะ) · แตะช่องเพื่อดูรายชื่อ': 'Color intensity scales continuously with availability (Green = Most Free · Red = Most Busy) · Tap any cell for details',
    'สีเข้มสดตามสัดส่วนจริง (สีแดงเข้ม = ติดเรียนหนาแน่น) · แตะช่องเพื่อดูรายชื่อ': 'Color intensity scales with class density (Deep Red = Most Busy) · Tap any cell for details',
    'แตะที่ช่องเวลาใดก็ได้เพื่อดูรายชื่อคนที่ว่างและคนที่ติดเรียนในเวลานั้น': 'Click any time slot to see who is free and who has class',
    'ว่างมาก (≥85%)': 'High Free (≥85%)',
    'ปานกลาง': 'Moderate',
    'ติดเรียนเยอะ': 'Mostly Busy',
    'จ.': 'Mon',
    'อ.': 'Tue',
    'พ.': 'Wed',
    'พฤ.': 'Thu',
    'ศ.': 'Fri',
    'ส.': 'Sat',
    'อา.': 'Sun',
    'จันทร์': 'Monday',
    'อังคาร': 'Tuesday',
    'พุธ': 'Wednesday',
    'พฤหัสบดี': 'Thursday',
    'ศุกร์': 'Friday',
    'เสาร์': 'Saturday',
    'อาทิตย์': 'Sunday',
    'วัน / เวลา': 'Day / Time',
    'วัน': 'Day',
    'เรียน': 'Busy',
    'ว่าง': 'Free',
    'ยังไม่ส่ง': 'Pending',
    'ยังไม่ได้อัปโหลดตารางเรียน': 'Schedule not uploaded yet',
    'ไม่มีใครติดเรียนในช่วงเวลานี้': 'No one has class in this slot',
    'ไม่มีสมาชิกว่างในช่วงเวลานี้': 'No one is free in this slot',
    'ยังไม่มีสมาชิกในกลุ่มนี้ส่งตารางเรียน': 'No schedules submitted for this filter yet',
    'กดปุ่ม "อัปโหลดตารางเรียนของฉัน" ด้านบนเพื่ออัปโหลดภาพตารางเรียนหรือเลือกเวลาเรียนของคุณได้เลย': 'Click "Upload My Schedule" above to scan your timetable or select your busy hours',
    'สถิติแยกตามสาขา (รหัสสาขามาตรฐาน)': 'Breakdown by Standardized Major',
    'คลิกที่สาขาใดก็ได้เพื่อกรองดูตารางเวลาว่างของสาขานั้นทันที': 'Click any major to filter the availability heatmap',
    'สถิติแยกตามชั้นปี': 'Breakdown by Academic Year',
    'คลิกที่ชั้นปีเพื่อกรองดูตารางเวลาว่างของชั้นปีนั้นทันที': 'Click any year to filter the availability heatmap',
    'สาขาวิชา (เลือกจากรายการมาตรฐาน) *': 'Major (Standardized List) *',
    'ชั้นปี *': 'Academic Year *',
    '-- กรุณาเลือกสาขาวิชา --': '-- Select Major --',
    '-- เลือกชั้นปี --': '-- Select Year --',
    'อัปโหลดรูปตารางเรียน / ไฟล์ PDF / .ics': 'Upload Timetable Image / PDF / .ics',
    'รองรับภาพแคปหน้าจอ KKU Reg (ทั้งรุ่นเก่า & รุ่นใหม่), ไฟล์ตารางเรียน PDF (.pdf) หรือไฟล์ปฏิทิน (.ics) ระบบจะสแกนช่องที่มีเรียนให้อัตโนมัติ': 'Supports KKU Reg screenshots (old & new), official KKU PDF (.pdf), or .ics calendar files — class hours are scanned automatically',
    'เลือกสาขาและชั้นปีมาตรฐาน จากนั้นอัปโหลดภาพตารางเรียน, ไฟล์ PDF, ไฟล์ .ics หรือแตะเลือกเวลาเรียนได้เลย': 'Select your standardized major & year, then upload a timetable image, PDF, .ics file, or paint your schedule directly',
    'เทคโนโลยีสารสนเทศและนวัตกรรมอัจฉริยะ (IT / ITII)': 'Information Technology & Intelligent Innovation (IT / ITII)',
    'เลือกไฟล์เพื่อสแกน': 'Choose File to Scan',
    'ล้างตาราง': 'Clear Grid',
    'หรือวางข้อความเวลาเรียน (เช่น จ. 09:00-12:00)': 'Or Paste Class Times (e.g., Mon 09:00-12:00)',
    'อ่านเวลาเรียนจากข้อความ': 'Parse Schedule Text',
    'ตรวจสอบ / แตะเลือกช่องที่มีเรียน (สีแดง = มีเรียน · สีเขียว = ว่าง)': 'Review / Paint Busy Slots (Red = Busy · Green = Free)',
    'สามารถคลิกหรือลากผ่านช่องเวลาเพื่อปรับแก้ให้ตรง 100% ก่อนกดบันทึก': 'Click or drag across cells to adjust before saving',
    'ค้นหาชื่อเล่น, ชื่อจริง หรือรหัสสมาชิก...': 'Search nickname, full name, or member ID...',
    'ปี 5 ขึ้นไป / อื่นๆ': 'Year 5+ / Other',
    'จัดการปฏิทิน': 'Calendar Management',
    'จัดการปฏิทินงานชมรม': 'Organization Calendar',
    'โครงการ': 'Projects',
    'จัดการโครงการของชมรม (Projects)': 'Organization Projects',
    'สรุปผล': 'Summary',
    'สรุปผลประชุม': 'Summary',
    'สรุปผลการประชุม': 'Meeting Summary',
    'สมาชิก': 'Member',
    'ผู้ดูแลระบบ': 'Admin',
    'จัดการบัญชีผู้ใช้': 'Account Management',
    'ปรับแต่งระบบ': 'Customize',
    'เชื่อมต่อฐานข้อมูล': 'Database',
    'ฐานข้อมูล': 'Database',
    'ใช้งานอยู่': 'Active',
    'การแสดงผล': 'Display',
    'โทนสีหลัก': 'Accent Color',
    'สีหลัก': 'Primary Color',
    'น้ำเงินคราม': 'Indigo',
    'น้ำเงิน': 'Blue',
    'ม่วง': 'Purple',
    'เขียวมรกต': 'Emerald',
    'ส้มอำพัน': 'Amber',
    'แดงกุหลาบ': 'Rose',
    'ฟ้า': 'Sky',
    'ชมพู': 'Pink',
    'แชต': 'Chat',
    'ข้อความ': 'Messages',
    'ผังที่นั่ง': 'Seating',

    // --- Common Actions & Buttons ---
    'ตั้งค่าระบบ': 'System Settings',
    'การตั้งค่า': 'Settings',
    'ออกจากระบบ': 'Sign Out',
    'เข้าสู่ระบบ': 'Sign In',
    'สมัครสมาชิก': 'Sign Up',
    'สร้างบัญชีใหม่': 'Create Account',
    'สร้างบัญชี': 'Create Account',
    'บันทึก': 'Save',
    'บันทึกการเปลี่ยนแปลง': 'Save Changes',
    'บันทึกข้อมูล': 'Save Data',
    'บันทึกองค์กร': 'Save Organization',
    'บันทึกรูปโปรไฟล์': 'Save Profile Photo',
    'ยกเลิก': 'Cancel',
    'แก้ไข': 'Edit',
    'แก้ไขโปรไฟล์': 'Edit Profile',
    'แก้ไขข้อมูลบัญชีผู้ใช้': 'Edit User Account',
    'แก้ไขข้อมูลและโลโก้องค์กร': 'Edit Organization & Logo',
    'ลบ': 'Delete',
    'ปิด': 'Close',
    'ปิดหน้าต่าง': 'Close',
    'ยืนยัน': 'Confirm',
    'ค้นหา': 'Search',
    'รีเซ็ต': 'Reset',
    'เพิ่ม': 'Add',
    'สร้างโครงการใหม่': 'New Project',
    'เพิ่มองค์กรใหม่': 'Add Organization',
    'เพิ่มตารางงานใหม่': 'New Event',
    'โหลด Template Excel': 'Download Excel Template',
    'ดาวน์โหลด (.xlsx)': 'Download (.xlsx)',
    'ประวัติย้อนหลัง': 'History',
    'ประวัติการประชุมที่บันทึกไว้ในระบบ': 'Saved Meeting History',
    'แสดงทั้งหมด': 'Show All',
    'แสดงเฉพาะคนขาด / ลา': 'Absent / Leave Only',
    'อนุมัติ': 'Approve',
    'ปฏิเสธ': 'Reject',
    'อนุมัติภายหลัง': 'Approve Later',
    'ทุกองค์กร': 'All Organizations',
    'สลับเข้าองค์กรนี้': 'Switch to this Org',
    'กำลังใช้งานอยู่': 'Active',
    'ตั้งค่า Drive': 'Configure Drive',
    'ยังไม่ได้ตั้งค่า': 'Not Configured',
    'อัปโหลดจากเครื่อง': 'Upload from Device',
    'แนบด้วยลิงก์ Drive': 'Attach Drive Link',
    'นำเข้า .ics': 'Import .ics',
    'โหลด .ics': 'Export .ics',
    'รายการงาน': 'List View',
    'ปฏิทินเดือน': 'Month View',
    'วันนี้': 'Today',
    'เปลี่ยนธีม (สว่าง/มืด)': 'Toggle Theme (Light/Dark)',
    'เปลี่ยนภาษา': 'Switch Language',
    'นำออกจากองค์กรนี้': 'Remove from this org',
    'ลบบัญชีผู้ใช้ถาวร': 'Delete account permanently',
    'ถอดสิทธิ์ Admin ในองค์กรนี้': 'Revoke Admin in this org',
    'แต่งตั้งเป็น Admin ในองค์กรนี้': 'Grant Admin in this org',
    'ระงับการใช้งานชั่วคราว': 'Suspend temporarily',
    'เปิดใช้งานบัญชีอีกครั้ง': 'Reactivate account',
    'เชื่อมต่อ': 'Connect',
    'เชื่อมบัตร': 'Link Card',
    'จัดการ': 'Manage',
    'เชื่อมแล้ว': 'Connected',
    'ยังไม่เชื่อม': 'Not Linked',
    'เชื่อมต่อแล้ว': 'Connected',
    'ยังไม่เชื่อมต่อ': 'Not Connected',
    'เลือกรูปภาพใหม่': 'Choose New Photo',
    'เปลี่ยนรูปโปรไฟล์': 'Change Profile Photo',
    'ถัดไป': 'Next',
    'ข้าม': 'Skip',
    'เริ่มต้นใช้งาน': 'Get Started',

    // --- Settings Modal ---
    'ภาษา': 'Language',
    'เลือกภาษาที่คุณต้องการ': 'Choose your preferred language',
    'English (อังกฤษ)': 'English',
    'ไทย': 'ไทย (Thai)',
    'โหมดการแสดงผล': 'Appearance',
    'เลือกธีมสว่างหรือมืด': 'Choose Light or Dark theme',
    'โหมดสว่าง': 'Light Mode',
    'โหมดมืด': 'Dark Mode',
    'ธีมสี': 'Accent Color',
    'เลือกสีหลักของระบบ': 'Choose your primary accent color',
    'เอฟเฟกต์การแสดงผล': 'Visual Effects',
    'ปรับแต่งลูกเล่นและแอนิเมชันของระบบ': 'Customize visual animations & effects',
    'องค์กรและโหมดการใช้งาน': 'Organization & Workspace',
    'สลับองค์กร': 'Switch Organization',

    // --- Page Headers & Subtitles (Admin & User) ---
    'จัดการการประชุม': 'Meeting Management',
    'ควบคุมสถานะการประชุม วาระ และภาพรวมแบบเรียลไทม์': 'Control meeting status, agenda, and real-time overview',
    'ระบบจัดการการประชุม COMSAN': 'COMSAN Meeting Management System',
    'ระบบจัดการการประชุม': 'Meeting Management System',
    'ห้องแชททางการ (Admin)': 'Official Admin Chat',
    'ติดต่อสื่อสารกับสมาชิกและห้องประชุมรวมในฐานะผู้ดำเนินการ': 'Communicate with members and the main room as moderator',
    'เช็คชื่อผู้เข้าร่วม': 'Participant Check-In',
    'สแกน QR Code และตรวจสอบสถานะการเข้าร่วมประชุม': 'Scan QR codes and monitor attendance status',
    'สร้างการลงคะแนน': 'Voting & Motions',
    'เปิดญัตติใหม่และควบคุมการลงมติในที่ประชุม': 'Create motions and control live voting',
    'คิวผู้ขอพูด': 'Speaker Queue',
    'จัดลำดับผู้ยกมือขออภิปรายและจับเวลา': 'Manage speaker queue order and speaking timer',
    'เพิ่มและแก้ไขกำหนดการประชุมขององค์กร': 'Add and edit organization schedules & meetings',
    'โครงการของชมรม': 'Organization Projects',
    'จัดการและติดตามความคืบหน้าโครงการ เล่มโครงการ งบประมาณ และผู้เกี่ยวข้อง': 'Track project progress, documents, budgets, and team members',
    'ตั้งค่าถ่ายทอดสด': 'Live Stream Settings',
    'จัดการลิงก์สัญญาณภาพสดและห้องประชุมออนไลน์': 'Manage live stream links and online meeting rooms',
    'โน้ตสรุปสมาชิก': 'Member Notes',
    'ตรวจสอบบันทึกการประชุมที่สมาชิกส่งเข้ามา': 'Review meeting notes submitted by members',
    'วงล้อสุ่มชื่อ': 'Random Name Wheel',
    'สุ่มชื่อสมาชิกในที่ประชุมพร้อมเอฟเฟกต์เสียง': 'Randomly pick members with sound effects',
    'ประวัติและสรุปผล': 'History & Summary',
    'รายงานผลการประชุมและส่งออกข้อมูล': 'View meeting reports and export attendance data',
    'จัดการรหัสผ่านและการตั้งค่าผู้ดูแลระบบ': 'Manage passwords and administrator settings',
    'ปรับแต่งหน้าต้อนรับบนมือถือ ภาพพื้นหลัง และข้อความของระบบ': 'Customize mobile onboarding slides, backgrounds, and system text',
    'จัดการการเชื่อมต่อ Supabase (Cloud) และ MySQL / MariaDB': 'Manage Supabase (Cloud) and MySQL / MariaDB connections',
    'กลับหน้าหลัก': 'Back to Home',
    'รายการการลงคะแนนทั้งหมดในระบบ': 'All active and past voting motions',
    'ส่งคำขออภิปรายและตรวจสอบลำดับคิวในที่ประชุม': 'Request to speak and check your queue position',
    'แชตห้องประชุม': 'Meeting Chat',
    'พูดคุยแลกเปลี่ยนความคิดเห็นระหว่างการประชุม': 'Discuss and share updates during the meeting',
    'จัดการข้อมูลของคุณ': 'Manage your personal profile and settings',
    'ผู้ดำเนินการ': 'Moderator',

    // --- Dashboard, Charts & Seating ---
    'สถิติและสรุปผลภาพรวม': 'Overview Analytics',
    'เลือกดูสรุปผลโหวต หรืออัตราการเข้าร่วมประชุม พร้อมปรับเปลี่ยนประเภทกราฟได้ตามต้องการ': 'View voting results or attendance rates with customizable chart types',
    'อัตราการเข้าประชุม': 'Attendance Rate',
    'อัตราการเข้าร่วมประชุม': 'Attendance Rate',
    'อัตราการเข้าร่วมกิจกรรม': 'Activity Attendance Rate',
    'สรุปผลโหวต': 'Voting Results',
    'ข้อมูลย้อนหลัง': 'History',
    'รอบ:': 'Session:',
    'ญัตติ:': 'Motion:',
    'ประเภทกราฟ:': 'Chart Type:',
    'โดนัท': 'Donut',
    'พาย': 'Pie',
    'แท่ง': 'Bar',
    'กราฟโดนัท': 'Donut Chart',
    'พายชาร์ต': 'Pie Chart',
    'กราฟแท่ง': 'Bar Chart',
    'เลือกดูข้อมูลการประชุมหรือกิจกรรมย้อนหลัง': 'Select current or past meeting/activity session',
    'ยังไม่มีข้อมูลที่จะแสดงผล': 'No data to display yet',
    'ไม่มีญัตติ': 'No motions',
    'ไม่มีข้อมูลการโหวต': 'No voting data',
    'ไม่มีข้อมูลญัตติที่เปิดโหวตในรายการนี้': 'No voting motions in this session',
    'เปิดโหวต': 'Open',
    'ปิดโหวตแล้ว': 'Closed',
    'ปิด': 'Close',
    'เปิด': 'Open',
    '(โหวตลับ)': '(Secret Ballot)',
    'แจ้งลา': 'On Leave',
    'ยังไม่มา / ขาด': 'Not Checked In / Absent',
    'ผู้เข้าร่วมการประชุม': 'Meeting Participants',
    'คลิกที่วงกลมที่นั่งเพื่อเช็คชื่อด่วน หรือสลับดูสีตามผลการโหวต': 'Click any seat circle for quick check-in or switch to voting result colors',
    'แสดงผังให้ผู้ใช้งาน': 'Show Seating to Members',
    'การเข้าประชุม': 'Attendance',
    'ผลโหวตในหัวข้อล่าสุด': 'Latest Vote Results',
    'สมาชิกชมรมทั้งหมด': 'All Members',
    'เห็นด้วย': 'Approve',
    'ไม่เห็นด้วย': 'Reject',
    'งดออกเสียง': 'Abstain',

    // --- Summary & Attendance ---
    'รายชื่อสมาชิกชมรม': 'Member Roster',
    'รหัส / ชื่อเล่น': 'ID / Nickname',
    'ชื่อ-นามสกุล (ตำแหน่ง)': 'Full Name (Position)',
    'สถานะปัจจุบัน': 'Status',
    'เวลาเข้า / เหตุผลลา': 'Check-In / Leave Reason',
    'เปลี่ยนสถานะ': 'Update Status',
    'มาทันเวลา': 'On Time',
    'มาสาย': 'Late',
    'ลาประชุม': 'On Leave',
    'ขาดประชุม': 'Absent',
    'มาทัน': 'On Time',
    'สาย': 'Late',
    'ลา': 'Leave',
    'ขาด': 'Absent',
    'ทั้งหมด': 'Total',
    'กลับไปรอบปัจจุบัน': 'Back to Current Meeting',
    'บันทึกอัตโนมัติเมื่อกดจบการประชุม': 'Auto-saved when meeting ends',
    'ไม่มีรายชื่อสมาชิกที่ตรงกับเงื่อนไข': 'No members match the current filter',
    'สามารถเปลี่ยนสถานะสมาชิก (ลา / ขาด / มาสาย / มาทัน) ได้โดยตรงก่อนส่งออกไฟล์ Excel': 'Update member attendance status directly before exporting to Excel',

    // --- Members & Account Manager ---
    'รออนุมัติ (Pending)': 'Pending Approval',
    'คำขอสมัครสมาชิกใหม่': 'New account requests',
    'บัญชีที่ใช้งานอยู่': 'Active Accounts',
    'สมาชิกที่อนุมัติแล้ว': 'Approved members',
    'เชื่อมต่อ @kkumail.com': 'Linked @kkumail.com',
    'ผู้ดูแลระบบ (Admin)': 'Administrators',
    'บัญชีที่มีสิทธิ์ผู้ดูแล': 'Accounts with Admin access',
    'รออนุมัติ': 'Pending',
    'ถูกระงับ': 'Suspended',
    'สมาชิกเดิม': 'Legacy Member',
    'ยังไม่สังกัดองค์กร': 'No organization assigned',
    'ไม่มีคำขอสร้างบัญชีที่รออนุมัติในขณะนี้': 'No pending account requests right now',
    'ไม่พบบัญชีผู้ใช้ที่ตรงกับเงื่อนไข': 'No accounts match your filter',
    'สิทธิ์เข้าใช้งานองค์กร': 'Organization Access',
    'เลือกได้มากกว่า 1': 'Multiple allowed',
    'ชื่อจริง *': 'First Name *',
    'นามสกุล': 'Last Name',
    'ชื่อเล่น *': 'Nickname *',
    'รหัสนักศึกษา': 'Student ID',
    'ชั้นปี': 'Year',
    'สาขาวิชา': 'Major',
    'ฝ่าย / ตำแหน่ง': 'Department / Position',
    'ตำแหน่ง / ฝ่าย': 'Position / Department',
    'สถานะบัญชี': 'Account Status',
    'เปิดใช้งานปกติ (Approved)': 'Active (Approved)',
    'ระงับการใช้งานชั่วคราว (Suspended)': 'Suspended',
    'อีเมลบัญชี / KKU Mail': 'Account Email / KKU Mail',
    'ตั้งรหัสผ่านใหม่ (เว้นว่างหากไม่เปลี่ยน)': 'New Password (leave blank to keep current)',
    'หากผู้ใช้สังกัดมากกว่า 1 องค์กร ระบบจะแสดงหน้าเลือกองค์กรให้หลังจากเข้าสู่ระบบ': 'If a user belongs to multiple organizations, an organization picker will appear after login',

    // --- Profile, Virtual ID Card & Scanner ---
    'การเชื่อมต่อบัญชี': 'Account Connections',
    'บัตรนักศึกษา (NFC)': 'Student ID Card (NFC)',
    'ผูกบัญชี @kkumail.com เพื่อล็อกอิน': 'Link @kkumail.com for one-click sign-in',
    'แตะบัตรนักศึกษาเพื่อผูกกับโปรไฟล์': 'Tap your student ID card to link with your profile',
    'แตะที่รูปโปรไฟล์เพื่อเปลี่ยนรูปภาพ': 'Tap profile photo to change picture',
    'อัปเดตข้อมูลส่วนตัวของคุณ (ซิงก์อัตโนมัติทุกองค์กร)': 'Update your personal profile (auto-synced across organizations)',
    'ลากและซูมเพื่อปรับตำแหน่งรูปของคุณให้พอดี': 'Drag and zoom to adjust your photo',
    'กล้องสแกน QR': 'QR Camera',
    'แตะบัตร NFC': 'Tap NFC Card',
    'สแกน QR / แตะบัตร NFC': 'Scan QR / Tap NFC Card',
    'เปิด NFC ค้างไว้': 'Keep NFC Active',
    'เช็คชื่ออัตโนมัติเมื่อแตะบัตร': 'Auto Check-In on Card Tap',
    'สแกนจากรูป': 'Scan from Image',

    // --- Customize & Organizations ---
    'จัดการองค์กร (Organizations)': 'Organizations',
    'ชื่อองค์กร *': 'Organization Name *',
    'ชื่อย่อ (Short Code) *': 'Short Code *',
    'ประเภทองค์กร': 'Organization Type',
    'รหัสนำหน้าสมาชิก (Member ID Prefix) *': 'Member ID Prefix *',
    'คำอธิบาย / สังกัด': 'Subtitle / Affiliation',
    'สีประจำองค์กร': 'Brand Color',
    'ใช้ตัวอักษรย่อ': 'Use Initials',

    // --- Auth Page (/auth) ---
    'ยินดีต้อนรับกลับมา': 'Welcome Back',
    'เข้าสู่ระบบเพื่อเริ่มต้นการประชุมชมรมของคุณ': 'Sign in to join your organization meetings',
    'เข้าสู่ระบบด้วย KKU Account': 'Sign in with KKU Account',
    'หรือเข้าสู่ระบบด้วยอีเมล': 'Or sign in with email',
    'อีเมล': 'Email',
    'รหัสผ่าน': 'Password',
    'จดจำฉันไว้': 'Remember me',
    'ยังไม่มีบัญชี?': "Don't have an account?",
    'มีบัญชีอยู่แล้ว?': 'Already have an account?',
    'เลือกองค์กรที่ต้องการเข้าใช้งาน': 'Select Organization',
    'คุณสังกัดมากกว่า 1 องค์กร กรุณาเลือกองค์กรที่ต้องการเข้าสู่ระบบ': 'You belong to multiple organizations. Choose one to enter.',
    'ยืนยันตัวตนแล้ว': 'Verified',
    'รอการอนุมัติจากผู้ดูแลระบบ': 'Pending Admin Approval',
    'ตรวจสอบสถานะ': 'Check Status',
    'กลับหน้าเข้าสู่ระบบ': 'Back to Sign In',

    // --- Projects & Calendar ---
    'กำลังดำเนินการ': 'In Progress',
    'เสร็จสิ้นแล้ว': 'Completed',
    'วางแผน': 'Planning',
    'ทั้งหมด': 'Total',
    'ไม่มีกำหนดการในเดือนนี้': 'No events scheduled this month',
    'ยังไม่มีเอกสารประกอบการประชุมในขณะนี้': 'No meeting files uploaded yet',
    'ระบบจัดเก็บ Google Drive': 'Google Drive Storage',
    'สิทธิ์การอัปโหลดของสมาชิก': 'Member Upload Permissions',
    'อัปโหลดเอกสารประกอบการประชุมสำหรับสมาชิก': 'Upload meeting documents and materials for members',
    'ยังไม่มีประวัติการสุ่มในรอบนี้': 'No randomizer history in this session',
    'คลิกดูรายละเอียด': 'Click to view details',
    'บาท': 'THB',
    'ฝ่ายงาน': 'divisions',
    'สิ้นสุดแล้ว': 'Completed',
    'เตรียมการ': 'Planning',
    'ปี 1': 'Year 1',
    'ปี 2': 'Year 2',
    'ปี 3': 'Year 3',
    'ปี 4': 'Year 4',
    'อื่นๆ': 'Other',
    'ไฟล์': 'files',
    'บัญชี': 'accounts',
    'รายการ': 'items',
    'คน': 'members',
    'เสียง': 'votes',
    'องค์กร': 'orgs',
    'ลำดับปกติ': 'Normal',
    '+ ขอแนบไฟล์': '+ Request Upload',
    'ขอแนบไฟล์': 'Request Upload',
    'แนะนำ': 'Featured',
    '360p (ประหยัดเน็ต)': '360p (Data Saver)',
    '480p (มาตรฐาน)': '480p (Standard)',
    'Prompt (ค่าเริ่มต้น)': 'Prompt (Default)',
    'Sarabun (ทางการ / สารบรรณ)': 'Sarabun (Formal)',
    'Kanit (โมเดิร์น)': 'Kanit (Modern)',
    'Mitr (มิตร)': 'Mitr (Rounded)'
  };

  // Merge exhaustive compiled dictionary (js/i18n-dict-en.js) beneath curated core labels
  const FULL_DICT = Object.assign(
    {},
    (window.COMSAN_I18N_EN_DICT && typeof window.COMSAN_I18N_EN_DICT === 'object') ? window.COMSAN_I18N_EN_DICT : {},
    EXACT_DICT
  );

  // Prefix / dynamic phrase rules for strings with interpolated values
  const PREFIX_RULES = [
    ['ฝ่าย / ตำแหน่ง (', 'Department / Position ('],
    ['เลขที่สมาชิกใน ', 'Member No. in '],
    ['แต่งตั้งสิทธิ์ผู้ดูแลระบบ (ADMIN) · ', 'Grant Admin Role · '],
    ['สรุปผลการประชุมล่าสุด:', 'Latest meeting summary:'],
    ['การประชุมล่าสุด:', 'Latest meeting:'],
    ['วันเวลาที่จัด:', 'Date & Time:'],
    ['กำลังเปิดดูสรุปผลย้อนหลัง:', 'Viewing historical summary:'],
    ['นำสมาชิกออกจาก ', 'Remove member from '],
    ['คำขอที่ถูกปฏิเสธ (', 'Rejected Requests ('],
    ['เหตุผล: ', 'Reason: '],
    ['เหตุผลลา: ', 'Leave Reason: '],
    ['เวลาเข้า: ', 'Check-In Time: '],
    ['ทุกหมวดหมู่ (', 'All Categories ('],
    ['ล่าสุด: ', 'Latest: '],
    ['[เปิดโหวต] ', '[Open] '],
    ['สวัสดี, คุณ', 'Hello, '],
    ['สวัสดี, ', 'Hello, '],
    ['บัญชีสมาชิกทั้งหมด:', 'Total Member Accounts:'],
    ['กรองตามองค์กร:', 'Filter by Org:'],
    ['รายการที่อยู่ในวงล้อสุ่ม (', 'Wheel Entries ('],
    ['อนุมัติคำขอสร้างบัญชี แก้ไขข้อมูล และจัดการสิทธิ์สมาชิก (', 'Approve account requests, edit profiles, and manage member roles ('],
    ['คลิกดูรายละเอียด ', 'Click to view details: ']
  ];

  const REGEX_RULES = [
    // Locked meeting/activity cards (Admin Check-In, Voting, Queue, Stream + User Vote, User Raise Hand)
    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบเช็คชื่อ$/, 'Session Ended — Check-In Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดส่วนการเช็คชื่อทั้งหมด.*$/, 'This session has ended and check-in is closed. To check in members again, please start a new session in Meeting Setup.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถเช็คชื่อเข้า(?:การประชุม|กิจกรรม)ได้$/, 'Start the Session First to Enable Check-In'],
    [/^ส่วนของการเช็คชื่อทั้งแบบ On-site และแบบ Online ถูกระงับไว้.*$/, 'On-site and Online check-in are locked until the session starts. Please start the session in Meeting Setup first.'],

    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบการโหวต$/, 'Session Ended — Voting Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดการเปิดญัตติและการโหวตทั้งหมด.*$/, 'This session has ended and voting is closed. To open new motions, please start a new session in Meeting Setup.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถเปิดการโหวตได้$/, 'Start the Session First to Open Voting'],
    [/^ระบบการสร้างและลงคะแนนโหวตญัตติจะเปิดใช้งานเมื่อเริ่ม.*$/, 'Motion creation and live voting are enabled once the session starts. Please start the session first.'],

    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบคิวยกมือ$/, 'Session Ended — Speaker Queue Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดการรับคิวยกมือพูดทั้งหมด.*$/, 'This session has ended and the speaker queue is closed. To use it again, please start a new session in Meeting Setup.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถจัดการคิวยกมือได้$/, 'Start the Session First to Manage Speaker Queue'],
    [/^ระบบคิวผู้ขอยกมือพูดหรือซักถามจะเปิดใช้งานเมื่อเริ่ม.*$/, 'The speaker queue is enabled once the session starts. Please start the session first.'],

    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบถ่ายทอดสด$/, 'Session Ended — Live Stream Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดการถ่ายทอดสดและการแชร์หน้าจอทั้งหมด.*$/, 'This session has ended and live streaming is closed. To stream again, please start a new session in Meeting Setup.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถถ่ายทอดสดได้$/, 'Start the Session First to Live Stream'],
    [/^ระบบเปิดกล้องและแชร์หน้าจอถ่ายทอดสดจะเปิดใช้งานเมื่อเริ่ม.*$/, 'Camera streaming and screen sharing are enabled once the session starts. Please start the session first.'],

    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบลงมติ$/, 'Session Ended — Voting Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดการลงมติในวาระทั้งหมด$/, 'This session has ended and voting on all motions is now closed.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถลงมติได้$/, 'Waiting for Session to Start Before Voting'],
    [/^ระบบการลงคะแนนโหวตญัตติจะเปิดให้ใช้งานเมื่อเริ่ม.*$/, 'Voting will open automatically once an administrator starts the session.'],

    [/^(?:การประชุม|กิจกรรม)จบลงแล้ว\s*[—–-]\s*ปิดระบบยกมือขอพูด$/, 'Session Ended — Raise Hand Closed'],
    [/^(?:การประชุม|กิจกรรม)รอบนี้สิ้นสุดลงแล้ว ระบบจึงปิดการส่งคำขอยกมือพูด$/, 'This session has ended and speaker requests are now closed.'],
    [/^ต้องเปิด(?:การประชุม|กิจกรรม)ก่อนจึงจะสามารถยกมือขอพูดได้$/, 'Waiting for Session to Start Before Raising Hand'],
    [/^ระบบส่งคำขอยกมือซักถามจะเปิดให้ใช้งานเมื่อเริ่ม.*$/, 'Raise-hand requests will open automatically once an administrator starts the session.'],

    // Analytics, seating, project filter pills & count badges
    [/^เข้าประชุมจริง\s+(\d+)\s+จาก\s+(\d+)\s+คน\s*\(([^)]+)\)$/, 'Attended $1 of $2 members ($3)'],
    [/^เข้าร่วมจริง\s+(\d+)\s+จาก\s+(\d+)\s+คน\s*\(([^)]+)\)$/, 'Participated $1 of $2 members ($3)'],
    [/^ใช้สิทธิ์แล้ว\s+(\d+)\s+จาก\s+(\d+)\s+คน\s*\(([^)]+)\)$/, 'Voted $1 of $2 members ($3)'],
    [/^ยังไม่มา\s*\((\d+)\)$/, 'Not Checked In ($1)'],
    [/^มาทันเวลา\s*\((\d+)\)$/, 'On Time ($1)'],
    [/^มาสาย\s*\((\d+)\)$/, 'Late ($1)'],
    [/^แจ้งลา\s*\((\d+)\)$/, 'On Leave ($1)'],
    [/^ลาประชุม\s*\((\d+)\)$/, 'On Leave ($1)'],
    [/^ขาดประชุม\s*\((\d+)\)$/, 'Absent ($1)'],
    [/^เห็นด้วย\s*\((\d+)\)$/, 'Approve ($1)'],
    [/^ไม่เห็นด้วย\s*\((\d+)\)$/, 'Reject ($1)'],
    [/^งดออกเสียง\s*\((\d+)\)$/, 'Abstain ($1)'],
    [/^ยังไม่โหวต\s*\((\d+)\)$/, 'Not Voted ($1)'],
    [/^ทุกสาขา\s*\((\d+)\)$/, 'All Majors ($1)'],
    [/^แก้ไขตารางเรียน\s*·\s*(.+)$/, 'Edit Schedule · $1'],
    [/^ภาพรวมเวลาว่างของสมาชิกทั้งหมด\s*\((\d+)\s*คนที่ส่งข้อมูล\s*·\s*คิดสถิติ จ\.\s*–\s*ศ\. 08:00\s*–\s*20:00\)\s*·\s*สีเขียว\s*=\s*ว่างมาก\s*·\s*สีแดง\s*=\s*ติดเรียนเยอะ$/, 'Combined member availability ($1 submitted · stats Mon–Fri 08:00–20:00) · Green = Free · Red = Busy'],
    [/^ไฟล์ตารางเรียนที่บันทึกในระบบหลังบ้าน\s*·\s*(.+)$/, 'Saved Schedule File (Backend) · $1'],
    [/^ทุกชั้นปี\s*\((\d+)\)$/, 'All Years ($1)'],
    [/^อันดับ\s+(\d+)$/, 'Top #$1'],
    [/^อัปโหลดแล้ว\s*·\s*เรียน\s*(\d+)\s*ชม\.\/สัปดาห์$/, 'Uploaded · $1 hrs/wk'],
    [/^มีเรียน\s*(\d+)\s*ชม\.\/สัปดาห์$/, '$1 hrs/wk busy'],
    [/^ว่าง\s+(\d+)\s+คน\s*\((\d+)%\)\s*·\s*ติดเรียน\s+(\d+)\s+คน$/, 'Free $1 ($2%) · Busy $3'],
    [/^วันจันทร์\s*·\s*(.+)$/, 'Monday · $1'],
    [/^วันอังคาร\s*·\s*(.+)$/, 'Tuesday · $1'],
    [/^วันพุธ\s*·\s*(.+)$/, 'Wednesday · $1'],
    [/^วันพฤหัสบดี\s*·\s*(.+)$/, 'Thursday · $1'],
    [/^วันศุกร์\s*·\s*(.+)$/, 'Friday · $1'],
    [/^วันเสาร์\s*·\s*(.+)$/, 'Saturday · $1'],
    [/^วันอาทิตย์\s*·\s*(.+)$/, 'Sunday · $1'],
    [/^ว่าง\s+(\d+)\/(\d+)\s+คน\s*\((\d+)%\)$/, 'Free $1/$2 ($3%)'],
    [/^ว่าง\s+(\d+)\/(\d+)\s+คน$/, 'Free $1/$2'],
    [/^ว่าง\s+(\d+)\s+คน$/, 'Free $1'],
    [/^ติดเรียน\s+(\d+)\s+คน$/, 'Busy $1'],
    [/^สมาชิกที่ว่าง\s*\((\d+)\s*คน\)$/, 'Free Members ($1)'],
    [/^สมาชิกที่ติดเรียน\s*\((\d+)\s*คน\)$/, 'Busy in Class ($1)'],
    [/^รายชื่อสมาชิก\s*\((\d+)\s*คน\)$/, 'Members ($1)'],
    [/^ส่งแล้ว\s+(\d+)\s+คน$/, '$1 submitted'],
    [/^(\d+)%\s*ของกลุ่มที่กรอง$/, '$1% of filtered group'],
    [/^(\d+)\s+ชม\.$/, '$1h'],
    [/^ทั้งหมด\s*\((\d+)\)$/, 'All ($1)'],
    [/^กำลังดำเนินการ\s*\((\d+)\)$/, 'In Progress ($1)'],
    [/^สิ้นสุดแล้ว\s*\((\d+)\)$/, 'Completed ($1)'],
    [/^เตรียมการ\s*\((\d+)\)$/, 'Planning ($1)'],
    [/^สมาชิกทั้งหมด\s+(\d+)\s+คน$/, 'Total $1 members'],
    [/^บัญชีสมาชิกทั้งหมด:\s*(\d+)\s*บัญชี$/, 'Total Member Accounts: $1 accounts'],
    [/^รายการที่อยู่ในวงล้อสุ่ม\s*\((\d+)\s*รายการ\)$/, 'Wheel Entries ($1 items)'],
    [/^(\d+)\s+ฝ่ายงาน$/, '$1 divisions'],
    [/^(\d+)\s+สมาชิก$/, '$1 members'],
    [/^(\d+)\s+เสียง$/, '$1 votes'],
    [/^(\d+)\s+บัญชี$/, '$1 accounts'],
    [/^(\d+)\s+องค์กร$/, '$1 orgs'],
    [/^(\d+)\s+รายการ$/, '$1 items'],
    [/^(\d+)\s+ไฟล์$/, '$1 files'],
    [/^(\d+)\s+โน้ต$/, '$1 notes'],
    [/^(\d+)\s+คน$/, '$1 members'],
    [/^ปี\s+(\d+)$/, 'Year $1']
  ];

  // Safe inline UI token replacements for compound dynamic strings (dates, IDs, counts, member meta)
  // NOTE: Do NOT use \b after Thai characters because JS RegExp \b only matches ASCII word boundaries!
  const INLINE_TOKEN_RULES = [
    [/การประชุมล่าสุด:/g, 'Latest meeting:'],
    [/วันเวลาที่จัด:/g, 'Date & Time:'],
    [/\s*น\.$/g, ''],
    [/บัญชีสมาชิกทั้งหมด:/g, 'Total Member Accounts:'],
    [/กรองตามองค์กร:/g, 'Filter by Org:'],
    [/รายการที่อยู่ในวงล้อสุ่ม\s*\(/g, 'Wheel Entries ('],
    [/(\d+)\s*รายการ\)/g, '$1 items)'],
    [/(\d+)\s*บัญชี(?![\u0E00-\u0E7F])/g, '$1 accounts'],
    [/(\d+)\s*ไฟล์(?![\u0E00-\u0E7F])/g, '$1 files'],
    [/(\d+)\s*คน(?![\u0E00-\u0E7F])/g, '$1 members'],
    [/(\d+)\s*สมาชิก(?![\u0E00-\u0E7F])/g, '$1 members'],
    [/(\d+)\s*ฝ่ายงาน(?![\u0E00-\u0E7F])/g, '$1 divisions'],
    [/(\d+)\s*โน้ต(?![\u0E00-\u0E7F])/g, '$1 notes'],
    [/(\d+)\s*เสียง(?![\u0E00-\u0E7F])/g, '$1 votes'],
    [/\s+บาท(?![\u0E00-\u0E7F])/g, ' THB'],
    [/รหัส\s+([0-9\-]+)/g, 'ID $1'],
    [/\sปี\s+(\d+)/g, ' Year $1'],
    [/\(ตัวเลขเท่านั้น · ห้ามซ้ำ\)/g, '(numbers only · unique)'],
    [/^วันจันทร์(?=\s|$)/, 'Monday'],
    [/^วันอังคาร(?=\s|$)/, 'Tuesday'],
    [/^วันพุธ(?=\s|$)/, 'Wednesday'],
    [/^วันพฤหัสบดี(?=\s|$)/, 'Thursday'],
    [/^วันศุกร์(?=\s|$)/, 'Friday'],
    [/^วันเสาร์(?=\s|$)/, 'Saturday'],
    [/^วันอาทิตย์(?=\s|$)/, 'Sunday'],
    [/\bจันทร์(?![\u0E00-\u0E7F])/g, 'Monday'],
    [/\bอังคาร(?![\u0E00-\u0E7F])/g, 'Tuesday'],
    [/\bพุธ(?![\u0E00-\u0E7F])/g, 'Wednesday'],
    [/\bพฤหัสบดี(?![\u0E00-\u0E7F])/g, 'Thursday'],
    [/\bศุกร์(?![\u0E00-\u0E7F])/g, 'Friday'],
    [/\bเสาร์(?![\u0E00-\u0E7F])/g, 'Saturday'],
    [/\bอาทิตย์(?![\u0E00-\u0E7F])/g, 'Sunday'],
    [/\(เสร็จสิ้นแล้ว\)/g, '(Ended)']
  ];

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'SVG', 'CANVAS', 'TEXTAREA']);

  function translateText(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    const norm = raw.replace(/\s+/g, ' ').trim();
    if (!norm) return raw;

    // Fast skip if string has no Thai characters at all
    if (!/[\u0E00-\u0E7F]/.test(norm)) return raw;

    const leading = raw.match(/^\s*/)[0];
    const trailing = raw.match(/\s*$/)[0];

    if (Object.prototype.hasOwnProperty.call(FULL_DICT, norm)) {
      return leading + FULL_DICT[norm] + trailing;
    }

    for (let i = 0; i < REGEX_RULES.length; i++) {
      const [re, rep] = REGEX_RULES[i];
      if (re.test(norm)) {
        return leading + norm.replace(re, rep) + trailing;
      }
    }

    for (let i = 0; i < PREFIX_RULES.length; i++) {
      const [thPre, enPre] = PREFIX_RULES[i];
      if (norm.startsWith(thPre)) {
        let rest = norm.slice(thPre.length);
        for (let j = 0; j < INLINE_TOKEN_RULES.length; j++) {
          rest = rest.replace(INLINE_TOKEN_RULES[j][0], INLINE_TOKEN_RULES[j][1]);
        }
        return leading + enPre + rest + trailing;
      }
    }

    // Inline structural token pass for mixed dynamic strings (e.g. "รหัส 683380137-8 • ... ปี 2")
    let out = norm;
    for (let j = 0; j < INLINE_TOKEN_RULES.length; j++) {
      out = out.replace(INLINE_TOKEN_RULES[j][0], INLINE_TOKEN_RULES[j][1]);
    }
    if (out !== norm) {
      return leading + out + trailing;
    }

    return raw;
  }

  function processElementAttrs(el, lang) {
    if (!el || el.nodeType !== 1) return;
    if (el.hasAttribute && el.hasAttribute('data-no-i18n')) return;
    const attrs = ['placeholder', 'title', 'aria-label'];
    let saved = origAttrMap.get(el);
    for (let i = 0; i < attrs.length; i++) {
      const attr = attrs[i];
      if (!el.hasAttribute(attr)) continue;
      const cur = el.getAttribute(attr);
      if (lang === 'en') {
        if (!saved) { saved = {}; origAttrMap.set(el, saved); }
        if (!(attr in saved) && /[\u0E00-\u0E7F]/.test(cur || '')) {
          saved[attr] = cur;
        }
        const source = (attr in saved) ? saved[attr] : cur;
        const next = translateText(source);
        if (next !== cur) el.setAttribute(attr, next);
      } else if (saved && (attr in saved)) {
        if (cur !== saved[attr]) el.setAttribute(attr, saved[attr]);
      }
    }
  }

  function processTextNode(node, lang) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || SKIP_TAGS.has(parent.tagName)) return;
    if (parent.closest && parent.closest('[data-no-i18n]')) return;

    const cur = node.nodeValue;
    if (lang === 'en') {
      if (!origTextMap.has(node) && /[\u0E00-\u0E7F]/.test(cur || '')) {
        origTextMap.set(node, cur);
      }
      const source = origTextMap.has(node) ? origTextMap.get(node) : cur;
      const next = translateText(source);
      if (next !== cur) node.nodeValue = next;
    } else if (origTextMap.has(node)) {
      const orig = origTextMap.get(node);
      if (cur !== orig) node.nodeValue = orig;
    }
  }

  function applyTree(root, lang) {
    if (!root) return;
    _isApplying = true;
    try {
      if (root.nodeType === 3) {
        processTextNode(root, lang);
        return;
      }
      if (root.nodeType === 1) {
        processElementAttrs(root, lang);
        if (SKIP_TAGS.has(root.tagName)) return;
      }
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        null
      );
      let curNode;
      while ((curNode = walker.nextNode())) {
        if (curNode.nodeType === 3) {
          processTextNode(curNode, lang);
        } else if (curNode.nodeType === 1) {
          processElementAttrs(curNode, lang);
        }
      }
    } finally {
      _isApplying = false;
    }
  }

  function flushPendingNodes() {
    _rafId = null;
    const lang = getAppLanguage();
    if (lang !== 'en') {
      _pendingNodes.clear();
      return;
    }
    const batch = Array.from(_pendingNodes);
    _pendingNodes.clear();
    batch.forEach((n) => {
      if (n && n.isConnected) applyTree(n, 'en');
    });
  }

  function ensureObserver() {
    if (_observer || typeof MutationObserver === 'undefined' || !document.body) return;
    _observer = new MutationObserver((mutations) => {
      if (_isApplying || getAppLanguage() !== 'en') return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData' && m.target) {
          _pendingNodes.add(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === 1 || n.nodeType === 3) _pendingNodes.add(n);
          });
        }
      }
      if (_pendingNodes.size > 0 && !_rafId) {
        _rafId = requestAnimationFrame(flushPendingNodes);
      }
    });
    _observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function updateLanguageUiControls(lang) {
    document.documentElement.lang = lang;
    if (document.body) document.body.dataset.lang = lang;

    // Sidebar & Auth toggle pills
    document.querySelectorAll('[data-lang-toggle-label]').forEach((el) => {
      el.textContent = lang.toUpperCase();
    });
    const sidebarBtn = document.getElementById('sidebarLangBtn');
    if (sidebarBtn) {
      sidebarBtn.textContent = lang.toUpperCase();
      sidebarBtn.title = lang === 'en' ? 'Switch Language (EN → TH)' : 'เปลี่ยนภาษา (TH → EN)';
    }

    // Settings Modal cards
    const cardEn = document.getElementById('langOptionCard_en');
    const cardTh = document.getElementById('langOptionCard_th');
    const activeCls = 'flex items-center space-x-3 p-4 rounded-xl border-2 border-primary bg-primary/5 transition-all cursor-pointer';
    const idleCls = 'flex items-center space-x-3 p-4 rounded-xl border-2 border-border hover:border-primary/40 bg-card hover:bg-muted/40 transition-all cursor-pointer';
    if (cardEn) cardEn.className = lang === 'en' ? activeCls : idleCls;
    if (cardTh) cardTh.className = lang === 'th' ? activeCls : idleCls;
    const badgeEn = document.getElementById('langActiveCheck_en');
    const badgeTh = document.getElementById('langActiveCheck_th');
    if (badgeEn) badgeEn.classList.toggle('hidden', lang !== 'en');
    if (badgeTh) badgeTh.classList.toggle('hidden', lang !== 'th');
  }

  function setAppLanguage(nextLang, options = {}) {
    const lang = String(nextLang || 'th').toLowerCase() === 'en' ? 'en' : 'th';
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch (e) {}

    updateLanguageUiControls(lang);
    if (document.body) {
      applyTree(document.body, lang);
      if (lang === 'en') ensureObserver();
    }
    if (typeof window.renderAdminAnalyticsChart === 'function') {
      try { window.renderAdminAnalyticsChart(); } catch (e) {}
    }

    if (!options.silent && typeof window.showToast === 'function') {
      window.showToast(
        lang === 'en' ? 'Language switched to English (EN)' : 'เปลี่ยนภาษาเป็น ภาษาไทย (TH) แล้ว',
        'success'
      );
    }
  }

  function toggleAppLanguage() {
    const next = getAppLanguage() === 'en' ? 'th' : 'en';
    setAppLanguage(next);
  }

  function initI18n() {
    const lang = getAppLanguage();
    updateLanguageUiControls(lang);
    if (lang === 'en' && document.body) {
      applyTree(document.body, 'en');
      ensureObserver();
      // Re-apply once after initial async renders settle
      setTimeout(() => {
        if (getAppLanguage() === 'en' && document.body) applyTree(document.body, 'en');
      }, 600);
    }
  }

  window.getAppLanguage = getAppLanguage;
  window.setAppLanguage = setAppLanguage;
  window.toggleAppLanguage = toggleAppLanguage;
  window.ComsanI18n = {
    getLanguage: getAppLanguage,
    setLanguage: setAppLanguage,
    toggleLanguage: toggleAppLanguage,
    translateText,
    applyTree
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initI18n);
  } else {
    initI18n();
  }
})();
