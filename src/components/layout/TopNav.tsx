'use client';

import { Bell, Search, Settings, Zap } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';

export function TopNav() {
  const services = [
    { name: 'Gateway', status: 'online' as const },
    { name: 'Ollama', status: 'online' as const },
    { name: 'Dashboard', status: 'online' as const },
  ];

  return (
    <nav className="top-nav">
      {/* Left: Breadcrumb / Page Title */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--text-muted)]">Home</span>
          <span className="text-[var(--border-strong)]">/</span>
          <span className="text-white font-medium">Dashboard</span>
        </div>
      </div>

      {/* Center: Search (Cmd+K trigger) */}
      <div className="flex-1 max-w-md mx-8">
        <div className="relative group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] group-focus-within:text-[var(--accent-primary)] transition-colors motion-reduce:transition-none" />
          <input
            type="text"
            placeholder="Search... (⌘K)"
            className="input w-full pl-10 pr-4 py-1.5 text-sm"
          />
          <kbd className="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[9px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded text-[var(--text-muted)]">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Right: Actions + Status */}
      <div className="flex items-center gap-4">
        {/* Service Health Strip */}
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
        
        {/* Notifications */}
        <button className="relative p-2 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-white transition-colors motion-reduce:transition-none">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[var(--accent-danger)] rounded-full border-2 border-[var(--bg-surface)]" />
        </button>

        {/* Quick Deploy */}
        <button className="p-2 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-white transition-colors motion-reduce:transition-none">
          <Zap className="w-4 h-4" />
        </button>

        {/* Settings */}
        <button className="p-2 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-white transition-colors motion-reduce:transition-none">
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </nav>
  );
}

function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(' ');
}
