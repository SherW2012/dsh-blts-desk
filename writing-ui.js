import {channels} from './channels.mjs';

const find=id=>document.getElementById(id);
const panels=[find('sources'),find('writing')];
const tabs=[find('sources-tab'),find('writing-tab')];
const targets=find('write-platform');
const feedSelect=find('write-source'),itemSelect=find('write-item');
const submit=find('write-send'),report=find('write-status'),history=find('write-history');
const detail=find('write-detail'),inspection=find('write-check-result');
const stageNames={prepared:'待交给 Gemini',sending:'正在派发',sent:'等待 Gemini 交稿',failed:'未发送，可重试',uncertain:'可从原会话取回',received:'文稿已取回'};
const stateName=job=>job.hasText?'已有文稿':stageNames[job.status]||job.status;
let feeds=new Map(),selected=null,jobId=null,requestKey=null,inFlight=false,refreshNumber=0;
function option(text,value){return new Option(text,value);}
function activate(index){
  tabs.forEach((tab,i)=>{
    const active=i===index;
    tab.classList.toggle('current',active);
    tab.setAttribute('aria-selected',String(active));
    panels[i].hidden=!active;
  });
  if(index===1){syncOptions();refreshJobs();}
}
tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>activate(i));
  tab.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?1:1-i;activate(n);tabs[n].focus();
  });
});
function selectItem(id,item){
  selected=item?{id,item:{...item}}:null;
  requestKey=null;
  enabled();
}
function enabled(){
  submit.disabled=inFlight||!selected||!targets.querySelector('input:checked');
}
function syncOptions(){
  const oldSource=selected?.id||feedSelect.value;
  feedSelect.replaceChildren(...channels.map(c=>option(c.title,c.id)));
  feedSelect.value=oldSource||channels[0].id;
  const list=feeds.get(feedSelect.value)?.items||[];
  itemSelect.replaceChildren(option('选择一条素材',''),...list.map((x,i)=>option(x.title,String(i))));
  if(selected?.id===feedSelect.value){
    const i=list.findIndex(x=>x.url===selected.item.url&&x.title===selected.item.title);
    if(i<0)itemSelect.add(option(selected.item.title+'（已选快照）','snapshot'));
    itemSelect.value=i<0?'snapshot':String(i);
  }else itemSelect.value='';
  enabled();
}
feedSelect.addEventListener('change',()=>{selectItem(null,null);syncOptions();});
itemSelect.addEventListener('change',()=>{
  if(itemSelect.value==='snapshot')return;
  selectItem(feedSelect.value,itemSelect.value===''?null:feeds.get(feedSelect.value)?.items?.[Number(itemSelect.value)]);
});
targets.addEventListener('change',()=>{requestKey=null;enabled();});
find('write-note').addEventListener('input',()=>{requestKey=null;});
export function updateWritingFeeds(values){feeds=new Map(values);if(!panels[1].hidden&&!inFlight)syncOptions();}
export function chooseWritingItem(id,item){selectItem(id,item);activate(1);tabs[1].focus();}
async function api(query='',input){
  const r=await fetch('/api/writing'+query,input?{method:'POST',headers:{'Content-Type':'application/json','X-BLTS-Client':'writing'},body:JSON.stringify(input)}:{cache:'no-store'});
  const body=await r.json();if(!r.ok)throw Error(body.error||'写稿接口不可用');return body;
}
async function refreshJobs(){
  const token=++refreshNumber;
  try{
    const {jobs}=await api();
    if(token!==refreshNumber)return;
    const list=jobs.map(j=>option((j.platform==='x'?'X':'小红书')+' · '+j.title+' · '+stateName(j),j.id));
    history.replaceChildren(option('选择任务',''),...list);
    if(jobId&&jobs.some(j=>j.id===jobId))history.value=jobId;
    if(!jobId)return;
    const chosen=jobId,job=await api('?id='+encodeURIComponent(chosen));
    if(token!==refreshNumber||jobId!==chosen)return;
    detail.hidden=false;
    find('write-job-status').textContent=stateName(job)+(job.notice?' · '+job.notice:'');
    const previous=find('write-draft').textContent;
    find('write-draft').textContent=job.draft||'';
    find('write-draft').hidden=!job.draft;
    if(previous!==find('write-draft').textContent)inspection.replaceChildren();
    find('write-check').hidden=!(job.platform==='xhs'&&job.hasText);
    const retryButton=find('write-retry');
    retryButton.hidden=job.hasText;
    retryButton.dataset.collect=['sending','sent','uncertain'].includes(job.status)?'1':'0';
    retryButton.textContent=retryButton.dataset.collect==='1'?'从原会话取回':'交给固定 Gemini 会话';
  }catch(error){if(token===refreshNumber)report.textContent=error.message;}
}
history.addEventListener('change',()=>{jobId=history.value||null;detail.hidden=true;inspection.replaceChildren();refreshJobs();});
async function dispatch(retry){
  if(inFlight)return;
  inFlight=true;
  const retryButton=find('write-retry');
  retryButton.disabled=true;
  for(const node of [feedSelect,itemSelect,targets,find('write-note')])node.disabled=true;
  enabled();
  try{
    let id=jobId;
    if(!retry){
      requestKey??=crypto.randomUUID();
      report.textContent='正在保存单平台任务…';
      const job=await api('',{op:'create',id:requestKey,platform:targets.querySelector('input:checked').value,sourceId:selected.id,item:selected.item,note:find('write-note').value});
      id=job.id;jobId=id;inspection.replaceChildren();detail.hidden=true;
    }
    const op=retry&&retryButton.dataset.collect==='1'?'collect':'send';
    report.textContent=op==='collect'?'正在取回原会话回复…':'正在交给固定 Gemini 会话…';
    const job=await api('',{op,id});
    report.textContent=job.notice||stateName(job);
    await refreshJobs();
  }catch(error){report.textContent=error.message;await refreshJobs();}
  finally{
    for(const node of [feedSelect,itemSelect,targets,find('write-note')])node.disabled=false;
    retryButton.disabled=false;inFlight=false;enabled();
  }
}
submit.addEventListener('click',()=>dispatch(false));
find('write-retry').addEventListener('click',()=>dispatch(true));
find('write-reload').addEventListener('click',refreshJobs);
find('write-check').addEventListener('click',async()=>{
  const id=jobId;
  try{
    const result=await api('?id='+encodeURIComponent(id)+'&check=1');
    if(id!==jobId)return;
    const lines=['标题 '+result.titleLength+' 字 · 正文含话题 '+result.bodyLength+' 字 · '+result.tagCount+' 个话题',
      '命中 '+result.risks.length+' 处词语 · '+result.duplicates.length+' 处重合 · 对照 '+result.historicalFiles+' 份历史文本',
      ...result.defects,...result.risks.map(x=>'第 '+x.line+' 行 · '+x.term+'　'+x.context),...result.duplicates.map(x=>'第 '+x.line+' 行与 '+x.reference+' 重合：'+x.excerpt),...result.readIssues,result.coverage];
    inspection.textContent=lines.join('\n');
  }catch(error){inspection.textContent=error.message;}
});
setInterval(()=>{if(!document.hidden&&!panels[1].hidden&&!inFlight)refreshJobs();},10000);
enabled();
