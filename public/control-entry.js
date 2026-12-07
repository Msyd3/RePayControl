'use strict';

function normalizeControlDigits(input) {
  const value = input.value
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  if (value === input.value) return;
  const {selectionStart, selectionEnd, selectionDirection} = input;
  input.value = value;
  if (selectionStart !== null && selectionEnd !== null) input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
}

function setupControlLogin() {
  const form = document.querySelector('#login-form');
  const email = document.querySelector('#login-email');
  const password = document.querySelector('#password');
  const passwordField = document.querySelector('#login-password-field');
  const invitation = new URLSearchParams(location.hash.slice(1));
  if (invitation.has('team-activation') || invitation.has('team-key')) {
    email.value = invitation.get('email') ?? '';
    history.replaceState(null, '', location.pathname + location.search);
  }

  const changeSheet = document.createElement('dialog');
  changeSheet.className = 'workspace-sheet team-password-sheet';
  changeSheet.setAttribute('aria-labelledby', 'team-password-title');
  changeSheet.innerHTML = `<form>
    <header><h2 id="team-password-title">تغيير كلمة المرور</h2><button type="button" aria-label="إغلاق">×</button></header>
    <label>كلمة المرور الجديدة (5 أرقام)<input name="replacement" type="password" dir="ltr" autocomplete="new-password" inputmode="numeric" minlength="5" maxlength="5" pattern="[0-9]{5}" required></label>
    <p role="alert" class="workspace-sheet-error"></p>
    <button class="primary" type="submit">حفظ ودخول</button>
  </form>`;
  document.body.append(changeSheet);
  const changeForm = changeSheet.querySelector('form');
  const replacement = changeForm.elements.replacement;
  const changeSubmit = changeForm.querySelector('[type=submit]');
  const changeError = changeForm.querySelector('[role=alert]');
  let enrollment;

  changeSheet.querySelector('header button').onclick = () => { if (!changeSubmit.disabled) changeSheet.close(); };
  changeSheet.addEventListener('cancel', event => { if (changeSubmit.disabled) event.preventDefault(); });
  changeSheet.onclose = () => { replacement.value = ''; enrollment = undefined; };
  replacement.addEventListener('input', () => normalizeControlDigits(replacement));
  password.addEventListener('input', () => normalizeControlDigits(password));
  email.addEventListener('input', () => {
    password.inputMode = 'numeric';
    passwordField.hidden = true;
    password.required = false;
    password.value = '';
  });

  async function signIn(data) {
    const origin = window.REPAY_DATAROOM_API_ORIGIN ?? window.REPAY_CONTROL_API_ORIGIN ?? '';
    const response = await fetch(origin + '/api/dataroom/login', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data),
    });
    const session = await response.json();
    if (!response.ok) throw Error(session.error || 'تعذر تسجيل الدخول');
    return session;
  }

  function enterWorkspace(session) {
    if (!session.token) throw Error('تعذر تسجيل الدخول');
    sessionStorage.setItem('repay-control-session', session.token);
    if (session.role === 'dataroom') location.replace('/dataroom/');
    else {
      if (session.role === 'team') history.replaceState(null, '', '/#workspace');
      location.reload();
    }
  }

  changeForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!enrollment || changeSubmit.disabled) return;
    changeSubmit.disabled = true;
    changeError.textContent = '';
    try {
      const session = await signIn({...enrollment, newPassword:replacement.value});
      if (changeSheet.open) enterWorkspace(session);
    } catch (error) {
      changeError.textContent = error.message;
    } finally {
      changeSubmit.disabled = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    const status = document.querySelector('#login-error');
    button.disabled = true;
    status.textContent = '';
    const enteredEmail = email.value.trim();
    try {
      const data = {email:enteredEmail, password:passwordField.hidden ? undefined : password.value};
      const session = await signIn(data);
      if (email.value.trim() !== enteredEmail) return;
      if (session.requiresPasswordChange) {
        enrollment = data;
        password.value = '';
        replacement.value = '';
        changeError.textContent = '';
        changeSheet.showModal();
        replacement.focus();
        return;
      }
      if (session.requiresPassword) {
        password.inputMode = session.teamLogin ? 'text' : 'numeric';
        passwordField.hidden = false;
        password.required = true;
        password.focus();
        return;
      }
      password.value = '';
      enterWorkspace(session);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

if (document.querySelector('#login-form')) setupControlLogin();

window.setupControlInvitations = api => {
  const trigger = document.getElementById('open-invites');
  const template = document.createElement('template');
  template.innerHTML = `<dialog id="room-invites" class="invites-dialog" aria-labelledby="invites-title">
<header><h2 id="invites-title">الصلاحيات</h2><form method="dialog"><button class="invite-close" aria-label="إغلاق">×</button></form></header>
<form id="invite-form">
<label>البريد الإلكتروني <input name="email" type="email" dir="ltr" required></label>
<label>الصلاحية <select name="role"><option value="dataroom">البيانات</option><option value="viewer">متصفح</option><option value="team">فريق</option><option value="admin">مدير</option></select></label>
<label id="invite-duration-field">مدة الوصول <select name="days"><option value="7">7 أيام</option><option value="14">14 يومًا</option><option value="30">30 يومًا</option></select></label>
<label id="invite-name-field" hidden>اسم عضو الفريق (اختياري)<input name="displayName" maxlength="80" dir="auto" disabled></label>
<label id="invite-phone-field" hidden>جوال الفريق للربط (اختياري)<input type="tel" name="phone" maxlength="32" dir="ltr" disabled></label>
<button class="invite-submit">إضافة دعوة</button>
</form>
<p id="invite-status" role="status"></p><ul id="invite-list"></ul>
</dialog>`;
  document.body.append(template.content);
  const $ = id => document.getElementById(id);

  const roleLabels = {dataroom: 'البيانات', viewer: 'متصفح', team: 'فريق', admin: 'مدير'};
  const expiryFormat = new Intl.DateTimeFormat('en-GB', {numberingSystem: 'latn', timeZone: 'Asia/Riyadh', day: '2-digit', month: '2-digit', year: 'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const defaultMessage = 'مرحبًا،\n\nتمت دعوتك من قبل المدير للوصول إلى منصة OS من ري باي المالية . افتح الرابط وسجّل الدخول باستخدام البريد الإلكتروني اللي وصلتك عليه الدعوة\n\n' + new URL('/', location.origin).href + '';
  const statusLabels = {Invited: 'دعوة', Pending: 'انتظار', Accepted: 'قبول', Active: 'قبول', Expired: 'منتهي', Revoked: 'ملغاة'};
  let expiryTimer;
  let invitePoll;
  let inviteRequest = 0;
  let inviteSnapshot;
  const dialog = $('room-invites');
  dialog.addEventListener('input', event => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.type === 'tel') normalizeControlDigits(field);
  });
  dialog.addEventListener('close', () => {
    clearTimeout(expiryTimer);
    clearInterval(invitePoll);
    inviteRequest++;
  });
  const refreshOpenInvites = () => {
    if (dialog.open && !document.hidden && !$('invite-list').querySelector('.invite-menu[open],.invite-actions:not([hidden])')) {
      void openInvites(true);
    }
  };
  document.addEventListener('visibilitychange', refreshOpenInvites);

  async function openInvites(background = false) {
    if (!dialog.open) {
      dialog.showModal();
      invitePoll = setInterval(refreshOpenInvites, 15000);
    }
    const request = ++inviteRequest;
    try {
      const {invites, serverTime} = await api('invites');
      if (!dialog.open || request !== inviteRequest) return;
      clearTimeout(expiryTimer);
      let nextExpiry = Infinity;
      const now = Date.parse(serverTime) || Date.now();
      const currentInvites = invites.map(invite => {
        const expiresAt = Date.parse(invite.expiresAt);
        const revoked = invite.revokedAt || invite.status === 'Revoked';
        const inviteState = revoked ? 'Revoked' : expiresAt <= now ? 'Expired' : invite.status;
        if (!revoked && expiresAt > now) nextExpiry = Math.min(nextExpiry, expiresAt);
        return {...invite, status:inviteState};
      });
      if (Number.isFinite(nextExpiry)) expiryTimer = setTimeout(() => {
        if (dialog.open) void openInvites(true);
      }, Math.min(2_147_483_647, Math.max(0, nextExpiry - now)));
      const snapshot = JSON.stringify(currentInvites);
      if (background && (snapshot === inviteSnapshot || $('invite-list').querySelector('.invite-menu[open],.invite-actions:not([hidden])'))) return;
      inviteSnapshot = snapshot;
      const rows = currentInvites.map(invite => {
        const expiry = new Date(invite.expiresAt ?? NaN);
        const inviteState = invite.status;
        const row = document.createElement('li');
        const identity = document.createElement('div');
        identity.className = 'invite-identity';
        const email = document.createElement('bdi');
        email.textContent = invite.email;
        const status = document.createElement('span');
        status.className = 'invite-badge';
        status.dataset.status = inviteState;
        status.textContent = statusLabels[inviteState] ?? inviteState;
        identity.append(email);
        if (invite.expiresAt === null || Number.isFinite(expiry.getTime())) {
          const expiryLabel = document.createElement('span');
          expiryLabel.className = 'invite-expiry';
          if (invite.expiresAt === null) expiryLabel.textContent = 'بدون مدة محددة';
          else {
            expiryLabel.title = 'بتوقيت الرياض';
            const timestamp = document.createElement('bdi');
            timestamp.dir = 'ltr';
            timestamp.textContent = expiryFormat.format(expiry);
            expiryLabel.append(inviteState === 'Expired' ? 'انتهى ' : 'ينتهي ', timestamp);
          }
          identity.append(expiryLabel);
        }
        const heading = document.createElement('div');
        heading.className = 'invite-row-heading';
        const role = document.createElement('span');
        role.className = 'invite-account-role';
        role.textContent = roleLabels[invite.role] ?? invite.role;
        heading.append(identity, role, status);
        row.append(heading);

        if (invite.editable === false || ['Expired', 'Revoked'].includes(inviteState)) return row;

        const actions = document.createElement('div');
        actions.className = 'invite-actions';
        actions.hidden = true;
        const menu = document.createElement('details');
        menu.className = 'invite-menu';
        const summary = document.createElement('summary');
        summary.setAttribute('aria-label', 'خيارات ' + invite.email);
        summary.textContent = '⋯';
        const choices = document.createElement('div');
        choices.className = 'invite-menu-items';
        menu.append(summary, choices);
        heading.prepend(menu);
        menu.addEventListener('toggle', () => {
          if (menu.open) row.parentElement?.querySelectorAll('.invite-menu[open]').forEach(other => {
            if (other !== menu) other.open = false;
          });
        });
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'صلاحية ' + invite.email);
        for (const [value, label] of Object.entries(roleLabels)) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          option.selected = value === invite.role;
          select.append(option);
        }
        const duration = document.createElement('select');
        duration.setAttribute('aria-label', 'مدة دعوة ' + invite.email);
        for (const [value, label] of [['', 'تعديل المدة'], ['7', '7 أيام من اليوم'], ['14', '14 يومًا من اليوم'], ['30', '30 يومًا من اليوم']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          duration.append(option);
        }
        const save = document.createElement('button');
        save.type = 'button';
        save.textContent = 'حفظ';
        const displayName = document.createElement('input');
        displayName.maxLength = 80;
        displayName.dir = 'auto';
        displayName.placeholder = 'اسم عضو الفريق';
        displayName.setAttribute('aria-label', 'اسم عضو الفريق');
        displayName.value = invite.displayName ?? '';
        const phone = document.createElement('input');
        phone.type = 'tel';
        phone.dir = 'ltr';
        phone.maxLength = 32;
        phone.placeholder = invite.phoneLinked ? 'تغيير الرقم المرتبط' : 'جوال الفريق للربط';
        phone.setAttribute('aria-label', 'جوال الفريق للربط');
        const unlink = document.createElement('button');
        unlink.type = 'button';
        unlink.textContent = 'إلغاء ربط الجوال';
        const updateSave = () => {
          const team = select.value === 'team';
          duration.hidden = team;
          phone.hidden = displayName.hidden = !team;
          unlink.hidden = !team || !invite.phoneLinked;
          const durationRequired = invite.role === 'team' && select.value !== 'team';
          save.disabled = durationRequired ? !duration.value : select.value === invite.role && !(team ? phone.value.trim() || displayName.value.trim() !== (invite.displayName ?? '') : duration.value);
        };
        updateSave();
        select.onchange = duration.onchange = updateSave;
        phone.oninput = displayName.oninput = updateSave;
        const saveInvite = async phoneValue => {
          save.disabled = true;
          select.disabled = duration.disabled = phone.disabled = displayName.disabled = unlink.disabled = true;
          try {
            await api('edit-invite', {email: invite.email, role: select.value, days: duration.hidden ? undefined : duration.value || undefined, phone:phoneValue, displayName:displayName.hidden ? undefined : displayName.value.trim()});
            $('invite-status').textContent = 'تم تحديث الدعوة';
            await openInvites();
          } catch (error) { $('invite-status').textContent = error.message; }
          finally { select.disabled = duration.disabled = phone.disabled = displayName.disabled = unlink.disabled = false; updateSave(); }
        };
        save.onclick = () => saveInvite(phone.hidden ? undefined : phone.value.trim() || undefined);
        unlink.onclick = () => saveInvite('');
        const revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.textContent = 'حذف';
        revoke.onclick = async () => {
          menu.open = false;
          if (!await window.confirmControlAction('حذف صلاحية ' + invite.email + ' وإيقاف وصوله فورًا؟')) return;
          try { await api('revoke', {email: invite.email}); await openInvites(); }
          catch (error) { $('invite-status').textContent = error.message; }
        };
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.textContent = 'تعديل';
        edit.onclick = () => {
          menu.open = false;
          actions.hidden = false;
          select.focus();
        };
        const send = document.createElement('a');
        send.className = 'invite-email-link';
        send.textContent = 'إرسال';
        const recipient = encodeURIComponent(invite.email).replace('%40', '@');
        const subject = encodeURIComponent('دعوة إلى ري باي');
        const home = new URL('/', location.origin);
        let message = defaultMessage;
        if (invite.role === 'team') {
          if (invite.needsPasswordSetup) {
            message = 'ادخل إلى مساحة فريق ري باي ببريدك وكلمة المرور المؤقتة 12345، ثم اختر كلمة مرورك الخاصة.\n\n' + home.href;
          } else {
            message = 'ادخل إلى مساحة فريق ري باي بالبريد الإلكتروني وكلمة مرورك.\n\n' + home.href;
          }
        }
        send.href = 'mailto:' + recipient + '?subject=' + subject + '&body=' + encodeURIComponent(message);
        send.onclick = () => { menu.open = false; };
        choices.append(edit, revoke, send);
        actions.append(select, duration, displayName, phone, save, unlink);
        row.append(actions);
        return row;
      });
      if (!rows.length) {
        const empty = document.createElement('li');
        empty.textContent = 'ما فيه دعوات حتى الآن';
        rows.push(empty);
      }
      $('invite-list').replaceChildren(...rows);
    } catch (error) {
      if (!background && dialog.open && request === inviteRequest) $('invite-status').textContent = error.message;
    }
  }

  const creationForm = $('invite-form');
  const syncDurationField = () => {
    const permanent = creationForm.elements.role.value === 'team';
    $('invite-duration-field').hidden = permanent;
    creationForm.elements.days.disabled = permanent;
    $('invite-name-field').hidden = $('invite-phone-field').hidden = !permanent;
    creationForm.elements.displayName.disabled = creationForm.elements.phone.disabled = !permanent;
  };
  creationForm.elements.role.addEventListener('change', syncDurationField);
  creationForm.onsubmit = async event => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await api('invite', Object.fromEntries(new FormData(form)));
      form.reset();
      syncDurationField();
      $('invite-status').textContent = 'تم حفظ الدعوة';
      await openInvites();
    } catch (error) {
      $('invite-status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };

  trigger.addEventListener('click', () => void openInvites());
};


window.applyControlPermissions = role => {
  for (const item of document.querySelectorAll('.control-sidebar [data-roles]')) {
    const enabled = item.dataset.roles.split(' ').includes(role);
    item.setAttribute('aria-disabled', String(!enabled));
    if (item instanceof HTMLButtonElement) item.disabled = !enabled;
    else if (!enabled) item.removeAttribute('href');
  }
};


const sidebarToggle = document.querySelector('.sidebar-toggle');
if (sidebarToggle) {
  const sidebar = sidebarToggle.closest('.control-sidebar');
  const menuIsOpen = () => sidebarToggle.getAttribute('aria-expanded') === 'true';
  const setMenuOpen = open => sidebarToggle.setAttribute('aria-expanded', String(open));
  sidebarToggle.addEventListener('click', () => setMenuOpen(!menuIsOpen()));
  document.addEventListener('click', event => {
    if (menuIsOpen() && !sidebar.contains(event.target)) setMenuOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menuIsOpen() || document.querySelector('dialog[open]')) return;
    setMenuOpen(false);
    sidebarToggle.focus();
  });
  matchMedia('(max-width: 760px)').addEventListener('change', () => setMenuOpen(false));
}


window.confirmControlAction = (message, notice = false) => {
  const dialog = document.createElement('dialog');
  dialog.className = 'invites-dialog control-confirm-dialog';
  if (notice) {
    dialog.classList.add('control-confirm-notice');
    dialog.setAttribute('role', 'alertdialog');
  }
  dialog.setAttribute('aria-label', 'تأكيد الحذف');
  dialog.innerHTML = '<p></p><form method="dialog"><button value="cancel" autofocus>إلغاء</button><button value="delete">حذف</button></form>';
  dialog.querySelector('p').textContent = message;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'delete';
      dialog.remove();
      resolve(confirmed);
    }, {once: true});
    dialog.showModal();
  });
};

