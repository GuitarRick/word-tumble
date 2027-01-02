// The game itself: turns, clock, panels, scenery and saving. The rules are in rules.js, the board in board.js.
'use strict';
{
const NAME = "Barbie's Super Word Tumble", ROUND = 180, SAVE = 'wordtumble.v1';
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const count = (n, noun) => n === 1 ? `1 ${noun}` : `${n} ${noun}s`;
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

// ---- What is kept on the phone -----------------------------------------------------------------------------------------

const defaults = { mode: 0, level: 0, size: 4, extra: 0, timed: true, big: true, upright: true, sound: true, sort: 'new', listing: false, scores: [], game: null, over: 0 };
let settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SAVE)) ?? {}); } catch { }
if (!Array.isArray(settings.scores)) settings.scores = [];
if (!MODES[settings.mode]) settings.mode = 0;
if (!LEVELS[settings.level]) settings.level = 0;
if (!(settings.size >= 4 && settings.size <= 10)) settings.size = 4;

// Inside another site's page, as on claude.ai, Safari forgets localStorage whenever the phone shuts it down to save memory.
// The page address does survive that, so it carries a spare copy of the game: only letters, digits and hyphens are allowed there.
// On a site of its own the game needs no spare, and links stay clean. localhost keeps it, for the tests; 127.0.0.1 behaves like a site.
const framed = self !== top, SPARE = 'game1-', SPARE_DAYS = 14;
function pack(g) {
  const found = g.found.map(w => w.text[0] + w.text.slice(1).toLowerCase() + (w.revealed ? '0' : '')).join('');
  const numbers = [Date.now() / 60000, g.size, g.mode, g.level, g.extra, (g.timed ? 1 : 0) + (g.timeUp ? 2 : 0), Math.ceil(g.left), g.extensions, g.hintPoints, g.hintsUsed, g.classicScore === null ? 0 : g.classicScore + 1, g.classicWords, g.scoreSaved ?? 0, g.hintStep];
  return SPARE + [...numbers.map(n => Math.floor(n).toString(36)), g.faces.map(f => f[0]).join(''), g.hintWord ?? '', found].join('-');
}
function unpack(text) {
  if (!text.startsWith(SPARE)) return null;
  const parts = text.slice(SPARE.length).split('-');
  if (parts.length !== 17) return null;
  const [stamp, size, mode, level, extra, flags, left, extensions, hintPoints, hintsUsed, classic, classicWords, when, hintStep] = parts.slice(0, 14).map(p => parseInt(p, 36));
  if (!(Date.now() / 60000 - stamp < SPARE_DAYS * 1440) || stamp < settings.over) return null;
  return { size, mode, level, extra, timed: !!(flags & 1), timeUp: !!(flags & 2), left, extensions, hintPoints, hintsUsed, classicScore: classic ? classic - 1 : null, classicWords, scoreSaved: when || null, hintStep,
    faces: [...parts[14]].map(f => f === 'Q' ? 'QU' : f), hintWord: parts[15] || null, found: (parts[16].match(/[A-Z][a-z]+0?/g) ?? []).map(w => ({ text: w.replace('0', '').toUpperCase(), revealed: w.endsWith('0') })) };
}
/** Takes the game from the address when the phone has none, unless a game was finished here since. */
function useSpare() {
  const game = settings.game ? null : unpack(location.hash.slice(1));
  if (!game || !MODES[game.mode] || !LEVELS[game.level] || !(game.size >= 4 && game.size <= 10)) return false;
  Object.assign(settings, { game, size: game.size, mode: game.mode, level: game.level, extra: game.extra || 0, timed: game.timed || game.timeUp });
  return true;
}
useSpare();
let spare = '';
function keepSpare() {
  if (!framed && location.hostname !== 'localhost') return;
  const next = settings.game ? pack(settings.game) : 'new', same = t => t.replace(/^game1-[^-]*/, '');
  if (same(next) === same(spare) || !settings.game && !location.hash) return;
  spare = next;
  try { location.replace('#' + next); } catch { }       // replace, so the Back button is not filled with old boards
}

let round = null, phase = 'setup', timed = true, left = ROUND, extensions = 0, entry = null, lexicon = null, card = null, sinceKept = 0, list = 'found', browsing = false, fresh = '';

/** Saves everything, with the game in progress. False when the browser refuses, as in some private windows. */
function keep() {
  sinceKept = 0;
  if (round) settings.game = phase === 'playing' || phase === 'timeup' ? { ...round.save(), timed, left, extensions, timeUp: phase === 'timeup', scoreSaved: entry?.when ?? null } : null;
  if (phase === 'ended' && round) settings.over = Date.now() / 60000;
  keepSpare();
  try { localStorage.setItem(SAVE, JSON.stringify(settings)); return true; } catch { return false; }
}

const board = new BoardView($('board')), sounds = new Sounds();
sounds.enabled = settings.sound;
const wake = () => sounds.wake();
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(e, wake, { capture: true, passive: true });

