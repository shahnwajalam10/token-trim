import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Workload } from "../schema";
import type { ReportResult } from "../types";

/**
 * Persistence. Supabase Postgres in production (schema: supabase/schema.sql).
 * Falls back to an in-memory map for local dev when Supabase isn't configured.
 *
 * Reports and leads are separate tables. Reports hold NO personal data, so the
 * public /r/[slug] page can never leak an email or company.
 */

export interface StoredReport {
  slug: string;
  input: Workload;
  result: ReportResult;
  pricingVersion: string;
  createdAt: string;
}

export interface LeadRow {
  email: string;
  company: string | null;
  role: string | null;
  spendBand: string | null;
  kind: "consult" | "price-alert";
  reportSlug: string | null;
}

let client: SupabaseClient | null = null;
function db(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  client ??= createClient(url, key, { auth: { persistSession: false } });
  return client;
}

const g = globalThis as unknown as { __tt_reports?: Map<string, StoredReport>; __tt_leads?: LeadRow[] };
const memReports = (g.__tt_reports ??= new Map());
const memLeads = (g.__tt_leads ??= []);

export function newSlug(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function saveReport(input: Workload, result: ReportResult): Promise<string> {
  const slug = newSlug();
  const d = db();
  if (!d) {
    memReports.set(slug, { slug, input, result, pricingVersion: result.pricingVersion, createdAt: new Date().toISOString() });
    return slug;
  }
  const { error } = await d.from("reports").insert({
    slug,
    input_json: input,
    result_json: result,
    pricing_version: result.pricingVersion,
  });
  if (error) throw new Error(`saveReport: ${error.message}`);
  return slug;
}

export async function getReport(slug: string): Promise<StoredReport | null> {
  if (!/^[a-z0-9]{6,40}$/.test(slug)) return null;
  const d = db();
  if (!d) return memReports.get(slug) ?? null;
  const { data, error } = await d
    .from("reports")
    .select("slug, input_json, result_json, pricing_version, created_at")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !data) return null;
  return {
    slug: data.slug,
    input: data.input_json,
    result: data.result_json,
    pricingVersion: data.pricing_version,
    createdAt: data.created_at,
  };
}

export async function saveLead(lead: LeadRow): Promise<void> {
  const d = db();
  if (!d) {
    memLeads.push(lead);
    return;
  }
  const { error } = await d.from("leads").insert({
    email: lead.email,
    company: lead.company,
    role: lead.role,
    spend_band: lead.spendBand,
    kind: lead.kind,
    report_slug: lead.reportSlug,
  });
  if (error) throw new Error(`saveLead: ${error.message}`);
}

export const storageMode = () => (db() ? "supabase" : "memory");
