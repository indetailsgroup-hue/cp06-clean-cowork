import type { PricingAuditEntry } from '../../types/pricing';
import {
  buildImportedTimelineScenario,
  getTimelineImportStatusMessage,
  importPricingFileWithFeedback,
} from './pricingWorkbenchControllerUtils';
import type {
  ImportMessageSetter,
  StatusReporter,
  UpdateSelectedScenario,
} from './pricingWorkbenchControllerActionTypes';

export function createOpenImportPickerHandler(
  fileInputRef: React.RefObject<HTMLInputElement | null>,
): () => void {
  return () => {
    fileInputRef.current?.click();
  };
}

export function createImportFileHandler({
  onImportFile,
  setImportMessage,
  showStatusMessage,
}: {
  onImportFile: (file: File) => Promise<string>;
  setImportMessage: ImportMessageSetter;
  showStatusMessage: StatusReporter;
}): (event: React.ChangeEvent<HTMLInputElement>) => Promise<void> {
  return async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    try {
      const result = await importPricingFileWithFeedback({
        file,
        onImportFile,
      });
      setImportMessage(result.importMessage);
      showStatusMessage(result.status.message, result.status.tone);
    } finally {
      event.target.value = '';
    }
  };
}

export function createImportTimelineHandler({
  actorName,
  showStatusMessage,
  updateSelectedScenario,
}: {
  actorName: string;
  showStatusMessage: StatusReporter;
  updateSelectedScenario: UpdateSelectedScenario;
}): (entries: PricingAuditEntry[], fileName: string, mode: 'merge' | 'replace') => void {
  return (entries: PricingAuditEntry[], fileName: string, mode: 'merge' | 'replace') => {
    updateSelectedScenario((scenario) => buildImportedTimelineScenario({
      actorName,
      entries,
      fileName,
      mode,
      scenario,
    }));
    const statusMessage = getTimelineImportStatusMessage(mode);
    showStatusMessage(statusMessage.message, statusMessage.tone);
  };
}