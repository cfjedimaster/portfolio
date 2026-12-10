import { getStore } from "@netlify/blobs";
import type { Context } from "@netlify/functions";

/**
 * Site-wide stores are shared across all deploy contexts. Isolate non-production
 * previews into a separate store name so preview testing never touches production
 * screenshots. Local `netlify dev` already runs against a sandboxed local store.
 */
export function getScreenshotsStore(context: Context) {
  const deployContext = context.deploy?.context;
  const storeName =
    deployContext && deployContext !== "production" && deployContext !== "dev"
      ? "portfolio-screenshots-preview"
      : "portfolio-screenshots";

  return getStore({ name: storeName, consistency: "strong" });
}
