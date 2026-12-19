export default defineEventHandler(async (event) => {
  const limit = Math.min(200, Number(getQuery(event).limit ?? 100) || 100);
  return (await useDb()).leaderboard(limit);
});
