import { NextResponse } from 'next/server';

export async function GET() {
  const indstocksToken = process.env.INDSTOCKS_ACCESS_TOKEN || 'NOT_SET';
  
  return NextResponse.json({
    timestamp: new Date().toISOString(),
    environment: {
      indstocks_token_set: !!process.env.INDSTOCKS_ACCESS_TOKEN,
      indstocks_token_preview: indstocksToken.substring(0, 20) + '...',
    },
    api_status: {
      indmoney_endpoint: 'http://localhost:3001/api/market/indmoney?type=indices',
      delta_endpoint: 'http://localhost:3001/api/market/delta',
      signals_endpoint: 'http://localhost:3001/api/trading/signals',
    },
    instructions: {
      step1: 'Login to https://indstocks.com',
      step2: 'Go to API section → Get Started with INDstocks APIs',
      step3: 'Copy your Access Token',
      step4: 'Paste in .env.local as INDSTOCKS_ACCESS_TOKEN',
      step5: 'Restart dev server: Ctrl+C, then npm run dev',
    }
  });
}
