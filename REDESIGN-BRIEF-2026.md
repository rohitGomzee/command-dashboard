# Unified Dashboard Redesign Brief 2026

**Date:** June 11, 2026  
**Inspiration:** Taskade AI Dashboards, OpenClaw Dashboard v2, AgentRails, TenShu

---

## 🎯 Design Philosophy

**"Industrial Command Center"** meets **"AI-Native Observability"**

Think: **Bloomberg Terminal** × **Linear App** × **Vercel Dashboard**

### Core Principles
1. **Real-time First** - WebSocket connections, streaming updates, live cursors
2. **Information Density** - High signal-to-noise ratio, compact but readable
3. **Professional Aesthetic** - No gimmicks, institutional-grade UI
4. **Agent-Centric** - Agents are first-class citizens, not afterthoughts
5. **Actionable Insights** - Every metric should drive decisions

---

## 🎨 Visual Design System

### Color Palette (Industrial Command Center)
```css
/* Backgrounds */
--bg-primary: #0D0F14;      /* Dark charcoal - main background */
--bg-surface: #151820;       /* Cards, panels */
--bg-elevated: #1C2030;      /* Modals, dropdowns */

/* Accents */
--accent-primary: #00E5FF;   /* Electric cyan - primary actions */
--accent-success: #00E676;   /* Green - online, healthy */
--accent-warning: #FFB300;   /* Amber - warnings */
--accent-danger: #FF1744;    /* Red - errors, offline */
--accent-purple: #A855F7;    /* Purple - AI/ML features */

/* Text */
--text-primary: #FFFFFF;
--text-secondary: #94A3B8;
--text-muted: #64748B;

/* Borders */
--border-subtle: #1E293B;
--border-default: #334155;
--border-strong: #475569;
```

### Typography
- **Display:** Space Grotesk (headings, KPIs)
- **Body:** Inter or Geist Sans (UI text)
- **Mono:** IBM Plex Mono (values, timestamps, code)

### Iconography
- **Lucide React** (outline style, 1.5px stroke)
- Consistent 16x16, 20x20, 24x24 sizes
- No filled icons except status indicators

---

## 📐 Layout Structure

### Current (Outdated)
```
┌────────────────────────────────────────┐
│  [Logo] Nav Nav Nav Nav Nav    [Status]│ ← 56px top nav
├────────────────────────────────────────┤
│                                        │
│  ┌────┐ ┌────┐ ┌────┐ ┌────┐         │
│  │Card│ │Card│ │Card│ │Card│         │
│  └────┘ └────┘ └────┘ └────┘         │
│                                        │
│  ┌──────────┐ ┌──────────┐            │
│  │  Chart   │ │  List    │            │
│  └──────────┘ └──────────┘            │
└────────────────────────────────────────┘
```

