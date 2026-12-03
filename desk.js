import {chooseWritingItem,updateWritingFeeds} from './writing-ui.js';
import { channels } from './channels.mjs';

const $ = selector => document.querySelector(selector);
const theme = new URLSearchParams(location.search).get('theme');
if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;

const glyphs = {
  aihot: 'M4 13a8 8 0 1 1 3 5.6 M7.5 13a4.5 4.5 0 1 1 7.8 3 M12 12l6-6 M12 12h.01',
  'low-follower': 'M3.5 18.5h17 M4.5 15l5-5 3.4 2.7 6.6-7 M15 5.7h4.8v4.8',
  'us-ai': 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c5 4.5 5 13.5 0 18-5-4.5-5-13.5 0-18Z',
  'github-trending': 'M6.5 3.5h12v14h-12a2 2 0 0 0 0 4h12 M4.5 19.5v-14a2 2 0 0 1 2-2 M9 3.5v7l2.5-1.7L14 10.5v-7',
  refresh:'M19 7v4h-4 M19 11a7.3 7.3 0 1 0-1.6 6.3',
  arrow:'M4 12h15 M13 6l6 6-6 6', close:'M6 6l12 12 M18 6 6 18',
  external:'M7 17 17 7 M7 7h10v10',
  x:'M4 4h4.5L20 20h-4.6L4 4ZM19.5 4 13 11.4 M10.6 14 4.5 20',
  weibo:'M4.8 13c1.5-3.6 7-7.5 8.4-5.5.5.7-.1 2.2-.1 2.2 3.1-1.3 5 .1 4.1 2.1 3.5 1.6 1.5 6-3.7 7.6-4.7 1.4-9.3-.2-9.3-3.2 0-1.1.3-2.1.6-3.2ZM11 13.3c-1.9 0-3.7 1.4-3.7 2.8s1.4 2.2 3.3 1.8c1.8-.4 3.1-1.7 3-2.9-.1-1-1.1-1.7-2.6-1.7ZM16.5 4c3.1.1 5.3 2.4 5.3 5.5 M16.5 7c1.4.1 2.3 1.1 2.3 2.5',
  book:'M3 5.5c2.8-.6 5.6-.1 9 2 3.4-2.1 6.2-2.6 9-2v12c-3-.5-5.8.2-9 2.1-3.2-1.9-6-2.6-9-2.1v-12ZM12 7.5v12'
};
function icon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','icon');
  const line = document.createElementNS(ns,'path');
  line.setAttribute('d',glyphs[key]);
  svg.append(line);
  return svg;
}
document.querySelectorAll('[data-icon]').forEach(el => el.replaceChildren(icon(el.dataset.icon)));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
const dateFormat = new Intl.DateTimeFormat('zh-CN', {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const shortDate = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
function formatTime(value) { return dateFormat.format(new Date(value)); }
function sourceIcon(channel) {
  return glyphs[channel.id] ? channel.id : ({'小红书':'book','微博':'weibo','X':'x'})[channel.platform];
}
const states = { loading:'读取中…', pending:'待交付', delivered:'本次交付为 0 条', invalid:'交付文件格式有误', unavailable:'无法读取交付文件', offline:'本地服务未连接' };
const feeds = new Map();
const cards = new Map();
const reader = $('#reader');
let reading;
let opener;

function original(item, className) {
  const a = el('a',className,item.title);
  a.href = item.url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
function readSource(channel, button) {
  const feed = feeds.get(channel.id);
  if (!feed?.items?.length) return;
  opener = button;
  reading = channel;
  renderReader(feed);
  reader.showModal();
  $('#reader-body').scrollTop = 0;
  $('#close-reader').focus({preventScroll:true});
}
function renderReader(feed) {
  $('#reader-title').textContent = reading.title;
  $('#reader-origin').textContent = reading.platform + ' / ' + reading.scope;
  $('#reader-info').textContent = feed.updatedAt ? feed.items.length + ' 条素材 · ' + formatTime(feed.updatedAt) + ' 交付' : states[feed.status];
  const list = el('ol','full-list');
  for (const item of feed.items || []) {
    const row = el('li','full-item');
    const a = original(item,'full-title');
    a.append(icon('external'));
    row.append(a);
    const meta = [item.author, item.publishedAt && formatTime(item.publishedAt)].filter(Boolean);
    if (meta.length) row.append(el('p','byline',meta.join(' · ')));
    if (item.summary) row.append(el('p','abstract',item.summary));
    const pick = el('button','write-pick','选题写稿');
    pick.type = 'button';
    const sourceId = reading.id;
    pick.addEventListener('click',() => {
      opener = null;
      reader.close();
      chooseWritingItem(sourceId,item);
    });
    row.append(pick);
    list.append(row);
  }
  const body = $('#reader-body');
  const y = body.scrollTop;
  const focused = body.contains(document.activeElement) ? document.activeElement.closest('a')?.href : null;
  body.replaceChildren(list);
  if (focused) Array.from(list.querySelectorAll('a')).find(a => a.href === focused)?.focus({preventScroll:true});
  body.scrollTop = y;
}
$('#close-reader').addEventListener('click',() => reader.close());
reader.addEventListener('click',event => {
  if (event.target !== reader) return;
  const b = reader.getBoundingClientRect();
  if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) reader.close();
});
reader.addEventListener('close',() => { reading = null; if (opener?.isConnected) opener.focus({preventScroll:true}); });

function makeCard(channel, group, daily) {
  const card = el('article','source');
  card.dataset.id = channel.id;
  const head = el('header','source-head');
  const badge = el('span','badge');
  badge.append(icon(sourceIcon(channel)));
  const identity = el('div','source-name');
  if (!daily) identity.append(el('span','platform',channel.platform));
  identity.append(el('h3','',channel.title));
  head.append(badge,identity);
  const body = el('div','preview');
  const action = el('button','all');
  action.type = 'button';
  action.setAttribute('aria-haspopup','dialog');
  action.addEventListener('click',() => readSource(channel,action));
  card.append(head,body,action);
  group.append(card);
  return function render(feed) {
    const last = feeds.get(channel.id);
    if (last && JSON.stringify(last) === JSON.stringify(feed)) return;
    feeds.set(channel.id,feed);
    card.dataset.state = feed.status;
    head.title = feed.updatedAt ? formatTime(feed.updatedAt) + ' 交付' : '';
    const items = feed.items || [];
    card.classList.toggle('has-items',items.length > 0);
    action.hidden = !items.length;
    body.replaceChildren();
    if (items.length) {
      const list = el('ol','headlines');
      for (const item of items.slice(0,daily ? 5 : 3)) {
        const row = el('li');
        const a = original(item,'headline');
        a.title = item.title;
        row.append(a);
        list.append(row);
      }
      body.append(list);
      if (items.length === 1 && items[0].summary) body.append(el('p','excerpt',items[0].summary));
      action.replaceChildren(el('span','','查看全部 '+items.length+' 条'),icon('arrow'));
      action.setAttribute('aria-label','查看'+channel.title+'全部 '+items.length+' 条');
    } else {
      body.append(el('p','empty',states[feed.status] || states.unavailable));
    }
    if (reading?.id === channel.id) renderReader(feed);
  };
}
channels.forEach((channel,index) => {
  const render = makeCard(channel,index < 4 ? $('#daily') : $('#accounts'),index < 4);
  cards.set(channel.id,render);
  render({status:'loading'});
});
const refresh = $('#refresh');
let busy = false;
let loaded = false;
async function update() {
  if (busy) return;
  busy = true;
  refresh.disabled = true;
  try {
    const response = await fetch('/api/feeds', {cache:'no-store',signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error();
    const {feeds: batch} = await response.json();
    const byId = new Map(batch.map(feed => [feed.id,feed]));
    for (const [id,render] of cards) render(byId.get(id) || {status:'unavailable'});
    const delivered = [...feeds.values()].filter(feed => feed.status === 'delivered');
    $('#total').textContent = delivered.reduce((n,feed) => n+feed.items.length,0);
    $('#received').textContent = delivered.length + ' / ' + channels.length;
    const errors = [...feeds.values()].filter(feed => ['invalid','unavailable'].includes(feed.status)).length;
    const latest = delivered.length && Math.max(...delivered.map(feed => Date.parse(feed.updatedAt)));
    $('#stamp').textContent = (delivered.length ? shortDate.format(latest) + ' 更新' : '等待首次交付') + (errors ? ' · '+errors+' 个来源读取异常' : '');
    $('#stamp').classList.toggle('problem',errors>0);
    refresh.title = '刷新素材 · ' + $('#stamp').textContent;
    const waiting = channels.slice(4).every(ch => feeds.get(ch.id)?.status === 'pending');
    $('#accounts').classList.toggle('all-pending',waiting);
    $('#account-state').textContent = waiting ? '等待首次交付' : '近期帖子';
    updateWritingFeeds(feeds);
    loaded = true;
  } catch {
    if (!loaded) for (const render of cards.values()) render({status:'offline'});
    $('#stamp').textContent = loaded ? '刷新失败 · 当前显示上次读取的交付' : '本地服务未连接，点击刷新重试';
    $('#stamp').classList.add('problem');
    refresh.title = '重试';
  } finally { busy = false; refresh.disabled = false; }
}
refresh.addEventListener('click',update);
document.addEventListener('visibilitychange',() => { if (!document.hidden) update(); });
setInterval(() => { if (!document.hidden) update(); },30000);
update();
if (window.parent !== window) window.parent.postMessage('blts-board-ready','*');
