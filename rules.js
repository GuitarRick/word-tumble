// Rules, dice and dictionary, ported from src\WordTumble\Game. tests\index.html checks them against boards solved by the Windows game.
'use strict';

const MODES = ['Classic', 'Rebel'], LEVELS = ['Basic', 'Intermediate', 'Advanced', 'Expert'];
const KIND = { regular: 0, name: 1, slang: 2, curse: 3 };
const HINT = { none: 0, start: 1, meaning: 2, half: 3, reveal: 4 };

/** Every playable word, held as a letter tree. Definitions are fetched in pieces when first needed. */
class Lexicon {
  static async load(base, progress) {
    const [text, starts] = await Promise.all([Lexicon.read(base + 'words.txt', progress), fetch(base + 'defs.json').then(r => { if (!r.ok) throw new Error('definitions list'); return r.json(); })]);
    return new Lexicon(text, starts, base);
  }

  static async read(url, progress) {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    if (!answer.body?.getReader) return answer.text();
    const reader = answer.body.getReader(), decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      text += decoder.decode(value, { stream: true });
      progress?.(text.length);
    }
  }

  constructor(text, starts, base) {
    const room = 800000;
    this.letter = new Uint8Array(room);
    this.child = new Int32Array(room);
    this.next = new Int32Array(room);
    this.word = new Int32Array(room);
    this.words = [''];
    this.info = [0];
    this.forms = [''];
    this.starts = starts;
    this.base = base;
    this.pieces = new Map();
    const path = new Int32Array(48);
    let nodes = 1, last = '', at = 0;
    while (at < text.length) {
      let end = text.indexOf('\n', at);
      if (end < 0) end = text.length;
      const same = parseInt(text[at], 36);
      let i = at + 1;
      while (text.charCodeAt(i) >= 97) i++;               // small letters: the rest of the word
      const w = last.slice(0, same) + text.slice(at + 1, i);
      const tier = text.charCodeAt(i++) - 65, kind = '!~*'.indexOf(text[i]) + 1;
      if (i < end && kind) i++;
      const id = this.words.length;
      this.words.push(w.toUpperCase());
      this.info.push(tier % 9 | (i <= end && kind ? kind : 0) << 4 | (tier < 9 ? 64 : 0));
      this.forms.push(text.slice(i, end));
      for (let k = same; k < w.length; k++) {
        const node = nodes++;
        this.letter[node] = w.charCodeAt(k) - 32;
        // Words arrive in order, so a new letter always follows the one used last at this depth.
        if (k === same && k < last.length) this.next[path[k + 1]] = node; else this.child[path[k]] = node;
        path[k + 1] = node;
      }
      this.word[path[w.length]] = id;
      last = w;
      at = end + 1;
    }
    this.nodes = nodes;
  }

  get count() { return this.words.length - 1; }
  step(node, code) {
    for (let n = this.child[node]; n; n = this.next[n]) if (this.letter[n] === code) return n;
    return 0;
  }
  text(id) { return this.words[id]; }
  tier(id) { return [10, 20, 35, 40, 50, 55, 60, 70, 80][this.info[id] & 15]; }
  kind(id) { return this.info[id] >> 4 & 3; }
  explained(id) { return (this.info[id] & 64) !== 0; }

  /** The word's number, or 0 when it is not in the dictionary. */
  find(word) {
    let node = 0;
    word = word.toUpperCase();
    for (let i = 0; i < word.length; i++) if (!(node = this.step(node, word.charCodeAt(i)))) return 0;
    return node ? this.word[node] : 0;
  }

  /** [{of, senses: [{part, meaning, example}]}], empty when there is no meaning built in. */
  async define(word) {
    word = word.trim().toLowerCase();
    const id = this.find(word), forms = id ? this.forms[id] : '';
    const from = forms ? forms.split(',').map(f => word.slice(0, word.length - parseInt(f[0], 36)) + f.slice(1)) : [word];
    const entries = [];
    for (const of of from) {
      const raw = (await this.piece(of)).get(of);
      if (raw) entries.push({ of, senses: raw.split('\t').map(Lexicon.sense) });
    }
    return entries;
  }

  piece(word) {
    let low = 0, high = this.starts.length - 1;
    while (low < high) { const mid = low + high + 1 >> 1; if (this.starts[mid] <= word) low = mid; else high = mid - 1; }
    if (!this.pieces.has(low)) {
      const loading = Lexicon.read(`${this.base}defs-${low}.txt`).then(t => new Map(t.split('\n').filter(Boolean).map(l => { const tab = l.indexOf('\t'); return [l.slice(0, tab), l.slice(tab + 1)]; })));
      loading.catch(() => this.pieces.delete(low));        // try again next time
      this.pieces.set(low, loading);
    }
    return this.pieces.get(low);
  }

  static sense(raw) {
    const part = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' }[raw[0]] ?? 'slang', text = raw.slice(2);
    if (part === 'slang') return { part, meaning: text.startsWith('slang: ') ? text.slice(7) : text, example: '' };
    const quote = text.indexOf('; "');
    if (quote < 0) return { part, meaning: text, example: '' };
    const end = text.indexOf('"', quote + 3);
    if (text.includes('World Trade Center')) return { part, meaning: text.slice(0, quote), example: '' };   // a grim example, under "tumble" of all words
    return { part, meaning: text.slice(0, quote), example: end < 0 ? '' : text.slice(quote + 3, end) };
  }
}

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** A square of lettered dice. Dice touch their neighbours on all sides and at the corners. The Q die reads "QU". */
class Board {
  constructor(size, faces) {
    this.size = size;
    this.faces = faces;
    this.near = faces.map((_, i) => faces.map((_, j) => j).filter(j => this.touching(i, j)));
  }
  touching(a, b) {
    const n = this.size;
    return a !== b && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs(a % n - b % n) <= 1;
  }

