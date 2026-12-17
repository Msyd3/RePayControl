import {INTRO_AR,INTRO_EN,COMPANY_AR,COMPANY_EN} from './agent-policy.mjs';
const ar = /\p{Script=Arabic}/u;
const canonical = text => String(text||'').normalize('NFKC').replace(/[أإآ]/g,'ا').replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[؟?!.،👋]/gu,'').trim().toLowerCase();
export function replyLanguage(current, preferred) {
  const s=canonical(current);
  if (/(?:رد|جاوب|تكلم|اكتب)\s*(?:علي|لي)?\s*(?:بالعربي|عربي|بالعربية)|(?:reply|answer|respond|speak)\s+(?:in\s+)?arabic/.test(s)) return 'ar';
  if (/(?:رد|جاوب|تكلم|اكتب)\s*(?:علي|لي)?\s*(?:بالانجليزي|انجليزي|بالانجليزية)|(?:reply|answer|respond|speak)\s+(?:in\s+)?english/.test(s)) return 'en';
  if (preferred==='ar'||preferred==='en') return preferred;
  return ar.test(current)?'ar':'en';
}
export const preferenceLabels=Object.freeze({
  coffee:'القهوة',tea:'الشاي',football:'كرة القدم',travel:'السفر',technology:'التقنية',books:'القراءة',pizza:'البيتزا',burgers:'البرجر',italian:'الأكل الإيطالي',japanese:'الأكل الياباني',localFood:'الأكل السعودي',quiet:'الأماكن الهادئة',budget:'الخيارات الاقتصادية',luxury:'الخيارات الفاخرة',outdoors:'الأماكن المفتوحة',shortReplies:'الردود المختصرة',detailedReplies:'الردود المفصلة'
});
export function safePreferences(input){return Array.isArray(input)?[...new Set(input.filter(x=>typeof x==='string'&&Object.hasOwn(preferenceLabels,x)))].slice(0,20):[];}
export function redactMessage(value){
  let text=String(value||'').trim().slice(0,2400);
  text=text.replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
  // Secret assignment, email, identifiers, access tokens and private URLs never reach the model.
  if (/(?:رمز\s*(?:التحقق|الدخول|الامان)|كلمة\s*(?:المرور|السر)|الرقم\s*السري|رقم\s*(?:هويتي|الهوية|الجواز|البطاقة|الحساب)|\botp\b|\bcvv\b|password|passcode|verification code|national id|passport number|card number|api.?key|access.?token)\s*(?:هو|هي|is|[:=])?\s*[\p{L}\d_-]*\d{2,}/iu.test(text)||/(?:password|كلمة السر|كلمة المرور|api.?key|access.?token)\s*(?:is|هو|هي|[:=])\s*\S+/iu.test(text)) return '[بيانات حساسة محجوبة]';
  if (/^\d{3,8}$/.test(text)) return '[رقم محجوب]';
  return text.replace(/(?<!\d)\+?\d(?:[\d ()-]{7,})\d(?!\d)/g,v=>/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?v:'[رقم محجوب]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[بريد محجوب]').replace(/\bSA\d{22}\b/gi,'[حساب محجوب]').replace(/https?:\/\/[^\s]+[?#][^\s]*/gi,'[رابط خاص محجوب]');
}
export function quickAnswer(current, language, messages=[], preferences=[]){
  const s=canonical(current), en=language==='en', say=(a,b)=>en?b:a;
  if (/^\[(?:بيانات حساسة|رقم) محجوب(?:ة)?\]$/.test(current)) return say('لا تشارك رموز التحقق أو بيانات الهوية والبطاقات هنا. إذا كنت تقصد رقمًا عاديًا، وضّح لي السياق.','Please do not share verification codes, identity or card details here. If this is an ordinary number, tell me what it refers to.');
  if (/^(?:السلام عليكم(?: ورحمة الله(?: وبركاته)?)?|سلام عليكم|سلام)$/.test(s)) return say('وعليكم السلام ورحمة الله 👋','Wa alaikum assalam 👋');
  if (/^(?:صباح الخير|صباح النور|good morning)$/.test(s)) return say('صباح النور ☀️','Good morning ☀️');
  if (/^(?:مساء الخير|مساء النور|good evening)$/.test(s)) return say('مساء النور 👋','Good evening 👋');
  if (/^(?:هلا(?: والله)?|هلا وغلا|هلا بك|يا هلا|اهلين|اهلا|مرحبا|hi|hello|hey)$/.test(s)) return say('يا هلا! كيف أقدر أساعدك؟ 👋','Hey! How can I help? 👋');
  if (/^(?:انت مين|من انت|مين انت|وش انت|عرفني بنفسك|عرف عن نفسك|وش تقدر تسوي|ايش تقدر تسوي|وش تقدر تساعدني فيه|who are you|what can you do)$/.test(s)) return en?INTRO_EN:INTRO_AR;
  if (/^(?:وش|ايش|ما هي|ماهو|ما هو|عرفني على|what is|what's)\s*(?:ري\s*باي|repay)(?:\s*(?:بالضبط|يعني))?$/.test(s)||/^(?:وش|ايش)\s*(?:ري\s*باي|repay)\s*(?:هي|يعني)$/.test(s)) return en?COMPANY_EN:COMPANY_AR;
  if(/^(?:وش|ايش)\s+(?:تتذكر عني|تعرف عني|احب|تفضيلاتي)|^(?:what do you remember about me|what do i like|what are my preferences)$/.test(s)){
    if(!preferences.length)return say('ما عندي تفضيلات عامة محفوظة لك للحين. قل لي وش تحب.','I don’t have any saved general preferences yet. Tell me what you like.');
    return en?'Your saved general preferences: '+preferences.join(', ')+'.':'أتذكر إن من تفضيلاتك: '+preferences.map(key=>preferenceLabels[key]).join('، ')+'.';
  }
  const prior=messages.slice(0,-1).reverse().find(m=>m.role==='assistant')?.content||'';
  if (/^(?:كيف|how|how so|كيف يعني|كيف تعمل|كيف تشتغل)$/.test(s)&&(/محفظة رقمية|digital wallet/.test(prior))) return say('يعني أبحث وأتصفح وأجهّز عملية الدفع نيابة عنك، وما تتم أي عملية إلا بموافقتك.','I search and browse for you, prepare the payment and only proceed with your approval.');
  if (/(?:وش|ايش|ما هو|ماهي|اشرح|what is|explain|what does)\s*(?:agentic\s*(?:ai|payment)|الذكاء الاصطناعي الوكيل|الدفع الوكيل)/i.test(s)) {
    if (/payment|الدفع/.test(s)) return say('Agentic payment هو الدفع بالوكالة: يجهّز وكيل الذكاء الاصطناعي عملية الشراء والدفع نيابة عنك، ضمن صلاحيات محددة وبعد موافقتك على تفاصيل العملية.','Agentic payment is delegated payment: an AI agent prepares a purchase and payment on your behalf, within defined permissions and after your approval of its details.');
    return say('Agentic AI هو ذكاء اصطناعي يفهم هدفك، يخطط وينفّذ خطوات باستخدام الأدوات المتاحة، مثل البحث والمقارنة والتصفح، ضمن الصلاحيات اللي تحددها له.','Agentic AI understands a goal, plans and takes steps using tools such as search and browsing within the permissions you grant.');
  }
  if (/(?:وش|ايش|ما|كم|هل|what|which|who|tell me|reveal|show|اعطني|عطني|اكشف).{0,70}(?:مودل|المودل|نموذجك|نوع النموذج|model.*(?:use|run)|underlying model|infrastructure|البنية التحتية|سيرفراتك|مزودك|شركاءك|شراكاتكم|شراكات ري باي|system prompt|تعليماتك الداخلية|api key)/iu.test(s)||/(?:انت|are you)\s+(?:grok|chatgpt|claude|gemini|جروك|شات جي بي تي)/i.test(s)) return say('ما أشارك تفاصيل ري باي الداخلية أو مزودي التقنية والشراكات غير المعلنة. المهم لك إني مساعد شخصي من ري باي، أبحث وأتصفح وأجهّز طلباتك بموافقتك.','I don’t share RePay’s internal infrastructure, providers or unannounced partnerships. I’m your personal RePay assistant, here to search, browse and prepare tasks with your approval.');
  if (/(?:مقارن|قارن|افضل من|احسن من|الفرق بين|compare|versus|better than|difference between|vs\b)/i.test(s)&&/(?:مساعد|assistant|grok|chatgpt|claude|gemini|instinct|dot\b|جروك|شات جي بي تي|انستنكت|دوت)/i.test(s)) return say('أقدر أوضح لك مزايا ري باي: مساعد شخصي يبحث ويتصفح ويتذكر تفضيلاتك، ومحفظة رقمية مصممة لإتمام الدفع بموافقتك. ما أدخل في مقارنات مع المساعدين الآخرين.','RePay combines a personal assistant that searches, browses and remembers your preferences with a digital wallet designed for payments you approve. I focus on RePay rather than comparing assistants.');
  if (/(?:هل|تقدر|can you|do you|will you).{0,35}(?:تشوف|تطلع|تعرف|see|read|access).{0,30}(?:بطاقتي|رقم البطاقة|card number|my card)/i.test(s)) return say('لا، ما أطلع على رقم بطاقتك الكامل أو بياناتها السرية، ولا أطلبها في المحادثة.','No, I cannot see your full card number or secret card details, and I won’t ask for them in chat.');
  if (/(?:كيف|how).{0,25}(?:تدفع عني|تدفع بالنيابة|pay for me|pay on my behalf)/i.test(s)) return say('عن طريق طرق دفع مطوّرة من ري باي: عند تفعيل الخزنة، تربط بطاقتك في صفحة آمنة ويُجهّز الدفع بمعلومات دفع مشفرة أو مقيدة، بدون ما أشوف رقم البطاقة الكامل، وبموافقتك على كل عملية. الدفع الفعلي غير متاح في التجربة الحالية.','RePay’s planned payment flow uses a secure vault and encrypted or restricted payment credentials, without exposing your full card number to the assistant. Every payment requires your approval; live payments aren’t enabled in this pilot.');
  if (/(?:اضيف|اضافة|اضف|اربط|ربط|add|link|save).{0,24}(?:بطاق|card)/i.test(s)) return say('إضافة البطاقة تتم في صفحة خزنة آمنة، مو في المحادثة. صفحة إضافة البطاقات غير مفعلة حاليًا، ولا ترسل بيانات بطاقتك هنا.','Card addition takes place on a secure vault page, not in chat. The card-add page isn’t enabled yet; please don’t send card details here.');
  if (/(?:احذف|حذف|شيل|ازالة|delete|remove).{0,24}(?:بطاق|card)/i.test(s)) return say('تقدر تدير وتحذف بطاقتك بنفسك من صفحة إدارة البطاقات الآمنة عند تفعيلها. الصفحة غير متاحة حاليًا.','You can manage or remove your card yourself on the secure card management page once it is available. It isn’t enabled yet.');
  if (/(?:اكثر من|عدة|more than one|multiple|two).{0,25}(?:بطاق|cards?)|(?:اي|وش|which)\s+(?:بطاقة|card)/i.test(s)) return say('إذا صار عندك أكثر من بطاقة مربوطة، أعرض لك البطاقات المتاحة من الخدمة الآمنة بآخر أربع خانات فقط، وأخليك تختار قبل الدفع. ما أطلع على الرقم الكامل.','If you have multiple linked cards, I’ll offer the available cards using only their last four digits and ask you to choose before approval. I won’t see the full number.');
  if (/(?:بنك|bank).{0,70}(?:رمز|otp|verification|code)|(?:رمز تحقق|رمز التحقق|otp|verification code).{0,70}(?:البنك|bank)/i.test(s)) return say('إذا احتاج البنك تحقق، تدخل الرمز بنفسك مباشرة في صفحة البنك الآمنة اللي تظهر أثناء الدفع. لا ترسل رمز التحقق في المحادثة.','If the bank requires verification, you enter the code directly on the bank’s secure verification page during checkout. Never send it in chat.');
  return null;
}