### Proposed (Modern AI Dashboard)
```
┌─────────────────────────────────────────────────────────┐
│ ◉ No one   [Dashboard] [Agents] [Trading] [Chat] [⚙]   │ ← 48px minimal
├─────────────────────────────────────────────────────────┤
│                                                         │
│ ┌─────────┐ ┌───────────────────────────────────────┐  │
│ │         │ │                                       │  │
│ │ SIDEBAR │ │          MAIN CONTENT AREA            │  │
│ │         │ │                                       │  │
│ │ Agents  │ │  ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐    │  │
│ │ Tasks   │ │  │ KPI │ │ KPI │ │ KPI │ │ KPI │    │  │
│ │ Projects│ │  └─────┘ └─────┘ └─────┘ └─────┘    │  │
│ │         │ │                                       │  │
│ │ [Kanban]│ │  ┌─────────────────┐ ┌─────────────┐ │  │
│ │ [3D]    │ │  │  Live Chart     │ │ Agent List  │ │  │
│ │         │ │  │  (WebSocket)    │ │ (Streaming) │ │  │
│ │         │ │  └─────────────────┘ └─────────────┘ │  │
│ └─────────┘ └───────────────────────────────────────┘  │
│                                                         │
│ ┌─────────────────────────────────────────────────┐    │
│ │  Event Feed / Activity Stream (real-time)       │    │
│ └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

---

## 🔥 Key Features from References

### From OpenClaw Dashboard v2
1. **3D Office View** - Spatial visualization of active agents (Three.js)
2. **Inline Agent Chat** - Chat directly from agent list
3. **Drag-and-Drop Kanban** - Project management with @dnd-kit
4. **Gateway Health Strip** - Real-time connection status
5. **Token Usage Charts** - Track API consumption
6. **Security Audit Log** - Track all actions
7. **Multi-language Support** - i18n ready

### From AgentRails
1. **"Cursor for Agents"** - AI-native workflow builder
2. **Execution Timeline** - Visual agent activity stream
3. **Workflow Visualization** - Node-based agent configuration
4. **Natural Language Agent Creation** - "Create an agent that..."

### From Taskade
1. **App Gallery** - Pre-built dashboard templates
2. **One-Click Cloning** - Fork and customize
3. **AI-Powered Insights** - Automated analysis
4. **Cross-Project Views** - Unified workspace

### From TenShu (OpenClaw Dashboard)
1. **Mission Control Aesthetic** - Dark, professional, dense
2. **Real-time Session Monitoring** - Live agent states
3. **Command Palette** - Quick actions (Cmd+K)
4. **Split-View Chat** - Side-by-side agent conversations

---

## 🎯 Proposed Page Redesigns

### 1. Overview Dashboard (Command Center)
**Current:** Basic stats cards + charts  
**Proposed:**
- **Top Row:** 6 compact KPI cards (trading P&L, agents active, API health, etc.)
- **Middle Left:** Live capital growth chart (WebSocket updates)
- **Middle Right:** Agent fleet status grid with inline chat
- **Bottom:** Real-time event feed (trades, agent completions, system alerts)
- **Features:** 
  - WebSocket connection to Gateway
  - Auto-refresh every 5s during market hours
  - Click any KPI to drill down

### 2. Trading Dashboard (Terminal Style)
**Current:** Standard cards + tables  
**Proposed:**
- **Left Panel:** Live positions table (blotter style, dense)
- **Center:** NIFTY/BTCUSD price chart (candlestick, volume)
- **Right Panel:** Hansal bot controls + signal feed
- **Bottom:** Signal history with win rate heatmap
- **Features:**
  - Bloomberg-style trading terminal layout
  - Keyboard shortcuts (F1-F12 for quick actions)
  - Multi-symbol watchlist
  - Risk metrics panel (drawdown, Sharpe ratio)

### 3. Agents Fleet (Mission Control)
**Current:** Agent cards + basic table  
**Proposed:**
- **Left Sidebar:** Agent list with status dots (collapsible)
- **Main Area:** 
  - Top: Active agents grid (CPU/memory gauges)
  - Middle: Task Kanban board (drag-and-drop)
  - Bottom: Agent chat console (streaming responses)
- **Right Panel:** 3D office view toggle (agent desks)
- **Features:**
  - Click agent → open chat in right panel
  - Drag tasks between columns
  - Real-time CPU/memory graphs
  - Agent deployment wizard

### 4. API Services (Observability)
**Current:** Static table  
**Proposed:**
- **Top:** Service health strip (green/yellow/red status lights)
- **Left:** API inventory (filterable list)
- **Main:** Selected API detail page:
  - Response time graph (last 24h)
  - Error rate chart
  - Rate limit gauge
  - Recent calls log
- **Features:**
  - Synthetic monitoring (ping every 5min)
  - Alerting on degradation
  - One-click "test connection"

### 5. Instagram/Airbnb (Analytics)
**Current:** Mock data cards  
**Proposed:**
- **Unified Analytics Layout:**
  - Top: Key metrics row (followers/revenue, growth rate)
  - Middle: Time-series charts (7d/30d/90d toggle)
  - Bottom: Content/listings grid with performance badges
- **Features:**
  - Cohort analysis
  - Best-performing content highlights
  - Automated insights ("Reach up 23% this week")

---

## 🛠️ Technical Stack Upgrades

### Current Stack
- Next.js 16 ✅
- Tailwind CSS v4 ✅
- Recharts ✅
- Zustand ✅

### Proposed Additions
1. **WebSocket Client** - Native WebSocket RPC to OpenClaw Gateway
2. **React Query** - Better caching, background refetch, mutations
3. **Framer Motion** - Smooth transitions, layout animations
4. **@dnd-kit** - Accessible drag-and-drop for Kanban
5. **Three.js / R3F** - Optional 3D office visualization
6. **Command Palette** - `cmdk` for quick actions (Cmd+K)
7. **Toast Notifications** - Sonner or react-hot-toast
8. **Date Handling** - date-fns for formatting
9. **i18n** - i18next for multi-language support

### Performance Optimizations
- **Code Splitting:** Lazy load heavy modules (3D view, charts)
- **Virtual Scrolling:** For long tables/lists (TanStack Virtual)
- **Image Optimization:** Next.js Image component
- **Service Worker:** Offline support with mock data fallback

---

## 🎨 Component Library

Build reusable components:
```
src/components/ui/
├── Card.tsx          # Base card with variants
├── KPI.tsx           # Stat card with sparkline
├── StatusBadge.tsx   # Online/offline/warning
├── Gauge.tsx         # CPU/memory circular progress
├── Sparkline.tsx     # Mini trend chart
├── DataTable.tsx     # Sortable, filterable table
├── KanbanBoard.tsx   # Drag-and-drop columns
├── ChatPanel.tsx     # Streaming chat interface
├── CommandPalette.tsx # Cmd+K quick actions
├── ToastProvider.tsx # Notification system
└── ThreeOffice.tsx   # 3D agent visualization
```

---

## 📊 Information Architecture

### Navigation Structure
```
Dashboard (Overview)
├── Trading
│   ├── Positions
│   ├── Signals
│   └── Hansal Bot
├── Agents
│   ├── Fleet Status
│   ├── Task Board
│   └── Chat Console
├── Analytics
│   ├── Instagram
│   └── Airbnb
├── API Services
│   ├── Inventory
│   └── Health Monitor
└── Settings
    ├── Gateway Config
    └── Preferences
