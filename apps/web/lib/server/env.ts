import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: { changes?: number; last_row_id?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(col?: string): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<unknown>;
}

interface ServerEnv {
  DB?: D1Database;
  JWT_SECRET?: string;
}

export function getServerEnv(): ServerEnv {
  try {
    const ctx = getCloudflareContext();
    return (ctx?.env ?? {}) as ServerEnv;
  } catch {
    // next dev without the Cloudflare dev proxy.
    return { DB: (globalThis as { __HR_DB__?: D1Database }).__HR_DB__ };
  }
}

export function getDb(): D1Database {
  const { DB } = getServerEnv();
  if (!DB) {
    throw new HttpError(503, "Database is not configured. Run with wrangler dev or deploy on Sites.");
  }
  return DB;
}

export function jwtSecret(): string {
  return getServerEnv().JWT_SECRET || "hackradar-dev-secret-change-me-in-production";
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof HttpError) return json({ detail: error.message }, error.status);
  console.error("API error", error);
  return json({ detail: "Internal server error" }, 500);
}
