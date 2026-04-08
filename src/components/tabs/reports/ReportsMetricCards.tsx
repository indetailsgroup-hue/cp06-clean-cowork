import { Card } from '../../ui/Card';

type ReportsMetricCardsProps = {
  totalSales: number;
  totalCost: number;
  grossProfitPercent: string;
};

export function ReportsMetricCards({ totalSales, totalCost, grossProfitPercent }: ReportsMetricCardsProps) {
  return (
    <>
      <Card className="col-span-12 lg:col-span-4">
        <p className="text-stone-500 text-sm font-bold mb-1">ยอดขายสัปดาห์</p>
        <h3 className="text-3xl font-black text-stone-800 sm:text-4xl">฿{totalSales.toLocaleString()}</h3>
      </Card>
      <Card className="col-span-12 lg:col-span-4">
        <p className="text-stone-500 text-sm font-bold mb-1">ต้นทุนรวม</p>
        <h3 className="text-3xl font-black text-red-500 sm:text-4xl">฿{totalCost.toLocaleString()}</h3>
      </Card>
      <Card className="col-span-12 lg:col-span-4 bg-[#2D5A27] text-white">
        <p className="text-green-100 text-sm font-bold mb-1">Gross Profit %</p>
        <h3 className="text-3xl font-black sm:text-4xl">{grossProfitPercent}%</h3>
      </Card>
    </>
  );
}