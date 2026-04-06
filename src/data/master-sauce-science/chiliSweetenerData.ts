import type { ChiliSpecies, Sweetener } from '../../types';

export const CHILI_SPECIES: ChiliSpecies[] = [
  {name:'พริกขี้หนูสวน',species:'C. frutescens',shu_min:50000,shu_max:100000,cap_mg_g:3.76,color:'แดง/เขียว',usage:'น้ำจิ้ม, ต้มยำ, ส้มตำ'},
  {name:'พริกกะเหรี่ยง',species:'C. frutescens',shu_min:100000,shu_max:130000,cap_mg_g:null,color:'แดงส้ม/ขาวนวล',usage:'แกงป่า, พริกแห้ง'},
  {name:'พริกขี้หนูหัวเรือ',species:'C. frutescens',shu_min:87135,shu_max:87135,cap_mg_g:null,color:'แดงส้ม',usage:'บริโภคสด, พริกแห้ง'},
  {name:'พริกจินดา',species:'C. annuum',shu_min:30000,shu_max:75000,cap_mg_g:1.8,color:'แดงเข้ม',usage:'ซอสพริก, พัดเม็ด, ส้มตำ'},
  {name:'พริกยอดสน',species:'C. annuum',shu_min:30000,shu_max:50000,cap_mg_g:null,color:'แดงวาว',usage:'พริกป่น, พริกคั่ว'},
  {name:'พริกห้วยสีทน',species:'C. annuum',shu_min:78100,shu_max:78100,cap_mg_g:null,color:'แดงจัด',usage:'พริกแห้งคุณภาพสูง'},
  {name:'พริกเหลือง',species:'C. frutescens',shu_min:50000,shu_max:100000,cap_mg_g:null,color:'เหลือง/ส้ม',usage:'พริกดอง, น้ำจิ้ม, อาหารใต้'},
  {name:'พริกชี้ฟ้า',species:'C. annuum',shu_min:7500,shu_max:30000,cap_mg_g:0.76,color:'แดง/เหลือง',usage:'แกงเผ็ด, ตกแต่งจาน'},
  {name:'พริกหนุ่ม',species:'C. annuum',shu_min:7500,shu_max:20000,cap_mg_g:null,color:'เขียวอ่อน',usage:'น้ำพริกหนุ่ม, พริกยัดไส้'},
  {name:'พริกหยวก',species:'C. annuum',shu_min:0,shu_max:500,cap_mg_g:null,color:'เขียวอ่อน/ขาวเหลือง',usage:'ผัดพริกหยวก, ยัดไส้ทอด'},
  {name:'Pepper X',species:'C. chinense',shu_min:2693000,shu_max:2693000,cap_mg_g:null,color:'เหลืองเขียว',usage:'อ้างอิง Guinness 2023'},
  {name:'Carolina Reaper',species:'C. chinense',shu_min:1641183,shu_max:2200000,cap_mg_g:null,color:'แดง',usage:'อ้างอิงเท่านั้น'},
];

export const SWEETENERS: Sweetener[] = [
  {name:'น้ำตาลมะพร้าวแม่กลอง',gi:35,brix:67,ash:2.1,caramelLimit:165,usedWith:['CP-01','CP-06'],note:'GI ต่ำ เหมาะ Premium Health Market',flavor:'Caramel, coconut, mild molasses'},
  {name:'น้ำตาลโตนดเมืองเพชร',gi:40,brix:74,ash:1.8,caramelLimit:165,usedWith:['CP-04'],note:'ห้ามเคี่ยวเกิน 170°C → Pyrolysis → รสขม',flavor:'Deep caramel, smoky, complex'},
  {name:'น้ำตาลจาก (Nipah)',gi:42,brix:62,ash:3.76,caramelLimit:160,usedWith:['CP-02','CP-05'],note:'Ash 3.76% → ความหนืดและมิติมวลรส',flavor:'Subtle, floral, mineral'},
];