# My Money — Personal Expense Tracker PWA

A fast, mobile-first, private Personal Expense Tracker Progressive Web App (PWA) for tracking daily spending in Rwandan Francs (**RWF**), built with React, Vite, TypeScript, Tailwind CSS, Lucide icons, Drizzle ORM, Neon PostgreSQL, and Vercel Serverless Functions.

## Features

- **Ultra-fast Expense Entry**: Auto-focused amount input with numeric mobile keyboard, large Save button, duplicate-submit protection, and automatic return-to-amount focus.
- **RWF Formatting**: Clean thousands-separated formatting without unnecessary decimals (e.g., `5,000 RWF`).
- **Africa/Kigali Timezone Filters**: `Today`, `This Week` (Monday–Sunday), `This Month`, `All Time`, and `Custom` date range filters calculated in `Africa/Kigali`.
- **Offline-First Protection**: Expenses recorded offline are stored safely in IndexedDB with a `Pending Sync` badge and automatically synchronized idempotently (via client-generated UUIDs) when connectivity returns.
- **Private Single-User Access**: Protected by a salted `scrypt` PIN/password hash, signed `HttpOnly` session cookies, and CSRF token verification.
- **Installable PWA**: Configured with `vite-plugin-pwa`, app icons, manifest, standalone mode, and app-shell caching.

---

## 1. Local Setup

Install dependencies:

```bash
npm install
```

Copy the example environment file:

```bash
cp .env.example .env
```

Generate a salted passcode hash for your personal PIN or password:

```bash
npm run hash-passcode -- "your-pin-or-password"
```

Generate a 64-character `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `.env`:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
APP_PASSCODE_HASH=scrypt:...
SESSION_SECRET=...
```

> **Security note:** Never commit `.env` or real credentials to Git. `.gitignore` excludes all `.env*` files except `.env.example`.

---

## 2. Neon PostgreSQL & Drizzle Setup

1. Create a free PostgreSQL database at [Neon](https://neon.tech).
2. Copy the pooled connection string (`?sslmode=require`) into `DATABASE_URL` in `.env`.
3. Generate SQL migrations and apply them (or push the schema directly):

```bash
# Option A: Push Drizzle schema directly to Neon
npm run db:push

# Option B: Generate and run versioned SQL migrations
npm run db:generate
npm run db:migrate
```

Schema location: `src/db/schema.ts`

- `id`: `UUID` primary key (supports client-generated UUIDs for idempotent offline sync)
- `amount`: `NUMERIC(14, 2)` with `CHECK (amount > 0)`
- `reason`: `TEXT` with `CHECK (length(btrim(reason)) > 0)`
- `created_at`: `TIMESTAMPTZ` defaulting to `now()` with an index (`expenses_created_at_idx`)

---

## 3. Run Locally

```bash
npm run dev
```

Vite serves both the React PWA and the local `/api/*` serverless handlers defined in `api/`.

---

## 4. Deploy to Vercel

1. Push this repository to GitHub (confirm `.env` is **not** committed).
2. Import the repository in [Vercel](https://vercel.com).
3. In **Project Settings → Environment Variables**, add:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string
   - `APP_PASSCODE_HASH`: The `scrypt:...` hash from `npm run hash-passcode`
   - `SESSION_SECRET`: Your 64-character random hex string
4. Deploy. `vercel.json` configures the Vite build output (`dist/`), SPA fallback rewrites, and `/api/*` `Cache-Control: no-store` headers automatically.
