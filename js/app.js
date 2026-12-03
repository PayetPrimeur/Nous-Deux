import * as store from './store.js';
import { DAILY, WYR, KNOW, WHO, WHEEL_PRESETS } from './data.js';
import { DAILY_CHOICE } from './questions/daily-choice.js';
import { startSky } from './sky.js';
import { initLiveViews, liveView, liveActions, liveTick, liveBanner, tierHubView } from './views-live.js';
import { initAgendaViews, agendaView, agendaActions, todayAgenda, homeAgenda } from './views-agenda.js';
import { GAME_ICONS } from './views-couple.js';
import { initCanapeViews, canapeView, canapeActions, portraitBlock } from './views-canape.js';
import { initCoupleViews, todayView, playView, nousView, souvenirsView, privacyView, nousActions, souvenirsActions } from './views-couple.js';

const { getState, update, subscribe, auth } = store;
const app = document.getElementById('app');
const WYR_LEN = 8;
const WHO_LEN = 10;
const KNOW_LEN = 6;
const PLAYER_COLORS = { p1: '#E8C88E', p2: '#FF8FA8' };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Petits outils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const other = (p) => (p === 'p1' ? 'p2' : 'p1');
const me = () => getState().me;
const name = (p) => getState().players?.[p]?.name || (p === 'p1' ? 'Toi' : 'Ta moitié');
const color = (p) => PLAYER_COLORS[p];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const HEART_PATH = 'M12 21s-6.7-4.3-9.3-8.1C.9 10.3 1.6 6.4 4.9 5.2c2.3-.8 4.6.2 5.9 2.1l1.2 1.6 1.2-1.6c1.3-1.9 3.6-2.9 5.9-2.1 3.3 1.2 4 5.1 2.2 7.7C18.7 16.7 12 21 12 21z';
const heart = (cls = '') => `<svg class="hrt ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}"/></svg>`;

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayIndex(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function formatDate(key, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  const [y, m, d] = key.split('-').map(Number);
  const s = new Date(y, m - 1, d).toLocaleDateString('fr-FR', opts);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function shuffle(arr, rand = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
// Tire n questions en privilégiant celles qu'on n'a jamais (ou le moins) vues
function pickFresh(game, len, n) {
  const used = new Array(len).fill(0);
  getState().sessions.filter((s) => s.game === game).forEach((s) => s.items.forEach((i) => { if (i < len) used[i]++; }));
  return shuffle([...Array(len).keys()]).sort((a, b) => used[a] - used[b]).slice(0, n);
}
// Ordre des questions du jour : mélangé une fois pour toutes (toujours le même ordre sur les deux téléphones)
// Questions du jour : 2 jours sur 3 à choix, 1 jour sur 3 en réponse libre.
// L'ordre est mélangé une fois pour toutes (le même sur les deux téléphones).
function seededOrder(n, seed) {
  const rand = () => { // mulberry32
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return shuffle([...Array(n).keys()], rand);
}
let orders = null;
function dailyQuestion(key) {
  if (!orders) orders = { open: seededOrder(DAILY.length, 1312), choice: seededOrder(DAILY_CHOICE.length, 2024) };
  const n = dayIndex(key);
  if (n % 3 === 2) return { text: DAILY[orders.open[Math.floor(n / 3) % DAILY.length]] };
  const c = DAILY_CHOICE[orders.choice[(n - Math.floor((n + 1) / 3)) % DAILY_CHOICE.length]];
  return { text: c.q, o: c.o };
}
// Question d'un jour : celle enregistrée à la première réponse, sinon celle du calendrier
const dailyQ = (rec, key) => (rec?.text ? { text: rec.text, o: rec.o } : typeof rec?.q === 'number' ? { text: DAILY[rec.q] } : dailyQuestion(key));
const dailyText = (rec, key) => dailyQ(rec, key).text;
// Une réponse : texte libre (ancien format) ou { c: choix, note }
const answerChoice = (a) => (a && typeof a === 'object' ? a.c : null);
const answerNote = (a) => (typeof a === 'string' ? a : a?.note || '');

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2000);
  setTimeout(() => t.remove(), 2400);
}
const initial = (p) => esc(name(p).charAt(0).toUpperCase());
const avatar = (p, size = '') => `<span class="av ${size}" style="--c:${color(p)}">${initial(p)}</span>`;

// Explosion de petits cœurs à l'endroit du doigt
let tap = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
function burst(x = tap.x, y = tap.y, n = 16) {
  if (reduceMotion) return;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('span');
    el.className = 'burst';
    el.innerHTML = heart();
    const size = 8 + Math.random() * 14;
    el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;color:${Math.random() < .65 ? 'var(--rose)' : 'var(--gold)'}`;
    document.body.appendChild(el);
    const a = Math.random() * Math.PI * 2;
    const d = 40 + Math.random() * 110;
    el.animate([
      { transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 40}px)) scale(1) rotate(${(Math.random() - .5) * 70}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 600, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => el.remove();
  }
}
function burstOn(selector, n) {
  const el = document.querySelector(selector);
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, n);
}

// ---------- Logique des parties ----------
function sessionTurn(s) {
  const n = s.items.length;
  if (s.game === 'wyr' || s.game === 'who') {
    const missing = ['p1', 'p2'].filter((p) => (s.answers[p] || []).length < n);
    return missing.length ? missing : null;
  }
  if ((s.answers.subject || []).length < n) return [s.subject];
  if ((s.answers.guess || []).length < n) return [other(s.subject)];
  return null;
}
const isDone = (s) => sessionTurn(s) === null;
const isMyTurn = (s) => (sessionTurn(s) || []).includes(me());

function wyrScore(s) {
  const a = s.answers.p1, b = s.answers.p2;
  return Math.round((a.filter((v, i) => v === b[i]).length / s.items.length) * 100);
}
const knowScore = (s) => s.answers.guess.filter((v, i) => v === s.answers.subject[i]).length;

function whoAgree(s) {
  return s.answers.p1.filter((v, i) => v === s.answers.p2[i]).length;
}

function dailyDoneKeys() {
  const d = getState().daily;
  return Object.keys(d).filter((k) => d[k].answers?.p1 && d[k].answers?.p2).sort().reverse();
}
function dailyStreak() {
  const done = new Set(dailyDoneKeys());
  const cur = new Date();
  if (!done.has(dayKey(cur))) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  while (done.has(dayKey(cur))) { streak++; cur.setDate(cur.getDate() - 1); }
  return streak;
}
function computeScores() {
  const pts = { p1: 0, p2: 0 };
  const done = getState().sessions.filter(isDone);
  done.filter((s) => s.game === 'know').forEach((s) => { pts[other(s.subject)] += knowScore(s); });
  const wyr = done.filter((s) => s.game === 'wyr');
  const compat = wyr.length ? Math.round(wyr.reduce((t, s) => t + wyrScore(s), 0) / wyr.length) : null;
  const who = done.filter((s) => s.game === 'who');
  const agree = who.length ? Math.round(who.reduce((t, s) => t + whoAgree(s) / s.items.length, 0) / who.length * 100) : null;
  const sameDays = dailyDoneKeys().filter((k) => {
    const r = getState().daily[k];
    const c1 = answerChoice(r.answers.p1);
    return c1 !== null && c1 === answerChoice(r.answers.p2);
  }).length;
  return { sameDays, pts, compat, agree, whoCount: who.length, wyrCount: wyr.length, knowCount: done.filter((s) => s.game === 'know').length, days: dailyDoneKeys().length, streak: dailyStreak() };
}

// ---------- Mise en page ----------
const TAB_ICONS = {
  today: '<path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.6 6.6 0 0 0 9.7 9.7z"/>',
  play: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.3"/><circle cx="15.5" cy="15.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/>',
  nous: `<path d="${HEART_PATH}"/>`,
  agenda: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M12 13.2c-.9-1.1-2.7-.6-2.7.8 0 1.3 2.7 2.8 2.7 2.8s2.7-1.5 2.7-2.8c0-1.4-1.8-1.9-2.7-.8z" fill="currentColor" stroke="none"/>',
  souvenirs: '<path d="M8 3h8M9 3v3.2C6.8 7.3 6 9.2 6 11v7a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-7c0-1.8-.8-3.7-3-4.8V3"/><path d="M9.5 14.5h5"/>',
};
const TABS = [['today', '', 'Accueil'], ['play', 'jouer', 'Jouer'], ['nous', 'nous', 'Nous'], ['souvenirs', 'souvenirs', 'Souvenirs']];
const GAME_ROUTES = ['wyr', 'know', 'who', 'wheel', 'scores', 'soiree', 'tier', 'canape', 'go'];
function routeParts() {
  const hash = location.hash.replace(/^#/, '');
  return { route: hash.split('-')[0], id: hash.split('-').slice(1).join('-') };
}
function activeTab(route) {
  if (route === '' || route === 'daily' || route === 'agenda') return 'today';
  if (route === 'jouer' || GAME_ROUTES.includes(route)) return 'play';
  if (route === 'nous') return 'nous';
  if (route === 'souvenirs') return 'souvenirs';
  return null;
}
function parentHref(route, id) {
  if (route === 'agenda') return '#';
  if (id && ['wyr', 'who', 'know'].includes(route)) return '#jouer';
  if (id) return `#${route}`;
  if (GAME_ROUTES.includes(route)) return '#jouer';
  if (route === 'confidentialite') return '#reglages';
  return '#';
}
let currentRoute = null;
function shell(body, { back = true, cls = '' } = {}) {
  const route = location.hash || '#';
  const changed = route !== currentRoute;
  currentRoute = route;
  const { route: r, id } = routeParts();
  const tab = activeTab(r);
  const showTabs = !cls.includes('play');
  app.classList.toggle('with-tabs', showTabs);
  const kept = keepInputs();
  // Dans une partie en cours : possibilité de la supprimer
  const sx = ['wyr', 'who', 'know'].includes(r) && id && getState().sessions.find((x) => x.id === id);
  if (sx && sessionState(sx).key !== 'done') body += `<p class="foot"><button class="link danger-link" data-action="sess-del" data-id="${sx.id}">Supprimer cette partie</button></p>`;
  app.innerHTML = `
    <header class="bar">
      ${back ? `<a href="${parentHref(r, id)}" class="back" aria-label="Retour">‹ <span>Retour</span></a>` : `<span class="mark">${heart()}</span>`}
      <span class="bar-right">
        ${r !== 'reglages' ? `<a href="#reglages" class="gear" aria-label="Réglages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></a>` : ''}
        ${store.MODE === 'local'
          ? `<button class="who" data-action="switch" aria-label="Changer de joueur, c’est ${esc(name(me()))}">${avatar(me())}</button>`
          : `<span class="who">${avatar(me())}</span>`}
      </span>
    </header>
    ${!navigator.onLine && store.MODE !== 'local' ? '<p class="offline">Pas de connexion internet. Tes réponses partiront au retour du réseau.</p>' : ''}
    <main class="view ${cls} ${changed ? 'enter' : ''}">${body}</main>
    ${showTabs ? `<nav class="tabs-bar" aria-label="Navigation">${TABS.map(([k, href, label]) => `
      <a href="#${href}" class="tab-i ${tab === k ? 'on' : ''}" ${tab === k ? 'aria-current="page"' : ''}>
        <svg viewBox="0 0 24 24" aria-hidden="true">${TAB_ICONS[k]}</svg><span>${label}</span>
      </a>`).join('')}</nav>` : ''}
    ${auth.error ? `<p class="err-banner">${esc(auth.error)}</p>` : ''}`;
  restoreInputs(kept, changed);
  if (changed) window.scrollTo(0, 0);
}

// Quand l'autre agit (ou que sa présence se met à jour), l'écran se redessine :
// on garde ce qui était en train d'être tapé.
const inputKey = (el) => { const f = el.closest('form'); return `${f?.dataset.action || ''}|${f?.dataset.id || ''}|${el.name}`; };
function keepInputs() {
  const values = {};
  let focus = null;
  app.querySelectorAll('form [name]').forEach((el) => {
    if (el.type === 'file' || el.type === 'checkbox' || el.type === 'password') return;
    values[inputKey(el)] = el.value;
    if (el === document.activeElement) focus = { key: inputKey(el), s: el.selectionStart, e: el.selectionEnd };
  });
  return { values, focus };
}
function restoreInputs(kept, changed) {
  if (changed) return;
  app.querySelectorAll('form [name]').forEach((el) => {
    const k = inputKey(el);
    if (k in kept.values && el.type !== 'file' && el.type !== 'checkbox') el.value = kept.values[k];
    if (kept.focus?.key === k) { el.focus({ preventScroll: true }); try { el.setSelectionRange(kept.focus.s, kept.focus.e); } catch { /* type date… */ } }
  });
}

function passPhone(p) {
  if (store.MODE !== 'local') return '';
  return `<button class="btn line" data-action="switch-to" data-p="${p}">Passer le téléphone à ${esc(name(p))}</button>`;
}

// Relais : chacun joue quand il veut. Si l'autre a déjà répondu, on découvre sa réponse tout de suite.
const relay = (s) => s.v === 3;
let flash = null; // { id, i } : réponse de l'autre affichée juste après la mienne
let flashT = null;
function setFlash(id, i) {
  flash = { id, i };
  clearTimeout(flashT);
  flashT = setTimeout(() => { flash = null; render(); }, 3200);
}
function partnerAhead(id, role) {
  const s = getState().sessions.find((x) => x.id === id);
  if (!relay(s)) return;
  const mineArr = s.answers[role || me()] || [];
  const theirs = s.game === 'know' ? s.answers.subject : s.answers[other(me())] || [];
  if (theirs.length > mineArr.length) setFlash(id, mineArr.length);
}
function markSeen(s) {
  if (!relay(s) || !isDone(s) || s.seen?.[me()]) return;
  setTimeout(() => update((st) => {
    const x = st.sessions.find((y) => y.id === s.id);
    if (!x) return;
    x.seen ||= {};
    x.seen[st.me] = true;
    if (store.MODE === 'local') x.seen[other(st.me)] = true;
  }), 0);
}
// Écran quand j'ai fini avant l'autre : pas d'attente, on part faire autre chose
function sentBlock(s) {
  const o = other(me());
  return shell(`
    <div class="waiting">
      <div class="seal-big">${heart()}</div>
      <p><b>Tes réponses sont envoyées.</b><br>${esc(name(o))} découvrira les tiennes au fur et à mesure en jouant. Le bilan apparaîtra dès que ${esc(name(o))} aura fini.</p>
      ${passPhone(o)}
      <div class="stack wide">
        <a class="btn primary" href="#jouer">Jouer à autre chose</a>
        <a class="btn line" href="#">Retour à l’accueil</a>
      </div>
    </div>`);
}
const flashWrap = (s, i, inner) => shell(`
  <div class="steps">${s.items.map((_, j) => `<span class="${j <= i ? 'done' : ''}">${heart()}</span>`).join('')}</div>
  <button class="flash" data-action="flash-next">${inner}<span class="flash-tap">Touche pour continuer</span></button>`, { cls: 'play' });
function wyrFlash(s, i) {
  const pair = WYR[s.items[i]];
  const a = s.answers.p1[i], b = s.answers.p2[i];
  const opt = (k) => `<span class="rc-opt ${a === k || b === k ? 'picked' : ''}"><span class="rc-who">${a === k ? avatar('p1', 'sm') : ''}${b === k ? avatar('p2', 'sm') : ''}</span><span class="rc-txt">${esc(pair[k])}</span></span>`;
  return flashWrap(s, i, `<span class="flash-v ${a === b ? 'same' : ''}">${a === b ? `${heart()} Pareil !` : 'Pas pareil'}</span>
    <span class="rc-duel">${opt(0)}<span class="rc-ou">ou</span>${opt(1)}</span>`);
}
function whoFlash(s, i) {
  const a = s.answers.p1[i], b = s.answers.p2[i];
  const pick = (voter, chosen) => `<span class="rc-pick" style="--c:${color(chosen)}"><span class="rc-voter">${esc(name(voter))}</span><span class="rc-arrow">→</span>${avatar(chosen, 'sm')}<b>${esc(name(chosen))}</b></span>`;
  return flashWrap(s, i, `<span class="kicker">Qui de nous deux…</span><span class="flash-q">${esc(WHO[s.items[i]])}</span>
    <span class="flash-v ${a === b ? 'same' : ''}">${a === b ? `${heart()} D’accord : ${esc(name(a))} !` : 'Pas d’accord'}</span>
    <span class="rc-picks">${pick('p1', a)}${pick('p2', b)}</span>`);
}
function knowFlash(s, i) {
  const item = KNOW[s.items[i]];
  const ok = s.answers.guess[i] === s.answers.subject[i];
  return flashWrap(s, i, `<span class="flash-q">${esc(item.q)}</span>
    <span class="flash-v ${ok ? 'same' : ''}">${ok ? `${heart()} Trouvé !` : 'Raté'}</span>
    <span class="flash-a">${esc(name(s.subject))} a répondu <b style="color:${color(s.subject)}">${esc(item.o[s.answers.subject[i]])}</b></span>`);
}
// Boutons de fin de partie : rejouer ou quitter, l'historique en lien discret
function endBtns(game, primary) {
  return `<div class="stack">
    ${primary}
    <a class="btn line" href="#jouer">Quitter</a>
    <a class="link center" href="#${game}">Historique des parties</a>
  </div>`;
}

function waitBlock(p, text) {
  return `
    <div class="waiting">
      <div class="seal-big">${heart()}</div>
      <p>${text}</p>
      ${passPhone(p)}
    </div>`;
}

// ---------- Code d'invitation ----------
const qpCode = new URLSearchParams(location.search).get('code');
if (qpCode) {
  try { localStorage.setItem('pendingCode', store.normalizeCode(qpCode)); } catch { /* rien */ }
  history.replaceState(null, '', location.pathname + location.hash);
}
const pendingCode = () => { try { return localStorage.getItem('pendingCode') || ''; } catch { return ''; } };
const inviteLink = (code) => `${location.origin}${location.pathname}?code=${code}`;

// ---------- Connexion ----------
let authMode = pendingCode() ? 'up' : 'in'; // in | up | reset
let authMsg = '';
function loginView() {
  const titles = { in: 'Se connecter', up: 'Créer mon compte', reset: 'Mot de passe oublié' };
  app.innerHTML = `
    <main class="view login enter">
      <div class="login-hero">
        <div class="beat">${heart()}</div>
        <h1>Nous<br><em>deux</em></h1>
        <p>Des petits jeux, rien que pour vous.</p>
      </div>
      ${pendingCode() ? `<p class="invite-note">${heart()} Tu as été invité·e avec le code <b>${esc(pendingCode())}</b>. Crée ton compte, et tu rejoindras ta moitié automatiquement.</p>` : ''}
      <form class="auth" data-action="auth">
        <h2>${titles[authMode]}</h2>
        ${authMode === 'up' ? '<label>Ton prénom<input name="name" required maxlength="20" autocomplete="given-name"></label>' : ''}
        <label>E-mail<input name="email" type="email" required autocomplete="email"></label>
        ${authMode !== 'reset' ? `<label>Mot de passe<input name="password" type="password" required minlength="6" autocomplete="${authMode === 'up' ? 'new-password' : 'current-password'}"></label>` : ''}
        ${authMsg ? `<p class="auth-msg">${esc(authMsg)}</p>` : ''}
        ${auth.error ? `<p class="auth-msg err">${esc(auth.error)}</p>` : ''}
        <button class="btn primary" type="submit">${authMode === 'in' ? 'Me connecter' : authMode === 'up' ? 'Créer mon compte' : 'Recevoir le lien'}</button>
        <div class="auth-links">
          ${authMode === 'in' ? '<button type="button" class="link" data-action="auth-mode" data-m="up">Première fois ? Créer mon compte</button><button type="button" class="link" data-action="auth-mode" data-m="reset">Mot de passe oublié</button>' : '<button type="button" class="link" data-action="auth-mode" data-m="in">J’ai déjà un compte</button>'}
        </div>
      </form>
    </main>`;
}

function pairView() {
  const first = (auth.user?.displayName || '').split(' ')[0];
  const code = pendingCode();
  app.innerHTML = `
    <main class="view login enter">
      <div class="login-hero">
        <div class="beat">${heart()}</div>
        <h1 class="pair-title">${first ? `Bienvenue<br><em>${esc(first)}</em>` : 'Bienvenue'}</h1>
        <p>Dernière étape : reliez vos deux comptes. Vous ne le ferez qu’une seule fois.</p>
      </div>
      <form class="auth" data-action="join-code">
        <h2>J’ai reçu un code</h2>
        <input name="code" class="code-input" required maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7M2QX" value="${esc(code)}" aria-label="Code d’invitation">
        <button class="btn primary" type="submit">Rejoindre ma moitié</button>
      </form>
      <p class="ou-sep">ou</p>
      <div class="auth">
        <h2>Je commence</h2>
        <p class="hint">Crée votre espace à deux, puis envoie le code à ta moitié.</p>
        <button class="btn line" data-action="create-couple">Créer notre couple</button>
      </div>
      ${auth.error ? `<p class="auth-msg err">${esc(auth.error)}</p>` : ''}
      <p class="foot"><button class="link" data-action="logout">Me déconnecter</button></p>
    </main>`;
}

function waitPartnerView() {
  const code = store.coupleCode();
  app.innerHTML = `
    <main class="view login enter">
      <div class="login-hero">
        <div class="beat">${heart()}</div>
        <h1 class="pair-title">Votre<br><em>code</em></h1>
        <p>Envoie ce code à ta moitié. Dès qu’il ou elle l’entre, l’app s’ouvre pour vous deux.</p>
      </div>
      ${code
        ? `<div class="code-big" aria-label="Code ${esc(code.split('').join(' '))}">${code.split('').map((c) => `<span>${esc(c)}</span>`).join('')}</div>
           <button class="btn primary" data-action="share-code">Envoyer le code à ma moitié</button>
           <button class="btn line" data-action="copy-code">Copier le lien d’invitation</button>
           <p class="hint center">Le lien remplit le code tout seul : ta moitié n’a qu’à créer son compte sur <b>${esc(location.host)}</b>.</p>`
        : `<p class="hint center">Création de votre code…</p>`}
      <div class="waiting-dots" aria-hidden="true"><span></span><span></span><span></span></div>
      <p class="ou-sep">ou</p>
      <form class="auth" data-action="join-code">
        <h2>Ta moitié t’a déjà envoyé un code ?</h2>
        <input name="code" class="code-input" required maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7M2QX" aria-label="Code reçu">
        <button class="btn line" type="submit">Rejoindre avec ce code</button>
      </form>
      ${auth.error ? `<p class="auth-msg err center">${esc(auth.error)}</p>` : ''}
      <p class="foot"><button class="link" data-action="logout">Me déconnecter</button></p>
    </main>`;
}

async function shareCode(copyOnly = false) {
  const code = store.coupleCode();
  if (!code) return;
  const url = inviteLink(code);
  const text = `Rejoins-moi sur Nous deux ! Notre code : ${code}`;
  try {
    if (!copyOnly && navigator.share) { await navigator.share({ title: 'Nous deux', text: `${text}\n${url}` }); return; }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    toast('Code et lien copiés');
  } catch {
    toast(`Note le code : ${code}`);
  }
}

function blockedView() {
  app.innerHTML = `
    <main class="view login enter">
      <div class="login-hero"><div class="beat">${heart()}</div><h1>Oups</h1></div>
      <p class="lead">${esc(auth.error || 'Ce compte ne fait pas partie de ce couple.')}</p>
      <div class="stack">
        <button class="btn primary" data-action="retry">Réessayer</button>
        <button class="btn line" data-action="logout">Me déconnecter</button>
      </div>
    </main>`;
}

function splashView() {
  app.innerHTML = `<main class="splash"><div class="beat">${heart()}</div></main>`;
}

function setupView() {
  app.innerHTML = `
    <main class="view login enter">
      <div class="login-hero">
        <div class="beat">${heart()}</div>
        <h1>Nous<br><em>deux</em></h1>
        <p>Des petits jeux, rien que pour vous.</p>
      </div>
      <form class="auth" data-action="setup">
        <label>Ton prénom<input name="p1" required maxlength="20" autocomplete="off"></label>
        <label>Son prénom<input name="p2" required maxlength="20" autocomplete="off"></label>
        <button class="btn primary" type="submit">Commencer</button>
      </form>
    </main>`;
}

function sessionTitle(x) {
  if (x.game === 'who') return 'Qui de nous deux';
  if (x.game === 'wyr') return 'Tu préfères';
  return `Qui me connaît le mieux, sur ${name(x.subject)}`;
}

// ---------- Fenêtre de confirmation (dans l'app, pas celle du navigateur) ----------
function confirmBox(text, yesLabel, onYes) {
  const ov = document.createElement('div');
  ov.className = 'nudge-ov';
  ov.innerHTML = `<div class="nudge-card confirm-card"><p>${text}</p>
    <button class="btn danger" data-c="yes">${esc(yesLabel)}</button>
    <button class="btn line" data-c="no">Annuler</button></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b && e.target !== ov) return;
    if (b?.dataset.c === 'yes') onYes();
    ov.classList.add('out');
    setTimeout(() => ov.remove(), 300);
  });
}
function deleteSession(id) {
  const x = getState().sessions.find((y) => y.id === id);
  if (!x) return;
  confirmBox(`Supprimer cette partie de ${esc(GAME_NAME[x.game])} ?<br><span class="hint">Elle disparaîtra aussi pour ${esc(name(other(me())))}.</span>`, 'Supprimer la partie', () => {
    update((st) => { st.sessions = st.sessions.filter((y) => y.id !== id); });
    if (location.hash.includes(id)) location.hash = 'jouer';
    toast('Partie supprimée');
  });
}

