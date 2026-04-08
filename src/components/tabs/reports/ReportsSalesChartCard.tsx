import { LineChart } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '../../ui/Card';

type SalesPoint = {
  name: string;
  sales: number;
  cost: number;
};

type ReportsSalesChartCardProps = {
  salesData: SalesPoint[];
};

export function ReportsSalesChartCard({ salesData }: ReportsSalesChartCardProps) {
  return (
    <Card className="col-span-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-lg font-bold text-stone-800">ยอดขาย 7 วัน</h4>
      </div>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={salesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="rSales" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2D5A27" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#2D5A27" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F0F0F0" />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#A0A0A0', fontSize: 12, fontWeight: 600 }} dy={10} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#A0A0A0', fontSize: 12, fontWeight: 600 }} />
            <Tooltip contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.06)', fontWeight: 'bold' }} />
            <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px', fontWeight: 600 }} />
            <Area type="monotone" dataKey="sales" name="ยอดขาย" stroke="#2D5A27" strokeWidth={3} fillOpacity={1} fill="url(#rSales)" />
            <Area type="monotone" dataKey="cost" name="ต้นทุน" stroke="#ef4444" strokeWidth={2} fillOpacity={0} strokeDasharray="5 5" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 flex justify-end max-sm:flex-col">
        <button className="flex items-center justify-center gap-2 rounded-xl bg-stone-100 px-5 py-2.5 text-sm font-bold text-stone-600 transition-colors hover:bg-stone-200 max-sm:w-full">
          <LineChart size={16} /> ส่งออก PDF / Excel
        </button>
      </div>
    </Card>
  );
}