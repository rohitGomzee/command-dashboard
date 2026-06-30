/**
 * Agency CRM data store.
 *
 * Single source of truth for the SMB-agency pipeline: leads, clients,
 * services, payments, and weekend calls. All persisted as JSON under
 * data/agency/ (mirrors data/backtest convention) with atomic writes.
 *
 * Read paths are defensive: a missing or corrupt file yields [] rather
 * than throwing, so the /agency page always renders even on first boot.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data', 'agency');

export type LeadStage = 'new' | 'qualified' | 'contacted' | 'warm';
export type ClientStatus = 'prospect' | 'onboarded' | 'active' | 'churned';
export type ClientHealth = 'green' | 'amber' | 'red';
export type PaymentStatus = 'agreed' | 'invoiced' | 'partial' | 'paid' | 'overdue';
export type CallStatus = 'scheduled' | 'done' | 'missed';
export type CallType = 'discovery' | 'pitch' | 'demo' | 'close';

export interface Lead {
  id: string;
  name: string;
  company: string;
  source: string;
  channel: string;
  score: number; // 0-100, lead-quality score
  stage: LeadStage;
  serviceInterest: string;
  estimatedValue: number;
  notes: string;
  nextAction: string;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  company: string;
  contactEmail: string;
  onboardedAt: string;
  status: ClientStatus;
  servicesTaken: string[];
  totalContractValue: number;
  accountOwner: string;
  health: ClientHealth;
}

export interface Service {
  code: string;
  name: string;
  category: string;
  defaultPrice: number;
  deliveryWeeks: number;
}

export interface Payment {
  id: string;
  clientId: string;
  clientName: string;
  serviceCode: string;
  agreedAmount: number;
  paidAmount: number;
  status: PaymentStatus;
  dueDate: string;
  paidDate?: string;
  method?: string;
  invoiceNo: string;
}

export interface Call {
  id: string;
  title: string;
  type: CallType;
  with: { name: string; company: string };
  scheduledAt: string; // ISO
  status: CallStatus;
  outcome?: string;
  linkedLeadId?: string;
  linkedClientId?: string;
}

const FILES = {
  leads: 'leads.json',
  clients: 'clients.json',
  services: 'services.json',
  payments: 'payments.json',
  calls: 'calls.json',
} as const;

export type StoreKey = keyof typeof FILES;

function ensureDir(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

/**
 * Read a collection. Missing/corrupt file => [] (never throws), so the
 * page renders on first boot before any seed file exists.
 */
export function readAll<T extends StoreKey>(key: T): unknown[] {
  ensureDir();
  const fp = path.join(DATA_DIR, FILES[key]);
  if (!existsSync(fp)) return [];
  try {
    const raw = readFileSync(fp, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // Corrupt JSON — quarantine so the page still renders. Next write
    // recreates a clean file.
    try {
      const bak = `${fp}.corrupt-${Date.now()}`;
      renameSync(fp, bak);
    } catch {
      /* ignore */
    }
    return [];
  }
}

export function readLeads(): Lead[] {
  return readAll('leads') as Lead[];
}
export function readClients(): Client[] {
  return readAll('clients') as Client[];
}
export function readServices(): Service[] {
  return readAll('services') as Service[];
}
export function readPayments(): Payment[] {
  return readAll('payments') as Payment[];
}
export function readCalls(): Call[] {
  return readAll('calls') as Call[];
}

/** Atomic write: tmp file + rename, so a crash mid-write can't corrupt the store. */
export function writeAll<T extends StoreKey>(key: T, rows: unknown[]): void {
  ensureDir();
  const fp = path.join(DATA_DIR, FILES[key]);
  const tmp = `${fp}.tmp`;
  writeFileSync(tmp, JSON.stringify(rows, null, 2), 'utf8');
  renameSync(tmp, fp);
}

export function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}