// ---- Look ------------------------------------------------------------------------------------------------------------------

board.still = stillness.matches;
stillness.addEventListener('change', () => { board.still = stillness.matches; });

{
  const [first, ...rest] = NAME.split(' '), title = $('title');
  title.replaceChildren(el('span', first, 'script'));
  let k = 0;
  rest.forEach((word, i) => {
    if (i) title.append(el('span', undefined, 'gap'));
    for (const c of word.toUpperCase()) { const s = el('span', c); s.style.color = css(mix(rainbow(k++ / 13), [1, 1, 1], 0.3)); s.style.transform = `rotate(${k % 2 ? -4 : 4}deg)`; title.append(s); }
  });
  document.documentElement.style.setProperty('--rainbow', `linear-gradient(90deg, ${Array.from({ length: 9 }, (_, i) => css(rainbow(i / 8))).join(',')})`);
}

/** Upright, the big board covers the word and definition strips. On its side the phone has room for everything. */
const sideways = matchMedia('(min-aspect-ratio: 1/1)');
const covered = () => listing() || settings.big && !sideways.matches;
function showSize() {
  $('app').classList.toggle('big', settings.big);
  $('growText').textContent = settings.big ? 'Shrink' : 'Grow';
  $('growButton').setAttribute('aria-label', settings.big ? 'Shrink the board to show the word and its meaning' : 'Grow the board');
  $('growIcon').setAttribute('d', settings.big ? 'M20 4l-6 6m0-5v5h5M4 20l6-6m0 5v-5H5' : 'M14 10l6-6m-5 0h5v5M10 14l-6 6m5 0H4v-5');
  $('bubble').hidden = true;
  board.setRim(settings.big ? 0.12 : 0.24);
}
$('growButton').onclick = () => { settings.big = !settings.big; showSize(); keep(); };

// ---- Panels ----------------------------------------------------------------------------------------------------------------

/** Shows one panel, or none. While any is open the clock waits; the letters are covered unless the board matters to it. */
function open(id) {
  document.querySelectorAll('.sheet').forEach(s => { if (s.id !== 'words') s.hidden = s.id !== id; });
  card = id ?? null;
  $('veil').hidden = !id;
  $('bubble').hidden = true;
  $('app').inert = !!id;
  board.setHidden(!!id && (phase === 'playing' || phase === 'timeup'));
  board.canPlay = !id && phase === 'playing';
  if (id) { $(id).scrollTop = 0; $(id).querySelector('button.main:not(:disabled)')?.focus({ preventScroll: true }); }
  showList();
}
/** Back to the board, or to New game when there is no board yet. */
const close = () => { document.activeElement?.blur(); if (!round) openSetup(); else open(phase === 'timeup' ? 'time' : null); };
$('veil').addEventListener('click', () => { if (['menu', 'pause', 'hint', 'pick', 'dictionary', 'help', 'scores', 'result'].includes(card) || card === 'setup' && round) close(); });

function chips(box, items, now, pick) {
  box.replaceChildren(...items.map(([value, name]) => {
    const b = el('button', name);
    b.type = 'button';
    b.setAttribute('aria-pressed', value === now);
    b.onclick = () => { for (const o of box.children) o.setAttribute('aria-pressed', o === b); pick(value); };
    return b;
  }));
}
const SIZES = [4, 5, 6, 7, 8, 9, 10].map(n => [n, `${n} × ${n}`]);

function describe() {
  $('modeNote').textContent = settings.mode === 0 ? 'Ordinary dictionary words only.' : 'Everything in Classic, plus slang, proper nouns and curse words. Contains strong language.';
  $('levelNote').textContent = ['Counts everyday words, and three letters are enough on every grid. The first step of a hint is free.', 'Counts everyday and fairly common words. Hints cost a few points.', 'Counts less common words too. Hints cost more.', 'Counts words most people rarely use. Hints are expensive.'][settings.level] + ' Rarer words always score as a bonus.';
  const normal = new Rules(settings.size, settings.mode, settings.level).minLength;
  if (settings.extra <= normal) settings.extra = 0;
  chips($('minChips'), [3, 4, 5, 6].filter(n => n >= normal).map(n => [n === normal ? 0 : n, String(n)]), settings.extra, v => { settings.extra = v; });
}

function openSetup(changed = false) {
  board.clear();
  $('changeNote').hidden = !changed;
  chips($('modeChips'), MODES.map((m, i) => [i, m + ' Mode']), settings.mode, v => { settings.mode = v; describe(); });
  chips($('levelChips'), LEVELS.map((l, i) => [i, l]), settings.level, v => { settings.level = v; describe(); });
  chips($('sizeChips'), SIZES, settings.size, v => { settings.size = v; describe(); });
  chips($('timerChips'), [[true, '3 minutes'], [false, 'Off']], settings.timed, v => { settings.timed = v; });
  describe();
  $('cancelSetup').hidden = !round;
  $('playButton').textContent = phase === 'playing' ? 'End this game and shake' : 'Shake the dice';
  open('setup');
}

