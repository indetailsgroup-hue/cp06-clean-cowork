import type { AssemblyPhase } from '../../types';

export const ASSEMBLY_PHASES: AssemblyPhase[] = [
  {phase:1,range:'0–30s',action:'ตักน้ำแกงเบส 250ml เร่งความร้อนถึง 100°C',temp:'100°C',startSec:0,endSec:30},
  {phase:2,range:'30–150s',action:'ใส่โปรตีน Sous Vide + ผัก Par-cooked อุ่นถึง 72.5°C',temp:'72.5°C',startSec:30,endSec:150},
  {phase:3,range:'150–210s',action:'Aroma Flash — ใส่ Top Note (Limonene / Estragole)',temp:'ปิดไฟ',startSec:150,endSec:210},
  {phase:4,range:'210–270s',action:'Vapor Capture — บรรจุ + Seal ทันที กักเก็บ VOCs',temp:'บรรจุ',startSec:210,endSec:270},
  {phase:5,range:'270–300s',action:'Label + QC Check — ตรวจสี, Brix, pH',temp:'QC',startSec:270,endSec:300},
];