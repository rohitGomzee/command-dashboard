'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  TrendingUp, 
  Home, 
  Camera, 
  Bot, 
  Server,
  Sparkles,
  Mic
} from 'lucide-react';

const navItems = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/trading', label: 'Trading', icon: TrendingUp },
  { href: '/jarvis', label: 'JARVIS', icon: Mic },
  { href: '/airbnb', label: 'Airbnb', icon: Home },
  { href: '/instagram', label: 'Instagram', icon: Camera },
  { href: '/agents', label: 'Agents', icon: Bot },
  { href: '/apis', label: 'API Services', icon: Server },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="premium-sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <span>No one ◉</span>
        </div>
      </div>
      
      <nav className="sidebar-nav">
        <div className="nav-section">
          <div className="nav-section-title">Main</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon className="nav-item-icon" />
                <span>{item.label}</span>
                {isActive && (
                  <span className="nav-item-badge" style={{ background: 'rgba(56, 132, 255, 0.2)', color: '#60a5fa' }}>
                    Active
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
      
      <div className="p-4 border-t border-[var(--card-border)]">
        <div className="p-3 rounded-xl bg-gradient-to-br from-blue-500/10 to-purple-500/10 border border-blue-500/20">
          <p className="text-xs font-medium text-white mb-1">Pro Tip</p>
          <p className="text-xs text-[var(--text-muted)]">Use keyboard shortcuts for quick navigation</p>
        </div>
      </div>
    </aside>
  );
}
