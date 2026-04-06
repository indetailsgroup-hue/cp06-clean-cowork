export const SALT_DATABASE = [
  {name:'เกลือสมุทร (Thai Sea Salt)', grade:'Food',      NaCl_pct:97.5, source:'เพชรบุรี, สมุทรสาคร, สมุทรสงคราม', note:'เม็ดปานกลาง สีขาว — Abrasive สำหรับโขลกพริกแกง +40% สกัดน้ำมันหอมระเหย', use:'เครื่องแกง, แกงทุกชนิด'},
  {name:'เกลือบริโภคทั่วไป (Table Salt)',grade:'Food',   NaCl_pct:99.5, source:'กระบวนการ Vacuum Evaporation', note:'มีไอโอดีนเสริม + Anti-caking agents ละลายเร็ว', use:'ปรุงรสทั่วไป, น้ำต้ม'},
  {name:'เกลือโคเชอร์ (Kosher Salt)',   grade:'Food',   NaCl_pct:99.0, source:'สกัดจากเหมือง/ทะเล', note:'เม็ดแบนใหญ่ ไม่มีไอโอดีน — ควบคุมปริมาณง่าย', use:'ถนอมเนื้อ, Brining ก่อน Sous Vide'},
  {name:'ดอกเกลือ (Fleur de Sel)',      grade:'Premium', NaCl_pct:98.0, source:'ฝรั่งเศส (Sel Gris)', note:'ผลึกบางชั้นบนผิวน้ำ ความชื้นสูง รสสัมผัสขมมีอ่อนหวาน', use:'Finishing salt เท่านั้น'},
  {name:'เกลือหิมาลัย (Himalayan Pink)',grade:'Premium', NaCl_pct:98.5, source:'ปากีสถาน (เหมือง Khewra)', note:'แร่ธาตุ 84 ชนิด รวม Fe (สีชมพู) — ตลาด Health/Keto', use:'ปรุงรส, ตกแต่ง'},
  {name:'เกลือสินเธาว์',              grade:'Regional', NaCl_pct:96.0, source:'ภาคอีสาน (สูบน้ำเกลือจากชั้นหินใต้ดิน)', note:'บริสุทธิ์ สีขาว ไม่มีไอโอดีนตามธรรมชาติ', use:'ปลาร้า, ถนอมอาหารอีสาน'},
  {name:'น้ำเกลือ 0.9% (Normal Saline)',grade:'Medical', NaCl_pct:0.9,  source:'กระบวนการทางการแพทย์', note:'Isotonic — ใช้ล้างผัก ลดฤทธิ์เอนไซม์ก่อนบรรจุ', use:'Food Safety / HACCP'},
];

export const SUGAR_DATABASE = [
  {name:'น้ำตาลทรายขาวบริสุทธิ์', gi:65, category:'Cane',    brands:['มิตรผล','KBS First','ษฎา','วังขนาย','ลิน'], price_kg:27, note:'Polarization สูง ไม่มีตะกอน — เหมาะขนม/เครื่องดื่มใส'},
  {name:'น้ำตาลทรายแดง',          gi:64, category:'Cane',    brands:['วังขนาย Organic'], price_kg:35,  note:'Soft Brown — กลิ่นคาราเมล เหมาะเบเกอรี่ คุกกี้ บราวนี่'},
  {name:'น้ำตาลกรวด',             gi:65, category:'Specialty', brands:['มิตรผล','ไร่ทิพย์','รุ่งนิรันดร์'], price_kg:45, note:'ผลึกใส — ต๋นุ ยาจีน ซุปก๋วยเตี๋ยว รสนิ่มนวล'},
  {name:'น้ำตาลไอซิ่ง (Icing)',   gi:65, category:'Specialty', brands:['ลิน','มิตรผล'], price_kg:55,  note:'ผงละเอียด + แป้งข้าวโพด — ตกแต่งขนม ครีมหน้าเค้ก'},
  {name:'น้ำตาลมะพร้าว (Coconut Sugar)',  gi:35, category:'Palm', brands:['สถานีแม่กลอง','กำนันแหยม','ปิ่นทอง','มิตรผล(ป๊ีบ)'], price_kg:90,  note:'แหล่ง: สมุทรสงคราม (อัมพวา), สมุทรสาคร (บ้านแพ้ว) — GI ต่ำสุด โพแทสเซียมสูง'},
  {name:'น้ำตาลโตนดเมืองเพชร',          gi:40, category:'Palm', brands:['ตาลบุรี','จ้าวตาล','ไร่เรา (Farmily)','ตาลไท'], price_kg:120, note:'สินค้า GI เพชรบุรี — กลิ่นคาราเมลเข้มข้น ⚠️ ห้ามเกิน 165°C (CCP CP-04)'},
  {name:'น้ำตาลจาก (Nipah Palm)',        gi:42, category:'Palm', brands:['ปากพนัง OTOP'], price_kg:150, note:'แหล่ง: ปากพนัง จ.นครศรีธรรมราช — หายาก Ash 3.76% ส่งผลต่อความหนืด'},
  {name:'น้ำตาลแวน่/อ้อยท้องถิ่น',       gi:55, category:'Palm', brands:['เชียงใหม่ OTOP','สกลนคร OTOP'], price_kg:80, note:'เหนือ/อีสาน — เคี่ยวน้ำอ้อยสดหยอดพิมพ์วงกลม'},
  {name:'หญ้าหวาน (Stevia)',             gi:0,  category:'Alternative', brands:['Equal','GreenSweet','Whole Sweet'], price_kg:null, note:'0 แคลอรี 100% จากพืช — Keto, เบาหวาน'},
  {name:'หล่อฮังก๊วย (Monk Fruit)',      gi:0,  category:'Alternative', brands:['Zalt','ไร่หวาน','3-Zero'], price_kg:null, note:'ใกล้เคียงน้ำตาลทรายมากสุด ไม่มีรสขมปลายลิ้น'},
  {name:'อิริทริทอล (Erythritol)',        gi:0,  category:'Alternative', brands:['หลากแบรนด์'], price_kg:null, note:'Sugar alcohol ไม่กระตุ้นอินซูลิน — หลักสำหรับ Keto baking'},
  {name:'แบะแซ (Maltose Syrup)',         gi:105,category:'Industrial',  brands:['อุตสาหกรรมขนม'], price_kg:null, note:'เพิ่มความหนืด ป้องกันตกผลึก ใช้ในขนมไทยบางประเภท'},
];