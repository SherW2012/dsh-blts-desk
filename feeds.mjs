import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { channels } from './channels.mjs';

const hasText = value => typeof value === 'string' && value.trim().length > 0;
const timestamp = value => hasText(value) && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));

function validItem(item) {
  if (!item || !hasText(item.title) || !hasText(item.url)) return false;
  if (['author', 'summary'].some(key => item[key] != null && typeof item[key] !== 'string')) return false;
  if (item.publishedAt != null && !timestamp(item.publishedAt)) return false;
  const url = URL.parse(item.url);
  return url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
}

async function readChannel(folder, { id }) {
  try {
    const raw = await readFile(path.join(folder, id + '.json'), 'utf8');
    const snapshot = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!['Antigravity','Gemini','GrokBot'].includes(snapshot?.producer) || !timestamp(snapshot.updatedAt) ||
        !Array.isArray(snapshot.items) || !snapshot.items.every(validItem)) {
      return { id, status: 'invalid' };
    }
    return { id, status: 'delivered', updatedAt: snapshot.updatedAt, items: snapshot.items.map(
      ({ title, url, author, publishedAt, summary }) => ({ title, url, author, publishedAt, summary })
    ) };
  } catch (error) {
    if (error.code === 'ENOENT') return { id, status: 'pending' };
    return { id, status: error instanceof SyntaxError ? 'invalid' : 'unavailable' };
  }
}

export async function readFeeds(folder) {
  return Promise.all(channels.map(channel => readChannel(folder, channel)));
}
