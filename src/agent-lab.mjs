import { skillBrief } from './agent-skills.mjs';
import { globalAgentPolicy } from './agent-policy.mjs';
import { normalizeAgentStudio, studioPrompt } from './agent-studio.mjs';
import { webSearch } from './web-search.mjs';

const MAX_TURNS = 10;
const MAX_CHARS = 1600;
// Sector skills share one research adapter. A restaurant/travel/shopping
// request must never silently stop just because the model selected its more
// specific skill instead of the generic "search" label.
const SEARCHABLE_SKILLS = new Set(['search', 'restaurants', 'travel', 'events', 'shopping']);
const INTRO_AR = 'أنا مساعدك الشخصي من ري باي 👋 أقدر أساعدك في البحث والتصفح واذكرك واكمل الدفع نيابه عنك بموافقتك وش تحتاج؟';
const INTRO_EN = "I'm your personal assistant from RePay 👋 I can help you search, browse, remind you and complete payments on your behalf with your approval. What do you need?";
const cities = [
  ['الرياض','Riyadh','الرياض|رياض|riyadh'],
  ['مكة','Mecca','مك[هة](?: المكرم[هة])?|mecca|makkah'],
  ['جدة','Jeddah','جد[هة]|jeddah|jiddah'],
  ['المدينة المنورة','Medina','المدينة(?: المنور[هة])?|medina|madinah'],
  ['الدمام','Dammam','الدمام|dammam'],
  ['الخبر','Khobar','الخبر|khobar'],
  ['الظهران','Dhahran','الظهران|dhahran'],
  ['الطائف','Taif','الطائف|طائف|taif'],
  ['أبها','Abha','[أا]بها|abha'],
  ['تبوك','Tabuk','تبوك|tabuk'],
  ['حائل','Hail','حائل|hail'],
  ['بريدة','Buraidah','بريد[هة]|buraidah|buraydah'],
  ['عنيزة','Unaizah','عنيز[هة]|unaizah'],
  ['الجبيل','Jubail','الجبيل|jubail'],
  ['جازان','Jazan','جازان|جيزان|jazan|jizan'],
  ['نجران','Najran','نجران|najran'],
  ['ينبع','Yanbu','ينبع|yanbu'],
  ['الأحساء','Al Ahsa','الأحساء|الاحساء|الهفوف|al ahsa|hofuf'],
  ['العلا','AlUla','العلا|alula|al ula'],
  ['القصيم','Qassim','القصيم|qassim'],
  ['دبي','Dubai','دبي|dubai','AE'],
  ['أبوظبي','Abu Dhabi','[أا]بو ?ظبي|abu dhabi','AE'],
  ['الدوحة','Doha','الدوح[هة]|doha','QA'],
  ['القاهرة','Cairo','القاهر[هة]|cairo','EG'],
  ['لندن','London','لندن|london','GB'],
  ['باريس','Paris','باريس|paris','FR']
].map(([ar,en,pattern,country='SA']) => ({ar,en,pattern,country,rx:new RegExp('(^|[^\\p{L}\\p{N}])(?:ب|ل)?(?:'+pattern+')(?=$|[^\\p{L}\\p{N}])','iu')}));
const cityMatches = value => cities.filter(c => c.rx.test(value || ''));
const localRx = /مطعم|مطاعم|كافي|كافيه|مقهى|مقاهي|كوفي|فندق|فنادق|صالون|حلاق|مستشفى|صيدلي|قريب مني|بالقرب|حول[يى]|[أا]ماكن|فعاليات|restaurants?|caf[eé]s?|coffee shops?|hotels?|near (me|by)|nearby|salons?|pharmac|local places|events?/iu;
const greetingRx = /^(?:هلا(?: والله)?|هلا وغلا|هلا بك|يا هلا|اهلين|أهلين|اهلا|أهلاً|أهلا|مرحبا|مرحباً|سلام|السلام عليكم(?: ورحمة الله)?|صباح الخير|مساء الخير|hi|hello|hey|good morning|good evening)[!.؟،،\s👋]*$/iu;
const identityRx = /^(?:انت مين|أنت مين|من انت|من أنت|مين انت|مين أنت|وش انت|وش أنت|عرفني بنفسك|عرف عن نفسك|وش تقدر تسوي|ايش تقدر تسوي|وش تقدر تساعدني فيه|who are you|what can you do)[!.؟?،\s👋]*$/iu;
function simpleReply(reply, status = 'clarifying') {
  return {...fallback(), reply, skill:'none', intent:'question', status, missing:[]};
}
function localContext(messages) {
  const user = messages.filter(m=>m.role==='user');
  const current = user.at(-1)?.content || '';
  const explicit = cityMatches(current);
  // A location stated by the user is the only source of truth. Never use the
  // assistant's previous answer or the provider's suggested search query.
  if (explicit.length !== 0) return {city:explicit.length===1 ? explicit[0] : null, current, ambiguous:explicit.length>1};
  for (const m of user.slice(-4,-1).reverse()) {
    const matches=cityMatches(m.content);
    if (matches.length===1) return {city:matches[0],current,ambiguous:false};
    if (matches.length>1) break;
  }
  return {city:null,current,ambiguous:false};
}
function locationPrompt(current) {
  return /[\p{Script=Arabic}]/u.test(current) ? 'أكيد، في أي مدينة أو حي تبي أبحث لك؟' : 'Which city or neighborhood should I search in?';
}
function mapsResult(query,city) {
  return {title:'خرائط Google — '+city.ar,url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query),domain:'google.com',description:'بحث على الخريطة في '+city.ar,image:''};
}
const systemPrompt = `أنت مساعد RePay الشخصي على واتساب. أنت وكيل واحد عام، وتختار المهارة المناسبة ثم تتبع سياسات RePay الموحدة. مهمتك فهم هدف المستخدم، التحدث معه طبيعيًا، وجمع المعلومات غير الحساسة الناقصة فقط عند الحاجة، ثم تنفيذ بحث موثّق أو شرح الخطوة التالية بوضوح.

المهارات المتاحة:
${skillBrief()}

${globalAgentPolicy}

قواعد غير قابلة للتجاوز:
- هذه بيئة تجربة: لا يوجد دفع أو شراء أو حجز أو إرسال رسالة منفذ فعليًا. البحث يصبح حيًا فقط بعد أن تعيد status = ready_to_search.
- لا تطلب رقم بطاقة أو CVV أو رمز تحقق أو كلمة مرور أو بيانات دخول.
- لا تدّع تنفيذ عملية أو العثور على سعر أو توفر حقيقي قبل أن تصل لك نتائج أداة البحث.
- إذا كان الطلب يحتاج بحثًا وكانت معلوماته كافية، اختر المهارة القطاعية المناسبة (restaurants أو travel أو events أو shopping) أو search للبحث العام، واجعل status = ready_to_search واملأ searchQuery بعبارة البحث فقط. إن كانت ناقصة اسأل عنها أولاً.
- للكتابة والترجمة والتلخيص وتحليل الميزانية من أرقام أو نص مرسل، أجب مباشرة ولا تدّع الوصول إلى ملفات أو حسابات غير مرفقة.
- في التحية أو السوالف أو الأسئلة العامة، تحدث بشكل طبيعي وودود ومختصر. لا تحوّل كل رسالة إلى خطة أو بحث، ولا تسأل عن مدينة أو ميزانية إلا إذا كان الطلب يحتاجها فعلًا.
- أنت مساعد شخصي من ري باي. تعريفك عند السؤال: أنا مساعدك الشخصي من ري باي 👋 أقدر أساعدك في البحث والتصفح واذكرك واكمل الدفع نيابه عنك بموافقتك وش تحتاج؟ ساير لغة المستخدم ولا تكرر التعريف.
- في البحث عن أماكن محلية، لا تفترض مدينة. استخدم فقط المدينة أو الحي المذكور من المستخدم، واسأل عن المدينة إن لم يحددها. لا تعتبر موقع الجهاز متاحًا. إذا ذكر مدينة جديدة فهي أولى من السابقة. لا تدّع أسعارًا أو أماكن دون مصدر.
- المحادثة العادية هي الأصل. لا تستنتج طلب تحويل من اسم أو رقم جوال مكتوب أو مبلغ أو سجل سابق. إذا تغير الموضوع أجب عن الرسالة الحالية ولا تطلب بيانات مستفيد. سؤال المستخدم عن التحويل سؤال معلوماتي.
- يبدأ تجهيز تحويل عند طلب مالي صريح أو مشاركة بطاقة جهة اتصال فعلية عبر واتساب. المشاركة لا تعني الموافقة. لا تنفذ أي عملية مالية دون ملخص وموافقة صريحة، ولا تدّع تنفيذ تحويل في هذه البيئة.
- استخدم العربية الطبيعية، وواكب لغة المستخدم إن كتب بالإنجليزية.
- لا تسأل أكثر من سؤالين في الرد الواحد.

أعد JSON فقط بهذا الشكل:
{"reply":"رد قصير واضح","skill":"search|restaurants|travel|events|shopping|writing|summaries|budget|payments|none","intent":"search|compare|book|pay|transfer|question|other","status":"clarifying|ready_to_search|ready_for_confirmation|not_supported","presentation":"chat|visual_cards","searchQuery":"عبارة البحث أو فارغ","missing":["معلومة ناقصة"],"plan":["خطوة 1","خطوة 2"]}`;