// ---------- Ensemble : présence, bisous, révélation synchronisée ----------
const READY_TTL = 120000; // un « je suis prêt » reste valable 2 minutes
const fresh = (t, ttl = READY_TTL) => !!t && Date.now() - t < ttl;
const bothReady = (ready) => fresh(ready?.p1) && fresh(ready?.p2);

function countdown(after) {
  if (reduceMotion) { after?.(); return; }
  const ov = document.createElement('div');
  ov.className = 'countdown';
  document.body.appendChild(ov);
  let n = 3;
  const tick = () => {
    if (n === 0) {
      ov.classList.add('out');
      setTimeout(() => ov.remove(), 450);
      after?.();
      return;
    }
    ov.innerHTML = `<span class="cd-n">${n}</span><span class="cd-sub">Ensemble…</span>`;
    try { navigator.vibrate?.(30); } catch { /* rien */ }
    n--;
    setTimeout(tick, 900);
  };
  tick();
}

// Écran « Prêts ? » avant de découvrir des réponses
function gateBlock({ title, ready, action, id = '' }) {
  const o = other(me());
  if (store.MODE === 'local') {
    return `<div class="gate">
      <div class="gate-duo">${avatar('p1', 'lg')}<span class="g-mid">${heart()}</span>${avatar('p2', 'lg')}</div>
      <p class="gate-title">${title}</p>
      <p class="hint center">Installez-vous côte à côte, et découvrez vos réponses au même moment.</p>
      <button class="btn primary" data-action="${action}" data-id="${id}">Révéler ensemble</button>
    </div>`;
  }
  const meR = fresh(ready?.[me()]);
  const themR = fresh(ready?.[o]);
  const online = store.isOnline(o);
  return `<div class="gate">
    <div class="gate-duo">
      <span class="g-p ${meR ? 'ok' : ''}">${avatar(me(), 'lg')}<small>${meR ? 'Prêt·e' : 'Toi'}</small></span>
      <span class="g-mid ${meR && themR ? 'go' : ''}">${heart()}</span>
      <span class="g-p ${themR ? 'ok' : ''} ${online ? 'on' : ''}">${avatar(o, 'lg')}<small>${themR ? 'Prêt·e' : online ? 'Dans l’app' : 'Pas là'}</small></span>
    </div>
    <p class="gate-title">${title}</p>
    <p class="hint center">${meR
      ? `On attend ${esc(name(o))}… Dès que vous êtes prêts tous les deux, le compte à rebours démarre sur vos deux téléphones.`
      : 'Découvrez vos réponses au même moment, côte à côte ou à distance.'}</p>
    ${meR ? '' : `<button class="btn primary" data-action="${action}" data-id="${id}">Je suis prêt·e</button>`}
    ${online && !themR ? `<p class="hint center gate-on">${esc(name(o))} est dans l’app en ce moment.</p>` : ''}
    ${!themR ? `<button class="btn line" data-action="nudge" data-kind="reveal" data-href="${esc(location.hash || '#')}">Prévenir ${esc(name(o))}</button>` : ''}
  </div>`;
}

