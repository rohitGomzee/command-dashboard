import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  status: 'online' | 'offline' | 'warning' | 'configured' | 'pending';
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const statusConfig = {
  online: { color: 'online', label: 'Online', dot: true },
  offline: { color: 'offline', label: 'Offline', dot: true },
  warning: { color: 'warning', label: 'Warning', dot: true },
  configured: { color: 'online', label: 'Configured', dot: false },
  pending: { color: 'warning', label: 'Pending', dot: false },
};

export function StatusBadge({ 
  status, 
  label, 
  size = 'md',
  className 
}: StatusBadgeProps) {
  const config = statusConfig[status] || statusConfig.pending;
  
  const sizes = {
    sm: 'text-[9px] px-1.5 py-0.5',
    md: 'text-[10px] px-2 py-1',
    lg: 'text-xs px-3 py-1.5',
  };

  return (
    <span className={cn('status-badge', sizes[size], className)}>
      {config.dot && <span className="status-dot" />}
      {label || config.label}
    </span>
  );
}

interface StatusStripProps {
  services: Array<{ name: string; status: string }>;
}

export function StatusStrip({ services }: StatusStripProps) {
  return (
    <div className="flex items-center gap-2">
      {services.map((service) => (
        <div key={service.name} className="flex items-center gap-1.5">
          <span 
            className={cn(
              'w-2 h-2 rounded-full',
              service.status === 'online' ? 'bg-[var(--accent-success)]' :
              service.status === 'warning' ? 'bg-[var(--accent-warning)]' :
              'bg-[var(--accent-danger)]'
            )}
          />
          <span className="text-[10px] text-[var(--text-secondary)]">{service.name}</span>
        </div>
      ))}
    </div>
  );
}
