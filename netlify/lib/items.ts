import { getDatabase } from "@netlify/database";

export interface ScreenshotDTO {
  id: number;
  url: string;
  caption: string;
  sortOrder: number;
}

export interface PortfolioItemDTO {
  id: number;
  slug: string;
  name: string;
  link: string;
  source: string | null;
  description: string;
  category: string;
  createdAt: string;
  updatedAt: string;
  screenshots: ScreenshotDTO[];
}

interface RawItemRow {
  id: string | number;
  slug: string;
  name: string;
  link: string;
  source: string | null;
  description: string;
  category: string;
  created_at: string | Date;
  updated_at: string | Date;
  screenshots: Array<{
    id: number;
    caption: string;
    sort_order: number;
  }> | null;
}

function mapRow(row: RawItemRow): PortfolioItemDTO {
  const rawShots = Array.isArray(row.screenshots) ? row.screenshots : [];
  return {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    link: row.link,
    source: row.source ?? null,
    description: row.description,
    category: row.category,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    screenshots: rawShots.map((s) => ({
      id: Number(s.id),
      url: `/api/images/${Number(s.id)}`,
      caption: s.caption ?? "",
      sortOrder: Number(s.sort_order ?? 0),
    })),
  };
}

export async function listPortfolioItems(category?: string): Promise<PortfolioItemDTO[]> {
  const db = getDatabase();
  const rows = category
    ? await db.sql<RawItemRow>`
        SELECT
          i.id,
          i.slug,
          i.name,
          i.link,
          i.source,
          i.description,
          i.category,
          i.created_at,
          i.updated_at,
          COALESCE(
            json_agg(
              json_build_object(
                'id', s.id,
                'caption', s.caption,
                'sort_order', s.sort_order
              )
              ORDER BY s.sort_order ASC, s.id ASC
            ) FILTER (WHERE s.id IS NOT NULL),
            '[]'::json
          ) AS screenshots
        FROM portfolio_items i
        LEFT JOIN portfolio_screenshots s ON s.item_id = i.id
        WHERE i.category = ${category}
        GROUP BY i.id
        ORDER BY i.created_at DESC, i.id DESC
      `
    : await db.sql<RawItemRow>`
        SELECT
          i.id,
          i.slug,
          i.name,
          i.link,
          i.source,
          i.description,
          i.category,
          i.created_at,
          i.updated_at,
          COALESCE(
            json_agg(
              json_build_object(
                'id', s.id,
                'caption', s.caption,
                'sort_order', s.sort_order
              )
              ORDER BY s.sort_order ASC, s.id ASC
            ) FILTER (WHERE s.id IS NOT NULL),
            '[]'::json
          ) AS screenshots
        FROM portfolio_items i
        LEFT JOIN portfolio_screenshots s ON s.item_id = i.id
        GROUP BY i.id
        ORDER BY i.created_at DESC, i.id DESC
      `;

  return rows.map(mapRow);
}

export async function getPortfolioItemBySlug(slug: string): Promise<PortfolioItemDTO | null> {
  const db = getDatabase();
  const rows = await db.sql<RawItemRow>`
    SELECT
      i.id,
      i.slug,
      i.name,
      i.link,
      i.source,
      i.description,
      i.category,
      i.created_at,
      i.updated_at,
      COALESCE(
        json_agg(
          json_build_object(
            'id', s.id,
            'caption', s.caption,
            'sort_order', s.sort_order
          )
          ORDER BY s.sort_order ASC, s.id ASC
        ) FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS screenshots
    FROM portfolio_items i
    LEFT JOIN portfolio_screenshots s ON s.item_id = i.id
    WHERE i.slug = ${slug}
    GROUP BY i.id
    LIMIT 1
  `;

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getPortfolioItemById(id: number): Promise<PortfolioItemDTO | null> {
  const db = getDatabase();
  const rows = await db.sql<RawItemRow>`
    SELECT
      i.id,
      i.slug,
      i.name,
      i.link,
      i.source,
      i.description,
      i.category,
      i.created_at,
      i.updated_at,
      COALESCE(
        json_agg(
          json_build_object(
            'id', s.id,
            'caption', s.caption,
            'sort_order', s.sort_order
          )
          ORDER BY s.sort_order ASC, s.id ASC
        ) FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS screenshots
    FROM portfolio_items i
    LEFT JOIN portfolio_screenshots s ON s.item_id = i.id
    WHERE i.id = ${id}
    GROUP BY i.id
    LIMIT 1
  `;

  return rows[0] ? mapRow(rows[0]) : null;
}
