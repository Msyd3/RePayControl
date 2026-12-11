import { agentSkills } from './agent-skills.mjs';
import { companyKnowledge, trustedSaudiSources } from './agent-policy.mjs';

const maxText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const list = (value, limit, itemLimit) => Array.isArray(value) ? value.map(item => maxText(item, itemLimit)).filter(Boolean).slice(0, limit) : [];
const validUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.toString().replace(/\/$/, '') : ''; } catch { return ''; } };

export const defaultAgentStudio = () => ({
  version: 1,
  model: { protocol: 'openai-compatible', baseUrl: '', name: '' },
  personality: {
    name: 'وكيل ري باي',
    tone: 'ودود وواضح ومختصر',
    languages: 'يفهم العربية والإنجليزية والمزج بينهما. يرد بلغة آخر رسالة، ويغيّر اللغة فورًا دون فقدان السياق.',
    emoji: 'استخدم إيموجي واحدًا أو اثنين فقط عندما يخدمان المعنى.',
  },
  instructions: 'افهم الهدف قبل اقتراح التنفيذ. اسأل فقط عن المعلومات الناقصة. ابحث في مصادر موثوقة داخل السعودية افتراضيًا، واعرض مصدر كل معلومة متغيرة. لا تدّع تنفيذ دفع أو حجز أو طلب أو إرسال رسالة. إذا احتاج الطلب حسابًا، اشرح للمستخدم ما يحتاج ربطه ولماذا.',
  knowledge: { approved: [...companyKnowledge], restricted: ['لا تذكر أي تفاصيل داخلية أو مفاتيح أو بيانات مستخدمين أو خطط غير معلنة.'] },
  search: { defaultCountry: 'SA', preferredSites: [...trustedSaudiSources], allowedCountries: ['SA'] },
  skills: Object.fromEntries(agentSkills.map(skill => [skill.id, skill.status === 'ready'])),
  memory: { enabled: true, policy: 'تذكّر تفضيلات المستخدم المفيدة فقط بعد موافقته. لا تحفظ بيانات بطاقات أو رموز أو كلمات مرور.' },
  security: { approval: 'أي دفع أو حجز أو تحويل يحتاج ملخصًا واضحًا وموافقة صريحة من المستخدم قبل التنفيذ.', forbidden: 'لا تطلب رقم البطاقة أو CVV أو رمز التحقق أو كلمة المرور أو بيانات الدخول.' },
});

export function normalizeAgentStudio(raw) {
  const fallback = defaultAgentStudio();
  const input = raw && typeof raw === 'object' ? raw : {};
  const model = input.model && typeof input.model === 'object' ? input.model : {};
  const personality = input.personality && typeof input.personality === 'object' ? input.personality : {};
  const knowledge = input.knowledge && typeof input.knowledge === 'object' ? input.knowledge : {};
  const search = input.search && typeof input.search === 'object' ? input.search : {};
  const memory = input.memory && typeof input.memory === 'object' ? input.memory : {};
  const security = input.security && typeof input.security === 'object' ? input.security : {};
  const skills = input.skills && typeof input.skills === 'object' ? input.skills : {};
  return {
    version: 1,
    model: { protocol: model.protocol === 'openai-compatible' ? model.protocol : fallback.model.protocol, baseUrl: validUrl(model.baseUrl), name: maxText(model.name, 160) },
    personality: {
      name: maxText(personality.name, 80) || fallback.personality.name,
      tone: maxText(personality.tone, 600) || fallback.personality.tone,
      languages: maxText(personality.languages, 1000) || fallback.personality.languages,
      emoji: maxText(personality.emoji, 400) || fallback.personality.emoji,
    },
    instructions: maxText(input.instructions, 8000) || fallback.instructions,
    knowledge: { approved: list(knowledge.approved, 60, 700), restricted: list(knowledge.restricted, 60, 700) },
    search: { defaultCountry: /^[A-Z]{2}$/.test(search.defaultCountry) ? search.defaultCountry : fallback.search.defaultCountry, preferredSites: list(search.preferredSites, 40, 160).length ? list(search.preferredSites, 40, 160) : fallback.search.preferredSites, allowedCountries: list(search.allowedCountries, 20, 2).filter(country => /^[A-Z]{2}$/.test(country)) || fallback.search.allowedCountries },
    skills: Object.fromEntries(agentSkills.map(skill => [skill.id, skills[skill.id] === true])),
    memory: { enabled: memory.enabled !== false, policy: maxText(memory.policy, 1200) || fallback.memory.policy },
    security: { approval: maxText(security.approval, 1200) || fallback.security.approval, forbidden: maxText(security.forbidden, 1200) || fallback.security.forbidden },
  };
}

export function studioPrompt(config) {
  const s = normalizeAgentStudio(config);
  const enabledSkills = agentSkills.filter(skill => s.skills[skill.id]).map(skill => `- ${skill.id}: ${skill.name} — ${skill.description}`).join('\n') || '- لا توجد مهارة مفعلة حاليًا.';
  return `هوية الوكيل: ${s.personality.name}
النبرة: ${s.personality.tone}
اللغات: ${s.personality.languages}
الإيموجي: ${s.personality.emoji}

تعليمات المدير:
${s.instructions}

معرفة مسموح قولها:
${s.knowledge.approved.map(item => `- ${item}`).join('\n') || '- لا توجد معرفة مضافة.'}

معلومات ممنوع قولها:
${s.knowledge.restricted.map(item => `- ${item}`).join('\n') || '- لا توجد قيود إضافية.'}

البحث: افتراضيًا ${s.search.defaultCountry}. المصادر ذات الأولوية: ${s.search.preferredSites.join('، ') || 'خدمات تعمل في الدولة الافتراضية'}. الدول المسموح بها: ${s.search.allowedCountries.join('، ')}. لا تعتبر أي نتيجة تأكيدًا للحجز أو الشراء.

المهارات المفعلة:
${enabledSkills}

الذاكرة: ${s.memory.enabled ? 'مفعلة' : 'متوقفة'} — ${s.memory.policy}
الموافقة: ${s.security.approval}
الممنوع: ${s.security.forbidden}`;
}
