import { ReactNode, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface KPIProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  value: string | number;
  change?: string;
  changeType?: 'positive' | 'negative' | 'neutral';
  icon?: ReactNode;
  sparkline?: number[];
}

export function KPI({ 
  label, 
  value, 
  change, 
  changeType = 'neutral',
  icon,
  sparkline,
  className,
  ...props 
}: KPIProps) {
  return (
    <div className={cn('kpi-card', className)} {...props}>
      <div className="flex items-center justify-between">
        <span className="kpi-label">{label}</span>
        {icon && (
          <div className="p-2 rounded-lg bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]">
            {icon}
          </div>
        )}
      </div>
      
      <div className="kpi-value font-display">{value}</div>
      
      {change && (
        <div className={cn('kpi-change', changeType)}>
          {changeType === 'positive' && '↑'}
          {changeType === 'negative' && '↓'}
          {change}
        </div>
      )}
      
      {sparkline && (
        <div className="h-8 mt-2">
          <svg viewBox="0 0 100 30" className="w-full h-full" preserveAspectRatio="none">
            <path
              d={`M0,${30 - sparkline[0] * 30} ${sparkline.map((v, i) => 
                `L${(i / (sparkline.length - 1)) * 100},${30 - v * 30}`
              ).join(' ')}`}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