// Bisous et rappels envoyés à l'autre
let lastNudgeSent = 0;
function sendNudge(kind, href = '') {
  if (store.MODE === 'local') return;
  if (Date.now() - lastNudgeSent < 4000) { toast('Doucement, c’est déjà parti'); return; }
  lastNudgeSent = Date.now();
  store.setField(['nudge'], { from: me(), at: Date.now(), kind, href });
  burst(tap.x, tap.y, kind === 'kiss' ? 26 : 12);
  if (kind !== 'live' && kind !== 'tier') toast(kind === 'kiss' ? `Bisou envoyé à ${name(other(me()))}` : `${name(other(me()))} est prévenu·e`);
}
function nudgeSeen() { try { return Number(localStorage.getItem('nudgeSeen') || 0); } catch { return 0; } }
function checkNudge() {
  const n = getState().nudge;
  if (!n || n.from === me() || n.at <= nudgeSeen() || Date.now() - n.at > 10 * 60000) return;
  try { localStorage.setItem('nudgeSeen', String(n.at)); } catch { /* rien */ }
  const from = name(n.from);
  const ov = document.createElement('div');
  ov.className = 'nudge-ov';
  ov.innerHTML = `<div class="nudge-card">
      <div class="nudge-heart">${heart()}</div>
      <p>${n.kind === 'kiss' ? `${esc(from)} t’envoie un bisou` : n.kind === 'live' ? `${esc(from)} lance une Soirée à deux !` : n.kind === 'tier' ? `${esc(from)} te propose une tier list !` : `${esc(from)} t’attend pour découvrir vos réponses !`}</p>
      ${n.kind === 'kiss'
        ? '<button class="btn primary" data-n="kiss">Renvoyer un bisou</button>'
        : `<a class="btn primary" href="${esc(n.href || '#')}" data-n="go">${n.kind === 'live' || n.kind === 'tier' ? 'Rejoindre' : 'J’arrive'}</a>`}
      <button class="link" data-n="close">Fermer</button>
    </div>`;
  document.body.appendChild(ov);
  setTimeout(() => burst(window.innerWidth / 2, window.innerHeight / 2.4, 36), 200);
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (!b && e.target !== ov) return;
    if (b?.dataset.n === 'kiss') { tap = { x: e.clientX, y: e.clientY }; sendNudge('kiss'); }
    ov.classList.add('out');
    setTimeout(() => ov.remove(), 300);
  });
}

// Quand vous êtes prêts tous les deux, n'importe lequel des téléphones déclenche la révélation
function checkReveals() {
  if (store.MODE === 'local' || !me()) return;
  const s = getState();
  const k = dayKey();
  const d = s.daily?.[k];
  if (d && !d.revealed && bothReady(d.ready)) {
    store.setField(['daily', k, 'revealed'], true);
    store.setField(['daily', k, 'revealedAt'], Date.now());
  }
  (s.sessions || []).forEach((x) => {
    if (x.v === 2 && !x.revealed && isDone(x) && bothReady(x.ready)) {
      update((st) => { const y = st.sessions.find((z) => z.id === x.id); if (y && !y.revealed) { y.revealed = true; y.revealedAt = Date.now(); } });
    }
  });
}

