import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,rename,readdir,stat,access,rm,rmdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {composeRequest} from './writing-message.mjs';
import {checkXhs} from './xhs-check.mjs';
import {channels} from './channels.mjs';


const root=path.dirname(fileURLToPath(import.meta.url));
const home=path.join(process.env.BLTS_DATA||path.join(root,'data'),'writing');
const docs=path.join(process.env.BLTS_VAULT||path.join(root,'vault'),'写作标准');
const rules={x:['X 撰写标准.md','泊舟风格改写Prompt.md'],xhs:['小红书撰写与生成工作流.md']};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const loading=new Set();
let dispatchBusy=false;
const fail=(status,message)=>Object.assign(new Error(message),{status});
function folder(id){if(typeof id!=='string'||!uuid.test(id))throw fail(400,'任务编号无效');return path.join(home,id);}
async function getTask(id){
  try{return JSON.parse(await readFile(path.join(folder(id),'task.json'),'utf8'));}
  catch(e){if(e.code==='ENOENT')throw fail(404,'找不到该写稿任务');throw e;}
}
const output=t=>t.platform==='x'?'X.md':'drift.md';
async function describe(t){
  let hasText=false;
  try{hasText=(await stat(path.join(folder(t.id),output(t)))).size>0;}catch(e){if(e.code!=='ENOENT')throw e;}
  return {id:t.id,platform:t.platform,title:t.item.title,created:t.created,status:t.status,notice:t.notice||'',hasText};
}
async function save(task){
  const dest=path.join(folder(task.id),'task.json'),tmp=dest+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(task,null,2),'utf8');await rename(tmp,dest);
}
async function list(){
  await mkdir(home,{recursive:true});
  const ds=await readdir(home,{withFileTypes:true});
  const jobs=await Promise.all(ds.filter(e=>e.isDirectory()&&uuid.test(e.name)).map(async e=>describe(await getTask(e.name))));
  return jobs.sort((a,b)=>b.created.localeCompare(a.created));
}
function clean(value,max,required=false){
  if(value==null&&!required)return '';
  if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw fail(400,'任务字段为空、过长或格式有误');
  return value;
}
function brief(t){
  const platform=t.platform==='x'?'X':'小红书';
  return ['# BLTS '+platform+' 写稿任务','', '固定会话：BLTS · '+platform+' 写作','任务号：'+t.id,
    '本地素材快照保存在 task.json。派发时 BLTS 读取当时的 Obsidian 平台规范，将正文随所选素材交给对应的固定会话。',
    ...rules[t.platform].map(name=>'- '+path.join(docs,name)),
    'Gemini 直接在会话中回复，BLTS 按任务号取回并保存为 '+output(t)+'。'].join('\n');
}
async function create(input){
  const dir=folder(input.id);
  if(typeof input.platform!=='string'||!Object.hasOwn(rules,input.platform)||!channels.some(c=>c.id===input.sourceId))throw fail(400,'只接受一个目标平台和一个已选来源');
  const src=input.item||{},url=URL.parse(clean(src.url,6000,true));
  if(!url||!['http:','https:'].includes(url.protocol)||url.username||url.password)throw fail(400,'原文链接无效');
  const item={title:clean(src.title,30000,true),url:src.url,author:clean(src.author,3000),publishedAt:clean(src.publishedAt,100),summary:clean(src.summary,65000)};
  const task={id:input.id,platform:input.platform,sourceId:input.sourceId,item,note:clean(input.note,6000),created:new Date().toISOString(),status:'prepared'};
  if(loading.has(task.id))throw fail(409,'该任务正在保存');
  loading.add(task.id);
  try{
    await mkdir(home,{recursive:true});
    try{
      const prior=await getTask(task.id);
      if(prior.platform!==task.platform||prior.sourceId!==task.sourceId||prior.note!==task.note||JSON.stringify(prior.item)!==JSON.stringify(task.item))throw fail(409,'相同任务号的内容发生变化');
      return describe(prior);
    }catch(e){if(e.status!==404)throw e;}
    for(const name of rules[task.platform])await access(path.join(docs,name));
    const tmp=path.join(home,'.new-'+randomUUID());
    await mkdir(tmp);
    try{
      await writeFile(path.join(tmp,'task.json'),JSON.stringify(task,null,2));
      await writeFile(path.join(tmp,'brief.md'),brief(task));
      await rename(tmp,dir);
    }catch(error){
      await rm(path.join(tmp,'task.json'),{force:true});
      await rm(path.join(tmp,'brief.md'),{force:true});
      await rmdir(tmp);
      throw error;
    }
    return describe(task);
  }finally{loading.delete(task.id);}
}
async function watch(task,collect){
  let submitted=collect;
  let downstreamError=null;
  let writes=Promise.resolve();
  try{
    const shell=path.join(process.env.SystemRoot||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
    const child=spawn(shell,['-NoLogo','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',path.join(root,'fixed-send.ps1'),
      '-Platform',task.platform,'-Id',task.id,'-TaskDirectory',folder(task.id),'-Mode',collect?'Collect':'Deliver','-WaitSeconds','900'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    let buffer='',errorText='';
    child.stderr.setEncoding('utf8');child.stderr.on('data',c=>{errorText=(errorText+c).slice(-3000);});
    child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>{
      buffer+=chunk;
      const list=buffer.split(/\r?\n/);buffer=list.pop();
      for(const line of list){
        if(line.trim()==='SUBMITTING')submitted=true;
        if(line.trim()==='SUBMITTED'){
          submitted=true;
          writes=writes.then(async()=>{task.status='sent';task.notice='已发送到本平台固定会话，正在等待调研与写稿';await save(task);}).catch(e=>{downstreamError=e;});
        }
      }
    });
    const timer=setTimeout(()=>child.kill(),950000);
    let code;
    try{code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});}finally{clearTimeout(timer);}
    await writes;
    if(downstreamError)throw downstreamError;
    if(code!==0)throw Error(errorText.slice(-1000)||'Desktop helper exited');
    const reply=await readFile(path.join(folder(task.id),'response.txt'),'utf8');
    if(!reply.trim())throw Error('Empty reply');
    const dest=path.join(folder(task.id),output(task)),tmp=dest+'.'+randomUUID()+'.tmp';
    await writeFile(tmp,reply,'utf8');await rename(tmp,dest);
    task.status='received';task.notice='已从本平台固定会话按任务号取回正文';
    if(task.platform==='xhs'){
      try{
        const report=await checkXhs(folder(task.id),task.item);
        await writeFile(path.join(folder(task.id),'check.json'),JSON.stringify(report,null,2),'utf8');
        task.notice+='；本地查词 '+report.risks.length+' 处、重复提示 '+report.duplicates.length+' 处';
      }catch{task.notice+='；本地检查暂未完成，可重新运行';}
    }
  }catch(e){
    task.status=submitted?'uncertain':'failed';
    task.notice=submitted?'未取到带本任务号的完整回复，可在原会话取回，无需重发。':'未发送。请确认电脑已登录、Antigravity 已打开、对应固定会话可见且输入框无草稿。';
    console.error('BLTS writing '+task.id+': '+e.message);
  }finally{
    try{await save(task);}finally{dispatchBusy=false;}
  }
}
async function send(id,collect){
  if(dispatchBusy)throw fail(409,'电脑正在处理一项 Gemini 派稿，请等待该任务取回后再操作');
  dispatchBusy=true;
  let owned=false;
  try{
    const task=await getTask(id),info=await describe(task);
    if(info.hasText)return info;
    if(collect&&!['sending','sent','uncertain'].includes(task.status))throw fail(409,'该任务还没有可取回的派发');
    if(!collect&&!['prepared','failed'].includes(task.status))return info;
    if(!collect){
      const message=await composeRequest(task,docs);
      await writeFile(path.join(folder(id),'request.txt'),message,'utf8');
    }
    task.status=collect?'sent':'sending';task.notice=collect?'正在原会话查找任务回执':'正在按平台 ID 定位固定会话';
    await save(task);
    const summary=await describe(task);
    owned=true;
    void watch(task,collect).catch(e=>console.error('BLTS could not save task status',e));
    return summary;
  }finally{if(!owned)dispatchBusy=false;}
}

