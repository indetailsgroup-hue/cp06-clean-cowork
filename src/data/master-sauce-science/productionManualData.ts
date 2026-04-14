import type { AssemblyPhase } from '../../types';

export type ProductionManualAudience = 'central' | 'branch';

export interface ProductionManualPrinciple {
  id: string;
  title: string;
  summary: string;
  details: string[];
}

export interface ProductionManualIngredient {
  name: string;
  amount: string;
  note?: string;
}

export interface ProductionManualStep {
  label: string;
  temp: string;
  duration: string;
  action: string;
  science?: string;
}

export interface ProductionManualIssue {
  issue: string;
  action: string;
}

export interface ProductionManualModule {
  id: string;
  code: string;
  title: string;
  subtitle?: string;
  linkedPasteIds: string[];
  keyCompounds: string[];
  mechanism: string;
  batchLabel?: string;
  ingredients?: ProductionManualIngredient[];
  sopSteps?: ProductionManualStep[];
  criticalStep?: string;
  troubleshooting?: ProductionManualIssue[];
  shelfLife?: string;
  note?: string;
}

export interface SousVideMatrixRow {
  protein: string;
  temp: string;
  duration: string;
  mechanism: string;
  internalTemp: string;
  /** Two-step protocol description (BATCH-34: Hasani et al. 2022) */
  protocol?: string;
}

export interface BranchComponentSlot {
  slot: 'A' | 'B' | 'C' | 'D';
  label: string;
  code: string;
  description: string;
}

export interface BranchTimelineStep {
  range: string;
  action: string;
  temp: string;
}

export interface BranchMenuManual {
  id: string;
  name: string;
  pasteId: string;
  assemblyWindow: string;
  serviceGoal: string;
  finishStandard: string;
  packaging: string;
  components: BranchComponentSlot[];
  timeline?: BranchTimelineStep[];
  quickRules: string[];
}

export interface ProductionComponentReference {
  code: string;
  category: 'broth' | 'protein' | 'vegetable' | 'top-note';
  title: string;
  target: string;
  summary: string;
}

export const PRODUCTION_MANUAL_PRINCIPLES: ProductionManualPrinciple[] = [
  {
    id: 'decoupled-production-architecture',
    title: 'Decoupled Production Architecture',
    summary: 'Workflow แกงส้มใต้ถูกแยกเป็น 3 เอกสารหลักที่ทำงานคู่ขนานกัน แล้วมาบรรจบกันใน 5-Minute Assembly เพื่อให้ Assembler แค่ตัก + รวม + seal โดยไม่ต้องปรุงรสหน้างาน',
    details: [
      'เอกสาร 1 = Curry Paste สร้าง Base Note ด้วย Capsanthin, Capsaicin และ Curcumin ตามลำดับการตำที่ตายตัว',
      'เอกสาร 2 = Master Sauce สกัด Fish Fumet, รับ Curry Paste, ปรับ Triple Acid จาก Garcinia atroviridis และ hold ที่ 70-80°C ใน Bain-marie',
      'เอกสาร 3 = Protein + Vegetable Prep ใช้ Sous Vide + Par-cooking + Ice Bath เพื่อให้ของทุกชิ้นรอ assembly ที่ <= 4°C',
      'Assembler ไม่ใช่ Cook: หน้างานมีหน้าที่ re-thermalize, ใส่ Top Note (Limonene + Citronellal), seal และส่งออกภายใน 5 นาทีเท่านั้น',
    ],
  },
  {
    id: 'note-classification',
    title: 'Note Classification (VOC Management)',
    summary: 'จัดกลิ่นและ body ของน้ำแกงแบบ Base / Middle / Top Note เพื่อควบคุม aroma release ตั้งแต่เปิดภาชนะจน aftertaste',
    details: [
      'Base Note: Capsaicin (พริก) + Curcumin (ขมิ้น) ให้ความเผ็ดร้อนยาวนานและสีส้มทองประจำสูตร',
      'Middle Note: Astaxanthin (มันกุ้ง) + S-allylcysteine (กระเทียมไม่ทุบ) สร้าง body และความนัวเชิงลึก',
      'Top Note: Citral (น้ำมะนาว) + Volatile Esters (กระท้อน/ส้มแขก) ทำให้กลิ่นพุ่งทันทีที่เปิดภาชนะ',
    ],
  },
  {
    id: 'phytochemical-mechanisms',
    title: 'Phytochemical Mechanisms',
    summary: 'ใช้กลไกพฤกษเคมีเพื่อดึงน้ำมันหอม, ลดความขม, และสร้างปลายเปรี้ยวหลายชั้นอย่างควบคุมได้',
    details: [
      'NaCl Abrasive Agent: เกลือช่วยขัดผิวพืชและทำลาย cell wall ให้ oil extraction มีประสิทธิภาพกว่าการปั่นด้วยใบมีด',
      'Alliinase Inhibition: กระเทียมทั้งกลีบในสต็อกช่วยเลี่ยงการเกิด Allicin ขม และได้ S-allylcysteine ที่หวานนวลแทน',
      'Triple Acid Blending: ผสาน Citric, Tartaric, และ Malic acid เพื่อสร้าง sourness aftertaste ที่ซับซ้อนและกลมกล่อม',
    ],
  },
  {
    id: 'global-guardrails',
    title: 'Global Guardrails',
    summary: 'กฎทั้งระบบที่ห้ามพลาดไม่ว่าจะแพลนที่ครัวกลางหรือ finishing ที่ครัวสาขา',
    details: [
      'Rapid Cooling หลัง Sous Vide: Ice Bath ทันที 30 นาที จนอุณหภูมิแกนกลาง < 5°C เพื่อคุมความเสี่ยง Clostridium botulinum',
      'กฎกระเทียม: ห้ามทุบกระเทียมลงสต็อกเด็ดขาด เพราะสต็อกขมเท่ากับต้องทิ้งทั้ง batch',
      'กฎมะนาว: บีบหลังปิดไฟเสมอ เพื่อลดความขมจาก thermal isomerization',
      'สีมาตรฐาน: น้ำแกงต้องเป็นสีส้มทองสดใส ไม่ใช่เหลืองซีดหรือแดงคล้ำ',
    ],
  },
];

export const PRODUCTION_SOUS_VIDE_MATRIX: SousVideMatrixRow[] = [
  {
    protein: 'กุ้งขาว (Peeled)',
    temp: '63.0°C',
    duration: '30 นาที',
    mechanism: 'Myosin set + Residue heat control สำหรับ crustacean protein',
    internalTemp: '63°C',
    protocol: 'Single-step',
  },
  {
    protein: 'ปลากะพง (Fillet)',
    temp: '63.0°C',
    duration: '45 นาที',
    mechanism: 'Myosin denaturation แบบอ่อนเพื่อล็อกเนื้อปลาให้ฉ่ำแต่ผ่าน HACCP',
    internalTemp: '63°C',
    protocol: 'Single-step',
  },
  {
    protein: 'อกไก่',
    temp: '50°C → 74°C',
    duration: '60 + 60 นาที (รวม 120 นาที)',
    mechanism: 'Step 1: Desmin degradation 50°C/60min (เนื้อนุ่ม) → Step 2: Pasteurisation 74°C/60min (Salmonella 7D). Two-step ให้เนื้อนุ่มกว่า one-step (Hasani et al. 2022, BATCH-34)',
    internalTemp: '74°C (Step 2)',
    protocol: 'Two-step (BATCH-34)',
  },
  {
    protein: 'หมูสันคอ',
    temp: '50°C → 71°C',
    duration: '60 + 90 นาที (รวม 150 นาที)',
    mechanism: 'Step 1: Desmin degradation 50°C/60min → Step 2: Collagen softening + lethality 71°C/90min. C. perfringens validated safe equivalent to one-step (Hasani et al. 2022, BATCH-34)',
    internalTemp: '71°C (Step 2)',
    protocol: 'Two-step (BATCH-34)',
  },
  {
    protein: 'เนื้อวัวน่อง',
    temp: '63.0°C',
    duration: '12–24 ชั่วโมง',
    mechanism: 'Collagen → Gelatin conversion (low & slow). Proteolysis เต็มที่ — single step เพียงพอเพราะเวลานานพอ',
    internalTemp: '63°C',
    protocol: 'Single-step (low & slow)',
  },
];

