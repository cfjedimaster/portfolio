import { randomUUID } from "node:crypto";
import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { requireAdmin } from "../lib/auth.ts";
import { getScreenshotsStore } from "../lib/blobs.ts";
import { getPortfolioItemById } from "../lib/items.ts";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from "../lib/validation.ts";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export default async (req: Request, context: Context) => {
  const unauthorized = requireAdmin(context);
  if (unauthorized) return unauthorized;

  const db = getDatabase();
  const store = getScreenshotsStore(context);
  const id = Number(context.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Valid id is required." }, { status: 400 });
  }

  if (req.method === "POST") {
    const existingItem = await db.sql<{ id: string }>`
      SELECT id FROM portfolio_items WHERE id = ${id} LIMIT 1
    `;
    if (existingItem.length === 0) {
      return Response.json({ error: "Project not found." }, { status: 404 });
    }

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return Response.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
    }

    const files = form
      .getAll("files")
      .concat(form.getAll("file"))
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (files.length === 0) {
      return Response.json({ error: "Please attach at least one image file." }, { status: 400 });
    }

    const captions = form.getAll("captions").map((v) => (typeof v === "string" ? v.trim() : ""));
    const singleCaption = typeof form.get("caption") === "string" ? String(form.get("caption")).trim() : "";

    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        return Response.json(
          { error: `Unsupported image type "${file.type || "unknown"}". Use PNG, JPEG, WebP, GIF, or AVIF.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return Response.json(
          { error: `File "${file.name}" exceeds the 4 MB upload limit.` },
          { status: 400 }
        );
      }
    }

    const [{ max_order }] = await db.sql<{ max_order: number | null }>`
      SELECT MAX(sort_order) AS max_order FROM portfolio_screenshots WHERE item_id = ${id}
    `;
    let nextOrder = max_order === null ? 0 : Number(max_order) + 1;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const ext = MIME_TO_EXT[file.type] || "bin";
      const blobKey = `items/${id}/${randomUUID()}.${ext}`;
      const caption = captions[i] ?? (files.length === 1 ? singleCaption : "");
      const buffer = await file.arrayBuffer();

      await store.set(blobKey, buffer, {
        metadata: {
          contentType: file.type,
          filename: file.name.slice(0, 120),
          itemId: String(id),
        },
      });

      await db.sql`
        INSERT INTO portfolio_screenshots (item_id, blob_key, content_type, caption, sort_order)
        VALUES (${id}, ${blobKey}, ${file.type}, ${caption}, ${nextOrder})
      `;
      nextOrder += 1;
    }

    await db.sql`UPDATE portfolio_items SET updated_at = NOW() WHERE id = ${id}`;
    const item = await getPortfolioItemById(id);
    return Response.json({ item }, { status: 201 });
  }

  if (req.method === "DELETE") {
    const deleted = await db.sql<{ id: string; item_id: string; blob_key: string }>`
      DELETE FROM portfolio_screenshots
      WHERE id = ${id}
      RETURNING id, item_id, blob_key
    `;

    const row = deleted[0];
    if (!row) {
      return Response.json({ error: "Screenshot not found." }, { status: 404 });
    }

    await store.delete(row.blob_key);
    await db.sql`UPDATE portfolio_items SET updated_at = NOW() WHERE id = ${Number(row.item_id)}`;

    const item = await getPortfolioItemById(Number(row.item_id));
    return Response.json({ item });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
};

export const config: Config = {
  path: ["/api/admin/items/:id/screenshots", "/api/admin/screenshots/:id"],
  method: ["POST", "DELETE"],
};
