'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const navItems = [
  { name: 'Overview', href: '/' },
  { name: 'Trading', href: '/trading' },
  { name: 'Airbnb', href: '/airbnb' },
  { name: 'Instagram', href: '/instagram' },
  { name: 'Agents', href: '/agents' },
  { name: 'API Services', href: '/apis' },
];

export function TopNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed top-0 left-0 right-0 z-40 bg-[#181818] border-b border-[#262626]">
      <div className="flex items-center h-14 px-6 max-w-[1800px] mx-auto">
        {/* Logo Section - Left */}
        <div className="flex items-center gap-3 w-[200px]">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-7 h-7 rounded-sm bg-[#387ed1] flex items-center justify-center transition-transform motion-reduce:transition-none group-hover:scale-105">
              <span className="text-white font-semibold text-xs">◉</span>
            </div>
            <div className="leading-tight">
              <h1 className="text-base font-semibold text-white tracking-tight">No one</h1>
              <p className="text-[10px] text-[#6b6b6b] uppercase tracking-wider font-medium">Operations</p>
            </div>
          </Link>
        </div>

        {/* Navigation - Center (Zerodha-style minimal tabs) */}
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-0.5">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    'relative px-4 h-9 flex items-center text-xs font-medium transition-all duration-150',
                    'border-b-2 border-transparent',
                    isActive 
                      ? 'text-white border-[#387ed1]' 
                      : 'text-[#888888] hover:text-[#cccccc] hover:bg-[#262626]'
                  )}
                >
                  {item.name}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Status Section - Right (Institutional grade minimal) */}
        <div className="flex items-center gap-3 w-[200px] justify-end">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[#0f3d28]/40 border border-[#00dc82]/20">
            <div className="w-1.5 h-1.5 rounded-full bg-[#00dc82] shadow-[0_0_8px_rgba(0,220,130,0.4)]" />
            <span className="text-[11px] font-medium text-[#00dc82] tracking-wide">Operational</span>
          </div>
        </div>
      </div>
    </nav>
  );
}
