import {randomUUID} from 'node:crypto';
const base='http://127.0.0.1:'+(process.env.BLTS_PORT||18462);
async function request(endpoint,body) {
  const r=await fetch(base+endpoint,body?{method:'POST',headers:{'Content-Type':'application/json','X-BLTS-Client':'writing'},body:JSON.stringify(body)}:{});
  const value=await r.json();if(!r.ok)throw Error(value.error);return value;
}
async function main(){
  const [cmd,a,b,c,...rest]=process.argv.slice(2);
  if(cmd==='list')return request('/api/writing');
  if(cmd==='read'||cmd==='check')return request('/api/writing?id='+encodeURIComponent(a||'')+(cmd==='check'?'&check=1':''));
  if(cmd==='send'||cmd==='collect')return request('/api/writing',{op:cmd,id:a});
  if(cmd==='new'&&['x','xhs'].includes(a)&&b&&c){
    const {feeds}=await request('/api/feeds'),feed=feeds.find(f=>f.id===b);
    const items=feed?.items?.filter(i=>i.url===c||i.title===c)||[];
    if(items.length!==1)throw Error('无法唯一确定素材，请从对应来源选择原文链接。');
    return request('/api/writing',{op:'create',id:randomUUID(),platform:a,sourceId:b,item:items[0],note:rest.join(' ')});
  }
  throw Error('用法：list | new x或xhs 来源ID 原文URL或精确标题 [要求] | send 任务ID | collect 任务ID | read 任务ID | check 任务ID');
}
main().then(v=>console.log(JSON.stringify(v,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});
