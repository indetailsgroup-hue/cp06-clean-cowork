import { ASSEMBLY_PHASES, CHILI_SPECIES, CP_DATABASE, SWEETENERS } from '../../data/masterSauceScience';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AssemblyPhase, ChiliSpecies, CurryPaste, FormRecord, IngredientRow, MasterSauceRow, Sweetener } from '../../types';
import type { WorkspaceAudience } from '../../data/workspaceAudience';
import { getBranchMenuManualsForPaste } from '../../data/master-sauce-science/productionManualData';
import {
  buildFallbackMasterSauceReferenceBundle,
  loadMasterSauceReferenceReleaseSource,
  type MasterSauceReferenceReleaseSource,
} from '../../data/master-sauce-science/referenceReleases';
import { createAppModalConfig } from '../../utils/appModalConfig';
import { MasterSauceCatalogSection } from './master-sauce/MasterSauceCatalogSection';
import { MasterSauceDetailsColumn } from './master-sauce/MasterSauceDetailsColumn';
import { MasterSauceHeroCard } from './master-sauce/MasterSauceHeroCard';
import { IngredientKnowledgePanel } from './master-sauce/IngredientKnowledgePanel';
import { MasterSaucePasteSelector } from './master-sauce/MasterSaucePasteSelector';
import { MasterSauceProductionManualSection } from './master-sauce/MasterSauceProductionManualSection';
import { MasterSauceSidebar } from './master-sauce/MasterSauceSidebar';
import { MasterSauceTimerCard } from './master-sauce/sidebar/MasterSauceTimerCard';

interface MasterSauceTabProps {
  workspaceAudience?: WorkspaceAudience;
  cpDatabase?: Record<string, CurryPaste>;
  ingredientRows?: IngredientRow[];
  masterSauceRows: MasterSauceRow[];
  assemblyPhases?: AssemblyPhase[];
  sweeteners?: Sweetener[];
  chiliSpecies?: ChiliSpecies[];
  editRowIdx: number | null;
  deleteConfirmIdx: number | null;
  onEditRow: (index: number, rawData: FormRecord[]) => void;
  onSaveRow: (editId: string, formData: FormRecord) => Promise<string>;
  onDeleteRequest: (index: number) => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: (rawData: FormRecord[]) => void;
}

function getDefaultPasteId(
  workspaceAudience: WorkspaceAudience,
  cpDatabase: Record<string, CurryPaste>,
) {
  const pasteIds = Object.keys(cpDatabase);
  const branchPasteCandidates = ['CP-02', ...pasteIds.filter((pasteId) => pasteId !== 'CP-02')];
  const defaultBranchPasteId = branchPasteCandidates.find(
    (pasteId) => cpDatabase[pasteId] && getBranchMenuManualsForPaste(pasteId).length > 0,
  ) ?? pasteIds[0] ?? '';

  return workspaceAudience === 'branch'
    ? defaultBranchPasteId
    : pasteIds[0] ?? '';
}

