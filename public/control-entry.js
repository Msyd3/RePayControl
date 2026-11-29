'use strict';

function setupControlLogin() {
  const form = document.querySelector('#login-form');
  const email = document.querySelector('#login-email');
  const password = document.querySelector('#password');
  const passwordField = document.querySelector('#login-password-field');

  password.addEventListener('input', () => {
    password.value = password.value
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  });

  email.addEventListener('input', () => {
    passwordField.hidden = true;
    password.required = false;
    password.value = '';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const status = document.querySelector('#login-error');
    button.disabled = true;
    status.textContent = '';
    try {
      const origin = window.REPAY_DATAROOM_API_ORIGIN ?? window.REPAY_CONTROL_API_ORIGIN ?? '';
      const response = await fetch(origin + '/api/dataroom/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: email.value.trim(), password: passwordField.hidden ? undefined : password.value}),
      });
      const session = await response.json();
      if (!response.ok) throw Error(session.error || 'تعذر تسجيل الدخول');
      if (session.requiresPassword) {
        passwordField.hidden = false;
        password.required = true;
        password.focus();
        return;
      }
      password.value = '';
      sessionStorage.setItem('repay-control-session', session.token);
      if (session.role === 'dataroom') location.replace('/dataroom/');
      else location.reload();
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
<button class="invite-submit">إضافة دعوة</button>
</form>
<p id="invite-status" role="status"></p><ul id="invite-list"></ul>
</dialog>`;
  document.body.append(template.content);
  const $ = id => document.getElementById(id);

  const roleLabels = {dataroom: 'البيانات', viewer: 'متصفح', team: 'فريق', admin: 'مدير'};
  const expiryFormat = new Intl.DateTimeFormat('en-GB', {numberingSystem: 'latn', timeZone: 'Asia/Riyadh', day: '2-digit', month: '2-digit', year: 'numeric'});
  const defaultMessage = 'مرحبًا،\n\nتمت دعوتك من قبل المدير للوصول إلى منصة OS من ري باي المالية . افتح الرابط وسجّل الدخول باستخدام البريد الإلكتروني اللي وصلتك عليه الدعوة\n\n' + new URL('/', location.origin).href + '';
  const statusLabels = {Invited: 'دعوة', Pending: 'انتظار', Accepted: 'قبول', Active: 'قبول', Expired: 'منتهية', Revoked: 'ملغاة'};

  async function openInvites() {
    const dialog = $('room-invites');
    if (!dialog.open) dialog.showModal();
    try {
      const {invites} = await api('invites');
      const rows = invites.map(invite => {
        const row = document.createElement('li');
        const identity = document.createElement('div');
        identity.className = 'invite-identity';
        const email = document.createElement('bdi');
        email.textContent = invite.email;
        const status = document.createElement('span');
        status.className = 'invite-badge';
        status.dataset.status = invite.status;
        status.textContent = statusLabels[invite.status] ?? invite.status;
        identity.append(email);
        const expiry = new Date(invite.expiresAt);
        if (invite.expiresAt === null || Number.isFinite(expiry.getTime())) {
          const expiryLabel = document.createElement('span');
          expiryLabel.className = 'invite-expiry';
          expiryLabel.textContent = invite.expiresAt === null ? 'بدون مدة محددة' : 'ينتهي ' + expiryFormat.format(expiry);
          identity.append(expiryLabel);
        }
        const heading = document.createElement('div');
        heading.className = 'invite-row-heading';
        const role = document.createElement('span');
        role.className = 'invite-account-role';
        role.textContent = roleLabels[invite.role] ?? invite.role;
        heading.append(identity, role, status);
        row.append(heading);

        if (invite.editable === false || ['Expired', 'Revoked'].includes(invite.status)) return row;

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
        const updateSave = () => {
          duration.hidden = select.value === 'team';
          const durationRequired = invite.role === 'team' && select.value !== 'team';
          save.disabled = durationRequired ? !duration.value : select.value === invite.role && (duration.hidden || !duration.value);
        };
        updateSave();
        select.onchange = duration.onchange = updateSave;
        save.onclick = async () => {
          save.disabled = true;
          select.disabled = duration.disabled = true;
          try {
            await api('edit-invite', {email: invite.email, role: select.value, days: duration.hidden ? undefined : duration.value || undefined});
            $('invite-status').textContent = 'تم تحديث الدعوة';
            await openInvites();
          } catch (error) { $('invite-status').textContent = error.message; }
          finally { select.disabled = duration.disabled = false; updateSave(); }
        };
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
        send.href = 'mailto:' + recipient + '?subject=' + subject + '&body=' + encodeURIComponent(defaultMessage);
        send.onclick = () => { menu.open = false; };
        choices.append(edit, revoke, send);
        actions.append(select, duration, save);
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
      $('invite-status').textContent = error.message;
    }
  }

  const creationForm = $('invite-form');
  const syncDurationField = () => {
    const permanent = creationForm.elements.role.value === 'team';
    $('invite-duration-field').hidden = permanent;
    creationForm.elements.days.disabled = permanent;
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

  trigger.addEventListener('click', openInvites);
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


window.confirmControlAction = message => {
  const dialog = document.createElement('dialog');
  dialog.className = 'invites-dialog control-confirm-dialog';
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
  document.querySelectorAll('.file-menu[open], .invite-menu[open]').forEach(menu => {
    if (!menu.contains(target)) menu.open = false;
  });
});


window.setupWorkspace = (layout, page, api, allowed) => {
  const link = layout.querySelector('[data-workspace-link]');
  link.hidden = !allowed;
  if (!allowed || layout.querySelector('#workspace')) return;

  const board = document.createElement('main');
  board.id = 'workspace';
  board.hidden = true;
  board.innerHTML = '<h1>مساحة</h1><div class="workspace-toolbar"><h2>المهام <small id="workspace-count"></small></h2><button type="button" id="workspace-delete" hidden>حذف المحدد</button></div><p role="status" id="workspace-status"></p><div class="workspace-table"><table aria-label="المهام"><thead><tr><th scope="col"><input type="checkbox" aria-label="تحديد الكل" id="workspace-select-all"></th><th scope="col">المهمة</th><th scope="col">الحالة</th><th scope="col">تاريخ الاستحقاق</th><th scope="col">الملاحظات</th></tr></thead><tbody></tbody></table></div><form class="workspace-add"><input name="title" required maxlength="180" aria-label="اسم المهمة الجديدة" placeholder="اسم المهمة الجديدة"><button type="submit">+ إضافة مهمة</button></form>';
  layout.append(board);
  const find = selector => board.querySelector(selector);
  const rows = find('tbody');
  const status = find('#workspace-status');
  const selectAll = find('#workspace-select-all');
  const remove = find('#workspace-delete');
  const form = find('.workspace-add');
  const statuses = {todo: 'لم تبدأ', progress: 'قيد التنفيذ', done: 'مكتملة', blocked: 'متعطلة'};
  const selected = new Set();
  const pending = new Set();
  let tasks = null;
  let busy = false;
  let showing = false;
  const currentLink = layout.querySelector('[aria-current="page"]');
  const pageTitle = document.title;
  const report = message => { status.textContent = message; };

  function selection() {
    selectAll.checked = Boolean(tasks?.length && selected.size === tasks.length);
    selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
    remove.hidden = selected.size === 0;
  }

  function render() {
    rows.replaceChildren();
    find('#workspace-count').textContent = tasks ? String(tasks.length) : '';
    for (const task of tasks ?? []) {
      const row = rows.insertRow();
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.setAttribute('aria-label', 'تحديد ' + task.title);
      checkbox.checked = selected.has(task.id);
      checkbox.onchange = () => {
        if (checkbox.checked) selected.add(task.id);
        else selected.delete(task.id);
        selection();
      };
      row.insertCell().append(checkbox);
      for (const [field, label] of [['title', 'المهمة'], ['status', 'الحالة'], ['due', 'تاريخ الاستحقاق'], ['notes', 'الملاحظات']]) {
        const control = document.createElement(field === 'status' ? 'select' : 'input');
        control.setAttribute('aria-label', label + ' — ' + task.title);
        if (field === 'status') {
          for (const [value, name] of Object.entries(statuses)) control.add(new Option(name, value));
          control.dataset.state = task.status;
        } else {
          control.type = field === 'due' ? 'date' : 'text';
          control.dir = field === 'due' ? 'ltr' : 'auto';
          if (field !== 'due') control.maxLength = field === 'title' ? 180 : 1000;
        }
        control.value = task[field];
        control.onchange = async () => {
          const value = control.value;
          pending.add(control);
          control.disabled = true;
          report('جارٍ الحفظ…');
          try {
            const {task: saved} = await api('workspace', {action: 'edit', id: task.id, field, value});
            task[field] = saved[field];
            if (field === 'status') control.dataset.state = saved.status;
            report('تم الحفظ');
          } catch (error) {
            report(error.message);
          } finally {
            control.value = task[field];
            pending.delete(control);
            control.disabled = false;
          }
        };
        row.insertCell().append(control);
      }
    }
    selection();
  }

  async function loadTasks() {
    if (tasks || busy) return;
    busy = true;
    form.hidden = true;
    report('جارٍ تحميل المهام…');
    try {
      ({tasks} = await api('workspace'));
      render();
      form.hidden = false;
      report('');
    } catch (error) {
      report(error.message === 'Not found' ? 'مساحة المهام تحتاج تحديث خدمة تاروت.' : error.message);
    } finally {
      busy = false;
    }
  }

  selectAll.onchange = () => {
    selected.clear();
    if (selectAll.checked) for (const task of tasks ?? []) selected.add(task.id);
    render();
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || pending.size) return;
    const title = form.elements.title.value.trim();
    if (!title) return;
    busy = true;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const {task} = await api('workspace', {action: 'add', title});
      tasks.push(task);
      form.reset();
      render();
      report('تمت إضافة المهمة');
    } catch (error) {
      report(error.message);
    } finally {
      button.disabled = false;
      busy = false;
    }
  };

  remove.onclick = async () => {
    if (busy || pending.size || !selected.size) return;
    const ids = [...selected];
    busy = true;
    try {
      if (!await window.confirmControlAction('حذف المهام المحددة؟')) return;
      await api('workspace', {action: 'delete', ids});
      tasks = tasks.filter(task => !ids.includes(task.id));
      selected.clear();
      render();
      report('تم الحذف');
    } catch (error) {
      report(error.message);
    } finally {
      busy = false;
    }
  };

  const sync = () => {
    const next = location.hash === '#workspace';
    if (next === showing) return;
    showing = next;
    page.hidden = showing;
    board.hidden = !showing;
    document.title = showing ? 'مساحة | OS' : pageTitle;
    if (showing) {
      currentLink?.removeAttribute('aria-current');
      link.setAttribute('aria-current', 'page');
      void loadTasks();
    } else {
      link.removeAttribute('aria-current');
      currentLink?.setAttribute('aria-current', 'page');
    }
  };
  const go = hash => {
    if (location.hash !== hash) history.pushState(null, '', location.pathname + location.search + hash);
    layout.querySelector('.sidebar-toggle')?.setAttribute('aria-expanded', 'false');
    sync();
  };
  const plainClick = event => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
  link.onclick = event => {
    if (!plainClick(event)) return;
    event.preventDefault();
    go('#workspace');
  };
  currentLink?.addEventListener('click', event => {
    if (!showing || !plainClick(event)) return;
    event.preventDefault();
    go('');
  });
  window.addEventListener('hashchange', sync);
  sync();
};
