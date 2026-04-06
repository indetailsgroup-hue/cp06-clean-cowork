import { Card } from '../../components/Card';
import { ExecutiveReportHeader } from './ExecutiveReportHeader';
import { ExecutiveReportSidebar } from './ExecutiveReportSidebar';
import { ExecutiveReportSummaryCards } from './ExecutiveReportSummaryCards';
import { ExecutiveReportTable } from './ExecutiveReportTable';
import { deriveExecutiveReportModel } from './executiveReportUtils';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';

interface ExecutiveReportProps {
  cpItems: CurryPaste[];
  scenarios: PricingScenarioMap;
}

export function ExecutiveReport({ cpItems, scenarios }: ExecutiveReportProps) {
  const model = deriveExecutiveReportModel(cpItems, scenarios);

  function printReport(): void {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  return (
    <Card
      title="Executive Pricing Report"
      subtitle="สรุปสำหรับผู้บริหารจากข้อมูลต้นทุนล่าสุด ใช้พิมพ์หรือบันทึกเป็น PDF ได้ทันที"
      className="print-report"
    >
      <ExecutiveReportHeader onPrint={printReport} />
      <ExecutiveReportSummaryCards model={model} />

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <ExecutiveReportTable rows={model.rows} />
        <ExecutiveReportSidebar topRiskRows={model.topRiskRows} />
      </div>
    </Card>
  );
}