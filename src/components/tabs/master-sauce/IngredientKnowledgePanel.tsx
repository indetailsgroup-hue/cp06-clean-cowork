/**
 * IngredientKnowledgePanel.tsx
 * ──────────────────────────────────────────────────────────────────────────
 * Slide-over panel showing hierarchical food science knowledge for an
 * ingredient selected in MasterSauceIngredientsCard.
 *
 * Data source: ingredientKnowledgeStore → Second Brain JSON packages
 */

import { X, FlaskConical, Flame, Droplets, Shield, ChefHat, Star, AlertTriangle, Leaf, Info } from 'lucide-react';
import { searchNodes, getChildren } from '../../../data/ingredient-knowledge/ingredientKnowledgeStore';
import type { IngredientNode } from '../../../data/ingredient-knowledge/types';

// ─── Props ────────────────────────────────────────────────────────────────

interface IngredientKnowledgePanelProps {
  ingredientName: string | null;
  onClose: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function IntensityBar({ label, value, color = '#2D5A27' }: { label: string; value: number; color?: string }) {
  const pct = Math.round(value * 100);
  if (pct === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-stone-500 w-24 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-stone-100 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <span className="text-xs font-bold text-stone-600 w-6 text-right">{pct}</span>
    </div>
  );
}

function SectionHeading({ icon: Icon, label }: { icon: React.FC<any>; label: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon size={15} className="text-[#2D5A27]" />
      <h4 className="text-xs font-black text-stone-700 uppercase tracking-wider">{label}</h4>
    </div>
  );
}

function NodeStatusBadge({ status }: { status: IngredientNode['node_status'] }) {
  const colors = {
    confirmed: 'bg-emerald-50 text-emerald-700',
    provisional: 'bg-amber-50 text-amber-700',
    ambiguous: 'bg-red-50 text-red-600',
  };
  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${colors[status]}`}>
      {status}
    </span>
  );
}

function FitBadge({ level }: { level: string }) {
  const colors: Record<string, string> = {
    essential: 'bg-[#2D5A27] text-white',
    high: 'bg-green-100 text-green-800',
    medium: 'bg-amber-100 text-amber-700',
    low: 'bg-stone-100 text-stone-500',
    not_recommended: 'bg-red-100 text-red-600',
  };
  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${colors[level] ?? 'bg-stone-100 text-stone-500'}`}>
      {level}
    </span>
  );
}

// ─── No-data state ─────────────────────────────────────────────────────────

function NoDataState({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
      <div className="w-14 h-14 rounded-2xl bg-stone-100 flex items-center justify-center mb-4">
        <FlaskConical size={24} className="text-stone-400" />
      </div>
      <h3 className="text-base font-bold text-stone-700 mb-2">ยังไม่มีข้อมูล</h3>
      <p className="text-sm text-stone-400 mb-4 leading-relaxed">
        ยังไม่พบ knowledge object สำหรับ <span className="font-bold text-stone-600">"{name}"</span>
      </p>
      <div className="bg-stone-50 rounded-2xl p-4 text-left w-full">
        <p className="text-xs font-bold text-stone-600 mb-2">วิธีเพิ่มข้อมูล:</p>
        <div className="space-y-1 text-xs text-stone-500">
          <p>1. รัน: <code className="bg-stone-200 px-1 rounded">node scripts/generateIngredientTemplate.mjs --family-id ... --thai-name {name}</code></p>
          <p>2. เปิดไฟล์ใน Obsidian → กรอก ⚠️ TODO ทุกจุด</p>
          <p>3. รัน: <code className="bg-stone-200 px-1 rounded">npm run sync:kb</code></p>
        </div>
      </div>
    </div>
  );
}

// ─── Node Detail View ──────────────────────────────────────────────────────

