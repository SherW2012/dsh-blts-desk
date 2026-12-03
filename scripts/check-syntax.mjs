import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files=[];
async function visit(folder) {
  for (const entry of await readdir(folder, {withFileTypes:true})) {
    if (['.git','node_modules','data','vault'].includes(entry.name)) continue;
    const target=path.join(folder, entry.name);
    if (entry.isDirectory()) await visit(target);
    else if (/\.(?:mjs|js)$/.test(entry.name)) files.push(target);
  }
}
await visit(root);
for (const file of files) {
  const check=spawnSync(process.execPath, ['--check',file], {encoding:'utf8',windowsHide:true});
  if (check.status!==0) throw Error(check.stderr || check.error?.message || file);
}
console.log('JavaScript syntax passed: '+files.length+' files');
