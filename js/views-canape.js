// « Sur le canapé » : un seul téléphone posé entre vous, l'app anime, vous répondez à voix haute.
// Et le « Portrait de nous » : tout ce que vos parties ont appris sur vous deux.
import { WYR, KNOW, WHO } from './data.js';
import { POUR_CONTRE, SITUATIONS, CONNAITRE } from './questions/live.js';

let h;
export function initCanapeViews(helpers) { h = helpers; }

const DEBATE_S = 30;
// Déroulé d'une partie : 12 cartes, une dizaine de minutes
const PLAN = ['who', 'wyr', 'deb', 'know', 'who', 'sit', 'deep', 'who', 'wyr', 'deb', 'know', 'deep'];
const POOLS = { who: WHO, wyr: WYR, sit: SITUATIONS, deb: POUR_CONTRE, know: KNOW, deep: CONNAITRE };
const LABELS = { who: 'Qui de nous deux', wyr: 'Tu préfères', sit: 'Chez nous, c’est…', deb: 'Le débat', know: 'Devine', deep: 'Pour se connaître' };

let game = null; // partie en cours (dans ce téléphone seulement)
let debTimer = null;

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const lc = (t) => String(t).charAt(0).toLowerCase() + String(t).slice(1);
const strip = (q) => String(q).replace(/\s*\?\s*$/, '');

function buildCards() {
  const used = {};
  (h.getState().canape || []).forEach((g) => g.res.forEach((r) => { (used[r.t] ||= new Set()).add(r.q); }));
  const taken = {};
  const pick = (t) => {
    const n = POOLS[t].length;
    const fresh = shuffle([...Array(n).keys()]).filter((i) => !(taken[t] ||= new Set()).has(i));
    const best = fresh.find((i) => !used[t]?.has(i)) ?? fresh[0];
    taken[t].add(best);
    return best;
  };
  const people = shuffle(['p1', 'p2']);
  let k = 0;
  return PLAN.map((t) => {
    const c = { t, q: pick(t) };
    if (t === 'deb' || t === 'know') c.s = people[k++ % 2]; // à tour de rôle
    return c;
  });
}

function cardBody(c) {
  const { esc, name, avatar, color, other } = h;
  const opts = (a, b) => `<div class="cn-opts"><p><span class="cn-n">1</span>${esc(a)}</p><p><span class="cn-n">2</span>${esc(b)}</p></div>`;
  if (c.t === 'who') return { kicker: 'Qui de nous deux…', q: WHO[c.q], ins: 'Au signal, pointez du doigt la bonne personne, en même temps.' };
  if (c.t === 'wyr') { const [a, b] = WYR[c.q]; return { kicker: 'Tu préfères…', q: '', extra: opts(a, b), ins: 'Au signal, montrez 1 ou 2 doigts.' }; }
  if (c.t === 'sit') { const x = SITUATIONS[c.q]; return { kicker: 'Chez nous, c’est…', q: x.q, extra: opts(x.a, x.b), ins: 'Au signal, montrez 1 ou 2 doigts.' }; }
  if (c.t === 'know') {
    const x = KNOW[c.q];
    return { kicker: `${name(other(c.s))} devine ${name(c.s)}`, q: x.q,
      extra: `<div class="cn-opts">${x.o.map((o, i) => `<p><span class="cn-n">${i + 1}</span>${esc(o)}</p>`).join('')}</div>`,
      ins: `${esc(name(c.s))} choisit sa réponse dans sa tête. ${esc(name(other(c.s)))} devine à voix haute, puis ${esc(name(c.s))} dit la vraie.` };
  }
  if (c.t === 'deb') return { kicker: 'Le débat', q: POUR_CONTRE[c.q], ins: `${avatar(c.s, 'xs')} <b style="color:${color(c.s)}">${esc(name(c.s))}</b> défend « pour », ${avatar(other(c.s), 'xs')} <b style="color:${color(other(c.s))}">${esc(name(other(c.s)))}</b> défend « contre ». ${DEBATE_S} secondes chacun, même si vous pensez le contraire.` };
  const x = CONNAITRE[c.q];
  return { kicker: 'Pour se connaître', q: x.q, ins: 'Chacun répond à voix haute, sans regarder les idées. Prenez le temps.', extra: `<p class="hint center">Des idées : ${x.o.map(esc).join(', ')}.</p>` };
}

