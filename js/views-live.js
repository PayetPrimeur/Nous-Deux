// « Soirée à deux » : une partie d'environ 20 minutes, jouée en même temps sur les deux téléphones.
// 4 actes, 13 manches. À chaque manche : sa réponse + un pari sur la réponse de l'autre,
// révélation immédiate, débat chronométré et vote en cas de désaccord, réactions en direct,
// et un gage pour le perdant à la fin.
import { WYR, WHO, WHEEL_PRESETS } from './data.js';
import { DAILY_CHOICE } from './questions/daily-choice.js';
import { POUR_CONTRE, SITUATIONS, CONNAITRE, CLASSEMENTS, TIERLISTS } from './questions/live.js';

let h;
export function initLiveViews(helpers) { h = helpers; }

export const ACTS = [
  { name: 'L’échauffement', desc: 'Des petits choix pour se mettre en jambes. Réponds, puis devine ce que l’autre a répondu.', types: ['wyr', 'rank', 'choice'] },
  { name: 'Mieux se connaître', desc: 'Des questions plus profondes. Prenez le temps d’en parler après chaque réponse.', types: ['deep', 'deep', 'deep'] },
  { name: 'Qui de nous deux ?', desc: 'Désignez-vous l’un l’autre… et pariez sur le choix de l’autre.', types: ['who', 'who', 'who'] },
  { name: 'Le grand débat', desc: 'L’app vous impose un camp, même si vous n’êtes pas d’accord. Et une tier list pour régler vos comptes, de S à F.', types: ['avocat', 'tier', 'avocat'] },
  { name: 'La finale', desc: 'Une dernière question sur vous. Tous les points comptent double !', types: ['deep'], double: true },
];
const TYPE_LABEL = { wyr: 'Tu préfères', choice: 'Devine ma réponse', deep: 'Mieux se connaître', who: 'Qui de nous deux', pour: 'Pour ou contre ?', situation: 'Qui a raison ?', avocat: 'L’avocat du diable', rank: 'Le classement', tier: 'La tier list' };
const TIERS = ['S', 'A', 'B', 'C', 'D', 'E', 'F'];
const TIER_TIME = 90;
const ARG_TIME = 60;
const BET_TYPES = ['wyr', 'choice', 'deep', 'who', 'pour', 'situation'];
const ANSWER_TIME = 30;  // secondes, pour mettre un peu de pression
const DEBATE_TIME = 30;
const REACTIONS = ['😂', '🙄', '😍', '🔥', '😱', '🤔'];

const pick = (arr, used) => {
  const free = arr.map((_, i) => i).filter((i) => !used.has(i));
  const pool = free.length ? free : arr.map((_, i) => i);
  const i = pool[Math.floor(Math.random() * pool.length)];
  used.add(i);
  return i;
};

function buildRounds() {
  const used = { wyr: new Set(), choice: new Set(), deep: new Set(), who: new Set(), pour: new Set(), situation: new Set(), avocat: new Set(), rank: new Set(), tier: new Set() };
  // on évite les questions des soirées précédentes
  (h.getState().liveUsed || []).forEach((k) => { const [t, i] = k.split(':'); used[t]?.add(Number(i)); });
  const rounds = [];
  ACTS.forEach((act, a) => act.types.forEach((type) => {
    let r;
    if (type === 'wyr') { const i = pick(WYR, used.wyr); r = { q: 'Tu préfères…', o: WYR[i], k: `wyr:${i}` }; }
    if (type === 'choice') { const i = pick(DAILY_CHOICE, used.choice); r = { q: DAILY_CHOICE[i].q, o: DAILY_CHOICE[i].o, k: `choice:${i}` }; }
    if (type === 'avocat') {
      // une affirmation (pour/contre) ou une situation (deux camps) ; chacun reçoit le camp opposé
      const all = [...POUR_CONTRE.map((q) => ({ q, sides: ['Pour', 'Contre'] })), ...SITUATIONS.map((x) => ({ q: x.q, sides: [x.a, x.b] }))];
      const i = pick(all, used.avocat);
      const first = Math.random() < .5 ? 0 : 1;
      r = { q: all[i].q, o: all[i].sides, roles: { p1: first, p2: 1 - first }, k: `avocat:${i}` };
    }
    if (type === 'tier') { const i = pick(TIERLISTS, used.tier); r = { q: TIERLISTS[i].q, o: TIERLISTS[i].o, k: `tier:${i}` }; }
    if (type === 'rank') { const i = pick(CLASSEMENTS, used.rank); r = { q: CLASSEMENTS[i].q, o: CLASSEMENTS[i].o, k: `rank:${i}` }; }
    if (type === 'deep') { const i = pick(CONNAITRE, used.deep); r = { q: CONNAITRE[i].q, o: CONNAITRE[i].o, k: `deep:${i}` }; }
    if (type === 'who') { const i = pick(WHO, used.who); r = { q: `Qui de nous deux ${WHO[i]}`, o: null, k: `who:${i}` }; }
    if (type === 'pour') { const i = pick(POUR_CONTRE, used.pour); r = { q: POUR_CONTRE[i], o: ['Pour', 'Contre'], k: `pour:${i}` }; }
    if (type === 'situation') { const i = pick(SITUATIONS, used.situation); r = { q: SITUATIONS[i].q, o: [SITUATIONS[i].a, SITUATIONS[i].b], k: `situation:${i}` }; }
    rounds.push({ ...r, type, act: a, x: act.double ? 2 : 1 });
  }));
  return rounds;
}

const opts = (r) => (r.type === 'who' ? [h.name('p1'), h.name('p2')] : r.o);
const ansOf = (L, i, p) => L.ans?.[i]?.[p] || {};
const complete = (a, r) => {
  if (r?.type === 'avocat') return typeof a.arg === 'string' && a.arg.length > 0;
  if (r?.type === 'rank') return Array.isArray(a.r) && a.r.length === r.o.length;
  if (r?.type === 'tier') return false; // la tier list avance élément par élément (voir tierTick)
  return Number.isInteger(a.s) && Number.isInteger(a.b);
};
// Écart de classement : points pour chaque élément à la même place, et l'élément qui vous sépare le plus
function rankCompare(r, a, b) {
  const posA = {}, posB = {};
  a.r.forEach((x, k) => { posA[x] = k; });
  b.r.forEach((x, k) => { posB[x] = k; });
  const sameSpots = r.o.filter((_, x) => posA[x] === posB[x]).length;
  let gap = null;
  r.o.forEach((_, x) => { const d = Math.abs(posA[x] - posB[x]); if (d >= 2 && (!gap || d > gap.d)) gap = { x, d }; });
  return { sameSpots, gap, posA, posB };
}

