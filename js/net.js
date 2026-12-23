// 連線層。公開 MQTT broker 只當郵差：內容以桌號衍生的金鑰加密，同一則訊息走多台 broker，收到後去重。
export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker-cn.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
// 桌號不用 S/Z/B/G/I/L/O/Q：和 5/2/8/6/1/0 太像。輸入時打成字母也認得。
const CODE_CHARS = 'ACDEFHJKMNPRTUVWXY23456789';
const LOOKALIKE = { S: '5', Z: '2', B: '8', G: '6' };
const APP = 'bu-he-bu-san/v1';

export const uid = (n = 12) => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => (x % 36).toString(36)).join('');
};
export const makeCode = () => [...crypto.getRandomValues(new Uint32Array(6))].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
export const cleanCode = (s) => [...String(s || '').normalize('NFKC').toUpperCase()].map((c) => LOOKALIKE[c] || c).filter((c) => CODE_CHARS.includes(c)).slice(0, 6).join('');

const enc = new TextEncoder();
const dec = new TextDecoder();

async function deriveRoom(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(APP), iterations: 100000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = `${APP}/${[...bits.slice(32)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  return { key, topic };
}

export class Net {
  /** onMessage({from, to, t, d})、onStatus(connectedCount) */
  constructor({ code, id, onMessage, onStatus, local = false }) {
    Object.assign(this, { code, id, onMessage, onStatus, local });
    this.seen = new Set();
    this.clients = [];
    this.closed = false;
  }

  async open() {
    if (this.local) {
      this.bc = new BroadcastChannel(`${APP}/${this.code}`);
      this.bc.onmessage = (e) => this.receive(e.data);
      this.onStatus(1);
      return;
    }
    const { key, topic } = await deriveRoom(this.code);
    if (this.closed) return;
    this.key = key;
    this.topic = topic;
    for (const url of BROKERS) {
      const c = window.mqtt.connect(url, { clientId: `bhbs_${uid(14)}`, clean: true, keepalive: 30, reconnectPeriod: 5000, connectTimeout: 10000, queueQoSZero: false });
      c.ready = false;
      c.on('connect', () => c.subscribe(topic, { qos: 0 }, (err) => { c.ready = !err; this.report(); }));
      c.on('close', () => { c.ready = false; this.report(); });
      c.on('error', () => {});
      c.on('message', (_t, payload) => this.decrypt(payload));
      this.clients.push(c);
    }
  }

  get connected() { return this.local ? 1 : this.clients.filter((c) => c.ready).length; }
  report() { if (!this.closed) this.onStatus(this.connected); }

  async decrypt(payload) {
    try {
      const buf = new Uint8Array(payload);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, this.key, buf.slice(12));
      this.receive(JSON.parse(dec.decode(plain)));
    } catch { /* 不是這桌的訊息，忽略 */ }
  }

  receive(m) {
    if (this.closed || !m || m.from === this.id || this.seen.has(m.id)) return;
    this.seen.add(m.id);
    if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value);
    if (m.to && m.to !== this.id) return;
    this.onMessage(m);
  }

  async send(t, d = {}, to = null) {
    if (this.closed) return;
    const m = { id: uid(), from: this.id, to, t, d };
    if (this.local) { this.bc?.postMessage(m); return; }
    if (!this.key || !this.connected) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify(m))));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    for (const c of this.clients) if (c.ready) c.publish(this.topic, window.mqtt.Buffer ? window.mqtt.Buffer.from(out) : out, { qos: 0 });
  }

  /** 手機切回前景時立刻重連，不等計時器。 */
  wake() { for (const c of this.clients) if (!c.connected) c.reconnect(); }

  close() {
    this.closed = true;
    this.bc?.close();
    this.clients.forEach((c) => c.end());
  }
}
