import type { CurryPaste } from '../../types';

export const CP_DATABASE: Record<string, CurryPaste> = {
  'CP-01': {
    id:'CP-01', name_th:'เครื่องแกงส้มภาคกลาง', name_en:'Central Sour Curry Paste',
    use_with:['แกงส้มผักรวม','แกงส้มปลา'], label_color:'#E74C3C',
    target_gp:65, yield_index:0.893,
    target_ph:{min:4.0,max:4.4,optimal:4.2}, target_brix:{min:22,max:26,optimal:24},
    target_aw:0.91, shelf_life_days_chilled:7, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกชี้ฟ้าแห้ง','กระเทียม','หอมแดง'],compounds:['Capsanthin','Capsaicin','Allicin','Quercetin']},
      middle:{ingredients:['กระชาย'],compounds:['Pinostrobin','Galangin']},
      top:{ingredients:['กะปิแท้'],compounds:['Valeric acid','Umami peptides']}
    },
    ingredients:[
      {name:'พริกชี้ฟ้าแห้ง (แช่น้ำ 15 นาที)',note:'Base',weight_g:3500,yield_loss_pct:0,active_compound:'Capsanthin, Capsaicin',function:'สีแดงส้มและโครงสร้างเผ็ด',shu_range:'30000–70000'},
      {name:'หอมแดงไทย',note:'Base',weight_g:2500,yield_loss_pct:10,active_compound:'Quercetin',function:'ความหวานธรรมชาติและ Body'},
      {name:'กระเทียมไทย',note:'Base',weight_g:1500,yield_loss_pct:8,active_compound:'Allicin',function:'รสเข้มและต้านจุลชีพ'},
      {name:'กระชาย (ยูดผิว)',note:'Middle',weight_g:1500,yield_loss_pct:15,active_compound:'Pinostrobin, Galangin',function:'ดับคาว TMA จากปลา + ต้านจุลชีพ broad-spectrum (2.5 wt% → shelf life ×6, BATCH-34)'},
      {name:'กะปิแท้ (ระนอง/เคย)',note:'Top',weight_g:800,yield_loss_pct:0,active_compound:'Valeric acid, Umami peptides',function:'Umami และกลิ่นเอกลักษณ์'},
      {name:'เกลือสมุทร',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'สกัดน้ำมันหอมระเหย +40%'},
    ],
    pounding_steps:[
      {step:1,time_min:'0–10',action:'โขลกพริกแห้งกับเกลือ',temp_c:null,chem_mechanism:'NaCl = Abrasive → Cell wall → Capsanthin กระจายในน้ำมัน',physical_sign:'เนื้อละเอียด สีแดงเข้ม'},
      {step:2,time_min:'10–20',action:'ใส่หอมแดง กระเทียม',temp_c:null,chem_mechanism:'Allicin + Sulfide → กลิ่นหอมสกัด',physical_sign:'Paste เหนียว สีส้มเข้ม'},
      {step:3,time_min:'20–27',action:'ใส่กระชาย',temp_c:null,chem_mechanism:'Pinostrobin ดับ TMA (คาวปลา) + pinocembrin ยับยั้ง Enterobacteriaceae, L. monocytogenes (BATCH-34)',physical_sign:'กลิ่นฉุนลดลง'},
      {step:4,time_min:'27–30',action:'ใส่กะปิ',temp_c:null,chem_mechanism:'Umami peptides รวมตัว → Flavor Intensity',physical_sign:'Paste เหนียวแน่น กลิ่นหอมรวม'},
    ],
    critical_steps:[
      {type:'HACCP-CCP',description:'ห้ามแช่พริกแห้งนานเกิน 30 นาที → Capsanthin oxidise สีหม่น',enzyme:'LOX (Lipoxygenase)',limit:'แช่น้ำ ≤ 30 นาที, Temp ≤ 25°C'},
      {type:'QUALITY-CCP',description:'ห้ามใส่กะปิก่อนพริก → Volatile sulfides ระเหยก่อนถูกกัก',enzyme:null,limit:'ใส่กะปิในขั้นตอนสุดท้ายเท่านั้น'},
    ]
  },
  'CP-02': {
    id:'CP-02', name_th:'เครื่องแกงส้มภาคใต้ (แกงเหลือง)', name_en:'Southern Turmeric Curry Paste',
    use_with:['แกงส้มภาคใต้ทุกชนิด'], label_color:'#F39C12',
    target_gp:67, yield_index:0.88,
    target_ph:{min:4.0,max:4.5,optimal:4.2}, target_brix:{min:20,max:25,optimal:22},
    target_aw:0.90, shelf_life_days_chilled:7, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกขี้หนูแห้ง (ยอดสน)','กระเทียม'],compounds:['Capsaicin สูง','Allicin']},
      middle:{ingredients:['ขมิ้นชันสด'],compounds:['Curcumin']},
      top:{ingredients:['กะปิแกงใต้'],compounds:['Trimethylamine oxide']}
    },
    ingredients:[
      {name:'พริกขี้หนูแห้ง (ยอดสน)',note:'Base',weight_g:4000,yield_loss_pct:0,active_compound:'Capsaicin สูง',function:'ความเผ็ดแหลมคม',shu_range:'50000–100000'},
      {name:'ขมิ้นชันสด',note:'Middle',weight_g:2000,yield_loss_pct:20,active_compound:'Curcumin (สีเหลืองทอง)',function:'สีและต้านอักเสบ'},
      {name:'กระเทียมไทย',note:'Middle',weight_g:2000,yield_loss_pct:8,active_compound:'Allicin',function:'รสเข้มและ Binding'},
      {name:'กะปิแกงใต้',note:'Top',weight_g:1800,yield_loss_pct:0,active_compound:'Trimethylamine oxide',function:'Umami ภาคใต้เข้มข้น'},
      {name:'เกลือสมุทร',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP',description:'ขมิ้นชันต้องมีอายุ ≥ 9 เดือน → ค่าสี b* (yellow) CIELab* สูงสุด',enzyme:'Curcuminase',limit:'อายุขมิ้น ≥ 9 เดือน'},
    ]
  },
  'CP-03': {
    id:'CP-03', name_th:'เครื่องแกงกะหรี่ไทย', name_en:'Thai Curry Paste (Karee)',
    use_with:['แกงกะหรี่ไก่','แกงกะหรี่ผัก'], label_color:'#E67E22',
    target_gp:63, yield_index:0.90,
    target_ph:{min:5.0,max:5.5,optimal:5.2}, target_brix:{min:25,max:30,optimal:27},
    target_aw:0.92, shelf_life_days_chilled:7, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกชี้ฟ้าแห้ง (แกงเมล็ด)'],compounds:['Capsanthin (สีแดงสว่าง)']},
      middle:{ingredients:['ผงกะหรี่'],compounds:['Curcumin','Cineole','Piperine']},
      top:{ingredients:['ใบกะหรี่สด'],compounds:['Linalool','β-Pinene']}
    },
    ingredients:[
      {name:'พริกชี้ฟ้าแห้ง (แกงเมล็ด)',note:'Base',weight_g:3000,yield_loss_pct:0,active_compound:'Capsanthin',function:'สีแดงส้มสว่าง ไม่เน้นเผ็ด',shu_range:'30000–50000'},
      {name:'ผงกะหรี่มาตรฐาน',note:'Middle',weight_g:2500,yield_loss_pct:0,active_compound:'Curcumin, Cineole, Piperine',function:'กลิ่นแกงกะหรี่ทับซ้อน'},
      {name:'กระเทียมไทย',note:'Base',weight_g:2000,yield_loss_pct:8,active_compound:'Allicin',function:'โครงสร้างรสเข้ม'},
      {name:'ใบกะหรี่สด',note:'Top',weight_g:800,yield_loss_pct:5,active_compound:'Linalool, β-Pinene',function:'Top Note หอมสดเฉพาะตัว'},
      {name:'เกลือ',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP',description:'คั่วผงกะหรี่ไฟอ่อนเท่านั้น (ไม่เกิน 140°C) เพื่อป้องกันกลิ่นไหม้และโน้ตขม',enzyme:null,limit:'อุณหภูมิผิวกระทะ ≤ 140°C และคั่วไม่เกิน 2 นาที'},
      {type:'HACCP-CCP',description:'ใบกะหรี่ต้องล้าง-สะเด็ดน้ำให้แห้งก่อนตำเพื่อลดความชื้นและโอกาสปนเปื้อน',enzyme:null,limit:'ความชื้นผิวใบต่ำ ไม่มีหยดน้ำก่อนผสม'},
    ]
  },
  'CP-04': {
    id:'CP-04', name_th:'เครื่องแกงมัสมั่น', name_en:'Massaman Curry Paste',
    use_with:['แกงมัสมั่นไก่','แกงมัสมั่นเนื้อ'], label_color:'#8E44AD',
    target_gp:62, yield_index:0.87,
    target_ph:{min:5.0,max:5.5,optimal:5.3}, target_brix:{min:28,max:35,optimal:30},
    target_aw:0.88, shelf_life_days_chilled:10, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกบางช้างแห้ง','พริกจินดาแห้ง'],compounds:['Capsanthin','Phenolic compounds']},
      middle:{ingredients:['อบเชย','ลูกกระวาน','ยี่หร่า'],compounds:['Cinnamaldehyde','1,8-Cineole','Cuminaldehyde']},
      top:{ingredients:['ใบมะกรูด'],compounds:['Limonene','Citronellal']}
    },
    ingredients:[
      {name:'พริกบางช้างแห้ง',note:'Base',weight_g:2000,yield_loss_pct:0,active_compound:'Capsanthin',function:'สีแดงเข้มสวยงาม',shu_range:'10000–30000'},
      {name:'พริกจินดาแห้ง',note:'Base',weight_g:1500,yield_loss_pct:0,active_compound:'Phenolic compounds',function:'กลิ่นหอมนวลหลังคั่ว',shu_range:'30000–70000'},
      {name:'อบเชยจีน (Cassia)',note:'Middle',weight_g:800,yield_loss_pct:0,active_compound:'Cinnamaldehyde',function:'Identity กลิ่นมัสมั่น'},
      {name:'ลูกกระวานไทย',note:'Middle',weight_g:600,yield_loss_pct:0,active_compound:'1,8-Cineole',function:'กลิ่นสดเย็น'},
      {name:'ยี่หร่า',note:'Middle',weight_g:400,yield_loss_pct:0,active_compound:'Cuminaldehyde',function:'กลิ่นดินและความลึก'},
      {name:'ใบมะกรูด',note:'Top',weight_g:300,yield_loss_pct:5,active_compound:'Limonene, Citronellal',function:'Top Note สดใส เปิดกล่องหอม'},
      {name:'หอมแดง',note:'Base',weight_g:2000,yield_loss_pct:10,active_compound:'Quercetin',function:'ความหวานธรรมชาติ'},
      {name:'กระเทียม',note:'Base',weight_g:1200,yield_loss_pct:8,active_compound:'Allicin',function:'รสเข้ม'},
      {name:'เกลือ',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP',description:'ใช้น้ำตาลโตนดเมืองเพชรเท่านั้น ห้ามเคี่ยวเกิน 170°C → Pyrolysis (รสขม)',enzyme:'Caramelization',limit:'น้ำตาลโตนด ≤ 165°C'},
      {type:'QUALITY-CCP',description:'ห้ามทุบกระเทียมก่อนใส่ → Alliinase → Allicin (รสขมฉุน)',enzyme:'Alliinase',limit:'สับกระเทียมหยาบ ไม่ทุบ'},
    ]
  },
  'CP-05': {
    id:'CP-05', name_th:'เครื่องแกงพะแนง', name_en:'Phanaeng Curry Paste',
    use_with:['พะแนงไก่','พะแนงเนื้อ'], label_color:'#C0392B',
    target_gp:64, yield_index:0.89,
    target_ph:{min:5.5,max:6.0,optimal:5.7}, target_brix:{min:30,max:38,optimal:34},
    target_aw:0.87, shelf_life_days_chilled:10, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกชี้ฟ้าแห้ง','พริกขี้หนูแห้ง'],compounds:['Capsanthin','Capsaicin']},
      middle:{ingredients:['ถั่วลิสงคั่ว'],compounds:['Resveratrol','Arachidic acid']},
      top:{ingredients:['ใบมะกรูด'],compounds:['Citronellal','Limonene']}
    },
    ingredients:[
      {name:'พริกชี้ฟ้าแห้ง',note:'Base',weight_g:3000,yield_loss_pct:0,active_compound:'Capsanthin, Capsaicin',function:'สีแดงเข้มและเผ็ดปานกลาง'},
      {name:'พริกขี้หนูแห้ง',note:'Base',weight_g:1500,yield_loss_pct:0,active_compound:'Capsaicin สูง',function:'เพิ่มความเผ็ดสดใส'},
      {name:'ถั่วลิสงคั่ว',note:'Middle',weight_g:2500,yield_loss_pct:5,active_compound:'Resveratrol, Arachidic acid',function:'ความมัน Body หนา'},
      {name:'ใบมะกรูด',note:'Top',weight_g:400,yield_loss_pct:5,active_compound:'Citronellal, Limonene',function:'Top Note สดเฉพาะตัว'},
      {name:'กระเทียม',note:'Base',weight_g:1600,yield_loss_pct:8,active_compound:'Allicin',function:'รสเข้ม'},
      {name:'เกลือ',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP',description:'ถั่วลิสงต้องคั่วใหม่และปล่อยเย็นก่อนตำ เพื่อเลี่ยงกลิ่นหืนจากไขมันออกซิไดซ์',enzyme:'Lipoxygenase',limit:'อุณหภูมิถั่วก่อนตำ ≤ 35°C และไม่มีกลิ่นเหม็นหืน'},
      {type:'HACCP-CCP',description:'ควบคุมความชื้นสูตรพะแนงเพื่อยืดอายุเก็บและลดความเสี่ยงจุลินทรีย์',enzyme:null,limit:'aw เป้าหมาย ≤ 0.87 และเก็บเย็นทันทีหลังผลิต'},
    ]
  },
  'CP-06': {
    id:'CP-06', name_th:'เครื่องแกงเขียวหวาน', name_en:'Green Curry Paste',
    use_with:['แกงเขียวหวานไก่','แกงเขียวหวานเต้าหู้'], label_color:'#27AE60',
    target_gp:66, yield_index:0.91,
    target_ph:{min:5.5,max:6.0,optimal:5.8}, target_brix:{min:18,max:24,optimal:21},
    target_aw:0.92, shelf_life_days_chilled:7, shelf_life_months_frozen:6,
    note_classification:{
      base:{ingredients:['พริกขี้หนูเขียวสด','พริกชี้ฟ้าเขียว'],compounds:['Chlorophyll a/b','Capsaicin']},
      middle:{ingredients:['ตะไคร้','ข่า'],compounds:['Citral','Geraniol','Galangin']},
      top:{ingredients:['ใบมะกรูด','ใบโหระพาสด'],compounds:['Limonene','Citronellal','Estragole']}
    },
    ingredients:[
      {name:'พริกขี้หนูเขียวสด',note:'Base',weight_g:3500,yield_loss_pct:5,active_compound:'Capsaicin, Chlorophyll',function:'สีเขียวมรกตและเผ็ดแหลม',shu_range:'50000–100000'},
      {name:'พริกชี้ฟ้าเขียว',note:'Base',weight_g:1500,yield_loss_pct:5,active_compound:'Chlorophyll b',function:'เพิ่มมวลสีเขียว ลดเผ็ด'},
      {name:'ตะไคร้ (หั่นบาง)',note:'Middle',weight_g:2000,yield_loss_pct:20,active_compound:'Citral, Geraniol',function:'Middle Identity กลิ่นไทยแท้'},
      {name:'ข่า (แก่)',note:'Middle',weight_g:1000,yield_loss_pct:15,active_compound:'Galangin',function:'ฆ่าเชื้อและกลิ่นดิน'},
      {name:'ใบมะกรูด ⚠️',note:'Top',weight_g:500,yield_loss_pct:5,active_compound:'Limonene, Citronellal',function:'Top Note — ใส่ท้ายสุดเท่านั้น!'},
      {name:'ใบโหระพาสด',note:'Top',weight_g:300,yield_loss_pct:5,active_compound:'Estragole',function:'Top Note สดชื่น'},
      {name:'กระเทียม',note:'Base',weight_g:800,yield_loss_pct:8,active_compound:'Allicin',function:'รสเข้ม'},
      {name:'เกลือ',note:'Abrasive',weight_g:200,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP — CRITICAL 🚨',description:'ควบคุมอุณหภูมิบดต่ำกว่า 20°C — Chlorophyllase ย่อย Chlorophyll → Pheophytin (สีคล้ำ)',enzyme:'Chlorophyllase',limit:'Temp ≤ 20°C ตลอดการบด (ใช้น้ำแข็งเย็น)'},
      {type:'HACCP-CCP',description:'ห้ามใส่ใบมะกรูดในขั้นตอนบด — Limonene สลายจากความร้อนเสียดสี',enzyme:null,limit:'ใบมะกรูดใส่ท้ายสุด ขั้นตอน Top Note Flash เท่านั้น'},
    ]
  },
};