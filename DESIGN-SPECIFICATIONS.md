# Unified Dashboard - Complete Design Specifications

**Design Philosophy:** Industrial Command Center  
**Inspiration:** Bloomberg Terminal × Linear App × Vercel Dashboard  
**Status:** Ready for Implementation  

---

## 🎨 Design System

### Color Palette

```
PRIMARY BACKGROUNDS
├─ bg-primary:      #0D0F14    (Dark charcoal - main background)
├─ bg-surface:      #151820    (Cards, panels, sidebar)
└─ bg-elevated:     #1C2030    (Modals, dropdowns, hover states)

ACCENT COLORS
├─ accent-primary:  #00E5FF    (Electric cyan - primary actions)
├─ accent-success:  #00E676    (Green - online, healthy, profit)
├─ accent-warning:  #FFB300    (Amber - warnings, pending)
├─ accent-danger:   #FF1744    (Red - errors, offline, loss)
├─ accent-purple:   #A855F7    (Purple - AI/ML features)
└─ accent-pink:     #EC4899    (Pink - Instagram/social)

TEXT COLORS
├─ text-primary:    #FFFFFF    (Headings, important text)
├─ text-secondary:  #94A3B8    (Body text, labels)
├─ text-muted:      #64748B    (Metadata, timestamps)
└─ text-mono:       #E2E8F0    (Code, values, data)

BORDERS
├─ border-subtle:   #1E293B    (Light borders, dividers)
├─ border-default:  #334155    (Standard borders)
└─ border-strong:   #475569    (Active states, focus)

SHADOWS
├─ shadow-sm:       0 1px 2px rgba(0,0,0,0.3)
├─ shadow-md:       0 4px 12px rgba(0,0,0,0.4)
├─ shadow-lg:       0 8px 24px rgba(0,0,0,0.5)
└─ shadow-glow:     0 0 20px rgba(0,229,255,0.3)
```

### Typography Scale

```
SPACE GROTESK (Display - KPIs, Headings)
├─ Display XL:  48px / 700 weight / -0.03em tracking / 1.1 line-height
├─ Display LG:  36px / 700 weight / -0.02em tracking / 1.2 line-height
├─ Display MD:  24px / 600 weight / -0.02em tracking / 1.2 line-height
└─ Display SM:  18px / 600 weight / -0.01em tracking / 1.3 line-height

INTER (Body - UI Text, Labels)
├─ Body LG:     15px / 400 weight / normal tracking / 1.5 line-height
├─ Body MD:     14px / 400 weight / normal tracking / 1.5 line-height
├─ Body SM:     13px / 400 weight / normal tracking / 1.4 line-height
├─ Label:       11px / 600 weight / +0.05em tracking / uppercase
└─ Caption:     10px / 500 weight / +0.03em tracking / 1.4 line-height

IBM PLEX MONO (Data - Values, Timestamps, Code)
├─ Mono LG:     16px / 500 weight / normal tracking
├─ Mono MD:     14px / 400 weight / normal tracking
├─ Mono SM:     13px / 400 weight / normal tracking
└─ Mono XS:     11px / 400 weight / normal tracking
```

### Spacing Scale (8px Grid)

```
--space-1:   4px    (Micro spacing, icon gaps)
--space-2:   8px    (Tight padding, small gaps)
--space-3:   12px   (Card padding minimum)
--space-4:   16px   (Standard padding)
--space-5:   20px   (Comfortable padding)
--space-6:   24px   (Section spacing)
--space-8:   32px   (Large gaps)
--space-10:  40px   (Major sections)
--space-12:  48px   (Page margins)
--space-16:  64px   (Hero sections)
```

### Border Radius

```
--radius-sm:   4px   (Small buttons, badges)
--radius-md:   8px   (Cards, inputs, buttons)
--radius-lg:   12px  (Large cards, modals)
--radius-xl:   16px  (Hero cards)
--radius-full: 9999px (Pills, circular badges)
```

---

## 📐 Component Specifications

### 1. Sidebar Navigation

