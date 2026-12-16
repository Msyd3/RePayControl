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

async function searchFirecrawl({ query, country, news, global }, env, fetcher) {
  const apiKey = env.WEB_SEARCH_API_KEY || '';
  if (!apiKey) return { state: 'not_configured', provider: 'firecrawl', results: [] };
  const endpoint = (env.WEB_SEARCH_ENDPOINT || 'https://api.firecrawl.dev/v2/search').replace(/\/$/, '');
  const countryQuery = !global && country === 'SA' && !/saudi|السعودية|الرياض|جدة|الدمام/i.test(query) ? `${query} ${countryContext(country)}` : query;
  const response = await fetcher(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: countryQuery, limit: MAX_RESULTS, ...(news?{sources:[{type:'news'}],tbs:'qdr:w'}:{}) }),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Object.assign(new Error('تعذر إتمام البحث الآن'), { status: 502 });
  const payload = await response.json();
  const items = (news?payload?.data?.news:payload?.data?.web) || payload?.data?.web || payload?.data || payload?.results || [];
  return { state: 'complete', provider: 'firecrawl', query: countryQuery, country, results: normalizeResults(items) };
}

export async function webSearch(input, env = process.env, fetcher = fetch) {
  const query = safeText(input?.query, 500);
  const country = /^[A-Z]{2}$/.test(input?.country) ? input.country : 'SA';
  const provider = safeText(env.WEB_SEARCH_PROVIDER || 'disabled', 80).toLowerCase();
  if (!query) return { state: 'not_ready', provider, country, results: [] };
  if (provider === 'disabled' || !provider) return { state: 'not_configured', provider: 'disabled', country, results: [] };
  if (provider === 'firecrawl') return searchFirecrawl({ query, country, news: input?.news===true, global: input?.global===true }, env, fetcher);
  return { state: 'unsupported_provider', provider, country, results: [] };
}

// Read explicit public, non-authenticated articles via the hosted provider,
// never from the application network. Reject private URLs, IPs and credentials.
export async function readPublicPage(raw,env=process.env,fetcher=fetch){
  if(env.WEB_SEARCH_PROVIDER!=='firecrawl'||!env.WEB_SEARCH_API_KEY)return null;
  let url; try{url=new URL(raw);}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)||/^(?:\d+\.)+\d+$/.test(url.hostname)||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|arpa)$/i.test(url.hostname)||
      /(?:^|\.)(?:repay\.sa|tarout\.app|tarout\.sa)$/i.test(url.hostname)||
      /(?:login|sign-in|checkout|account|verify|password|reset|token|auth|wallet|banking)/i.test(url.pathname))return null;
  const r=await fetcher('https://api.firecrawl.dev/v2/scrape',{method:'POST',headers:{Authorization:'Bearer '+env.WEB_SEARCH_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({url:url.href,formats:['markdown'],onlyMainContent:true,timeout:8000}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)return null;
  const payload=await r.json();
  const text=safeText(payload?.data?.markdown,9000);
  if(!text)return null;
  return {url:url.href,title:safeText(payload?.data?.metadata?.title,180)||url.hostname,text};
}
