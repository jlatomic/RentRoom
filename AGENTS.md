<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Pisos (habitaciones en alquiler)

- Rendering model is the classic one: `cacheComponents` and `partialPrefetching` are intentionally off. Home uses `export const revalidate = 60` (ISR), `/properties/[id]` uses `export const dynamic = "force-dynamic"` (SSR), admin pages are client components.
- Auth gate lives in `proxy.ts` (Next.js 16 name for middleware) and only matches `/admin/:path*`; API routes check the JWT themselves with `requireAdmin` from `@/lib/api`.
- Prisma 7 client is generated into `lib/generated/prisma` (gitignored). Run `npm run db:generate` after a fresh install or a schema change. Never edit that folder.
- `revalidatePath("/")` in `app/api/rooms/[id]/availability/route.ts` must be called without the `"page"` type; with it, the home page is not invalidated.
- No code comments in `app/`, `components/`, `lib/`, `prisma/` or `scripts/`. UI copy is Spanish.
- Verify before finishing: `npm run lint`, `npm run typecheck`, `npm run build`. The build needs a reachable `DATABASE_URL` because it prerenders the home page.
- Business data (properties, rooms, photos) lives in `prisma/seed-data.ts`; the seed is idempotent and must never overwrite `is_available` of existing rooms or leads.
