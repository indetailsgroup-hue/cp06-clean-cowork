import { BookOpenText, ClipboardList, ExternalLink } from 'lucide-react';
import { GUIDE_ASSETS } from '../../../data/guideAssets';
import { Card } from '../../ui/Card';

const guideIcons = [BookOpenText, ClipboardList];

export function DashboardGuideShortcutCard() {
  return (
    <Card className="col-span-12 overflow-hidden bg-[radial-gradient(circle_at_top_right,_rgba(245,158,11,0.22),_transparent_26%),linear-gradient(135deg,#1c1b18_0%,#23461f_58%,#2D5A27_100%)] text-white shadow-xl shadow-stone-900/10">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200/90">Operational Guides</p>
          <h4 className="mt-2 text-2xl font-black">คู่มือพร้อมใช้งานสำหรับทีมครัวและหัวหน้ากะ</h4>
          <p className="mt-2 text-sm text-green-50/85">
            เปิดคู่มือหน้างานได้จาก Dashboard ทันที ใช้เป็นทางลัดก่อนเช็ก GP risk, เมนูยังไม่เชื่อมสูตร, สต๊อกวิกฤต และงานปิดวัน
          </p>
        </div>

        <div className="rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-sm text-green-50/85 backdrop-blur-sm">
          แนะนำให้ปักหมุด preset เมนูเสี่ยงไว้คู่กับคู่มือนี้สำหรับรอบเช้าและรอบปิดวัน
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {GUIDE_ASSETS.map((guide, index) => {
          const Icon = guideIcons[index] ?? BookOpenText;

          return (
            <button
              key={guide.file}
              type="button"
              onClick={() => window.open(`../assets/${guide.file}`, '_blank')}
              className="group rounded-[1.5rem] border border-white/15 bg-white/8 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-amber-200/35 hover:bg-white/12"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="rounded-2xl bg-white/12 p-3 text-amber-200 shadow-lg shadow-black/10">
                    <Icon size={20} />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-green-100/70">สำหรับ{guide.audience}</p>
                    <p className="mt-1 text-lg font-black text-white">{guide.label}</p>
                    <p className="mt-2 text-sm leading-relaxed text-green-50/80">{guide.description}</p>
                  </div>
                </div>
                <ExternalLink size={16} className="mt-1 shrink-0 text-green-100/60 transition-colors group-hover:text-amber-200" />
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}