import type {
  Dispatch,
  SetStateAction,
} from 'react';
import type {
  AnalyticsArchiveSnapshot,
} from './pricingSnapshotAnalyticsTypes';
import { removeAnalyticsArchiveSnapshot, toggleAnalyticsBaselineInArchive } from './pricingSnapshotAnalyticsArchiveUtils';

type ArchiveStatusTone = 'success' | 'warning' | 'error';
type ArchiveStatusReporter = (message: string, tone?: ArchiveStatusTone) => void;
type AnalyticsArchiveSetter = Dispatch<SetStateAction<AnalyticsArchiveSnapshot[]>>;
type SelectedArchiveIdSetter = Dispatch<SetStateAction<string>>;

export function deleteAnalyticsSnapshotWithFeedback({
  id,
  onStatusMessage,
  setAnalyticsArchive,
  setSelectedArchiveId,
}: {
  id: string;
  onStatusMessage: ArchiveStatusReporter;
  setAnalyticsArchive: AnalyticsArchiveSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): void {
  setAnalyticsArchive((current) => removeAnalyticsArchiveSnapshot(current, id));
  setSelectedArchiveId((current) => (current === id ? '' : current));
  onStatusMessage('ลบ analytics snapshot แล้ว', 'warning');
}

export function selectAnalyticsComparisonSnapshotWithFeedback({
  analyticsArchive,
  id,
  onStatusMessage,
  setSelectedArchiveId,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  id: string;
  onStatusMessage: ArchiveStatusReporter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): void {
  const targetSnapshot = analyticsArchive.find((snapshot) => snapshot.id === id);

  if (!targetSnapshot) {
    onStatusMessage('ไม่พบ analytics snapshot ที่ต้องการเทียบ', 'error');
    return;
  }

  setSelectedArchiveId(id);
  onStatusMessage(`กำลังเทียบกับ ${targetSnapshot.analyticsLabel}`, 'success');
}

export function clearSelectedAnalyticsComparisonWithFeedback({
  baselineAnalyticsArchive,
  onStatusMessage,
  setSelectedArchiveId,
}: {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  onStatusMessage: ArchiveStatusReporter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): void {
  setSelectedArchiveId('');

  if (baselineAnalyticsArchive) {
    onStatusMessage(`กลับไปใช้ baseline ${baselineAnalyticsArchive.analyticsLabel} สำหรับการเทียบแล้ว`, 'success');
    return;
  }

  onStatusMessage('ยกเลิกการเลือก snapshot สำหรับการเทียบแล้ว', 'warning');
}

export function toggleAnalyticsBaselineWithFeedback({
  analyticsArchive,
  id,
  onStatusMessage,
  setAnalyticsArchive,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  id: string;
  onStatusMessage: ArchiveStatusReporter;
  setAnalyticsArchive: AnalyticsArchiveSetter;
}): void {
  const { nextArchive, nextBaseline, targetSnapshot } = toggleAnalyticsBaselineInArchive(analyticsArchive, id);

  if (!targetSnapshot) {
    onStatusMessage('ไม่พบ analytics snapshot ที่ต้องการตั้งเป็น baseline', 'error');
    return;
  }

  setAnalyticsArchive(nextArchive);
  onStatusMessage(nextBaseline ? 'ตั้ง snapshot นี้เป็น baseline แล้ว' : 'ยกเลิก baseline แล้ว', nextBaseline ? 'success' : 'warning');
}