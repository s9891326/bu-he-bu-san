import { $, h, patch, toast, ask } from './dom.js';
import { makeCode, cleanCode, uid } from './net.js';
import { Session, REACTIONS, savedTable } from './session.js';
import * as screens from './screens.js';
import { isMuted, toggleMute, unlock, play } from './sound.js';

const local = new URLSearchParams(location.search).get('net') === 'local';
const app = $('#app');
const FAIL = {
  notfound: '找不到這一桌。確認桌號，或請桌長把遊戲畫面開著。',
  offline: '連不上線。檢查網路，或換一個網路再試。',
  full: '這一桌坐滿了（最多 12 人）。',
  kicked: '桌長請你離席了。',
  closed: '桌長收桌了。',
  name: '名字不能空白。',
};

let session = null;
let screen = null;
let screenKey = '';
let known = 0;

const readJSON = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch { return null; } };
const profile = () => ({ name: '', av: 1 + Math.floor(Math.random() * 12), ...readJSON(localStorage, 'bhbs.me') });

function show(key, make) {
  if (key === screenKey) return;
  screen?.destroy?.();
  screenKey = key;
  screen = make();
  app.replaceChildren(screen.el);
  scrollTo(0, 0);
}

function render() {
  const s = session;
  $('#btnLeave').hidden = !s;
  $('#hallLink').hidden = !!s;
  patch($('#topRoom'), s?.view ? s.code : '', () => (s?.view ? h('span', {}, `桌號 ${s.code}`) : null));
  const warn = !s?.view ? '' : !s.status ? '網路斷了，正在重新連線…' : s.hostLost ? '桌長斷線了，等桌長回來就會繼續。' : '';
  $('#notice').hidden = !warn;
  $('#notice').textContent = warn;
  if (!s) { show('home', () => screens.home({ profile: profile(), code: cleanCode(location.hash), onCreate: create, onJoin: join })); return; }
  const v = s.view;
  if (!v || !s.joined) { show('connecting', () => screens.connecting(s.code)); return; }
  if (v.players.length > known && known && v.phase === 'lobby') play('join');
  known = v.players.length;
  if (v.phase === 'lobby') show('lobby', () => screens.lobby(s));
  else if (v.phase === 'end') show(`end-${v.end.ms}-${v.rounds}`, () => screens.ending(s, v));
  else show(`round-${v.round.key}`, () => screens.round(s, v));
  screen.update(v);
}

function enter(me, code, host) {
  localStorage.setItem('bhbs.me', JSON.stringify({ name: me.name, av: me.av }));
  sessionStorage.setItem('bhbs.seat', JSON.stringify({ code, host, ...me }));
  history.replaceState(null, '', `#${code}`);
  known = 0;
  session = new Session({ code, me, host, local, on: {
    change: () => { if (session) render(); },
    react: (id, i) => { if (REACTIONS[i]) screen?.react?.(id, REACTIONS[i]); },
    fail: (why) => { exit(why === 'offline' || why === 'notfound'); toast(FAIL[why] || FAIL.offline); },
  } });
  render();
  session.open().catch((e) => { console.error(e); session?.fail('offline'); });
}

function exit(keepCode = false) {
  session = null;
  sessionStorage.removeItem('bhbs.seat');
  if (!keepCode) history.replaceState(null, '', location.pathname + location.search);
  screenKey = '';
  render();
}

const create = (me) => enter({ id: uid(), ...me }, makeCode(), true);
const join = (me, code) => enter({ id: uid(), ...me }, code, false);

async function leave() {
  if (!session) return;
  if (!await ask(session.host ? '你是桌長，離席的話這一桌就收了。' : '要離席嗎？', session.host ? '收桌' : '離席')) return;
  await session?.leave();
  exit();
}

const drawMute = () => { const m = isMuted(); $('#btnMute').textContent = m ? '開聲音' : '關聲音'; };
$('#btnMute').addEventListener('click', () => { toggleMute(); drawMute(); play('tap'); });
$('#btnRules').addEventListener('click', () => $('#rules').showModal());
$('#btnLeave').addEventListener('click', leave);
$('#brand').addEventListener('click', (e) => { e.preventDefault(); if (session) leave(); });
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);
addEventListener('hashchange', () => { if (!session) { screenKey = ''; render(); } });
addEventListener('beforeunload', (e) => { if (session?.host && session.view?.players.length > 1) e.preventDefault(); });
drawMute();

// 重新整理後回到原本的座位
const seat = readJSON(sessionStorage, 'bhbs.seat');
const hash = cleanCode(location.hash);
if (seat && seat.code === hash && (!seat.host || savedTable(seat.code))) enter({ id: seat.id, name: seat.name, av: seat.av }, seat.code, seat.host);
else render();
