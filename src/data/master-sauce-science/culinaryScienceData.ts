export const VOC_PROFILES = [
  {
    paste: 'CP-02 (แกงส้มใต้/เหลือง)', region: 'ภาคใต้',
    key_vocs: [
      { compound: 'Caryophyllene (β-Caryophyllene)', ug_per_g: 133.85, note: 'Woody/Spicy — ให้กลิ่นโทนเครื่องเทศ พริกไทย ไม้ + กระตุ้นความรู้สึกอุ่นในโพรงจมูก', class: 'Sesquiterpene' },
      { compound: 'Turmerone (ar-Turmerone)', ug_per_g: 130.87, note: 'Signature Aroma ของพริกแกงใต้/เหลือง — กลิ่นขมิ้นเฉพาะตัว มีบทบาทกำหนดกลิ่นเอกลักษณ์', class: 'Sesquiterpene Ketone' },
      { compound: 'Neral + Geranial (Citral)', ug_per_g: 7.58, note: 'กลิ่น Citrus/Lemony จากตะไคร้และผิวมะกรูด — เพิ่มความสดชื่นและตัดความเลี่ยน', class: 'Monoterpene Aldehyde' },
    ],
    total_voc_identified: 54,
    sensory_profile: 'Earthy + Peppery (พฤกษเคมีพริกไทยดำ/พริกหัวกลม), Citrus note จากพังงา/ภูเก็ต',
  },
  {
    paste: 'CP-06 (เขียวหวาน)', region: 'กลุ่มนิยมสากล',
    key_vocs: [
      { compound: 'Terpinen-4-ol', ug_per_g: null, note: 'กลิ่นสด เขียว สมุนไพร จากมะกรูดและส่วนผสมพืชตระกูลส้ม', class: 'Monoterpene Alcohol' },
      { compound: 'Limonene', ug_per_g: null, note: 'กลิ่น Citrus หลัก จากใบ/ผิวมะกรูด ระเหยได้เร็ว → ต้องใส่ท้ายสุด (Top Note Flash)', class: 'Monoterpene' },
      { compound: 'Cuminaldehyde', ug_per_g: null, note: 'กลิ่นยี่หร่า/ดิน ให้ความลึกและ Earthy character', class: 'Benzaldehyde' },
      { compound: 'α-Terpineol', ug_per_g: null, note: 'กลิ่นดอกไม้/สดชื่น ส่งผลต่อ Floral character ของแกงเขียวหวาน', class: 'Monoterpene Alcohol' },
    ],
    total_voc_identified: null,
    sensory_profile: 'Fresh Green + Floral + Citrus (ยี่หร่า + มะกรูด + ยี่หร่า)',
  },
  {
    paste: 'CP-04 (มัสมั่น)', region: 'กลุ่มนิยมสากล',
    key_vocs: [
      { compound: 'Phenol esters (Eugenol series)', ug_per_g: null, note: 'จากเครื่องเทศแห้ง (กานพลู อบเชย) — ให้กลิ่น Warming และ Clove-like', class: 'Phenylpropanoid' },
      { compound: 'Cineole (1,8-Cineole)', ug_per_g: null, note: 'จากลูกกระวาน — กลิ่นสดเย็น Camphor-like ให้ความลึกและกระตุ้นประสาทรับกลิ่น', class: 'Oxide Terpene' },
    ],
    total_voc_identified: 99,
    sensory_profile: 'Warming + Complex Spice + Roasted (มีเครื่องเทศแห้ง >15 ชนิด)',
  },
];

export const ANTIOXIDANT_DATA = [
  {
    paste: 'CP-06 (แกงกะเพรา/เขียวหวาน)', label_color: '#27AE60',
    dpph_ug_te_g: 268.22,
    frap_ug_te_g: 5662.43,
    orac: 'สูงสุดในบรรดาเครื่องแกงทดสอบ',
    mechanism: 'Hydrogen atom transfer + Radical adduct formation',
    note: 'อนุมูลอิสระสูงสุดจากใบกะเพราและสมุนไพรสด — ส่งผลต่อ Functional food positioning',
  },
  {
    paste: 'CP-04 (มัสมั่น)', label_color: '#8E44AD',
    dpph_ug_te_g: null,
    frap_ug_te_g: null,
    orac: 'สูง — จาก Phytochemical profiling 99 ชนิด',
    mechanism: 'LC-ESI-QTOF-MS/MS analysis',
    note: 'มีสารประกอบฟีนอลจากเครื่องเทศแห้งหลายชนิดรวมตัวกัน → Synergistic antioxidant effect',
  },
  {
    paste: 'CP-02 (แกงใต้)', label_color: '#F39C12',
    dpph_ug_te_g: null,
    frap_ug_te_g: null,
    orac: 'TPC 30–68 mg GAE/100g',
    mechanism: 'Curcumin-driven antioxidant',
    note: 'TFC 0.10–5.60 mg CE/100g — ตัวอย่างจากจังหวัดปัตตานีมีค่าสูงสุด',
  },
];

export const COCONUT_CHEMISTRY = {
  cocosin_protein_kda: 55,
  emulsion_type: 'Oil-in-water (O/W)',
  emulsifier: 'Cocosin (55 kDa) — Natural emulsifier ห่อหุ้มหยดไขมัน',
  cracking_technique: 'เคี่ยวกะทิให้แตกมัน (Emulsion destabilization)',
  mechanism: [
    'ความร้อนต่อเนื่อง → น้ำระเหย → ความเข้มข้นของส่วนไขมันเพิ่ม',
    'Cocosin denaturation (Unfolding) → ลด Zeta potential',
    'โปรตีนจับกันเป็นโครงตาข่าย (Flocculation)',
    'Coalescence → หยดไขมันรวมกัน → น้ำมันลอยขึ้นเหนือผิวกะทะ',
  ],
  lipophilic_solvent_role: 'น้ำมันมะพร้าว (ที่แตกมัน) = ตัวทำละลาย Lipophilic ชั้นยอด → สกัดสาร Capsaicin, Carotenoid, Curcumin ออกมาได้อย่างมีประสิทธิภาพ',
  maillard_temp: '≥ 120°C (surface temp during stir-frying)',
  maillard_note: 'ปฏิกิริยาเมลลาร์ดเกิดเร็วและรุนแรงเมื่อผัดเครื่องแกงกับกะทิที่แตกมัน → Melanoidins (สีน้ำตาล) + Pyrazines (กลิ่นถั่วอบ/คั่ว)',
  tpc_increase: 'Total Phenolic Content เพิ่มขึ้นอย่างมีนัยสำคัญ (p < 0.05) หลังผ่านความร้อน → Cell wall disruption → Bound phenolics หลุดออก',
};