function NodeDetail({ node }: { node: IngredientNode }) {
  const ip = node.intensity_profile;
  const aa = node.aroma_architecture;
  const ck = node.central_kitchen;
  const children = getChildren(node.node_id);

  return (
    <div className="space-y-5">

      {/* Identity */}
      <div className="p-4 bg-stone-50 rounded-2xl">
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-lg font-black text-stone-800">{node.thai_name}</h3>
          <NodeStatusBadge status={node.node_status} />
        </div>
        <p className="text-xs text-stone-500 mb-2">{node.canonical_name}</p>
        {node.species && (
          <p className="text-xs text-stone-400 italic mb-2">{node.species}</p>
        )}
        <div className="flex flex-wrap gap-1">
          <span className="text-[10px] font-bold bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-600">
            L{node.node_level}
          </span>
          <span className="text-[10px] font-bold bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-600">
            {node.classification_type}
          </span>
          <span className="text-[10px] font-bold bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-600">
            Research: {node.research_depth}
          </span>
          <span className="text-[10px] font-bold bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-600">
            {node.evidence_count} sources
          </span>
        </div>
      </div>

      {/* Family overview (L1 only) */}
      {node.family_overview && (
        <div>
          <SectionHeading icon={Info} label="Overview" />
          <p className="text-sm text-stone-600 leading-relaxed">{node.family_overview.definition}</p>
          {node.family_overview.key_variation_axes?.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-bold text-stone-500 mb-1">Key Variation Axes:</p>
              <ul className="space-y-0.5">
                {node.family_overview.key_variation_axes.map((axis, i) => (
                  <li key={i} className="text-xs text-stone-500">• {axis}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Functional Roles */}
      {node.functional_roles && node.functional_roles.length > 0 && (
        <div>
          <SectionHeading icon={Star} label="Functional Roles" />
          <div className="flex flex-wrap gap-1.5">
            {node.functional_roles.map((role, i) => (
              <span key={i}
                className={`text-xs px-2.5 py-1 rounded-full font-medium ${role.evidence === 'evidence-based' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-stone-100 text-stone-500 border border-stone-200'}`}>
                {role.evidence === 'inferred' ? '[inferred] ' : ''}{role.role.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Intensity Profile */}
      {ip && (
        <div>
          <SectionHeading icon={Flame} label={`Intensity Profile — Confidence: ${ip.confidence}`} />
          <div className="space-y-2">
            {ip.heat > 0 && <IntensityBar label="Heat 🌶️" value={ip.heat} color="#E74C3C" />}
            {ip.aroma_strength > 0 && <IntensityBar label="Aroma" value={ip.aroma_strength} color="#2D5A27" />}
            {ip.color_impact > 0 && <IntensityBar label="Color 🎨" value={ip.color_impact} color="#F39C12" />}
            {ip.sweetness > 0 && <IntensityBar label="Sweetness" value={ip.sweetness} color="#27AE60" />}
            {ip.umami > 0 && <IntensityBar label="Umami" value={ip.umami} color="#8E44AD" />}
            {ip.bitterness > 0 && <IntensityBar label="Bitterness" value={ip.bitterness} color="#7F8C8D" />}
            {ip.pungency > 0 && <IntensityBar label="Pungency" value={ip.pungency} color="#E67E22" />}
            {ip.herbal_freshness > 0 && <IntensityBar label="Herbal" value={ip.herbal_freshness} color="#1ABC9C" />}
            {ip.sulfur_intensity > 0 && <IntensityBar label="Sulfur" value={ip.sulfur_intensity} color="#F1C40F" />}
            {ip.overall_impact > 0 && <IntensityBar label="Overall" value={ip.overall_impact} color="#2C3E50" />}
          </div>
          {ip.notes && <p className="text-xs text-stone-400 mt-2">{ip.notes}</p>}
        </div>
      )}

      {/* Aroma Architecture */}
      {aa && (
        <div>
          <SectionHeading icon={Leaf} label="Aroma Architecture" />
          <div className="space-y-2">
            {[
              { label: 'Top Note', value: aa.top_note, color: 'bg-sky-50 border-sky-200 text-sky-800' },
              { label: 'Middle Note', value: aa.middle_note, color: 'bg-amber-50 border-amber-200 text-amber-800' },
              { label: 'Base Note', value: aa.base_note, color: 'bg-red-50 border-red-200 text-red-700' },
            ].map(({ label, value, color }) => (
              <div key={label} className={`p-2.5 rounded-xl border text-xs ${color}`}>
                <span className="font-bold">{label}:</span> {value}
              </div>
            ))}
            {aa.key_volatile_compounds && aa.key_volatile_compounds.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {aa.key_volatile_compounds.map((c, i) => (
                  <span key={i} className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full font-medium">
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Thai System Fit */}
      {node.thai_system_fit && node.thai_system_fit.length > 0 && (
        <div>
          <SectionHeading icon={ChefHat} label="Thai System Fit" />
          <div className="space-y-2">
            {node.thai_system_fit.filter(f => f.fit_level !== 'not_recommended').map((fit, i) => (
              <div key={i} className="flex items-start gap-2 p-2.5 bg-stone-50 rounded-xl">
                <FitBadge level={fit.fit_level} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-stone-700">{fit.system}</p>
                  <p className="text-xs text-stone-500">{fit.role}</p>
                  {fit.pairing_notes && <p className="text-xs text-stone-400 mt-0.5">{fit.pairing_notes}</p>}
                  {fit.dominance_warning && (
                    <p className="text-xs text-amber-600 mt-0.5 font-medium">⚠️ {fit.dominance_warning}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Central Kitchen */}
      {ck && (
        <div>
          <SectionHeading icon={Shield} label="Central Kitchen" />
          <div className="grid grid-cols-2 gap-2 mb-3">
            {[
              { label: 'Repeatability', value: ck.repeatability_risk },
              { label: 'Lot Variability', value: ck.lot_variability },
              { label: 'Aroma Stability', value: ck.aroma_stability },
              { label: 'Batching', value: ck.batching_suitability },
            ].map(({ label, value }) => {
              const isRisk = ['high', 'poor'].includes(value);
              const isGood = ['low', 'excellent', 'good', 'high'].includes(value) && label !== 'Repeatability' && label !== 'Lot Variability';
              return (
                <div key={label} className={`p-2 rounded-xl text-center text-xs ${isRisk ? 'bg-red-50' : isGood ? 'bg-green-50' : 'bg-stone-50'}`}>
                  <p className="text-stone-400 font-medium">{label}</p>
                  <p className={`font-black mt-0.5 ${isRisk ? 'text-red-600' : isGood ? 'text-green-700' : 'text-stone-700'}`}>{value}</p>
                </div>
              );
            })}
          </div>
          <p className="text-xs font-bold text-stone-600 mb-1">Best form: {ck.best_form_for_scale}</p>
          {ck.qc_checkpoints?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">QC Checkpoints:</p>
              {ck.qc_checkpoints.map((qc, i) => (
                <p key={i} className="text-xs text-stone-500">✓ {qc}</p>
              ))}
            </div>
          )}
          {ck.key_failure_modes?.length > 0 && (
            <div className="mt-2 space-y-1">
              <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Failure Modes:</p>
              {ck.key_failure_modes.map((fm, i) => (
                <p key={i} className="text-xs text-red-500">⚠️ {fm}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-nodes */}
      {children.length > 0 && (
        <div>
          <SectionHeading icon={Droplets} label={`Sub-nodes (${children.length})`} />
          <div className="space-y-1.5">
            {children.map(child => (
              <div key={child.node_id} className="flex items-center gap-2 p-2.5 bg-stone-50 rounded-xl">
                <span className="text-[10px] font-bold bg-white border border-stone-200 text-stone-500 px-1.5 py-0.5 rounded">L{child.node_level}</span>
                <div>
                  <p className="text-xs font-bold text-stone-700">{child.thai_name}</p>
                  <p className="text-[10px] text-stone-400">{child.classification_type} · {child.node_status}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Panel ─────────────────────────────────────────────────────────────

export function IngredientKnowledgePanel({ ingredientName, onClose }: IngredientKnowledgePanelProps) {
  if (!ingredientName) return null;

  // Search knowledge store — use clean name (strip prep notes in parens)
  const cleanName = ingredientName.replace(/\s*\(.*?\)\s*/g, '').trim();
  const matches = searchNodes(cleanName);
  const primaryNode = matches[0] ?? null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/30 backdrop-blur-[2px] z-40"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="fixed top-0 right-0 h-full w-[400px] max-w-[90vw] bg-white z-50 shadow-2xl flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-stone-100 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-green-50 rounded-lg">
                <FlaskConical size={16} className="text-[#2D5A27]" />
              </div>
              <h2 className="text-base font-black text-stone-800">Ingredient Knowledge</h2>
            </div>
            <p className="text-xs text-stone-400 mt-0.5 pl-8">
              {cleanName}
              {primaryNode ? ` · ${matches.length} node${matches.length > 1 ? 's' : ''}` : ' · ไม่พบข้อมูล'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:bg-stone-100 rounded-full transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Multiple matches selector */}
        {matches.length > 1 && (
          <div className="px-6 py-3 border-b border-stone-100 flex gap-2 flex-wrap shrink-0">
            <p className="text-xs text-stone-400 w-full mb-1">Found {matches.length} nodes:</p>
            {matches.slice(0, 5).map(n => (
              <span key={n.node_id} className="text-xs bg-stone-100 text-stone-600 px-2 py-1 rounded-lg font-medium">
                L{n.node_level} {n.thai_name}
              </span>
            ))}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 custom-scrollbar">
          {primaryNode
            ? <NodeDetail node={primaryNode} />
            : <NoDataState name={cleanName} />
          }
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-stone-100 shrink-0">
          <p className="text-[10px] text-stone-300 text-center">
            Second Brain · {primaryNode ? `${primaryNode.research_depth} research · ${primaryNode.evidence_count} sources` : 'ยังไม่มีข้อมูล'}
          </p>
        </div>
      </div>
    </>
  );
}
