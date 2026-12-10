import type { Config, Context } from "@netlify/functions";
import { getPortfolioItemBySlug } from "../lib/items.ts";

export default async (_req: Request, context: Context) => {
  const slug = context.params.slug;
  if (!slug) {
    return Response.json({ error: "Missing project slug." }, { status: 400 });
  }

  const item = await getPortfolioItemBySlug(slug);
  if (!item) {
    return Response.json({ error: "Project not found." }, { status: 404 });
  }

  return Response.json(
    { item },
    {
      headers: {
        "cache-control": "no-store",
      },
    }
  );
};

export const config: Config = {
  path: "/api/items/:slug",
  method: "GET",
};
