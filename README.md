# Raymond Camden — Portfolio

Light-themed single-page portfolio microsite (`portfolio.raymondcamden.com`) backed by Netlify Database, Netlify Blobs, and Netlify Functions, with an Alpine.js frontend and password-protected Admin CRUD tool.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Ensure `.env` exists (already gitignored; see `.env.example`):
   ```env
   ADMIN_PASSWORD=portfolio-dev-pass
   ```

3. Start the local Netlify dev server (starts local Postgres, Blobs, and Functions):
   ```bash
   npm run dev
   ```

4. In another terminal, apply the database migration locally:
   ```bash
   npm run db:migrate
   ```

5. Seed the starter items + screenshots from `seed/` (includes 27 projects from `/stuff` & `/bots` with GitHub repo links, leaving out **Global Thermonuclear War** and **Nuke War Desktop** for testing `/admin`):
   ```bash
   npm run seed
   ```

6. Open:
   - Public portfolio: `http://localhost:8888/`
   - Admin tool: `http://localhost:8888/admin`

## Deploying to Netlify

1. Set the `ADMIN_PASSWORD` environment variable in Netlify (UI or `netlify env:set ADMIN_PASSWORD "<your-password>" --secret`) with scope including **Functions**.
2. Deploy the site (`@netlify/database` triggers automatic Netlify Database provisioning and runs `netlify/database/migrations/` before publish).
3. Optionally seed production with the starter items and screenshots:
   ```bash
   SITE_URL=https://portfolio.raymondcamden.com ADMIN_PASSWORD="<your-password>" npm run seed
   ```
