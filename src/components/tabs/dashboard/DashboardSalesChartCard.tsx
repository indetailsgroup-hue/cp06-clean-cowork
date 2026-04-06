import { Filter } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SalesPoint } from '../../../types';
import { Card } from '../../ui/Card';

type DashboardSalesChartCardProps = {
  salesData: SalesPoint[];
};

export function DashboardSalesChartCard({ salesData }: DashboardSalesChartCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-8">
      <div className="flex justify-between items-center mb-6">
        <h4 className="text-lg font-bold text-stone-800">สถิติยอดขาย vs ต้นทุน (7 วัน)</h4>
        <button className="p-2 hover:bg-stone-50 rounded-lg text-stone-400"><Filter size={18} /></button>
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={salesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2D5A27" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#2D5A27" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F0F0F0" />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#A0A0A0', fontSize: 12, fontWeight: 600 }} dy={10} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#A0A0A0', fontSize: 12, fontWeight: 600 }} />
            <Tooltip contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.06)', fontWeight: 'bold' }} />
            <Legend verticalAlign="top" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px', fontWeight: 600 }} />
            <Area type="monotone" dataKey="sales" name="ยอดขาย" stroke="#2D5A27" strokeWidth={3} fillOpacity={1} fill="url(#gSales)" />
            <Area type="monotone" dataKey="cost" name="ต้นทุน" stroke="#ef4444" strokeWidth={2} fillOpacity={0} strokeDasharray="5 5" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}