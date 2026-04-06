import type { BranchMenuManual, ProductionManualModule } from '../../../data/master-sauce-science/productionManualData';
import { Card } from '../../ui/Card';

interface MasterSauceWorkflowSummaryProps {
  modules: ProductionManualModule[];
  branchMenu?: BranchMenuManual | null;
  title?: string;
  description?: string;
}

interface WorkflowSummaryCardItem {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  note?: string;
  tone: 'default' | 'assembly';
}

function buildSummaryCards(modules: ProductionManualModule[], branchMenu?: BranchMenuManual | null): WorkflowSummaryCardItem[] {
  const moduleCards = modules.slice(0, 3).map((module) => ({
    id: module.id,
    eyebrow: module.code,
    title: module.title,
    description: module.mechanism,
    note: module.batchLabel || module.subtitle || undefined,
    tone: 'default' as const,
  }));

  if (!branchMenu) {
    return moduleCards;
  }

  return [
    ...moduleCards,
    {
      id: `${branchMenu.id}-assembly`,
      eyebrow: 'Assembly Output',
      title: `${branchMenu.assemblyWindow} · ${branchMenu.name}`,
      description: branchMenu.serviceGoal,
      note: branchMenu.finishStandard,
      tone: 'assembly' as const,
    },
  ];
}

export function MasterSauceWorkflowSummary({
  modules,
  branchMenu = null,
  title = 'Parallel Workflow Summary',
  description = 'สรุปเส้นทางงานจากเอกสาร upstream จนถึง assembly แบบย่อ เพื่อให้เห็นว่าอะไรเตรียมจากครัวกลางและอะไรเหลือให้ Assembler ทำจริง',
}: MasterSauceWorkflowSummaryProps) {
  const cards = buildSummaryCards(modules, branchMenu);

  if (cards.length === 0) {
    return null;
  }

  return (
    <Card className="space-y-4 border border-stone-200 bg-white/90">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-400">Workflow Overview</p>
        <h4 className="mt-2 text-lg font-black text-stone-900">{title}</h4>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-stone-600">{description}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.id}
            className={[
              'rounded-[1.5rem] border px-4 py-4',
              card.tone === 'assembly'
                ? 'border-emerald-100 bg-emerald-50/70'
                : 'border-stone-100 bg-stone-50',
            ].join(' ')}
          >
            <p
              className={[
                'text-[11px] font-black uppercase tracking-[0.18em]',
                card.tone === 'assembly' ? 'text-emerald-600' : 'text-stone-400',
              ].join(' ')}
            >
              {card.eyebrow}
            </p>
            <h5 className="mt-2 text-base font-black leading-6 text-stone-900">{card.title}</h5>
            <p className="mt-3 text-sm leading-6 text-stone-600">{card.description}</p>
            {card.note && (
              <p className="mt-3 text-sm font-semibold leading-6 text-stone-700">{card.note}</p>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}