import type {
  PricingWorkbenchControllerResult,
  UsePricingWorkbenchControllerOptions,
} from './pricingWorkbenchControllerTypes';
import {
  createApprovalStatusHandler,
  createCommitAllDraftFieldsHandler,
  createDraftChangeHandler,
  createFieldCommitHandler,
  createFieldKeyDownHandler,
  createImportFileHandler,
  createImportTimelineHandler,
  createOpenImportPickerHandler,
  createResetSelectedScenarioHandler,
  createReviewNoteChangeHandler,
  createReviewNoteCommitHandler,
  createReviewNoteKeyDownHandler,
  createSelectedScenarioUpdater,
  createStatusMessageReporter,
} from './pricingWorkbenchControllerActionFactories';
import {
  usePricingWorkbenchDraftState,
  usePricingWorkbenchImportState,
} from './pricingWorkbenchControllerStateHooks';

export function usePricingWorkbenchController({
  actorName,
  cpItems,
  onImportFile,
  onStatusMessage,
  scenarios,
  selectedCp,
  setScenarios,
}: UsePricingWorkbenchControllerOptions): PricingWorkbenchControllerResult {
  const {
    cpReadiness,
    dirtyState,
    draftValues,
    latestAudit,
    pricingMetrics,
    selectedScenario,
    setDraftValues,
  } = usePricingWorkbenchDraftState({
    actorName,
    cpItems,
    scenarios,
    selectedCp,
  });
  const { fileInputRef, importMessage, setImportMessage } = usePricingWorkbenchImportState();

  const showStatusMessage = createStatusMessageReporter(onStatusMessage);
  const updateSelectedScenario = createSelectedScenarioUpdater({
    actorName,
    selectedCpId: selectedCp.id,
    setScenarios,
  });
  const handleDraftChange = createDraftChangeHandler(setDraftValues);
  const commitScenarioField = createFieldCommitHandler({
    actorName,
    draftValues,
    setDraftValues,
    showStatusMessage,
    updateSelectedScenario,
  });
  const commitReviewNote = createReviewNoteCommitHandler({
    actorName,
    reviewNote: draftValues.reviewNote,
    showStatusMessage,
    updateSelectedScenario,
  });
  const commitAllDraftFields = createCommitAllDraftFieldsHandler({
    commitReviewNote,
    commitScenarioField,
  });
  const handleFieldKeyDown = createFieldKeyDownHandler(commitScenarioField);
  const resetSelectedScenario = createResetSelectedScenarioHandler({
    actorName,
    selectedCpId: selectedCp.id,
    setScenarios,
    showStatusMessage,
  });
  const updateApprovalStatus = createApprovalStatusHandler({
    actorName,
    updateSelectedScenario,
  });
  const updateReviewNote = createReviewNoteChangeHandler(setDraftValues);
  const openImportPicker = createOpenImportPickerHandler(fileInputRef);
  const handleImportFile = createImportFileHandler({
    onImportFile,
    setImportMessage,
    showStatusMessage,
  });
  const handleImportTimeline = createImportTimelineHandler({
    actorName,
    showStatusMessage,
    updateSelectedScenario,
  });
  const handleReviewNoteKeyDown = createReviewNoteKeyDownHandler(commitReviewNote);

  return {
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
    commitAllDraftFields,
    commitReviewNote,
    commitScenarioField,
  };
}