  static shake(size) {
    const faces = [];
    while (faces.length < size * size)
      for (const die of shuffle([...Board.dice])) { const c = die[Math.floor(Math.random() * 6)]; faces.push(c === 'Q' ? 'QU' : c); }
    return new Board(size, shuffle(faces.slice(0, size * size)));
  }

  /** Every dictionary word that can be traced, with one way to trace each. */
  solve(lexicon, minLength) {
    const found = new Map(), used = new Uint8Array(this.faces.length), path = [], near = this.near;
    const codes = this.faces.map(f => [...f].map(c => c.charCodeAt(0)));
    const visit = (cell, node, letters) => {
      for (const c of codes[cell]) if (!(node = lexicon.step(node, c))) return;
      letters += codes[cell].length;
      path.push(cell);
      used[cell] = 1;
      const id = lexicon.word[node];
      if (id && letters >= minLength && !found.has(id)) found.set(id, path.slice());
      if (lexicon.child[node]) for (const next of near[cell]) if (!used[next]) visit(next, node, letters);
      used[cell] = 0;
      path.pop();
    };
    for (let i = 0; i < codes.length; i++) visit(i, 0, 0);
    return found;
  }

  /** A way to trace these letters, or null. Prefers to keep the start of the path already shown. */
  trace(letters, keep) {
    letters = letters.toUpperCase();
    if (!letters) return [];
    const used = new Set(), path = [];
    const visit = (cell, at) => {
      const face = this.faces[cell];
      if (!letters.startsWith(face, at) && !(face === 'QU' && at === letters.length - 1 && letters[at] === 'Q')) return false;
      path.push(cell);
      used.add(cell);
      at += face.length;
      if (at >= letters.length) return true;
      const hint = keep?.[path.length] ?? -1;
      for (const next of [...this.near[cell]].sort((a, b) => (a !== hint) - (b !== hint))) if (!used.has(next) && visit(next, at)) return true;
      used.delete(cell);
      path.pop();
      return false;
    };
    const first = keep?.[0] ?? -1;
    for (const start of this.faces.map((_, i) => i).sort((a, b) => (a !== first) - (b !== first))) if (visit(start, 0)) return path;
    return null;
  }

  spell(path) { return path.map(i => this.faces[i]).join(''); }
}

// This game's own set: 25 six-sided dice. Vowels are dealt out first, so every die has at least two.
{
  const letters = 'EEEEEEEEEEEEEEEEAAAAAAAAAAAAIIIIIIIIIIOOOOOOOOOUUUUUU' + 'TTTTTTTTTRRRRRRRRRSSSSSSSSSNNNNNNNNNLLLLLLLL' + 'DDDDDDHHHHHCCCCCMMMMMPPPPPGGGGBBBB' + 'FFFYYYYWWWVVKKK' + 'JXZQ';
  Board.dice = Array.from({ length: 25 }, (_, d) => Array.from({ length: 6 }, (_, f) => letters[f * 25 + d]).join(''));
}