function offer(title, items, now, set) {
  $('pickTitle').textContent = title;
  chips($('pickChips'), items, now, v => { set(v); changed(); });
  open('pick');
}
/** Deals a new board at once if nothing would be lost. Otherwise asks first, with the change already chosen. */
function changed() {
  if (phase === 'playing' && round && (round.found.length || round.hintPoints || round.hint || entry)) openSetup(true); else start();
}

function openPause(title, note, ready = true) {
  $('pauseTitle').textContent = title;
  $('pauseNote').textContent = note;
  $('resumeButton').disabled = $('pauseNew').disabled = !ready;
  open('pause');
}

const actions = {
  resume: close, close, new: () => openSetup(), end: endGame, help: () => open('help'),
  scores: () => { fillScores(); open('scores'); },
  credits: async () => { open('credits'); try { $('creditText').textContent = await Lexicon.read('licenses.txt'); } catch { $('creditText').textContent = 'The credits could not be opened. Check your connection.'; } },
};
document.addEventListener('click', e => { const what = e.target.closest('[data-do]')?.dataset.do; if (what) actions[what](); });
$('menuButton').onclick = () => { board.clear(); $('endButton').hidden = phase !== 'playing'; $('upright').checked = settings.upright; $('sound').checked = settings.sound; keep(); open('menu'); };
$('pauseButton').onclick = () => { board.clear(); keep(); openPause('Paused', 'The letters are hidden until you come back. You can also leave and carry on another day.'); };
$('sizeButton').onclick = () => offer('Grid size', SIZES, round?.rules.size, v => { settings.size = v; });
$('modeButton').onclick = () => offer('Mode', MODES.map((m, i) => [i, m + ' Mode']), round?.rules.mode, v => { settings.mode = v; });
$('levelButton').onclick = () => offer('Level', LEVELS.map((l, i) => [i, l]), round?.rules.level, v => { settings.level = v; });
$('cancelSetup').onclick = close;

// Claude's own Share button is in the menu when the game is a page there. Elsewhere this one does the job.
$('shareButton').hidden = framed;
$('spareNote').hidden = !framed;
$('shareButton').onclick = async () => {
  const url = location.origin + location.pathname, shared = $('shareButton');
  try {
    if (navigator.share) { await navigator.share({ title: NAME, url }); return; }
    await navigator.clipboard.writeText(url);
    shared.textContent = 'Link copied';
  } catch (e) { if (e.name !== 'AbortError') shared.textContent = url; }
  setTimeout(() => { shared.textContent = 'Share this game'; }, 4000);
};
if (!framed) navigator.storage?.persist?.().catch(() => { });
$('playButton').onclick = () => start();

$('upright').onchange = () => { settings.upright = $('upright').checked; board.setUpright(settings.upright); keep(); };
$('sound').onchange = () => { settings.sound = sounds.enabled = $('sound').checked; keep(); };

function fillScores() {
  const r = round?.rules ?? new Rules(settings.size, settings.mode, settings.level, settings.extra);
  const rows = settings.scores.filter(s => !$('sameSetup').checked || sameSetup(s, r)).sort((a, b) => b.classic - a.classic || b.when - a.when).slice(0, 10);
  $('scoreList').replaceChildren(...rows.map((s, i) => {
    const row = el('div'), about = el('span', `${s.words} of ${s.total} words`);
    about.append(el('br'), el('small', `${s.size} × ${s.size} ${MODES[s.mode]}, ${LEVELS[s.level]}${s.final > s.classic ? `. Final ${s.final}` : ''}`));
    row.append(el('span', i + 1), el('b', s.classic), about, el('small', new Date(s.when).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })));
    return row;
  }));
  if (!rows.length) $('scoreList').append(el('p', 'No scores yet. Finish a three-minute round to set one.'));
}
$('sameSetup').onchange = fillScores;
const sameSetup = (s, r) => s.size === r.size && s.mode === r.mode && s.level === r.level && s.minLength === r.minLength;

// ---- Playing -----------------------------------------------------------------------------------------------------------------

function start() {
  if (!lexicon) return;
  recordFinal();
  begin(Round.deal(lexicon, new Rules(settings.size, settings.mode, settings.level, settings.extra)), settings.timed);
}

function begin(next, useTimer) {
  round = next;
  timed = useTimer;
  left = ROUND;
  extensions = 0;
  entry = null;
  phase = 'playing';
  list = 'found';
  browsing = false;
  board.deal(round.board, true);
  open(null);
  keep();
  sounds.play('rattle');
  inform(null);
  update();
  say(`Find words of ${round.rules.minLength === 3 ? 'three' : round.rules.minLength} letters or more. Twist with two fingers to spin.`, 5);
}

