import type {
  ChangeEvent,
  Dispatch,
  SetStateAction,
} from 'react';
import { downloadTextFile } from '../../lib/pricing';
import type {
  AnalyticsArchiveSnapshot,
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';
import {
  buildAnalyticsArchiveExportContent,
  preparePendingAnalyticsArchiveImport,
  resolveAnalyticsArchiveImport,
} from './pricingSnapshotAnalyticsArchiveUtils';
import { createTimestampToken } from './pricingSnapshotSerializationUtils';

type ArchiveStatusTone = 'success' | 'warning' | 'error';
type ArchiveStatusReporter = (message: string, tone?: ArchiveStatusTone) => void;
type AnalyticsArchiveSetter = Dispatch<SetStateAction<AnalyticsArchiveSnapshot[]>>;
type PendingImportSetter = Dispatch<SetStateAction<PendingAnalyticsArchiveImportState | null>>;
type SelectedArchiveIdSetter = Dispatch<SetStateAction<string>>;

export function exportAnalyticsArchiveWithFeedback({
  analyticsArchive,
  onStatusMessage,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: ArchiveStatusReporter;
}): void {
  if (analyticsArchive.length === 0) {
    onStatusMessage('ยังไม่มี analytics archive ให้ export', 'warning');
    return;
  }

  const exportedAt = new Date().toISOString();
  downloadTextFile(
    buildAnalyticsArchiveExportContent(analyticsArchive, exportedAt),
    `pricing-analytics-archive-${createTimestampToken(exportedAt)}.json`,
    'application/json;charset=utf-8',
  );
  onStatusMessage('export analytics archive สำเร็จ', 'success');
}

export function confirmAnalyticsArchiveImportWithFeedback({
  analyticsArchive,
  onStatusMessage,
  pendingAnalyticsArchiveImport,
  setAnalyticsArchive,
  setPendingAnalyticsArchiveImport,
  setSelectedArchiveId,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: ArchiveStatusReporter;
  pendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportState | null;
  setAnalyticsArchive: AnalyticsArchiveSetter;
  setPendingAnalyticsArchiveImport: PendingImportSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): void {
  if (!pendingAnalyticsArchiveImport) {
    return;
  }

  const nextArchive = resolveAnalyticsArchiveImport(pendingAnalyticsArchiveImport, analyticsArchive);

  setAnalyticsArchive(nextArchive);
  setSelectedArchiveId(nextArchive[0]?.id ?? '');
  onStatusMessage(
    pendingAnalyticsArchiveImport.mode === 'replace'
      ? `แทนที่ analytics archive ด้วย ${pendingAnalyticsArchiveImport.snapshots.length} รายการแล้ว`
      : `นำเข้า analytics archive สำเร็จ ${pendingAnalyticsArchiveImport.newSnapshotCount} รายการใหม่`,
    'success',
  );
  setPendingAnalyticsArchiveImport(null);
}

export function cancelAnalyticsArchiveImportWithFeedback({
  onStatusMessage,
  setPendingAnalyticsArchiveImport,
}: {
  onStatusMessage: ArchiveStatusReporter;
  setPendingAnalyticsArchiveImport: PendingImportSetter;
}): void {
  setPendingAnalyticsArchiveImport(null);
  onStatusMessage('ยกเลิกการนำเข้า analytics archive', 'warning');
}

export async function importAnalyticsArchiveWithFeedback({
  analyticsArchive,
  event,
  onStatusMessage,
  setPendingAnalyticsArchiveImport,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  event: ChangeEvent<HTMLInputElement>;
  onStatusMessage: ArchiveStatusReporter;
  setPendingAnalyticsArchiveImport: PendingImportSetter;
}): Promise<void> {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  try {
    const content = await file.text();
    const nextPendingImport = preparePendingAnalyticsArchiveImport(content, file.name, analyticsArchive);

    setPendingAnalyticsArchiveImport(nextPendingImport);
    onStatusMessage(`โหลดไฟล์ analytics archive แล้ว ${nextPendingImport.snapshots.length} รายการ`, 'success');
  } catch {
    setPendingAnalyticsArchiveImport(null);
    onStatusMessage('นำเข้า analytics archive ไม่สำเร็จ กรุณาใช้ไฟล์ JSON จากระบบ', 'error');
  } finally {
    event.target.value = '';
  }
}