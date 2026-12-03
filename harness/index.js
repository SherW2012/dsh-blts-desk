import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function apply() {
  // DSH can load this plugin from a linked package in its desktop profile.
  const start = fileURLToPath(new URL('../start.mjs', import.meta.url));
  const node = process.env.BLTS_NODE_PATH || 'node';
  const child = spawn(node, [start, '--service-only'], { windowsHide: true, stdio:'ignore' });
  child.on('error', error => console.error('BLTS 本地服务启动失败', error.message));
  child.unref();
}
