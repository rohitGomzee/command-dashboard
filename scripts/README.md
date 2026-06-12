# AI Dashboard Generation Scripts

## 🎨 Generate Dashboard with v0 AI

This script uses v0.dev's Platform API to generate a professional trading dashboard using AI.

### Prerequisites

1. **Get v0 API Key:**
   - Go to https://v0.app/chat/settings/keys
   - Sign in with GitHub
   - Click "Create New API Key"
   - Copy the key (starts with `v0_...`)

2. **Set API Key:**
   
   **Option A - Temporary (current session only):**
   ```powershell
   $env:V0_API_KEY="v0_your_actual_key_here"
   ```

   **Option B - Permanent (create .env file):**
   ```bash
   # Create unified-dashboard/.env file with:
   V0_API_KEY=v0_your_actual_key_here
   ```

### Usage

```powershell
# From unified-dashboard folder
npx tsx scripts/generate-dashboard-with-v0.ts
```

### What It Does

1. Sends a detailed prompt to v0 AI describing your dashboard requirements
2. Waits for v0 to generate the complete React/Tailwind code
3. Saves the generated files to your project
4. Dev server auto-reloads with the new design

### Expected Output

The script will generate:
- `app/page.tsx` - Main dashboard page with KPIs, charts, tables
- Potentially additional components if needed

### Troubleshooting

**"V0_API_KEY not found"**
- Make sure you set the environment variable before running
- Or create `.env` file with your key

**"Authentication failed (401)"**
- Your API key is incorrect or expired
- Get a new key from v0 settings

**"Rate limit exceeded (429)"**
- You've used all your monthly credits
- Free tier: $5 included credits (~35-50 generations)
- Upgrade at: https://v0.app/pricing

**"Generation timed out"**
- v0 servers might be busy
- Wait 5 minutes and try again
- Check v0 status at: https://status.vercel.com

---

## 💡 Tips for Best Results

1. **Be specific in your prompt** - The script already includes detailed requirements, but you can customize it

2. **Iterate if needed** - If the first generation isn't perfect:
   - Run the script again with modified requirements
   - Or manually refine the generated code

3. **Check the demo URL** - The script output includes a demo URL where you can preview before downloading

4. **Use follow-up messages** - You can continue refining by sending follow-up prompts to v0 directly

---

## 📊 Pricing

- **Free Tier:** $5 credits/month (~35-50 dashboard generations)
- **Pro Tier:** $30/month ($30 credits, more features)
- **Team Tier:** Custom pricing

See full pricing: https://v0.app/pricing