document.addEventListener('click', event => {
  const target = event.target;
  if (target instanceof HTMLDialogElement && target.open) {
    const bounds = target.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) target.close();
  }
  document.querySelectorAll('.file-menu[open], .invite-menu[open], .workspace-assignee[open]').forEach(menu => {
    if (!menu.contains(target)) menu.open = false;
  });
});


window.setupWorkspace = (layout, page, api, allowed, inlineRoom = false, teamOnly = false) => {
  const link = layout.querySelector('[data-workspace-link]');
  link.hidden = !allowed;
  if (layout.querySelector('#workspace')) return;

  const board = document.createElement('main');
  board.id = 'workspace';
  board.hidden = true;
  board.innerHTML = `
    <div class="workspace-toolbar">
      <h1>مساحة</h1>
      <button type="button" id="workspace-add" disabled>+ إضافة مهمة</button>
    </div>
    <dl class="workspace-summary" aria-label="ملخص المهام">
      <div><dt>المهمات</dt><dd data-count="total">—</dd></div>
      <div><dt>قيد التنفيذ</dt><dd data-count="progress">—</dd></div>
      <div><dt>المكتملة</dt><dd data-count="done">—</dd></div>
      <div><dt>المستحقة هذا الأسبوع</dt><dd data-count="due">—</dd></div>
    </dl>
    <p role="status" id="workspace-status"></p>
    <div class="workspace-table" tabindex="0" role="region" aria-label="جدول المهام">
      <table role="table" aria-label="المهام">
        <thead><tr>
          <th scope="col">المهمة</th><th scope="col">الحالة</th>
          <th scope="col">المسؤول</th><th scope="col">تاريخ الاستحقاق</th><th scope="col">تاريخ الإكمال</th><th scope="col">تواصل</th>
        </tr></thead>
        <tbody role="rowgroup"></tbody>
      </table>
    </div>
    <dialog class="workspace-sheet" aria-labelledby="workspace-sheet-title">
      <form>
        <header><h2 id="workspace-sheet-title"></h2><button type="button" aria-label="إغلاق">×</button></header>
        <label>العنوان<input name="title" maxlength="180" required autofocus></label>
        <label>الوصف<textarea name="description" maxlength="1000" rows="4"></textarea></label>
        <p role="alert" class="workspace-sheet-error"></p>
        <div class="workspace-sheet-actions">
          <button type="submit" class="primary">حفظ</button>
          <button type="button" id="workspace-delete" hidden>حذف</button>
        </div>
      </form>
    </dialog>
    <dialog class="workspace-sheet workspace-date-sheet" aria-labelledby="workspace-date-title">
      <form>
        <header><h2 id="workspace-date-title"></h2><button type="button" aria-label="إغلاق">×</button></header>
        <div class="workspace-date-field">
          <input type="date" name="date" dir="ltr" aria-labelledby="workspace-date-title">
          <span aria-hidden="true">اختر التاريخ</span>
        </div>
        <p class="workspace-sheet-error" role="alert" hidden></p>
        <div class="workspace-sheet-actions">
          <button type="submit" class="primary">حفظ</button><button type="button" data-clear-date>مسح التاريخ</button>
        </div>
      </form>
    </dialog>
    <dialog class="workspace-sheet workspace-chat" aria-labelledby="workspace-chat-title">
      <header>
        <div><h2 id="workspace-chat-title"></h2><p class="workspace-chat-description"></p></div>
        <button type="button" aria-label="إغلاق">×</button>
      </header>
      <ol class="workspace-chat-messages" aria-label="رسائل المهمة" tabindex="0"></ol>
      <p role="status" class="workspace-chat-status"></p>
      <form class="workspace-composer">
        <textarea name="message" maxlength="3000" rows="1" placeholder="اكتب رسالة" aria-label="الرسالة"></textarea>
        <div class="workspace-composer-actions">
          <input type="file" name="attachment" hidden>
          <button type="submit" aria-label="إرسال"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button>
          <button type="button" data-remove-attachment hidden></button>
          <button type="button" data-attach aria-label="إرفاق ملف">+</button>
        </div>
      </form>
    </dialog>`;
  layout.append(board);
  const find = selector => board.querySelector(selector);
  const rows = find('tbody');
  const status = find('#workspace-status');
  const add = find('#workspace-add');
  const remove = find('#workspace-delete');
  const sheet = find('dialog');
  const form = sheet.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const sheetError = find('.workspace-sheet-error');
  const dateSheet = find('.workspace-date-sheet');
  const dateForm = dateSheet.querySelector('form');
  const dateInput = dateForm.elements.date;
  const clearDate = dateForm.querySelector('[data-clear-date]');
  const dateError = dateForm.querySelector('[role=alert]');
  add.hidden = teamOnly;
  form.elements.title.readOnly = form.elements.description.readOnly = teamOnly;
  submit.hidden = teamOnly;
  const statuses = {todo: 'Not started', progress: 'In progress', done: 'Done', blocked: 'Hold'};
  const dateInRiyadh = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const dateKey = date => {
    const parts = Object.fromEntries(dateInRiyadh.formatToParts(date).map(({type,value}) => [type,value]));
    return [parts.year, parts.month, parts.day].join('-');
  };
  const pending = new Set();
  let people = new Map();
  let tasks = null;
  let editing = null;
  let busy = false;
  let section;
  let room;
  let roomRequest;
  let refreshing = false;
  let revision = 0;
  let snapshot;
  let refreshTimer;
  let editDate;
  const currentLink = layout.querySelector('[aria-current="page"]');
  const pageTitle = document.title;
  const report = message => { status.textContent = message; };

  function updateSummary() {
    if (!tasks) return;
    const today = new Date(dateKey(new Date()) + 'T00:00:00Z');
    today.setUTCDate(today.getUTCDate() - today.getUTCDay());
    const weekStart = today.toISOString().slice(0, 10);
    today.setUTCDate(today.getUTCDate() + 7);
    const nextWeek = today.toISOString().slice(0, 10);
    const counts = {total: tasks.length, progress: 0, done: 0, due: 0};
    for (const task of tasks) {
      if (task.status === 'progress' || task.status === 'done') counts[task.status]++;
      if (task.due && task.due >= weekStart && task.due < nextWeek) counts.due++;
    }
    for (const [key, value] of Object.entries(counts)) {
      find('[data-count="' + key + '"]').textContent = String(value);
    }
  }

  function openSheet(task) {
    if (busy || pending.size) return;
    editing = task;
    remove.hidden = teamOnly || !task;
    find('#workspace-sheet-title').textContent = task ? 'تفاصيل المهمة' : 'إضافة مهمة';
    form.elements.title.value = task?.title ?? '';
    form.elements.description.value = task?.description ?? task?.notes ?? '';
    sheetError.textContent = '';
    sheet.showModal();
  }

  function bindEdit(control, task, field, update = () => {}) {
    control.value = task[field] ?? '';
    control.onchange = async () => {
      if (busy) {
        control.value = task[field] ?? '';
        return;
      }
      revision++;
      pending.add(control);
      control.disabled = true;
      report('جارٍ الحفظ…');
      try {
        const {task: saved} = await api('workspace', {action: 'edit', id: task.id, field, value: control.value});
        snapshot = undefined;
        task[field] = saved[field];
        update();
        updateSummary();
        report('تم الحفظ');
      } catch (error) {
        report(error.message);
      } finally {
        control.value = task[field] ?? '';
        pending.delete(control);
        control.disabled = false;
      }
    };
  }

  function taskDate(task, field, label, update) {
    const fieldValue = () => task[field] ?? '';
    const control = document.createElement(teamOnly ? 'span' : 'button');
    control.className = 'workspace-date';
    control.dir = 'ltr';
    const paint = () => {
      const value = fieldValue();
      control.textContent = value ? value.split('-').reverse().join('/') : '—';
      control.dataset.empty = String(!value);
      control.setAttribute('aria-label', `${label} ${task.title}${value ? ' ' + control.textContent : ''}`);
    };
    if (!teamOnly) {
      control.type = 'button';
      control.onclick = () => {
        if (busy || pending.size) return;
        dateSheet.querySelector('h2').textContent = label;
        dateInput.value = fieldValue();
        const syncClearDate = () => {
          dateInput.dataset.empty = String(!dateInput.value);
          clearDate.disabled = !(fieldValue() || dateInput.value);
        };
        dateInput.oninput = dateInput.onchange = syncClearDate;
        syncClearDate();
        dateError.hidden = true;
        editDate = async value => {
          if (value === fieldValue()) { dateSheet.close(); return; }
          revision++;
          const {task: saved} = await api('workspace', {action:'edit', id:task.id, field, value});
          snapshot = undefined;
          task[field] = saved[field];
          paint();
          update();
          updateSummary();
          report('تم الحفظ');
          dateSheet.close();
        };
        dateSheet.showModal();
      };
    }
    paint();
    return control;
  }

  async function saveTaskDate(value) {
    if (!editDate || busy) return;
    busy = true;
    const controls = [...dateForm.querySelectorAll('button,input')];
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    dateError.hidden = true;
    try { await editDate(value); }
    catch (error) { dateError.textContent = error.message; dateError.hidden = false; }
    finally {
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      busy = false;
    }
  }
  dateForm.onsubmit = event => { event.preventDefault(); void saveTaskDate(dateInput.value); };
  clearDate.onclick = () => saveTaskDate('');
  dateSheet.querySelector('header button').onclick = () => dateSheet.close();
  dateSheet.addEventListener('cancel', event => { if (busy) event.preventDefault(); });

  function sortTaskRows() {
    const sorted = Array.from(rows.rows).sort((first, second) => {
      const firstDone = first.dataset.state === 'done';
      const secondDone = second.dataset.state === 'done';
      if (firstDone !== secondDone) return Number(firstDone) - Number(secondDone);
      return first.dataset.sortDate.localeCompare(second.dataset.sortDate);
    });
    sorted.forEach((row, index) => {
      if (row !== rows.rows[index]) rows.insertBefore(row, rows.rows[index]);
    });
  }

  function assigneeChip(person) {
    const chip = document.createElement('span');
    chip.className = 'workspace-assignee-chip';
    if (/^remoji-(0[1-9]|10)$/.test(person?.avatarId ?? '')) {
      const image = document.createElement('img');
      image.alt = '';
      image.width = image.height = 22;
      image.src = '/assets/avatars/' + person.avatarId + '-still.svg?v=repay-shapes-20261120';
      chip.append(image);
    }
    const name = document.createElement('bdi');
    name.textContent = person?.name || '—';
    chip.append(name);
    return chip;
  }

  function render() {
    updateSummary();
    rows.replaceChildren();
    for (const task of tasks ?? []) {
      const row = rows.insertRow();
      row.dataset.taskId = task.id;
      row.dataset.state = task.status;
      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'workspace-task-title';
      const name = document.createElement('bdi');
      name.textContent = task.title;
      title.append(name);
      title.onclick = () => openSheet(task);
      row.insertCell().append(title);

      const state = document.createElement('select');
      state.dir = 'ltr';
      state.setAttribute('aria-label', 'حالة ' + task.title);
      for (const [value, label] of Object.entries(statuses)) state.add(new Option(label, value));
      const stateCell = row.insertCell();
      stateCell.className = 'workspace-state';
      stateCell.append(state);

      const assignee = document.createElement('details');
      assignee.className = 'workspace-assignee';
      const trigger = document.createElement('summary');
      trigger.setAttribute('aria-label', 'المسؤولون عن ' + task.title);
      const choices = document.createElement('div');
      choices.className = 'workspace-assignee-options';
      const checkboxes = document.createElement('div');
      const saveAssignees = document.createElement('button');
      saveAssignees.type = 'button';
      saveAssignees.textContent = 'حفظ';
      choices.append(checkboxes, saveAssignees);
      assignee.append(trigger, choices);
      const assigned = () => task.assignees ?? (task.assignee ? [task.assignee] : []);
      const showAssignees = () => {
        const chips = assigned().map(id => assigneeChip(people.get(id)));
        trigger.replaceChildren(...(chips.length ? chips : ['—']));
      };
      assignee.addEventListener('toggle', () => {
        if (!assignee.open) return;
        for (const other of rows.querySelectorAll('.workspace-assignee[open]')) {
          if (other !== assignee) other.open = false;
        }
        const ids = new Set(assigned());
        checkboxes.replaceChildren(...[...people.keys()].map(id => {
          const label = document.createElement('label');
          const box = document.createElement('input');
          box.type = 'checkbox';
          box.value = id;
          box.checked = ids.has(id);
          label.append(box, assigneeChip(people.get(id)));
          return label;
        }));
      });
      saveAssignees.onclick = async () => {
        if (busy || pending.has(saveAssignees)) return;
        const ids = Array.from(checkboxes.querySelectorAll(':checked'), box => box.value);
        revision++;
        pending.add(saveAssignees);
        saveAssignees.disabled = true;
        report('جارٍ الحفظ…');
        try {
          const {task: saved} = await api('workspace', {action: 'assignees', id: task.id, ids});
          snapshot = undefined;
          task.assignees = saved.assignees;
          showAssignees();
          assignee.open = false;
          trigger.focus();
          report('تم الحفظ');
        } catch (error) {
          report(error.message);
        } finally {
          pending.delete(saveAssignees);
          saveAssignees.disabled = false;
        }
      };
      showAssignees();
      if (teamOnly) {
        const cell = row.insertCell();
        const names = document.createElement('div');
        names.className = 'workspace-assignee-names';
        names.append(...trigger.childNodes);
        cell.append(names);
      } else row.insertCell().append(assignee);

      const dueField = document.createElement('div');
      dueField.className = 'workspace-due';
      const overdue = document.createElement('span');
      overdue.className = 'workspace-overdue';
      overdue.setAttribute('role', 'img');
      overdue.setAttribute('aria-label', 'متأخرة عن تاريخ الاستحقاق');
      overdue.title = 'متأخرة عن تاريخ الاستحقاق';
      overdue.textContent = '!';
      row.insertCell().append(dueField);

      const priorCompletion = task.completedAt ?? '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(priorCompletion)) {
        const parsed = Date.parse(priorCompletion);
        task.completedAt = Number.isFinite(parsed) ? dateKey(new Date(parsed)) : '';
      }
      const updateDates = () => {
        row.dataset.state = task.status;
        row.dataset.sortDate = task.status === 'done' ? task.completedAt || '' : task.due || '9999-12-31';
        const comparison = task.completedAt || (task.status !== 'done' ? dateKey(new Date()) : '');
        overdue.hidden = !(task.due && comparison && task.due < comparison);
      };
      const updateOrder = () => {
        updateDates();
        sortTaskRows();
      };
      dueField.append(taskDate(task, 'due', 'تاريخ الاستحقاق', updateOrder), overdue);
      row.insertCell().append(taskDate(task, 'completedAt', 'تاريخ الإكمال', updateOrder));
      bindEdit(state, task, 'status', updateOrder);
      updateDates();

      state.disabled = teamOnly;
      const note = document.createElement('button');
      note.type = 'button';
      note.className = 'workspace-chat-button';
      note.textContent = 'فتح المحادثة';
      note.dataset.chatTask = task.id;
      paintUnread(note, task);
      note.onclick = () => openChat(task);
      row.insertCell().append(note);
      row.setAttribute('role', 'row');
      for (const cell of row.cells) cell.setAttribute('role', 'cell');
    }
    sortTaskRows();
  }

  const chat = find('.workspace-chat');
  const chatList = chat.querySelector('ol');
  const chatStatus = chat.querySelector('[role=status]');
  const chatForm = chat.querySelector('form');
  const chatSubmit = chatForm.querySelector('[type=submit]');
  const messageInput = chatForm.elements.message;
  const attachmentInput = chatForm.elements.attachment;
  const removeAttachment = chatForm.querySelector('[data-remove-attachment]');
  const chatTime = new Intl.DateTimeFormat('en-GB', {
    numberingSystem:'latn', timeZone:'Asia/Riyadh', hour:'2-digit', minute:'2-digit',
  });
  const chatWeekday = new Intl.DateTimeFormat('ar-SA', {timeZone:'Asia/Riyadh', weekday:'long'});
  let conversation;
  let chatTimer;
  let chatLoading = false;
  let chatSnapshot;
  let pressTimer;
  let removingMessage = false;
  let chatReadThrough = '';
  const chatRoute = task => 'workspace-chat?task=' + encodeURIComponent(task.id);

  function paintUnread(button, task) {
    button.dataset.unread = String(Boolean(task.unread));
    button.setAttribute('aria-label', 'محادثة ' + task.title + (task.unread ? '، رسالة جديدة' : ''));
  }

  function updateComposer() {
    messageInput.style.height = 'auto';
    messageInput.style.height = messageInput.scrollHeight + 'px';
    const file = attachmentInput.files[0];
    removeAttachment.hidden = !file;
    removeAttachment.textContent = file ? '× ' + file.name : '';
  }

  function bindMessageActions(bubble, task, message) {
    bubble.tabIndex = 0;
    bubble.dataset.canDelete = 'true';
    bubble.setAttribute('aria-keyshortcuts', 'Delete Shift+F10');
    let press;
    const stopPress = () => { clearTimeout(pressTimer); press = undefined; };
    const isAttachment = event => event.target.closest('button');
    const confirmRemoval = async () => {
      stopPress();
      if (!bubble.isConnected || conversation !== task || !chat.open || removingMessage) return;
      removingMessage = true;
      try {
        if (!await window.confirmControlAction('حذف هذه الرسالة؟', true) || conversation !== task) return;
        await api(chatRoute(task), {action:'delete', id:message.id});
        void refreshChat();
      } catch (error) { if (conversation === task) chatStatus.textContent = error.message; }
      finally { removingMessage = false; }
    };
    bubble.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.isPrimary === false || isAttachment(event)) return;
      stopPress();
      press = {id:event.pointerId, x:event.clientX, y:event.clientY};
      pressTimer = setTimeout(confirmRemoval, 500);
    });
    bubble.addEventListener('pointermove', event => {
      if (press && press.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) stopPress();
    });
    for (const type of ['pointerup','pointercancel','pointerleave']) bubble.addEventListener(type, stopPress);
    bubble.addEventListener('contextmenu', event => {
      if (isAttachment(event)) return;
      event.preventDefault();
      void confirmRemoval();
    });
    bubble.addEventListener('keydown', event => {
      if (event.target !== bubble || event.repeat || !(event.key === 'Delete' || event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      event.preventDefault();
      void confirmRemoval();
    });
  }
  chatList.addEventListener('scroll', () => clearTimeout(pressTimer), {passive:true});
  messageInput.oninput = attachmentInput.onchange = updateComposer;
  chatForm.querySelector('[data-attach]').onclick = () => attachmentInput.click();
  removeAttachment.onclick = () => { attachmentInput.value = ''; updateComposer(); };

  async function downloadChatFile(task, file, button) {
    button.disabled = true;
    try {
      const blob = await api('workspace-file?task=' + encodeURIComponent(task.id) + '&id=' + encodeURIComponent(file.id), undefined, true);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      chatStatus.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function refreshChat() {
    const task = conversation;
    if (!task || !chat.open || document.hidden || chatLoading || chatSubmit.disabled) return;
    chatLoading = true;
    try {
      const data = await api(chatRoute(task));
      if (conversation !== task || !chat.open) return;
      const nextSnapshot = JSON.stringify([data.messages, data.legacyNote]);
      const messages = data.legacyNote ? [{author:'ملاحظة سابقة', text:data.legacyNote}, ...data.messages] : data.messages;
      if (nextSnapshot !== chatSnapshot) {
        const atEnd = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 40;
        const oldScroll = chatList.scrollTop;
        chatSnapshot = nextSnapshot;
        let previousDay;
        let dayMessages;
        const history = document.createDocumentFragment();
        for (const message of messages) {
          const item = document.createElement('li');
          item.className = 'workspace-chat-message';
          item.dataset.mine = String(Boolean(message.mine));
          const bubble = document.createElement('div');
          bubble.className = 'workspace-chat-bubble';
          item.append(bubble);
          const author = document.createElement('strong');
          author.dir = 'auto';
          author.textContent = message.author;
          if (!message.mine) bubble.append(author);
          if (message.canDelete) bindMessageActions(bubble, task, message);
          if (message.text) {
            const body = document.createElement('p');
            body.dir = 'auto';
            body.textContent = message.text;
            bubble.append(body);
          }
          if (message.file) {
            const file = document.createElement('button');
            file.type = 'button';
            file.className = 'workspace-chat-file';
            file.textContent = message.file.name;
            file.onclick = () => downloadChatFile(task, message.file, file);
            bubble.append(file);
          }
          const sentAt = new Date(message.at ?? NaN);
          if (!Number.isFinite(sentAt.getTime())) {
            (dayMessages ?? history).append(item);
            continue;
          }
          const stamp = document.createElement('time');
          stamp.dateTime = message.at;
          stamp.dir = 'ltr';
          stamp.textContent = chatTime.format(sentAt);
          bubble.append(stamp);
          const day = dateKey(sentAt);
          if (day !== previousDay) {
            previousDay = day;
            const group = document.createElement('li');
            group.className = 'workspace-chat-group';
            const divider = document.createElement('div');
            divider.className = 'workspace-chat-day';
            const date = document.createElement('time');
            date.dateTime = day;
            date.dir = 'rtl';
            const numericDate = document.createElement('bdi');
            numericDate.dir = 'ltr';
            numericDate.textContent = day.split('-').reverse().join('/');
            date.append(chatWeekday.format(sentAt) + ' ', numericDate);
            divider.append(date);
            dayMessages = document.createElement('ul');
            dayMessages.className = 'workspace-chat-day-messages';
            group.append(divider, dayMessages);
            history.append(group);
          }
          dayMessages.append(item);
        }
        chatList.replaceChildren(history);
        chatStatus.textContent = messages.length ? '' : 'ما فيه رسائل للحين';
        chatList.scrollTop = atEnd ? chatList.scrollHeight : oldScroll;
      }
      const latest = data.messages.at(-1);
      if (!document.hidden && latest && latest.at > data.readThrough && latest.at > chatReadThrough) {
        await api(chatRoute(task), {action:'read', id:latest.id});
        if (conversation === task && chat.open) chatReadThrough = latest.at;
      }
      if (conversation === task && chat.open && !document.hidden && task.unread) {
        task.unread = false;
        const button = rows.querySelector('[data-chat-task="' + CSS.escape(task.id) + '"]');
        if (button) paintUnread(button, task);
      }
    } catch (error) {
      if (conversation === task) {
        chatSnapshot = undefined;
        chatStatus.textContent = error.message;
      }
    } finally {
      chatLoading = false;
    }
  }

  function openChat(task) {
    conversation = task;
    chatSnapshot = undefined;
    chatReadThrough = '';
    chatList.replaceChildren();
    chatForm.reset();
    chatStatus.textContent = 'جارٍ تحميل المحادثة…';
    find('#workspace-chat-title').textContent = task.title;
    find('.workspace-chat-description').textContent = task.description ?? '';
    chat.showModal();
    updateComposer();
    void refreshChat();
    chatTimer = setInterval(refreshChat, 5000);
  }

  chat.querySelector('header button').onclick = () => chat.close();
  chat.addEventListener('close', () => {
    clearInterval(chatTimer);
    clearTimeout(pressTimer);
    conversation = null;
    void loadTasks();
  });
  messageInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    chatForm.requestSubmit(chatSubmit);
  });
  chatForm.onsubmit = async event => {
    event.preventDefault();
    const task = conversation;
    if (!task || chatSubmit.disabled) return;
    const text = chatForm.elements.message.value.trim();
    const file = chatForm.elements.attachment.files[0];
    if (!text && !file) return;
    chatSubmit.disabled = true;
    try {
      let attachment;
      if (file) {
        if (!file.size || file.size > 10*1024*1024) throw Error('حجم المرفق الأقصى 10 ميغابايت');
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject(Error('تعذر قراءة المرفق'));
          reader.readAsDataURL(file);
        });
        attachment = {name:file.name, data};
      }
      await api(chatRoute(task), {text, file:attachment});
      if (conversation === task) {
        chatForm.reset();
        updateComposer();
        chatStatus.textContent = '';
      }
    } catch (error) {
      if (conversation === task) chatStatus.textContent = error.message;
    } finally {
      chatSubmit.disabled = false;
    }
    if (conversation === task) void refreshChat();
  };

  const canRefresh = () => !busy && !pending.size && !sheet.open && !dateSheet.open && !chat.open &&
    !rows.querySelector('input:focus,select:focus,textarea:focus,details[open]');

  function focusRequestedTask(){
    const id = /^#workspace\?task=([a-f0-9]{32})$/.exec(location.hash)?.[1];
    const row = id && rows.querySelector('[data-task-id="' + id + '"]');
    if(!row)return;
    const url = new URL(location.href);
    url.hash = '#workspace';
    history.replaceState(null, '', url);
    row.scrollIntoView({block:'center',inline:'nearest'});
    row.querySelector('.workspace-task-title')?.focus({preventScroll:true});
  }

  async function loadTasks() {
    if (board.hidden || document.hidden || refreshing || !canRefresh()) return;
    const initial = tasks === null;
    const startedAtRevision = revision;
    refreshing = true;
    if (initial) report('جارٍ تحميل المهام…');
    try {
      const data = await api('workspace');
      if (board.hidden || !canRefresh() || startedAtRevision !== revision) return;
      const incoming = JSON.stringify([data.tasks, data.people ?? []]);
      if (incoming !== snapshot) {
        snapshot = incoming;
        tasks = data.tasks;
        people = new Map((data.people ?? []).map(person => [person.id, person]));
        render();
      } else {
        updateSummary();
      }
      if (initial) {
        add.disabled = false;
        report('');
      }
      focusRequestedTask();
    } catch (error) {
      if (initial) report(error.message);
    } finally {
      refreshing = false;
    }
  }

  add.onclick = () => openSheet(null);
  form.querySelector('[type=button]').onclick = () => { if (!busy) sheet.close(); };
  sheet.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (teamOnly || busy || pending.size) return;
    const title = form.elements.title.value.trim();
    if (!title) {
      sheetError.textContent = 'أدخل عنوان المهمة';
      return;
    }
    revision++;
    busy = true;
    submit.disabled = true;
    sheetError.textContent = '';
    try {
      const {task} = await api('workspace', {
        action: editing ? 'details' : 'add',
        id: editing?.id,
        title,
        description: form.elements.description.value,
      });
      snapshot = undefined;
      if (editing) Object.assign(editing, task);
      else tasks.push(task);
      sheet.close();
      render();
      report('تم الحفظ');
    } catch (error) {
      sheetError.textContent = error.message;
    } finally {
      submit.disabled = false;
      busy = false;
    }
  };

  remove.onclick = async () => {
    if (busy || !editing) return;
    const id = editing.id;
    revision++;
    busy = true;
    submit.disabled = remove.disabled = true;
    sheetError.textContent = '';
    try {
      if (!await window.confirmControlAction('حذف هذه المهمة؟')) return;
      await api('workspace', {action: 'delete', ids: [id]});
      snapshot = undefined;
      tasks = tasks.filter(task => task.id !== id);
      sheet.close();
      render();
      add.focus();
      report('تم الحذف');
    } catch (error) {
      sheetError.textContent = error.message;
    } finally {
      submit.disabled = remove.disabled = false;
      busy = false;
    }
  };

  const launchLink = inlineRoom && allowed && !teamOnly ? layout.querySelector('[data-launch-link]') : null;
  const launchHost = document.createElement('main');
  launchHost.id = 'launch-readiness';
  launchHost.hidden = true;
  let launch;
  if (launchLink) {
    launchLink.hidden = false;
    layout.append(launchHost);
    launch = window.mountLaunchReadiness(launchHost, api);
  }
  const roomLink = inlineRoom ? layout.querySelector('[data-room-link]') : null;
  if (roomLink) {
    roomLink.href = '/#dataroom';
    currentLink.href = '/';
  }
  const roomHost = document.createElement('div');
  roomHost.className = 'control-room-host';
  roomHost.hidden = true;
  const roomLoading = document.createElement('main');
  roomLoading.setAttribute('role', 'status');
  roomHost.append(roomLoading);
  if (inlineRoom) layout.append(roomHost);

  async function loadRoom() {
    if (roomRequest) return roomRequest;
    roomLoading.textContent = 'جارٍ تحميل غرفة البيانات…';
    roomLoading.hidden = false;
    roomRequest = (async () => {
      const ids = ['room-nda', 'room-app', 'room-error', 'new-folder-dialog', 'file-viewer'];
      let fragments;
      for (const path of ['/dataroom/index.html', '/dataroom/']) {
        const response = await fetch(path, {cache: 'no-cache'}).catch(() => null);
        if (!response?.ok) continue;
        const documentPage = new DOMParser().parseFromString(await response.text(), 'text/html');
        const nodes = ids.map(id => documentPage.getElementById(id));
        if (nodes.every(Boolean)) {
          fragments = nodes;
          break;
        }
      }
      if (!fragments) throw Error('تعذر تحميل غرفة البيانات');
      if (!document.querySelector('link[data-room-style]')) {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/dataroom/room.css?v=os-folder-navigation-1';
        css.dataset.roomStyle = '';
        document.head.append(css);
      }
      await import('/dataroom/room.js?v=workspace-team-1');
      if (typeof window.mountControlDataRoom !== 'function') throw Error('تعذر تشغيل غرفة البيانات');
      roomHost.append(...fragments);
      room = await window.mountControlDataRoom(roomHost, true);
      roomLoading.hidden = true;
    })().catch(error => {
      roomRequest = null;
      const message = document.createElement('p');
      message.textContent = 'تعذر فتح غرفة البيانات. ' + error.message;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'primary';
      retry.textContent = 'إعادة المحاولة';
      retry.onclick = () => { void loadRoom(); };
      roomLoading.replaceChildren(message, retry);
    });
    return roomRequest;
  }

  const activeSection = () => {
    if (teamOnly || (allowed && /^#workspace(?:\?|$)/.test(location.hash))) return 'workspace';
    if (roomLink && location.hash === '#dataroom') return 'room';
    if (launchLink && location.hash === '#launch-readiness') return 'launch';
    return 'page';
  };
  const sync = () => {
    const next = activeSection();
    if (next === section) {
      if(next === 'workspace')focusRequestedTask();
      return;
    }
    section = next;
    page.hidden = next !== 'page';
    board.hidden = next !== 'workspace';
    roomHost.hidden = next !== 'room';
    launchHost.hidden = next !== 'launch';
    document.title = next === 'workspace' ? 'مساحة | OS' : next === 'room' ? 'غرفة البيانات | OS' : next === 'launch' ? 'الجدول الزمني | OS' : pageTitle;
    for (const [key, item] of [['page', currentLink], ['workspace', link], ['room', roomLink], ['launch', launchLink]]) {
      if (key === next) item?.setAttribute('aria-current', 'page');
      else item?.removeAttribute('aria-current');
    }
    clearInterval(refreshTimer);
    if (next === 'workspace') {
      void loadTasks();
      refreshTimer = setInterval(loadTasks, 15000);
    }
    if (next === 'launch') void launch.activate();
    if (next === 'room') {
      if (room) room.activate();
      else void loadRoom();
    }
  };
  const plainClick = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
  for (const [key, item, hash] of [['page', currentLink, ''], ['workspace', link, '#workspace'], ['room', roomLink, '#dataroom'], ['launch', launchLink, '#launch-readiness']]) {
    item?.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      if (key === activeSection()) return;
      const url = new URL(location.href);
      url.hash = hash;
      if (inlineRoom) url.searchParams.delete('folder');
      history.pushState(null, '', url);
      layout.querySelector('.sidebar-toggle')?.setAttribute('aria-expanded', 'false');
      sync();
    });
  }
  document.addEventListener('visibilitychange', () => { void loadTasks(); void refreshChat(); });
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  sync();
};