```
Width: 260px (expanded), 64px (collapsed)
Height: 100vh (fixed)
Background: var(--bg-surface) #151820
Border-right: 1px solid var(--border-subtle) #1E293B

Logo Section:
- Height: 64px
- Padding: 16px
- Border-bottom: 1px solid var(--border-subtle)
- Logo icon: 28×28px, rounded corners (8px)
- Logo background: var(--accent-primary) #00E5FF
- Text: Space Grotesk 16px/700

Navigation Items:
- Height: 40px per item
- Padding: 12px horizontal
- Gap: 12px between icon and text
- Icon: 16×16px, 1.5px stroke
- Text: Inter 14px/500
- Border-radius: 8px
- Active state: Background rgba(0,229,255,0.1), Text var(--accent-primary)
- Hover state: Background rgba(255,255,255,0.05)

Footer Status:
- Padding: 16px
- Border-top: 1px solid var(--border-subtle)
- Status pill: 24px height, radius-full
- Status dot: 8×8px circle, animated pulse
```

### 2. Top Navigation Bar

```
Height: 48px (fixed)
Background: var(--bg-surface) with 80% opacity
Backdrop-filter: blur(12px)
Border-bottom: 1px solid var(--border-subtle)
Left margin: 260px (sidebar width)

Breadcrumb Section:
- Padding-left: 24px
- Text: Inter 14px/500
- Separator: "/" color var(--border-strong)

Search Bar:
- Width: max 384px
- Height: 32px
- Background: var(--bg-elevated)
- Border: 1px solid var(--border-subtle)
- Border-radius: 8px
- Padding: 8px 12px
- Icon: 16×16px left
- Placeholder: var(--text-muted)
- Focus border: var(--accent-primary)
- Kbd badge: 18×22px, IBM Plex Mono 10px

Status Strip:
- Service indicators: 8×8px circles
- Gap: 8px between services
- Online: var(--accent-success)
- Warning: var(--accent-warning)
- Offline: var(--accent-danger)

Action Buttons:
- Size: 32×32px
- Icon: 16×16px
- Border-radius: 8px
- Hover: Background var(--bg-elevated)
```

### 3. KPI Card

```
Min-width: 180px
Padding: 16px
Background: var(--bg-surface)
Border: 1px solid var(--border-subtle)
Border-radius: 12px
Gap: 12px vertical flex

Label:
- Font: Inter 11px/600
- Color: var(--text-muted)
- Transform: uppercase
- Letter-spacing: 0.05em

Value:
- Font: Space Grotesk 24px/700
- Color: var(--text-primary)

Change Indicator:
- Font: Inter 12px/500
- Positive: var(--accent-success)
- Negative: var(--accent-danger)
- Arrow symbols: ↑ ↓

Icon Container:
- Size: 32×32px
- Padding: 8px
- Border-radius: 8px
- Background: rgba(accent, 0.1)
- Icon: 20×20px, 1.5px stroke
- Color: Matching accent

Sparkline (optional):
- Height: 32px
- Width: 100%
- Stroke: 2px var(--accent-primary)
- Fill: Gradient to transparent
```

### 4. Data Table (Blotter Style)

```
Font-size: 13px
Border-collapse: separate
Border-spacing: 0

Header Row:
- Background: var(--bg-elevated)
- Height: 40px
- Padding: 12px 16px
- Font: Inter 11px/600 uppercase
- Color: var(--text-muted)
- Letter-spacing: 0.05em
- Border-bottom: 1px solid var(--border-subtle)

Body Rows:
- Height: 48px (default), 40px (compact)
- Padding: 8px 16px
- Border-bottom: 1px solid var(--border-subtle)
- Hover: Background rgba(255,255,255,0.02)
- First column: Font-weight 500, color var(--text-primary)

Numeric Columns:
- Font: IBM Plex Mono 13px
- Text-align: right
- Color: var(--text-mono)

Status Column:
- Badge: 24px height, radius-full
- Padding: 4px 10px
- Font: Inter 11px/600 uppercase
```

### 5. Status Badge

```
Height: 24px (md), 28px (lg), 20px (sm)
Padding: 4px 10px (md)
Border-radius: 9999px
Font: Inter 10px/600 uppercase
Letter-spacing: 0.03em
Gap: 4px

Online State:
- Background: rgba(0,230,118,0.1)
- Border: 1px solid rgba(0,230,118,0.2)
- Color: var(--accent-success) #00E676
- Dot: 6×6px circle, same color, animated pulse

Warning State:
- Background: rgba(255,179,0,0.1)
- Border: 1px solid rgba(255,179,0,0.2)
- Color: var(--accent-warning) #FFB300

Offline State:
- Background: rgba(255,23,68,0.1)
- Border: 1px solid rgba(255,23,68,0.2)
- Color: var(--accent-danger) #FF1744
```

