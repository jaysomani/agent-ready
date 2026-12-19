// Cached because every row returned counts as a database read on Appwrite.
export default defineCachedEventHandler(
  async (event) => {
    const limit = Math.min(200, Number(getQuery(event).limit ?? 100) || 100);
    return (await useDb()).leaderboard(limit);
  },
  { maxAge: 300, getKey: (event) => String(getQuery(event).limit ?? 100) },
);