let last = performance.now();
setInterval(() => {
  const now = performance.now(), dt = Math.min(1, (now - last) / 1000);     // a phone waking from sleep should not eat the round
  last = now;
  if (quietAt && now > quietAt) say('');
  if (phase !== 'playing' || card) return;
  if ((sinceKept += dt) > 10) keep();
  if (timed) advance(dt);
}, 100);

function advance(seconds) {
  const before = Math.ceil(left);
  left = Math.max(0, left - seconds);
  const after = Math.ceil(left);
  if (after !== before && after <= 10 && after > 0) sounds.play('tick');
  if (after !== before) showClock();
  if (left <= 0) timeUp();
}

function showClock() {
  const s = Math.ceil(left), text = phase === 'setup' ? '3:00' : phase === 'ended' ? 'Done' : timed ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'No timer';
  $('clockText').textContent = text;
  $('clock').className = (text.includes(':') ? '' : 'words') + (timed && s <= 10 && phase === 'playing' ? ' hurry' : '');
  $('ring').style.opacity = phase === 'ended' || timed && left <= 0 ? 0 : 1;
  $('ring').style.strokeDasharray = `${phase === 'ended' ? 0 : timed ? left / ROUND * 100 : 100} 100`;
}

function timeUp() {
  board.clear();
  phase = 'timeup';
  sounds.play('gong');
  const r = round, missing = r.total - r.targetsFound;
  if (r.classicScore === null) {
    const best = r.score > 0 && settings.scores.filter(s => sameSetup(s, r.rules)).every(s => s.classic < r.score);
    r.closeClassic();
    entry = { when: Date.now(), classic: r.score, final: r.score, words: r.classicWords, total: r.total, size: r.rules.size, mode: r.rules.mode, level: r.rules.level, minLength: r.rules.minLength };
    settings.scores.push(entry);
    const saved = keep();
    $('timeTitle').textContent = best ? 'Time! A new best score' : 'Time!';
    $('timeScore').textContent = r.classicScore;
    $('timeNote').textContent = `${saved ? 'Your classic score is saved.' : 'This browser would not save your classic score.'} You found ${count(r.classicWords, 'word')}, and ${count(missing, 'word')} are still out there. Keep going?`;
  } else {
    $('timeTitle').textContent = 'Time again!';
    $('timeScore').textContent = r.score;
    $('timeNote').textContent = `Your classic score stays at ${r.classicScore}. ${count(missing, 'word')} still to find.`;
    recordFinal();
    keep();
  }
  update();
  open('time');
}

function carryOn(withTimer) {
  timed = withTimer;
  left = ROUND;
  extensions++;
  phase = 'playing';
  keep();
  open(null);
  update();
  say(withTimer ? 'Three more minutes. Go!' : 'No timer. Take as long as you like.');
}
$('extendButton').onclick = () => carryOn(true);
$('untimedButton').onclick = () => carryOn(false);

/** Notes the score reached in extra time next to the classic one. */
function recordFinal() { if (entry && round) entry.final = Math.max(entry.final, round.score); }

function endGame() {
  if (!round) return;
  const r = round;
  board.clear();
  phase = 'ended';
  recordFinal();
  keep();
  board.light([]);
  list = 'found';
  const title = rank(r);
  $('resultTitle').textContent = r.total && r.targetsFound === r.total ? 'You found every word!' : title ? `Game over. Rank: ${title}` : 'Game over';
  $('resultLabel').textContent = entry ? 'Classic score' : 'Score';
  $('resultScore').textContent = r.classicScore ?? r.score;
  $('resultWords').textContent = `${r.targetsFound} of ${r.total}`;
  const best = r.found.filter(w => !w.revealed).sort((a, b) => b.points - a.points || b.text.length - a.text.length)[0], notes = [];
  if (!entry) notes.push('Not saved, because the three minutes did not run out.');
  else if (r.score !== r.classicScore) notes.push(`With extra time you reached ${r.score}.`);
  if (best) notes.push(`Your best word was ${best.text}, for ${count(best.points, 'point')}.`);
  if (r.bonusFound) notes.push(`You also found ${count(r.bonusFound, 'bonus word')}.`);
  if (r.hintPoints) notes.push(`Hints cost you ${count(r.hintPoints, 'point')}.`);
  $('resultNote').textContent = notes.join(' ');
  update();
  inform(null);
  open('result');
}
$('browseButton').onclick = () => { list = 'missed'; openList(); };

// ---- Words -------------------------------------------------------------------------------------------------------------------

let quietAt = 0, praised = 0;
function say(text, seconds = 3.5) {
  $('message').textContent = $('live').textContent = text;
  $('live').className = 'said';
  if (text) $('word').textContent = '';
  quietAt = text ? performance.now() + seconds * 1000 : 0;
}

