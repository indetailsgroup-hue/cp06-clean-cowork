import type { TaxonomyFrameworkRow, YieldStandard } from '../../types';

export const yieldStandards: YieldStandard[] = [
  {id:'Y-01',ingredient:'อกไก่',process:'Sous Vide (74°C, 2h)',yieldPercent:85,rawCost:65},
  {id:'Y-02',ingredient:'หมูสันคอ',process:'Sous Vide (71°C, 24h)',yieldPercent:78,rawCost:140},
  {id:'Y-03',ingredient:'เนื้อวัวน่อง',process:'Sous Vide (63°C, 48h)',yieldPercent:70,rawCost:280},
  {id:'Y-04',ingredient:'พริกแกง (ผัดลดน้ำ)',process:'Reduction (Stir-fry)',yieldPercent:60,rawCost:120},
  {id:'Y-05',ingredient:'ปลากะพง',process:'Sous Vide (63°C, 45m)',yieldPercent:90,rawCost:180},
];

export const taxonomyFramework: TaxonomyFrameworkRow[] = [
  {
    storage: 'สด (Fresh)',
    main: 'ผัก และผลไม้',
    subs: ['ผักสด', 'สลัด', 'ผลไม้ท้องถิ่น', 'ผลไม้นำเข้า'],
    examples: ['ผักคะน้า', 'พริกสด', 'สลัดมิกซ์', 'มะนาว'],
  },
  {
    storage: 'แช่เย็น (Chilled)',
    main: 'เนื้อหมู / ไก่ / วัว / นมไข่ชีส',
    subs: ['Pork', 'Poultry', 'Beef', 'Dairy/Eggs/Cheese'],
    examples: ['เนื้อหมูส่วนสะโพก', 'น่องไก่เลาะกระดูก', 'นมสด', 'ไข่ไก่'],
  },
  {
    storage: 'แช่แข็ง (Frozen)',
    main: 'อาหารทะเล / อาหารพร้อมปรุง',
    subs: ['Seafood', 'Ready to Cook/Eat'],
    examples: ['หอยแมลงภู่ครึ่งฝา', 'เฟรนช์ฟรายส์', 'ติ่มซำแช่แข็ง'],
  },
  {
    storage: 'อุณหภูมิห้อง (Room Temp)',
    main: 'เบเกอรี่ / เครื่องปรุง / เครื่องเทศ / เส้น / ซอส',
    subs: ['Bakery', 'Seasoning', 'Spices', 'Noodles', 'Sauces'],
    examples: ['แป้งสาลี', 'น้ำปลา', 'พริกไทยป่น', 'ซอสปรุงรส'],
  },
];

export const integrationRoadmap: string[] = [
  '1) Data Cleansing & Mapping: จับคู่ข้อมูลผู้จำหน่ายเข้าหมวด Storage > Main > Sub',
  '2) Global Coding & Yield Defaults: ผูกรหัสมาตรฐาน + ค่า Yield เริ่มต้นตามชนิดวัตถุดิบ',
  '3) Ledger + Recipe Linking: เชื่อมต้นทุนวัตถุดิบไปบัญชีและสูตรอาหารเพื่อคำนวณ COGS',
  '4) Continuous Refinement: ปรับค่าจริงจากการใช้งานหน้างานเพื่อยกระดับความแม่นยำ',
];