// Points d'une manche
function roundPoints(L, i) {
  const r = L.rounds[i];
  const a = ansOf(L, i, 'p1');
  const b = ansOf(L, i, 'p2');
  const pts = { p1: 0, p2: 0 };
  const why = [];
  if (r.type === 'tier') {
    // +1 chacun pour chaque élément placé d'accord du premier coup
    const T = L.tl?.[i];
    const first = (T?.first || []).filter(Boolean).length;
    if (T && T.k >= r.o.length) { pts.p1 += first * r.x; pts.p2 += first * r.x; }
    return { pts, why };
  }
  if (!complete(a, r) || !complete(b, r)) return { pts, why };
  const v0 = L.votes?.[i] || {};
  if (r.type === 'avocat') {
    // chacun donne 0 à 3 cœurs à l'argument de l'autre
    if (Number.isInteger(v0.p1)) pts.p2 += v0.p1 * r.x;
    if (Number.isInteger(v0.p2)) pts.p1 += v0.p2 * r.x;
    return { pts, why };
  }

  if (r.type === 'rank') {
    const { sameSpots } = rankCompare(r, a, b);
    pts.p1 += sameSpots * r.x; pts.p2 += sameSpots * r.x;
    if (sameSpots === r.o.length) why.push(['both', 'same']);
    return { pts, why };
  }
  if (a.b === b.s) { pts.p1 += r.x; why.push(['p1', 'bet']); }
  if (b.b === a.s) { pts.p2 += r.x; why.push(['p2', 'bet']); }
  if (a.s === b.s) { pts.p1 += r.x; pts.p2 += r.x; why.push(['both', 'same']); }
  const v = L.votes?.[i] || {};
  ['p1', 'p2'].forEach((p) => { if (typeof v[p] === 'string') pts[v[p]] += r.x; });
  return { pts, why };
}
function totals(L, upto = L.rounds.length) {
  const t = { p1: 0, p2: 0, bets: { p1: 0, p2: 0 }, same: 0, debates: { p1: 0, p2: 0 } };
  for (let i = 0; i < upto; i++) {
    const { pts, why } = roundPoints(L, i);
    t.p1 += pts.p1; t.p2 += pts.p2;
    why.forEach(([p, w]) => { if (w === 'bet') t.bets[p]++; if (w === 'same') t.same++; });
    const v = L.votes?.[i] || {};
    if (L.rounds[i].type === 'avocat') {
      if (Number.isInteger(v.p1)) t.debates.p2 += v.p1;
      if (Number.isInteger(v.p2)) t.debates.p1 += v.p2;
    } else ['p1', 'p2'].forEach((p) => { if (typeof v[p] === 'string') t.debates[v[p]]++; });
  }
  return t;
}

// ---------- Écrans ----------
let wantSoiree = false;
export function liveView() {
  const L = h.getState().live;
  if (!L || L.status === 'over' || (wantSoiree && L.kind === 'tier')) return startScreen();
  if (L.status === 'lobby') return lobbyScreen(L);
  if (L.status === 'done') return doneScreen(L);
  if (L.phase === 'intro') return introScreen(L);
  return roundScreen(L);
}

function scoreBar(L) {
  if (L.kind === 'tier') return '';
  const t = totals(L);
  const { name, color, esc } = h;
  return `<div class="live-score">
    <span style="color:${color('p1')}">${esc(name('p1'))} <b>${t.p1}</b></span>
    <span class="ls-mid">Manche ${Math.min(L.i + 1, L.rounds.length)} sur ${L.rounds.length}</span>
    <span style="color:${color('p2')}"><b>${t.p2}</b> ${esc(name('p2'))}</span>
  </div>`;
}

function startScreen() {
  const { heart } = h;
  const past = (h.getState().soirees || []).slice(-3).reverse();
  h.shell(`
    <div class="live-hero">
      <div class="beat">${heart()}</div>
      <h1 class="title">Soirée à deux</h1>
      <p class="lead">Environ 20 minutes de jeu, en même temps sur vos deux téléphones. Répondez, pariez sur la réponse de l’autre, débattez… et le perdant a un gage.</p>
    </div>
    <ol class="acts">${ACTS.map((a, i) => `<li><span class="act-n">${i + 1}</span><span><b>${a.name}</b><br><span class="hint">${a.types.length} manche${a.types.length > 1 ? 's' : ''}${a.double ? ', points doublés' : ''}</span></span></li>`).join('')}</ol>
    <button class="btn primary" data-action="live-start">Lancer la soirée</button>
    ${h.store.MODE === 'local' ? '<p class="hint center">Sur un seul téléphone : passez-vous le téléphone à chaque manche.</p>' : `<p class="hint center">${h.esc(h.name(h.other(h.me())))} sera prévenu·e et pourra vous rejoindre.</p>`}
    ${past.length ? `<h2 class="sub">Vos dernières soirées</h2><ul class="recap">${past.map((x) => `<li><span class="r-q">${new Date(x.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span><span class="r-a">${h.esc(h.name('p1'))} ${x.p1}, ${h.esc(h.name('p2'))} ${x.p2}${x.gage ? `<br><span class="miss">Gage : ${h.esc(x.gage)}</span>` : ''}</span></li>`).join('')}</ul>` : ''}
  `, { cls: 'play' });
}

