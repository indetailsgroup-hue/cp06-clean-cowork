# CLAUDE.md — โคตรไทย 2 · Master PDI ERP System

> Cloud Kitchen ERP + Phytochemical PDI Hub สำหรับ Cloud Kitchen บางนา/สมุทรปราการ
> เป้าหมายหลัก: รักษา GP ≥ 62% ทุก SKU + ควบคุมคุณภาพเครื่องแกงระดับโมเลกุล

---

## 1. Project Overview

**โคตรไทย 2** คือระบบ ERP + PDI (Physical Data Interface) สำหรับ Cloud Kitchen
ที่ผลิตเครื่องแกงไทยมาตรฐาน (CP-01 ถึง CP-06) และจัดส่งอาหาร Delivery-first
ในพื้นที่บางนา–สมุทรปราการ

กลุ่มผู้ใช้หลัก: เชฟ, ผู้จัดการครัว, ผู้บริหาร (ไม่จำเป็นต้องมีทักษะ IT)

ข้อจำกัดสำคัญ:
- GP ต้องไม่ต่ำกว่า 62% ทุก SKU — ถ้า GP ต่ำกว่านี้ต้อง flag ทันที
- ระบบต้องรองรับ HACCP / GMP 420 ของประเทศไทย
- UI ต้องใช้งานได้ในสภาพแวดล้อมครัวที่วุ่นวาย (มือเปื้อน, หน้าจอเล็ก)

---

## 2. Tech Stack

```
Framework:    React 19 + TypeScript (strict mode)
Styling:      Tailwind CSS — core utility classes เท่านั้น (ไม่มี compiler)
Charts:       Recharts (AreaChart, PieChart, BarChart)
Icons:        lucide-react@0.383.0
Database:     Supabase (Row Level Security เปิดอยู่เสมอ)
State:        React useState / useEffect / useRef — ห้ามใช้ Redux
```

ห้ามใช้: Redux, Material UI, Ant Design, styled-components
ห้ามใช้ `any` ใน TypeScript — ต้องระบุ type ให้ครบทุกจุด

---

## 3. Architecture

```
src/
├── components/          # Shared UI (Card, FormModal, TimerRing)
├── features/
│   ├── dashboard/       # KPI cards + Area chart
│   ├── master_sauce/    # PDI Hub CP-01–CP-06 (หัวใจระบบ)
│   ├── lab_analysis/    # Yield calculator + PieChart
│   ├── ai_sop/          # AI chat + Sous Vide SOP table
│   └── [tab_name]/      # แต่ละ tab ใน menuItems[]
├── data/
│   ├── CP_DATABASE      # เครื่องแกง CP-01–CP-06 (source of truth)
│   ├── ingredientsData  # วัตถุดิบ 68+ รายการ พร้อม costPerUse
│   └── [domain]Data     # sales, inventory, purchase, menu, recipe
└── types/               # Interface ทุกตัว (Ingredient, CurryPaste ฯลฯ)
```

**Decision rules:**
- Feature ใหม่ → สร้าง `features/{tab_name}/` ก่อนเสมอ
- API calls / data fetching → `lib/` เท่านั้น
- ห้าม side effects ใน UI components
- โค้ดใหม่ไปใน tab ที่มีอยู่แล้ว → แก้ไฟล์เดิมก่อน อย่าสร้างใหม่

---

## 4. Coding Conventions

```typescript
// ✅ Named exports เท่านั้น
export function MasterSauceTab() { ... }

// ✅ TypeScript strict — ระบุ type ทุกจุด
const [selectedCP, setSelectedCP] = useState<string>('CP-01');

// ✅ async/await เท่านั้น — ห้าม .then().catch()
const data = await fetchIngredients();

// ✅ Component ไม่เกิน 200 บรรทัด — ถ้าเกินให้แตก sub-component

// ✅ Thai naming ใน data layer ได้ เช่น name_th, name_en
// ✅ English naming ใน logic/function เสมอ
```

Error handling: ทุก async operation ต้องมี try/catch และ user-facing error message เป็นภาษาไทย

---

## 5. UI & Design System

สีหลัก: `#2D5A27` (เขียวป่าลึก) — ใช้สำหรับ primary action และ active state

```
Border radius:  rounded-[2rem] สำหรับ Card หลัก
                rounded-xl สำหรับ button, input, badge
Spacing:        8px rhythm (gap-2, gap-4, gap-6, gap-8)
Background:     #F8F9F5 (page), white (card)
Font weight:    font-black สำหรับ metric/number
                font-bold สำหรับ label/heading
```

Component ที่ใช้งานอยู่แล้ว (อย่าสร้างซ้ำ):
- `<Card>` — wrapper ทุก section
- `<FormModal>` — modal เพิ่ม/แก้ไขข้อมูล (รองรับ dynamic-ingredients)
- `<TimerRing>` — SVG timer 300s สำหรับ Assembly phases

ทุก interactive element ต้องมี: hover state + disabled state + transition-colors

---

## 6. Content & Copy

ภาษา: ไทยสำหรับ UI label / ข้อความผู้ใช้, อังกฤษสำหรับ technical term

```
✅ "บันทึกการแก้ไข"  ❌ "Save Edit"
✅ "ต้นทุนต่อหน่วย (฿)"  ❌ "Unit cost (THB)"
✅ "GP 64.8%"  ❌ "Gross Profit Margin: 64.8 percent"
```

