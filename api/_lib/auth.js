// Only Vercel's scheduler (or someone holding CRON_SECRET) may run the job finder.
export function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers['authorization'] || '';
  const url = new URL(req.url, 'http://localhost');
  return header === `Bearer ${secret}` || url.searchParams.get('key') === secret;
}

// Today's date in India (YYYY-MM-DD).
export function todayIST() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}
