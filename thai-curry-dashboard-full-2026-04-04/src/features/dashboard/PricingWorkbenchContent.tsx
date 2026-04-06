import { Card } from '../../components/Card';
import { PricingAuditTimeline } from '../../components/PricingAuditTimeline';
import type { CurryPaste } from '../../types/curryPaste';
import {
  PricingWorkbenchActionsSection,
  PricingWorkbenchApprovalSection,
  PricingWorkbenchDirtySummary,
  PricingWorkbenchDraftFieldsSection,
  PricingWorkbenchHeaderSection,
  PricingWorkbenchMetricsSection,
  PricingWorkbenchReadinessPanel,
} from './PricingWorkbenchPanels';
import type { PricingWorkbenchProps } from './pricingWorkbenchTypes';
import { usePricingWorkbenchController } from './usePricingWorkbenchController';

export interface PricingWorkbenchContentProps extends PricingWorkbenchProps {
  selectedCp: CurryPaste;
}

export function PricingWorkbenchContent({
  actorName,
  cpItems,
  onActorNameChange,
  onExportCsv,
  onExportJson,
  onImportFile,
  onSelectedCpChange,
  onStatusMessage,
  scenarios,
  selectedCp,
  setScenarios,
}: PricingWorkbenchContentProps) {
  const {
    commitAllDraftFields,
    commitReviewNote,
    commitScenarioField,
    cpReadiness,
    dirtyState,
    draftValues,
    fileInputRef,
    handleDraftChange,
    handleFieldKeyDown,
    handleImportFile,
    handleImportTimeline,
    handleReviewNoteKeyDown,
    importMessage,
    latestAudit,
    openImportPicker,
    pricingMetrics,
    resetSelectedScenario,
    selectedScenario,
    updateApprovalStatus,
    updateReviewNote,
  } = usePricingWorkbenchController({
    actorName,
    cpItems,
    onImportFile,
    onStatusMessage,
    scenarios,
    selectedCp,
    setScenarios,
  });

  return (
    <Card
      title="Workbench ต้นทุนและราคา"
      subtitle="กรอกต้นทุนจริงและราคาขายเมื่อมีข้อมูลแล้ว ระบบจะคำนวณ Net Yield, True Cost และ GP ให้ทันที โดยยังไม่บันทึกขึ้นฐานข้อมูล"
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <PricingWorkbenchHeaderSection
            actorName={actorName}
            cpItems={cpItems}
            onActorNameChange={onActorNameChange}
            onSelectedCpChange={onSelectedCpChange}
            rawWeightG={pricingMetrics.rawWeightG}
            selectedCp={selectedCp}
          />

          <PricingWorkbenchDraftFieldsSection
            dirtyState={dirtyState}
            draftValues={draftValues}
            onDraftChange={handleDraftChange}
            onFieldBlur={commitScenarioField}
            onFieldKeyDown={handleFieldKeyDown}
          />

          <PricingWorkbenchDirtySummary dirtyFieldCount={dirtyState.count} />

          <PricingWorkbenchActionsSection
            dirtyFieldCount={dirtyState.count}
            fileInputRef={fileInputRef}
            importMessage={importMessage}
            onCommitAllDraftFields={commitAllDraftFields}
            onExportCsv={onExportCsv}
            onExportJson={onExportJson}
            onImportFile={handleImportFile}
            onOpenImportPicker={openImportPicker}
            onResetSelectedScenario={resetSelectedScenario}
          />

          <PricingWorkbenchApprovalSection
            approvalStatus={selectedScenario.approvalStatus}
            latestAudit={latestAudit}
            onApprovalStatusChange={updateApprovalStatus}
            onReviewNoteBlur={commitReviewNote}
            onReviewNoteChange={updateReviewNote}
            onReviewNoteKeyDown={handleReviewNoteKeyDown}
            reviewNote={draftValues.reviewNote}
            reviewNoteDirty={dirtyState.reviewNote}
            reviewedAt={selectedScenario.reviewedAt}
          />

          <PricingWorkbenchMetricsSection pricingMetrics={pricingMetrics} />

          <PricingAuditTimeline
            entries={selectedScenario.history}
            title="Timeline สูตรที่เลือก"
            subtitle="ดูย้อนหลังได้ว่าเคย import, เปลี่ยนสถานะ หรือแก้หมายเหตุเมื่อไร"
            onImportEntries={handleImportTimeline}
          />
        </div>

        <PricingWorkbenchReadinessPanel cpReadiness={cpReadiness} />
      </div>
    </Card>
  );
}