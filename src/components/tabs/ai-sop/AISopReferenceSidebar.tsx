import { BookOpenText, BookText, Database, ExternalLink, Shield, Thermometer } from 'lucide-react';
import { GUIDE_ASSETS } from '../../../data/guideAssets';
import { Card } from '../../ui/Card';
import type { CurryPaste } from '../../../types';
import type { AiSopRuntimeBundle } from './aiSopData';

type AISopReferenceSidebarProps = {
  cpDatabase: Record<string, CurryPaste>;
  bundle: AiSopRuntimeBundle;
  onOpenAsset: (file: string) => void;
};

const getBaseShuLabel = (paste: CurryPaste) =>
  paste.ingredients
    .filter((ingredient) => ingredient.note === 'Base' && ingredient.shu_range)
    .map((ingredient) => `${(parseInt(ingredient.shu_range || '0', 10) / 1000).toFixed(0)}k SHU`)[0] || '—';

export function AISopReferenceSidebar({ cpDatabase, bundle, onOpenAsset }: AISopReferenceSidebarProps) {
  return (
    <div className="col-span-12 lg:col-span-5 space-y-6">
      <Card>
        <h4 className="text-base font-bold mb-4 flex items-center gap-2 text-stone-800"><Thermometer size={18} className="text-orange-500" /> Sous Vide SOP</h4>
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b border-stone-200">
              {['โปรตีน', '°C', 'ชม.', 'กลไก'].map((heading) => (
                <th key={heading} className="pb-2 text-xs font-bold text-stone-400 uppercase">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="text-stone-700">
            {bundle.sousVideRows.map((row) => (
              <tr key={row.protein} className="border-b border-stone-50">
                <td className="py-2 font-bold">{row.protein}</td>
                <td className="py-2">{row.temp}</td>
                <td className="py-2">{row.hours}</td>
                <td className="py-2 text-xs text-stone-400">{row.mechanism}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card>
        <h4 className="text-base font-bold mb-3 flex items-center gap-2 text-stone-800"><BookText size={18} className="text-red-500" /> Chili Pairing Strategy</h4>
        <div className="space-y-2">
          {Object.values(cpDatabase).map((cp) => (
            <div key={cp.id} className="flex items-center gap-3 p-3 rounded-xl bg-stone-50 border border-stone-100">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: cp.label_color }} />
              <span className="font-black text-stone-700 text-sm w-14">{cp.id}</span>
              <span className="text-xs text-stone-600 font-medium flex-1">{cp.name_th.replace('เครื่องแกง', '').trim()}</span>
              <span className="text-[10px] text-stone-400 font-bold">{getBaseShuLabel(cp)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h4 className="text-base font-bold mb-4 flex items-center gap-2 text-stone-800"><Shield size={18} className="text-emerald-500" /> Safety Limits (GMP 420)</h4>
        <div className="space-y-2">
          {bundle.safetyLimits.map((limit) => (
            <div key={limit.label} className="flex justify-between items-center py-2 border-b border-stone-50 last:border-0">
              <span className="text-xs text-stone-500 font-medium">{limit.label}</span>
              <span className="text-xs font-black text-stone-800">{limit.value}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h4 className="text-base font-bold mb-3 flex items-center gap-2 text-stone-800"><BookOpenText size={18} className="text-amber-600" /> Kitchen Guides</h4>
        <div className="space-y-2">
          {GUIDE_ASSETS.map((guide) => (
            <button
              key={guide.file}
              type="button"
              onClick={() => onOpenAsset(guide.file)}
              className="w-full rounded-2xl border border-amber-100 bg-amber-50/70 p-4 text-left transition-colors hover:border-amber-200 hover:bg-amber-50"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-700/70">สำหรับ{guide.audience}</p>
                  <p className="mt-1 text-sm font-black text-stone-800">{guide.label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">{guide.description}</p>
                </div>
                <ExternalLink size={14} className="mt-1 shrink-0 text-amber-500" />
              </div>
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <h4 className="text-base font-bold mb-3 flex items-center gap-2 text-stone-800"><Database size={18} className="text-blue-500" /> PDI Assets</h4>
        <div className="space-y-2">
          {bundle.pdiAssets.map((asset) => (
            <button
              key={asset.file}
              type="button"
              onClick={() => onOpenAsset(asset.file)}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-stone-50 border border-stone-100 hover:border-[#2D5A27]/30 hover:bg-green-50/50 transition-all group text-left"
            >
              <div>
                <p className="text-sm font-bold text-stone-800 group-hover:text-[#2D5A27]">{asset.label}</p>
                <p className="text-xs text-stone-400">{asset.desc}</p>
              </div>
              <ExternalLink size={14} className="text-stone-300 group-hover:text-[#2D5A27] shrink-0" />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}