import type { Config, Context } from "@netlify/functions";
import {
  clearSessionCookie,
  isAuthenticated,
  setSessionCookie,
  verifyPassword,
} from "../lib/auth.ts";

export default async (req: Request, context: Context) => {
  const { pathname } = new URL(req.url);

  if (pathname === "/api/admin/session" && req.method === "GET") {
    return Response.json(
      { authenticated: isAuthenticated(context) },
      { headers: { "cache-control": "no-store" } }
    );
  }

  if (pathname === "/api/admin/login" && req.method === "POST") {
    let body: { password?: unknown };
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const password = typeof body.password === "string" ? body.password : "";
    if (!password) {
      return Response.json({ error: "Password is required." }, { status: 400 });
    }

    const result = verifyPassword(password);
    if (!result.configured) {
      return Response.json(
        { error: "ADMIN_PASSWORD is not configured on the server." },
        { status: 503 }
      );
    }

    if (!result.ok) {
      return Response.json({ error: "Invalid password." }, { status: 401 });
    }

    setSessionCookie(req, context);
    return Response.json({ authenticated: true });
  }

  if (pathname === "/api/admin/logout" && req.method === "POST") {
    clearSessionCookie(req, context);
    return Response.json({ authenticated: false });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
};

export const config: Config = {
  path: ["/api/admin/session", "/api/admin/login", "/api/admin/logout"],
  method: ["GET", "POST"],
};
