// Starts the "TMDB enrichment" GitHub workflow right after a diary import, so films that are new
// in the export get their poster and metadata within a couple of minutes instead of waiting for
// the daily scheduled run.
//
// The enrichment itself stays in GitHub Actions (scripts/enrich.mjs), next to its TMDB token and
// the Supabase service key. All this function holds is a GitHub token that can do one thing:
// start workflows in this repo.
//
// Vercel environment variables:
//   GH_DISPATCH_TOKEN       fine-grained GitHub token, this repo only, "Actions: Read and write"
//   VITE_SUPABASE_URL       already set for the build; read here to check the caller's session
//   VITE_SUPABASE_ANON_KEY  same

const REPO = 'LB-Babylonian/letterboxd-dashboard';
const WORKFLOW = 'enrich.yml';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST only' });
  }

  const { GH_DISPATCH_TOKEN, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env;
  if (!GH_DISPATCH_TOKEN || !VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) {
    return res.status(500).json({ error: 'poster fetch is not set up on the server (GH_DISPATCH_TOKEN missing)' });
  }

  // Only a signed-in admin may start a run: the same session that was allowed to write the diary.
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'not signed in' });
  const who = await fetch(`${VITE_SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: VITE_SUPABASE_ANON_KEY, Authorization: auth },
  });
  if (!who.ok) return res.status(401).json({ error: 'session not valid' });

  const gh = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GH_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'letterboxd-dashboard',
    },
    // quick: skip the audit of every stored match, which takes minutes; the daily run keeps it.
    body: JSON.stringify({ ref: 'main', inputs: { quick: 'true' } }),
  });
  if (gh.status !== 204) {
    return res.status(502).json({ error: `GitHub refused the run (${gh.status})` });
  }
  return res.status(202).json({ started: true });
}
