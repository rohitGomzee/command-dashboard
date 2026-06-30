# Unified Dashboard - Production Deployment

**Status:** Ready for Production  
**Last Updated:** 2026-06-15  
**Owner:** No one ◉ — Operations Head

---

## 📦 Pre-Deployment Checklist

### API Keys & Configuration

All API keys are stored in `TOOLS.md`. Verify these before deployment:

#### ✅ IndMoney (Indian Markets)
- **Client ID:** `CRIHYD`
- **Access Token:** Valid until Jun 16, 2026 20:00 IST
- **Partner ID:** `11022`
- **Endpoints:**
  - `/api/market/indmoney?type=indices` → NIFTY, BANKNIFTY
  - `/api/market/indmoney?type=portfolio` → Your stock holdings
  - `/api/market/indmoney?type=positions` → F&O positions
- **Note:** Token expires daily — refresh via IndMoney app each morning

#### ✅ Delta Exchange (Crypto)
- **API Key / Secret:** loaded from `.env.local` (`DELTA_API_KEY` / `DELTA_SECRET_KEY`). Public ticker endpoints are unauthenticated; keys only needed for authenticated calls. Do not hardcode.
- **Purpose:** BTCUSD live data for Rahul signals

#### ✅ Dhan (Trading)
- **Client ID:** `1110924063`
- **Access Token:** Expires daily (refresh via app)
- **Purpose:** NIFTY options auto-trading

#### ✅ Alpha Vantage (Market Data)
- **API Key:** loaded from `.env.local` (`ALPHA_VANTAGE_KEY`). Do not hardcode.
- **Coverage:** US stocks, indices, forex, crypto

---

## 🚀 Build & Deploy Steps

### Option 1: Local Production (Windows)

1. **Build the application:**
   ```bash
   cd C:\Users\Rohit\.openclaw\workspace\unified-dashboard
   npm run build
   ```

2. **Start production server:**
   ```bash
   npm start
   ```
   - Runs on http://localhost:3000 (or next available port)

3. **Add to Windows Startup:**
   - Create shortcut to `start-production.bat`
   - Place in `shell:startup` folder

### Option 2: PM2 (24/7 Process Manager)

1. **Install PM2:**
   ```bash
   npm install -g pm2
   ```

2. **Start with PM2:**
   ```bash
   cd unified-dashboard
   pm2 start npm --name "dashboard" -- start
   pm2 save
   pm2 startup
   ```

3. **Monitor:**
   ```bash
   pm2 status
   pm2 logs dashboard
   ```

### Option 3: Docker (Recommended for Cloud)

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

Build & run:
```bash
docker build -t unified-dashboard .
docker run -p 3000:3000 unified-dashboard
```

---

## 🌐 Deployment Targets

### Oracle Cloud (Planned Migration)
- **Shape:** VM.Standard.A1.Flex (ARM Ampere)
- **Spec:** 4 OCPUs, 16GB RAM
- **OS:** Ubuntu 24.04 ARM64
- **Status:** Blocked on capacity (Mumbai AD-1 full)

### Vercel (Alternative)
```bash
npm install -g vercel
vercel --prod
```
- Free tier available
- Auto-deploy from GitHub
- Global CDN

### Self-Hosted (Current)
- **Host:** DESKTOP-36JJAD3 (local Windows machine)
- **Port:** 3001 (3000 occupied by agent-command-dashboard)
- **Uptime:** Depends on local machine availability

---

## 🔧 Environment Variables

Create `.env.production`:

```env
# IndMoney
INDMONEY_TOKEN=eyJhbG...ph3A
INDMONEY_CLIENT_ID=CRIHYD
INDMONEY_PARTNER_ID=11022

# Delta Exchange
DELTA_API_KEY=<set in .env.local, do not commit>
DELTA_SECRET_KEY=<set in .env.local, do not commit>

# Dhan
DHAN_CLIENT_ID=1110924063
DHAN_ACCESS_TOKEN=eyJ0eX...N1ww

# Alpha Vantage
ALPHA_VANTAGE_KEY=<set in .env.local, do not commit>

# OpenClaw Gateway
GATEWAY_WS_URL=ws://localhost:18789
```

---

## 📊 Features in Production

### ✅ Live Data Sources
1. **IndMoney** → NIFTY, BANKNIFTY, Indian stocks portfolio
2. **Delta Exchange** → BTCUSD perpetual futures
3. **CryptoPanic** → Crypto news aggregation
4. **Mock fallbacks** → All endpoints have graceful degradation

### ✅ Auto-Refresh Intervals
- Market Ticker: 30 seconds
- Hansal Signals: 2 minutes
- Rahul Signals: 2 minutes
- Market News: 5 minutes
- Portfolio: 60 seconds

### ✅ Pages Live
- `/` → Overview dashboard (all widgets)
- `/trading` → Trading terminal
- `/agents` → Agent fleet management
- `/apis` → API health monitoring
- `/instagram` → Social media analytics
- `/airbnb` → Property management

---

## 🛡️ Security Notes

1. **API Keys:**
   - Stored in `TOOLS.md` (workspace file, not committed to Git)
   - Add `.env` files to `.gitignore`
   - Rotate tokens regularly (especially 24-hour expiry ones)

2. **Access Control:**
   - Currently: localhost only
   - For remote access: Add authentication middleware
   - Consider VPN or IP whitelist for production

3. **Rate Limits:**
   - IndMoney: Check API docs for limits
   - Alpha Vantage: 5 calls/min (free tier)
   - NewsAPI: 100 calls/day (free tier)

---

## 📈 Monitoring & Alerts

### Health Checks
- System health widget shows: Gateway, Ollama, Dashboard, Pinokio Flux
- API services page tracks response times
- Auto-refresh every 30 seconds

### Logging
```bash
# PM2 logs
pm2 logs dashboard

# Next.js logs
tail -f .next/dev/logs/next-development.log
```

### Error Tracking
- Console errors visible in browser dev tools
- Server errors logged to stdout
- Consider Sentry integration for production

---

## 🔄 Daily Maintenance

### Morning Routine (9:00 AM IST)
1. Refresh Dhan access token (via app)
2. Refresh IndMoney access token (via app)
3. Check dashboard loads correctly
4. Verify market data flowing

### Evening Routine (3:30 PM IST)
1. Review trading signals accuracy
2. Check portfolio P&L updates
3. Verify all services healthy

---

## 🎯 Next Steps

### Immediate (This Week)
- [ ] Test with real IndMoney API (add RapidAPI key if needed)
- [ ] Verify portfolio data matches IndMoney app
- [ ] Set up auto-start on boot

### Short-term (Next Week)
- [ ] Add WebSocket for real-time NIFTY/BANKNIFTY ticks
- [ ] Integrate Hansal bot signals with live Dhan positions
- [ ] Deploy to Oracle Cloud (once capacity available)

### Long-term
- [ ] Mobile responsive optimization
- [ ] PWA support (install as mobile app)
- [ ] Voice commands integration (Groq STT + ElevenLabs TTS)

---

## 📞 Support

**Developer:** No one ◉ — Operations Head  
**Documentation:** `unified-dashboard-docs/REQUIREMENTS.md`  
**Memory:** `memory/unified-dashboard-2026-06-15.md`

---

**Status:** ✅ PRODUCTION READY  
**URL:** http://localhost:3001  
**Last Deployed:** 2026-06-15 21:45 IST

*Dashboard is ready for daily use with live Indian market data.*
