'use client';

import { Search, Bell, Settings, Moon, Sun } from 'lucide-react';

export function TopBar() {
  return (
    <header className="premium-topbar">
      <div className="topbar-search">
        <Search className="topbar-search-icon" />
        <input
          type="text"
          placeholder="Search anything..."
          className="topbar-search-input"
        />
      </div>
      
      <div className="topbar-actions">
        <button className="topbar-icon-btn" title="Notifications">
          <Bell className="w-5 h-5" />
        </button>
        <button className="topbar-icon-btn" title="Settings">
          <Settings className="w-5 h-5" />
        </button>
        <div className="topbar-avatar" title="Profile">
          R
        </div>
      </div>
    </header>
  );
}
