// « Soirée à deux » : une partie d'environ 20 minutes, jouée en même temps sur les deux téléphones.
// 4 actes, 13 manches. À chaque manche : sa réponse + un pari sur la réponse de l'autre,
// révélation immédiate, débat chronométré et vote en cas de désaccord, réactions en direct,
// et un gage pour le perdant à la fin.
import { WYR, WHO, WHEEL_PRESETS } from './data.js';
import { DAILY_CHOICE } from './questions/daily-choice.js';
import { POUR_CONTRE, SITUATIONS, CONNAITRE } from './questions/live.js';

let h;
export function initLiveViews(helpers) { h = helpers; }

export const ACTS = [
  { name: 'L’échauffement', desc: 'Des petits choix pour se mettre en jambes. Réponds, puis devine ce que l’autre a répondu.', types: ['wyr', 'choice', 'wyr'] },
  { name: 'Mieux se connaître', desc: 'Des questions plus profondes. Prenez le temps d’en parler après chaque réponse.', types: ['deep', 'deep', 'deep'] },
  { name: 'Qui de nous deux ?', desc: 'Désignez-vous l’un l’autre… et pariez sur le choix de l’autre.', types: ['who', 'who', 'who'] },
  { name: 'Le grand débat', desc: 'Prenez position. En cas de désaccord : 30 secondes pour convaincre, puis on vote.', types: ['pour', 'situation', 'pour'] },
  { name: 'La finale', desc: 'Une dernière question sur vous. Tous les points comptent double !', types: ['deep'], double: true },
];
const TYPE_LABEL = { wyr: 'Tu préfères', choice: 'Devine ma réponse', deep: 'Mieux se connaître', who: 'Qui de nous deux', pour: 'Pour ou contre ?', situation: 'Qui a raison ?' };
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
  const used = { wyr: new Set(), choice: new Set(), deep: new Set(), who: new Set(), pour: new Set(), situation: new Set() };
  // on évite les questions des soirées précédentes
  (h.getState().liveUsed || []).forEach((k) => { const [t, i] = k.split(':'); used[t]?.add(Number(i)); });
  const rounds = [];
  ACTS.forEach((act, a) => act.types.forEach((type) => {
    let r;
    if (type === 'wyr') { const i = pick(WYR, used.wyr); r = { q: 'Tu préfères…', o: WYR[i], k: `wyr:${i}` }; }
    if (type === 'choice') { const i = pick(DAILY_CHOICE, used.choice); r = { q: DAILY_CHOICE[i].q, o: DAILY_CHOICE[i].o, k: `choice:${i}` }; }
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
const complete = (a) => Number.isInteger(a.s) && Number.isInteger(a.b);

// Points d'une manche
function roundPoints(L, i) {
  const r = L.rounds[i];
  const a = ansOf(L, i, 'p1');
  const b = ansOf(L, i, 'p2');
  const pts = { p1: 0, p2: 0 };
  const why = [];
  if (!complete(a) || !complete(b)) return { pts, why };
  if (a.b === b.s) { pts.p1 += r.x; why.push(['p1', 'bet']); }
  if (b.b === a.s) { pts.p2 += r.x; why.push(['p2', 'bet']); }
  if (a.s === b.s) { pts.p1 += r.x; pts.p2 += r.x; why.push(['both', 'same']); }
  const v = L.votes?.[i] || {};
  ['p1', 'p2'].forEach((p) => { if (v[p]) pts[v[p]] += r.x; });
  return { pts, why };
}
function totals(L, upto = L.rounds.length) {
  const t = { p1: 0, p2: 0, bets: { p1: 0, p2: 0 }, same: 0, debates: { p1: 0, p2: 0 } };
  for (let i = 0; i < upto; i++) {
    const { pts, why } = roundPoints(L, i);
    t.p1 += pts.p1; t.p2 += pts.p2;
    why.forEach(([p, w]) => { if (w === 'bet') t.bets[p]++; if (w === 'same') t.same++; });
    const v = L.votes?.[i] || {};
    ['p1', 'p2'].forEach((p) => { if (v[p]) t.debates[v[p]]++; });
  }
  return t;
}

// ---------- Écrans ----------
export function liveView() {
  const L = h.getState().live;
  if (!L || L.status === 'over') return startScreen();
  if (L.status === 'lobby') return lobbyScreen(L);
  if (L.status === 'done') return doneScreen(L);
  if (L.phase === 'intro') return introScreen(L);
  return roundScreen(L);
}

function scoreBar(L) {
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
      <p class="gate-title">${iStarted ? `On attend ${esc(name(o))}…` : `${esc(name(L.by))} lance une Soirée à deux !`}</p>
      <p class="hint center">${iStarted ? 'La soirée commence dès que vous êtes là tous les deux.' : 'Environ 20 minutes de jeu ensemble. Prêt·e ?'}</p>
      ${iStarted
        ? `<button class="btn line" data-action="nudge" data-kind="live" data-href="#soiree">Prévenir ${esc(name(o))}</button>`
        : '<button class="btn primary" data-action="live-join">Rejoindre la soirée</button>'}
      <button class="link" data-action="live-quit">Annuler la soirée</button>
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

  if (L.phase === 'answer') {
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
    <p class="foot"><button class="link" data-action="live-quit">Arrêter la soirée</button></p>`, { cls: 'play' });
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
      <li><span class="f-n">${t.debates.p1}–${t.debates.p2}</span><span>votes gagnés en débat</span></li>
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
const live = (st) => st.live;
function mut(fn) { h.update((st) => { if (st.live) fn(st.live, st); }); }

export const liveActions = {
  'live-start'() {
    const L = { id: h.uid(), by: h.me(), startedAt: Date.now(), status: 'lobby', joined: { [h.me()]: Date.now() }, rounds: buildRounds(), i: 0, phase: 'intro', ans: {}, votes: {} };
    if (h.store.MODE === 'local') { L.status = 'playing'; L.joined = { p1: 1, p2: 1 }; }
    h.update((st) => { st.live = L; });
    if (h.store.MODE !== 'local') h.sendNudge('live', '#soiree');
    location.hash = 'soiree';
  },
  'live-join'() { mut((L, st) => { L.joined ||= {}; L.joined[st.me] = Date.now(); L.status = 'playing'; L.phase = 'intro'; }); },
  'live-go'(el) { const i = Number(el.dataset.i); mut((L) => { if (L.i === i && L.phase === 'intro') { L.phase = 'answer'; L.roundAt = Date.now(); } }); },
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
    });
  },
  'live-react'(el) {
    const e = el.dataset.e;
    flyReaction(e, true);
    h.store.setField(['live', 'react'], { from: h.me(), e, at: Date.now() });
  },
  'live-quit'() { h.update((st) => { st.live = null; }); location.hash = 'jouer'; },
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
  if (L.status === 'playing' && L.phase === 'answer' && complete(ansOf(L, L.i, 'p1')) && complete(ansOf(L, L.i, 'p2'))) {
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
  if (L.status === 'lobby' && L.by !== me()) {
    return `<a href="#soiree" class="live-banner pulse">${heart()}<span><b>${esc(name(L.by))} lance une Soirée à deux !</b><br>Touche pour rejoindre</span></a>`;
  }
  return `<a href="#soiree" class="live-banner">${heart()}<span><b>Soirée à deux en cours</b><br>Manche ${Math.min(L.i + 1, L.rounds.length)} sur ${L.rounds.length}, touche pour reprendre</span></a>`;
}
