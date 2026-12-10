import type { Config } from "@netlify/functions";
import { listPortfolioItems } from "../lib/items.ts";
import { isValidCategory } from "../lib/validation.ts";

export default async (req: Request) => {
  const url = new URL(req.url);
  const category = url.searchParams.get("category");

  if (category && !isValidCategory(category)) {
    return Response.json({ error: "Invalid category filter." }, { status: 400 });
  }

  const items = await listPortfolioItems(category ?? undefined);
  return Response.json(
    { items },
    {
      headers: {
        "cache-control": "no-store",
      },
    }
  );
};

export const config: Config = {
  path: "/api/items",
  method: "GET",
};
