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
// Outgoing photos must be public, meaningful image URLs. Never use a model
// invented link, a private host, signed URL, icon, or login/checkout image.
export function publicImageUrl(value, base) {
  if(typeof value!=='string'||!value.trim()||value.length>1800)return '';
  let u;try{u=base?new URL(value,base):new URL(value);}catch{return '';}
  const host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||
     !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host)||/^(?:\d+\.)+\d+$/.test(host)||
     /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|arpa|repay\.sa|tarout\.app|tarout\.sa)$/i.test(host)||
     /(?:^|[\/_.-])(?:favicon|logo|placeholder|sprite|avatar|pixel|tracking|spacer|icon)(?:[\/_.-]|$)|\.(?:svg|gif|webp|ico|pdf)(?:$|\?)/i.test(u.pathname)||
     [...u.searchParams.keys()].some(k=>/(?:token|auth|session|signature|secret|password|credential|api.?key|^sig$|^key$|^code$|^otp$)/i.test(k)))return '';
  u.hash='';
  return u.href;
}
const safeImage = value => publicImageUrl(value);
function imageFromMetadata(metadata,base) {
  if(!metadata||typeof metadata!=='object')return '';
  const fields=[metadata.ogImage,metadata['og:image'],metadata.twitterImage,metadata['twitter:image'],metadata.image];
  for(const raw of fields.flatMap(x=>Array.isArray(x)?x:[x])) {
    const candidate=publicImageUrl(typeof raw==='object'&&raw?raw.url||raw.secure_url:raw,base);
    if(candidate)return candidate;
  }
  return '';
}
function pageKey(value) {
  try{const u=new URL(value);return u.hostname.toLowerCase().replace(/^www\./,'')+u.pathname.replace(/\/$/,'')+u.search;}catch{return '';}
}
function imageForPage(item,images) {
  const key=pageKey(item?.url||item?.link);
  if(!key)return '';
  for(const entry of Array.isArray(images)?images:[]) {
    // Attach image search results only when their landing page is the exact
    // source page. Do not use a visually similar but unrelated merchant photo.
    const source=entry?.url||entry?.pageUrl||entry?.sourceUrl||entry?.source;
    if(pageKey(source)!==key)continue;
    const image=publicImageUrl(entry?.imageUrl||entry?.image||entry?.original||entry?.thumbnailUrl||entry?.thumbnail);
    if(image)return image;
  }
  return '';
}
const hostname = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

function countryContext(country) {
  return country === 'SA' ? 'Saudi Arabia' : country;
}

function normalizeResults(items,images=[],descriptionLimit=420) {
  return (Array.isArray(items) ? items : []).map(item => {
    const url = safeUrl(item?.url || item?.link);
    if (!url) return null;
    return {
      title: safeText(item?.title, 180) || hostname(url),
      url,
      domain: hostname(url),
      description: safeText(item?.description || item?.content || item?.snippet, descriptionLimit),
      image: safeImage(item?.image || item?.imageUrl || item?.thumbnail) || imageFromMetadata(item?.metadata,url) || imageForPage(item,images),
    };
  }).filter(Boolean).slice(0, MAX_RESULTS);
}

async function searchFirecrawl({ query, country, news, global, webOnly }, env, fetcher) {
  const apiKey = env.WEB_SEARCH_API_KEY || '';
  if (!apiKey) return { state: 'not_configured', provider: 'firecrawl', results: [] };
  const endpoint = (env.WEB_SEARCH_ENDPOINT || 'https://api.firecrawl.dev/v2/search').replace(/\/$/, '');
  const countryQuery = !global && country === 'SA' && !/saudi|السعودية|الرياض|جدة|الدمام/i.test(query) ? `${query} ${countryContext(country)}` : query;
  const response = await fetcher(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: countryQuery, limit: MAX_RESULTS, ...(news?{sources:[{type:'news'},{type:'images'}],tbs:'qdr:w'}:{sources:webOnly?[{type:'web'}]:[{type:'web'},{type:'images'}]}) }),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw Object.assign(new Error('تعذر إتمام البحث الآن'), { status: 502 });
  const payload = await response.json();
  const items = (news?payload?.data?.news:payload?.data?.web) || payload?.data?.web || payload?.data || payload?.results || [];
  return { state: 'complete', provider: 'firecrawl', query: countryQuery, country, results: normalizeResults(items,payload?.data?.images,webOnly?1200:420) };
}

export async function webSearch(input, env = process.env, fetcher = fetch) {
  const query = safeText(input?.query, 500);
  const country = /^[A-Z]{2}$/.test(input?.country) ? input.country : 'SA';
  const provider = safeText(env.WEB_SEARCH_PROVIDER || 'disabled', 80).toLowerCase();
  if (!query) return { state: 'not_ready', provider, country, results: [] };
  if (provider === 'disabled' || !provider) return { state: 'not_configured', provider: 'disabled', country, results: [] };
  if (provider === 'firecrawl') return searchFirecrawl({ query, country, news: input?.news===true, global: input?.global===true, webOnly:input?.webOnly===true }, env, fetcher);
  return { state: 'unsupported_provider', provider, country, results: [] };
}

// Read explicit public, non-authenticated articles via the hosted provider,
// never from the application network. Reject private URLs, IPs and credentials.
export async function readPublicPage(raw,env=process.env,fetcher=fetch,timeout=10000){
  if(env.WEB_SEARCH_PROVIDER!=='firecrawl'||!env.WEB_SEARCH_API_KEY)return null;
  let url; try{url=new URL(raw);}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(url.hostname)||/^(?:\d+\.)+\d+$/.test(url.hostname)||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|arpa)$/i.test(url.hostname)||
      /(?:^|\.)(?:repay\.sa|tarout\.app|tarout\.sa)$/i.test(url.hostname)||
      /(?:login|sign-in|checkout|account|verify|password|reset|token|auth|wallet|banking)/i.test(url.pathname))return null;
  const r=await fetcher('https://api.firecrawl.dev/v2/scrape',{method:'POST',headers:{Authorization:'Bearer '+env.WEB_SEARCH_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({url:url.href,formats:['markdown'],onlyMainContent:true,timeout:Math.max(1000,timeout-1500)}),signal:AbortSignal.timeout(timeout)});
  if(!r.ok)return null;
  const payload=await r.json();
  const text=safeText(payload?.data?.markdown,9000);
  if(!text)return null;
  return {url:url.href,title:safeText(payload?.data?.metadata?.title,180)||url.hostname,text,image:imageFromMetadata(payload?.data?.metadata,url.href)};
}


// Bound photo enrichment to the existing sources and a small parallel time
// budget. If a site blocks scraping or has no suitable photo, keep its link.
export async function attachSourceImages(results,env=process.env,fetcher=fetch,deadline=Date.now()+5500) {
  const selected=(Array.isArray(results)?results:[]).slice(0,3);
  const budget=Math.min(5500,deadline-Date.now());
  const enriched=await Promise.all(selected.map(async r=>{
    const existing=publicImageUrl(r.image);
    if(existing)return {...r,image:existing};
    if(budget<1800||r.imageChecked||/google\.[a-z.]+\/maps/i.test(r.url))return {...r,image:''};
    try{const page=await readPublicPage(r.url,env,fetcher,budget);return {...r,image:publicImageUrl(page?.image)};}catch{return {...r,image:''};}
  }));
  const seen=new Set();
  return enriched.map(({title,url,domain,image})=>{
    if(image&&!seen.has(image)){seen.add(image);return {title,url,domain,image};}
    return {title,url,domain};
  });
}
