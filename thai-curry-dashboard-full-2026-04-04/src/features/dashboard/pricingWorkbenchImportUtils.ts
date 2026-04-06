import type { PricingStatusMessage } from './pricingWorkbenchScenarioMutationTypes';

export function getTimelineImportStatusMessage(mode: 'merge' | 'replace'): PricingStatusMessage {
  return {
    message: `${mode === 'replace' ? 'แทนที่' : 'นำเข้า'} timeline สำเร็จ`,
    tone: 'success',
  };
}

export async function importPricingFileWithFeedback({
  file,
  onImportFile,
}: {
  file: File;
  onImportFile: (file: File) => Promise<string>;
}): Promise<{
  importMessage: string;
  status: PricingStatusMessage;
}> {
  try {
    const message = await onImportFile(file);
    return {
      importMessage: message,
      status: {
        message: 'นำเข้าข้อมูล pricing สำเร็จ',
        tone: 'success',
      },
    };
  } catch {
    return {
      importMessage: 'นำเข้าข้อมูลไม่สำเร็จ กรุณาใช้ไฟล์ JSON หรือ CSV ที่ระบบสร้างไว้',
      status: {
        message: 'นำเข้าข้อมูล pricing ไม่สำเร็จ',
        tone: 'error',
      },
    };
  }
}