export function canapeView() {
  const { esc, name, avatar, heart, shell, other } = h;
  if (!game) {
    const n = (h.getState().canape || []).length;
    return shell(`
      <section class="banner t-canape">
        <svg class="banner-ic" viewBox="0 0 48 48" aria-hidden="true">${CANAPE_ICON}</svg>
        <h1 class="banner-t">Sur le canapé</h1>
        <p class="banner-r">Un seul téléphone posé entre vous. L’app pose les questions, vous répondez à voix haute, en vous regardant. Une dizaine de minutes.</p>
      </section>
      <ul class="cn-how">
        <li>${heart('mini')} Rien à écrire : vous pointez, vous levez les doigts, vous débattez.</li>
        <li>${heart('mini')} Un seul tap après chaque question pour garder le score.</li>
        <li>${heart('mini')} Ce que vous découvrez rejoint votre portrait, dans l’onglet Nous.</li>
      </ul>
      <button class="cta-game gold" data-action="cn-start">
        <span class="cta-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></span>
        <span class="cta-txt"><b>C’est parti</b><span>${n ? `${n} partie${n > 1 ? 's' : ''} déjà jouée${n > 1 ? 's' : ''}` : '12 cartes'}</span></span>
      </button>`, { cls: 'play canape' });
  }
  if (game.i >= game.cards.length) return endView();
  const c = game.cards[game.i];
  const b = cardBody(c);
  const steps = `<div class="cn-prog" aria-label="Carte ${game.i + 1} sur ${game.cards.length}"><span style="width:${(game.i / game.cards.length) * 100}%"></span></div>`;
  const head = `${steps}<p class="cn-type">Carte ${game.i + 1} sur ${game.cards.length}</p><p class="kicker">${esc(b.kicker)}</p>${b.q ? `<h1 class="question">${esc(b.q)}</h1>` : ''}${b.extra || ''}`;
  let foot;
  if (game.phase === 'ask') {
    foot = `<p class="cn-ins">${b.ins}</p>`;
    if (c.t === 'deep') foot += `<button class="btn primary" data-action="cn-res" data-r="ok">Carte suivante</button>`;
    else if (c.t === 'deb') foot += `<button class="btn primary" data-action="cn-deb">Lancer le chrono</button>`;
    else if (c.t === 'know') foot += `<button class="btn primary" data-action="cn-go">C’est dit</button>`;
    else foot += `<button class="btn primary" data-action="cn-go">3, 2, 1…</button>`;
  } else if (game.phase === 'deb1' || game.phase === 'deb2') {
    const p = game.phase === 'deb1' ? c.s : other(c.s);
    const left = Math.max(0, DEBATE_S * 1000 - (Date.now() - game.t0));
    foot = `<div class="cn-timer" style="--c:${h.color(p)}">
        <p>${avatar(p, 'sm')} <b>${esc(name(p))}</b> défend « ${game.phase === 'deb1' ? 'pour' : 'contre'} »</p>
        <span class="cn-bar"><span style="animation-duration:${DEBATE_S}s;animation-delay:-${(DEBATE_S * 1000 - left) / 1000}s"></span></span>
      </div>
      <button class="btn line" data-action="cn-skip">${game.phase === 'deb1' ? `Au tour de ${esc(name(other(c.s)))}` : 'Terminer le débat'}</button>`;
  } else {
    const face = (p, r, label) => `<button class="face" style="--c:${h.color(p)}" data-action="cn-res" data-r="${r}">${avatar(p, 'lg')}<span class="nm">${esc(label)}</span></button>`;
    if (c.t === 'who') {
      foot = `<p class="cn-ask">Vous avez désigné…</p><div class="faces">${face('p1', 'p1', name('p1'))}${face('p2', 'p2', name('p2'))}</div>
        <button class="btn line" data-action="cn-res" data-r="no">Pas la même personne</button>`;
    } else if (c.t === 'wyr' || c.t === 'sit') {
      foot = `<p class="cn-ask">Résultat ?</p><div class="cn-pair">
          <button class="btn primary" data-action="cn-res" data-r="0">Tous les deux 1</button>
          <button class="btn primary" data-action="cn-res" data-r="1">Tous les deux 2</button>
        </div>
        <button class="btn line" data-action="cn-res" data-r="no">Pas pareil</button>`;
    } else if (c.t === 'know') {
      foot = `<p class="cn-ask">${esc(name(other(c.s)))} a trouvé ?</p><div class="cn-pair">
          <button class="btn primary" data-action="cn-res" data-r="yes">Trouvé</button>
          <button class="btn line" data-action="cn-res" data-r="no">Raté</button>
        </div>`;
    } else {
      foot = `<p class="cn-ask">Le plus convaincant ?</p><div class="faces">${face('p1', 'p1', name('p1'))}${face('p2', 'p2', name('p2'))}</div>
        <button class="btn line" data-action="cn-res" data-r="eq">Égalité</button>`;
    }
  }
  shell(`<div class="cn-card" data-key="${game.i}-${game.phase}">${head}${foot}</div>
    <p class="foot"><button class="link" data-action="cn-quit">Arrêter la partie</button></p>`, { cls: 'play canape' });
}

