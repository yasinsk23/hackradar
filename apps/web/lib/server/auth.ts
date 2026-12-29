// Password hashing (PBKDF2-SHA256) and HS256 JWTs with Web Crypto (Workers-safe).

import { HttpError, jwtSecret } from "./env";
import type { D1Database } from "./d1";
import type { UserRow } from "./models";

const PBKDF2_ITERATIONS = 100_000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const encoder = new TextEncoder();

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  const actual = await derive(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(jwtSecret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signToken(userId: string, type: "access" | "refresh", ttlSeconds: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = toBase64Url(encoder.encode(JSON.stringify({ sub: userId, type, iat: now, exp: now + ttlSeconds })));
  const data = `${header}.${payload}`;
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(), encoder.encode(data));
  return `${data}.${toBase64Url(new Uint8Array(signature))}`;
}

export function createAccessToken(userId: string): Promise<string> {
  return signToken(userId, "access", 60 * 60);
}

export function createRefreshToken(userId: string): Promise<string> {
  return signToken(userId, "refresh", 30 * 24 * 60 * 60);
}

export async function decodeToken(token: string, expectedType: "access" | "refresh" = "access"): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(), fromBase64Url(parts[2]) as BufferSource, encoder.encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))) as {
      sub?: string;
      type?: string;
      exp?: number;
    };
    if (payload.type !== expectedType || !payload.sub) return null;
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export async function getOptionalUser(request: Request, db: D1Database): Promise<UserRow | null> {
  const header = request.headers.get("authorization");
  if (!header || !header.toLowerCase().startsWith("bearer ")) return null;
  const userId = await decodeToken(header.slice(7).trim(), "access");
  if (!userId) return null;
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!user || !user.is_active) return null;
  return user;
}

export async function requireUser(request: Request, db: D1Database): Promise<UserRow> {
  const user = await getOptionalUser(request, db);
  if (!user) throw new HttpError(401, "Not authenticated");
  return user;
}
