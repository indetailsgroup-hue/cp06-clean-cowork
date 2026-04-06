export type GuideAsset = {
  file: string;
  label: string;
  description: string;
  audience: string;
};

export const GUIDE_ASSETS: GuideAsset[] = [
  {
    file: 'kitchen-user-guide-th.html',
    label: 'คู่มือพนักงานครัว',
    description: 'ทางลัดสำหรับเปิด workflow ประจำวัน, Dashboard, สูตรอาหาร, Master Sauce และการลงข้อมูลหน้างาน',
    audience: 'ครัว',
  },
  {
    file: 'manager-shift-sop-th.html',
    label: 'SOP ผู้จัดการครัว',
    description: 'เช็กลำดับเปิดวัน, คุมเมนูเสี่ยง, ปิดรายการค้าง และเตรียม preset follow-up สำหรับวันถัดไป',
    audience: 'ผู้จัดการ',
  },
];