import { NextResponse } from 'next/server';

// NSE India Direct API (Free, No Authentication Required)
const NSE_BASE_URL = 'https://www.nseindia.com';

// Retry-on-transient: ENOTFOUND, ECONNRESET, ETIMEDOUT, 5xx
function isTransient(err: any): boolean {
  const code = err?.cause?.code || err?.code || '';
  const msg = String(err?.message || err || '');
  return (
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    /ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed/i.test(msg)
  );
}

async function nseFetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 3,
  label = 'NSE',
): Promise<Response> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
      if (r.status >= 500 && attempt < maxRetries) {
        console.warn(`[${label}] ${r.status} — retry ${attempt + 1}/${maxRetries}`);
        await new Promise(r => setTimeout(r, 600 * Math.pow(2, attempt)));
        continue;
      }
      return r;
    } catch (err: any) {
      lastErr = err;
      if (isTransient(err) && attempt < maxRetries) {
        const backoff = 400 * Math.pow(2, attempt);
        console.warn(`[${label}] transient (${err?.cause?.code || err?.code || 'fetch'}) — retry ${attempt + 1}/${maxRetries} after ${backoff}ms`);
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'all';

    const results: any = {
      timestamp: new Date().toISOString(),
      source: 'nse-live',
      token_configured: false,
    };

    // Fetch NIFTY/BANKNIFTY live data from NSE
    if (type === 'all' || type === 'indices') {
      try {
        console.log('[NSE] Fetching live indices data...');
        
        // Use NSE's public API endpoint for all indices
        const response = await nseFetchWithRetry(
          `${NSE_BASE_URL}/api/allIndices`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/javascript, */*',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          },
        );

        console.log('[NSE] Response status:', response.status);

        if (response.ok) {
          const data = await response.json();
          console.log('[NSE] Response type:', typeof data, 'Is Array:', Array.isArray(data));
          
          // NSE returns an object with various properties, need to find the array
          let indicesList: any[] = [];
          
          if (Array.isArray(data)) {
            indicesList = data;
          } else if (data.indices && Array.isArray(data.indices)) {
            indicesList = data.indices;
          } else if (data.data && Array.isArray(data.data)) {
            indicesList = data.data;
          } else if (data.records && Array.isArray(data.records)) {
            indicesList = data.records;
          } else {
            // Try to find any array property in the object
            for (const key of Object.keys(data)) {
              if (Array.isArray(data[key])) {
                indicesList = data[key];
                console.log('[NSE] Found array in key:', key);
                break;
              }
            }
          }
          
          console.log('[NSE] Indices list length:', indicesList.length);
          if (indicesList.length > 0) {
            console.log('[NSE] First few symbols:', indicesList.slice(0, 5).map((i: any) => i.symbol || i.name || i.index));
          }
          
          // Extract NIFTY and BANKNIFTY - try multiple symbol name variations
          const nifty = indicesList.find((item: any) => 
            item.symbol === 'NIFTY 50' || 
            item.symbol === 'NIFTY' || 
            item.index === 'NIFTY 50' ||
            item.name === 'NIFTY 50'
          );
          const banknifty = indicesList.find((item: any) => 
            item.symbol === 'NIFTY BANK' || 
            item.symbol === 'BANKNIFTY' || 
            item.index === 'NIFTY BANK' ||
            item.name === 'NIFTY BANK'
          );

          console.log('[NSE] Found NIFTY:', !!nifty, 'BANKNIFTY:', !!banknifty);

          if (nifty && banknifty) {
            results.indices = [
              {
                symbol: 'NIFTY',
                lastPrice: Number(nifty.last) || Number(nifty.lastPrice) || Number(nifty.value) || Number(nifty.close) || 0,
                change: Number(nifty.change) || 0,
                pChange: Number(nifty.percentChange) || Number(nifty.pChange) || Number(nifty.chgpct) || 0,
                source: 'nse-live'
              },
              {
                symbol: 'BANKNIFTY',
                lastPrice: Number(banknifty.last) || Number(banknifty.lastPrice) || Number(banknifty.value) || Number(banknifty.close) || 0,
                change: Number(banknifty.change) || 0,
                pChange: Number(banknifty.percentChange) || Number(banknifty.pChange) || Number(banknifty.chgpct) || 0,
                source: 'nse-live'
              }
            ];
            results.source = 'nse-live';
            console.log('[NSE] ✅ Success! NIFTY:', results.indices[0].lastPrice, 'BANKNIFTY:', results.indices[1].lastPrice);
          } else {
            console.warn('[NSE] ⚠️ Indices not found in response');
            throw new Error('NIFTY or BANKNIFTY not found in response');
          }
        } else {
          console.error('[NSE] ❌ HTTP error:', response.status);
          throw new Error(`NSE API failed: ${response.status}`);
        }
      } catch (error) {
        console.error('[NSE] ❌ Error fetching indices:', error);
        
        // Fallback to cached data
        results.indices = [
          { symbol: 'NIFTY', lastPrice: 23591.80, change: 354.25, pChange: 1.52, source: 'cached' },
          { symbol: 'BANKNIFTY', lastPrice: 51234.50, change: 1076.30, pChange: 2.15, source: 'cached' },
        ];
        results.source = 'fallback';
        results.error_message = 'Failed to fetch live data from NSE';
      }
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error('[NSE] ❌ Critical error:', error);
    
    return NextResponse.json({
      timestamp: new Date().toISOString(),
      source: 'fallback',
      token_configured: false,
      error: 'Failed to fetch live data',
      indices: [
        { symbol: 'NIFTY', lastPrice: 23591.80, change: 354.25, pChange: 1.52, source: 'cached' },
        { symbol: 'BANKNIFTY', lastPrice: 51234.50, change: 1076.30, pChange: 2.15, source: 'cached' },
      ],
    });
  }
}