function lobbyScreen(L) {
  const { esc, name, avatar, heart, me, other } = h;
  const o = other(me());
  const iStarted = L.by === me();
  const joined = (p) => !!L.joined?.[p];
  h.shell(`
    <div class="gate">
      <div class="gate-duo">
        <span class="g-p ok">${avatar(L.by, 'lg')}<small>Prêt·e</small></span>
        <span class="g-mid">${heart()}</span>
        <span class="g-p ${joined(other(L.by)) ? 'ok' : ''} ${h.store.isOnline(other(L.by)) ? 'on' : ''}">${avatar(other(L.by), 'lg')}<small>${joined(other(L.by)) ? 'Prêt·e' : 'Attendu·e'}</small></span>
      </div>
      <p class="gate-title">${iStarted ? `On attend ${esc(name(o))}…` : L.kind === 'tier' ? `${esc(name(L.by))} te propose une tier list !` : `${esc(name(L.by))} lance une Soirée à deux !`}</p>
      <p class="hint center">${L.kind === 'tier' ? `Thème : <b>${esc(L.rounds[0].q)}</b>. Vous placez chaque élément ensemble.` : iStarted ? 'La soirée commence dès que vous êtes là tous les deux.' : 'Environ 20 minutes de jeu ensemble. Prêt·e ?'}</p>
      ${iStarted
        ? `<button class="btn line" data-action="nudge" data-kind="${L.kind === 'tier' ? 'tier' : 'live'}" data-href="#soiree">Prévenir ${esc(name(o))}</button>`
        : `<button class="btn primary" data-action="live-join">${L.kind === 'tier' ? 'C’est parti' : 'Rejoindre la soirée'}</button>`}
      <button class="link" data-action="live-quit">Annuler</button>
    </div>`, { cls: 'play' });
}

function introScreen(L) {
  const r = L.rounds[L.i];
  const act = ACTS[r.act];
  const t = totals(L, L.i);
  const { esc, name, color } = h;
  h.shell(`
    ${scoreBar(L)}
    <div class="act-intro">
      <span class="act-big">Acte ${r.act + 1}</span>
      <h1 class="title">${act.name}</h1>
      <p class="lead">${act.desc}</p>
      ${L.i > 0 ? `<p class="act-score">Pour l’instant : <b style="color:${color('p1')}">${esc(name('p1'))} ${t.p1}</b>, <b style="color:${color('p2')}">${esc(name('p2'))} ${t.p2}</b></p>` : ''}
      <button class="btn primary" data-action="live-go" data-i="${L.i}">C’est parti</button>
    </div>
    ${reactBar()}`, { cls: 'play' });
}

function roundScreen(L) {
  const { esc, name, color, avatar, heart, me, other } = h;
  const i = L.i;
  const r = L.rounds[i];
  const o = other(me());
  const mine = ansOf(L, i, me());
  const theirs = ansOf(L, i, o);
  const O = opts(r);
  let body = '';

  const special = ['avocat', 'rank', 'tier'].includes(r.type);
  if (L.phase === 'answer' && special) {
    body = specialAnswer(L, r, i, mine, theirs);
  } else if (L.phase !== 'answer' && special) {
    body = specialReveal(L, r, i);
  } else if (L.phase === 'answer') {
    const elapsed = Math.max(0, (Date.now() - (L.roundAt || Date.now())) / 1000);
    const timer = `<div class="timer"><span style="animation-duration:${ANSWER_TIME}s;animation-delay:-${Math.min(elapsed, ANSWER_TIME)}s"></span></div>`;
    if (!Number.isInteger(mine.s)) {
      body = `${timer}<p class="kicker">Ta réponse</p>
        <div class="options live-opts">${O.map((x, k) => `<button class="opt" data-action="live-self" data-i="${i}" data-k="${k}">${esc(x)}</button>`).join('')}</div>`;
    } else if (!Number.isInteger(mine.b)) {
      body = `${timer}<p class="kicker">Ton pari : ${r.type === 'who' ? `quel prénom ${esc(name(o))} a choisi ?` : `qu’a répondu ${esc(name(o))} ?`}</p>
        <div class="options live-opts bet">${O.map((x, k) => `<button class="opt" data-action="live-bet" data-i="${i}" data-k="${k}">${esc(x)}</button>`).join('')}</div>
        <p class="hint">Tu as répondu : <b>${esc(O[mine.s])}</b></p>`;
    } else {
      const st = Number.isInteger(theirs.s) ? (Number.isInteger(theirs.b) ? 'a fini' : 'a répondu et parie sur toi…') : 'réfléchit…';
      body = `
        <div class="waiting live-wait">
          <div class="think">${avatar(o, 'lg')}<span class="dots-t"><i></i><i></i><i></i></span></div>
          <p><b>${esc(name(o))}</b> ${st}</p>
          <p class="hint">Toi : <b>${esc(O[mine.s])}</b>, et tu paries sur <b>${esc(O[mine.b])}</b>.</p>
          ${h.store.MODE === 'local' ? `<button class="btn line" data-action="switch-to" data-p="${o}">Passer le téléphone à ${esc(name(o))}</button>` : '<p class="hint">Envoie-lui une réaction pour la presser :</p>'}
        </div>`;
    }
  } else {
    // Révélation, débat et vote
    const a = ansOf(L, i, 'p1');
    const b = ansOf(L, i, 'p2');
    const same = a.s === b.s;
    const { pts } = roundPoints(L, i);
    const card = (p, x) => `
      <div class="rcard flip" style="--c:${color(p)}">
        <span class="r-who">${esc(name(p))}</span>
        <span class="nm" style="color:${color(p)}">${esc(O[x.s])}</span>
        <span class="bet-line ${x.b === (p === 'p1' ? b : a).s ? 'ok' : 'ko'}">${x.b === (p === 'p1' ? b : a).s ? '✓ avait deviné' : `✗ pariait « ${esc(O[x.b])} »`}</span>
      </div>`;
    const v = L.votes?.[i] || {};
    const debating = L.phase === 'debate';
    const debateLeft = debating ? Math.max(0, DEBATE_TIME - (Date.now() - L.debateAt) / 1000) : 0;
    const voteRow = (p) => `
      <div class="vote-row">
        ${h.store.MODE === 'local' ? `<span class="hint">Vote de ${esc(name(p))} :</span>` : ''}
        ${v[p]
          ? `<p class="hint center">${esc(name(p))} a voté pour <b style="color:${color(v[p])}">${esc(name(v[p]))}</b></p>`
          : `<div class="row-btns">${['p1', 'p2'].map((w) => `<button class="btn line vote" style="--c:${color(w)}" data-action="live-vote" data-i="${i}" data-p="${p}" data-w="${w}">${esc(name(w))}</button>`).join('')}</div>`}
      </div>`;
    const bothVoted = v.p1 && v.p2;
    body = `
      <div class="reveal-duo">${card('p1', a)}${card('p2', b)}</div>
      <p class="verdict center">${same ? `${heart()} Même réponse ! +${r.x} chacun` : 'Vous n’êtes pas d’accord…'}</p>
      <p class="hint center">Cette manche : ${esc(name('p1'))} +${pts.p1}, ${esc(name('p2'))} +${pts.p2}</p>
      ${r.type === 'deep' && L.phase === 'reveal' ? `<p class="talk">${same ? 'Vous vous connaissez bien. Racontez-vous pourquoi !' : 'Prenez une minute pour vous expliquer : c’est là qu’on apprend des choses.'}</p>` : ''}
      ${!same && r.type !== 'deep' && L.phase === 'reveal' ? `<button class="btn primary" data-action="live-debate" data-i="${i}">Débattre ! ${DEBATE_TIME} secondes</button>` : ''}
      ${debating ? `
        <div class="debate">
          ${debateLeft > 0
            ? `<p class="debate-t">Défendez-vous !</p><div class="debate-clock" style="--d:${DEBATE_TIME}s;--late:-${DEBATE_TIME - debateLeft}s"><span>${Math.ceil(debateLeft)}</span></div><p class="hint center">Chacun explique son choix à voix haute… Le vote s’ouvre à la fin du chrono.</p><button class="link" data-action="live-vote-now" data-i="${i}">Voter tout de suite</button>`
            : `<p class="debate-t">Qui a été le plus convaincant ?</p>
               ${h.store.MODE === 'local' ? voteRow('p1') + voteRow('p2') : voteRow(me())}
               ${bothVoted && v.p1 === 'p1' && v.p2 === 'p2' ? '<p class="verdict center">Mauvaise foi détectée : chacun a voté pour soi 😏</p>' : ''}
               ${bothVoted && v.p1 === v.p2 ? `<p class="verdict center">${esc(name(v.p1))} remporte le débat !</p>` : ''}`}
        </div>` : ''}
      ${L.phase === 'reveal' || bothVoted ? `<button class="btn ${same ? 'primary' : 'line'}" data-action="live-next" data-i="${i}">${i + 1 < L.rounds.length ? 'Manche suivante' : 'Voir le résultat'}</button>` : ''}`;
  }

  h.shell(`
    ${scoreBar(L)}
    <p class="kicker live-type">${TYPE_LABEL[r.type]}${r.x > 1 ? ', points doublés' : ''}</p>
    <h1 class="question">${esc(r.q)}</h1>
    ${body}
    ${reactBar()}
    <p class="foot"><button class="link" data-action="live-quit">${L.kind === 'tier' ? 'Arrêter la tier list' : 'Arrêter la soirée'}</button></p>`, { cls: 'play' });
}

