'use strict';

window.setupAgentLab = api => {
  const link = document.querySelector('#open-agent-lab');
  const page = document.querySelector('#agent-lab');
  const dashboard = document.querySelector('#dashboard-view');
  if (!link || !page || !dashboard) return;
  const messages = [];
  const $ = selector => page.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const statusLabel = { clarifying:'يحتاج توضيح', ready_to_search:'جاهز للبحث', ready_for_confirmation:'جاهز للتأكيد', not_supported:'خارج النطاق' };
  const skillLabel = { search:'البحث والمقارنة', restaurants:'المطاعم والحجوزات', travel:'السفر والإقامة', payments:'الدفع', none:'—' };
  function renderPlan(plan) {
    $('#agent-lab-plan').innerHTML = `<div class="agent-plan-heading"><span>فهم الوكيل</span><b>${esc(statusLabel[plan?.status] || 'بانتظار تجربة')}</b></div>` +
      (plan ? `<dl><div><dt>المهارة</dt><dd>${esc(skillLabel[plan.skill] || plan.skill)}</dd></div><div><dt>النية</dt><dd>${esc(plan.intent)}</dd></div>${plan.missing?.length ? `<div><dt>المطلوب منك</dt><dd>${plan.missing.map(esc).join('، ')}</dd></div>` : ''}</dl>` : '') +
      (plan?.plan?.length ? `<ol>${plan.plan.map(step => `<li>${esc(step)}</li>`).join('')}</ol>` : '<p>اكتب طلبًا مثل: «أبي أبحث عن مطعم إيطالي لشخصين في الرياض».</p>');
  }
  function renderMessages() { const host = $('#agent-lab-messages'); host.innerHTML = messages.map(message => `<article class="agent-message" data-role="${message.role}"><span>${message.role === 'user' ? 'أنت' : 'وكيل ري باي'}</span><p>${esc(message.content)}</p></article>`).join(''); host.scrollTop = host.scrollHeight; }
  function open() { location.hash = 'agent-lab'; dashboard.hidden = true; page.hidden = false; link.setAttribute('aria-current', 'page'); $('#agent-lab-input').focus(); }
  function close() { if (location.hash === '#agent-lab') history.replaceState(null, '', location.pathname + location.search); page.hidden = true; dashboard.hidden = false; link.removeAttribute('aria-current'); }
  async function send(text) {
    messages.push({ role:'user', content:text }); renderMessages();
    const input = $('#agent-lab-input'), button = $('#agent-lab-send'); button.disabled = true; input.disabled = true; $('#agent-lab-error').textContent = '';
    try { const plan = await api('/api/agent-lab/messages', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({messages}) }); messages.push({ role:'assistant', content:plan.reply }); renderMessages(); renderPlan(plan); }
    catch (error) { $('#agent-lab-error').textContent = error.message; }
    finally { button.disabled = false; input.disabled = false; input.focus(); }
  }
  link.addEventListener('click', event => { event.preventDefault(); open(); });
  $('#agent-lab-back').addEventListener('click', close);
  $('#agent-lab-reset').addEventListener('click', () => { messages.length = 0; renderMessages(); renderPlan(); $('#agent-lab-error').textContent = ''; });
  $('#agent-lab-form').addEventListener('submit', event => { event.preventDefault(); const input=$('#agent-lab-input'); const text=input.value.trim(); if (!text || input.disabled) return; input.value=''; void send(text); });
  window.addEventListener('hashchange', () => { if (location.hash === '#agent-lab') open(); else if (!page.hidden) close(); });
  renderPlan(); if (location.hash === '#agent-lab') open();
};
