'use strict';

window.mountLaunchReadiness = (host, api) => {
  const states = {todo:'لم يبدأ',doing:'قيد التنفيذ',review:'قيد المراجعة',done:'مكتمل',blocked:'متوقف',na:'غير منطبق'};
  const actions = {date:'تعديل موعد الإطلاق',section:'حفظ قسم',deleteSection:'حذف قسم',item:'حفظ متطلب',approve:'اعتماد الاكتمال',deleteItem:'حذف متطلب',upload:'إضافة مرفق',deleteUpload:'حذف مرفق',editTask:'تحديث من المهام',unlinkTask:'فك ربط المهمة'};
  const views = {all:'الأقسام',critical:'المتطلبات الحرجة',late:'المتطلبات المتأخرة',timeline:'الخطة الزمنية',weekly:'التقدم الأسبوعي',audit:'سجل التعديلات'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const option = (value,label,selected) => `<option value="${esc(value)}"${selected?' selected':''}>${esc(label)}</option>`;
  const choices = (labels,selected) => Object.entries(labels).map(([value,label])=>option(value,label,value===selected)).join('');
  const picker = (items,selected,label='name') => items.map(item=>option(item.id,item[label],selected.includes(item.id))).join('');
  const dayCount = (today,date) => Math.round((Date.parse(date)-Date.parse(today))/86400000);
  const applicable = item => item.status!=='na';
  const outstanding = item => applicable(item)&&item.status!=='done';
  const late = item => outstanding(item)&&item.due&&item.due<data.today;
  let data, sectionId='', view='all', filters={}, loading;
  host.innerHTML='<div class="launch-content"></div><dialog class="workspace-sheet launch-dialog" aria-labelledby="launch-dialog-title"></dialog>';
  const content=host.querySelector('.launch-content');
  const dialog=host.querySelector('dialog');

  const rowsFor = id => data.items.filter(item=>item.sectionId===id);
  const ownerNames = item => item.owners.map(id=>data.people.find(person=>person.id===id)?.name??id).join('، ')||'—';
  function itemRow(item){
    const owner=ownerNames(item);
    const deadline=item.due?`<span class="${late(item)?'launch-late':''}"><bdi>${esc(item.due)}</bdi>${late(item)?' · متأخر':''}</span>`:'';
    return `<tr><td><button type="button" class="workspace-task-title" data-item="${esc(item.id)}">${esc(item.title)}</button>
      <div class="launch-row-meta">${owner==='—'?'':esc(owner)}${deadline}</div></td>
      <td class="launch-extra-column">${esc(owner)}</td><td><span class="launch-badge" data-state="${esc(item.status)}">${esc(states[item.status])}</span></td>
      <td class="launch-extra-column">${deadline||'—'}</td></tr>`;
  }
  const table = items => `<div class="launch-table"><table class="launch-items"><thead><tr><th>المتطلب</th><th class="launch-extra-column">المسؤول</th><th>الحالة</th><th class="launch-extra-column">التسليم</th></tr></thead><tbody>${items.map(itemRow).join('')||'<tr><td colspan="4">لا توجد متطلبات مطابقة</td></tr>'}</tbody></table></div>`;

  function filteredItems(id){
    return rowsFor(id).filter(item=>
        (!filters.owner||item.owners.includes(filters.owner))&&(!filters.status||item.status===filters.status)&&
        (!filters.q||item.title.toLowerCase().includes(filters.q.toLowerCase())));
  }

  function render(){
    const summary=data.summary, section=data.sections.find(entry=>entry.id===sectionId);
    if(sectionId&&!section)sectionId='';
    const menu=buttons=>`<details class="launch-menu"><summary aria-label="خيارات">•••</summary><div>${buttons}</div></details>`;
    const heading=`${section?'<button type="button" class="launch-back" data-home>‹ كل الأقسام</button>':''}
      <header class="launch-header"><h1>${esc(section?.title??'الجدول الزمني')}</h1>
      <div>${section?'<button type="button" class="primary" data-add-item>إضافة متطلب</button>'+menu('<button type="button" data-section-edit>تعديل القسم</button>'):
      '<button type="button" class="primary" data-add-section>إضافة قسم</button>'+menu('<button type="button" data-date>موعد الإطلاق</button><button type="button" data-export>تصدير التقرير</button>')}</div></header>`;
    if(section){
      content.innerHTML=heading+`<div class="launch-filters">
        <input name="q" type="search" aria-label="بحث في المتطلبات" placeholder="بحث في المتطلبات" value="${esc(filters.q)}">
        <details class="launch-menu"><summary>تصفية</summary><div>
        <label>المسؤول<select name="owner">${option('','الكل',!filters.owner)}${picker(data.people,[filters.owner])}</select></label>
        <label>الحالة<select name="status">${option('','الكل',!filters.status)}${choices(states,filters.status)}</select></label></div></details></div>`+table(filteredItems(section.id));
      return;
    }
    const critical=data.items.filter(item=>item.critical&&outstanding(item));
    const lateItems=data.items.filter(late);
    const weekPoints=Object.entries(data.weeks).sort(([a],[b])=>a.localeCompare(b));
    content.innerHTML=heading+`<div class="launch-overview">
      <div class="launch-overview-progress"><div><strong>${summary.applicable?summary.percent+'%':'—'}</strong> الجاهزية <small>${summary.complete} من ${summary.count} مكتمل</small></div>
      <progress aria-label="نسبة الجاهزية" value="${summary.percent}" max="100"></progress></div>
      <p class="launch-decision" data-ready="${summary.ready}">${summary.ready?'اكتملت المتطلبات المنطبقة':summary.critical?'الإطلاق متوقف على '+summary.critical+' متطلبات حرجة':'متطلبات الإطلاق قيد التجهيز'}${data.launchDate?' · '+Math.max(0,dayCount(data.today,data.launchDate))+' يوم متبقٍ':''}</p>
      <details class="launch-more"><summary>تفاصيل التقدم</summary><p>${summary.active} قيد التنفيذ أو المراجعة · ${summary.overdue} متأخر · ${summary.blocked} متوقف${data.launchDate?' · موعد الإطلاق '+esc(data.launchDate):''}</p></details></div>
      <div class="launch-views"><select data-view aria-label="عرض الجاهزية">${choices(views,view)}</select></div>`+
      ({
        all:`<div class="launch-cards">${data.sections.map(entry=>{
          const applicableItems=rowsFor(entry.id).filter(applicable);
          const completed=applicableItems.filter(item=>item.status==='done').length;
          const pct=applicableItems.length?Math.round(completed/applicableItems.length*100):0;
          return `<button type="button" data-section="${esc(entry.id)}"><strong>${esc(entry.title)}</strong><small>${esc(entry.subtitle)}</small><progress aria-label="نسبة جاهزية القسم" value="${pct}" max="100"></progress><span>${completed} / ${applicableItems.length} · ${applicableItems.length?pct+'%':'—'}</span></button>`;
        }).join('')}</div>`,
        critical:table(critical),late:table(lateItems),
        timeline:`<div class="launch-cards">${data.timeline.map(phase=>`<article><h2>${esc(phase.title)}</h2><ul>${phase.items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></article>`).join('')}</div>`,
        weekly:weekPoints.length?`<div class="launch-weeks">${weekPoints.map(([week,s])=>`<div><bdi>${esc(week)}</bdi><progress aria-label="جاهزية الأسبوع" value="${s.percent}" max="100"></progress><span>${s.percent}%</span></div>`).join('')}</div>`:'<p>يظهر التقدم الأسبوعي بعد أول تعديل.</p>',
        audit:data.audit.length?`<div class="launch-table"><table><thead><tr><th>الوقت</th><th>المسؤول</th><th>الإجراء</th><th>التفاصيل</th></tr></thead><tbody>${[...data.audit].reverse().map(entry=>`<tr><td>${esc(new Date(entry.at).toLocaleString('ar-SA',{calendar:'gregory',numberingSystem:'latn',timeZone:'Asia/Riyadh'}))}</td><td>${esc(entry.by)}</td><td>${esc(actions[entry.action])}</td><td>${esc(entry.target)}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد تعديلات بعد.</p>',
      })[view];
  }

  async function load(){
    if(loading)return loading;
    if(!data)content.textContent='جارٍ تحميل الجدول الزمني…';
    loading=api('launch-readiness').then(result=>{data=result;render();})
      .catch(error=>{content.replaceChildren();const p=document.createElement('p');p.textContent=error.message;content.append(p);})
      .finally(()=>{loading=null;});
    return loading;
  }

  function openEditor(title,fields,submit,extra=''){
    dialog.innerHTML=`<form><header><h2 id="launch-dialog-title">${esc(title)}</h2><button type="button" data-close aria-label="إغلاق">×</button></header>
      <div class="launch-dialog-body">${fields}</div>
      <footer><p role="alert" class="workspace-sheet-error"></p><div class="workspace-sheet-actions"><button type="submit" class="primary">حفظ</button>${extra}</div></footer></form>`;
    const form=dialog.querySelector('form');
    const error=form.querySelector('[role=alert]');
    const submitButtons=[...form.querySelectorAll('[type=submit]')];
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submitButtons[0].disabled)return;
      if(!form.reportValidity())return;
      submitButtons.forEach(button=>{button.disabled=true;});
      error.textContent='';
      try{
        const result=await submit(new FormData(form),event.submitter);
        dialog.close();
        if(result?.taskId)location.hash=workspaceHash(result.taskId);
        else await load();
      }
      catch(e){error.textContent=e.message;}
      finally{submitButtons.forEach(button=>{button.disabled=false;});}
    };
    const close=dialog.querySelector('[data-close]');
    close.onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
    close.focus({preventScroll:true});
  }
  const field = (label,name,value='',type='text',spec='') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${spec}></label>`;
  const area = (label,name,value='',limit=3000) => `<label>${label}<textarea name="${name}" maxlength="${limit}" rows="2">${esc(value)}</textarea></label>`;
  const dateField = (label,name,value) => `<div class="launch-date"><label>${label}<span>
    <input type="date" name="${name}" value="${esc(value)}" data-empty="${!value}">
    <span class="launch-date-placeholder" aria-hidden="true">اختر التاريخ</span></span></label>
    <button type="button" data-clear-date="${name}" aria-label="مسح ${label}" ${value?'':'hidden'}>×</button></div>`;
  const workspaceHash = id => '#workspace?task='+encodeURIComponent(id);
  function mutate(action,fields){return api('launch-readiness',{action,...fields});}

  function editSection(section){
    openEditor(section?'تعديل القسم':'إضافة قسم',field('اسم القسم','title',section?.title,'text','required maxlength="160"')+field('الاسم الإنجليزي','subtitle',section?.subtitle,'text','maxlength="160"'),
      values=>mutate('section',{id:section?.id,...Object.fromEntries(values)}),section?'<button type="button" data-delete-section>حذف القسم</button>':'');
  }

  function editItem(item){
    const entry=item??{sectionId,status:'todo'};
    const tracking=item?`<dl class="launch-task-meta"><div><dt>الحالة</dt><dd>${esc(states[entry.status])}</dd></div>
      <div><dt>تاريخ التسليم</dt><dd><bdi>${esc(entry.due||'—')}</bdi></dd></div></dl>`:'';
    const workspaceLink=entry.taskId?`<a class="launch-task-link" data-open-task href="${esc(workspaceHash(entry.taskId))}">فتح المهمة</a>`:'';
    const remove=item?'<button type="button" class="launch-remove" data-delete-item>حذف المتطلب</button>':'';
    const fields=field('اسم المتطلب','title',entry.title,'text','required maxlength="200"')+area('الوصف','description',entry.description)+tracking+workspaceLink+remove;
    const taskButton=entry.taskId?'':'<button type="submit" class="launch-add-task" data-add-to-workspace>إضافة إلى المهام</button>';
    openEditor(item?'تفاصيل المتطلب':'إضافة متطلب',fields,(values,button)=>mutate('item',{
      ...Object.fromEntries(values),id:entry.id,sectionId:entry.sectionId,addToWorkspace:button?.hasAttribute('data-add-to-workspace')===true,
    }),taskButton);
    dialog.dataset.item=entry.id??'';
  }

  function download(blob,name){
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportReport(){
    const report=[['القسم','المتطلب','المسؤولون','الحالة','البداية','التسليم','حرج','الاعتمادات','الملاحظات','معيار الاكتمال']];
    data.items.forEach(item=>report.push([
      data.sections.find(section=>section.id===item.sectionId)?.title,item.title,ownerNames(item),states[item.status],item.start,item.due,item.critical?'نعم':'لا',
      item.dependencies.map(id=>data.items.find(other=>other.id===id)?.title).filter(Boolean).join('، '),item.notes,item.criteria,
    ]));
    const csv=report.map(row=>row.map(value=>{const cell=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(cell)?"'":'')+cell.replaceAll('"','""')+'"';}).join(',')).join('\r\n');
    download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'repay-launch-readiness.csv');
  }

  function applyFilter(event){
    const field=event.target;
    if(!field.closest('.launch-filters'))return;
    filters[field.name]=field.value;
    content.querySelector('.launch-table').outerHTML=table(filteredItems(sectionId));
  }
  content.addEventListener('input',event=>{if(event.target.name==='q')applyFilter(event);});
  content.addEventListener('change',event=>{
    if(event.target.matches('[data-view]')){view=event.target.value;render();}
    else if(event.target.tagName==='SELECT')applyFilter(event);
  });
  content.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||!data)return;
    if(button.dataset.section){sectionId=button.dataset.section;filters={};render();}
    else if(button.hasAttribute('data-home')){sectionId='';view='all';render();}
    else if(button.dataset.item)editItem(data.items.find(item=>item.id===button.dataset.item));
    else if(button.hasAttribute('data-add-item'))editItem();
    else if(button.hasAttribute('data-add-section'))editSection();
    else if(button.hasAttribute('data-section-edit'))editSection(data.sections.find(section=>section.id===sectionId));
    else if(button.hasAttribute('data-export'))exportReport();
    else if(button.hasAttribute('data-date'))openEditor('موعد الإطلاق',dateField('التاريخ المستهدف','launchDate',data.launchDate),values=>mutate('date',{launchDate:values.get('launchDate')}));
    const menu=button.closest('details.launch-menu');
    if(menu)menu.open=false;
  });

  function syncDate(input){
    input.dataset.empty=String(!input.value);
    input.closest('.launch-date').querySelector('[data-clear-date]').hidden=!input.value;
  }
  for(const type of ['input','change'])dialog.addEventListener(type,event=>{
    if(event.target.type==='date')syncDate(event.target);
  });

  dialog.addEventListener('click',async event=>{
    if(event.target.closest('[data-open-task]'))dialog.close();
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    if(button.dataset.clearDate){
      const input=button.previousElementSibling.querySelector('input');
      // Recreate the input to clear WebKit's partially edited date segments as well as its value.
      const empty=document.createElement('input');
      empty.type='date';
      empty.name=input.name;
      input.replaceWith(empty);
      syncDate(empty);
      return;
    }
    const item=data?.items.find(entry=>entry.id===dialog.dataset.item);
    let action, payload;
    if(button.hasAttribute('data-delete-section')){action='deleteSection';payload={id:sectionId};}
    if(button.hasAttribute('data-delete-item')&&item){action='deleteItem';payload={id:item.id};}
    if(!action)return;
    button.disabled=true;
    try{
      if(action.startsWith('delete')&&!await window.confirmControlAction(action==='deleteSection'?'حذف القسم ومتطلباته؟':'تأكيد الحذف؟'))return;
      await mutate(action,payload);
      dialog.close();await load();
    }catch(error){dialog.querySelector('[role=alert]').textContent=error.message;}
    finally{button.disabled=false;}
  });
  return {activate:load};
};
