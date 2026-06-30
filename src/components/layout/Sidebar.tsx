'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { 
  LayoutDashboard, 
  TrendingUp, 
  Home, 
  Camera, 
  Bot, 
  Server,
  ChevronLeft,
  ChevronRight,
  Sparkles
} from 'lucide-react';

const navItems = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/trading', label: 'Trading', icon: TrendingUp },
  { href: '/airbnb', label: 'Airbnb', icon: Home },
  { href: '/instagram', label: 'Instagram', icon: Camera },
  { href: '/agents', label: 'Agents', icon: Bot },
  { href: '/apis', label: 'API Services', icon: Server },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className={cn('sidebar', collapsed && 'collapsed')}>
      {/* Logo */}
      <div className="flex items-center justify-between p-4 border-b border-[var(--border-subtle)]">
        {!collapsed && (
          <Link href="/" className="flex items-center gap-3">
            <div className="w-7 h-7 rounded bg-[var(--accent-primary)] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[var(--bg-primary)]" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white font-display">No one</h1>
              <p className="text-[9px] text-[var(--text-muted)] uppercase">Operations</p>
            </div>
          </Link>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-1.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-white transition-colors motion-reduce:transition-none"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200',
                collapsed ? 'justify-center' : '',
                isActive
                  ? 'bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] border border-[var(--accent-primary)]/20'
                  : 'text-[var(--text-secondary)] hover:text-white hover:bg-[var(--bg-elevated)]'
              )}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {!collapsed && <span>{item.label}</span>}
              {isActive && !collapsed && (
                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      {!collapsed && (
        <div className="p-4 border-t border-[var(--border-subtle)]">
          <div className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-2 h-2 rounded-full bg-[var(--accent-success)] animate-pulse motion-reduce:animate-none" />
              <span className="text-xs font-medium text-white">All systems operational</span>
            </div>
            <p className="text-[10px] text-[var(--text-muted)]">
              Gateway connected • 3 agents active
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
