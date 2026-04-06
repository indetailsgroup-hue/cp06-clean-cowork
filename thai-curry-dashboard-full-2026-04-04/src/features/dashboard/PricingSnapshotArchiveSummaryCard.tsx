export function ArchiveSummaryCard({
  accentClassName,
  description,
  title,
  titleClassName,
  value,
}: {
  accentClassName?: string;
  description: string;
  title: string;
  titleClassName?: string;
  value: string;
}) {
  return (
    <div className={`rounded-2xl border p-3 ${accentClassName ?? 'border-slate-200 bg-white'}`}>
      <div className={`text-xs font-bold uppercase tracking-[0.16em] ${titleClassName ?? 'text-slate-400'}`}>{title}</div>
      <div className="mt-1 text-sm font-black text-slate-800">{value}</div>
      <div className="text-xs text-slate-500">{description}</div>
    </div>
  );
}