import path from 'node:path';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const sections=['笔记标题','封面','滑图','正文','话题','配图来源'];
const riskWords=/百分之百有效|百分百有效|100[%％]有效|全网第一|彻底解决|彻底|唯一|极致|免费|登顶|最(?!近|后|初|新|终|早)|加我微信|加微信|私信领(?:取)?|扫码进群|扫码加群/g;
const segmenter=new Intl.Segmenter('zh',{granularity:'grapheme'});
const count=s=>Array.from(segmenter.segment(s)).length;
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const windowSize=18;
async function directory(dir){try{return await readdir(dir,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return [];throw e;}}

function parse(text) {
  const groups=new Map(sections.map(name=>[name,[]]));
  const missing=new Set(sections);
  const lines=[];
  let section=null;
  for(const [index,raw] of text.split(/\r?\n/).entries()){
    const heading=/^##\s+(.+?)\s*$/.exec(raw);
    if(heading){section=groups.has(heading[1])?heading[1]:null;missing.delete(section);continue;}
    const value=raw.replace(/^#{1,6}\s+/,'').trim();
    if(!section||section==='配图来源'||!value)continue;
    groups.get(section).push(value);
    lines.push({section,line:index+1,value});
  }
  return {groups,missing:[...missing],lines};
}
async function references(jobDir,source,archive) {
  const files=[];
  const issues=[];
  const numbered=(await directory(archive)).filter(e=>e.isDirectory()&&/^\d+$/.test(e.name));
  if(!numbered.length)issues.push('未找到前沿号历史目录');
  for(const e of numbered){
    const dir=path.join(archive,e.name),entries=await directory(dir);
    const names=entries.map(x=>x.name);
    const chosen=names.includes('drift.md')?['drift.md']:names.filter(n=>/^文案.*\.txt$/i.test(n));
    for(const n of chosen)files.push(path.join(dir,n));
  }
  for(const e of await directory(path.dirname(jobDir))){
    if(!e.isDirectory()||e.name===path.basename(jobDir))continue;
    const target=path.join(path.dirname(jobDir),e.name,'drift.md');
    if((await directory(path.dirname(target))).some(x=>x.name==='drift.md'&&x.isFile()))files.push(target);
  }
  const texts=[];
  for(const file of files){
    try{
      const raw=await readFile(file,'utf8');
      // Historical packages use numbered headings. Discard image URLs and production notes.
      const visible=raw.split(/^##\s+(?:5[.、．]\s*)?(?:[相新配真实]*闻?图片|配图来源|编辑备注|核验备注).*$/m)[0]
        .split(/\r?\n/).filter(l=>!/^##\s/.test(l)&&!/^https?:\/\//i.test(l.trim())).join('\n');
      texts.push({name:file,text:visible});
    }catch(e){issues.push(file+' '+e.code);}
  }
  if(source)texts.push({name:'本次选定素材',text:[source.title,source.summary].filter(Boolean).join('\n')});
  return {texts,historical:files.length,issues};
}

export async function checkXhs(jobDir,source,archive=process.env.BLTS_XHS_ARCHIVE||path.join(path.dirname(fileURLToPath(import.meta.url)),'data','history')){
  const raw=await readFile(path.join(jobDir,'drift.md'),'utf8');
  const {groups,missing,lines}=parse(raw);
  const defects=missing.map(s=>'缺少分区：'+s);
  for(const s of sections.slice(0,-1))if(!missing.includes(s)&&!groups.get(s).length)defects.push('分区为空：'+s);
  const title=groups.get('笔记标题').join('');
  const body=groups.get('正文').join('\n'),tags=groups.get('话题').join(' ');
  const titleLength=count(title),bodyLength=count([body,tags].filter(Boolean).join('\n'));
  const tagCount=((body+' '+tags).match(/#[^#\s]+/gu)||[]).length;
  if(titleLength>20)defects.push('标题超过 20 字');
  if(bodyLength>1000)defects.push('正文与话题合计超过 1000 字');
  if(tagCount>10)defects.push('话题超过 10 个');
  if(/(?:https?:\/\/|www\.)/i.test(body+' '+tags))defects.push('正文或话题中含外部链接');
  const risks=[],duplicates=[],grams=new Map(),sentences=[];
  for(const entry of lines){
    for(const hit of entry.value.normalize('NFKC').matchAll(riskWords))risks.push({section:entry.section,line:entry.line,term:hit[0],context:entry.value});
    for(const sentence of entry.value.split(/[。！？；]/u)){
      const normal=normalize(sentence);
      if(normal.length<windowSize)continue;
      const index=sentences.push({...entry,sentence:sentence.trim()})-1;
      const prior=new Set();
      for(let i=0;i<=normal.length-windowSize;i++){
        const gram=normal.slice(i,i+windowSize);
        let ids=grams.get(gram);if(!ids)grams.set(gram,ids=new Set());
        for(const id of ids)if(sentences[id].line!==entry.line)prior.add(sentences[id].line);
        ids.add(index);
      }
      for(const line of prior)duplicates.push({line:entry.line,reference:'本稿第 '+line+' 行',excerpt:sentence.trim()});
    }
  }
  const refs=await references(jobDir,source,archive);
  for(const ref of refs.texts){
    const seen=new Set();
    for(const line of ref.text.split(/\r?\n/)){
      const normal=normalize(line);
      for(let i=0;i<=normal.length-windowSize;i++){
        const piece=normal.slice(i,i+windowSize);
        for(const id of grams.get(piece)||[]){
          if(seen.has(id))continue;
          seen.add(id);
          duplicates.push({line:sentences[id].line,reference:ref.name,excerpt:piece});
        }
      }
    }
  }
  return {titleLength,bodyLength,tagCount,risks,duplicates,defects,historicalFiles:refs.historical,readIssues:refs.issues,
    coverage:'本地词表、稿内、选定素材标题及摘要、可读的历史文本。查重提示连续 18 个规范化字符相同的片段；未检测图片像素或平台在线词库。'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const job=path.resolve(process.argv[2]||'.');
  const task=JSON.parse(await readFile(path.join(job,'task.json'),'utf8'));
  if(task.platform!=='xhs')throw Error('仅适用于小红书任务');
  console.log(JSON.stringify(await checkXhs(job,task.item),null,2));
}
