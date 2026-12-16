# Rules & Workflow for comsan-meeting-system

## Git Push Workflow
- **Automatic GitHub Push**:
  - เมื่อผู้ใช้สั่งให้แก้ไขไฟล์ หรือเพิ่ม/ลบ/ปรับปรุงโค้ดในโปรเจกต์นี้ เมื่อทำการแก้ไขเสร็จแล้วให้รัน `git add`, `git commit` (ระบุข้อความอธิบายสิ่งที่แก้ไขอย่างชัดเจน) และ `git push origin main` ขึ้น GitHub ให้โดยอัตโนมัติทันที
  - เมื่อผู้ใช้แจ้งว่าตนเองได้แก้ไขไฟล์แล้ว และต้องการให้พุช ให้ตรวจสอบ `git status`, ทำการ stage, commit และ push ขึ้น GitHub ทันที
  - แจ้งสถานะการ push ให้ผู้ใช้ทราบหลังจากเสร็จสิ้นทุกครั้ง

## Continuous Verification, Bug Testing & UX/UI Consistency Rule
- **Mandatory Post-Edit QA & Self-Testing**:
  - ทุกครั้งหลังแก้ไขหรือเพิ่มฟีเจอร์ ต้องตรวจสอบความถูกต้องของงานเสมอ ทั้งการรัน `node --check` เช็ค syntax, ตรวจสอบการซิงก์ไฟล์ระหว่าง root กับ `public/`, ตรวจสอบ console errors / runtime bugs และทดสอบการใช้งานจริง (ทั้ง Desktop และ Mobile รวมถึงโหมดสว่างและมืด)
  - ตรวจสอบความสม่ำเสมอของ **UX/UI (Design Consistency)** ให้เข้ากันทั้งเว็บ: ความสูงและขอบโค้งของปุ่ม/input/select (`rounded-full`, `h-10`), ความโค้งของการ์ด (`rounded-2xl` / `24px`), ระยะห่าง (`gap`), คอนทราสต์ตัวอักษรใน Light/Dark mode, และไม่ให้มีการยิง request ซ้ำหรือ DOM กระพริบ
  - หากตรวจพบบัค จุดไม่สม่ำเสมอ หรือปัญหาใดๆ ให้ **รายงานให้ผู้ใช้ทราบอย่างชัดเจนและดำเนินการแก้ไขให้ทันที** พร้อมทดสอบซ้ำจนเรียบร้อยก่อนสรุปงานทุกครั้ง
