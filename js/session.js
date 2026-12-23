// 把遊戲邏輯接上網路。桌長端持有 Game；其他人只送操作、收狀態。
import { Game } from './game.js';
import { Net } from './net.js';

const BEAT = 4000;
const HOST_LOST = 13000;
const JOIN_TIMEOUT = 15000;
export const REACTIONS = ['蛤？', '笑死', '誰啦', '有默契', '拜託', '好餓'];

const hostKey = (code) => `bhbs.host.${code}`;
export const savedTable = (code) => {
  try { return JSON.parse(sessionStorage.getItem(hostKey(code))); } catch { return null; }
};

// 分頁在背景時一般計時器會被降速，所以心跳放在 Worker 裡。
function heartbeat(fn) {
  const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000)'], { type: 'text/javascript' }));
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  w.onmessage = fn;
  return () => w.terminate();
}

export class Session {
  constructor({ code, me, host, local, on }) {
    Object.assign(this, { code, me, host, on, view: null, status: 0, hostLost: false, closed: false });
    this.net = new Net({ code, id: me.id, local, onMessage: (m) => this.receive(m), onStatus: (n) => { this.status = n; this.hello(); on.change(); } });
    this.pending = new Map();
    this.lastSent = 0;
    this.lastHeard = Date.now();
    this.openedAt = Date.now();
    if (host) {
      this.game = new Game({ code, hostId: me.id, saved: savedTable(code) });
      this.game.join(me.id, me.name, me.av);
    }
  }

  async open() {
    this.stopBeat = heartbeat(() => this.beat());
    this.wake = () => { if (document.visibilityState === 'visible') { this.net.wake(); this.hello(); } };
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
    if (this.host) this.publish();
    await this.net.open();
  }

  get joined() { return !!this.view?.players.some((p) => p.id === this.me.id); }

  /** 連上任何一台 broker 時：桌長補發狀態，玩家報到。 */
  hello() {
    if (!this.net || this.closed) return;
    if (this.host) this.publish();
    else this.net.send('join', { name: this.me.name, av: this.me.av });
  }

  beat() {
    if (this.closed) return;
    const t = Date.now();
    if (this.host) {
      if (this.game.tick()) this.publish();
      else if (t - this.lastSent > BEAT) this.publish(false);
      return;
    }
    if (!this.joined) {
      if (t - this.lastSent > 2000) { this.lastSent = t; this.hello(); }
      if (!this.view && t - this.openedAt > JOIN_TIMEOUT) { this.fail(this.status ? 'notfound' : 'offline'); return; }
    } else if (t - this.lastSent > BEAT) this.ping();
    for (const [rid, p] of this.pending) {
      if (p.tries++ > 12) this.pending.delete(rid);
      else this.net.send(p.t, { ...p.d, rid });
    }
    const lost = !!this.view && t - this.lastHeard > HOST_LOST;
    if (lost !== this.hostLost) { this.hostLost = lost; this.on.change(); }
  }

  ping() { this.lastSent = Date.now(); this.net.send('ping'); }

  receive(m) {
    if (m.t === 'react') { this.on.react(m.from, m.d.i); return; }
    if (this.host) this.receiveAsHost(m);
    else this.receiveAsGuest(m);
  }

  receiveAsHost({ from, t, d }) {
    const g = this.game;
    d ||= {};
    let changed = g.touch(from);
    if (t === 'join') {
      const r = g.join(from, d.name, d.av);
      if (r.error) this.net.send('deny', { why: r.error }, from);
      else changed = true;
    } else if (t === 'submit') changed = g.submit(from, d.key, d.text) || changed;
    else if (t === 'suggest') changed = g.suggest(from, d.line) || changed;
    else if (t === 'leave') { g.leave(from); changed = true; }
    if (d.rid) this.net.send('ack', { rid: d.rid }, from);
    if (changed) this.publish();
    else if (Date.now() - this.lastSent > BEAT) this.publish(false);
  }

  receiveAsGuest({ t, d }) {
    if (t === 'deny') { this.fail(d.why); return; }
    if (t === 'ack') { this.pending.delete(d.rid); return; }
    if (t === 'bye') { this.fail('closed'); return; }
    if (t !== 'state') return;
    this.lastHeard = Date.now();
    this.hostLost = false;
    if (this.view && d.rev <= this.view.rev) return;
    this.setView(d);
    if (Date.now() - this.lastSent > BEAT) this.ping();
  }

  setView(v) {
    if (v.round && v.round.left !== null) v.round.until = Date.now() + v.round.left;
    this.view = v;
    this.on.change();
  }

  publish(redraw = true) {
    if (this.closed) return;
    this.lastSent = Date.now();
    const v = structuredClone(this.game.view());
    try { sessionStorage.setItem(hostKey(this.code), JSON.stringify(this.game.s)); } catch { /* 無痕模式等情況：只是不能復原 */ }
    this.net.send('state', v);
    if (redraw || !this.view) this.setView(v);
  }

  /** 桌長操作：直接呼叫 Game 的方法。 */
  do(method, ...args) {
    if (!this.host) return;
    this.game[method](...args);
    this.publish();
  }

  reliable(t, d) {
    const rid = crypto.randomUUID();
    this.pending.set(rid, { t, d, tries: 0 });
    this.net.send(t, { ...d, rid });
  }

  submit(text) {
    const key = this.view.round.key;
    if (this.host) { this.do('submit', this.me.id, key, text); return; }
    for (const [rid, p] of this.pending) if (p.t === 'submit') this.pending.delete(rid); // 改答案時，舊的別再重送
    this.reliable('submit', { key, text });
  }

  suggest(line) {
    if (this.host) this.do('suggest', this.me.id, line);
    else this.reliable('suggest', { line });
  }

  react(i) { this.net.send('react', { i }); this.on.react(this.me.id, i); }

  async leave() {
    await this.net.send(this.host ? 'bye' : 'leave');
    if (this.host) sessionStorage.removeItem(hostKey(this.code));
    setTimeout(() => this.net.close(), 300);
    this.shut();
  }

  shut() {
    this.closed = true;
    this.stopBeat?.();
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
  }

  fail(why) {
    if (this.closed) return;
    this.shut();
    this.net.close();
    this.on.fail(why);
  }
}
