import {randomBytes} from 'node:crypto';
import seed from './launch-readiness-seed.json' with {type:'json'};

const statuses=new Set(['todo','doing','review','done','blocked','na']);
const priorities=new Set(['low','normal','high','critical']);
const partnerFields=['candidates','contact','owner','outreach','offers','setupCost','monthlyCost','transactionCost','requirements','timeline','contracts','rating','backup','decision'];
const blockers=new Set(['الحصول على الموافقات اللازمة قبل الإطلاق','إغلاق المشكلات الحرجة قبل الإطلاق','التأكد من الموافقات التنظيمية','تحديد معايير قرار الإطلاق Go/No-Go']);
const newId=()=>randomBytes(16).toString('hex');
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
const dayKey=date=>dayFormat.format(date);
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const percent=(done,total)=>total?Math.round(100*done/total):0;
const excluded=item=>item.status==='na';
const pending=item=>!excluded(item)&&item.status!=='done';

function newPlan(){
 const sections=seed.sections.map(({id,title,subtitle})=>({id,title,subtitle}));
 const items=seed.sections.flatMap(({id,items})=>items.map((title,i)=>({
  id:id+'-'+(i+1),sectionId:id,title,status:'todo',priority:blockers.has(title)?'critical':'normal',critical:blockers.has(title),
  description:'',owners:[],start:'',due:'',dependencies:[],notes:'',criteria:'',taskId:'',fileIds:[],uploads:[],
 })));
 return {sections,items,launchDate:'',audit:[],weeks:{}};
}

function measure(items,today){
 const applicable=items.filter(item=>!excluded(item));
 const complete=applicable.filter(item=>item.status==='done').length;
 const critical=applicable.filter(item=>item.critical&&pending(item));
 return {count:items.length,applicable:applicable.length,complete,
  active:applicable.filter(item=>item.status==='doing'||item.status==='review').length,
  overdue:applicable.filter(item=>pending(item)&&item.due&&item.due<today).length,
  blocked:applicable.filter(item=>item.status==='blocked').length,critical:critical.length,
  percent:percent(complete,applicable.length),ready:applicable.length>0&&complete===applicable.length&&critical.length===0};
}

const launchStatus={todo:'todo',progress:'doing',done:'done',blocked:'blocked'};
const taskStatus={todo:'todo',doing:'progress',review:'progress',done:'done',blocked:'blocked',na:'todo'};
function fromTask(item,task){
 return {...item,status:launchStatus[task.status]??item.status,due:task.due??'',
  owners:task.assignees??(task.assignee?[task.assignee]:[])};
}
function presentItems(plan,tasks=[]){
 const byId=new Map(tasks.map(task=>[task.id,task]));
 return plan.items.map(item=>{
  const task=byId.get(item.taskId);
  return task?fromTask(item,task):{...item,taskId:''};
 });
}
function record(plan,tasks,by,action,targets){
 const now=new Date(),today=dayKey(now);
 for(const target of targets)plan.audit.push({at:now.toISOString(),by,action,target});
 const week=new Date(today+'T00:00:00Z');
 week.setUTCDate(week.getUTCDate()-week.getUTCDay());
 plan.weeks[week.toISOString().slice(0,10)]=measure(presentItems(plan,tasks),today);
}
export function syncLaunchWorkspace(db,tasks,by,unlink=false){
 const plan=db.launchReadiness;
 if(!plan)return;
 const changed=new Map(tasks.map(task=>[task.id,task]));
 const linked=plan.items.filter(item=>changed.has(item.taskId));
 if(!linked.length)return;
 for(const item of linked){
  Object.assign(item,fromTask(item,changed.get(item.taskId)));
  if(unlink)item.taskId='';
 }
 record(plan,db.workspaceTasks,by,unlink?'unlinkTask':'editTask',linked.map(item=>item.title));
}