ราคา: แสดงเป็น `฿1,290` เสมอ (ไม่ใช้ THB, ไม่ใช้ Baht)
หน่วยน้ำหนัก: g / kg — ไม่ใช้ gram หรือ kilogram
SHU range: `50,000–100,000 SHU` (ใช้ en-dash, มี comma)
ค่าเคมี: pH ทศนิยม 1 ตำแหน่ง, Brix ทศนิยม 1 ตำแหน่ง, GP% ไม่มีทศนิยม

---

## 7. Testing & Quality

Checklist ก่อนถือว่า task สมบูรณ์:
- [ ] TypeScript ไม่มี error (`tsc --noEmit`)
- [ ] ไม่มี `any` ใหม่เพิ่มเข้ามา
- [ ] Component ใหม่มี default props หรือ fallback ทุก case
- [ ] ตัวเลข GP ที่แสดงใน Dashboard คำนวณจาก `(ราคาขาย - true_cost) / ราคาขาย × 100`
- [ ] CCP (Critical Control Points) แสดงครบทุก paste ที่มีการกำหนดไว้ใน `CP_DATABASE`

Yield calculation ต้องใช้สูตร:
```
True Cost = Raw Cost ÷ Yield%
GP% = (Selling Price − True Cost) / Selling Price × 100
Net Yield = Raw Weight × yield_index
```

---

## 8. File Placement

```
UI primitive ใหม่          → components/ui/
Feature tab ใหม่            → features/{tab_name}/index.tsx
Data constants              → data/{domain}.ts
Type definitions            → types/{domain}.ts
Static assets (HTML SOP)   → assets/
```

ก่อนสร้างไฟล์ใหม่: ตรวจสอบว่ามี component ที่แก้ไขได้อยู่แล้วหรือไม่

---

## 9. Safety Rules — ห้ามแตะโดยไม่มี explicit request

| Zone | ไฟล์ / ส่วน | เหตุผล |
|------|------------|--------|
| 🔴 LOCKED | `CP_DATABASE` (CP-01–CP-06) | สูตรเครื่องแกงมาตรฐาน — แก้ผิดกระทบ HACCP |
| 🔴 LOCKED | `ASSEMBLY_PHASES` (300s timer) | ลำดับการประกอบอาหาร — ผิดลำดับอาจเกิด food safety issue |
| 🔴 LOCKED | `yieldStandards` | ค่า Yield% มาตรฐาน — ส่งผลต่อการคำนวณ GP ทั้งระบบ |
| 🟡 FLAG | Supabase schema | แก้ได้ แต่ต้อง flag และรอ approval ก่อน |
| 🟡 FLAG | `ingredientsData` costPerUse | ราคาต้นทุน — ต้องอัปเดตพร้อมวันที่อ้างอิงเสมอ |

ถ้า task ต้องแตะ zone สีแดง: หยุดและถามก่อนทำเสมอ

---

## 10. Commands

```bash
# Development
npm run dev          # → localhost:3000

# Type checking
npx tsc --noEmit     # ต้องผ่านก่อน commit

# Build
npm run build

# Preview production build
npm run preview
```

Environment ที่ต้องการ:
```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

หมายเหตุ: ไฟล์ `.env` มีอยู่แล้วใน `.gitignore` — ห้าม hardcode ค่าใดๆ ลงใน source code

---

## 11. Security Rules 🛡️

**ห้ามทำเด็ดขาด — ทุกกรณี:**

```
❌ ห้าม commit ไฟล์ .env หรือไฟล์ที่มี key/secret ใดๆ
❌ ห้าม console.log ข้อมูล user, token, หรือ Supabase response โดยตรง
❌ ห้าม hardcode SUPABASE_URL, ANON_KEY, หรือ SECRET_KEY ในโค้ด
❌ ห้าม bypass Row Level Security ของ Supabase — ทุก query ผ่าน RLS เสมอ
❌ ห้าม expose สูตรเครื่องแกง (CP_DATABASE) ผ่าน public API endpoint
```

**ข้อมูลที่ถือว่า sensitive ในระบบนี้:**
- สูตรเครื่องแกง CP-01–CP-06 (ความลับทางการค้า)
- ต้นทุนวัตถุดิบ (`costPerUse`) และ GP% จริง
- ข้อมูลยอดขายรายวัน
- Supabase credentials ทุกประเภท

**ถ้าต้องการ log เพื่อ debug:**
```typescript
// ✅ Log เฉพาะ ID หรือ status
console.log('Batch saved:', batchId, status);

// ❌ ห้าม log ข้อมูลจริง
console.log('Batch data:', fullBatchObject);
```

---

## ข้อมูลอ้างอิงสำคัญ

หากต้องการข้อมูลเพิ่มเติมเกี่ยวกับ domain knowledge ให้ดูที่:

- **เคมีเครื่องแกง / HACCP limits** → `CP_DATABASE` และ `ASSEMBLY_PHASES` ใน source
- **Yield standards** → `yieldStandards` array (Y-01 ถึง Y-05)
- **ราคาวัตถุดิบ** → `ingredientsData` (อ้างอิงจากตลาดไท/สี่มุมเมือง ณ 31/03/2569)
- **มาตรฐาน pH/Brix** → `target_ph` และ `target_brix` ใน `CurryPaste` interface
- **VOC profiles / antioxidant data** → `VOC_PROFILES` และ `ANTIOXIDANT_DATA`

---

*อัปเดตล่าสุด: 02/04/2569 | Version: 2.0*
*อัปเดตไฟล์นี้ทุกครั้งที่: เพิ่ม library ใหม่, เปลี่ยน GP guardrail, เพิ่ม CP ใหม่*