// Compte à rebours joué une seule fois par révélation, sur chaque téléphone
const counted = new Set();
function playReveal(keyId, revealedAt, onDone) {
  if (counted.has(keyId)) return false;
  counted.add(keyId);
  if (revealedAt && Date.now() - revealedAt < 20000) { countdown(onDone); return true; }
  return false;
}
const needsGate = (x) => x.v === 2 && !x.revealed;

// ---------- Question du jour ----------
const celebrated = new Set();
let dailyPick = null; // choix sélectionné avant de sceller
function dailyView() {
  const s = getState();
  const k = dayKey();
  const d = s.daily[k] || { answers: {} };
  const q = dailyQ(s.daily[k], k);
  const mine = d.answers[me()];
  const theirs = d.answers[other(me())];
  let body;
  let celebrate = false;
  let same = false;

  const answerBlock = (p, a) => {
    const c = answerChoice(a);
    const note = answerNote(a);
    return `<article class="answer" style="--c:${color(p)}">
      ${c !== null && q.o ? `<p class="a-choice">${esc(q.o[c])}</p>` : ''}
      ${note ? `<p>${esc(note)}</p>` : ''}
      <span class="sign">${esc(name(p))}</span>
    </article>`;
  };

  if (!mine) {
    if (q.o) {
      body = `
        <form class="write" data-action="daily-answer">
          <div class="options daily-opts" role="radiogroup" aria-label="Ta réponse">
            ${q.o.map((o, i) => `<button type="button" role="radio" aria-checked="${dailyPick === i}" class="opt ${dailyPick === i ? 'chosen' : ''}" data-action="daily-pick" data-c="${i}">${esc(o)}</button>`).join('')}
          </div>
          <textarea name="answer" rows="2" maxlength="500" placeholder="Un petit mot en plus ? (facultatif)"></textarea>
          <p class="hint">${esc(name(other(me())))} ne verra ta réponse qu’après avoir répondu à son tour.</p>
          <button class="btn primary" type="submit" ${dailyPick === null ? 'disabled' : ''}>Sceller ma réponse</button>
        </form>`;
    } else {
      body = `
        <form class="write" data-action="daily-answer">
          <textarea name="answer" rows="6" required maxlength="1000" placeholder="Écris ta réponse…"></textarea>
          <p class="hint">${esc(name(other(me())))} ne la lira qu’après avoir répondu à son tour.</p>
          <button class="btn primary" type="submit">Sceller ma réponse</button>
        </form>`;
    }
  } else if (!theirs) {
    body = waitBlock(other(me()), `Ta réponse est scellée.<br>Elle s’ouvrira quand ${esc(name(other(me())))} aura répondu.`);
  } else if (!d.revealed && k === dayKey() && d.ready !== 'legacy') {
    body = gateBlock({ title: 'Vos deux réponses sont prêtes.', ready: d.ready, action: 'ready-daily' });
  } else {
    celebrate = !celebrated.has(k);
    celebrated.add(k);
    const c1 = answerChoice(d.answers.p1);
    const c2 = answerChoice(d.answers.p2);
    same = q.o && c1 !== null && c1 === c2;
    body = `
      ${q.o ? `<p class="match ${same ? 'yes' : ''}">${same ? `${heart()} Vous avez répondu pareil !` : 'Vous n’avez pas répondu pareil… À vous d’en parler.'}</p>` : ''}
      <div class="answers ${celebrate ? 'reveal' : ''}">${answerBlock('p1', d.answers.p1)}${answerBlock('p2', d.answers.p2)}</div>
      <p class="hint center">Une nouvelle question vous attend demain.</p>`;
  }

  const history = dailyDoneKeys().filter((x) => x !== k).slice(0, 30);
  const histHtml = history.length ? `
    <h2 class="sub">Les jours d’avant</h2>
    <div class="history">
    ${history.map((hk) => {
      const rec = s.daily[hk];
      const hq = dailyQ(rec, hk);
      const line = (p) => {
        const a = rec.answers[p];
        const c = answerChoice(a);
        const parts = [c !== null && hq.o ? hq.o[c] : '', answerNote(a)].filter(Boolean);
        return `<p><span style="color:${color(p)}">${esc(name(p))}</span> ${esc(parts.join(', '))}</p>`;
      };
      const isSame = hq.o && answerChoice(rec.answers.p1) !== null && answerChoice(rec.answers.p1) === answerChoice(rec.answers.p2);
      return `<details><summary><span class="h-date">${esc(formatDate(hk, { day: 'numeric', month: 'long' }))}${isSame ? ` ${heart('mini')}` : ''}</span><span class="h-q">${esc(hq.text)}</span></summary>
        ${line('p1')}${line('p2')}
      </details>`;
    }).join('')}</div>` : '';

  shell(`
    <p class="kicker">${esc(formatDate(k))}${q.o ? '' : ', réponse libre'}</p>
    <h1 class="question">${esc(q.text)}</h1>
    ${body}
    ${histHtml}`);
  if (celebrate) {
    const fire = () => setTimeout(() => burstOn('.answers', same ? 40 : 24), 150);
    if (!playReveal(`daily-${k}`, d.revealedAt, fire)) fire();
  }
}

// ---------- Tu préfères ----------
function wyrList() {
  lobbyView('wyr', {
    rules: 'Huit dilemmes chacun de votre côté, puis votre score de compatibilité.',
    start: [{ action: 'wyr-new', label: 'Nouvelle partie' }],
  });
}

const GAME_TITLE = { wyr: 'Tu préfères', who: 'Qui de nous deux', know: 'Qui me connaît le mieux' };
function sessionGate(s) {
  return shell(`<h1 class="title">${GAME_TITLE[s.game]}</h1>${gateBlock({ title: 'Vous avez fini tous les deux !', ready: s.ready, action: 'ready-session', id: s.id })}`, { cls: 'play' });
}
function wyrPlay(s) {
  if (flash?.id === s.id && s.answers.p1[flash.i] != null && s.answers.p2[flash.i] != null) return wyrFlash(s, flash.i);
  if (isDone(s) && needsGate(s)) return sessionGate(s);
  if (isDone(s)) { markSeen(s); return wyrResult(s); }
  const mine = s.answers[me()] || [];
  if (mine.length >= s.items.length && relay(s)) return sentBlock(s);
  if (mine.length >= s.items.length) {
    return shell(`<h1 class="title">Tu préfères</h1>${waitBlock(other(me()), `C’est fait pour toi.<br>On attend ${esc(name(other(me())))} pour voir le résultat.`)}`);
  }
  const i = mine.length;
  const [a, b] = WYR[s.items[i]];
  shell(`
    <div class="steps" aria-label="Question ${i + 1} sur ${s.items.length}">${s.items.map((_, j) => `<span class="${j < i ? 'done' : j === i ? 'now' : ''}">${heart()}</span>`).join('')}</div>
    <div class="duel" data-key="${s.id}-${i}">
      <button class="pick gold" data-action="wyr-pick" data-id="${s.id}" data-c="0">${esc(a)}</button>
      <span class="ou">ou</span>
      <button class="pick rose" data-action="wyr-pick" data-id="${s.id}" data-c="1">${esc(b)}</button>
    </div>`, { cls: 'play' });
}

function heartMeter(pct) {
  const y = 21 - 16 * pct / 100;
  return `
    <svg class="meter" viewBox="0 0 24 24" role="img" aria-label="${pct} % de compatibilité">
      <defs>
        <clipPath id="hclip"><path d="${HEART_PATH}"/></clipPath>
        <linearGradient id="hgrad" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#9B2348"/><stop offset="1" stop-color="#FF8FA8"/></linearGradient>
      </defs>
      <path d="${HEART_PATH}" class="meter-bg"/>
      <g clip-path="url(#hclip)"><rect class="meter-fill" x="0" y="0" width="24" height="26" fill="url(#hgrad)" style="--y:${y}px"/></g>
      <path d="${HEART_PATH}" class="meter-line"/>
    </svg>`;
}

const wyrShown = new Set();
function wyrResult(s) {
  if (s.v === 2) playReveal(`s-${s.id}`, s.revealedAt, () => setTimeout(() => burstOn('.meter', 24), 1400));
  const pct = wyrScore(s);
  const msg = pct >= 80 ? 'Faits l’un pour l’autre.' : pct >= 60 ? 'Très bien assortis.' : pct >= 40 ? 'Les contraires s’attirent.' : 'Pas d’accord sur grand-chose, et c’est très bien comme ça.';
  const first = !wyrShown.has(s.id);
  wyrShown.add(s.id);
  shell(`
    <div class="result">
      ${heartMeter(pct)}
      <p class="pct">${pct}<small> %</small></p>
      <p class="verdict">${msg}</p>
    </div>
    <h2 class="sub">Le détail</h2>
    <div class="rcs">
    ${s.items.map((it, i) => {
      const pair = WYR[it];
      const a = s.answers.p1[i], b = s.answers.p2[i];
      const opt = (k) => `<span class="rc-opt ${a === k || b === k ? 'picked' : ''}">
          <span class="rc-who">${a === k ? avatar('p1', 'xs') : ''}${b === k ? avatar('p2', 'xs') : ''}</span>
          <span class="rc-txt">${esc(pair[k])}</span>
        </span>`;
      return `<div class="rc ${a === b ? 'agree' : ''}">
        <span class="rc-badge">${a === b ? `${heart('mini')} Pareil` : 'Différent'}</span>
        <div class="rc-duel">${opt(0)}<span class="rc-ou">ou</span>${opt(1)}</div>
      </div>`;
    }).join('')}
    </div>
    ${endBtns('wyr', '<button class="btn primary" data-action="wyr-new">Rejouer</button>')}`, { cls: first ? 'first' : '' });
  if (first && pct >= 50) setTimeout(() => burstOn('.meter', 24), 1500);
}

// ---------- Qui de nous deux ----------
const reveals = {}; // avancement de la révélation, par partie
const revealOf = (id) => (reveals[id] ||= { i: 0, shown: false });

function whoList() {
  lobbyView('who', {
    rules: 'Dix questions. Chacun désigne l’un de vous deux en secret, puis révélation ensemble.',
    start: [{ action: 'who-new', label: 'Nouvelle partie' }],
  });
}

