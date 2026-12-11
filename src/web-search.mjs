// The agent only knows the webSearch contract. Individual providers live behind
// this boundary so a provider can be replaced without touching prompts, UI, or
// agent skills.
const MAX_RESULTS = 6;

const safeText = (value, length = 600) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const safeUrl = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
  } catch { return ''; }
};
const safeImage = value => safeUrl(value);
const hostname = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

function countryContext(country) {
  return country === 'SA' ? 'Saudi Arabia' : country;
}

function normalizeResults(items) {
  return (Array.isArray(items) ? items : []).map(item => {
    const url = safeUrl(item?.url || item?.link);
    if (!url) return null;
    return {
      title: safeText(item?.title, 180) || hostname(url),
      url,
      domain: hostname(url),
      description: safeText(item?.description || item?.content || item?.snippet, 420),
      image: safeImage(item?.image || item?.imageUrl || item?.thumbnail),
    };
  }).filter(Boolean).slice(0, MAX_RESULTS);
}

async function searchFirecrawl({ query, country }, env, fetcher) {
  const apiKey = env.WEB_SEARCH_API_KEY || '';
  if (!apiKey) return { state: 'not_configured', provider: 'firecrawl', results: [] };
  const endpoint = (env.WEB_SEARCH_ENDPOINT || 'https://api.firecrawl.dev/v2/search').replace(/\/$/, '');
  const countryQuery = country === 'SA' && !/saudi|السعودية|الرياض|جدة|الدمام/i.test(query) ? `${query} ${countryContext(country)}` : query;
  const response = await fetcher(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: countryQuery, limit: MAX_RESULTS, scrapeOptions: { formats: ['markdown'] } }),
  });
  if (!response.ok) throw Object.assign(new Error('تعذر إتمام البحث الآن'), { status: 502 });
  const payload = await response.json();
  const items = payload?.data?.web || payload?.data || payload?.results || [];
  return { state: 'complete', provider: 'firecrawl', query: countryQuery, country, results: normalizeResults(items) };
}

export async function webSearch(input, env = process.env, fetcher = fetch) {
  const query = safeText(input?.query, 500);
  const country = /^[A-Z]{2}$/.test(input?.country) ? input.country : 'SA';
  const provider = safeText(env.WEB_SEARCH_PROVIDER || 'disabled', 80).toLowerCase();
  if (!query) return { state: 'not_ready', provider, country, results: [] };
  if (provider === 'disabled' || !provider) return { state: 'not_configured', provider: 'disabled', country, results: [] };
  if (provider === 'firecrawl') return searchFirecrawl({ query, country }, env, fetcher);
  return { state: 'unsupported_provider', provider, country, results: [] };
}
