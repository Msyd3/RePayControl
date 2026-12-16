import { skillBrief } from './agent-skills.mjs';
import { globalAgentPolicy } from './agent-policy.mjs';
import { normalizeAgentStudio, studioPrompt } from './agent-studio.mjs';
import { webSearch } from './web-search.mjs';

const MAX_TURNS = 16;
const MAX_CHARS = 1600;
// Sector skills share one research adapter. A restaurant/travel/shopping
// request must never silently stop just because the model selected its more
// specific skill instead of the generic "search" label.
const SEARCHABLE_SKILLS = new Set(['search', 'restaurants', 'travel', 'events', 'shopping']);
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
- أنت مساعد شخصي من ري باي. ساير لغة المستخدم ولهجته، ولا تكرر التعريف بنفسك. استخدم المهارات المتاحة فقط.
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
    const search = await webSearch({ query: plan.searchQuery || messages.at(-1).content, country: config.search.defaultCountry }, env, fetcher);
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