export const PRODUCTION_COMPONENT_REFERENCES: ProductionComponentReference[] = [
  {
    code: 'CB-01-CENTRAL',
    category: 'broth',
    title: 'Central Sour Curry Base',
    target: 'Hold 70-80°C',
    summary: 'Central sour-curry base for CP-01 fish line with clear broth behavior and no finish seasoning at branch level.',
  },
  {
    code: 'CB-01',
    category: 'broth',
    title: 'Southern Sour Master Sauce',
    target: 'Hold 70-80°C',
    summary: 'Master sauce for CP-02 branch lines built from the southern sour curry workflow.',
  },
  {
    code: 'CB-02',
    category: 'broth',
    title: 'Panang Creamy Base',
    target: 'Hold 70-80°C',
    summary: 'Tight glossy panang base designed for gentle simmer and late kaffir finish.',
  },
  {
    code: 'CB-03',
    category: 'broth',
    title: 'Massaman Broth / Oil-Split Base',
    target: 'Reheat 95-100°C before paste bloom',
    summary: 'Massaman broth that must return to a controlled glossy oil layer before CP-04 is integrated.',
  },
  {
    code: 'CB-04',
    category: 'broth',
    title: 'Karee Curry Broth Base',
    target: 'Hold 70-80°C',
    summary: 'Curry broth base for CP-03 with warm-spice body and potato-friendly viscosity.',
  },
  {
    code: 'CB-06',
    category: 'broth',
    title: 'Green Curry Coconut Base',
    target: 'Gentle simmer 88-95°C',
    summary: 'Creamy green-curry base that must protect emulsion and color during reheat.',
  },
  {
    code: 'SV-FISH-63',
    category: 'protein',
    title: 'Fish Sous-Vide Pack',
    target: '63°C core',
    summary: 'Generic fish sous-vide pack for the CP-01 branch fish line.',
  },
  {
    code: 'SV-SEABASS-63',
    category: 'protein',
    title: 'Sea Bass Sous-Vide Pack',
    target: '63°C core / 45 minutes',
    summary: 'White sea bass sous-vide pack for CP-02 branch assembly.',
  },
  {
    code: 'SV-SHRIMP-63',
    category: 'protein',
    title: 'River Shrimp Sous-Vide Pack',
    target: '63°C core / 30 minutes',
    summary: 'Shrimp sous-vide pack sized for CP-02 river prawn service.',
  },
  {
    code: 'SV-SNAKEHEAD-63',
    category: 'protein',
    title: 'Snakehead Fish Sous-Vide Pack',
    target: '63°C core / 40 minutes',
    summary: 'Snakehead fish sous-vide pack for the CP-02 fish branch line.',
  },
  {
    code: 'SV-PORK-RIB-71',
    category: 'protein',
    title: 'Pork Rib Sous-Vide Pack',
    target: '71°C core / 120 minutes',
    summary: 'Pork rib sous-vide pack for the CP-02 rib branch line.',
  },
  {
    code: 'SV-CHICKEN-74',
    category: 'protein',
    title: 'Chicken Breast Sous-Vide Pack',
    target: '74°C core',
    summary: 'Chicken sous-vide pack used across CP-03, CP-05, and CP-06 branch lines.',
  },
  {
    code: 'SV-BEEF-63',
    category: 'protein',
    title: 'Beef Sous-Vide Pack',
    target: '63°C core',
    summary: 'Beef sous-vide pack for CP-04 Massaman branch service.',
  },
  {
    code: 'VG-WHITE-RADISH-HARD',
    category: 'vegetable',
    title: 'White Radish Hard-Veg Pack',
    target: 'Par-cooked + rapid chill',
    summary: 'Hard radish component for CP-01 branch finishing.',
  },
  {
    code: 'VG-PAPAYA-HARD',
    category: 'vegetable',
    title: 'Green Papaya Hard-Veg Pack',
    target: 'Par-cooked + CaCl2 0.1%',
    summary: 'Hard papaya component for CP-02 sea bass line.',
  },
  {
    code: 'VG-LONGBEAN-MED',
    category: 'vegetable',
    title: 'Long Bean Medium-Veg Pack',
    target: 'Par-cooked + ice bath',
    summary: 'Medium-texture long-bean component for the CP-02 shrimp line.',
  },
  {
    code: 'VG-CARROT-HARD',
    category: 'vegetable',
    title: 'Carrot Hard-Veg Pack',
    target: 'Par-cooked + CaCl2 0.1%',
    summary: 'Hard carrot component for the CP-02 snakehead line.',
  },
  {
    code: 'VG-DAIKON-HARD',
    category: 'vegetable',
    title: 'Daikon Hard-Veg Pack',
    target: 'Par-cooked + CaCl2 0.1%',
    summary: 'Hard daikon component for the CP-02 pork-rib line.',
  },
  {
    code: 'VG-POTATO-MED',
    category: 'vegetable',
    title: 'Potato Medium-Veg Pack',
    target: 'Par-cooked + chill',
    summary: 'Potato component used in CP-03 and CP-04 branch assembly.',
  },
  {
    code: 'VG-THAI-EGGPLANT',
    category: 'vegetable',
    title: 'Thai Eggplant Pack',
    target: 'PPO-inhibited before service',
    summary: 'Thai eggplant component for CP-06 branch assembly.',
  },
  {
    code: 'TN-HERB-FISH',
    category: 'top-note',
    title: 'Fish-Herb Top Note',
    target: '<=45 seconds on heat',
    summary: 'Fingerroot plus coriander finish for the CP-01 fish line.',
  },
  {
    code: 'TN-BASIL-KAFFIR',
    category: 'top-note',
    title: 'Basil + Kaffir Finish',
    target: '<=60 seconds on heat',
    summary: 'Shared basil and kaffir finish for the CP-02 sour-curry family.',
  },
  {
    code: 'TN-KAFFIR',
    category: 'top-note',
    title: 'Kaffir Leaf Finish',
    target: '<=45 seconds on heat',
    summary: 'Late kaffir finish for CP-05 panang service.',
  },
];

const productionComponentReferenceMap = new Map(
  PRODUCTION_COMPONENT_REFERENCES.map((reference) => [reference.code, reference]),
);