export function MasterSauceTab({
  workspaceAudience = 'central',
  cpDatabase = CP_DATABASE,
  ingredientRows = [],
  masterSauceRows,
  assemblyPhases = ASSEMBLY_PHASES,
  sweeteners = SWEETENERS,
  chiliSpecies = CHILI_SPECIES,
  editRowIdx,
  deleteConfirmIdx,
  onEditRow,
  onSaveRow,
  onDeleteRequest,
  onDeleteCancel,
  onDeleteConfirm,
}: MasterSauceTabProps) {
  const fallbackReferenceBundle = useMemo(
    () => buildFallbackMasterSauceReferenceBundle({
      cpDatabase,
      assemblyPhases,
      sweeteners,
      chiliSpecies,
    }),
    [assemblyPhases, chiliSpecies, cpDatabase, sweeteners],
  );
  const [selectedCP, setSelectedCP] = useState(() => getDefaultPasteId(workspaceAudience, fallbackReferenceBundle.cpDatabase));
  const [timerElapsed, setTimerElapsed] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [manualVersion, setManualVersion] = useState(0);
  const [knowledgePanelIngredient, setKnowledgePanelIngredient] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [referenceSource, setReferenceSource] = useState<MasterSauceReferenceReleaseSource>(() => ({
    status: 'local-fallback',
    bundle: fallbackReferenceBundle,
    projectionId: null,
    releasedAt: null,
    detail: 'local-bootstrap',
  }));
  const { editFormConfigs, ingredientOptions } = useMemo(
    () => createAppModalConfig(ingredientRows, []),
    [ingredientRows],
  );
  const activeCpDatabase = referenceSource.bundle.cpDatabase;
  const activeAssemblyPhases = referenceSource.bundle.assemblyPhases;
  const activeSweeteners = referenceSource.bundle.sweeteners;
  const activeChiliSpecies = referenceSource.bundle.chiliSpecies;
  const defaultPasteId = getDefaultPasteId(workspaceAudience, activeCpDatabase);
  const paste = activeCpDatabase[selectedCP] ?? activeCpDatabase[defaultPasteId];

  useEffect(() => {
    let ignore = false;

    setReferenceSource({
      status: 'local-fallback',
      bundle: fallbackReferenceBundle,
      projectionId: null,
      releasedAt: null,
      detail: 'loading-release-source',
    });

    void loadMasterSauceReferenceReleaseSource({
      cpDatabase,
      assemblyPhases,
      sweeteners,
      chiliSpecies,
    }).then((nextSource) => {
      if (!ignore) {
        setReferenceSource(nextSource);
      }
    });

    return () => {
      ignore = true;
    };
  }, [assemblyPhases, chiliSpecies, cpDatabase, fallbackReferenceBundle, sweeteners]);

  useEffect(() => {
    if (timerRunning) {
      intervalRef.current = setInterval(() => {
        setTimerElapsed((prev) => {
          if (prev >= 300) {
            setTimerRunning(false);
            return 300;
          }
          return prev + 1;
        });
      }, 1000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [timerRunning]);

  useEffect(() => {
    const branchPasteReady = workspaceAudience !== 'branch' || getBranchMenuManualsForPaste(selectedCP).length > 0;

    if ((!activeCpDatabase[selectedCP] || !branchPasteReady) && defaultPasteId) {
      setSelectedCP(defaultPasteId);
      setTimerRunning(false);
      setTimerElapsed(0);
    }
  }, [activeCpDatabase, defaultPasteId, selectedCP, workspaceAudience]);

  const reset = () => {
    setTimerRunning(false);
    setTimerElapsed(0);
  };

  if (!paste) {
    return null;
  }

  const referenceSourceLabel = referenceSource.status === 'release-projection'
    ? 'Reference source · active release projection'
    : referenceSource.status === 'supabase-error'
      ? 'Reference source · local fallback bundle (Supabase unavailable)'
      : 'Reference source · local fallback bundle';
  const referenceSourceCard = (
    <div className="rounded-3xl border border-stone-200/70 bg-stone-50/80 px-5 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">{referenceSourceLabel}</p>
      {referenceSource.status === 'release-projection' && referenceSource.projectionId ? (
        <p className="mt-1 text-sm text-stone-600">Projection {referenceSource.projectionId}</p>
      ) : null}
      <p className="mt-1 text-sm text-stone-500">
        Paste metadata, assembly timer, sweetener matrix, and chili references read from the shared Master Sauce bundle.
        Ultimate Master Manual below still resolves per paste.
      </p>
    </div>
  );

  if (workspaceAudience === 'branch') {
    return (
      <div className="space-y-6">
        {referenceSourceCard}

        <MasterSaucePasteSelector
          pastes={Object.values(activeCpDatabase)}
          selectedPasteId={selectedCP}
          onSelectPaste={(pasteId) => {
            setSelectedCP(pasteId);
            reset();
          }}
        />

        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-12 lg:col-span-8">
            <MasterSauceProductionManualSection
              paste={paste}
              assemblyPhases={activeAssemblyPhases}
              workspaceAudience={workspaceAudience}
              manualVersion={manualVersion}
            />
          </div>

          <div className="col-span-12 lg:col-span-4">
            <MasterSauceTimerCard
              timerElapsed={timerElapsed}
              timerRunning={timerRunning}
              assemblyPhases={activeAssemblyPhases}
              onToggleTimer={() => setTimerRunning((prev) => !prev)}
              onResetTimer={reset}
              onOpenMatrix={() => window.open('../assets/production-sop.html', '_blank')}
              showMatrixAction={false}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {referenceSourceCard}

      <MasterSaucePasteSelector
        pastes={Object.values(activeCpDatabase)}
        selectedPasteId={selectedCP}
        onSelectPaste={(pasteId) => {
          setSelectedCP(pasteId);
          reset();
        }}
      />

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <MasterSauceHeroCard
            paste={paste}
            onOpenSop={() => window.open(`../assets/master-sop-card.html?recipe=${paste.id}`, '_blank')}
            onOpenLabReport={() => window.open(`../assets/lab-quality-report.html?recipe=${paste.id}`, '_blank')}
          />
          <MasterSauceDetailsColumn
            paste={paste}
            onIngredientClick={(name) => setKnowledgePanelIngredient(name)}
          />
        </div>

        <MasterSauceSidebar
          timerElapsed={timerElapsed}
          timerRunning={timerRunning}
          assemblyPhases={activeAssemblyPhases}
          sweeteners={activeSweeteners}
          selectedPasteId={paste.id}
          chiliSpecies={activeChiliSpecies}
          onToggleTimer={() => setTimerRunning((prev) => !prev)}
          onResetTimer={reset}
          onOpenMatrix={() => window.open('../assets/production-sop.html', '_blank')}
        />
      </div>

      <MasterSauceProductionManualSection
        paste={paste}
        assemblyPhases={activeAssemblyPhases}
        workspaceAudience={workspaceAudience}
        manualVersion={manualVersion}
      />

      <MasterSauceCatalogSection
        cpDatabase={activeCpDatabase}
        selectedPasteId={paste.id}
        assemblyPhases={activeAssemblyPhases}
        ingredientOptions={ingredientOptions}
        workflowConfig={editFormConfigs.master_sauce}
        rows={masterSauceRows}
        editRowIdx={editRowIdx}
        deleteConfirmIdx={deleteConfirmIdx}
        onEditRow={onEditRow}
        onSaveRow={onSaveRow}
        onManualSaved={() => setManualVersion((value) => value + 1)}
        onDeleteRequest={onDeleteRequest}
        onDeleteCancel={onDeleteCancel}
        onDeleteConfirm={onDeleteConfirm}
      />

      {/* Ingredient Knowledge Panel (slide-over) */}
      <IngredientKnowledgePanel
        ingredientName={knowledgePanelIngredient}
        onClose={() => setKnowledgePanelIngredient(null)}
      />
    </div>
  );
}