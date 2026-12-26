import type { SiteCard } from '../utils/cards';

// A finished report never changes, so each one is read from the database once per server start.
const cards = new Map<string, SiteCard>();

// Cached because every row returned counts as a database read on Appwrite.
export default defineCachedEventHandler(
  async (event) => {
    const limit = Math.min(200, Number(getQuery(event).limit ?? 100) || 100);
    const db = await useDb();
    const hidden = new Set(String(useRuntimeConfig().leaderboardHidden).split(',').map((h) => h.trim().toLowerCase()).filter(Boolean));
    const rows = (await db.leaderboard(limit + hidden.size)).filter((r) => !hidden.has(r.host)).slice(0, limit);
    return Promise.all(
      rows.map(async (row) => {
        const card = cards.get(row.id) ?? toCard(row, (await db.getScan(row.id))?.report ?? null);
        cards.set(row.id, card);
        return card;
      }),
    );
  },
  { maxAge: 300, getKey: (event) => String(getQuery(event).limit ?? 100) },
);