board.onWord = (word, possible) => {
  $('word').textContent = word;
  $('word').className = word.length > 9 ? 'long' : '';
  $('word').style.opacity = possible ? 1 : 0.45;
  if (word || $('live').className !== 'said') $('live').textContent = word;       // stands in for the word strip when the board covers it
  if (word) $('live').className = word.length > 13 ? 'long' : '';
  if (word) { $('message').textContent = ''; quietAt = 0; }
  // Buttons are only wanted when tapping letters one by one.
  $('clearButton').hidden = $('enterButton').hidden = !word;
};
board.onAdd = letters => sounds.play('pick', clamp(letters - 1, 0, 9));
$('clearButton').onclick = () => board.clear();
$('enterButton').onclick = () => board.enter();
board.onTouch = () => { $('bubble').hidden = true; };

const PRAISE = ['Nice', 'Good one', 'Lovely', 'Yes', 'Sharp'], BIG = ['Brilliant', 'Superb', 'Dazzling', 'Wow'];
board.onEnter = (text, path) => {
  if (!round || phase !== 'playing') return;
  const before = round.fraction, { verdict, word } = round.submit(text, path.length ? path : undefined);
  if (verdict === 'good' || verdict === 'bonus') {
    const big = word.points >= 3, cheers = big ? BIG : PRAISE;
    say(verdict === 'bonus' ? `Bonus word! ${word.text} +${word.points}` : `${cheers[praised++ % cheers.length]}! ${word.text} +${word.points}`);
    board.flashPath(word.path, '#2fb35b');
    board.pop(word.path, `+${word.points}`, big);
    if (verdict === 'bonus') sounds.play('bonus'); else sounds.play('good', clamp(word.text.length - 3, 0, 5));
    explain(word.text);
    fresh = word.text;
    update();
    keep();
    cheer(before);
  } else if (verdict === 'again') {
    say(`You already have ${word.text}`);
    board.flashPath(word.path, '#e8a82c');
    sounds.play('again');
  } else {
    say({ short: `Words need ${round.rules.minLength} letters or more`, untraceable: `${text} cannot be made here`, rebel: `Save ${text} for Rebel Mode`, unknown: `${text} is not in the dictionary` }[verdict]);
    if (path.length) board.flashPath(path, '#e03a3a');
    sounds.play('bad');
  }
};

const rank = r => { const f = r.fraction; return f >= 1 ? 'Legend' : f >= 0.75 ? 'Genius' : f >= 0.5 ? 'Brilliant' : f >= 0.25 ? 'Sharp' : f >= 0.1 ? 'Wordy' : ''; };
function cheer(before) {
  const now = round.fraction;
  if (now >= 1 && before < 1) { sounds.play('win'); say('You found every word on the board!', 8); return; }
  for (const star of [0.1, 0.25, 0.5, 0.75]) if (before < star && now >= star) { sounds.play('win'); say(`${star * 100}% found. You are now ${rank(round)}!`, 4.5); }
}

function update() {
  showClock();
  const r = round, playing = phase === 'playing', rules = r?.rules ?? settings;
  $('sizeButton').textContent = `${rules.size} × ${rules.size} ▾`;
  $('modeButton').textContent = MODES[rules.mode] + ' ▾';
  $('levelButton').textContent = LEVELS[rules.level] + ' ▾';
  $('pauseButton').disabled = !playing;
  $('hintButton').disabled = !playing;
  const step = r?.nextHint ?? HINT.start, cost = r ? r.nextHintCost : new Rules(settings.size, settings.mode, settings.level).hintCost(step);
  $('hintNote').textContent = step === HINT.none ? 'none left' : `${['', 'first', 'meaning', 'half', 'word'][step]}: ${cost ? `${cost} pt${cost > 1 ? 's' : ''}` : 'free'}`;
  $('wordsButton').disabled = !r;
  if (!r) return;
  const bonusAll = r.playable.size - r.total;
  $('score').textContent = r.score;
  $('count').textContent = `${r.targetsFound} of ${r.total} words`;
  $('rank').textContent = rank(r);
  $('tube').firstChild.style.width = r.fraction * 100 + '%';
  $('tube').setAttribute('aria-valuenow', Math.round(r.fraction * 100));
  $('bonus').textContent = [r.classicScore !== null ? `Classic: ${r.classicScore}` : r.hintPoints ? `Hints: −${r.hintPoints}` : '', bonusAll ? `Bonus: ${r.bonusFound} of ${bonusAll}` : ''].filter(Boolean).join('   ');
  $('foundNote').textContent = phase === 'ended' ? 'all words' : count(r.found.length, 'word');
  if (!r.hint) board.light([]);
  showList();
}

/** With the Found list open the game goes on: dice above, words below, until Close. It is kept as a way to play, but looking through a finished game is not. */
const listing = () => !!round && (browsing || settings.listing && phase !== 'setup');
function openList() {
  board.clear();
  if (phase === 'ended') browsing = true; else settings.listing = true;
  keep();
  open(null);
}
$('wordsButton').onclick = openList;
$('closeList').onclick = () => { browsing = settings.listing = false; board.clear(); keep(); open(null); };