// ---------- L'avocat du diable et le classement ----------
let rankDraft = { key: '', arr: [] };
// ---------- La tier list, remplie ensemble élément par élément ----------
const tlOf = (L, i) => L.tl?.[i] || { k: 0, stage: 'vote', v: {}, a: {}, placed: [], first: [] };
export function tierBoard(L, r, i, { final = false, T: given = null } = {}) {
  const { esc, heart } = h;
  const T = given || tlOf(L, i);
  const placed = T.placed || [];
  return `<div class="tboard ${final ? 'final' : ''}">${TIERS.map((X, ti) => {
    const items = r.o.map((x, k) => ({ x, k })).filter((e) => placed[e.k] === ti);
    return `<div class="trow"><span class="tlabel t${X}">${X}</span><span class="titems">${items.map((e) => `<span class="titem ${T.first?.[e.k] ? 'both' : ''} ${!final && e.k === T.k - 1 ? 'new' : ''}">${esc(e.x)}${T.first?.[e.k] ? ` <i>${heart('mini')}</i>` : ''}</span>`).join('')}</span></div>`;
  }).join('')}</div>`;
}
function tierButtons(i, field, voter, chosen) {
  return `<div class="tier-pick">${TIERS.map((X, ti) => `<button class="tchip big t${X} ${chosen === ti ? 'on' : ''}" data-action="live-tl" data-i="${i}" data-f="${field}" data-p="${voter}" data-t="${ti}" aria-pressed="${chosen === ti}">${X}</button>`).join('')}</div>`;
}
function tierPlay(L, r, i) {
  const { esc, name, color, me, other } = h;
  const T = tlOf(L, i);
  const n = r.o.length;
  const item = r.o[T.k];
  const local = h.store.MODE === 'local';
  const o = other(me());
  let zone;
  if (T.stage === 'agree') {
    const a = T.a || {};
    const mismatch = Number.isInteger(a.p1) && Number.isInteger(a.p2) && a.p1 !== a.p2;
    zone = `
      <p class="tl-split"><span style="color:${color('p1')}">${esc(name('p1'))} : <b>${TIERS[T.v.p1]}</b></span><span style="color:${color('p2')}">${esc(name('p2'))} : <b>${TIERS[T.v.p2]}</b></span></p>
      <p class="debate-t">Mettez-vous d’accord !</p>
      ${mismatch ? `<p class="hint center">Pas encore : ${esc(name('p1'))} dit ${TIERS[a.p1]}, ${esc(name('p2'))} dit ${TIERS[a.p2]}. Discutez…</p>` : '<p class="hint center">Choisissez le même tier tous les deux pour le placer.</p>'}
      ${local
        ? ['p1', 'p2'].map((p) => `<p class="tl-who" style="color:${color(p)}">${esc(name(p))}</p>${tierButtons(i, 'a', p, a[p])}`).join('')
        : tierButtons(i, 'a', me(), a[me()])}`;
  } else {
    const v = T.v || {};
    zone = local
      ? ['p1', 'p2'].map((p) => `<p class="tl-who" style="color:${color(p)}">${esc(name(p))}${Number.isInteger(v[p]) ? ' a choisi' : ''}</p>${Number.isInteger(v[p]) ? '<p class="hint">Choix caché jusqu’à ce que vous ayez voté tous les deux.</p>' : tierButtons(i, 'v', p, null)}`).join('')
      : Number.isInteger(v[me()])
        ? `<p class="hint center">Ton choix : <b>${TIERS[v[me()]]}</b>. ${Number.isInteger(v[o]) ? '' : `${esc(name(o))} réfléchit…`}</p>`
        : tierButtons(i, 'v', me(), null);
  }
  return `
    <div class="tl-current">
      <span class="hint">Élément ${Math.min(T.k + 1, n)} sur ${n}</span>
      <span class="tl-item">${esc(item || '')}</span>
    </div>
    ${zone}
    ${tierBoard(L, r, i)}`;
}
let tierBusy = '';
// Avance la tier list quand les deux ont voté (exécuté chez les deux, de façon idempotente)
function tierTick(L) {
  const r = L.rounds?.[L.i];
  if (!r || r.type !== 'tier' || L.phase !== 'answer') return;
  const T = tlOf(L, L.i);
  const i = L.i;
  const both = (o) => Number.isInteger(o?.p1) && Number.isInteger(o?.p2);
  if ((T.stage === 'vote' && both(T.v)) || (T.stage === 'agree' && both(T.a) && T.a.p1 === T.a.p2)) {
    const k = T.k;
    const tag = `${L.id}-${i}-${k}-${T.stage}`;
    if (tierBusy === tag) return; // une seule avancée à la fois
    tierBusy = tag;
    setTimeout(() => { if (tierBusy === tag) tierBusy = ''; }, 4000);
    mut((X, st) => {
      const Y = X.tl?.[i];
      if (!Y || Y.k !== k || X.i !== i) return;
      const finish = (tier, firstTry) => {
        Y.placed[k] = tier; Y.first[k] = firstTry; Y.k = k + 1; Y.v = {}; Y.a = {}; Y.stage = 'vote';
        if (Y.k >= r.o.length) {
          X.phase = 'reveal';
          const sid = h.uid();
          X.savedId = sid;
          st.tierlists = [...(st.tierlists || []), { id: sid, q: r.q, o: r.o, placed: Y.placed, first: Y.first, at: Date.now() }].slice(-50);
        }
      };
      if (Y.stage === 'vote' && both(Y.v)) {
        if (Y.v.p1 === Y.v.p2) finish(Y.v.p1, true);
        else { Y.stage = 'agree'; Y.a = {}; }
      } else if (Y.stage === 'agree' && both(Y.a) && Y.a.p1 === Y.a.p2) finish(Y.a.p1, false);
    });
  }
}
function waitingFor(o, text) {
  const { esc, name, avatar } = h;
  return `<div class="waiting live-wait">
    <div class="think">${avatar(o, 'lg')}<span class="dots-t"><i></i><i></i><i></i></span></div>
    <p><b>${esc(name(o))}</b> ${text}</p>
    ${h.store.MODE === 'local' ? `<button class="btn line" data-action="switch-to" data-p="${o}">Passer le téléphone à ${esc(name(o))}</button>` : ''}
  </div>`;
}
function specialAnswer(L, r, i, mine, theirs) {
  const { esc, name, color, me, other } = h;
  const o = other(me());
  const elapsed = Math.max(0, (Date.now() - (L.roundAt || Date.now())) / 1000);
  const total = r.type === 'avocat' ? ARG_TIME : r.type === 'tier' ? TIER_TIME : ANSWER_TIME;
  const timer = `<div class="timer"><span style="animation-duration:${total}s;animation-delay:-${Math.min(elapsed, total)}s"></span></div>`;
  if (r.type === 'tier') return tierPlay(L, r, i);
  if (complete(mine, r)) return waitingFor(o, complete(theirs, r) ? 'a fini' : r.type === 'avocat' ? 'prépare sa plaidoirie…' : 'fait son classement…');
  if (r.type === 'tier') return tierPlay(L, r, i);
  if (r.type === 'avocat') {
    const myside = r.o[r.roles[me()]];
    const theirside = r.o[r.roles[o]];
    return `${timer}
      <div class="roles">
        <div class="role mine" style="--c:${color(me())}"><span class="hint">Tu dois défendre</span><b>${esc(myside)}</b></div>
        <div class="role" style="--c:${color(o)}"><span class="hint">${esc(name(o))} défend</span><b>${esc(theirside)}</b></div>
      </div>
      <p class="hint">Même si tu penses le contraire ! Écris ton meilleur argument, sois drôle ou de mauvaise foi.</p>
      <form class="write" data-action="live-arg" data-i="${i}">
        <textarea name="arg" rows="3" maxlength="160" required placeholder="Mon argument imparable…"></textarea>
        <button class="btn primary" type="submit">Plaider</button>
      </form>`;
  }
  // classement
  if (rankDraft.key !== `${L.id}-${i}`) rankDraft = { key: `${L.id}-${i}`, arr: [] };
  const arr = rankDraft.arr;
  return `${timer}
    <p class="kicker">Touche les éléments dans l’ordre, du plus au moins important pour toi</p>
    <div class="options rank-opts">${r.o.map((x, k) => {
      const pos = arr.indexOf(k);
      return `<button class="opt rank ${pos >= 0 ? 'chosen' : ''}" data-action="live-rank" data-i="${i}" data-k="${k}"><span class="rk">${pos >= 0 ? pos + 1 : ''}</span>${esc(x)}</button>`;
    }).join('')}</div>
    ${arr.length ? '<button class="link" data-action="live-rank-reset">Recommencer</button>' : ''}
    <button class="btn primary" data-action="live-rank-ok" data-i="${i}" ${arr.length === r.o.length ? '' : 'disabled'}>Valider mon classement</button>`;
}
function specialReveal(L, r, i) {
  const { esc, name, color, heart } = h;
  const a = ansOf(L, i, 'p1');
  const b = ansOf(L, i, 'p2');
  const { pts } = roundPoints(L, i);
  const next = `<button class="btn primary" data-action="live-next" data-i="${i}">${L.kind === 'tier' ? 'Terminer' : i + 1 < L.rounds.length ? 'Manche suivante' : 'Voir le résultat'}</button>`;
  if (r.type === 'avocat') {
    const v = L.votes?.[i] || {};
    const plea = (p, x) => `<article class="plea" style="--c:${color(p)}"><span class="hint">${esc(name(p))} défend <b>${esc(r.o[r.roles[p]])}</b></span><p>« ${esc(x.arg)} »</p></article>`;
    const rate = (voter) => {
      const target = h.other(voter);
      if (Number.isInteger(v[voter])) return `<p class="hint center">${esc(name(voter))} donne ${v[voter]} ${heart('mini')} à ${esc(name(target))}</p>`;
      return `<div class="rate"><span class="hint">${h.store.MODE === 'local' ? `${esc(name(voter))}, note` : 'Note'} l’argument de ${esc(name(target))} :</span>
        <div class="rate-btns">${[0, 1, 2, 3].map((n) => `<button class="rate-b" data-action="live-rate" data-i="${i}" data-p="${voter}" data-n="${n}">${n ? heart().repeat(n) : 'Bof'}</button>`).join('')}</div></div>`;
    };
    const done = Number.isInteger(v.p1) && Number.isInteger(v.p2);
    return `<div class="pleas">${plea('p1', a)}${plea('p2', b)}</div>
      <div class="debate">
        ${h.store.MODE === 'local' ? rate('p1') + rate('p2') : rate(h.me()) + (Number.isInteger(v[h.other(h.me())]) ? `<p class="hint center">${esc(name(h.other(h.me())))} t’a donné ${v[h.other(h.me())]} ${heart('mini')}</p>` : `<p class="hint center">${esc(name(h.other(h.me())))} note ton argument…</p>`)}
        ${done ? `<p class="verdict center">${pts.p1 === pts.p2 ? 'Égalité au tribunal !' : `${esc(name(pts.p1 > pts.p2 ? 'p1' : 'p2'))} remporte la plaidoirie !`}</p>` : ''}
      </div>
      ${done ? next : ''}`;
  }
  if (r.type === 'tier') {
    const firsts = (tlOf(L, i).first || []).filter(Boolean).length;
    return tierBoard(L, r, i, { final: true }) + `<p class="verdict center">${firsts} élément${firsts > 1 ? 's' : ''} placé${firsts > 1 ? 's' : ''} d’accord du premier coup</p><p class="hint center">${h.heart('mini')} Votre tier list est enregistrée dans « Vos tier lists ».</p>${L.kind === 'tier' ? '' : `<p class="hint center">Cette manche : +${pts.p1} chacun</p>`}` + next;
  }
  // classement
  const { sameSpots, gap, posA, posB } = rankCompare(r, a, b);
  const col = (p, x) => `<ol class="rank-col" style="--c:${color(p)}"><li class="rc-h">${esc(name(p))}</li>${x.r.map((k, pos) => `<li class="${posA[k] === posB[k] ? 'same' : ''}"><span class="rk">${pos + 1}</span>${esc(r.o[k])}</li>`).join('')}</ol>`;
  return `<div class="ranks">${col('p1', a)}${col('p2', b)}</div>
    <p class="verdict center">${sameSpots === r.o.length ? `${heart()} Classement identique !` : `${sameSpots} élément${sameSpots > 1 ? 's' : ''} à la même place`}</p>
    ${gap ? `<p class="talk">Le plus gros écart : « ${esc(r.o[gap.x])} », ${posA[gap.x] + 1}<sup>e</sup> pour ${esc(name('p1'))} et ${posB[gap.x] + 1}<sup>e</sup> pour ${esc(name('p2'))}. Expliquez-vous !</p>` : ''}
    <p class="hint center">Cette manche : +${pts.p1} chacun</p>
    ${next}`;
}

