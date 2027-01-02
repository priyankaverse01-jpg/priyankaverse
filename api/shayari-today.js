// Public: returns today's shayari so the AI Tools page can show it live.
// Read-only. It never sends email.
import { shayariForToday } from './_lib/shayaris.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
  return res.status(200).json(shayariForToday());
}
