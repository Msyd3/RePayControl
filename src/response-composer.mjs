import { attachSourceImages } from './web-search.mjs';

// Presentation is deliberately separate from the model and the tools. Facts
// stay available for explicit source requests; genuine options retain visual
// cards in their original numbered order. No missing image blocks the reply.
export async function composeChannelReply(plan,{env=process.env,fetcher=fetch,deadline=Date.now()+5500,enrich=attachSourceImages}={}){
  const evidence=plan.search?.state==='complete'&&Array.isArray(plan.search.results)?plan.search.results.slice(0,3):[];
  const references=evidence.map(({title,url,domain})=>({title,url,domain}));
  let results=[];
  if(plan.showSources&&evidence.length){
    if(plan.search.provider==='flight-options')results=evidence;
    else {
      try {results=await enrich(evidence,env,fetcher,deadline);}
      catch {results=evidence;}
    }
  }
  const serviceTask=['book','order'].includes(plan.intent)||
    plan.skill==='travel'&&plan.status==='clarifying'||
    results.length&&['shopping','orders','bookings','travel','restaurants'].includes(plan.skill);
  const service=serviceTask?{
    kind:((['order','search','compare'].includes(plan.intent)&&['shopping','orders'].includes(plan.skill))||plan.intent==='order')?'order':'booking',
    status:results.length?'options_ready':plan.status==='clarifying'?'clarifying':'unavailable',
    executionAllowed:false
  }:undefined;
  return {reply:plan.reply,results,references,followUp:plan.followUp||'',...(service?{service}:{})};
}