const productionModules: ProductionManualModule[] = [
  {
    id: 'doc-01-cp-02-curry-paste',
    code: 'เอกสาร 1',
    title: 'เครื่องแกงส้มใต้ (CP-02 Southern Sour Curry Paste)',
    subtitle: 'Curry Paste · Batch 10 kg · ลำดับการตำตายตัว',
    linkedPasteIds: ['CP-02'],
    keyCompounds: ['Curcumin', 'Capsanthin', 'Capsaicin', 'Quercetin', 'Pyrazines'],
    mechanism: 'สาย Curry Paste มีหน้าที่สร้าง base note และสีส้มทองของระบบแกงส้มใต้ โดยต้องทำตามลำดับ พริก+เกลือ -> ขมิ้น -> หอมแดง+กระเทียมเผา -> กะปิเผาเสมอ',
    batchLabel: 'Batch 10 kg / วัน',
    ingredients: [
      { name: 'พริกขี้หนูแห้ง', amount: '4,000 g' },
      { name: 'หอมแดง', amount: '2,500 g' },
      { name: 'ขมิ้นสดอายุ 8-12 เดือน', amount: '1,500 g', note: 'Curcumin สูงสุดในช่วงอายุนี้เท่านั้น' },
      { name: 'กระเทียมเผา', amount: '500 g', note: 'Maillard + Allicin line ให้หวานนวลกว่ากระเทียมดิบ' },
      { name: 'กะปิเผา', amount: '500 g' },
      { name: 'เกลือทะเล', amount: '500 g' },
    ],
    sopSteps: [
      {
        label: '1',
        temp: '<=25°C',
        duration: '5 นาที',
        action: 'ตำพริกขี้หนูแห้ง + เกลือทะเลก่อนเสมอ',
        science: 'NaCl ทำหน้าที่เป็น Abrasive Agent ขัดผิวพริกให้ Capsanthin และ Capsaicin ออกมาเป็น base note สีแดงเข้มอย่างสม่ำเสมอ',
      },
      {
        label: '2',
        temp: '<=25°C',
        duration: '8 นาที',
        action: 'ใส่ขมิ้นสดอายุ 8-12 เดือน และรวมเนื้อพริกให้เป็น paste เดียวกัน',
        science: 'Curcumin แตกตัวจาก cell wall ของขมิ้นและจับกับ oil phase จากพริก ทำให้ middle note สีเหลืองทองไม่ดรอประหว่างต้ม',
      },
      {
        label: '3',
        temp: '<=25°C',
        duration: '5 นาที',
        action: 'ใส่หอมแดง + กระเทียมเผา แล้วตำจนเนื้อเริ่มเหนียวรวมกัน',
        science: 'Quercetin จากหอมแดงช่วยสร้าง polysaccharides ให้ body ส่วน Allicin + Maillard notes จากกระเทียมเผาให้รสหวานนวลแทนความฉุนดิบ',
      },
      {
        label: '4',
        temp: '<=25°C',
        duration: '2 นาที',
        action: 'ใส่กะปิเผาเป็นลำดับสุดท้ายเท่านั้น',
        science: 'Pyrazines จากกะปิเผาระเหยง่ายมาก การใส่ท้ายสุดช่วยกักกลิ่นปิ้งหอมและป้องกันความเหนียวเคลือบผิวพริกเร็วเกินไป',
      },
    ],
    criticalStep: 'ห้ามใส่กะปิเผาพร้อมพริกใน Step 1; ถ้าทำผิด ความเหนียวของกะปิจะเคลือบผิวพริก ทำให้พริกไม่แหลก สีส้มทองไม่สม่ำเสมอ และน้ำแกงซีดทั้ง batch',
    troubleshooting: [
      {
        issue: 'เครื่องแกงสีหม่นหรือเนื้อหยาบ',
        action: 'ย้อนเช็กลำดับ Step 1 ว่า NaCl ต้องลงกับพริกก่อนและไม่มีการใส่กะปิร่วม เพราะ Capsanthin ต้องออกมาก่อน paste จึงจะสีสดและเนียน',
      },
      {
        issue: 'กลิ่นขมิ้นและสีเหลืองไม่ขึ้น',
        action: 'ตรวจอายุขมิ้นให้อยู่ช่วง 8-12 เดือน เพราะ Curcumin สูงสุดในช่วงนี้ ถ้าอ่อนหรือแก่เกินไปกลิ่นและสีจะหลุดมาตรฐาน',
      },
    ],
    shelfLife: '<=4°C 7-10 วัน | -18°C 3 เดือน | ปิดแรปหน้าผิวสัมผัสอากาศทุก batch',
    note: 'Critical ingredient note: ขมิ้นสดต้องมีอายุ 8-12 เดือนเท่านั้น เพราะ Curcumin สูงสุดในช่วงนี้ ขมิ้นอ่อนหรือแก่กว่านี้จะให้ทั้งสีและ aroma ต่ำกว่ามาตรฐาน',
  },
  {
    id: 'doc-02-cb-01-master-sauce',
    code: 'เอกสาร 2',
    title: 'Master Sauce แกงส้มใต้ (CB-01 Southern Variant)',
    subtitle: 'Fish Fumet + Triple Acid Blending · Yield 10 liters',
    linkedPasteIds: ['CP-02'],
    keyCompounds: ['Astaxanthin', 'S-allylcysteine', 'Curcumin', 'Capsaicin', 'Citric + Tartaric + Malic acid'],
    mechanism: 'สาย Master Sauce ทำหน้าที่สกัด Fish Fumet, รับ Curry Paste และ lock รสเปรี้ยวแบบ Triple Acid โดยต้อง hold น้ำแกงที่ 70-80°C ตลอดเวลาเพื่อพร้อมเข้า assembly ทันที',
    batchLabel: 'Yield 10 liters / Batch',
    ingredients: [
      { name: 'Fish Fumet / Shrimp Stock', amount: '10 L', note: 'ก้างปลา + เปลือกกุ้ง + กระเทียมทั้งกลีบ ห้ามทุบ' },
      { name: 'CP-02 Curry Paste', amount: '200 g ต่อ Stock 1,000 ml' },
      { name: 'ส้มแขก (Garcinia atroviridis)', amount: 'ตามสูตร acid blending', note: 'Citric + Tartaric + Malic acid' },
      { name: 'เนื้อปลาบด', amount: 'เติมช่วงสร้าง body' },
    ],
    sopSteps: [
      {
        label: '1',
        temp: '100°C',
        duration: '30 นาที',
        action: 'สกัด Fish Fumet / Shrimp Stock จากก้างปลา + เปลือกกุ้ง + กระเทียมทั้งกลีบ',
        science: 'Astaxanthin จากเปลือกกุ้งให้สีส้มใส ส่วนกระเทียมทั้งกลีบสร้าง S-allylcysteine หวานนวล; ถ้าทุบจะปล่อย Alliinase จนเกิด Allicin ขมเมื่อเคี่ยวนาน',
      },
      {
        label: '2',
        temp: '95°C',
        duration: '5 นาที',
        action: 'ผสม Curry Paste CP-02 ลงในสต็อกตามอัตรา 200 g ต่อ Stock 1,000 ml',
        science: 'Curcumin และ Capsaicin ถูกสกัดจาก paste เข้าสู่น้ำแกงในช่วง 95°C โดยไม่ทำให้กลิ่นพริกดิบกระแทกหรือเกิดแยกชั้นเร็วเกินไป',
      },
      {
        label: '3',
        temp: '85°C',
        duration: '2 นาที',
        action: 'ปรับ Triple Acid ด้วยส้มแขกเพื่อให้ได้ sourness ลึกโดยไม่แยกโปรตีน',
        science: 'Citric + Tartaric + Malic acid จาก Garcinia atroviridis ให้ aftertaste หลายชั้น; ถ้าใส่กรดมะนาวก่อนระบบนิ่งจะเกิด acid coagulation จน stock ขุ่น',
      },
      {
        label: '4',
        temp: '90°C',
        duration: '3 นาที',
        action: 'ใส่เนื้อปลาบดเพื่อเพิ่ม body ของน้ำแกงก่อน hold',
        science: 'โปรตีนปลาละลายบางส่วนและสร้าง viscosity เพิ่ม ทำให้น้ำแกงมี body โดยไม่ต้องให้ Assembler ปรุงรสหน้างาน',
      },
    ],
    criticalStep: 'ห้ามทุบกระเทียมใน stock และห้ามใส่กรดมะนาวก่อนระบบนิ่ง; ถ้าทำผิดจะเกิด Allicin ขม, protein coagulation, น้ำแกงขุ่น และรสเปรี้ยวไม่กลม',
    troubleshooting: [
      {
        issue: 'น้ำแกงขมหรือกลิ่นกระเทียมแข็ง',
        action: 'ตรวจว่ากระเทียมทั้งกลีบถูกทุบหรือไม่ เพราะ Alliinase -> Allicin จะทำให้ base ขมเมื่อโดนความร้อนนาน 30 นาที',
      },
      {
        issue: 'น้ำแกงขุ่นหรือเปรี้ยวแหลมเกิน',
        action: 'ย้อนเช็ก Step 3 ให้ acid blending ลงที่ 85°C ด้วยส้มแขก ไม่ใช่บีบกรดสดก่อนเวลา เพราะ acid coagulation จะทำให้เนื้อ stock จับตัว',
      },
    ],
    shelfLife: 'Hold 70-80°C ใน Bain-marie / Steam table | Chilled 3-5 วัน | Frozen 1 เดือน',
    note: 'Flavor profile: Base = Capsaicin + Quercetin | Middle = Curcumin | Top = Limonene + Citronellal ซึ่งต้องเติมใน assembly line เท่านั้น',
  },
  {
    id: 'doc-03-protein-vegetable-prep',
    code: 'เอกสาร 3',
    title: 'Protein + Vegetable Prep',
    subtitle: 'Sous Vide + Par-cooking · Prep คู่ขนานก่อน Assembly',
    linkedPasteIds: ['CP-02'],
    keyCompounds: ['Myosin denaturation', 'Ca2+ pectin cross-linking', 'Limonene', 'Citronellal'],
    mechanism: 'สายเตรียมโปรตีนและผักทำงานคู่ขนานกับ Curry Paste และ Master Sauce โดยใช้ Sous Vide, Ice Bath และ Par-cooking เพื่อให้วัตถุดิบทุกชิ้นรอ assembly ที่ <= 4°C แบบ HACCP-safe',
    batchLabel: 'Prep modules for 5-10 kg / day',
    ingredients: [
      { name: 'SV Protein Packs', amount: 'ปลา 63°C | กุ้ง 63°C | ไก่ 74°C | หมู 71°C', note: 'แยกถุงตามชนิดและติด label FIFO ทุกถุง' },
      { name: 'Par-cooked Hard Vegetables', amount: '95°C 12 นาที + CaCl2 0.1%', note: 'มะละกอ, แครอท, มันเทศ' },
      { name: 'Par-cooked Medium Vegetables', amount: '95°C 5 นาที + Ice Bath', note: 'มะเขือเปราะ, ถั่วฝักยาว' },
      { name: 'Fresh Top Note', amount: '< 30 วินาทีหน้างาน', note: 'โหระพา + ผิวมะกรูด = Limonene + Citronellal' },
    ],
    sopSteps: [
      {
        label: '1',
        temp: '63-74°C ตามชนิดโปรตีน',
        duration: 'เตรียมถุง 10 วินาที / ชิ้น',
        action: 'ซีลสุญญากาศโปรตีนแยกตามชนิด พร้อม label และสมุนไพร marker',
        science: 'การลด oxygen exposure ช่วยคุม oxidation ของโปรตีน ส่วน internal temp ถูกกำหนดตามชนิดปลา 63°C, ไก่ 74°C และหมู 71°C',
      },
      {
        label: '2',
        temp: '63-74°C',
        duration: '30-120 นาที',
        action: 'Sous Vide protein ตามชนิดจนแกนผ่าน critical limit โดยไม่สูญเสียน้ำเกินจำเป็น',
        science: 'Myosin denaturation แบบคุมอุณหภูมิทำให้ cooking loss ลดจากประมาณ 25% เหลือ < 5% และรักษา yield สำหรับ cloud kitchen batch',
      },
      {
        label: '3',
        temp: '<5°C',
        duration: '30-60 นาที',
        action: 'Ice Bath ทันทีหลัง SV หรือ par-cook เพื่อพาวัตถุดิบผ่าน danger zone ให้เร็วที่สุด',
        science: 'Rapid cooling ลด microbial growth window และคุม texture loss โดยหยุด carry-over cooking อย่างฉับพลัน',
      },
      {
        label: '4',
        temp: '95°C',
        duration: '5-12 นาที',
        action: 'Par-cook ผักล่วงหน้า แล้วใช้ CaCl2 0.1% กับผัก hard ก่อนน็อคน้ำแข็ง',
        science: 'Ca2+ ช่วยทำ pectin cross-linking ให้ผักกลุ่ม hard คงตัว ส่วน medium veg ใช้แค่น็อคน้ำแข็งเพื่อหยุดการสุกและรักษาสี',
      },
    ],
    criticalStep: 'ต้องพาวัตถุดิบผ่านช่วง 5°C-60°C ให้เร็วที่สุด; ถ้าทำผิดจะเกิด HACCP fail, microbial growth และ cooking loss จะเด้งกลับสูงเกิน 5%',
    troubleshooting: [
      {
        issue: 'โปรตีนแห้งหรือสูญเสียน้ำมาก',
        action: 'ลด dwell time หลังออกจาก SV และเข้า Ice Bath ทันที เพราะ carry-over cooking ทำให้ myofibrillar proteins หดตัวแรงเกินไป',
      },
      {
        issue: 'ผัก hard เละหรือ medium veg สีหม่น',
        action: 'คุม CaCl2 ที่ 0.1% สำหรับ hard veg เท่านั้น และน็อคน้ำแข็งหลัง 95°C ทุกครั้งเพื่อหยุด pectin breakdown',
      },
    ],
    shelfLife: 'SV Protein <=4°C 7-10 วัน | Hard Veg 0-4°C 5-7 วัน | Medium Veg 4-10°C 3-5 วัน | Fresh Herbs 10-15°C 3-5 วัน',
    note: 'Label system: Red = 24-48 ชม. | Yellow = 1 สัปดาห์ | Green = >1 สัปดาห์; ทุกถุงต้องมีชื่อผลิตภัณฑ์, วันที่ผลิต+เวลา, discard date/time และชื่อผู้เตรียม',
  },
  {
    id: 'cp-01-standard-note',
    code: 'CP-01',
    title: 'เครื่องแกงส้มภาคกลาง',
    subtitle: 'Central Sour Curry Module v3.1',
    linkedPasteIds: ['CP-01'],
    keyCompounds: ['Capsanthin', 'Capsaicin', 'Pinostrobin', 'Galangin', 'Umami peptides'],
    mechanism: 'ครัวกลางต้องคุม broth ของ CP-01 ให้ใส เปรี้ยวคม และรองรับ line ปลาโดยใช้กระชายช่วยกดกลิ่นคาวก่อนเข้าสาขา',
    note: 'CP-01 ใช้กระชายเป็น middle control line สำหรับลด TMA จากปลา, ใช้กะปิลงท้ายเพื่อรักษา volatile sulfides และเน้น clarity ของน้ำแกงมากกว่า body แบบแกงเหลือง',
  },
  {
    id: 'cp-03-standard-note',
    code: 'CP-03',
    title: 'เครื่องแกงกะหรี่ไทย',
    subtitle: 'Dry-Spice Curry Module v3.1',
    linkedPasteIds: ['CP-03'],
    keyCompounds: ['Curcumin', 'Cineole', 'Piperine', 'Linalool', 'β-Pinene'],
    mechanism: 'ครัวกลางของ CP-03 ต้องเปิด dry-spice profile ให้ชัดด้วยการ bloom ไฟอ่อนและคุมกลิ่นใบกะหรี่ไม่ให้แบนก่อน deploy ไปสาขา',
    note: 'CP-03 ห้ามคั่วผงกะหรี่เกิน 140°C เพราะโน้ตขมจะขึ้นทันที และใบกะหรี่ต้องแห้งสนิทก่อนเข้า line เพื่อไม่ให้ความชื้นทำให้ shelf life และ aroma ดรอป',
  },
  {
    id: 'cp-05-standard-note',
    code: 'CP-05',
    title: 'เครื่องแกงพะแนง',
    subtitle: 'Peanut-Body Curry Module v3.1',
    linkedPasteIds: ['CP-05'],
    keyCompounds: ['Capsanthin', 'Capsaicin', 'Resveratrol', 'Arachidic acid', 'Citronellal'],
    mechanism: 'ครัวกลางของ CP-05 ต้องสร้างซอสที่ body แน่นและ glossy จากถั่วลิสงคั่ว พร้อมคุม top note ของใบมะกรูดให้ไปเปิดในขั้น seal line ไม่ใช่แตกหายระหว่าง hold',
    note: 'CP-05 ต้องปล่อยถั่วลิสงคั่วให้เย็นก่อนตำเพื่อลด oxidation, คุม aw ต่ำ และ branch line ต้องหยุดก่อนซอสแยกมันจน greasy เพื่อรักษา coating body แบบพะแนง',
  },
  {
    id: 'cp-04-standard-note',
    code: 'CP-04',
    title: 'เครื่องแกงมัสมั่น',
    subtitle: 'Warm-Spice Curry Module v3.1',
    linkedPasteIds: ['CP-04'],
    keyCompounds: ['Capsanthin', 'Cinnamaldehyde', '1,8-Cineole', 'Cuminaldehyde', 'Limonene', 'Citronellal'],
    mechanism: 'ครัวกลางของ CP-04 ต้องสร้าง warm-spice profile รอบ CB-03 ให้ spice oils เปิดชัดก่อน dispatch โดยแยกชั้นน้ำมันแบบ glossy ที่ยังคุม body ได้ ไม่ปล่อยให้แตกมันจน greasy',
    ingredients: [
      { name: 'พริกบางช้างแห้ง', amount: '2,000 g', note: 'ใช้ capsanthin สร้าง body สีแดงเข้มโดยไม่ดันความเผ็ดเกิน profile มัสมั่น' },
      { name: 'อบเชยจีน (Cassia)', amount: '800 g', note: 'Cinnamaldehyde คือกลิ่น identity หลักที่ต้อง bloom ให้ชัด' },
      { name: 'ลูกกระวานไทย', amount: '600 g', note: '1,8-Cineole ช่วยยกกลิ่น warm spice ไม่ให้สูตรอ่านเป็นหวานแบน' },
      { name: 'ยี่หร่า', amount: '400 g', note: 'Cuminaldehyde เติมความลึกและโน้ตดินแบบมัสมั่น' },
      { name: 'ใบมะกรูด', amount: '300 g', note: 'Limonene + Citronellal ต้องคุมเป็น late top note เท่านั้น' },
    ],
    sopSteps: [
      {
        label: '1',
        temp: '110°C',
        duration: '6-8 นาที',
        action: 'ตั้ง CB-03 ให้ขี้โล้และแยกชั้นน้ำมันอย่างคุมได้ก่อนรับ paste CP-04',
        science: 'oil layer ที่นิ่งช่วยพา cassia, cardamom และ cumin bloom แบบ fat-soluble ได้สม่ำเสมอ โดยไม่ให้ surface แตกมันเร็วเกินไป',
      },
      {
        label: '2',
        temp: '95-100°C',
        duration: '4-6 นาที',
        action: 'รับ paste CP-04 แล้วกวนไฟกลางแบบ steady ไม่เร่งเป็น rolling boil',
        science: 'Cinnamaldehyde และ Cuminaldehyde ต้องการการ bloom ที่นุ่มพอให้กลิ่นเปิด แต่ถ้าโดน heat spike จะเกิดโน้ตขมและ profile จะอ่านเป็นหวานไหม้แทน',
      },
      {
        label: '3',
        temp: '<=90°C',
        duration: '1-2 นาที',
        action: 'เติมใบมะกรูดท้าย line แล้ว QC ผิวซอสให้ glossy พร้อม spice aroma ที่กลมและลึกก่อนส่งสาขา',
        science: 'Limonene และ Citronellal ระเหยง่ายมาก จึงต้องลงช่วงท้ายเพื่อให้เปิดกลิ่นตอน reheating หน้าสาขาแทนที่จะหายไประหว่าง hold',
      },
    ],
    criticalStep: 'ถ้า line มี palm-sugar side ต้องคุมไม่เกิน 165°C และห้ามอัดไฟหลัง spice bloom เพราะจะพาโปรไฟล์ไปทางไหม้ขมพร้อมเร่งการแยกชั้นจนเสีย body',
    troubleshooting: [
      {
        issue: 'กลิ่นมัสมั่นแบนหรือหวานนำเกินไป',
        action: 'ลดเวลา bloom ของ cassia/cardamom/cumin และเช็กว่าไม่ได้ปล่อยอุณหภูมิสูงเกิน 100°C นานเกินจำเป็น',
      },
      {
        issue: 'ผิวซอสแตกมันหรือ greasy เร็วเกินมาตรฐาน',
        action: 'ย้อนเช็ก Step 1-2 ว่าแยกชั้นน้ำมันให้พอดีแล้วกวนไฟกลางคงที่ ไม่เร่ง agitation หลัง paste ลงเต็มระบบ',
      },
    ],
    shelfLife: 'ชิลล์ <=4°C ใช้ตาม shelf life ที่ผ่านการ validate ของสูตรนี้เท่านั้น (reference target 10 วัน) | frozen ใช้ตาม validated frozen spec ของสูตรนี้เท่านั้น (reference target 6 เดือน)',
    note: 'CP-04 ต้องใช้การ bloom spice แบบนุ่มและรักษา glossy oil line ให้เสถียร; กระเทียมควรสับหยาบไม่ทุบ และ palm sugar side ห้ามขึ้นเกิน 165°C ตาม guard ของสูตร',
  },
  {
    id: 'cp-06-standard-note',
    code: 'CP-06',
    title: 'เครื่องแกงเขียวหวาน',
    subtitle: 'Cold-Ground Green Curry Module v3.1',
    linkedPasteIds: ['CP-06'],
    keyCompounds: ['Chlorophyll a/b', 'Capsaicin', 'Citral', 'Galangin', 'Citronellal', 'Estragole'],
    mechanism: 'ครัวกลางของ CP-06 ต้องมองสูตรนี้เป็น cold-ground green system ที่ปกป้อง chlorophyll ระหว่างการบด และเปิด lemongrass-galangal-herb top note ภายใต้ความร้อนอ่อนเท่านั้น',
    ingredients: [
      { name: 'พริกขี้หนูเขียวสด', amount: '3,500 g', note: 'ให้ emerald tone และ capsaicin แหลมที่เป็น signature ของ CP-06' },
      { name: 'พริกชี้ฟ้าเขียว', amount: '1,500 g', note: 'เพิ่ม chlorophyll mass โดยไม่ดันความเผ็ดเกิน profile' },
      { name: 'ตะไคร้', amount: '2,000 g', note: 'Citral คือ middle aroma หลักที่ทำให้กลิ่นอ่านเป็น green curry แบบไทย' },
      { name: 'ใบมะกรูด', amount: '500 g', note: 'Citronellal + Limonene ต้องถูกสงวนไว้ใน Top Note Flash stage' },
      { name: 'ใบโหระพาสด', amount: '300 g', note: 'Estragole ให้ปลายกลิ่นสดแต่หายเร็วถ้าโดน heat hold นานเกินไป' },
    ],
    sopSteps: [
      {
        label: '1',
        temp: '<=10°C',
        duration: '10-15 นาที',
        action: 'pre-chill พริก สมุนไพร และ bowl/grinder ก่อนเริ่ม line ทุก batch',
        science: 'การเริ่มต้นด้วยวัตถุดิบเย็นช่วยยืด headroom ให้การบดทั้งหมดคุมต่ำกว่า 20°C และลดการเปลี่ยน chlorophyll ไปเป็น pheophytin',
      },
      {
        label: '2',
        temp: '<=20°C',
        duration: 'เวลาปั่นสุทธิ <=90 วินาที',
        action: 'บด chili base กับ lemongrass-galangal แบบ short pulse และพักเย็นทันทีระหว่าง pulse ถ้า temperature climb เร็วเกิน target',
        science: 'Chlorophyll a/b, Citral และ Galangin จะคงสีและ middle aroma ได้ดีกว่าเมื่อ friction load ต่ำ, เวลาปั่นสุทธิไม่ยาวเกินไป และไม่มี heat spike ต่อเนื่อง',
      },
      {
        label: '3',
        temp: '85-90°C',
        duration: '1-2 นาที',
        action: 'ตอน integrate กับ coconut base ให้ใช้ gentle simmer แล้วเติมใบมะกรูดกับใบโหระพาในช่วงท้ายสุดก่อนปิด line',
        science: 'Citronellal, Limonene และ Estragole เป็น top note ที่ volatile สูงมาก จึงต้องลงท้ายเพื่อให้ยังเปิดกลิ่นได้ตอน reheating ที่สาขา',
      },
    ],
    criticalStep: 'อุณหภูมิการบดต้องไม่เกิน 20°C ตลอด line; ถ้าเลยจุดนี้สีจะหม่นจาก pheophytin drift และ top note ของใบมะกรูด/โหระพาจะหายก่อนถึงสาขา',
    troubleshooting: [
      {
        issue: 'สีแกงเขียวหวานออกโอลีฟหรือคล้ำเร็ว',
        action: 'ลด friction load ใน Step 2, ตรวจ pre-chill ให้จริง และอย่าปล่อย simmer เกิน 90°C หลังรับ paste เข้าฐานกะทิ',
      },
      {
        issue: 'กลิ่นสดหายเร็วแม้สีผ่านมาตรฐาน',
        action: 'ย้อนเช็กว่าใบมะกรูดกับใบโหระพาถูกเติมท้าย line จริง และไม่ได้โดน hold heat นานเกิน 2 นาที',
      },
    ],
    shelfLife: 'ชิลล์ <=4°C ใช้ตาม shelf life ที่ผ่านการ validate ของสูตรนี้เท่านั้น (reference target 7 วัน) และต้องผ่าน post-cooking pH/emulsion check ตาม spec ของ CB-06 | frozen ใช้ตาม validated frozen spec ของสูตรนี้เท่านั้น (reference target 6 เดือน)',
    note: 'CP-06 ห้าม treat เป็น hot-ground paste; สีและ aroma จะอยู่ได้ก็ต่อเมื่อคุม cold grinding จริง, สงวน herb top note ไว้ใน flash stage ท้าย line และทำ post-cooking pH/emulsion check ตาม spec',
  },
];