### 6. Buttons

```
Height: 32px (md), 36px (lg), 28px (sm)
Padding: 8px 16px (md)
Border-radius: 8px
Font: Inter 13px/500
Gap: 8px
Transition: all 0.2s ease

Primary:
- Background: var(--accent-primary) #00E5FF
- Color: var(--bg-primary) #0D0F14
- Hover: Background #00ccee
- Hover shadow: 0 0 15px rgba(0,229,255,0.3)

Secondary:
- Background: var(--bg-elevated) #1C2030
- Color: var(--text-primary)
- Border: 1px solid var(--border-default)
- Hover: Background var(--border-default)

Ghost:
- Background: transparent
- Color: var(--text-secondary)
- Hover: Background rgba(255,255,255,0.05)
- Hover color: var(--text-primary)

Danger:
- Background: var(--accent-danger)
- Color: white
- Hover: Background #ff3b4a
```

### 7. Input Fields

```
Height: 32px (md), 36px (lg)
Padding: 8px 12px
Background: var(--bg-elevated) #1C2030
Border: 1px solid var(--border-subtle) #1E293B
Border-radius: 8px
Font: Inter 13px/400
Color: var(--text-primary)

Placeholder: var(--text-muted) #64748B

Focus State:
- Border: 1px solid var(--accent-primary)
- Outline: none
- Box-shadow: 0 0 0 2px rgba(0,229,255,0.1)
```

### 8. Chart Containers

```
Standard: 280px height
Small: 180px height
Large: 360px height
Background: var(--bg-surface)
Border: 1px solid var(--border-subtle)
Border-radius: 12px
Padding: 20px

Chart Colors:
- Primary line: var(--accent-primary) #00E5FF, 2px stroke
- Success line: var(--accent-success) #00E676
- Warning line: var(--accent-warning) #FFB300
- Danger line: var(--accent-danger) #FF1744
- Grid lines: var(--border-subtle) #1E293B, 1px dashed
- Tooltip bg: var(--bg-elevated)
- Tooltip border: var(--border-default)
```

---

## 📱 Screen Layouts

### Screen 1: Overview Dashboard

```
DESKTOP LAYOUT (1920×1080)
┌──────────────────────────────────────────────────────────────┐
│ SIDEBAR (260px)           MAIN CONTENT AREA (1660px)         │
│ ┌────────────────────┐    ┌────────────────────────────────┐ │
│ │ Logo               │    │ TOP NAV (48px)                 │ │
│ │                    │    │ Search...        [🔔][⚙]       │ │
│ │ [Dashboard] ●      │    └────────────────────────────────┘ │
│ │ [Trading]          │                                       │
│ │ [Airbnb]           │    ┌────────────────────────────────┐ │
│ │ [Instagram]        │    │ KPI GRID (4 columns)           │ │
│ │ [Agents]           │    │ ┌────┐ ┌────┐ ┌────┐ ┌────┐  │ │
│ │ [API Services]     │    │ │KPI │ │KPI │ │KPI │ │KPI │  │ │
│ │                    │    │ └────┘ └────┘ └────┘ └────┘  │ │
│ │ ─────────────────  │    │ ┌────┐ ┌────┐ ┌────┐ ┌────┐  │ │
│ │                    │    │ │KPI │ │KPI │ │KPI │ │KPI │  │ │
│ │ All systems        │    │ └────┘ └────┘ └────┘ └────┘  │ │
│ │ operational ●      │    └────────────────────────────────┘ │
│ │ Gateway • 3 agents │                                       │
│ └────────────────────┘    ┌────────────────────────────────┐ │
│                           │ CHARTS ROW (2 columns)         │ │
│                           │ ┌──────────────┐ ┌──────────┐ │ │
│                           │ │ Capital      │ │ System   │ │ │
│                           │ │ Growth Chart │ │ Health   │ │ │
│                           │ │ (280px h)    │ │ List     │ │ │
│                           │ └──────────────┘ └──────────┘ │ │
│                           └────────────────────────────────┘ │
│                                                               │
│                           ┌────────────────────────────────┐ │
│                           │ RECENT TRADES TABLE            │ │
│                           │ Time | Type | Strike | P&L |   │ │
│                           │ ────────────────────────────── │ │
│                           │ 10:30| CALL| 23150 | +₹866 |   │ │
│                           └────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘

MOBILE LAYOUT (375×812)
┌─────────────────────────┐
│ TOP NAV (48px)          │
│ ☰ Dashboard      [🔔]  │
├─────────────────────────┤
│ KPI GRID (2 columns)    │
│ ┌──────┐ ┌──────┐      │
│ │ KPI  │ │ KPI  │      │
│ └──────┘ └──────┘      │
│ ┌──────┐ ┌──────┐      │
│ │ KPI  │ │ KPI  │      │
│ └──────┘ └──────┘      │
├─────────────────────────┤
│ CHART (full width)      │
│ ┌─────────────────────┐ │
│ │ Capital Growth      │ │
│ └─────────────────────┘ │
├─────────────────────────┤
│ TABLE (scrollable)      │
│ Time | Type | P&L |    │
└─────────────────────────┘
```

