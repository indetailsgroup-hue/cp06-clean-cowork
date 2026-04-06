import type { PricingDraftValues, PricingEditableField, PricingStatusTone } from './pricingWorkbenchTypes';
import { WORKBENCH_EDITABLE_FIELDS } from './pricingWorkbenchUtils';
import {
  buildPricingFieldCommitResult,
  buildReviewNoteCommitResult,
} from './pricingWorkbenchControllerUtils';
import type {
  DraftValuesSetter,
  StatusReporter,
  UpdateSelectedScenario,
} from './pricingWorkbenchControllerActionTypes';

type PricingStatusMessage = {
  message: string;
  tone: PricingStatusTone;
};

export function createFieldCommitHandler({
  actorName,
  draftValues,
  setDraftValues,
  showStatusMessage,
  updateSelectedScenario,
}: {
  actorName: string;
  draftValues: PricingDraftValues;
  setDraftValues: DraftValuesSetter;
  showStatusMessage: StatusReporter;
  updateSelectedScenario: UpdateSelectedScenario;
}): (field: PricingEditableField) => void {
  return (field: PricingEditableField) => {
    let nextDraftResetValue: string | undefined;
    let statusMessage: PricingStatusMessage | undefined;

    updateSelectedScenario((currentScenario) => {
      const result = buildPricingFieldCommitResult({
        actorName,
        draftValues,
        field,
        scenario: currentScenario,
      });
      nextDraftResetValue = result.draftResetValue;
      statusMessage = result.status;
      return result.nextScenario;
    });

    if (typeof nextDraftResetValue === 'string') {
      setDraftValues((current) => ({
        ...current,
        [field]: nextDraftResetValue,
      }));
    }

    if (statusMessage) {
      showStatusMessage(statusMessage.message, statusMessage.tone);
    }
  };
}

export function createReviewNoteCommitHandler({
  actorName,
  reviewNote,
  showStatusMessage,
  updateSelectedScenario,
}: {
  actorName: string;
  reviewNote: string;
  showStatusMessage: StatusReporter;
  updateSelectedScenario: UpdateSelectedScenario;
}): () => void {
  return () => {
    let statusMessage: PricingStatusMessage | undefined;

    updateSelectedScenario((currentScenario) => {
      const result = buildReviewNoteCommitResult({
        actorName,
        nextValue: reviewNote,
        scenario: currentScenario,
      });
      statusMessage = result.status;
      return result.nextScenario;
    });

    if (statusMessage) {
      showStatusMessage(statusMessage.message, statusMessage.tone);
    }
  };
}

export function createCommitAllDraftFieldsHandler({
  commitReviewNote,
  commitScenarioField,
}: {
  commitReviewNote: () => void;
  commitScenarioField: (field: PricingEditableField) => void;
}): () => void {
  return () => {
    WORKBENCH_EDITABLE_FIELDS.forEach((field) => {
      commitScenarioField(field);
    });
    commitReviewNote();
  };
}