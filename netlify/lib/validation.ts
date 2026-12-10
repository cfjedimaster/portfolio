import type { getDatabase } from "@netlify/database";

export const CATEGORIES = ["Games", "Bots", "Software", "Sites"] as const;
export type Category = (typeof CATEGORIES)[number];

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

// Keep uploads comfortably below Netlify Functions' 6 MB buffered payload limit (~4.5 MB binary).
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export function isValidCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

export function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return cleaned || "project";
}

type DbClient = ReturnType<typeof getDatabase>;

export async function ensureUniqueSlug(
  db: DbClient,
  desired: string,
  excludeId?: number
): Promise<string> {
  const base = slugify(desired);
  let candidate = base;
  let suffix = 2;

  while (true) {
    const existing = excludeId
      ? await db.sql<{ id: string }>`
          SELECT id FROM portfolio_items WHERE slug = ${candidate} AND id <> ${excludeId} LIMIT 1
        `
      : await db.sql<{ id: string }>`
          SELECT id FROM portfolio_items WHERE slug = ${candidate} LIMIT 1
        `;

    if (existing.length === 0) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}
