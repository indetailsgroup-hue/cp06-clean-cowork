export const KAPI_DATABASE = {
  raw_materials: [
    {id:'เคยตาดำ',sci:'Mesopodopsis sp.',origin:'คลองโคน, ปากน้ำบางปะกง',note:'เกรดพรีเมียม — เนียนนุ่ม หอมนวล มีจุดดำ',usage:'น้ำพริกชั้นสูง, ข้าวคลุกกะปิ'},
    {id:'เคยตาแดง',sci:'Acetes sp.',origin:'ระยอง, ตราด, พังงา',note:'สีม่วงเข้ม รสจัด — เหมาะทุกการใช้งาน',usage:'เครื่องแกง, น้ำพริกทั่วไป'},
    {id:'กุ้งฝอย',sci:'Macrobrachium sp.',origin:'แหล่งน้ำจืด, ชายฝั่ง',note:'เนื้อหยาบ สีชมพูสว่าง',usage:'แกงพื้นบ้าน, น้ำปลาหวาน'},
    {id:'กากน้ำปลา',sci:'-',origin:'โรงงานน้ำปลา',note:'เนื้อหยาบ เค็มจัด ราคาถูก',usage:'ผสมพริกแกงอุตสาหกรรม'},
  ],
  regional_ratios: [
    {region:'เพชรบุรี',ratio:'5:1',sun_days:'2–3 แดด',ferment_months:'1–2',result:'เค็มจัด เหมาะสำหรับแกง'},
    {region:'สมุทรสาคร',ratio:'10:1',sun_days:'1–2 แดด',ferment_months:'2–3',result:'สมดุล นิยมในเชิงอุตสาหกรรม'},
    {region:'ระยอง/ตราด',ratio:'12:1',sun_days:'1 แดด (10ชม.)',ferment_months:'3–4',result:'หวานจากเนื้อเคย สีม่วงสวย'},
    {region:'สงขลา (เทพา)',ratio:'10:1',sun_days:'2 แดด',ferment_months:'4–6',result:'หอมนวล เนื้อละเอียดมาก'},
    {region:'พังงา/ระนอง',ratio:'15:1',sun_days:'เน้นการเกรอะน้ำ',ferment_months:'2+',result:'โปรตีนสูง กลิ่นแรงสะอาด'},
  ],
  brands: [
    {name:'ตราชั่ง',origin:'ระยอง',material:'เคยตาแดง',grade:'Premium',note:'หอมจากระยอง เกลือคุณภาพสูง เหมาะสายคีโต'},
    {name:'เคยระนอง',origin:'ระนอง',material:'เคย 100%',grade:'Premium',note:'ไม่ผสมแป้ง สีไม่คล้ำดำ'},
    {name:'กุ้งไทย',origin:'ภาคใต้',material:'เคยสด',grade:'Standard',note:'มีไอโอดีนธรรมชาติ มาตรฐานฮาลาล'},
    {name:'เรือใบ',origin:'ระยอง',material:'เคยตาแดง',grade:'Standard',note:'มาตรฐาน GMP แผ่นกันชื้นในกระปุก'},
    {name:'แม่ประนอม',origin:'ทั่วไป',material:'เคยผสม',grade:'Standard',note:'รสชาติมาตรฐาน เหมาะปรุงอาหารหลากหลาย'},
    {name:'กะปิเทพา',origin:'สงขลา',material:'เคย 96% + เกลือ 4%',grade:'OTOP 5★',note:'ฮาลาล เนียนละเอียด ส่งออกมาเลเซีย'},
    {name:'กะปิเกาะช้าง',origin:'ตราด',material:'เคย 100%',grade:'OTOP 5★',note:'ราดหน้าด้วยเทียน ปิดผนึกกลิ่น เคย:เกลือ 12:1'},
  ],
  fermentation_chemistry: {
    key_enzyme: 'Endogenous Proteases (จากระบบทางเดินอาหารของเคย)',
    products: ['Amino acids', 'Glutamic acid → Umami', 'Pyrazines (Maillard เมื่อคั่วกะปิ)'],
    color_mechanism: 'Melanoidins จาก Maillard reaction ระหว่าง Amino acids + Reducing sugars',
    salt_function: 'NaCl 20% → ยับยั้งจุลินทรีย์ที่ไม่พึงประสงค์ ควบคุม fermentation',
  },
};

