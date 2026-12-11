// The RePay agent is one orchestrator. Sectors are added as skills instead of
// becoming separate agents, so conversation, policy and approval stay uniform.
export const agentSkills = [
  { id: 'search', name: 'البحث والمقارنة', status: 'ready', defaultRegion: 'SA', presentation: 'visual_cards', description: 'يبحث عبر مزوّد قابل للاستبدال داخل السعودية افتراضيًا، ويعرض نتائج موثقة كبطاقات.' },
  { id: 'restaurants', name: 'المطاعم والحجوزات', status: 'planned', description: 'يجمع الوقت والمدينة وعدد الأشخاص قبل ربط مزود الحجز.' },
  { id: 'travel', name: 'السفر والإقامة', status: 'planned', description: 'يجمع الوجهة والتواريخ والمسافرين قبل ربط مزودي السفر.' },
  { id: 'payments', name: 'الدفع', status: 'planned', description: 'ينشئ طلب دفع ثم يطلب موافقة صريحة؛ لا يحتفظ ببيانات البطاقة.' },
];

export function skillBrief() {
  return agentSkills.map(skill => `- ${skill.id}: ${skill.name} (${skill.status}) — ${skill.description}`).join('\n');
}
