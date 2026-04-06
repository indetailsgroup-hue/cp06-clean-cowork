interface CardProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  className?: string;
}

export function Card({ children, title, subtitle, className = '' }: CardProps) {
  return (
    <div className={`rounded-[2rem] border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      {title && <h2 className="text-lg font-bold text-[#2D5A27]">{title}</h2>}
      {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      {(title || subtitle) && <div className="mb-4" />}
      {children}
    </div>
  );
}