export const FISH_SAUCE_DATABASE = {
  standards: {
    authentic: { total_N_g_L: 9, NaCl_g_L: 200, amino_N_ratio: '40–60%', gn_ratio: '0.4–0.6', sediment_max_g_L: 1.1 },
    mixed:     { total_N_g_L: 4, NaCl_g_L: null, amino_N_ratio: 'N/A',     gn_ratio: 'N/A',     sediment_max_g_L: 0.1 },
    standard_ref: 'ประกาศกระทรวงสาธารณสุข ฉบับที่ 203 พ.ศ. 2543 + มอก. 3-2526',
  },
  brands: [
    {name:'หอยเป๋าฮื้อ',  fish:'ปลาไส้ตัน',   fish_pct:76, salt_pct:23, sugar_pct:1,  price_thb:45,  size_ml:300,  grade:'Premium',  note:'รสกลมกล่อม หอมนวล เหยาะจิ้ม'},
    {name:'เมกาเชฟ',     fish:'ปลาแอนโชวี่',  fish_pct:70, salt_pct:27, sugar_pct:2,  price_thb:55,  size_ml:750,  grade:'Premium',  note:'หมัก 2 ปี บรรจุขวดแก้ว ไม่ใส่วัตถุกันเสีย'},
    {name:'ปลาหมึก (Gold)',fish:'ปลาไส้ตัน',  fish_pct:70, salt_pct:25, sugar_pct:0,  price_thb:30,  size_ml:750,  grade:'Premium',  note:'หมัก 18 เดือน ปราศจากน้ำตาล เหมาะสายคีโต'},
    {name:'หอยนางรม (Gold)',fish:'ปลาไส้ตัน', fish_pct:null,salt_pct:null,sugar_pct:null,price_thb:null,size_ml:750, grade:'Premium',  note:'โรงงานอายุ 84 ปี เค็มนำ หวานตาม'},
    {name:'ทิพรส',        fish:'ปลากะตัก',    fish_pct:65, salt_pct:31, sugar_pct:4,  price_thb:30,  size_ml:750,  grade:'Mainstream',note:'แบรนด์แรกของไทย กลิ่นหอมแรงเมื่อโดนความร้อน'},
    {name:'ตราชู ตราชั่ง', fish:'ปลาไส้ตัน',  fish_pct:68, salt_pct:31, sugar_pct:1,  price_thb:37,  size_ml:750,  grade:'Mainstream',note:'แบรนด์ในตำนานจากระยอง รสเค็มแหลมสไตล์ดั้งเดิม'},
    {name:'พรพิมล',      fish:'ปลาไส้ตัน',   fish_pct:75, salt_pct:25, sugar_pct:0,  price_thb:105, size_ml:750,  grade:'OTOP Premium',note:'สูตรพื้นเมืองไม่ใส่น้ำตาล ระยอง/ตราด'},
    {name:'สามกระต่าย',  fish:'ปลากะตัก',    fish_pct:65, salt_pct:null,sugar_pct:null,price_thb:75, size_ml:null, grade:'OTOP',     note:'OTOP 5 ดาว จ.ตราด ส่งออกประเทศเพื่อนบ้าน'},
    {name:'น้านวล',      fish:'ปลาสร้อย',     fish_pct:75, salt_pct:20, sugar_pct:5,  price_thb:25,  size_ml:750,  grade:'OTOP',     note:'น้ำปลาจืดน้ำ จ.สุโขทัย รสกลมกล่อม'},
    {name:'ปลาคู่',      fish:'ปลาไส้ตัน',   fish_pct:65, salt_pct:35, sugar_pct:null,price_thb:58,  size_ml:750,  grade:'OTOP',     note:'โรงน้ำปลาร้อยปี จ.ชลบุรี รสกลมกล่อม'},
    {name:'Goodlife',     fish:'ปลาไส้ตัน',   fish_pct:null,salt_pct:null,sugar_pct:null,price_thb:null,size_ml:750, grade:'Health',   note:'ลดโซเดียม 40% ใช้เกลือโพแทสเซียม'},
    {name:'น้ำปลาเจ (ปลาหมึก Vegan)',fish:'-', fish_pct:0,  salt_pct:null,sugar_pct:null,price_thb:null,size_ml:180, grade:'Vegan',    note:'สาหร่ายคอมบุ + เห็ดชิตาเกะ 100% plant-based'},
  ],
  fish_types: {
    sea: ['ปลากะตัก (Anchovy) = วัตถุดิบที่ดีที่สุดสำหรับน้ำปลาแท้ — Autolysis enzyme สูง',
          'ปลาอกกะแล้ (Herring) = ผู้ใหญ่แดง สมุทรสงคราม — หัวน้ำปลารสฉูดฉาด'],
    freshwater: ['ปลาสร้อย = สุโขทัย พิษณุโลก นครสวรรค์',
                 'ปลาซิวแก้ว, ปลากล้วย = ลุ่มแม่น้ำโขง'],
    innovative: ['ปลาหมอคางดำ = ตราหับเผย แม่กลอง — นวัตกรรมแก้ปัญหาสิ่งแวดล้อม'],
  },
};