/** Puts the list on the screen or takes it off. Other panels hide it while they are open. */
function showList() {
  const on = listing(), sheet = $('words'), before = sheet.hidden;
  $('app').classList.toggle('listing', on);
  sheet.hidden = !on || !!card;
  if (sheet.hidden) return;
  fillWords();
  if (before) sheet.scrollTop = 0;
}

function fillWords() {
  const r = round, ended = phase === 'ended', tabs = $('listTabs');
  tabs.hidden = !ended;
  if (ended) chips(tabs, [['found', 'Found'], ['missed', 'Missed'], ['rare', 'Rare']], list, v => { list = v; fillList(); $('words').scrollTop = 0; });
  const slot = n => Math.min(n, 8), all = {}, got = {};
  for (const id of r.targets) { const n = slot(r.lexicon.text(id).length); all[n] = (all[n] ?? 0) + 1; }
  for (const w of r.found) if (!w.bonus) { const n = slot(w.text.length); got[n] = (got[n] ?? 0) + 1; }
  $('lengths').replaceChildren(...[3, 4, 5, 6, 7, 8].filter(n => n >= r.rules.minLength).map(n => {
    const d = el('div'), bar = el('i');
    bar.style.setProperty('--p', (all[n] ? (got[n] ?? 0) / all[n] * 100 : 0) + '%');
    d.append(bar, el('b', n === 8 ? '8+' : n), el('br'), `${(all[n] ?? 0) - (got[n] ?? 0)} left`);
    return d;
  }));
  fillList();
}

const noteFor = (kind, bonus, revealed) => revealed ? 'shown' : [['', 'name', 'slang', 'curse'][kind], bonus ? 'bonus' : ''].filter(Boolean).join(', ');
function fillList() {
  const r = round, ended = phase === 'ended', sheet = $('words'), at = sheet.scrollTop;
  const mine = list === 'found' || !ended, rows = mine ? r.found.map(w => ({ ...w, note: noteFor(w.kind, w.bonus, w.revealed) })).reverse()
    : [...r.playable].filter(([id]) => !r.have.has(id) && r.targets.has(id) === (list === 'missed')).map(([id, path]) => { const text = r.lexicon.text(id); return { text, path, points: Rules.points(text.length), note: noteFor(r.lexicon.kind(id), false, false) }; })
      .sort((a, b) => b.text.length - a.text.length || (a.text < b.text ? -1 : 1));
  if (mine && settings.sort === 'az') rows.sort((a, b) => a.text < b.text ? -1 : 1);
  $('sortChips').hidden = !mine || rows.length < 2;
  chips($('sortChips'), [['new', 'Newest'], ['az', 'A to Z']], settings.sort === 'az' ? 'az' : 'new', v => { settings.sort = v; keep(); fillList(); $('words').scrollTop = 0; });
  $('listTitle').textContent = mine ? `${rows.length} found` : list === 'rare' ? `${count(rows.length, 'rare word')} missed` : `${count(rows.length, 'word')} missed`;
  $('listEmpty').textContent = rows.length ? 'Tap a word to see where it was and what it means.' : ended ? 'Nothing here.' : 'Keep playing. Words you find are listed here.';
  const box = $('wordList');
  box.replaceChildren();
  // A 10 × 10 board can hold thousands of words, so they are added as the list is scrolled.
  const more = () => {
    for (const w of rows.splice(0, 120)) {
      const b = el('button', undefined, w.text === fresh ? 'fresh' : '');
      b.append(el('b', w.text), el('small', w.note), el('span', w.points));
      b.onclick = () => { board.clear(); board.showTrace(w.path); explain(w.text, w.path); };
      box.append(b);
    }
  };
  more();
  // A new word is brought into sight. Otherwise the list stays where it was.
  const isNew = fresh && mine;
  while (rows.length && (isNew ? !box.querySelector('.fresh') : sheet.scrollHeight < at + sheet.clientHeight)) more();
  const row = isNew && box.querySelector('.fresh');
  sheet.scrollTop = !row ? at : settings.sort === 'az' ? sheet.scrollTop + row.getBoundingClientRect().top - sheet.getBoundingClientRect().top - sheet.clientHeight * 0.6 : 0;
  fresh = '';
  $('words').onscroll = () => { const s = $('words'); if (rows.length && s.scrollTop + s.clientHeight > s.scrollHeight - 600) more(); };
}

// ---- Definitions ----------------------------------------------------------------------------------------------------------------

let asked = '';
/** The strip under the board: a word and its meaning, a hint, or a reminder. */
function inform(...parts) {
  const span = el('span');
  if (parts[0] === null) span.append(phase === 'ended' ? 'Tap “Found” to see what was there.' : 'Drag across letters that touch, then let go. Each word you find is explained here.');
  else span.append(...parts);
  $('info').replaceChildren(span);
}