### Screen 2: Trading Terminal

```
DESKTOP LAYOUT (1920×1080)
┌──────────────────────────────────────────────────────────────┐
│ SIDEBAR                 MAIN CONTENT                         │
│                         ┌──────────────────────────────────┐ │
│                         │ TOP BAR                          │ │
│                         │ NIFTY 23,450 (+1.2%)  BTC $67,890│ │
│                         └──────────────────────────────────┘ │
│                                                               │
│ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ │
│ │ LIVE POSITIONS  │ │ PRICE CHART     │ │ HANSAL BOT      │ │
│ │ (Blotter Table) │ │ (Candlestick)   │ │ CONTROLS        │ │
│ │                 │ │                 │ │                 │ │
│ │ Symbol|Qty|P&L  │ │                 │ │ [Start] [Stop]  │ │
│ │ ─────────────── │ │                 │ │                 │ │
│ │ NIFTY|350|+₹866 │ │                 │ │ Capital: ₹31K   │ │
│ │ BTC|2|-₹234     │ │                 │ │ In Position: Yes│ │
│ │                 │ │                 │ │ Trades: 3 today │ │
│ └─────────────────┘ └─────────────────┘ └─────────────────┘ │
│                                                               │
│ ┌───────────────────────────────────────────────────────────┐│
│ │ SIGNAL HISTORY                                            ││
│ │ Time | Type | Strike | Entry→Exit | Qty | P&L | Reason   ││
│ │ ───────────────────────────────────────────────────────── ││
│ │ 10:30| CALL| 23150  | ₹51→₹64    | 350 | +₹866| TARGET   ││
│ └───────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────┘
```

### Screen 3: Agents Fleet