export async function handleLaunchReadiness(req,res,url,role,actor,db,ops){
 const {json,err,mutate,verifyAdmin,storage,seal,body,cleanName,teamPeople,personName,addWorkspaceTask}=ops;
 if(!['owner','admin'].includes(role))throw err(403,'جاهزية الإطلاق مخصصة للمالك والمدير');
 const plan=db.launchReadiness??newPlan();
 const today=dayKey(new Date());
 const route=url.pathname.split('/').at(-1);
 if(route==='launch-readiness-file'){
  if(req.method!=='GET')throw err(405,'طريقة الطلب غير مدعومة');
  const item=plan.items.find(entry=>entry.id===url.searchParams.get('item'));
  const file=item?.uploads.find(entry=>entry.id===url.searchParams.get('file'));
  if(!file)throw err(404,'المرفق غير موجود');
  const bytes=await storage('files/'+file.id+'.bin');
  if(!bytes)throw err(404,'المرفق غير موجود');
  res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),'Cache-Control':'no-store'});
  return res.end(bytes);
 }
 if(req.method==='GET'){
  const items=presentItems(plan,db.workspaceTasks);
  const owners=[...new Set([...teamPeople(db),...items.flatMap(item=>item.owners),...Object.values(db.invites).filter(i=>i.role==='admin'&&!i.revokedAt&&Date.parse(i.expiresAt)>Date.now()).map(i=>i.email),actor])];
  return json(res,200,{...plan,items,timeline:seed.timeline,today,actor,summary:measure(items,today),
   people:owners.map(id=>({id,name:personName(db,id)||id})),
  });
 }
 if(req.method!=='POST')throw err(405,'طريقة الطلب غير مدعومة');
 const input=await body(req,7*1024*1024);
 if(!input||typeof input!=='object'||Array.isArray(input))throw err(400,'الطلب غير صالح');
 const text=(value,max=3000)=>typeof value==='string'?value.trim().slice(0,max):'';
 const date=value=>{
  if(value&&!validDay(value))throw err(400,'التاريخ غير صالح');
  return value||'';
 };
 const removed=[];
 let linkedTaskId='';
 await mutate(async index=>{
  verifyAdmin(index);
  const current=index.launchReadiness??=newPlan();
  const item=current.items.find(entry=>entry.id===input.id);
  const section=current.sections.find(entry=>entry.id===input.id);
  let target='';
  switch(input.action){
   case 'date': current.launchDate=date(input.launchDate); target='موعد الإطلاق'; break;
   case 'section': {
    const title=text(input.title,160);
    if(!title)throw err(400,'أدخل اسم القسم');
    if(input.id&&!section)throw err(404,'القسم غير موجود');
    const fields={title,subtitle:text(input.subtitle,160)};
    if(section)Object.assign(section,fields);
    else current.sections.push({id:newId(),...fields});
    target=title;
    break;
   }
   case 'deleteSection': {
    if(!section)throw err(404,'القسم غير موجود');
    const deleted=current.items.filter(entry=>entry.sectionId===section.id);
    removed.push(...deleted.flatMap(entry=>entry.uploads.map(file=>file.id)));
    const ids=new Set(deleted.map(entry=>entry.id));
    current.items=current.items.filter(entry=>!ids.has(entry.id));
    current.items.forEach(entry=>{entry.dependencies=entry.dependencies.filter(id=>!ids.has(id));});
    current.sections=current.sections.filter(entry=>entry.id!==section.id);
    target=section.title;
    break;
   }
   case 'item': {
    if(input.id&&!item)throw err(404,'المتطلب غير موجود');
    const next={status:'todo',priority:'normal',...item,...input};
    const title=text(next.title,200);
    if(!title||!current.sections.some(entry=>entry.id===next.sectionId)||!statuses.has(next.status)||!priorities.has(next.priority))
     throw err(400,'أكمل بيانات المتطلب');
    let task=index.workspaceTasks?.find(task=>task.id===item?.taskId)??index.workspaceTasks?.find(task=>task.id===input.taskId);
    const start=date(next.start),due=date(next.due);
    if(!task&&start&&due&&due<start)throw err(400,'تاريخ التسليم يسبق تاريخ البداية');
    const ids=(value,valid)=>Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&valid(id)))]:[];
    const dependencies=ids(next.dependencies,id=>id!==input.id&&current.items.some(entry=>entry.id===id));
    const visited=new Set();
    function reachesCurrent(id){
     if(id===input.id)return true;
     if(visited.has(id))return false;
     visited.add(id);
     return (current.items.find(entry=>entry.id===id)?.dependencies??[]).some(reachesCurrent);
    }
    if(dependencies.some(reachesCurrent))throw err(400,'هذا الاعتماد يكوّن حلقة بين المتطلبات');
    if(!task&&next.status==='done'&&item?.status==='review')throw err(400,'استخدم زر الاعتماد لمتطلب قيد المراجعة');
    const owners=new Set([...teamPeople(index),...Object.values(index.invites).filter(i=>i.role==='admin'&&!i.revokedAt&&Date.parse(i.expiresAt)>Date.now()).map(i=>i.email),actor,...(item?.owners??[])]);
    let fields={sectionId:next.sectionId,title,description:text(next.description),criteria:text(next.criteria),notes:text(next.notes),
     owners:ids(next.owners,id=>owners.has(id)),status:next.status,priority:next.priority,critical:next.critical===true,start,due,dependencies,
     fileIds:ids(next.fileIds,id=>index.files.some(file=>file.id===id&&!file.private)),
     partner:Object.fromEntries(partnerFields.map(field=>[field,text(next.partner?.[field],1000)]).filter(([,value])=>value)),
     reviewedBy:next.status==='review'?(item?.status==='review'?item.reviewedBy:actor):'',
     approvedBy:next.status==='done'?item?.approvedBy??'':'',
    };
    if(!task&&input.addToWorkspace===true){
     const eligible=new Set(teamPeople(index));
     task=addWorkspaceTask(index,{title:text(title,180),description:text(fields.description,1000),status:taskStatus[fields.status],due,
      assignees:fields.owners.filter(owner=>eligible.has(owner))});
    }
    if(task)fields=fromTask(fields,task);
    fields.taskId=task?.id??'';
    if(input.addToWorkspace===true)linkedTaskId=fields.taskId;
    if(item)Object.assign(item,fields);
    else current.items.push({id:newId(),uploads:[],...fields});
    target=title;
    break;
   }
   case 'approve': {
    if(!item||item.status!=='review')throw err(409,'المتطلب ليس قيد المراجعة');
    if(index.workspaceTasks?.some(task=>task.id===item.taskId))throw err(409,'حدّث الحالة من المهمة المرتبطة');
    if(item.reviewedBy===actor)throw err(403,'الاعتماد من مسؤول آخر');
    item.status='done';
    item.approvedBy=actor;
    target=item.title;
    break;
   }
   case 'deleteItem': {
    if(!item)throw err(404,'المتطلب غير موجود');
    removed.push(...item.uploads.map(file=>file.id));
    current.items=current.items.filter(entry=>entry.id!==item.id);
    current.items.forEach(entry=>{entry.dependencies=entry.dependencies.filter(id=>id!==item.id);});
    target=item.title;
    break;
   }
   case 'upload': {
    if(!item)throw err(404,'المتطلب غير موجود');
    if(item.uploads.length>=15||typeof input.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))throw err(400,'المرفق غير صالح');
    const bytes=Buffer.from(input.data,'base64');
    if(!bytes.length||bytes.length>5*1024*1024)throw err(400,'الحد الأعلى للمرفق 5 م.ب');
    const file={id:newId(),name:cleanName(input.name),size:bytes.length};
    await storage('files/'+file.id+'.bin','PUT',seal(bytes));
    item.uploads.push(file);
    target=item.title+' · '+file.name;
    break;
   }
   case 'deleteUpload': {
    const file=item?.uploads.find(entry=>entry.id===input.fileId);
    if(!file)throw err(404,'المرفق غير موجود');
    item.uploads=item.uploads.filter(entry=>entry.id!==file.id);
    removed.push(file.id);
    target=item.title+' · '+file.name;
    break;
   }
   default:throw err(400,'إجراء غير معروف');
  }
  record(current,index.workspaceTasks,personName(index,actor)||actor,input.action,[target]);
 });
 for(const id of removed){
  try{await storage('files/'+id+'.bin','DELETE');}catch{console.warn('Launch attachment cleanup failed');}
 }
 return json(res,200,{ok:true,...(linkedTaskId?{taskId:linkedTaskId}:{})});
}