// Bilan de la partie sur le canapé
function endView() {
  const { esc, name, avatar, heart, color, shell } = h;
  const res = game.res;
  const sameable = res.filter((r) => ['who', 'wyr', 'sit'].includes(r.t));
  const same = sameable.filter((r) => r.r !== 'no').length;
  const wins = { p1: 0, p2: 0 };
  res.filter((r) => r.t === 'deb' && (r.r === 'p1' || r.r === 'p2')).forEach((r) => { wins[r.r]++; });
  const found = res.filter((r) => r.t === 'know' && r.r === 'yes').length;
  const learned = res.map(lineOf).filter(Boolean);
  const msg = same >= sameable.length * .75 ? 'Sur la même longueur d’onde.' : same >= sameable.length * .4 ? 'D’accord sur l’essentiel.' : 'Deux caractères, une belle soirée.';
  shell(`
    <section class="sum">
      <p class="kicker">Fin de la partie</p>
      <div class="sum-score"><b>${same}</b><span>sur ${sameable.length}<br>en phase</span></div>
      <p class="verdict">${msg}</p>
      <div class="sum-stats">
        ${['p1', 'p2'].map((p) => `<div class="ss" style="--c:${color(p)}">${avatar(p, 'sm')}<span><b>${wins[p]}</b> débat${wins[p] > 1 ? 's' : ''} gagné${wins[p] > 1 ? 's' : ''}</span></div>`).join('')}
      </div>
      <p class="hint">${found} devinette${found > 1 ? 's' : ''} trouvée${found > 1 ? 's' : ''} sur ${res.filter((r) => r.t === 'know').length}</p>
    </section>
    ${learned.length ? `<h2 class="sub">Ce soir, vous avez appris</h2><div class="rcs">${learned.map((l) => `<div class="rc agree"><p class="rc-both">${l.p ? avatar(l.p, 'xs') : heart('mini')}<span>${l.html}</span></p></div>`).join('')}</div>
      <p class="hint center">C’est ajouté à votre portrait, dans l’onglet Nous.</p>` : ''}
    <div class="stack">
      <button class="btn primary" data-action="cn-start">Rejouer</button>
      <a class="btn line" href="#jouer">Quitter</a>
    </div>`, { cls: 'canape' });
}

// Une phrase de portrait à partir d'un résultat (null si rien appris)
function lineOf(r) {
  const { esc, name, color } = h;
  const who = (p) => `<b style="color:${color(p)}">${esc(name(p))}</b>`;
  if (r.t === 'who' && (r.r === 'p1' || r.r === 'p2')) return { p: r.r, html: `${who(r.r)} ${esc(strip(WHO[r.q]))}` };
  if (r.t === 'wyr' && r.r !== 'no') { const [a, b] = WYR[r.q]; const k = Number(r.r); return { html: `Vous deux : ${esc(lc([a, b][k]))}, plutôt que ${esc(lc([a, b][1 - k]))}` }; }
  if (r.t === 'sit' && r.r !== 'no') { const x = SITUATIONS[r.q]; return { html: `${esc(strip(x.q).replace(/\s*:\s*$/, ''))} : ${esc(lc(Number(r.r) ? x.b : x.a))}` }; }
  return null;
}