function whoPlay(s) {
  if (flash?.id === s.id && s.answers.p1[flash.i] != null && s.answers.p2[flash.i] != null) return whoFlash(s, flash.i);
  if (isDone(s) && needsGate(s)) return sessionGate(s);
  if (isDone(s)) { markSeen(s); return whoResult(s); }
  const mine = s.answers[me()] || [];
  if (mine.length >= s.items.length && relay(s)) return sentBlock(s);
  if (mine.length >= s.items.length) {
    return shell(`<h1 class="title">Qui de nous deux</h1>${waitBlock(other(me()), `C’est fait pour toi.<br>Dès que ${esc(name(other(me())))} a répondu, vous découvrez vos réponses.`)}`);
  }
  const i = mine.length;
  shell(`
    <div class="steps" aria-label="Question ${i + 1} sur ${s.items.length}">${s.items.map((_, j) => `<span class="${j < i ? 'done' : j === i ? 'now' : ''}">${heart()}</span>`).join('')}</div>
    <p class="kicker">Qui de nous deux…</p>
    <h1 class="question">${esc(WHO[s.items[i]])}</h1>
    <div class="faces" data-key="${s.id}-${i}">
      ${['p1', 'p2'].map((p) => `
        <button class="face" style="--c:${color(p)}" data-action="who-pick" data-id="${s.id}" data-p="${p}">
          ${avatar(p, 'xl')}<span class="nm">${esc(name(p))}</span>
        </button>`).join('')}
    </div>`, { cls: 'play' });
}

function whoResult(s) {
  const n = s.items.length;
  const shared = s.v === 2;
  const r = reveals[s.id];
  if (!relay(s) && (shared ? !s.rv?.done : (!s.seen?.[me()] || r))) {
    const st = shared ? (s.rv || { i: 0, shown: false }) : revealOf(s.id);
    if (shared && st.i === 0 && !st.shown) playReveal(`s-${s.id}`, s.revealedAt);
    const i = st.i;
    const a = s.answers.p1[i], b = s.answers.p2[i];
    const same = a === b;
    const card = (p, pick) => `
      <div class="rcard ${st.shown ? 'flip' : ''}" style="--c:${color(pick)}">
        <span class="r-who">${esc(name(p))} a choisi</span>
        ${st.shown ? `${avatar(pick, 'lg')}<span class="nm" style="color:${color(pick)}">${esc(name(pick))}</span>` : '<span class="r-hidden">?</span>'}
      </div>`;
    return shell(`
      <div class="steps">${s.items.map((_, j) => `<span class="${j < i || (j === i && st.shown) ? 'done' : j === i ? 'now' : ''}">${heart()}</span>`).join('')}</div>
      <p class="kicker">Qui de nous deux…</p>
      <h1 class="question">${esc(WHO[s.items[i]])}</h1>
      <div class="reveal-duo">${card('p1', a)}${card('p2', b)}</div>
      ${st.shown
        ? `<p class="verdict center">${same ? `Vous êtes d’accord : c’est ${esc(name(a))} !` : 'Vous n’êtes pas d’accord. À vous d’en débattre…'}</p>
           <button class="btn primary" data-action="who-next" data-id="${s.id}">${i + 1 < n ? 'Question suivante' : 'Voir le bilan'}</button>`
        : `<button class="btn primary" data-action="who-reveal" data-id="${s.id}">Révéler</button>`}
      ${shared && store.MODE !== 'local' ? `<p class="hint center">Ce que vous touchez s’affiche aussi chez ${esc(name(other(me())))}.</p>` : ''}
    `, { cls: 'play' });
  }

  const agree = whoAgree(s);
  const count = { p1: 0, p2: 0 };
  ['p1', 'p2'].forEach((p) => s.answers[p].forEach((x) => { count[x]++; }));
  const most = count.p1 === count.p2 ? null : count.p1 > count.p2 ? 'p1' : 'p2';
  const msg = agree >= n * .8 ? 'Vous vous voyez exactement pareil.' : agree >= n * .5 ? 'Plutôt d’accord, avec quelques débats en vue.' : 'Vous avez des choses à vous dire…';
  shell(`
    <section class="sum">
      <p class="kicker">Bilan de la partie</p>
      <div class="sum-score"><b>${agree}</b><span>sur ${n}<br>d’accord</span></div>
      <div class="hearts-row small">${s.items.map((_, i) => heart(s.answers.p1[i] === s.answers.p2[i] ? 'won' : 'lost')).join('')}</div>
      <p class="verdict">${msg}</p>
      <div class="sum-stats">
        ${['p1', 'p2'].map((p) => `<div class="ss" style="--c:${color(p)}">${avatar(p, 'sm')}<span><b>${count[p]}</b> fois désigné${count[p] > 1 ? 's' : ''}</span></div>`).join('')}
      </div>
    </section>
    <h2 class="sub">Qui de nous deux…</h2>
    <div class="rcs">
    ${s.items.map((it, i) => {
      const a = s.answers.p1[i], b = s.answers.p2[i];
      const pick = (voter, chosen) => `<span class="rc-pick" style="--c:${color(chosen)}"><span class="rc-voter">${esc(name(voter))}</span><span class="rc-arrow">→</span>${avatar(chosen, 'xs')}<b>${esc(name(chosen))}</b></span>`;
      return `<div class="rc ${a === b ? 'agree' : ''}">
        <span class="rc-badge">${a === b ? `${heart('mini')} D’accord` : 'Pas d’accord'}</span>
        <p class="rc-q">…${esc(WHO[it])}</p>
        ${a === b
          ? `<p class="rc-both">${avatar(a, 'xs')} <span><b style="color:${color(a)}">${esc(name(a))}</b>, pour vous deux</span></p>`
          : `<div class="rc-picks">${pick('p1', a)}${pick('p2', b)}</div>`}
      </div>`;
    }).join('')}
    </div>
    ${endBtns('who', `<button class="btn primary" data-action="who-new">Rejouer</button>${relay(s) ? '' : `<button class="btn line" data-action="who-replay" data-id="${s.id}">Revoir la révélation</button>`}`)}`);
}

// ---------- Qui me connaît le mieux ----------
function knowList() {
  const o = other(me());
  lobbyView('know', {
    rules: 'L’un répond à six questions sur soi, l’autre devine. Une bonne réponse = un point.',
    start: [
      { action: 'know-new', subject: me(), label: `${name(o)} me devine`, sub: 'Tu réponds sur toi' },
      { action: 'know-new', subject: o, label: `Je devine ${name(o)}`, sub: `${name(o)} répond d’abord` },
    ],
  });
}

function knowPlay(s) {
  if (flash?.id === s.id && s.answers.guess?.[flash.i] != null) return knowFlash(s, flash.i);
  const turn = sessionTurn(s);
  if (!turn && needsGate(s)) return sessionGate(s);
  if (!turn) { markSeen(s); return knowResult(s); }
  const subj = s.subject;
  if (!turn.includes(me()) && relay(s) && me() === subj) return sentBlock(s);
  if (!turn.includes(me())) {
    const txt = turn[0] === subj
      ? `${esc(name(subj))} doit d’abord répondre aux questions sur soi.`
      : `À ${esc(name(other(subj)))} de deviner tes réponses maintenant.`;
    return shell(`<h1 class="title">Qui me connaît le mieux</h1>${waitBlock(turn[0], txt)}`);
  }
  const isSubject = me() === subj;
  const arr = (isSubject ? s.answers.subject : s.answers.guess) || [];
  const i = arr.length;
  const item = KNOW[s.items[i]];
  shell(`
    <div class="steps">${s.items.map((_, j) => `<span class="${j < i ? 'done' : j === i ? 'now' : ''}">${heart()}</span>`).join('')}</div>
    <p class="kicker">${isSubject ? 'Réponds pour toi' : `Qu’a répondu ${esc(name(subj))} ?`}</p>
    <h1 class="question">${esc(item.q)}</h1>
    <div class="options" data-key="${s.id}-${i}">
      ${item.o.map((opt, c) => `<button class="opt" data-action="know-pick" data-id="${s.id}" data-c="${c}">${esc(opt)}</button>`).join('')}
    </div>`, { cls: 'play' });
}

function knowResult(s) {
  if (s.v === 2) playReveal(`s-${s.id}`, s.revealedAt, () => burstOn('.hearts-row', 20));
  const subj = s.subject;
  const guesser = other(subj);
  const pts = knowScore(s);
  const n = s.items.length;
  const msg = pts === n ? 'Sans faute.' : pts >= n * .66 ? 'Tu connais ta moitié par cœur.' : pts >= n * .33 ? 'Pas mal, peut mieux faire.' : 'Il va falloir se parler un peu plus.';
  const row = s.items.map((_, i) => (s.answers.guess[i] === s.answers.subject[i] ? heart('won') : heart('lost'))).join('');
  shell(`
    <div class="result">
      <p class="kicker">${esc(name(guesser))} devinait ${esc(name(subj))}</p>
      <div class="hearts-row">${row}</div>
      <p class="pct">${pts}<small> sur ${n}</small></p>
      <p class="verdict">${msg}</p>
    </div>
    <h2 class="sub">Le détail</h2>
    <div class="rcs">
    ${s.items.map((it, i) => {
      const item = KNOW[it];
      const ok = s.answers.guess[i] === s.answers.subject[i];
      return `<div class="rc ${ok ? 'agree' : ''}">
        <span class="rc-badge">${ok ? `${heart('mini')} Trouvé` : 'Raté'}</span>
        <p class="rc-q">${esc(item.q)}</p>
        <div class="rc-lines">
          <p style="--c:${color(subj)}">${avatar(subj, 'xs')}<span>${esc(name(subj))} a répondu</span><b>${esc(item.o[s.answers.subject[i]])}</b></p>
          ${ok ? '' : `<p class="miss-l" style="--c:${color(guesser)}">${avatar(guesser, 'xs')}<span>${esc(name(guesser))} pensait</span><b>${esc(item.o[s.answers.guess[i]])}</b></p>`}
        </div>
      </div>`;
    }).join('')}
    </div>
    ${endBtns('know', `<button class="btn primary" data-action="know-new" data-subject="${guesser}">Inverser les rôles</button>`)}`);
}