/** Shows the strip's text in a bubble when the big board covers the strip, on the half of the board away from the path. */
function bubble(path) {
  if (!covered()) return;
  const high = Math.max(...path.map(c => board.centre(c).y)) < board.height / 2 + 5;
  $('bubble').replaceChildren($('info').firstChild.cloneNode(true));
  $('bubble').className = high ? 'panel' : 'panel top';
  $('bubble').hidden = false;
}
$('bubble').onclick = () => { $('bubble').hidden = true; };

const missing = (id, word) => id === 0 ? 'Not in this dictionary.' : lexicon.kind(id) === KIND.name ? 'A proper noun. Its meaning is not built in. Tap More online to read about it.' : 'A real word, but its meaning is not built in. Tap More online to read it.';

/** With a path, the meaning is also shown over a big board. */
async function explain(word, path) {
  word = asked = word.trim().toLowerCase();
  if (!word || !lexicon) return;
  const id = lexicon.find(word), online = $('moreOnline');
  $('defWord').textContent = word;
  online.hidden = false;
  online.href = 'https://en.wiktionary.org/wiki/' + encodeURIComponent(word);
  $('defText').replaceChildren(el('p', 'Looking it up…'));
  inform(el('b', word));
  let entries;
  try { entries = await lexicon.define(word); } catch { entries = null; }
  if (asked !== word) return;
  if (!entries?.length) {
    const why = entries ? missing(id, word) : 'The meaning could not be fetched. Check your connection and try again.';
    $('defText').replaceChildren(el('p', why));
    inform(el('b', word), '  ', why.replace(' Tap More online to read about it.', '').replace(' Tap More online to read it.', '') );
    if (path) bubble(path);
    return;
  }
  const text = [];
  for (const { of, senses } of entries) {
    if (of !== word) text.push(el('p', `Form of ${of}`));
    for (const s of senses) { const p = el('p'); p.append(el('i', s.part + '  '), s.meaning); if (s.example) p.append(el('br'), el('em', `“${s.example}”`)); text.push(p); }
  }
  $('defText').replaceChildren(...text);
  const { of, senses: [first] } = entries[0];
  inform(el('b', word), '  ', el('i', first.part), of === word ? '  ' : ` (form of ${of})  `, first.meaning);
  if (path) bubble(path);
}

$('info').onclick = () => openDictionary();
$('dictButton').onclick = () => openDictionary();
function openDictionary() {
  board.clear();
  if (!asked) { $('defWord').textContent = ''; $('defText').replaceChildren(el('p', 'Type any word above and press Define.')); }
  open('dictionary');
}
$('lookup').onsubmit = e => { e.preventDefault(); const w = $('lookupBox').value; if (w.trim()) { explain(w); $('lookupBox').blur(); } };

// ---- Hints -----------------------------------------------------------------------------------------------------------------------------

/** Says what the next hint will tell and cost, before anything is spent. */
$('hintButton').onclick = async () => {
  if (!round || phase !== 'playing') return;
  board.clear();
  const step = round.nextHint, cost = round.nextHintCost, now = round.hint, none = step === HINT.none;
  $('hintTitle').textContent = none ? 'No hints left' : ['', 'Need a hint?', 'What does it mean?', 'Half the word?', 'Give up on this one?'][step];
  $('hintAbout').textContent = none ? 'You have found every word that counts at this level.' : ['', 'Lights up the first letter of a word you have not found, and tells you how long the word is.', 'Tells you what the word means.', 'Lights up the first half of the word on the board.', 'Shows you the whole word. You get no points for it.'][step];
  $('hintSoFar').textContent = now ? soFar(now) : '';
  $('hintCost').textContent = none ? '' : cost ? `Costs ${count(cost, 'point')}` : 'Free';
  $('hintYes').hidden = none;
  $('hintYes').textContent = step === HINT.reveal ? 'Show the word' : 'Get the hint';
  $('hintCancel').textContent = none ? 'Close' : 'Cancel';
  open('hint');
  if (now?.step >= HINT.meaning) { const clue = await clueFor(now); if (card === 'hint' && round.hint === now) $('hintSoFar').textContent = `${soFar(now)} ${clue}`; }
};
/** What is known about the hinted word already. */
const soFar = hint => `So far: ${hint.text.length} letters, starting with ${round.board.spell(Round.lit(hint))}.`;

$('hintYes').onclick = () => {
  if (card !== 'hint' || !round || phase !== 'playing') return;
  close();
  const before = round.fraction, { hint, revealed } = round.takeHint();
  if (!hint) return;
  sounds.play('hint');
  if (revealed) {
    board.light([]);
    board.showTrace(revealed.path);
    say(`The word was ${revealed.text}. No points for that one.`, 5);
    explain(revealed.text, revealed.path);
    cheer(before);
  } else { board.light(Round.lit(hint)); showHint(hint); }
  update();
  keep();
};

