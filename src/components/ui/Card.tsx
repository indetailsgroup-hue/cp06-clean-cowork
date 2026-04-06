import type { CSSProperties, ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function Card({ children, className = '', style }: CardProps) {
  return (
    <div
      className={`bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}