export async function writingRequest(req,port){
  const url=new URL(req.url,'http://127.0.0.1:'+port);
  const id=url.searchParams.get('id');
  if(req.method==='GET'){
    if(!id)return {jobs:await list()};
    const task=await getTask(id),info=await describe(task);
    if(url.searchParams.get('check')==='1'){
      if(task.platform!=='xhs'||!info.hasText)throw fail(409,'请先选择已有正文的小红书任务');
      return checkXhs(folder(id),task.item);
    }
    return {...info,sourceId:task.sourceId,item:task.item,note:task.note,draft:info.hasText?await readFile(path.join(folder(id),output(task)),'utf8'):''};
  }
  if(req.method!=='POST')throw fail(405,'不支持该方法');
  if(req.headers['x-blts-client']!=='writing'||(req.headers.origin&&req.headers.origin!=='http://127.0.0.1:'+port))throw fail(403,'请求来源不匹配');
  const chunks=[];let size=0;
  for await(const part of req){size+=part.length;if(size>450000)throw fail(413,'任务过长');chunks.push(part);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail(400,'不是有效 JSON');}
  if(input?.op==='create')return create(input);
  if(input?.op==='send')return send(input.id,false);
  if(input?.op==='collect')return send(input.id,true);
  throw fail(400,'无效的写稿操作');
}
