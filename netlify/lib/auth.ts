import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Context } from "@netlify/functions";

const COOKIE_NAME = "portfolio_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function getAdminPassword(): string | null {
  const pw = Netlify.env.get("ADMIN_PASSWORD");
  if (!pw || !pw.trim()) return null;
  return pw;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyPassword(candidate: string): { ok: boolean; configured: boolean } {
  const expected = getAdminPassword();
  if (!expected) return { ok: false, configured: false };
  const match = timingSafeEqual(sha256(candidate), sha256(expected));
  return { ok: match, configured: true };
}

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("base64url");
}

function createSessionToken(secret: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `v1.${exp}`;
  const sig = signPayload(payload, secret);
  return `${payload}.${sig}`;
}

export function isAuthenticated(context: Context): boolean {
  const secret = getAdminPassword();
  if (!secret) return false;

  const token = context.cookies.get(COOKIE_NAME);
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [version, expStr, providedSig] = parts;
  if (version !== "v1") return false;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const expectedSig = signPayload(`${version}.${expStr}`, secret);
  return timingSafeEqual(sha256(providedSig), sha256(expectedSig));
}

export function setSessionCookie(req: Request, context: Context): void {
  const secret = getAdminPassword();
  if (!secret) {
    throw new Error("ADMIN_PASSWORD environment variable is not configured.");
  }

  const isHttps = new URL(req.url).protocol === "https:";
  context.cookies.set({
    name: COOKIE_NAME,
    value: createSessionToken(secret),
    httpOnly: true,
    sameSite: "Strict",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(req: Request, context: Context): void {
  const isHttps = new URL(req.url).protocol === "https:";
  context.cookies.set({
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "Strict",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
}

export function requireAdmin(context: Context): Response | null {
  if (!isAuthenticated(context)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
