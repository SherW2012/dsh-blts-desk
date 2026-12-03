import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, cp, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('standalone source board and isolated writing task', {timeout:20000}, async t => {
  const temporary=await mkdtemp(path.join(tmpdir(),'blts-repo-smoke-'));
  const data=path.join(temporary,'data'), vault=path.join(temporary,'vault');
  await mkdir(path.join(data,'grokbot'), {recursive:true});
  await cp(path.join(root,'examples','vault'), vault, {recursive:true});
  const snapshot=JSON.parse(await readFile(path.join(root,'examples','aihot.json'),'utf8'));
  await writeFile(path.join(data,'grokbot','aihot.json'),JSON.stringify(snapshot));
  await writeFile(path.join(data,'grokbot','low-follower.json'),'{invalid');
  const socket=createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const base='http://127.0.0.1:'+port;
  const child=spawn(process.execPath,['server.mjs'], {cwd:root,windowsHide:true,
    env:{...process.env,BLTS_PORT:String(port),BLTS_DATA:data,BLTS_VAULT:vault,BLTS_GROK_INBOX:path.join(data,'grokbot')},
    stdio:['ignore','pipe','pipe']});
  let output='';
  child.stdout.on('data',part=>{output+=part;});
  child.stderr.on('data',part=>{output+=part;});
  const exited=new Promise(resolve=>child.once('close',resolve));
  t.after(async()=>{child.kill();await exited;});
  for(let n=0;n<60&&!output.includes(base);n++){
    if(child.exitCode!==null)throw Error(output);
    await delay(100);
  }
  assert.ok(output.includes(base),'server starts from the exported source');
  const health=await (await fetch(base+'/api/health')).json();
  assert.equal(health.service,'blts-source-board');
  const page=await (await fetch(base+'/')).text();
  assert.ok(page.includes('id="sources-tab"'));
  assert.ok(page.includes('id="writing-tab"'));
  for(const asset of ['/style.css','/desk.js','/writing-ui.js','/channels.mjs','/grokbot.png']) {
    assert.equal((await fetch(base+asset)).status,200,asset);
  }
  const feeds=(await (await fetch(base+'/api/feeds')).json()).feeds;
  assert.equal(feeds.length,8);
  assert.equal(feeds.find(f=>f.id==='aihot').items[0].title,snapshot.items[0].title);
  assert.equal(feeds.find(f=>f.id==='low-follower').status,'invalid');
  assert.equal(feeds.find(f=>f.id==='x-bozhou').status,'pending');
  assert.equal((await fetch(base+'/writing-routes.json')).status,404);
  assert.equal((await fetch(base+'/api/state')).status,404);
  const task={op:'create',id:randomUUID(),platform:'x',sourceId:'aihot',item:snapshot.items[0],note:'Local test; do not send'};
  const headers={'Content-Type':'application/json','X-BLTS-Client':'writing'};
  const request=await fetch(base+'/api/writing',{method:'POST',headers,body:JSON.stringify(task)});
  assert.equal(request.status,200);
  assert.equal((await request.json()).status,'prepared');
  const saved=await (await fetch(base+'/api/writing?id='+task.id)).json();
  assert.equal(saved.item.url,task.item.url);
  assert.equal(saved.hasText,false);
  const forbidden=await fetch(base+'/api/writing',{method:'POST',headers:{...headers,Origin:'https://example.com'},body:JSON.stringify(task)});
  assert.equal(forbidden.status,403);
  const disk=JSON.parse(await readFile(path.join(data,'writing',task.id,'task.json'),'utf8'));
  assert.equal(disk.id,task.id);
  t.diagnostic('Temporary test files: '+temporary);
});
