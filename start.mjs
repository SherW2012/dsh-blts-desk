import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const url='http://127.0.0.1:'+(process.env.BLTS_PORT||18462)+'/';
async function ready(){
  try{const r=await fetch(url+'api/health',{signal:AbortSignal.timeout(1000)});const s=await r.json();return r.ok && s.service==='blts-source-board';}catch{return false;}
}
if(!(await ready())){
 const child=spawn(process.execPath,['--no-warnings','server.mjs'],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'});child.unref();
 for(let i=0;i<35 && !(await ready());i++)await sleep(180);
}
if(!(await ready()))throw Error('BLTS 服务未启动，请检查端口 18462 或直接运行 node server.mjs 查看原因');
if(!process.argv.includes('--service-only')){
 const edge=[process.env['PROGRAMFILES(X86)'],process.env.ProgramFiles].filter(Boolean).map(d=>path.join(d,'Microsoft/Edge/Application/msedge.exe')).find(p=>existsSync(p));
 const app=edge?spawn(edge,['--app='+url],{detached:true,stdio:'ignore'}):spawn('explorer.exe',[url],{detached:true,stdio:'ignore'});
 app.unref();
}
console.log(url);