let finishing = false;
export const canapeActions = {
  'cn-start'() { clearTimeout(debTimer); game = { id: Date.now().toString(36), cards: buildCards(), i: 0, phase: 'ask', res: [] }; finishing = false; h.render(); },
  'cn-go'() {
    const c = game.cards[game.i];
    if (c.t === 'know') { game.phase = 'answer'; h.render(); return; }
    h.countdown(() => { game.phase = 'answer'; h.render(); });
  },
  'cn-deb'() { startDeb('deb1'); },
  'cn-skip'() { nextDeb(); },
  'cn-res'(el) {
    const c = game.cards[game.i];
    if (el.dataset.r !== 'no' && el.dataset.r !== 'eq' && c.t !== 'deep') h.burst(h.tap.x, h.tap.y, 14);
    game.res.push({ t: c.t, q: c.q, ...(c.s ? { s: c.s } : {}), r: el.dataset.r });
    game.i++;
    game.phase = 'ask';
    if (game.i >= game.cards.length && !finishing) {
      finishing = true;
      const rec = { id: game.id, at: Date.now(), res: game.res };
      h.update((st) => { st.canape = [...(st.canape || []), rec].slice(-60); });
    }
    h.render();
  },
  'cn-quit'() {
    h.confirmBox('Arrêter la partie ?<br><span class="hint">Les cartes déjà jouées comptent quand même.</span>', 'Arrêter', () => {
      clearTimeout(debTimer);
      if (game?.res.length) {
        const rec = { id: game.id, at: Date.now(), res: game.res };
        h.update((st) => { st.canape = [...(st.canape || []), rec].slice(-60); });
      }
      game = null;
      location.hash = 'jouer';
    });
  },
};
function startDeb(phase) {
  game.phase = phase;
  game.t0 = Date.now();
  clearTimeout(debTimer);
  debTimer = setTimeout(nextDeb, DEBATE_S * 1000);
  try { navigator.vibrate?.(40); } catch { /* rien */ }
  h.render();
}
function nextDeb() {
  clearTimeout(debTimer);
  if (!game) return;
  if (game.phase === 'deb1') return startDeb('deb2');
  if (game.phase === 'deb2') { game.phase = 'answer'; try { navigator.vibrate?.([40, 60, 40]); } catch { /* rien */ } h.render(); }
}

export const CANAPE_ICON = '<path d="M8 22v-6a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v6"/><path d="M5 24a3 3 0 0 1 6 0v4h26v-4a3 3 0 0 1 6 0v10H5z" stroke-linejoin="round"/><path d="M9 34v4M39 34v4" stroke-linecap="round"/><path d="M24 20.5s-3.5-2.2-4.6-4.1c-.7-1.2-.2-3 1.4-3.5 1.1-.4 2.3.1 2.9 1l.3.4.3-.4c.6-.9 1.8-1.4 2.9-1 1.6.5 2.1 2.3 1.4 3.5-1.1 1.9-4.6 4.1-4.6 4.1z" class="f2"/>';

// ---------- Portrait de nous ----------
export const LEVELS = [[0, 'Premiers regards'], [15, 'Complices'], [40, 'Inséparables'], [80, 'Âmes sœurs'], [150, 'Télépathes'], [250, 'Légende à deux']];

export function portrait() {
  const { getState, isDone, other } = h;
  const st = getState();
  const people = { p1: { who: [], ans: [], pref: [] }, p2: { who: [], ans: [], pref: [] } };
  const both = [];
  let pts = 0;
  const add = (arr, at, html, key) => { if (!arr.some((x) => x.key === key)) arr.push({ at, html, key }); };
  (st.sessions || []).filter(isDone).forEach((s) => {
    const at = s.createdAt || 0;
    if (s.game === 'who') s.items.forEach((q, i) => {
      const a = s.answers.p1[i];
      if (a === s.answers.p2[i]) { pts++; add(people[a].who, at, strip(WHO[q]), `w${q}`); }
    });
    if (s.game === 'wyr') s.items.forEach((q, i) => {
      const a = s.answers.p1[i], b = s.answers.p2[i];
      const pair = WYR[q];
      if (a === b) { pts++; add(both, at, `${pair[a]}, plutôt que ${lc(pair[1 - a])}`, `y${q}`); }
      else { add(people.p1.pref, at, `${pair[a]}, plutôt que ${lc(pair[b])}`, `y${q}`); add(people.p2.pref, at, `${pair[b]}, plutôt que ${lc(pair[a])}`, `y${q}`); }
    });
    if (s.game === 'know') s.items.forEach((q, i) => {
      const k = KNOW[q];
      if (s.answers.guess[i] === s.answers.subject[i]) pts++;
      add(people[s.subject].ans, at, `${k.q} <b>${k.o[s.answers.subject[i]]}</b>`, `k${q}`);
    });
  });
  (st.canape || []).forEach((g) => g.res.forEach((r) => {
    if ((r.t === 'who' || r.t === 'wyr' || r.t === 'sit') && r.r !== 'no') pts++;
    if (r.t === 'know' && r.r === 'yes') pts++;
    if (r.t === 'who' && (r.r === 'p1' || r.r === 'p2')) add(people[r.r].who, g.at, strip(WHO[r.q]), `w${r.q}`);
    if (r.t === 'wyr' && r.r !== 'no') { const p = WYR[r.q]; const k = Number(r.r); add(both, g.at, `${p[k]}, plutôt que ${lc(p[1 - k])}`, `y${r.q}`); }
    if (r.t === 'sit' && r.r !== 'no') { const x = SITUATIONS[r.q]; add(both, g.at, `${strip(x.q).replace(/\s*:\s*$/, '')} : ${lc(Number(r.r) ? x.b : x.a)}`, `s${r.q}`); }
  }));
  Object.entries(st.daily || {}).forEach(([k, d]) => {
    if (!d.o || !d.answers?.p1 || !d.answers?.p2) return;
    const c1 = d.answers.p1?.c, c2 = d.answers.p2?.c;
    if (c1 == null || c2 == null) return;
    const at = new Date(k).getTime();
    if (c1 === c2) { pts++; add(both, at, `${d.text} <b>${d.o[c1]}</b>`, `d${k}`); }
    else { add(people.p1.ans, at, `${d.text} <b>${d.o[c1]}</b>`, `d${k}`); add(people.p2.ans, at, `${d.text} <b>${d.o[c2]}</b>`, `d${k}`); }
  });
  const sortL = (a) => a.sort((x, y) => y.at - x.at);
  ['p1', 'p2'].forEach((p) => Object.values(people[p]).forEach(sortL));
  sortL(both);
  let lvl = 0;
  LEVELS.forEach(([min], i) => { if (pts >= min) lvl = i; });
  const next = LEVELS[lvl + 1];
  return { pts, lvl, name: LEVELS[lvl][1], next, people, both, other };
}

