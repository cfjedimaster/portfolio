import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { getScreenshotsStore } from "../lib/blobs.ts";

export default async (req: Request, context: Context) => {
  const rawId =
    context.params?.id ||
    new URL(req.url).pathname.match(/^\/api\/images\/([^/]+)\/?$/)?.[1];
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return new Response("Invalid image id", { status: 400 });
  }

  const db = getDatabase();
  const rows = await db.sql<{ blob_key: string; content_type: string }>`
    SELECT blob_key, content_type
    FROM portfolio_screenshots
    WHERE id = ${id}
    LIMIT 1
  `;

  const record = rows[0];
  if (!record) {
    return new Response("Image not found", { status: 404 });
  }

  const store = getScreenshotsStore(context);
  const ifNoneMatch = req.headers.get("if-none-match") ?? undefined;
  const entry = await store.getWithMetadata(record.blob_key, {
    type: "arrayBuffer",
    etag: ifNoneMatch,
  });

  if (entry === null) {
    return new Response("Image binary not found", { status: 404 });
  }

  if (ifNoneMatch && entry.etag === ifNoneMatch) {
    return new Response(null, {
      status: 304,
      headers: {
        etag: entry.etag,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  }

  const contentType =
    (typeof entry.metadata?.contentType === "string" && entry.metadata.contentType) ||
    record.content_type ||
    "application/octet-stream";

  return new Response(entry.data, {
    status: 200,
    headers: {
      "content-type": contentType,
      etag: entry.etag,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
};

export const config: Config = {
  path: "/api/images/:id",
  method: "GET",
};
