/**
 * Experimental CP overlay — CONDITIONAL status
 *
 * CP-06 + Trisodium citrate (E331(iii)) 0.3% w/w color-stabilizer overlay.
 *
 * Status: CONDITIONAL-GO (R&D `/cp-recipe-review` 2026-04-19)
 *  - Safety GATE: PASS (pH 4.72 predicted, a_w 0.92, Na⁺ offset via −10..15% salt)
 *  - Cost / QA: PASS
 *  - Sensory: PENDING ISO 4120 triangle test (N≥30 panelists)
 *
 * DO NOT merge into `CP_DATABASE` until sensory PASS is logged.
 * Overlay is gated behind `FEATURE_FLAGS.CP06_CITRATE_OVERLAY` (default OFF).
 *
 * Proposal: Second Brain/01-Projects/Thai Curry Cloud Kitchen/Node Patch Proposals/
 *   CP-06-2026-04-19-citrate.md
 * MIRS: Second Brain/06-Templates/Ingredient-Readiness-Checklist-citrate.md
 */
import type { CurryPaste } from '../../types';

// NOTE: reduce salt 10–15% to offset Na⁺ load per sensory agent Option A
export const CP_DATABASE_EXPERIMENTAL: Record<string, CurryPaste> = {
  'CP-06': {
    id:'CP-06', name_th:'เครื่องแกงเขียวหวาน (CONDITIONAL + citrate overlay)', name_en:'Green Curry Paste (experimental)',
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
      // NOTE: reduce salt 10–15% to offset Na⁺ load per sensory agent Option A (baseline 200 g → 170–180 g)
      {name:'เกลือ (ลด 10–15% ชดเชย Na⁺ จาก citrate)',note:'Abrasive',weight_g:175,yield_loss_pct:0,active_compound:'NaCl',function:'Abrasive'},
      {name:'ไตรโซเดียมซิเตรต (E331(iii))',note:'Additive',weight_g:30,yield_loss_pct:0,active_compound:'Trisodium citrate — Fe²⁺/Cu²⁺ chelator',function:'Color stability in 7-day cold chain (CONDITIONAL — awaiting ISO 4120 triangle test)'},
    ],
    critical_steps:[
      {type:'QUALITY-CCP — CRITICAL 🚨',description:'ควบคุมอุณหภูมิบดต่ำกว่า 20°C — Chlorophyllase ย่อย Chlorophyll → Pheophytin (สีคล้ำ)',enzyme:'Chlorophyllase',limit:'Temp ≤ 20°C ตลอดการบด (ใช้น้ำแข็งเย็น)'},
      {type:'HACCP-CCP',description:'ห้ามใส่ใบมะกรูดในขั้นตอนบด — Limonene สลายจากความร้อนเสียดสี',enzyme:null,limit:'ใบมะกรูดใส่ท้ายสุด ขั้นตอน Top Note Flash เท่านั้น'},
      {type:'PROCESSING-NOTE',description:'Pre-dissolve citrate in fish-sauce/water brine ≤ 20 °C; add LATE in wet-mix to respect CCP-04 chlorophyllase',enzyme:null,limit:'Temp ≤ 20 °C at addition · Loading 0.3% w/w'},
    ]
  },
};