// Bloc « Portrait de nous » pour l'onglet Nous
export function portraitBlock() {
  const { esc, name, avatar, color, heart } = h;
  const P = portrait();
  const pct = P.next ? Math.round(((P.pts - LEVELS[P.lvl][0]) / (P.next[0] - LEVELS[P.lvl][0])) * 100) : 100;
  // Les textes viennent de nos listes de questions (pas de saisie libre), seul <b> est utilisé
  const list = (arr, max = 4) => {
    if (!arr.length) return '';
    const li = (x) => `<li>${x.html.replace(/<(?!\/?b>)/g, '&lt;')}</li>`;
    return `<ul class="pt-list">${arr.slice(0, max).map(li).join('')}</ul>${arr.length > max ? `<details class="pt-more"><summary>Voir les ${arr.length - max} autres</summary><ul class="pt-list">${arr.slice(max).map(li).join('')}</ul></details>` : ''}`;
  };
  const person = (p) => {
    const x = P.people[p];
    if (!x.who.length && !x.ans.length && !x.pref.length) return '';
    return `<div class="pt-card" style="--c:${color(p)}">
      <div class="p-head">${avatar(p, 'lg')}<b>${esc(name(p))}</b></div>
      ${x.who.length ? `<p class="pt-h">Selon vous deux, c’est ${esc(name(p))} qui…</p>${list(x.who)}` : ''}
      ${x.ans.length ? `<p class="pt-h">Ses réponses</p>${list(x.ans, 3)}` : ''}
      ${x.pref.length ? `<p class="pt-h">Ses préférences</p>${list(x.pref, 3)}` : ''}
    </div>`;
  };
  const empty = !P.both.length && !['p1', 'p2'].some((p) => Object.values(P.people[p]).some((a) => a.length));
  return `<section>
    <h2 class="sub">Portrait de nous</h2>
    <div class="lvl">
      <span class="lvl-n">${heart()}<b>${P.lvl + 1}</b></span>
      <span class="lvl-t"><b>${esc(P.name)}</b><span class="lvl-bar"><span style="width:${pct}%"></span></span>
        <span class="hint">${P.next ? `${P.pts} points de complicité, encore ${P.next[0] - P.pts} pour devenir ${esc(P.next[1])}` : `${P.pts} points de complicité`}</span></span>
    </div>
    <p class="hint">Chaque fois que vous êtes d’accord ou que vous vous devinez, vous gagnez un point.</p>
    ${empty ? `<p class="empty">Jouez une partie et votre portrait commencera à se dessiner ici.</p><a class="btn line" href="#canape">Jouer sur le canapé</a>` : `
      ${P.both.length ? `<div class="pt-card both"><p class="pt-h">Vous deux, vous préférez…</p>${list(P.both)}</div>` : ''}
      ${person('p1')}${person('p2')}`}
  </section>`;
}