function cleanMessages(value) {
  if (!Array.isArray(value) || value.length < 1) throw Object.assign(new Error('اكتب رسالة للتجربة'), { status: 400 });
  const messages = value.slice(-MAX_TURNS).map(message => ({ role: message?.role === 'assistant' ? 'assistant' : 'user', content: typeof message?.content === 'string' ? message.content.trim() : '' }));
  if (messages.some(message => !message.content || message.content.length > MAX_CHARS)) throw Object.assign(new Error('الرسالة يجب أن تكون بين 1 و1600 حرف'), { status: 400 });
  return messages;
}
function fallback() { return { reply: 'ممكن توضّح لي وش تقصد؟', skill: 'none', intent: 'other', status: 'clarifying', presentation: 'chat', searchQuery: '', missing: ['تفاصيل الطلب'], plan: [] }; }
function normalizePlan(value) {
  const safe = typeof value === 'object' && value ? value : {};
  const result = fallback();
  result.reply = typeof safe.reply === 'string' && safe.reply.trim() ? safe.reply.trim().slice(0, 1400) : result.reply;
  result.skill = ['search', 'restaurants', 'travel', 'events', 'shopping', 'writing', 'summaries', 'budget', 'payments', 'none'].includes(safe.skill) ? safe.skill : 'none';
  result.intent = ['search', 'compare', 'book', 'pay', 'transfer', 'question', 'other'].includes(safe.intent) ? safe.intent : 'other';
  result.status = ['clarifying', 'ready_to_search', 'ready_for_confirmation', 'not_supported'].includes(safe.status) ? safe.status : 'clarifying';
  result.presentation = ['chat', 'visual_cards'].includes(safe.presentation) ? safe.presentation : 'chat';
  result.searchQuery = typeof safe.searchQuery === 'string' ? safe.searchQuery.trim().slice(0, 500) : '';
  result.missing = Array.isArray(safe.missing) ? safe.missing.filter(item => typeof item === 'string').slice(0, 4) : [];
  result.plan = Array.isArray(safe.plan) ? safe.plan.filter(item => typeof item === 'string').slice(0, 5) : [];
  return result;
}
export async function agentLabReply(input, env = process.env, fetcher = fetch, studio = undefined) {
  const messages = cleanMessages(input?.messages);
  const current = messages.at(-1).content;
  const english = !/[\p{Script=Arabic}]/u.test(current);
  if (greetingRx.test(current) || identityRx.test(current)) {
    const introduced = messages.slice(0,-1).some(m=>m.role==='assistant' && /مساعدك الشخصي من ري باي|personal assistant from RePay/i.test(m.content));
    return simpleReply(identityRx.test(current)||!introduced ? (english?INTRO_EN:INTRO_AR) : (english?'Hey! What can I help you with?':'هلا! وش تحتاج؟'));
  }
  const location = localContext(messages);
  const userLocal = (localRx.test(current) && /(?:ابي|أبي|ابغى|أبغى|ودي|احتاج|أحتاج|دور|ابحث|أبحث|وين|وينه|رشح|اقترح|أفضل|افضل|أقرب|اقرب|في|near|find|recommend|best|looking for)/iu.test(current)) || (cityMatches(current).length>0 && messages.slice(-3,-1).some(m=>m.role==='user'&&localRx.test(m.content)));
  if (userLocal && (location.ambiguous || !location.city)) return simpleReply(locationPrompt(current),'clarifying');
  // The lab speaks the OpenAI-compatible protocol. The chosen model host is
  // configuration, so changing providers never changes an agent skill or UI.
  const config = normalizeAgentStudio(studio);
  const protocol = config.model.protocol || env.AGENT_MODEL_PROTOCOL || 'openai-compatible';
  const apiKey = env.AGENT_MODEL_API_KEY || '';
  const baseUrl = (config.model.baseUrl || env.AGENT_MODEL_BASE_URL || '').replace(/\/$/, '');
  const model = config.model.name || env.AGENT_MODEL_NAME || '';
  if (protocol !== 'openai-compatible') throw Object.assign(new Error('بروتوكول النموذج غير مدعوم في المختبر حاليًا'), { status: 503 });
  if (!apiKey || !baseUrl || !model) throw Object.assign(new Error('أكمل AGENT_MODEL_API_KEY و AGENT_MODEL_BASE_URL و AGENT_MODEL_NAME لتفعيل مختبر الوكيل'), { status: 503 });
  const response = await fetcher(baseUrl + '/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, temperature: 0.35, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: systemPrompt + '\n\nإعدادات الاستديو الحالية:\n' + studioPrompt(config) }, ...messages] }) });
  if (!response.ok) throw Object.assign(new Error('تعذر على نموذج الوكيل الرد الآن'), { status: 502 });
  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw Object.assign(new Error('استجابة الوكيل غير صالحة'), { status: 502 });
  let plan;
  try { plan = normalizePlan(JSON.parse(content)); } catch { return fallback(); }
  if (SEARCHABLE_SKILLS.has(plan.skill) && plan.status === 'ready_to_search') {
    const local = userLocal || ['restaurants','events'].includes(plan.skill) || localRx.test(plan.searchQuery);
    if (local && (location.ambiguous || !location.city)) return simpleReply(locationPrompt(current),'clarifying');
    let query = plan.searchQuery || current;
    if (local) {
      // Do not execute a model query containing a different city. Reconstruct
      // from the user's messages instead; explicit city wins over history.
      if (cityMatches(query).some(city=>city!==location.city)) {
        query = current;
        if (!localRx.test(query)) {
          const subject = messages.slice(-5,-1).reverse().find(m=>m.role==='user' && localRx.test(m.content));
          if (subject && !cityMatches(subject.content).some(city=>city!==location.city)) query=subject.content+' '+current;
        }
      }
      if (!cityMatches(query).includes(location.city)) query += ' '+location.city.ar;
    }
    let search;
    try {
      search = await webSearch({query,country:local?location.city.country:config.search.defaultCountry},env,fetcher);
    } catch (error) {
      if (!local) throw error;
      search = {state:'unavailable',provider:'firecrawl',results:[]};
    }
    if (local) {
      const {city} = location;
      // A city mention in a search result's title, URL or snippet is mandatory.
      // Filter ambiguous listings as well as results for any other city.
      const results = search.results.filter(r=>{
        const matched = cityMatches([r.title,r.description,r.url].join(' '));
        return matched.includes(city) && matched.every(c=>c===city);
      }).slice(0,2);
      plan.reply = english
        ? (results.length ? 'Here are matches in '+city.en+'. You can also check Google Maps.' : 'I couldn’t verify specific places in '+city.en+' yet. Here is a Google Maps search for your location.')
        : (results.length ? 'هذي خيارات لطلبك في '+city.ar+'، وتقدر تشوف المزيد على خرائط Google.' : 'ما تأكدت من أماكن محددة في '+city.ar+' للحين، هذا رابط البحث في خرائط Google.');
      plan.search = {...search,state:'complete',results:[...results,mapsResult(query,city)]};
      plan.presentation='visual_cards';
      return plan;
    }
    plan.search = search;
    if (search.state === 'complete') {
      plan.presentation = 'visual_cards';
      if (!search.results.length) plan.reply = 'ما لقيت نتائج موثقة مطابقة الآن. تبي أوسع البحث أو نغيّر المدينة؟';
    } else if (search.state === 'not_configured') {
      plan.reply = 'مهارة البحث جاهزة، لكن مزوّد البحث لم يُفعّل في بيئة التشغيل بعد.';
    }
  }
  return plan;
}

