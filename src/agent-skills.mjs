// The RePay agent is one orchestrator. Sectors are added as skills instead of
// becoming separate agents, so conversation, policy and approval stay uniform.
export const agentSkills = [
  { id: 'search', name: 'البحث والمقارنة', status: 'ready', defaultRegion: 'SA', presentation: 'visual_cards', description: 'يبحث عبر مزوّد قابل للاستبدال داخل السعودية افتراضيًا، ويعرض نتائج موثقة كبطاقات.' },
  { id: 'restaurants', name: 'المطاعم', status: 'ready', description: 'يبحث ويقارن المطاعم والتوصيل داخل السعودية؛ لا ينفذ حجزًا أو طلبًا.' },
  { id: 'travel', name: 'السفر والإقامة', status: 'ready', description: 'يبحث ويقارن الرحلات والفنادق؛ لا ينفذ الحجز أو الدفع.' },
  { id: 'events', name: 'الفعاليات', status: 'ready', description: 'يبحث عن الفعاليات والتذاكر ومعلومات المنظم؛ لا يشتري التذاكر.' },
  { id: 'shopping', name: 'التسوّق', status: 'ready', description: 'يقارن المنتجات والأسعار والمتاجر؛ لا يضيف للسلة أو يشتري.' },
  { id: 'bookings', name: 'تجهيز الحجوزات', status: 'ready', description: 'يبحث عن الخيارات والأسعار والشروط وروابط الجهات؛ التأكيد لدى المزود فقط.' },
  { id: 'orders', name: 'تجهيز الطلبات', status: 'ready', description: 'يبحث عن المنتجات والطعام والخدمات وروابط التجار؛ لا يرسل طلبًا أو يخصم مبلغًا.' },
  { id: 'writing', name: 'الكتابة والترجمة', status: 'ready', description: 'يكتب ويراجع ويترجم بالنبرة واللغة التي يطلبها المستخدم.' },
  { id: 'summaries', name: 'التلخيص', status: 'ready', description: 'يلخّص النصوص والمحتوى الذي يرسله المستخدم؛ رفع وتحليل الملفات سيضاف لاحقًا.' },
  { id: 'budget', name: 'الميزانية', status: 'ready', description: 'ينظم الأرقام التي يشاركها المستخدم ويقارن الخيارات؛ لا يصل للحسابات البنكية.' },
  { id: 'payments', name: 'الدفع', status: 'planned', description: 'ينشئ طلب دفع ثم يطلب موافقة صريحة؛ لا يحتفظ ببيانات البطاقة.' },
];

export function skillBrief() {
  return agentSkills.map(skill => `- ${skill.id}: ${skill.name} (${skill.status}) — ${skill.description}`).join('\n');
}