```
DESKTOP LAYOUT (1920×1080)
┌──────────────────────────────────────────────────────────────┐
│ SIDEBAR                 MAIN CONTENT                         │
│ ┌────────────────────┐  ┌────────────────────────────────┐  │
│ │ AGENT LIST         │  │ KANBAN BOARD                   │  │
│ │                    │  │                                │  │
│ │ ● Hansal           │  │ ┌────┐ ┌────┐ ┌────┐ ┌────┐  │  │
│ │   Trading Analyst  │  │ │Todo│ │Doing│ │Review│ │Done│ │  │
│ │   CPU: 12% ●       │  │ ├────┤ ├────┤ ├────┤ ├────┤  │  │
│ │                    │  │ │Task│ │Task│ │Task│ │Task│  │  │
│ │ ○ Khaleesi         │  │ │ 1  │ │ 2  │ │ 3  │ │ 4  │  │  │
│ │   UI Designer      │  │ └────┘ └────┘ └────┘ └────┘  │  │
│ │   CPU: 8%          │  │                                │  │
│ │                    │  └────────────────────────────────┘  │
│ │ ○ Nano             │                                      │
│ │   Personal Asst    │  ┌────────────────────────────────┐  │
│ │   CPU: 2%          │  │ AGENT CHAT CONSOLE             │  │
│ │                    │  │                                │  │
│ │ ○ Rudra            │  │ Hansal: Monitoring NIFTY...    │  │
│ │   Security         │  │                                │  │
│ │   CPU: 5%          │  │ > What's the next signal?      │  │
│ │                    │  │                                │  │
│ │ ○ Elena            │  │ Hansal: Waiting for RSI < 30   │  │
│ │   Social Media     │  │                                │  │
│ │   Not deployed     │  │ [Type message...]      [Send]  │  │
│ └────────────────────┘  └────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### Screen 4: API Services Observatory

```
DESKTOP LAYOUT (1920×1080)
┌──────────────────────────────────────────────────────────────┐
│ SIDEBAR                 MAIN CONTENT                         │
│                         ┌────────────────────────────────┐  │
│                         │ SERVICE HEALTH STRIP           │  │
│                         │ ●Gateway ●Ollama ○Pinokio      │  │
│                         └────────────────────────────────┘  │
│                                                               │
│ ┌─────────────────┐ ┌─────────────────────────────────────┐ │
│ │ API INVENTORY   │ │ DELTA EXCHANGE DETAIL               │ │
│ │                 │ │                                     │ │
│ │ Search APIs...  │ │ Status: ● Online                    │ │
│ │                 │ │ Purpose: BTCUSD trading             │ │
│ │ ● Delta         │ │                                     │ │
│ │ ● Dhan          │ │ ┌──────────────────┐ ┌──────────┐  │ │
│ │ ● Yahoo         │ │ │ Response Time    │ │ Rate     │  │ │
│ │ ● Alpha Vantage │ │ │ Graph (24h)      │ │ Limit    │  │ │
│ │ ● Groq          │ │ │                  │ │ Gauge    │  │ │
│ │ ○ ElevenLabs    │ │ │                  │ │          │  │ │
│ │ ○ Instagram     │ │ └──────────────────┘ └──────────┘  │ │
│ │ ○ Meta Graph    │ │                                     │ │
│ │ ● OpenClaw      │ │ Recent Calls:                       │ │
│ │ ○ Pinokio       │ │ 14:30 ✓ 145ms                       │ │
│ │ ● Ollama        │ │ 14:28 ✓ 132ms                       │ │
│ │                 │ │ 14:25 ✗ Timeout                     │ │
│ └─────────────────┘ └─────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

---

## 🎯 Implementation Checklist

### Phase 1: Foundation ✅
- [x] Color palette defined
- [x] Typography scale specified
- [x] Spacing system (8px grid)
- [x] Component specs complete

### Phase 2: Components to Build
- [ ] Card component (3 variants)
- [ ] KPI card with sparkline
- [ ] Status badge (3 states)
- [ ] Data table (blotter style)
- [ ] Buttons (4 variants)
- [ ] Input fields
- [ ] Chart containers
- [ ] Sidebar (collapsible)
- [ ] Top nav (48px)
- [ ] Command palette (Cmd+K)

### Phase 3: Pages to Implement
- [ ] Overview dashboard
- [ ] Trading terminal
- [ ] Agents fleet
- [ ] API observatory
- [ ] Instagram analytics
- [ ] Airbnb performance

### Phase 4: Real-time Features
- [ ] WebSocket client
- [ ] React Query setup
- [ ] Toast notifications
- [ ] Event feed
- [ ] Auto-refresh logic

---

## 📝 Notes for Implementation

**Critical Details:**
1. **Information Density:** Tables should be compact (40-48px row height), not spacious
2. **Color Usage:** Electric cyan ONLY for primary actions, not everywhere
3. **Typography:** Use Space Grotesk exclusively for KPIs and major headings
4. **Spacing:** Stick to 8px grid religiously - no random pixel values
5. **Borders:** Subtle (#1E293B) for structure, not heavy dividers
6. **Hover States:** Always subtle (rgba overlays), never dramatic transforms
7. **Animations:** 200ms ease transitions, nothing flashy
8. **Mono Font:** All numeric data, timestamps, code in IBM Plex Mono

**Accessibility:**
- Minimum contrast ratio: 4.5:1 for body text
- Focus states: 2px outline with accent color
- Keyboard navigation: All interactive elements reachable

**Performance:**
- Virtual scrolling for tables >50 rows
- Lazy load chart libraries
- Debounce search inputs (300ms)
- Throttle window resize handlers

---

**Ready for implementation upon approval.** Every measurement, color, and interaction is specified above. No guesswork needed.

*Khaleesi — Design Lead*
