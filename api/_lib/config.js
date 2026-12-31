// Job finder settings. Edit these lists to change what gets searched.

// Role titles to search for (used in API queries).
export const SEARCH_TITLES = [
  'Project Manager',
  'Product Manager',
  'Program Manager',
  'Project Coordinator',
  'Product Owner',
  'Product Lead',
  'Delivery Manager',
  'Product Operations',
  'Implementation Manager',
  'Scrum Master',
];

// A job title must match at least one of these to be kept.
export const TITLE_INCLUDE = [
  /project\s+(manager|coordinator|lead|management)/i,
  /program(me)?\s+(manager|coordinator|lead)/i,
  /product\s+(manager|owner|lead|operations|ops|planning|execution|delivery)/i,
  /delivery\s+(manager|lead)/i,
  /implementation\s+manager/i,
  /scrum\s+master/i,
  /\bpmo\b/i,
  /agile\s+(coach|project)/i,
];

// A job title matching any of these is dropped.
export const TITLE_EXCLUDE = [
  /technical\s+(project|program|product)/i,
  /\bTPM\b/,
  /\b(director|vp|vice\s+president|chief|head\s+of|cto|cpo|intern|internship|trainee)\b/i,
  /\b(construction|civil|interior|interiors|electrical|mechanical|mep|real\s+estate|architect|site\s+engineer|solar|hvac|plumbing)\b/i,
  /\bengineer\b/i,
];

// Company lists are kept in private Vercel settings, not in this public code.
// SKIP_COMPANIES: never shown. REVIEW_COMPANIES: shown with "review before applying".
const toRegex = (list) => {
  const words = (list || '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return words.length ? new RegExp(`\\b(${words.join('|')})\\b`, 'i') : null;
};
export const FLAG_COMPANIES = [
  { match: toRegex(process.env.SKIP_COMPANIES), flag: 'skip' },
  { match: toRegex(process.env.REVIEW_COMPANIES), flag: 'Review before applying' },
].filter((f) => f.match);

// Cities searched in India, in priority order.
export const INDIA_CITIES = ['Pune', 'Bengaluru', 'Mumbai'];

// Search window steps in days: 7 first, then 14, then 21.
export const WINDOW_STEPS = [7, 14, 21];

// Company career boards (free, no key). Add target companies here.
export const GREENHOUSE_BOARDS = ['postman', 'browserstack', 'gitlab', 'hackerrank', 'druva'];
export const LEVER_BOARDS = ['zeta', 'cred', 'meesho'];
export const ASHBY_BOARDS = ['deel', 'remote'];
