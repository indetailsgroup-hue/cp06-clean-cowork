# โคตรไทย 2 · Master PDI ERP System

React 19 + TypeScript สำหรับหน้าจอ ERP / PDI ของ Cloud Kitchen ที่ใช้ตรวจสถานะ GP, yield และ CCP ของเครื่องแกงมาตรฐาน CP-01 ถึง CP-06

## สถานะปัจจุบัน

- มีหน้าแดชบอร์ดสำหรับดู guardrail `GP ≥ 62%`
- มีหน้า Master Sauce สำหรับดูรายละเอียดเครื่องแกงแต่ละสูตร
- รองรับ `npm run lint` และ `npm run build`

## คำสั่งใช้งาน

ข้อกำหนดเบื้องต้น: Node.js

1. ติดตั้ง dependency

```bash
npm install
```

2. เปิด dev server

```bash
npm run dev
```

3. ตรวจ TypeScript

```bash
npm run lint
```

4. สร้าง production build

```bash
npm run build
```

## หมายเหตุ

- ถ้า `tsc` พังที่ `node_modules/@types/node/worker_threads.d.ts` ให้รัน `npm install @types/node@22.14.0 --save-dev`
- โปรเจ็กต์นี้ยังไม่มีชุดข้อมูลต้นทุนวัตถุดิบจริง จึงยังไม่คำนวณ `True Cost` ระดับ production ได้
