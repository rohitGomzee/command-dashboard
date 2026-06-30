/** /api/agency/services — GET the service catalog (T1/T2/T3/CARE/GBP/WSHOP). */
import { NextResponse } from 'next/server';
import { readServices } from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ services: readServices() });
}