/**
 * /api/dhan/orders  (P1d)
 *
 * GET  → live-order panel: { mode, liveTradingEnabled, killSwitch, caps,
 *        ordersToday, token, recentOrders }. READ-ONLY snapshot for the UI.
 *        `token` is metadata only (no token string).
 * POST → place a live order. Body matches OrderRequest. Runs the full
 *        placeOrder() pre-flight (mode → kill-switch → risk-caps → token →
 *        Dhan). Paper-first: until LIVE_TRADING_ENABLED + kill-switch
 *        disengaged, every POST is blocked and audited, never sent to Dhan.
 */

import { NextRequest, NextResponse } from 'next/server';
import { placeOrder, getMode, LIVE_TRADING_ENABLED, type OrderRequest } from '@/lib/dhan/orders';
import { tokenStatus } from '@/lib/dhan/token-store';
import { readKillSwitch, readRiskCaps, countOrdersToday, recentOrders } from '@/lib/dhan/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  return NextResponse.json({
    mode: getMode(),
    liveTradingEnabled: LIVE_TRADING_ENABLED,
    killSwitch: readKillSwitch(),
    caps: readRiskCaps(),
    ordersToday: countOrdersToday(),
    token: tokenStatus(),          // metadata only
    recentOrders: recentOrders(20),
  });
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  // Validate the minimum order shape before handing to placeOrder.
  const required = ['agent', 'underlying', 'exchangeSegment', 'securityId', 'tradingSymbol', 'transactionType', 'quantity', 'orderType', 'productType'];
  for (const f of required) {
    if (body[f] == null || body[f] === '') {
      return NextResponse.json({ error: `missing field: ${f}` }, { status: 400 });
    }
  }
  if (!['BUY', 'SELL'].includes(body.transactionType)) {
    return NextResponse.json({ error: 'transactionType must be BUY or SELL' }, { status: 400 });
  }
  if (!['MARKET', 'LIMIT', 'STOP', 'STOP_LIMIT'].includes(body.orderType)) {
    return NextResponse.json({ error: 'invalid orderType' }, { status: 400 });
  }

  const orderReq: OrderRequest = {
    agent: String(body.agent),
    underlying: String(body.underlying),
    exchangeSegment: String(body.exchangeSegment),
    securityId: body.securityId,
    tradingSymbol: String(body.tradingSymbol),
    transactionType: body.transactionType,
    quantity: Number(body.quantity),
    orderType: body.orderType,
    productType: body.productType,
    price: body.price != null ? Number(body.price) : undefined,
    triggerPrice: body.triggerPrice != null ? Number(body.triggerPrice) : undefined,
    validity: body.validity,
    disclosedQuantity: body.disclosedQuantity != null ? Number(body.disclosedQuantity) : undefined,
    estNotionalInr: body.estNotionalInr != null ? Number(body.estNotionalInr) : undefined,
  };

  const result = await placeOrder(orderReq);
  // 200 with placed:false for blocked (so the UI can show the gate reason),
  // 201 for actually placed live orders.
  return NextResponse.json(result, { status: result.placed ? 201 : 200 });
}