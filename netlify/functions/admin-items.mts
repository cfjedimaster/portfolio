import type { Config, Context } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { requireAdmin } from "../lib/auth.ts";
import { getScreenshotsStore } from "../lib/blobs.ts";
import { getPortfolioItemById } from "../lib/items.ts";
import { ensureUniqueSlug, isValidCategory, isValidHttpUrl } from "../lib/validation.ts";

interface ItemPayload {
  name?: unknown;
  slug?: unknown;
  link?: unknown;
  source?: unknown;
  description?: unknown;
  category?: unknown;
  screenshots?: Array<{
    id?: unknown;
    caption?: unknown;
    sortOrder?: unknown;
  }>;
}

function validateItemFields(body: ItemPayload) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const link = typeof body.link === "string" ? body.link.trim() : "";
  const rawSource = typeof body.source === "string" ? body.source.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const category = body.category;
  const requestedSlug = typeof body.slug === "string" ? body.slug.trim() : "";

  if (!name) return { error: "Name is required." as const };
  if (!isValidHttpUrl(link)) return { error: "A valid http(s) project link is required." as const };
  if (rawSource && !isValidHttpUrl(rawSource)) {
    return { error: "Source repo URL must be a valid http(s) link." as const };
  }
  if (!description) return { error: "Description is required." as const };
  if (!isValidCategory(category)) {
    return { error: "Category must be one of Games, Bots, Software, or Sites." as const };
  }

  return {
    data: {
      name,
      link,
      source: rawSource || null,
      description,
      category,
      requestedSlug,
    },
  };
}

export default async (req: Request, context: Context) => {
  const unauthorized = requireAdmin(context);
  if (unauthorized) return unauthorized;

  const db = getDatabase();

  if (req.method === "POST") {
    let body: ItemPayload;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const validated = validateItemFields(body);
    if ("error" in validated) {
      return Response.json({ error: validated.error }, { status: 400 });
    }

    const { name, link, source, description, category, requestedSlug } = validated.data;
    const slug = await ensureUniqueSlug(db, requestedSlug || name);

    const [created] = await db.sql<{ id: string }>`
      INSERT INTO portfolio_items (slug, name, link, source, description, category)
      VALUES (${slug}, ${name}, ${link}, ${source}, ${description}, ${category})
      RETURNING id
    `;

    const item = await getPortfolioItemById(Number(created.id));
    return Response.json({ item }, { status: 201 });
  }

  const id = Number(context.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Valid item id is required." }, { status: 400 });
  }

  if (req.method === "PUT") {
    let body: ItemPayload;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const validated = validateItemFields(body);
    if ("error" in validated) {
      return Response.json({ error: validated.error }, { status: 400 });
    }

    const existing = await db.sql<{ id: string }>`
      SELECT id FROM portfolio_items WHERE id = ${id} LIMIT 1
    `;
    if (existing.length === 0) {
      return Response.json({ error: "Project not found." }, { status: 404 });
    }

    const { name, link, source, description, category, requestedSlug } = validated.data;
    const slug = await ensureUniqueSlug(db, requestedSlug || name, id);

    const client = await db.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE portfolio_items
         SET slug = $1, name = $2, link = $3, source = $4, description = $5, category = $6, updated_at = NOW()
         WHERE id = $7`,
        [slug, name, link, source, description, category, id]
      );

      if (Array.isArray(body.screenshots)) {
        for (let i = 0; i < body.screenshots.length; i += 1) {
          const shot = body.screenshots[i];
          const shotId = Number(shot?.id);
          if (!Number.isInteger(shotId) || shotId <= 0) continue;
          const caption = typeof shot.caption === "string" ? shot.caption.trim() : "";
          const sortOrder = Number.isInteger(Number(shot.sortOrder)) ? Number(shot.sortOrder) : i;
          await client.query(
            `UPDATE portfolio_screenshots
             SET caption = $1, sort_order = $2
             WHERE id = $3 AND item_id = $4`,
            [caption, sortOrder, shotId, id]
          );
        }
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const item = await getPortfolioItemById(id);
    return Response.json({ item });
  }

  if (req.method === "DELETE") {
    const blobsToDelete = await db.sql<{ blob_key: string }>`
      SELECT blob_key FROM portfolio_screenshots WHERE item_id = ${id}
    `;

    const deleted = await db.sql<{ id: string }>`
      DELETE FROM portfolio_items WHERE id = ${id} RETURNING id
    `;

    if (deleted.length === 0) {
      return Response.json({ error: "Project not found." }, { status: 404 });
    }

    if (blobsToDelete.length > 0) {
      const store = getScreenshotsStore(context);
      await Promise.allSettled(blobsToDelete.map((row) => store.delete(row.blob_key)));
    }

    return Response.json({ deleted: true, id });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
};

export const config: Config = {
  path: ["/api/admin/items", "/api/admin/items/:id"],
  method: ["POST", "PUT", "DELETE"],
};