function doneScreen(L) {
  const { esc, name, color, heart, avatar } = h;
  const t = totals(L);
  const win = t.p1 === t.p2 ? null : t.p1 > t.p2 ? 'p1' : 'p2';
  const lose = win ? h.other(win) : null;
  h.shell(`
    <div class="result live-end">
      <p class="kicker">Fin de la soirée</p>
      <div class="duo-score">
        ${['p1', 'p2'].map((p) => `<div class="side ${win === p ? 'lead' : ''}" style="--c:${color(p)}"><span class="crown">${heart()}</span><span class="big">${t[p]}</span><span class="who-name">${esc(name(p))}</span></div>`).join('<span class="vs">à</span>')}
      </div>
      <p class="verdict">${win ? `${esc(name(win))} remporte la soirée !` : 'Égalité parfaite, vous êtes faits pour vous.'}</p>
    </div>
    <ul class="facts">
      <li><span class="f-n">${t.bets.p1}</span><span>paris réussis pour ${esc(name('p1'))}</span></li>
      <li><span class="f-n">${t.bets.p2}</span><span>paris réussis pour ${esc(name('p2'))}</span></li>
      <li><span class="f-n">${t.same}</span><span>fois où vous avez répondu pareil</span></li>
      <li><span class="f-n">${t.debates.p1}–${t.debates.p2}</span><span>cœurs et votes gagnés en débat (${esc(name('p1'))}–${esc(name('p2'))})</span></li>
    </ul>
    ${L.gage ? `<div class="gage-card">
      <p class="kicker">${lose ? `Le gage de ${esc(name(lose))}` : 'Le gage, pour vous deux'}</p>
      <p class="gage">${esc(L.gage)}</p>
      ${lose ? `<div class="gage-who">${avatar(lose)}</div>` : ''}
    </div>` : ''}
    <div class="stack">
      <button class="btn primary" data-action="live-again">Rejouer une soirée</button>
      <button class="btn line" data-action="live-close">Terminer</button>
    </div>`, { cls: 'play' });
  if (!counted.has(`end-${L.id}`)) { counted.add(`end-${L.id}`); setTimeout(() => h.burst(window.innerWidth / 2, 220, 40), 300); }
}
const counted = new Set();