const defaultPasteModule: ProductionManualModule = {
  id: 'default-standard-note',
  code: 'STANDARD',
  title: 'Standard SOP Coverage',
  subtitle: 'Central Kitchen Manual',
  linkedPasteIds: [],
  keyCompounds: ['Legacy SOP'],
  mechanism: 'ใช้ baseline SOP ที่มีอยู่และค่อยเติม module แบบเต็มเมื่อสูตรถูก encode เข้า production library',
  note: 'สูตรนี้ยังอยู่ในมาตรฐานเดิมของระบบและรอ encode full scientific module เพิ่มเติมใน production manual library',
};

export const BRANCH_MENU_MANUALS: BranchMenuManual[] = [
  {
    id: 'menu-central-sour-curry-fish',
    name: 'แกงส้มปลา',
    pasteId: 'CP-01',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Clear Sour Base Reheat -> Fish Re-thermalization -> Herb Lift -> Seal',
    finishStandard: 'น้ำแกงใสเปรี้ยวคม ปลาสุกนุ่มไม่แตกชิ้น และไม่มีการปรุงรสปลายหม้อ',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Base', code: 'CB-01-CENTRAL', description: 'Central sour curry base hold 70-80°C จากครัวกลาง' },
      { slot: 'B', label: 'Protein', code: 'SV-FISH-63', description: 'ปลา SV 63°C สำหรับ line แกงส้มปลา' },
      { slot: 'C', label: 'Vegetable', code: 'VG-WHITE-RADISH-HARD', description: 'หัวไชเท้า par-cooked + rapid chill' },
      { slot: 'D', label: 'Top Note', code: 'TN-HERB-FISH', description: 'กระชายซอย + ผักชีไทย <= 45 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.6 นาที',
        action: 'ตัก CB-01-CENTRAL 300 ml ลงหม้อ induction และเร่งจน base ขึ้น simmer แบบใส',
        temp: '95-100°C',
      },
      {
        range: '0.6 - 2.1 นาที',
        action: 'ใส่ปลา SV + หัวไชเท้า par-cooked แล้ว reheat แบบ gentle simmer โดยไม่ให้เดือดแรง',
        temp: '90-94°C',
      },
      {
        range: '2.1 - 3.3 นาที',
        action: 'คุมให้แกนปลาถึง 63°C และรักษาน้ำแกงให้ใส ไม่คนแรงจนเนื้อปลาแตก',
        temp: '88-90°C / Internal 63°C',
      },
      {
        range: '3.3 - 4.2 นาที',
        action: 'ใส่กระชายซอย + ผักชีไทยเพื่อยกกลิ่นสด แล้วปิดไฟทันที',
        temp: '80-85°C',
      },
      {
        range: '4.2 - 5.0 นาที',
        action: 'ตักลงภาชนะ EVOH ตรวจความใสและ seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'ปลาให้ reheat แบบ gentle simmer เท่านั้นเพื่อคงชิ้นและความใสของน้ำแกง',
      'ห้ามคนแรงหรือปล่อยเดือดพล่าน เพราะน้ำแกงจะขุ่นและเนื้อปลาจะแตก',
      'QC ต้องดูทั้งแกนปลา 63°C และความใสของ broth ก่อน seal ทุกถ้วย',
    ],
  },
  {
    id: 'menu-gaeng-som-white-sea-bass',
    name: 'แกงส้มปลากะพงขาว',
    pasteId: 'CP-02',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Module A Base Reheat -> Module B Protein + Hard Vegetable Drop -> Module C Top Note -> Seal (No Finish Seasoning)',
    finishStandard: 'ปลากะพงนุ่มไม่แตกชิ้น น้ำแกงส้มทอง และ top note สดชัดโดยไม่ต้องบีบกรดเพิ่ม',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Base', code: 'CB-01', description: 'Master Sauce hold 70-80°C จากครัวกลาง' },
      { slot: 'B', label: 'Protein', code: 'SV-SEABASS-63', description: 'ปลากะพงขาว SV 63°C 45 นาที' },
      { slot: 'C', label: 'Vegetable', code: 'VG-PAPAYA-HARD', description: 'มะละกอ par-cooked + CaCl2 0.1%' },
      { slot: 'D', label: 'Top Note', code: 'TN-BASIL-KAFFIR', description: 'โหระพา + ผิวมะกรูด <= 60 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-01 300 ml ลงหม้อ induction และเร่งจน base ร้อนเต็มระบบ',
        temp: '95-100°C',
      },
      {
        range: '0.5 - 2.0 นาที',
        action: 'ใส่ปลากะพงขาว SV + มะละกอ hard veg แล้ว reheat แบบ gentle simmer',
        temp: '95°C',
      },
      {
        range: '2.0 - 3.0 นาที',
        action: 'คุมให้แกนปลาถึง 63°C และผักร้อนทั่ว โดยห้ามคนแรงจนชิ้นปลาแตก',
        temp: '90-92°C',
      },
      {
        range: '3.0 - 4.0 นาที',
        action: 'ใส่โหระพา + ผิวมะกรูด คลุกเร็ว ๆ เพื่อดึง Limonene และ Citronellal',
        temp: '80-85°C',
      },
      {
        range: '4.0 - 5.0 นาที',
        action: 'ตักใส่ภาชนะ EVOH และ seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'ปลาเป็น pre-cooked protein ให้ reheat แบบ gentle simmer เท่านั้น ห้าม boil hard',
      'Top note ต้องอยู่บนไฟไม่เกิน 60 วินาที ไม่เช่นนั้น Limonene และ Citronellal จะระเหยหมด',
      'ตรวจ label, discard time และสีส้มทองก่อน seal ทุกถ้วย',
    ],
  },
  {
    id: 'menu-gaeng-som-river-prawn',
    name: 'แกงส้มกุ้งแม่น้ำ',
    pasteId: 'CP-02',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Module A Base Reheat -> Residue Heat Finish for Shrimp -> Top Note -> Seal (No Finish Seasoning)',
    finishStandard: 'กุ้งเด้งแกนถึง 63°C น้ำแกงใสส้มทอง และไม่มีความขมของกรดสดปลายหม้อ',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Base', code: 'CB-01', description: 'Master Sauce hold 70-80°C จากครัวกลาง' },
      { slot: 'B', label: 'Protein', code: 'SV-SHRIMP-63', description: 'กุ้งแม่น้ำ SV 63°C 30 นาที' },
      { slot: 'C', label: 'Vegetable', code: 'VG-LONGBEAN-MED', description: 'ถั่วฝักยาว par-cooked + ice bath' },
      { slot: 'D', label: 'Top Note', code: 'TN-BASIL-KAFFIR', description: 'โหระพา + ผิวมะกรูด <= 60 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-01 300 ml ลงหม้อ induction และเร่งจนเดือดเบา',
        temp: '95-100°C',
      },
      {
        range: '0.5 - 2.0 นาที',
        action: 'ใส่กุ้งแม่น้ำ SV + ถั่วฝักยาว แล้วพยุงไฟไม่ให้เดือดพล่าน',
        temp: '90-95°C',
      },
      {
        range: '2.0 - 3.0 นาที',
        action: 'ใช้ Residue Heat ให้แกนกุ้งถึง 63°C แล้วปิดไฟทันที',
        temp: '85-90°C / Internal 63°C',
      },
      {
        range: '3.0 - 4.0 นาที',
        action: 'ใส่โหระพา + ผิวมะกรูด คลุกให้ top note เปิดตัวแล้วรีบลงถ้วย',
        temp: '80-85°C',
      },
      {
        range: '4.0 - 5.0 นาที',
        action: 'บรรจุและ seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'กุ้งเป็น protein ที่ carry-over สูง ให้ใช้ Residue Heat จนถึง 63°C แล้วปิดไฟทันที',
      'Top note ต้องลงหลังปิดไฟหรือไฟอ่อนมาก และอยู่บนหม้อไม่เกิน 60 วินาที',
      'หากกุ้งงอแข็งหรือหดเกินมาตรฐาน ให้ reject batch assembly นั้นทันที',
    ],
  },
  {
    id: 'menu-gaeng-som-snakehead',
    name: 'แกงส้มปลาช่อน',
    pasteId: 'CP-02',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Module A Base Reheat -> Snakehead Re-thermalization -> Hard Vegetable Finish -> Seal',
    finishStandard: 'ปลาช่อนเนื้อแน่นแต่ไม่แห้ง น้ำแกงมี body และไม่ต้องปรุงรสปลายหม้อ',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Base', code: 'CB-01', description: 'Master Sauce hold 70-80°C จากครัวกลาง' },
      { slot: 'B', label: 'Protein', code: 'SV-SNAKEHEAD-63', description: 'ปลาช่อน SV 63°C 40 นาที' },
      { slot: 'C', label: 'Vegetable', code: 'VG-CARROT-HARD', description: 'แครอท par-cooked + CaCl2 0.1%' },
      { slot: 'D', label: 'Top Note', code: 'TN-BASIL-KAFFIR', description: 'โหระพา + ผิวมะกรูด <= 60 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-01 300 ml ลงหม้อและเร่งจน base ขึ้น simmer',
        temp: '95-100°C',
      },
      {
        range: '0.5 - 2.0 นาที',
        action: 'ใส่ปลาช่อน SV + แครอท hard veg ลงในหม้อ',
        temp: '92-95°C',
      },
      {
        range: '2.0 - 3.0 นาที',
        action: 'คุมให้แกนปลาช่อนถึง 63°C และผักร้อนทั่วโดยไม่ต้มเดือดจัด',
        temp: '90-92°C / Internal 63°C',
      },
      {
        range: '3.0 - 4.0 นาที',
        action: 'ใส่โหระพา + ผิวมะกรูดเพื่อเปิด top note แล้วปิดไฟ',
        temp: '80-85°C',
      },
      {
        range: '4.0 - 5.0 นาที',
        action: 'ตักลงภาชนะและ seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'ปลาช่อนต้อง reheat แบบ gentle simmer เพื่อไม่ให้เนื้อกระด้าง',
      'ผัก hard ต้องผ่าน par-cook มาก่อนเสมอ ห้ามใส่ผักดิบลงหม้อ assembly',
      'ตรวจแกนปลา 63°C และสีส้มทองก่อน seal ทุกครั้ง',
    ],
  },
  {
    id: 'menu-gaeng-som-pork-ribs',
    name: 'แกงส้มซี่โครงหมู',
    pasteId: 'CP-02',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Module A Base Reheat -> Pork Re-thermalization -> Hard Vegetable Finish -> Seal',
    finishStandard: 'ซี่โครงหมูนุ่มแต่ยังเกาะกระดูก น้ำแกงมี body และ top note สดก่อนปิดฝา',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Base', code: 'CB-01', description: 'Master Sauce hold 70-80°C จากครัวกลาง' },
      { slot: 'B', label: 'Protein', code: 'SV-PORK-RIB-71', description: 'ซี่โครงหมู SV 71°C 120 นาที' },
      { slot: 'C', label: 'Vegetable', code: 'VG-DAIKON-HARD', description: 'หัวไชเท้า par-cooked + CaCl2 0.1%' },
      { slot: 'D', label: 'Top Note', code: 'TN-BASIL-KAFFIR', description: 'โหระพา + ผิวมะกรูด <= 60 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-01 320 ml ลงหม้อและเร่งจนเดือดอ่อน',
        temp: '95-100°C',
      },
      {
        range: '0.5 - 2.2 นาที',
        action: 'ใส่ซี่โครงหมู SV + หัวไชเท้า hard veg ลงใน base',
        temp: '92-95°C',
      },
      {
        range: '2.2 - 3.4 นาที',
        action: 'คุมให้แกนหมูยังอยู่ >=71°C และให้ผักร้อนทั่วโดยไม่ลด body ของน้ำแกง',
        temp: '90-92°C / Internal >=71°C',
      },
      {
        range: '3.4 - 4.1 นาที',
        action: 'ใส่โหระพา + ผิวมะกรูดคลุกเร็ว แล้วปิดไฟ',
        temp: '80-85°C',
      },
      {
        range: '4.1 - 5.0 นาที',
        action: 'ตักลงภาชนะ EVOH และ seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'หมูเป็น fully cooked protein ต้อง reheat ให้แกนยัง >=71°C ตลอดก่อน seal',
      'ห้าม boil hard เพราะจะบีบ body ของน้ำแกงและทำให้หมูแห้ง',
      'ตรวจ label และ discard time ของ SV pork ก่อนขึ้น assembly line',
    ],
  },
  {
    id: 'menu-thai-curry-chicken',
    name: 'แกงกะหรี่ไก่',
    pasteId: 'CP-03',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Dry-Spice Bloom -> Chicken Reheat -> Curry Integration -> Seal',
    finishStandard: 'ซอสแกงกะหรี่กลม มีกลิ่น dry spice ชัด ไก่นุ่ม และไม่ต้องปรุงรสปลายหม้อ',
    packaging: 'EVOH container + Seal ทันที',
    components: [
      { slot: 'A', label: 'Paste', code: 'CP-03', description: 'เครื่องแกงกะหรี่ไทย' },
      { slot: 'B', label: 'Broth', code: 'CB-04', description: 'Curry broth base hold 70-80°C จากครัวกลาง' },
      { slot: 'C', label: 'Protein', code: 'SV-CHICKEN-74', description: 'อกไก่ SV 74°C' },
      { slot: 'D', label: 'Vegetable', code: 'VG-POTATO-MED', description: 'มันฝรั่ง par-cooked + chill' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-04 ลงหม้อและเร่งให้ base ร้อนโดยยังไม่ให้เดือดแรง',
        temp: '92-95°C',
      },
      {
        range: '0.5 - 1.5 นาที',
        action: 'ละลาย paste CP-03 ใน broth แบบคนช้า ๆ เพื่อเปิด dry-spice profile โดยไม่ไหม้ผงกะหรี่',
        temp: '88-92°C',
      },
      {
        range: '1.5 - 3.1 นาที',
        action: 'ใส่อกไก่ SV + มันฝรั่ง par-cooked แล้วอุ่นแบบ gentle simmer จนร้อนทั่ว',
        temp: '85-88°C',
      },
      {
        range: '3.1 - 4.2 นาที',
        action: 'คุมให้ซอสรวมตัวเป็นเนื้อเดียว กลิ่นผงกะหรี่เปิดชัด และไม่เกิด boil hard',
        temp: '82-85°C',
      },
      {
        range: '4.2 - 5.0 นาที',
        action: 'QC body และ aroma แล้วตักบรรจุพร้อม seal ทันที',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'ผงกะหรี่ต้อง bloom แบบไฟอ่อน ห้ามเดือดแรงจนกลิ่นแบนหรือขม',
      'ไก่ SV ต้อง reheat แบบ gentle simmer เพื่อคงความชุ่มฉ่ำ',
      'QC ต้องเช็กว่าซอสเนียน กลิ่น dry spice เปิดชัด และมันฝรั่งยังคงรูปก่อน seal',
    ],
  },
  {
    id: 'menu-massaman-beef',
    name: 'มัสมั่นเนื้อ',
    pasteId: 'CP-04',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Oil Separation Recovery -> Paste Bloom -> Beef Reheat -> Potato Finish -> QC & Seal',
    finishStandard: 'น้ำแกงเคลือบมันเงา แยกชั้นน้ำมันถูกต้องและเนื้อยังชุ่มฉ่ำ',
    packaging: 'บรรจุร้อนและ seal หลัง QC',
    components: [
      { slot: 'A', label: 'Paste', code: 'CP-04', description: 'เครื่องแกงมัสมั่น' },
      { slot: 'B', label: 'Broth', code: 'CB-03', description: 'ขี้โล้ / broth มัสมั่น' },
      { slot: 'C', label: 'Protein SV', code: 'SV-BEEF-63', description: 'เนื้อวัว SV 63°C' },
      { slot: 'D', label: 'Fruit/Veg', code: 'VG-POTATO-MED', description: 'มันฝรั่ง Par-cooked' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-03 ลงหม้อ induction และเร่งให้ชั้นน้ำมันกลับมาเคลือบผิวแกง',
        temp: '95-100°C',
      },
      {
        range: '0.5 - 1.5 นาที',
        action: 'ละลาย paste CP-04 ใน broth แบบคนช้า ๆ ให้เครื่องเทศ bloom แต่ห้ามเดือดพล่าน',
        temp: '92-95°C',
      },
      {
        range: '1.5 - 3.0 นาที',
        action: 'ใส่เนื้อวัว SV แล้วอุ่นแบบ gentle simmer จนแกนเนื้อถึง 63°C โดยไม่เค้นน้ำออกจากเนื้อ',
        temp: '88-90°C',
      },
      {
        range: '3.0 - 4.2 นาที',
        action: 'ใส่มันฝรั่ง par-cooked และปรับปลายหวานเค็มให้ body กลมโดยไม่ทำให้แกงแตกมัน',
        temp: '88°C',
      },
      {
        range: '4.2 - 5.0 นาที',
        action: 'QC ความเงา ชั้นน้ำมัน และความนุ่มของเนื้อก่อนบรรจุ; seal และ dispatch เมื่อสินค้า >=72°C',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'ใช้ broth CB-03 ที่ผ่านการขี้โล้มาแล้วเท่านั้น',
      'โปรตีน SV ต้อง reheat ไม่ใช่ boil hard',
      'ห้ามคนแรงจนชั้นกะทิแตกและผิวแกงด้าน',
      'มันฝรั่งต้องร้อนทั่วแต่ยังคงรูป ไม่เละในถ้วย',
      'QC ชั้นน้ำมันและความเงาก่อนบรรจุ',
    ],
  },
  {
    id: 'menu-penang-chicken',
    name: 'พะแนงไก่',
    pasteId: 'CP-05',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Gloss Recovery -> Paste Bloom -> Chicken Reheat -> Kaffir Finish -> Seal',
    finishStandard: 'ซอสพะแนงข้นเงาเคลือบไก่ดี มีกลิ่นใบมะกรูดชัด และไม่แยกมันจน greasy',
    packaging: 'บรรจุร้อนและ seal หลัง QC',
    components: [
      { slot: 'A', label: 'Paste', code: 'CP-05', description: 'เครื่องแกงพะแนง' },
      { slot: 'B', label: 'Broth', code: 'CB-02', description: 'Panang creamy base hold 70-80°C จากครัวกลาง' },
      { slot: 'C', label: 'Protein', code: 'SV-CHICKEN-74', description: 'อกไก่ SV 74°C' },
      { slot: 'D', label: 'Top Note', code: 'TN-KAFFIR', description: 'ใบมะกรูดซอย <= 45 วินาที' },
    ],
    timeline: [
      {
        range: '0.0 - 0.5 นาที',
        action: 'ตัก CB-02 ลงหม้อและเร่งให้ผิวซอสกลับมาเงาโดยไม่ปล่อยให้แตกมันเต็มระบบ',
        temp: '90-93°C',
      },
      {
        range: '0.5 - 1.4 นาที',
        action: 'ละลาย paste CP-05 ใน base แบบคนช้า ๆ เพื่อเปิด peanut-chili body',
        temp: '86-90°C',
      },
      {
        range: '1.4 - 3.0 นาที',
        action: 'ใส่อกไก่ SV แล้วอุ่นแบบ gentle simmer ให้ซอสเคลือบเนื้อโดยไม่ boil hard',
        temp: '84-87°C',
      },
      {
        range: '3.0 - 4.1 นาที',
        action: 'ใส่ใบมะกรูดซอย ปรับให้ซอส tight และ glossy แล้วหยุดก่อนแยกมันเกินมาตรฐาน',
        temp: '80-83°C',
      },
      {
        range: '4.1 - 5.0 นาที',
        action: 'QC ความเงา การเคลือบซอส และบรรจุพร้อม seal ทันที',
        temp: 'Seal',
      },
    ],
    quickRules: [
      'Assembler ห้ามปรุงรสหน้างาน ระบบนี้จบรสจากครัวกลางแล้ว',
      'พะแนงต้องการซอส tight และ glossy ไม่ใช่ซอสที่แตกมันจน oily',
      'ไก่ SV ให้ reheat แบบ gentle simmer เท่านั้นเพื่อคงความนุ่มและการเคลือบซอส',
      'ใบมะกรูดต้องลงท้ายและอยู่บนไฟไม่นาน เพื่อคงกลิ่น Citronellal และ Limonene',
    ],
  },
  {
    id: 'menu-green-curry-chicken',
    name: 'เขียวหวานไก่',
    pasteId: 'CP-06',
    assemblyWindow: '5 นาที',
    serviceGoal: 'Green Retention -> Gentle Simmer -> Chicken Reheat -> Coconut Balance -> QC & Seal',
    finishStandard: 'สีเขียวไม่หม่น กะทิไม่แตก และอกไก่ยังนุ่ม',
    packaging: 'บรรจุร้อนและ seal หลัง QC',
    components: [
      { slot: 'A', label: 'Paste', code: 'CP-06', description: 'เครื่องแกงเขียวหวาน' },
      { slot: 'B', label: 'Broth', code: 'CB-06', description: 'Creamy base' },
      { slot: 'C', label: 'Protein SV', code: 'SV-CHICKEN-74', description: 'อกไก่ SV 74°C' },
      { slot: 'D', label: 'Fruit/Veg', code: 'VG-THAI-EGGPLANT', description: 'มะเขือเปราะ (PPO-inhibited)' },
    ],
    timeline: [
      {
        range: '0.0 - 0.6 นาที',
        action: 'ตัก CB-06 ลงหม้อ induction และเร่งให้ base ร้อนโดยไม่ให้กะทิแตก',
        temp: '92-95°C',
      },
      {
        range: '0.6 - 1.6 นาที',
        action: 'ละลาย paste CP-06 ใน CB-06 แบบ gentle simmer เพื่อรักษาสีเขียวและ aroma สด',
        temp: '88-90°C',
      },
      {
        range: '1.6 - 3.2 นาที',
        action: 'ใส่อกไก่ SV + มะเขือเปราะ แล้วอุ่นจนแกนไก่ถึง 74°C โดยไม่ต้มจนเนื้อไก่แห้ง',
        temp: '85-88°C',
      },
      {
        range: '3.2 - 4.3 นาที',
        action: 'ปรับสมดุลกะทิ น้ำปลา และความหวานปลายให้ body กลม แต่ห้ามเดือดจัด',
        temp: '82-85°C',
      },
      {
        range: '4.3 - 5.0 นาที',
        action: 'QC สีเขียวสด ความแตกมัน และตักบรรจุ; seal และ dispatch เมื่อสินค้า >=72°C',
        temp: 'Seal / Dispatch >=72°C',
      },
    ],
    quickRules: [
      'ใช้ paste ที่ครัวกลางบดต่ำกว่า 20°C เท่านั้น',
      'อุ่นไก่ SV ด้วย gentle simmer เพื่อคงความนุ่ม',
      'ห้ามปล่อยให้ base เดือดแรง เพราะสีเขียวจะหม่นและกะทิจะแตก',
      'มะเขือเปราะต้อง PPO-inhibited ก่อนเข้าหม้อทุกครั้ง',
      'QC สีเขียวสดและความแตกมันก่อนบรรจุ',
    ],
  },
];

export function getProductionManualModulesForPaste(pasteId: string) {
  const modules = productionModules.filter((module) => module.linkedPasteIds.includes(pasteId));
  return modules.length > 0
    ? modules
    : [{
        ...defaultPasteModule,
        id: `default-${pasteId.toLowerCase()}`,
        code: pasteId,
        title: `${pasteId} · Standard SOP Coverage`,
      }];
}

export function getBranchMenuManualsForPaste(pasteId: string) {
  return BRANCH_MENU_MANUALS.filter((menu) => menu.pasteId === pasteId);
}

export function getProductionComponentReference(code: string) {
  return productionComponentReferenceMap.get(code) ?? null;
}

export function getBranchTimeline(menu: BranchMenuManual, assemblyPhases: AssemblyPhase[]) {
  if (menu.timeline && menu.timeline.length > 0) {
    return menu.timeline;
  }

  return assemblyPhases.map((phase) => ({
    range: phase.range,
    action: phase.action,
    temp: phase.temp,
  }));
}