// Playing with friends: the line to the online room, and who won. The screens are in app.js, the room itself in OnlineRoom/room.js.
'use strict';

/** Where the rooms are, on Rick's Cloudflare account. Empty: playing with friends is not offered. */
const ROOMS = 'wss://word-tumble-room.rickpierpont.workers.dev';

/** A connection that mends itself when the phone sleeps or the signal drops. */
class RoomLink {
  constructor(address, code, hello, onMessage, onState) {
    Object.assign(this, { address, code, hello, onMessage, onState, tries: 0, ahead: 0, over: false, socket: null });
    this.beat = setInterval(() => this.check(), 5000);
    this.open();
  }
  /** The room's clock, in milliseconds. */
  get now() { return Date.now() + this.ahead; }

  open() {
    clearTimeout(this.timer);
    const s = this.socket = new WebSocket(`${this.address}/room/${this.code}`);
    this.heard = Date.now();
    s.onopen = () => s.send(JSON.stringify(this.hello));
    s.onmessage = e => {
      if (this.socket !== s) return;
      this.heard = Date.now();
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.now) this.ahead = m.now - Date.now();
      if (m.t === 'room') { this.tries = 0; this.hello.make = false; this.onState(true); }
      this.onMessage(m);
    };
    s.onclose = e => this.lost(s, e.code);
  }
  lost(s, code) {
    if (this.socket !== s) return;
    this.socket = null;
    if (this.over) return;
    if (code === 4001 || code === 4002) { this.end(); this.onMessage({ t: 'no', why: code === 4001 ? 'moved' : 'none' }); return; }
    this.onState(false);
    this.timer = setTimeout(() => this.open(), Math.min(8000, 500 * 2 ** this.tries++));
  }
  /** Asks for a sign of life. With `soon`, as when the phone wakes, silence counts after three seconds. */
  check(soon) {
    if (this.over) return;
    const s = this.socket;
    if (!s) { if (soon) this.open(); return; }
    const quiet = Date.now() - this.heard;
    if (quiet > 24000 && !soon) { s.close(); this.lost(s, 0); return; }
    if ((soon || quiet > 12000) && s.readyState === 1) s.send('ping');
    if (soon) { const at = this.heard; setTimeout(() => { if (this.socket === s && this.heard === at) { s.close(); this.tries = 0; this.lost(s, 0); } }, 3000); }
  }
  send(message) { if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(message)); }
  end() { this.over = true; clearInterval(this.beat); clearTimeout(this.timer); const s = this.socket; this.socket = null; s?.close(1000); }
}

/** Four letters without vowels, so a code never spells anything. */
const roomCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => 'BCDFGHJKLMNPQRSTVWXZ'[n % 20]).join('');
const secretKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');

/** Everyone's score, best first, and every word with who found it. Words that do not fit this board do not count. */
function standings(round, players, scoring) {
  const words = new Map();
  for (const p of players) for (const text of p.words ?? []) {
    const id = round.lexicon.find(text);
    if (!round.playable.has(id)) continue;
    if (!words.has(id)) words.set(id, { id, text, by: [] });
    words.get(id).by.push(p.id);
  }
  for (const w of words.values()) w.points = scoring === 'classic' && w.by.length > 1 ? 0 : Rules.points(w.text.length);
  const table = players.map(p => { const mine = [...words.values()].filter(w => w.by.includes(p.id)); return { id: p.id, name: p.name, count: mine.length, score: mine.reduce((s, w) => s + w.points, 0) }; });
  table.sort((a, b) => b.score - a.score || b.count - a.count);
  const best = table[0]?.score ?? 0;
  for (const p of table) p.won = best > 0 && p.score === best;
  return { table, words: [...words.values()].sort((a, b) => b.text.length - a.text.length || (a.text < b.text ? -1 : 1)), missed: [...round.targets].filter(id => !words.has(id)) };
}