function reactBar() {
  if (h.store.MODE === 'local') return '';
  return `<div class="reacts" aria-label="Envoyer une réaction">${REACTIONS.map((e) => `<button class="react" data-action="live-react" data-e="${e}">${e}</button>`).join('')}</div>`;
}

// ---------- Mise à jour partagée ----------
function initTier(L, i) {
  if (L.rounds[i]?.type !== 'tier') return;
  L.tl ||= {};
  L.tl[i] ||= { k: 0, stage: 'vote', v: {}, a: {}, placed: L.rounds[i].o.map(() => -1), first: L.rounds[i].o.map(() => false) };
}
const live = (st) => st.live;
function mut(fn) { h.update((st) => { if (st.live) fn(st.live, st); }); }

export const liveActions = {
  'soiree-new'() { wantSoiree = true; location.hash = 'soiree'; h.render(); },
  'live-start'() {
    wantSoiree = false;
    const L = { id: h.uid(), by: h.me(), startedAt: Date.now(), status: 'lobby', joined: { [h.me()]: Date.now() }, rounds: buildRounds(), i: 0, phase: 'intro', ans: {}, votes: {} };
    if (h.store.MODE === 'local') { L.status = 'playing'; L.joined = { p1: 1, p2: 1 }; }
    h.update((st) => { st.live = L; });
    if (h.store.MODE !== 'local') h.sendNudge('live', '#soiree');
    location.hash = 'soiree';
  },
  'live-join'() { mut((L, st) => { L.joined ||= {}; L.joined[st.me] = Date.now(); L.status = 'playing'; L.phase = L.kind === 'tier' ? 'answer' : 'intro'; L.roundAt = Date.now(); initTier(L, 0); }); },
  'live-go'(el) { const i = Number(el.dataset.i); mut((L) => { if (L.i === i && L.phase === 'intro') { L.phase = 'answer'; L.roundAt = Date.now(); initTier(L, i); } }); },
  'live-self'(el) {
    const i = Number(el.dataset.i), k = Number(el.dataset.k);
    h.burst(h.tap.x, h.tap.y, 8);
    h.store.setField(['live', 'ans', String(i), h.me(), 's'], k);
  },
  'live-bet'(el) {
    const i = Number(el.dataset.i), k = Number(el.dataset.k);
    h.burst(h.tap.x, h.tap.y, 8);
    h.store.setField(['live', 'ans', String(i), h.me(), 'b'], k);
  },
  'live-debate'(el) { const i = Number(el.dataset.i); mut((L) => { if (L.i === i && L.phase === 'reveal') { L.phase = 'debate'; L.debateAt = Date.now(); } }); },
  'live-vote-now'(el) { const i = Number(el.dataset.i); mut((L) => { if (L.i === i && L.phase === 'debate') L.debateAt = Date.now() - DEBATE_TIME * 1000; }); },
  'live-vote'(el) {
    const i = Number(el.dataset.i);
    h.burst(h.tap.x, h.tap.y, 10);
    h.store.setField(['live', 'votes', String(i), el.dataset.p, ], el.dataset.w);
  },
  'live-next'(el) {
    const i = Number(el.dataset.i);
    const cur = h.getState().live;
    if (cur?.kind === 'tier') {
      const sid = cur.savedId;
      h.update((st) => { st.live = null; });
      location.hash = sid ? `tier-${sid}` : 'tier';
      return;
    }
    mut((L, st) => {
      if (L.i !== i) return;
      if (i + 1 >= L.rounds.length) {
        L.status = 'done';
        const gages = WHEEL_PRESETS.find((p) => p.id === 'gage')?.options || ['Un massage de 10 minutes'];
        L.gage = gages[Math.floor(Math.random() * gages.length)];
        const t = totals(L);
        st.soirees = [...(st.soirees || []).slice(-19), { at: Date.now(), p1: t.p1, p2: t.p2, gage: L.gage }];
        st.liveUsed = [...(st.liveUsed || []), ...L.rounds.map((r) => r.k)].slice(-400);
        return;
      }
      L.i = i + 1;
      L.phase = L.rounds[i + 1].act !== L.rounds[i].act ? 'intro' : 'answer';
      L.roundAt = Date.now();
      initTier(L, i + 1);
    });
  },
  'live-arg'(form) {
    const i = Number(form.dataset.i);
    const arg = (new FormData(form).get('arg') || '').trim();
    if (!arg) return;
    h.burst(window.innerWidth / 2, 300, 12);
    h.store.setField(['live', 'ans', String(i), h.me(), 'arg'], arg);
  },
  'live-rank'(el) {
    const k = Number(el.dataset.k);
    const at = rankDraft.arr.indexOf(k);
    if (at >= 0) rankDraft.arr = rankDraft.arr.slice(0, at);
    else rankDraft.arr.push(k);
    h.render();
  },
  'live-rank-reset'() { rankDraft.arr = []; h.render(); },
  'live-rank-ok'(el) {
    const i = Number(el.dataset.i);
    const arr = rankDraft.arr.slice();
    rankDraft.arr = [];
    h.burst(h.tap.x, h.tap.y, 12);
    h.store.setField(['live', 'ans', String(i), h.me(), 'r'], arr);
  },
  'live-tl'(el) {
    const i = Number(el.dataset.i);
    h.burst(h.tap.x, h.tap.y, 8);
    h.store.setField(['live', 'tl', String(i), el.dataset.f, el.dataset.p], Number(el.dataset.t));
  },
  'live-rate'(el) {
    const i = Number(el.dataset.i);
    h.burst(h.tap.x, h.tap.y, 10 + Number(el.dataset.n) * 6);
    h.store.setField(['live', 'votes', String(i), el.dataset.p], Number(el.dataset.n));
  },
  'live-react'(el) {
    const e = el.dataset.e;
    flyReaction(e, true);
    h.store.setField(['live', 'react'], { from: h.me(), e, at: Date.now() });
  },
  'live-quit'() { const k = h.getState().live?.kind; h.update((st) => { st.live = null; }); location.hash = k === 'tier' ? 'tier' : 'jouer'; },
  'tier-start'(el) {
    wantSoiree = false;
    const v = el.dataset.k;
    const used = new Set((h.getState().tierlists || []).map((t) => t.q));
    const pool = TIERLISTS.map((_, i) => i).filter((i) => !used.has(TIERLISTS[i].q));
    const i = v === 'rand' ? (pool.length ? pool[Math.floor(Math.random() * pool.length)] : Math.floor(Math.random() * TIERLISTS.length)) : Number(v);
    const r = { type: 'tier', q: TIERLISTS[i].q, o: TIERLISTS[i].o, act: 0, x: 1, k: `tier:${i}` };
    const L = { id: h.uid(), kind: 'tier', by: h.me(), startedAt: Date.now(), status: 'lobby', joined: { [h.me()]: Date.now() }, rounds: [r], i: 0, phase: 'answer', ans: {}, votes: {} };
    if (h.store.MODE === 'local') { L.status = 'playing'; L.joined = { p1: 1, p2: 1 }; initTier(L, 0); }
    h.update((st) => { st.live = L; });
    if (h.store.MODE !== 'local') h.sendNudge('tier', '#soiree');
    location.hash = 'soiree';
  },
  'tier-del'(el) {
    const id = el.dataset.id;
    h.update((st) => { st.tierlists = (st.tierlists || []).filter((t) => t.id !== id); });
    location.hash = 'tier';
    h.toast('Tier list supprimée');
  },
  'live-close'() { h.update((st) => { st.live = null; }); location.hash = 'jouer'; },
  'live-again'() { liveActions['live-start'](); },
};