/** Size, mode (0 Classic, 1 Rebel), level (0 to 3) and the shortest word asked for. */
class Rules {
  constructor(size, mode, level, extra = 0) { Object.assign(this, { size, mode, level, extra }); }
  /** Three letters on 4x4 and at Basic level; four everywhere else. Players may ask for more, never less. */
  get minLength() { return Math.max(this.size === 4 || this.level === 0 ? 3 : 4, this.extra); }
  get targetTier() { return [35, 50, 60, 70][this.level]; }
  /** Words are counted by length, with everything from eight letters up together. */
  static slot(letters) { return Math.min(letters, 8); }
  /** Asking for a word of a certain length costs a point more for each letter past four. Slot 0 means any word. */
  hintCost(step, slot = 0) { return [[0, 0, 0, 0], [0, 1, 2, 3], [1, 1, 2, 3], [1, 2, 3, 5], [1, 3, 4, 6]][step][this.level] + (step === HINT.start ? Math.max(0, slot - 4) : 0); }
  static points(letters) { return letters < 3 ? 0 : letters <= 4 ? 1 : letters === 5 ? 2 : letters === 6 ? 3 : letters === 7 ? 5 : 11; }
}

/** One board being played: what is on it, what has been found, and the score. */
class Round {
  constructor(lexicon, rules, board) {
    Object.assign(this, { lexicon, rules, board, playable: new Map(), targets: new Set(), found: [], have: new Set(), hintPoints: 0, paidByBonus: 0, hintsUsed: 0, classicScore: null, classicWords: 0, hint: null });
    for (const [id, path] of board.solve(lexicon, rules.minLength)) {
      if (rules.mode === 0 && lexicon.kind(id) !== KIND.regular) continue;
      this.playable.set(id, path);
      if (lexicon.tier(id) <= rules.targetTier) this.targets.add(id);
    }
  }
  get total() { return this.targets.size; }
  get targetsFound() { return this.found.filter(w => !w.bonus).length; }
  get bonusFound() { return this.found.filter(w => w.bonus).length; }
  get score() { return this.found.reduce((s, w) => s + w.points, 0); }
  /** What this game's points can still pay for. They are good for this game only, and the score is never lowered. */
  get gameHintPoints() { return Math.max(0, this.score - (this.hintPoints - this.paidByBonus)); }
  /** Bonus hint points earned here, ten for every five bonus words. These the player keeps. */
  get bonusEarned() { return Math.floor(this.bonusFound / 5) * 10; }
  get fraction() { return this.total ? this.targetsFound / this.total : 0; }

  /** Shakes until the board has a decent number of words, or keeps the best of 40 shakes. */
  static deal(lexicon, rules) {
    let enough = [45, 45, 40, 35][rules.level] * (rules.size - 3), best = null;
    if (rules.minLength > 3) enough = Math.floor(enough / (rules.minLength - 1));
    for (let i = 0; i < 40 && (!best || best.total < enough); i++) {
      const next = new Round(lexicon, rules, Board.shake(rules.size));
      if (!best || next.total > best.total) best = next;
    }
    return best;
  }

  /** verdict: good, bonus, short, untraceable, unknown, rebel or again. */
  submit(text, path) {
    text = text.toUpperCase();
    if (text.length < this.rules.minLength) return { verdict: 'short' };
    path ??= this.board.trace(text);
    if (!path) return { verdict: 'untraceable' };
    const id = this.lexicon.find(text);
    if (!id) return { verdict: 'unknown' };
    if (!this.playable.has(id)) return { verdict: 'rebel' };
    if (this.have.has(id)) return { verdict: 'again', word: this.found.find(w => w.id === id) };
    const word = this.add(id, path, false);
    return { verdict: word.bonus ? 'bonus' : 'good', word };
  }

  add(id, path, revealed) {
    const text = this.lexicon.text(id);
    const word = { id, text, points: revealed ? 0 : Rules.points(text.length), bonus: !this.targets.has(id), kind: this.lexicon.kind(id), revealed, path };
    this.found.push(word);
    this.have.add(id);
    if (this.hint?.id === id) this.hint = null;
    return word;
  }