// ---------- Écran de lancement d'un jeu (façon jeu vidéo) ----------
const GAME_NAME = { wyr: 'Tu préfères', who: 'Qui de nous deux', know: 'Qui me connaît le mieux' };
function gameStats(game) {
  const done = getState().sessions.filter((s) => s.game === game && sessionState(s).key === 'done');
  if (!done.length) return [];
  const last = done[done.length - 1];
  if (game === 'wyr') {
    const best = Math.max(...done.map(wyrScore));
    return [[done.length, done.length > 1 ? 'parties' : 'partie'], [`${best} %`, 'record'], [`${wyrScore(last)} %`, 'dernière']];
  }
  if (game === 'who') {
    const best = Math.max(...done.map(whoAgree));
    return [[done.length, done.length > 1 ? 'parties' : 'partie'], [`${best}/10`, 'record d’accord'], [`${whoAgree(last)}/10`, 'dernière']];
  }
  const pts = { p1: 0, p2: 0 };
  done.forEach((s) => { pts[other(s.subject)] += knowScore(s); });
  return [[done.length, done.length > 1 ? 'parties' : 'partie'], [pts.p1, `points ${name('p1')}`], [pts.p2, `points ${name('p2')}`]];
}
function lobbyView(game, { rules, start }) {
  const all = getState().sessions.filter((s) => s.game === game).slice().reverse();
  const active = all.filter((s) => sessionState(s).key !== 'done');
  const done = all.filter((s) => sessionState(s).key === 'done').slice(0, 12);
  // L'action principale suit la situation : résultats à découvrir > à toi de jouer > nouvelle partie
  const reveal = active.find((s) => sessionState(s).key === 'gate');
  const mine = active.find((s) => sessionState(s).key === 'mine');
  const focus = reveal || mine;
  const stats = gameStats(game);
  const slot = (s) => {
    const st = sessionState(s);
    const ring = (p) => {
      const pr = sessionProgress(s, p);
      const deg = Math.round((pr.done / pr.n) * 360);
      return `<span class="ring" style="--c:${color(p)};--deg:${deg}deg">${avatar(p, 'sm')}</span>`;
    };
    return `<div class="slot-wrap"><button class="slot-del" data-action="sess-del" data-id="${s.id}" aria-label="Supprimer cette partie">×</button><a class="slot ${st.key}" href="#${game}-${s.id}">
      <span class="slot-rib">${st.key === 'mine' ? 'À toi' : st.key === 'gate' ? 'Résultats !' : 'En attente'}</span>
      <span class="slot-rings">${ring('p1')}${ring('p2')}</span>
      <span class="slot-t">${esc(game === 'know' ? `Sur ${name(s.subject)}` : `Partie du ${shortDate(s.createdAt)}`)}</span>
      <span class="slot-s">${st.key === 'wait' ? esc(`${name(sessionTurn(s)[0])} joue…`) : st.key === 'gate' ? (relay(s) ? 'Le bilan est prêt' : 'À découvrir ensemble') : 'Continue ta partie'}</span>
    </a></div>`;
  };
  shell(`
    <section class="banner t-${game}">
      <svg class="banner-ic" viewBox="0 0 48 48" aria-hidden="true">${GAME_ICONS[game]}</svg>
      <h1 class="banner-t">${GAME_NAME[game]}</h1>
      <p class="banner-r">${esc(rules)}</p>
    </section>

    ${stats.length ? `<div class="stats3">${stats.map(([v, l]) => `<div class="st3"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>` : ''}

    ${focus ? `
      <a class="cta-game ${reveal ? 'rose' : 'gold'}" href="#${game}-${focus.id}">
        <span class="cta-play">${reveal ? heart() : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>'}</span>
        <span class="cta-txt"><b>${reveal ? 'Découvrir les résultats' : 'Continuer'}</b><span>${esc(reveal ? (relay(reveal) ? 'Le bilan est prêt' : `Ensemble avec ${name(other(me()))}`) : game === 'know' ? `Partie sur ${name(focus.subject)}` : `Partie du ${shortDate(focus.createdAt)}`)}</span></span>
      </a>` : ''}

    <div class="new-games ${start.length > 1 ? 'two' : ''}">
      ${start.map((b) => `<button class="${focus ? 'cta-sec' : 'cta-game gold'}" data-action="${b.action}" ${b.subject ? `data-subject="${b.subject}"` : ''}>
        ${focus ? '' : '<span class="cta-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></span>'}
        <span class="cta-txt"><b>${esc(b.label)}</b>${b.sub ? `<span>${esc(b.sub)}</span>` : focus ? '' : '<span>Lancer une partie</span>'}</span>
      </button>`).join('')}
    </div>

    ${active.length ? `<h2 class="sub">Vos parties en cours</h2><div class="slots">${active.map(slot).join('')}</div>` : ''}

    ${done.length ? `<h2 class="sub">Vos résultats</h2><div class="medals">${done.map((s) => `
      <a class="medal" href="#${game}-${s.id}">
        <span class="medal-c">${esc(sessionResult(s))}</span>
        <span class="medal-d">${esc(game === 'know' ? name(other(s.subject)) : shortDate(s.createdAt))}</span>
      </a>`).join('')}</div>` : ''}
  `);
}

// ---------- Cartes de parties ----------
// Progression de chacun dans une partie (0 à 1) et ce qu'il reste à faire
function sessionProgress(s, p) {
  const n = s.items.length;
  if (s.game === 'know') {
    const role = p === s.subject ? 'subject' : 'guess';
    return { done: (s.answers[role] || []).length, n, role };
  }
  return { done: (s.answers[p] || []).length, n };
}
function sessionState(s) {
  const turn = sessionTurn(s);
  if (!turn && needsGate(s)) return { key: 'gate', cta: 'Découvrir ensemble', tone: 'rose' };
  if (!turn && (s.game === 'who' || relay(s)) && !s.seen?.[me()]) return { key: 'gate', cta: relay(s) ? 'Voir le bilan' : 'Découvrir', tone: 'rose' };
  if (!turn) return { key: 'done' };
  if (turn.includes(me())) return { key: 'mine', cta: 'À toi de jouer', tone: 'gold' };
  return { key: 'wait', cta: `${name(turn[0])} joue…`, tone: 'mute' };
}
function sessionResult(s) {
  if (s.game === 'wyr') return `${wyrScore(s)} %`;
  if (s.game === 'who') return `${whoAgree(s)}/${s.items.length}`;
  return `${knowScore(s)}/${s.items.length}`;
}
const GAME_SHORT = { wyr: 'Tu préfères', who: 'Qui de nous deux', know: 'Qui me connaît' };
const shortDate = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');
function sessionCard(s, { showGame = false } = {}) {
  const st = sessionState(s);
  const sub = s.game === 'know' ? `${name(other(s.subject))} devine ${name(s.subject)}` : `Lancée le ${shortDate(s.createdAt)}`;
  const pl = (p) => {
    const pr = sessionProgress(s, p);
    const pct = Math.round((pr.done / pr.n) * 100);
    const finished = pr.done >= pr.n;
    return `<div class="pc-pl ${finished ? 'fin' : ''}" style="--c:${color(p)}">
      ${avatar(p, 'sm')}
      <span class="pc-bar"><span style="width:${pct}%"></span></span>
      <span class="pc-n">${finished ? heart('mini') : `${pr.done}/${pr.n}`}</span>
    </div>`;
  };
  return `<a class="pc ${st.key}" href="#${s.game}-${s.id}">
    <div class="pc-head">
      <span class="pc-title">${showGame ? esc(GAME_SHORT[s.game]) : esc(s.game === 'know' ? `Sur ${name(s.subject)}` : 'Partie')}</span>
      <span class="pc-sub">${esc(sub)}</span>
    </div>
    <div class="pc-players">${pl('p1')}${pl('p2')}</div>
    <span class="pc-cta ${st.tone}">${st.key === 'wait' ? `<span class="dots-t"><i></i><i></i><i></i></span> ` : ''}${esc(st.cta)}</span>
  </a>`;
}
function sessionList(list) {
  if (!list.length) return '<p class="empty">Aucune partie pour l’instant. Lancez la première.</p>';
  const active = list.filter((s) => sessionState(s).key !== 'done');
  const done = list.filter((s) => sessionState(s).key === 'done').slice(0, 12);
  return `
    ${active.length ? `<h2 class="sub">En cours</h2><div class="pcs">${active.map((s) => sessionCard(s)).join('')}</div>` : ''}
    ${done.length ? `<h2 class="sub">Terminées</h2><div class="pdone">${done.map((s) => `
      <a class="pd" href="#${s.game}-${s.id}">
        <span class="pd-score">${esc(sessionResult(s))}</span>
        <span class="pd-date">${esc(s.game === 'know' ? `Sur ${name(s.subject)}` : shortDate(s.createdAt))}</span>
      </a>`).join('')}</div>` : ''}`;
}

// Depuis l'onglet Jouer : on reprend la partie qui m'attend, sinon on en lance une, sans passer par le lobby
function goSession(game, id) {
  if (location.hash.startsWith('#go-')) location.replace(`#${game}-${id}`);
  else location.hash = `${game}-${id}`;
}
function quickStart(game) {
  const s = getState();
  const mine = s.sessions.slice().reverse().find((x) => x.game === game && ['mine', 'gate'].includes(sessionState(x).key));
  if (mine) return goSession(game, mine.id);
  if (game === 'know') return actions['know-new']({ dataset: { subject: me() } });
  if (actions[`${game}-new`]) return actions[`${game}-new`]();
  location.replace('#jouer');
}

// ---------- Roue du destin ----------
let wheelPreset = 'film';
let wheelRot = 0;
let spinning = false;

function wheelOptions(id) {
  const custom = getState().wheels?.[id];
  if (custom?.length) return custom;
  const p = WHEEL_PRESETS.find((x) => x.id === id);
  if (p.options === 'players') return [name('p1'), name('p2'), name('p1'), name('p2'), name('p1'), name('p2')];
  return p.options;
}

function wheelView() {
  const opts = wheelOptions(wheelPreset);
  shell(`
    <h1 class="title">La roue du destin</h1>
    <div class="tabs" role="tablist">${WHEEL_PRESETS.map((p) => `<button role="tab" aria-selected="${p.id === wheelPreset}" class="tab" data-action="wheel-preset" data-id="${p.id}">${esc(p.label)}</button>`).join('')}</div>
    <div class="wheel">
      <span class="needle">${heart()}</span>
      <canvas id="wheel" width="320" height="320" style="transform:rotate(${wheelRot}deg)"></canvas>
    </div>
    <p class="w-res" id="wheel-result" aria-live="polite"></p>
    <button class="btn primary" data-action="wheel-spin" ${opts.length < 2 ? 'disabled' : ''}>Lancer la roue</button>
    <h2 class="sub">Ce qu’il y a sur la roue</h2>
    <div class="chips">${opts.map((o, i) => `<span class="chip">${esc(o)}<button data-action="wheel-del" data-i="${i}" aria-label="Retirer ${esc(o)}">×</button></span>`).join('')}</div>
    <form class="add" data-action="wheel-add">
      <input name="opt" maxlength="30" placeholder="Ajouter un choix" autocomplete="off" required>
      <button class="btn line" type="submit">Ajouter</button>
    </form>
    ${getState().wheels?.[wheelPreset] ? '<p class="foot"><button class="link" data-action="wheel-reset">Revenir à la liste d’origine</button></p>' : ''}
  `);
  drawWheel(opts);
}

function drawWheel(opts) {
  const cv = document.getElementById('wheel');
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const size = 320;
  cv.width = size * dpr;
  cv.height = size * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  const r = size / 2;
  const seg = (Math.PI * 2) / opts.length;
  const fills = ['#5E1B3C', '#3B1E4E', '#84203F', '#4D2458', '#6B1F47', '#2F1A40'];
  opts.forEach((o, i) => {
    const start = -Math.PI / 2 + i * seg;
    ctx.beginPath();
    ctx.moveTo(r, r);
    ctx.arc(r, r, r - 6, start, start + seg);
    ctx.closePath();
    ctx.fillStyle = fills[i % fills.length];
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,200,142,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.save();
    ctx.translate(r, r);
    ctx.rotate(start + seg / 2);
    ctx.fillStyle = i % 2 ? '#F6E9EE' : '#E8C88E';
    ctx.font = '500 15px Jost, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.length > 15 ? o.slice(0, 14) + '…' : o, r - 22, 0);
    ctx.restore();
  });
  ctx.beginPath();
  ctx.arc(r, r, r - 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#E8C88E';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(r, r, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#160B1B';
  ctx.fill();
  ctx.strokeStyle = '#E8C88E';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.save();
  ctx.translate(r - 9, r - 9);
  ctx.scale(18 / 24, 18 / 24);
  ctx.fillStyle = '#FF8FA8';
  ctx.fill(new Path2D(HEART_PATH));
  ctx.restore();
}

function spinWheel() {
  if (spinning) return;
  const opts = wheelOptions(wheelPreset);
  if (opts.length < 2) return;
  const cv = document.getElementById('wheel');
  const out = document.getElementById('wheel-result');
  const segDeg = 360 / opts.length;
  const idx = Math.floor(Math.random() * opts.length);
  const jitter = (Math.random() - .5) * segDeg * .7;
  const target = (((360 - (idx + .5) * segDeg + jitter) % 360) + 360) % 360;
  wheelRot = wheelRot - (wheelRot % 360) + 360 * 6 + target;
  spinning = true;
  out.textContent = '';
  out.classList.remove('show');
  const dur = reduceMotion ? 10 : 4600;
  cv.style.transition = `transform ${dur}ms cubic-bezier(.15,.7,.1,1)`;
  cv.style.transform = `rotate(${wheelRot}deg)`;
  setTimeout(() => {
    spinning = false;
    out.textContent = opts[idx];
    out.classList.add('show');
    burstOn('#wheel-result', 22);
    try { navigator.vibrate?.(40); } catch { /* ignoré */ }
  }, dur + 80);
}

// ---------- Scores ----------
function scoresView() {
  const sc = computeScores();
  const lead = sc.pts.p1 === sc.pts.p2 ? null : sc.pts.p1 > sc.pts.p2 ? 'p1' : 'p2';
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
  shell(`
    <h1 class="title">Le tableau des scores</h1>
    <div class="duo-score">
      ${['p1', 'p2'].map((p) => `
        <div class="side ${lead === p ? 'lead' : ''}" style="--c:${color(p)}">
          <span class="crown">${heart()}</span>
          <span class="big">${sc.pts[p]}</span>
          <span class="who-name">${esc(name(p))}</span>
        </div>`).join('<span class="vs">à</span>')}
    </div>
    <p class="lead center">${lead ? `${esc(name(lead))} mène la danse.` : 'Égalité parfaite.'} Les points se gagnent à Qui me connaît le mieux.</p>
    <ul class="facts">
      <li><span class="f-n">${sc.agree === null ? '?' : sc.agree + ' %'}</span><span>d’accord en moyenne sur ${plural(sc.whoCount, 'partie')} de Qui de nous deux</span></li>
      <li><span class="f-n">${sc.compat === null ? '?' : sc.compat + ' %'}</span><span>de compatibilité en moyenne sur ${plural(sc.wyrCount, 'partie')} de Tu préfères</span></li>
      <li><span class="f-n">${sc.streak}</span><span>${sc.streak > 1 ? 'jours' : 'jour'} d’affilée à répondre tous les deux à la question du jour</span></li>
      <li><span class="f-n">${sc.days}</span><span>${sc.days > 1 ? 'questions du jour ouvertes' : 'question du jour ouverte'} en tout</span></li>
      <li><span class="f-n">${sc.knowCount}</span><span>${sc.knowCount > 1 ? 'parties' : 'partie'} de Qui me connaît le mieux</span></li>
    </ul>`);
}

// ---------- Réglages ----------
let confirmReset = false;
let confirmDelete = false;
function settingsView() {
  const u = auth.user;
  const local = store.MODE === 'local';
  shell(`
    <h1 class="title">Réglages</h1>
    <form class="panel" data-action="rename">
      ${local
        ? `<label>Joueur 1<input name="p1" required maxlength="20" value="${esc(name('p1'))}"></label>
           <label>Joueur 2<input name="p2" required maxlength="20" value="${esc(name('p2'))}"></label>`
        : `<label>Mon prénom<input name="${me()}" required maxlength="20" value="${esc(name(me()))}"></label>`}
      <button class="btn primary" type="submit">Enregistrer</button>
    </form>
    <div class="panel">
      ${local
        ? '<p class="hint">Mode un seul téléphone : les données restent sur cet appareil.</p>'
        : `<p class="hint">Connecté avec ${esc(u?.email)}</p>
           ${store.coupleCode() ? `<p class="hint">Code de votre couple : <b class="code-inline">${esc(store.coupleCode())}</b></p>` : ''}
           <button class="btn line" data-action="logout">Me déconnecter</button>`}
      <a class="btn line" href="#confidentialite">Confidentialité</a>
    </div>
    <div class="panel">
      ${local
        ? (confirmReset
          ? `<p><b>Effacer toutes vos parties, dates, souvenirs et réponses ? C’est définitif.</b></p><div class="stack"><button class="btn danger" data-action="reset-yes">Tout effacer</button><button class="btn line" data-action="reset-no">Annuler</button></div>`
          : '<button class="btn danger line" data-action="reset-ask">Effacer toutes les données</button>')
        : (confirmDelete
          ? `<form class="stack" data-action="delete-account">
              <p><b>Supprimer ton compte ?</b> Tu quittes le couple et ton compte est effacé définitivement. Si ${esc(name(other(me())))} est déjà parti, toutes vos données sont aussi effacées.</p>
              <label>Confirme avec ton mot de passe<input type="password" name="password" required autocomplete="current-password"></label>
              <button class="btn danger" type="submit">Supprimer définitivement</button>
              <button type="button" class="btn line" data-action="delete-no">Annuler</button>
            </form>`
          : '<button class="btn danger line" data-action="delete-ask">Supprimer mon compte</button>')}
    </div>`);
}

// ---------- Actions ----------
const actions = {
  async 'create-couple'(el) {
    el.disabled = true;
    auth.error = '';
    try { await store.createCouple(); burst(window.innerWidth / 2, 200, 26); } catch (e) { auth.error = store.message(e); render(); }
  },
  async 'join-code'(form) {
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    auth.error = '';
    try {
      await store.joinCouple(new FormData(form).get('code'));
      burst(window.innerWidth / 2, 200, 30);
    } catch (e) {
      auth.error = store.message(e);
      render();
    }
  },
  'share-code'() { shareCode(); },
  'copy-code'() { shareCode(true); },
  retry() { location.reload(); },
  ...nousActions,
  ...souvenirsActions,
  ...agendaActions,
  ...liveActions,
  'delete-ask'() { confirmDelete = true; render(); },
  'delete-no'() { confirmDelete = false; render(); },
  async 'delete-account'(form) {
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await store.deleteAccount(new FormData(form).get('password'));
      confirmDelete = false;
      location.hash = '';
    } catch (e) {
      auth.error = store.message(e);
      btn.disabled = false;
      render();
    }
  },
  setup(form) {
    const f = new FormData(form);
    const p1 = f.get('p1').trim(), p2 = f.get('p2').trim();
    if (!p1 || !p2) return;
    update((s) => { s.players = { p1: { name: p1 }, p2: { name: p2 } }; s.me = 'p1'; });
    burst(window.innerWidth / 2, window.innerHeight / 3, 30);
  },
  async auth(form) {
    const f = new FormData(form);
    const email = (f.get('email') || '').trim();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    auth.error = '';
    authMsg = '';
    try {
      if (authMode === 'in') await store.signIn(email, f.get('password'));
      else if (authMode === 'up') await store.signUp(f.get('name').trim(), email, f.get('password'));
      else { await store.resetPassword(email); authMsg = 'Lien envoyé. Regarde tes e-mails.'; authMode = 'in'; render(); }
    } catch (e) {
      auth.error = store.message(e);
      render();
    }
  },
  'auth-mode'(el) { authMode = el.dataset.m; authMsg = ''; auth.error = ''; render(); },
  async logout() { await store.signOut(); location.hash = ''; },
  rename(form) {
    const f = new FormData(form);
    update((s) => {
      for (const p of ['p1', 'p2']) {
        const v = (f.get(p) || '').trim();
        if (v && s.players?.[p]) s.players[p].name = v;
      }
    });
    toast('Enregistré');
  },
  switch() {
    store.setMe(other(me()));
    toast(`À toi, ${name(me())}`);
  },
  'switch-to'(el) {
    store.setMe(el.dataset.p);
    toast(`À toi, ${name(me())}`);
  },
  'daily-pick'(el) {
    dailyPick = Number(el.dataset.c);
    const form = el.closest('form');
    form.querySelectorAll('.opt').forEach((b, i) => { b.classList.toggle('chosen', i === dailyPick); b.setAttribute('aria-checked', String(i === dailyPick)); });
    form.querySelector('[type=submit]').disabled = false;
    burst(tap.x, tap.y, 6);
  },
  'daily-answer'(form) {
    const k = dayKey();
    const q = dailyQ(getState().daily[k], k);
    const note = (new FormData(form).get('answer') || '').trim();
    let answer;
    if (q.o) {
      if (dailyPick === null) return;
      answer = note ? { c: dailyPick, note } : { c: dailyPick };
    } else {
      if (!note) return;
      answer = note;
    }
    dailyPick = null;
    const r = form.querySelector('[type=submit]').getBoundingClientRect();
    burst(r.left + r.width / 2, r.top, 18);
    update((s) => {
      s.daily[k] ||= { text: q.text, ...(q.o ? { o: q.o } : {}), answers: {} };
      s.daily[k].answers[s.me] = answer;
    });
  },
  'wyr-new'() {
    const s = { id: uid(), v: 3, game: 'wyr', createdAt: Date.now(), items: pickFresh('wyr', WYR.length, WYR_LEN), answers: { p1: [], p2: [] } };
    update((st) => { st.sessions.push(s); });
    goSession('wyr', s.id);
  },
  'wyr-pick'(el) {
    burst(tap.x, tap.y, 10);
    partnerAhead(el.dataset.id);
    el.classList.add('chosen');
    setTimeout(() => update((st) => {
      const s = st.sessions.find((x) => x.id === el.dataset.id);
      const arr = (s.answers[st.me] ||= []);
      if (arr.length < s.items.length) arr.push(Number(el.dataset.c));
    }), reduceMotion ? 0 : 260);
  },
  'who-new'() {
    const s = { id: uid(), v: 3, game: 'who', createdAt: Date.now(), items: pickFresh('who', WHO.length, WHO_LEN), answers: { p1: [], p2: [] }, seen: {} };
    update((st) => { st.sessions.push(s); });
    goSession('who', s.id);
  },
  'who-pick'(el) {
    burst(tap.x, tap.y, 12);
    partnerAhead(el.dataset.id);
    el.classList.add('chosen');
    setTimeout(() => update((st) => {
      const s = st.sessions.find((x) => x.id === el.dataset.id);
      const arr = (s.answers[st.me] ||= []);
      if (arr.length < s.items.length) arr.push(el.dataset.p);
    }), reduceMotion ? 0 : 320);
  },
  'ready-daily'() {
    const k = dayKey();
    if (store.MODE === 'local') {
      store.setField(['daily', k, 'revealedAt'], Date.now());
      store.setField(['daily', k, 'revealed'], true);
      return;
    }
    store.setField(['daily', k, 'ready', me()], Date.now());
    const d = getState().daily[k];
    if (fresh(d?.ready?.[other(me())])) { store.setField(['daily', k, 'revealedAt'], Date.now()); store.setField(['daily', k, 'revealed'], true); }
  },
  'ready-session'(el) {
    const id = el.dataset.id;
    update((st) => {
      const x = st.sessions.find((y) => y.id === id);
      if (!x) return;
      x.ready ||= {};
      x.ready[st.me] = Date.now();
      if (store.MODE === 'local' || fresh(x.ready[other(st.me)])) { x.revealed = true; x.revealedAt = Date.now(); }
    });
  },
  nudge(el) { sendNudge(el.dataset.kind, el.dataset.href || ''); },
  'sess-del'(el) { deleteSession(el.dataset.id); },
  'flash-next'() { clearTimeout(flashT); flash = null; render(); },
  ...canapeActions,
  'who-reveal'(el) {
    const sx = getState().sessions.find((x) => x.id === el.dataset.id);
    if (sx?.v === 2) {
      const i = sx.rv?.i || 0;
      update((st) => { const x = st.sessions.find((y) => y.id === sx.id); x.rv = { i, shown: true }; });
      if (sx.answers.p1[i] === sx.answers.p2[i]) setTimeout(() => burstOn('.reveal-duo', 26), 450);
      return;
    }
    const r = revealOf(el.dataset.id);
    r.shown = true;
    render();
    const s = getState().sessions.find((x) => x.id === el.dataset.id);
    if (s.answers.p1[r.i] === s.answers.p2[r.i]) setTimeout(() => burstOn('.reveal-duo', 26), 450);
  },
  'who-next'(el) {
    const id = el.dataset.id;
    const sx = getState().sessions.find((x) => x.id === id);
    if (sx?.v === 2) {
      const i = sx.rv?.i || 0;
      update((st) => {
        const x = st.sessions.find((y) => y.id === id);
        x.rv = i + 1 < x.items.length ? { i: i + 1, shown: false } : { i, shown: true, done: true };
        if (!x.rv.done) return;
        x.seen = { p1: true, p2: true };
      });
      return;
    }
    const r = revealOf(id);
    const s = getState().sessions.find((x) => x.id === id);
    if (r.i + 1 < s.items.length) { r.i++; r.shown = false; render(); return; }
    delete reveals[id];
    if (s.seen?.[me()]) { render(); return; }
    update((st) => {
      const x = st.sessions.find((y) => y.id === id);
      x.seen ||= {};
      x.seen[st.me] = true;
      if (store.MODE === 'local') x.seen[other(st.me)] = true; // sur un seul téléphone, on regarde ensemble
    });
  },
  'who-replay'(el) {
    const sx = getState().sessions.find((x) => x.id === el.dataset.id);
    if (sx?.v === 2) { counted.add(`s-${sx.id}`); update((st) => { const x = st.sessions.find((y) => y.id === sx.id); x.rv = { i: 0, shown: false }; }); return; }
    reveals[el.dataset.id] = { i: 0, shown: false };
    render();
  },
  'know-new'(el) {
    const s = { id: uid(), v: 3, game: 'know', createdAt: Date.now(), subject: el.dataset.subject, items: pickFresh('know', KNOW.length, KNOW_LEN), answers: { subject: [], guess: [] } };
    update((st) => { st.sessions.push(s); });
    goSession('know', s.id);
  },
  'know-pick'(el) {
    burst(tap.x, tap.y, 10);
    { const sx = getState().sessions.find((x) => x.id === el.dataset.id); if (sx && me() !== sx.subject) partnerAhead(sx.id, 'guess'); }
    el.classList.add('chosen');
    setTimeout(() => update((st) => {
      const s = st.sessions.find((x) => x.id === el.dataset.id);
      const key = st.me === s.subject ? 'subject' : 'guess';
      if (key === 'guess' && s.answers.subject.length < s.items.length) return;
      if (s.answers[key].length < s.items.length) s.answers[key].push(Number(el.dataset.c));
    }), reduceMotion ? 0 : 260);
  },
  'wheel-preset'(el) { wheelPreset = el.dataset.id; wheelRot = 0; render(); },
  'wheel-spin'() { spinWheel(); },
  'wheel-add'(form) {
    const v = new FormData(form).get('opt').trim();
    if (!v) return;
    const opts = [...wheelOptions(wheelPreset), v];
    update((s) => { s.wheels[wheelPreset] = opts; });
  },
  'wheel-del'(el) {
    const opts = wheelOptions(wheelPreset).filter((_, i) => i !== Number(el.dataset.i));
    update((s) => { if (opts.length) s.wheels[wheelPreset] = opts; else delete s.wheels[wheelPreset]; });
  },
  'wheel-reset'() { update((s) => { delete s.wheels[wheelPreset]; }); },
  'reset-ask'() { confirmReset = true; render(); },
  'reset-no'() { confirmReset = false; render(); },
  'reset-yes'() { confirmReset = false; location.hash = ''; store.resetAll(); },
};

let lock = false; // une seule réponse par question, même en tapant vite
app.addEventListener('click', (e) => {
  tap = { x: e.clientX, y: e.clientY };
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'FORM') return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  if (el.dataset.action.endsWith('-pick')) {
    if (lock) return;
    lock = true;
    setTimeout(() => { lock = false; }, 500);
  }
  fn(el, e);
});
app.addEventListener('change', (e) => {
  const fn = actions[e.target.dataset?.change];
  if (fn) fn(e.target, e);
});
const NO_RESET = ['auth', 'join-code', 'delete-account', 'setup', 'rename'];
app.addEventListener('submit', (e) => {
  e.preventDefault();
  const fn = actions[e.target.dataset.action];
  if (!fn) return;
  fn(e.target, e);
  if (!NO_RESET.includes(e.target.dataset.action)) e.target.reset(); // le formulaire envoyé repart vide
});

// ---------- Navigation (#daily, #wyr, #wyr-<id>, #know-<id>, #wheel, #scores, #reglages) ----------
function render() {
  if (spinning) return;
  if (!auth.ready) return splashView();
  if (store.MODE === 'firebase') {
    if (!auth.user) return loginView();
    if (auth.needPair) return pairView();
    if (!auth.joined) return auth.error ? blockedView() : splashView();
    if (auth.waiting) return waitPartnerView();
  }
  const s = getState();
  if (!s.players?.p1) return setupView();

  const hash = location.hash.replace(/^#/, '');
  const route = hash.split('-')[0];
  const id = hash.split('-').slice(1).join('-');
  if (route !== 'reglages') { confirmReset = false; confirmDelete = false; }
  const findSession = (game) => s.sessions.find((x) => x.id === id && x.game === game);

  switch (route) {
    case 'daily': return dailyView();
    case 'wyr': { const ss = id && findSession('wyr'); return ss ? wyrPlay(ss) : wyrList(); }
    case 'who': { const ss = id && findSession('who'); return ss ? whoPlay(ss) : whoList(); }
    case 'know': { const ss = id && findSession('know'); return ss ? knowPlay(ss) : knowList(); }
    case 'go': return quickStart(id);
    case 'canape': return canapeView();
    case 'wheel': return wheelView();
    case 'scores': return scoresView();
    case 'reglages': return settingsView();
    case 'jouer': return playView();
    case 'nous': return nousView();
    case 'agenda': return agendaView(id);
    case 'soiree': return liveView();
    case 'tier': return tierHubView(id);
    case 'souvenirs': return souvenirsView();
    case 'confidentialite': return privacyView();
    default: return todayView();
  }
}

const helpers = {
  esc, name, color, heart, avatar, shell, getState, update, me, other, dayKey, formatDate, dailyText,
  isMyTurn, isDone, needsGate, countdown, confirmBox, portraitBlock, sessionTitle, computeScores, burst, burstOn, toast, uid, render, store, todayAgenda, homeAgenda, sendNudge, liveBanner, sessionCard,
  get tap() { return tap; },
};
initCoupleViews(helpers);
initAgendaViews(helpers);
initLiveViews(helpers);
initCanapeViews(helpers);
window.addEventListener('hashchange', render);
// À minuit pile, l'app passe au nouveau jour (question, humeur…) même si elle reste ouverte
let lastDay = dayKey();
setInterval(() => { if (dayKey() !== lastDay) { lastDay = dayKey(); render(); } }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && dayKey() !== lastDay) { lastDay = dayKey(); render(); } });
window.addEventListener('online', render);
window.addEventListener('offline', render);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* non disponible ici */ }
}
subscribe(render);
subscribe(() => { checkNudge(); checkReveals(); liveTick(); });
// Présence : toutes les 40 s tant que l'app est ouverte, et l'écran « Prêts ? » se rafraîchit
setInterval(() => store.touchPresence(), 40000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) store.touchPresence(); });
setInterval(() => { if (document.querySelector('.gate, .presence')) render(); }, 15000);
let presenceStarted = false;
subscribe(() => { if (!presenceStarted && getState().me && store.MODE !== 'local') { presenceStarted = true; store.touchPresence(); } });
store.onPhotos(() => { const r = routeParts().route; if (r === 'souvenirs') render(); });
startSky(document.getElementById('sky'));
render();
store.init();