// ---------- Ce qui se passe tout seul (chez les deux) ----------
let lastReact = 0;
function flyReaction(e, mine) {
  const el = document.createElement('span');
  el.className = 'fly-react';
  el.textContent = e;
  el.style.left = `${15 + Math.random() * 70}%`;
  if (mine) el.style.fontSize = '2.4rem';
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}
export function liveTick() {
  const L = h.getState().live;
  if (!L) return;
  // réaction reçue de l'autre
  const rx = L.react;
  if (rx && rx.from !== h.me() && rx.at > lastReact) {
    lastReact = rx.at;
    if (Date.now() - rx.at < 8000) for (let k = 0; k < 5; k++) setTimeout(() => flyReaction(rx.e, false), k * 120);
  }
  // les deux ont répondu et parié : on révèle
  tierTick(L);
  const cur = L.rounds?.[L.i];
  if (L.status === 'playing' && L.phase === 'answer' && complete(ansOf(L, L.i, 'p1'), cur) && complete(ansOf(L, L.i, 'p2'), cur)) {
    const i = L.i;
    mut((x) => { if (x.i === i && x.phase === 'answer') x.phase = 'reveal'; });
  }
}
// Pendant le débat, l'écran se met à jour chaque seconde
setInterval(() => {
  const L = h?.getState().live;
  if (!L || location.hash !== '#soiree') return;
  if (L.phase === 'debate' || L.phase === 'answer') {
    const clock = document.querySelector('.debate-clock span');
    if (clock && L.phase === 'debate') {
      const left = Math.max(0, DEBATE_TIME - (Date.now() - L.debateAt) / 1000);
      clock.textContent = Math.ceil(left);
      if (left <= 0) h.render();
    }
  }
}, 1000);