  /** Saves the classic result. Only the first call counts. */
  closeClassic() {
    if (this.classicScore !== null) return;
    this.classicScore = this.score;
    this.classicWords = this.found.filter(w => !w.revealed).length;
  }

  // ---- Hints: each press says more about the same word, until it is found or shown
  missing(slot = 0) { return [...this.targets].filter(t => !this.have.has(t) && (!slot || Rules.slot(this.lexicon.text(t).length) === slot)); }
  /** What a hint would tell next. Asking for another length than the word being hinted at starts afresh with a new word. */
  hintFor(slot) { return this.hint && (!slot || slot === Rules.slot(this.hint.text.length)) ? this.hint.step + 1 : this.missing(slot).length ? HINT.start : HINT.none; }
  get nextHint() { return this.hintFor(0); }
  get nextHintCost() { return this.rules.hintCost(this.nextHint); }

  /** Takes a hint for any word, or for one of a certain length (see Rules.slot). */
  takeHint(slot = 0) {
    const step = this.hintFor(slot);
    if (step === HINT.none) return {};
    const cost = this.rules.hintCost(step, slot);
    this.paidByBonus += Math.max(0, cost - this.gameHintPoints);
    this.hintPoints += cost;
    this.hintsUsed++;
    if (step === HINT.start) {
      // Prefer words with a definition to offer, and common ones over rare ones.
      const left = shuffle(this.missing(slot)).slice(0, 12).sort((a, b) => this.lexicon.tier(a) - this.lexicon.tier(b));
      const id = left.find(t => this.lexicon.explained(t)) ?? left[0];
      this.hint = { id, step, path: this.playable.get(id), text: this.lexicon.text(id) };
      return { hint: this.hint };
    }
    const hint = this.hint = { ...this.hint, step };
    return step === HINT.reveal ? { hint, revealed: this.add(hint.id, hint.path, true) } : { hint };
  }

  /** The dice a hint lights up. */
  static lit(hint) { return hint.path.slice(0, hint.step <= HINT.meaning ? 1 : hint.step === HINT.half ? Math.floor((hint.path.length + 1) / 2) : undefined); }

  save() {
    const r = this.rules;
    return { size: r.size, mode: r.mode, level: r.level, extra: r.extra, faces: this.board.faces, found: this.found.map(w => ({ text: w.text, revealed: w.revealed, path: w.path })),
      hintPoints: this.hintPoints, paidByBonus: this.paidByBonus, hintsUsed: this.hintsUsed, hintWord: this.hint?.text ?? null, hintStep: this.hint?.step ?? 0, classicScore: this.classicScore, classicWords: this.classicWords };
  }

  /** Puts a saved board back as it was, or returns null if what was saved makes no sense. */
  static restore(lexicon, s) {
    if (!(s?.size >= 4 && s.size <= 10) || !Array.isArray(s.faces) || s.faces.length !== s.size * s.size || !Array.isArray(s.found) || !MODES[s.mode] || !LEVELS[s.level]
      || s.faces.some(f => !/^([A-Z]|QU)$/.test(f))) return null;
    const round = new Round(lexicon, new Rules(s.size, s.mode, s.level, s.extra || 0), new Board(s.size, s.faces));
    for (const w of s.found) {
      const id = lexicon.find(String(w.text)), path = round.playable.get(id);
      if (!path || round.have.has(id)) continue;
      round.add(id, Array.isArray(w.path) && round.board.spell(w.path) === w.text ? w.path : path, !!w.revealed);
    }
    Object.assign(round, { hintPoints: s.hintPoints || 0, paidByBonus: s.paidByBonus || 0, hintsUsed: s.hintsUsed || 0, classicScore: s.classicScore ?? null, classicWords: s.classicWords || 0 });
    const hint = s.hintWord ? lexicon.find(s.hintWord) : 0;
    if (hint && s.hintStep > 0 && s.hintStep < HINT.reveal && round.playable.has(hint) && !round.have.has(hint)) round.hint = { id: hint, step: s.hintStep, path: round.playable.get(hint), text: lexicon.text(hint) };
    return round;
  }
}
