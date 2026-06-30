import { NextResponse } from 'next/server';

const INDSTOCKS_CONFIG = {
  baseUrl: 'https://api.indstocks.com',
  accessToken: process.env.INDSTOCKS_ACCESS_TOKEN || '',
};

export async function GET() {
  try {
    const headers = {
      'Authorization': INDSTOCKS_CONFIG.accessToken,
    };

    // Fetch instruments CSV or JSON to find NIFTY/BANKNIFTY tokens
    const instrumentsRes = await fetch(
      `${INDSTOCKS_CONFIG.baseUrl}/market/instruments`,
      { headers }
    );

    if (instrumentsRes?.ok) {
      const data = await instrumentsRes.text();
      return NextResponse.json({
        status: 'success',
        message: 'Instruments fetched',
        sample: data.substring(0, 2000),
        length: data.length,
      });
    } else {
      const errorText = await instrumentsRes.text();
      return NextResponse.json({
        status: 'error',
        code: instrumentsRes.status,
        message: errorText,
      }, { status: instrumentsRes.status });
    }
  } catch (error) {
    return NextResponse.json({
      status: 'error',
      message: String(error),
    }, { status: 500 });
  }
}
