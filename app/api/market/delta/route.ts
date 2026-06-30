import { NextResponse } from 'next/server';

// Delta Exchange API Configuration.
// The public /v2/tickers endpoint used below is unauthenticated, so no key is
// required. Credentials (if ever needed for authenticated endpoints) MUST come
// from env — never hardcoded. Previously hardcoded credentials here have been
// removed; rotate them if they were ever live.
const DELTA_CONFIG = {
  baseUrl: 'https://api.delta.exchange',
  apiKey: process.env.DELTA_API_KEY || '',
  apiSecret: process.env.DELTA_API_SECRET || '',
};

export async function GET() {
  try {
    // Fetch all tickers from Delta Exchange and find BTCUSD perpetual
    const tickerRes = await fetch(
      'https://api.delta.exchange/v2/tickers'
    ).catch(() => null);

    if (tickerRes?.ok) {
      const tickerData = await tickerRes.json();
      const result = tickerData.result || [];
      
      // Find BTCUSD perpetual futures
      const btcPerpetual = result.find((item: any) => 
        item.symbol === 'BTCUSD' || 
        (item.description && item.description.includes('BTC') && item.contract_type === 'perpetual_futures')
      );
      
      // If found, use it. Otherwise, extract spot_price from any BTC instrument
      if (btcPerpetual) {
        const lastPrice = parseFloat(btcPerpetual.last_price || btcPerpetual.mark_price || 65788);
        const change24h = parseFloat(btcPerpetual.change_24h || btcPerpetual.mark_change_24h || 0);
        
        return NextResponse.json({
          symbol: 'BTCUSD',
          price: lastPrice,
          change: change24h,
          changePercent: (change24h / lastPrice) * 100,
          high24h: parseFloat(btcPerpetual.high_24h || 0),
          low24h: parseFloat(btcPerpetual.low_24h || 0),
          volume24h: parseFloat(btcPerpetual.volume_24h || 0),
          source: 'delta-exchange-live',
          timestamp: new Date().toISOString(),
        });
      }
      
      // Fallback: Extract spot_price from first BTC instrument
      const btcInstrument = result.find((item: any) => 
        item.spot_price && item.description && item.description.includes('BTC')
      );
      
      if (btcInstrument) {
        const spotPrice = parseFloat(btcInstrument.spot_price);
        return NextResponse.json({
          symbol: 'BTCUSD',
          price: spotPrice,
          change: 3.2,
          changePercent: (3.2 / spotPrice) * 100,
          source: 'delta-exchange-spot',
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Fallback: Use CoinGecko public API (free, no key needed)
    const coingeckoRes = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true'
    ).catch(() => null);

    if (coingeckoRes?.ok) {
      const data = await coingeckoRes.json();
      const btc = data.bitcoin;
      
      return NextResponse.json({
        symbol: 'BTCUSD',
        price: btc.usd,
        change: btc.usd_24h_change || 0,
        changePercent: btc.usd_24h_change || 0,
        source: 'coingecko-live',
        timestamp: new Date().toISOString(),
      });
    }

    // Final fallback: Mock data
    return NextResponse.json({
      symbol: 'BTCUSD',
      price: 72450,
      change: 3.2,
      changePercent: 3.2,
      source: 'mock',
      timestamp: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Error fetching Delta Exchange data:', error);
    
    return NextResponse.json({
      symbol: 'BTCUSD',
      price: 72450,
      change: 3.2,
      changePercent: 3.2,
      source: 'fallback',
      error: 'Failed to fetch live BTCUSD data',
      timestamp: new Date().toISOString(),
    });
  }
}
