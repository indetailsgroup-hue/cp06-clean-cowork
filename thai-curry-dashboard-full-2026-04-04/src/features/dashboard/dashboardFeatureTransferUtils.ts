import {
  appendAuditEntry,
  buildPricingExportRows,
  createAuditEntry,
  createPricingCsv,
  createPricingExportFileName,
  downloadTextFile,
  importPricingScenarios,
} from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';

export async function importPricingFileWithAudit({
  actorName,
  cpItems,
  file,
}: {
  actorName: string;
  cpItems: CurryPaste[];
  file: File;
}): Promise<{
  message: string;
  scenarios: PricingScenarioMap;
}> {
  const content = await file.text();
  const importedScenarios = importPricingScenarios(content, file.name, cpItems);

  return {
    message: `นำเข้าข้อมูลสำเร็จจาก ${file.name}`,
    scenarios: Object.fromEntries(
      Object.entries(importedScenarios).map(([cpId, scenario]) => [
        cpId,
        appendAuditEntry(scenario, createAuditEntry('imported', `นำเข้าข้อมูลจาก ${file.name}`, actorName)),
      ]),
    ) as PricingScenarioMap,
  };
}

export function exportPricingRowsAsJson(cpItems: CurryPaste[], scenarios: PricingScenarioMap): void {
  const rows = buildPricingExportRows(cpItems, scenarios);
  const payload = {
    exportedAt: new Date().toISOString(),
    rows,
  };

  downloadTextFile(
    JSON.stringify(payload, null, 2),
    createPricingExportFileName('json'),
    'application/json;charset=utf-8',
  );
}

export function exportPricingRowsAsCsv(cpItems: CurryPaste[], scenarios: PricingScenarioMap): void {
  const rows = buildPricingExportRows(cpItems, scenarios);
  downloadTextFile(
    createPricingCsv(rows),
    createPricingExportFileName('csv'),
    'text/csv;charset=utf-8',
  );
}