// Bannière d'accueil quand une soirée est en cours
export function liveBanner() {
  const L = h.getState().live;
  if (!L || L.status === 'done') return '';
  const { esc, name, heart, me } = h;
  if (L.kind === 'tier') {
    if (L.status === 'lobby' && L.by !== me()) return `<a href="#soiree" class="live-banner pulse">${heart()}<span><b>${esc(name(L.by))} te propose une tier list !</b><br>${esc(L.rounds[0].q)}, touche pour jouer</span></a>`;
    return `<a href="#soiree" class="live-banner">${heart()}<span><b>Tier list en cours</b><br>${esc(L.rounds[0].q)}, touche pour reprendre</span></a>`;
  }
  if (L.status === 'lobby' && L.by !== me()) {
    return `<a href="#soiree" class="live-banner pulse">${heart()}<span><b>${esc(name(L.by))} lance une Soirée à deux !</b><br>Touche pour rejoindre</span></a>`;
  }
  return `<a href="#soiree" class="live-banner">${heart()}<span><b>Soirée à deux en cours</b><br>Manche ${Math.min(L.i + 1, L.rounds.length)} sur ${L.rounds.length}, touche pour reprendre</span></a>`;
}


// ---------- Page « Tier lists » : en lancer une, revoir celles enregistrées ----------
export function tierHubView(id = '') {
  const { esc } = h;
  const saved = (h.getState().tierlists || []).slice().reverse();
  if (id) {
    const t = saved.find((x) => x.id === id);
    if (!t) { location.hash = 'tier'; return; }
    const fake = { tl: { 0: { placed: t.placed, first: t.first, k: t.o.length } } };
    return h.shell(`
      <p class="kicker">${new Date(t.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <h1 class="title">${esc(t.q)}</h1>
      ${tierBoard(fake, { o: t.o }, 0, { final: true })}
      <p class="hint center">${h.heart('mini')} = placé d’accord du premier coup</p>
      <button class="link danger-link" data-action="tier-del" data-id="${t.id}">Supprimer cette tier list</button>`);
  }
  const L = h.getState().live;
  const usedQ = new Set(saved.map((t) => t.q));
  h.shell(`
    <h1 class="title">Tier list à deux</h1>
    <p class="lead">Un thème, dix éléments. Vous les placez ensemble de S à F, un par un. Quand vous n’êtes pas d’accord… il faut se mettre d’accord.</p>
    ${L && L.status !== 'done' ? liveBanner() : `
      <button class="btn primary" data-action="tier-start" data-k="rand">Un thème au hasard</button>
      <details class="themes"><summary>Choisir le thème</summary>
        <div class="chips suggest">${TIERLISTS.map((t, i) => `<button class="chip ${usedQ.has(t.q) ? 'done' : ''}" data-action="tier-start" data-k="${i}">${esc(t.q)}</button>`).join('')}</div>
      </details>`}
    ${saved.length ? `<h2 class="sub">Vos tier lists</h2>
      <div class="tl-saved">${saved.map((t) => {
        const top = t.o.filter((_, k) => t.placed[k] === 0).slice(0, 3);
        return `<a class="tls" href="#tier-${t.id}">
          <span class="tls-q">${esc(t.q)}</span>
          <span class="tls-top"><span class="tlabel tS">S</span>${top.length ? esc(top.join(', ')) : '<span class="hint">rien en S</span>'}</span>
          <span class="tls-date">${new Date(t.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '')}</span>
        </a>`;
      }).join('')}</div>` : ''}`);
}
