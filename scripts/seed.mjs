import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function loadLocalEnv() {
  try {
    const raw = await readFile(path.join(rootDir, ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // No local .env file; rely on process.env
  }
}

function getMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".avif") return "image/avif";
  return "application/octet-stream";
}

async function main() {
  await loadLocalEnv();

  const siteUrl = (process.env.SITE_URL || "http://localhost:8888").replace(/\/+$/, "");
  const password = process.env.ADMIN_PASSWORD;

  if (!password) {
    console.error("Error: ADMIN_PASSWORD is required (set in .env or environment).");
    process.exit(1);
  }

  console.log(`Seeding portfolio at ${siteUrl}...`);

  // 1. Authenticate against /api/admin/login and capture the session cookie
  const loginRes = await fetch(`${siteUrl}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });

  if (!loginRes.ok) {
    const errText = await loginRes.text();
    console.error(`Admin login failed (${loginRes.status}): ${errText}`);
    process.exit(1);
  }

  const setCookies =
    typeof loginRes.headers.getSetCookie === "function"
      ? loginRes.headers.getSetCookie()
      : [loginRes.headers.get("set-cookie")].filter(Boolean);

  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
  if (!cookieHeader) {
    console.error("No session cookie returned from /api/admin/login.");
    process.exit(1);
  }

  // 2. Fetch existing items so seeding is idempotent
  const listRes = await fetch(`${siteUrl}/api/items`);
  if (!listRes.ok) {
    console.error(`Failed to list existing items (${listRes.status}).`);
    process.exit(1);
  }
  const { items: existingItems } = await listRes.json();
  const existingBySlug = new Map(existingItems.map((item) => [item.slug, item]));

  // 3. Load seed definitions
  const seedRaw = await readFile(path.join(rootDir, "seed", "items.json"), "utf8");
  const seedItems = JSON.parse(seedRaw);

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const entry of seedItems) {
    let targetItem = existingBySlug.get(entry.slug);

    if (targetItem) {
      if (entry.source && !targetItem.source) {
        const updateRes = await fetch(`${siteUrl}/api/admin/items/${targetItem.id}`, {
          method: "PUT",
          headers: {
            "content-type": "application/json",
            cookie: cookieHeader,
          },
          body: JSON.stringify({
            slug: targetItem.slug,
            name: targetItem.name,
            category: targetItem.category,
            link: targetItem.link,
            source: entry.source,
            description: targetItem.description,
          }),
        });
        if (!updateRes.ok) {
          const msg = await updateRes.text();
          console.error(`  [fail] Could not update source for ${entry.name}: ${msg}`);
          process.exit(1);
        }
        const data = await updateRes.json();
        targetItem = data.item;
        updatedCount += 1;
        console.log(`  [updated source] ${entry.name} -> ${entry.source}`);
      } else {
        console.log(`  [skip] ${entry.name} (${entry.slug}) already exists`);
        skippedCount += 1;
      }
    } else {
      const createRes = await fetch(`${siteUrl}/api/admin/items`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          slug: entry.slug,
          name: entry.name,
          category: entry.category,
          link: entry.link,
          source: entry.source || "",
          description: entry.description,
        }),
      });

      if (!createRes.ok) {
        const msg = await createRes.text();
        console.error(`  [fail] Could not create ${entry.name}: ${msg}`);
        process.exit(1);
      }

      const data = await createRes.json();
      targetItem = data.item;
      createdCount += 1;
      console.log(`  [created] ${targetItem.name} (id=${targetItem.id})`);
    }

    // Upload screenshots if item currently has none
    if (Array.isArray(entry.screenshots) && entry.screenshots.length > 0 && targetItem.screenshots.length === 0) {
      for (const shot of entry.screenshots) {
        const filePath = path.join(rootDir, "seed", "screenshots", shot.file);
        const bytes = await readFile(filePath);
        const form = new FormData();
        const blob = new Blob([bytes], { type: getMimeType(shot.file) });
        form.append("files", blob, shot.file);
        form.append("captions", shot.caption || "");

        const uploadRes = await fetch(`${siteUrl}/api/admin/items/${targetItem.id}/screenshots`, {
          method: "POST",
          headers: { cookie: cookieHeader },
          body: form,
        });

        if (!uploadRes.ok) {
          const msg = await uploadRes.text();
          console.error(`    [fail] Upload ${shot.file} for ${entry.name}: ${msg}`);
          process.exit(1);
        }

        console.log(`    [uploaded] ${shot.file}`);
      }
    }
  }

  console.log(`Done! Created ${createdCount}, updated ${updatedCount}, skipped ${skippedCount}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