```

### URL Structure
```
/                     # Overview dashboard
/trading              # Trading terminal
/trading/positions    # Live positions
/trading/signals      # Signal history
/agents               # Fleet overview
/agents/:id           # Agent detail + chat
/analytics/instagram  # Instagram metrics
/analytics/airbnb     # Airbnb performance
/apis                 # API services directory
/apis/:id             # API detail page
/settings             # Configuration
```

---

## 🚀 Implementation Phases

### Phase 1: Foundation (2-3 days)
- [ ] Update color palette in globals.css
- [ ] Implement new typography (Space Grotesk + Inter)
- [ ] Build component library (Card, KPI, Badge, etc.)
- [ ] Create new layout with sidebar + topbar
- [ ] Add command palette (cmdk)

### Phase 2: Real-time Infrastructure (2 days)
- [ ] WebSocket client for OpenClaw Gateway
- [ ] React Query setup with caching
- [ ] Toast notification system
- [ ] Event feed component
- [ ] Connection status indicator

### Phase 3: Page Redesigns (4-5 days)
- [ ] Overview dashboard (KPIs + charts + feed)
- [ ] Trading terminal (blotter + charts + controls)
- [ ] Agents fleet (list + Kanban + chat)
- [ ] API observability (health + metrics)
- [ ] Analytics pages (Instagram + Airbnb)

### Phase 4: Advanced Features (3-4 days)
- [ ] 3D office visualization (optional)
- [ ] Drag-and-drop Kanban board
- [ ] Inline agent chat
- [ ] i18n support
- [ ] Keyboard shortcuts
- [ ] Offline mode with mock data

### Phase 5: Polish & Performance (2 days)
- [ ] Code splitting and lazy loading
- [ ] Virtual scrolling for large lists
- [ ] Animation polish (Framer Motion)
- [ ] Mobile responsive testing
- [ ] Error boundaries and fallbacks
- [ ] Documentation

---

## 📐 Design Tokens

### Spacing Scale
```
--space-1: 4px
--space-2: 8px
--space-3: 12px
--space-4: 16px
--space-5: 20px
--space-6: 24px
--space-8: 32px
--space-10: 40px
--space-12: 48px
--space-16: 64px
--space-20: 80px
--space-24: 96px
```

### Border Radius
```
--radius-sm: 4px
--radius-md: 8px
--radius-lg: 12px
--radius-xl: 16px
--radius-full: 9999px
```

### Shadows
```
--shadow-sm: 0 1px 2px rgba(0,0,0,0.3)
--shadow-md: 0 4px 12px rgba(0,0,0,0.4)
--shadow-lg: 0 8px 24px rgba(0,0,0,0.5)
--shadow-glow: 0 0 20px rgba(0, 229, 255, 0.3)
```

---

## 🎯 Success Metrics

**Performance:**
- First paint < 500ms
- Time to interactive < 1.5s
- WebSocket latency < 50ms
- Chart render < 100ms

**UX:**
- All actions accessible via keyboard
- Zero layout shift on data refresh
- Offline mode functional
- Mobile responsive (≥768px)

**Visual:**
- Consistent 8px grid
- WCAG AA contrast ratios
- No visual clutter (information density without overwhelm)

---

## 📝 Notes

**Key Differentiators:**
1. **Not just another admin panel** - This is a mission control center for AI operations
2. **Trading-terminal DNA** - Dense, fast, keyboard-first workflow
3. **Agent-native** - Built around AI agent workflows, not bolted on
4. **Real-time core** - WebSocket-first architecture, not polling hacks
5. **Professional aesthetic** - Looks like tools used by traders, not SaaS dashboards

**Avoid:**
- ❌ Consumer-app flashiness (excessive animations, gradients)
- ❌ Empty state marketing fluff
- ❌ Gamification elements (badges, points, streaks)
- ❌ Overly-cute microcopy
- ❌ Wasted screen real estate

**Embrace:**
- ✅ Information density (Bloomberg Terminal energy)
- ✅ Keyboard-centric workflows (Linear, Vercel)
- ✅ Real-time everything (WebSocket, streaming)
- ✅ Professional, institutional-grade UI
- ✅ Actionable insights over vanity metrics

---

**Ready for Khaleesi to execute.** Clone this brief and start with Phase 1.

*Prepared by: No one ◉ — Operations Head*