async function showHint(hint) {
  asked = '';
  const letters = hint.text.length, face = round.board.faces[hint.path[0]];
  const start = `${letters} letters, starting at the glowing ${face === 'QU' ? 'Qu' : face}.`;
  if (hint.step === HINT.start) { inform(el('b', 'Hint  '), start); bubble(Round.lit(hint)); return; }
  const lead = hint.step === HINT.meaning ? start : `${letters} letters: ${round.board.spell(Round.lit(hint))}…`;
  inform(el('b', 'Hint  '), lead);
  bubble(Round.lit(hint));
  const clue = await clueFor(hint);
  if (round.hint === hint && !asked) { inform(el('b', 'Hint  '), `${lead} ${clue}`); if (!$('bubble').hidden) bubble(Round.lit(hint)); }
}

/** The meaning, with the word itself blanked out. */
async function clueFor({ text: word, id }) {
  let entries;
  try { entries = await lexicon.define(word); } catch { return 'Its meaning could not be fetched.'; }
  if (!entries.length) return lexicon.kind(id) === KIND.name ? 'It is a name.' : 'It has no definition here.';
  const { of, senses } = entries[0], same = of === word.toLowerCase();
  return `Meaning: ${senses[0].meaning.replace(new RegExp(`\\b(${word}|${of})\\w*`, 'gi'), '____')}${same ? '' : ' (in another form)'}.`;
}

// ---- Keys, for an iPad or a computer ------------------------------------------------------------------------------------------------------

document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input')) return;
  if (card) { if (e.key === 'Escape' && !['time', 'setup'].includes(card)) close(); return; }
  if (/^[a-z]$/i.test(e.key)) board.type(e.key);
  else if (e.key === 'Enter' && board.typed) board.enter();
  else if (e.key === 'Backspace') board.backspace();
  else if (e.key === 'Escape') board.clear();
  else if (e.key === 'ArrowLeft') board.turn(-1);
  else if (e.key === 'ArrowRight') board.turn(1);
  else return;
  e.preventDefault();
});

// Leaving the page pauses the game and saves it.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { recordFinal(); if (phase === 'playing' && !card) $('pauseButton').onclick(); else keep(); }
});
addEventListener('pagehide', () => { recordFinal(); keep(); });
document.addEventListener('gesturestart', e => e.preventDefault());

// ---- Starting up ---------------------------------------------------------------------------------------------------------------------------------

function resume(game) {
  const r = Round.restore(lexicon, game);
  if (!r) { settings.game = null; return false; }
  round = r;
  timed = !!game.timed;
  left = Number.isFinite(game.left) ? clamp(game.left, 0, ROUND) : ROUND;
  extensions = game.extensions || 0;
  entry = settings.scores.find(s => s.when === game.scoreSaved) ?? null;
  if (!entry && r.classicScore !== null && game.scoreSaved) {        // the phone forgot the scores, but this game still knows its own
    entry = { when: game.scoreSaved, classic: r.classicScore, final: Math.max(r.classicScore, r.score), words: r.classicWords, total: r.total, size: r.rules.size, mode: r.rules.mode, level: r.rules.level, minLength: r.rules.minLength };
    settings.scores.push(entry);
  }
  phase = game.timeUp ? 'timeup' : 'playing';
  board.deal(r.board, false);
  inform(null);
  update();
  if (r.hint) { board.light(Round.lit(r.hint)); showHint(r.hint); }
  if (game.timeUp) {
    $('timeTitle').textContent = 'Welcome back';
    $('timeScore').textContent = r.score;
    $('timeNote').textContent = `Your time was up. Your classic score of ${r.classicScore} is saved, and ${count(r.total - r.targetsFound, 'word')} are still out there. Keep going?`;
    open('time');
  } else {
    const s = Math.ceil(left);
    openPause('Welcome back', `Your game is just as you left it: ${count(r.found.length, 'word')} found${timed ? ` and ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} on the clock` : ''}.`);
  }
  keep();
  return true;
}

async function load() {
  const note = $('loading');
  note.replaceChildren('Opening the dictionary…');
  try {
    lexicon = await Lexicon.load('words/', got => { note.textContent = `Opening the dictionary… ${Math.min(99, Math.round(got / 14246))}%`; });
    note.textContent = '';
    $('playButton').disabled = false;
    if (settings.game && !round && !resume(settings.game)) openSetup();
  } catch {
    const retry = el('button', 'Try again');
    retry.onclick = load;
    note.replaceChildren('The dictionary could not be opened. Check your connection. ', retry);
    if (card === 'pause') openSetup();
  }
}

// The address can reach the page a moment after it starts.
addEventListener('hashchange', () => { if (!round && !settings.game && useSpare()) { if (lexicon) { if (!resume(settings.game)) openSetup(); } else openPause('Welcome back', 'Opening your game…', false); } });

showSize();
board.setUpright(settings.upright);
board.deal(new Board(4, [...'WORDPLAYFUNSGAME']), false);
inform(null);
update();
if (settings.game) openPause('Welcome back', 'Opening your game…', false); else openSetup();
load();
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.game = { board, settings, begin, advance, get round() { return round; }, get phase() { return phase; }, get card() { return card; }, get lexicon() { return lexicon; } };
}
