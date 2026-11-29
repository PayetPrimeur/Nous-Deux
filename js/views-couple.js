// Onglets « Aujourd'hui », « Jouer », « Nous », « Souvenirs » et page Confidentialité.
// Les fonctions utilitaires sont fournies par app.js via init().

let h; // outils partagés (esc, name, color, avatar, heart, shell, getState, me, other…)
export function initCoupleViews(helpers) { h = helpers; }

// ---------- Dates ----------
export const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysBetween = (a, b) => Math.round((b - a) / 86400000);
export const nf = (n) => n.toLocaleString('fr-FR');
const plural = (n, one, many = one + 's') => `${nf(n)} ${n > 1 ? many : one}`;
const longDate = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

function ymd(from, to) {
  let y = to.getFullYear() - from.getFullYear();
  let m = to.getMonth() - from.getMonth();
  let d = to.getDate() - from.getDate();
  if (d < 0) { m--; d += new Date(to.getFullYear(), to.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  return { y, m, d };
}
function durationText(from, to) {
  const { y, m, d } = ymd(from, to);
  const parts = [];
  if (y) parts.push(plural(y, 'an'));
  if (m) parts.push(`${m} mois`);
  if (d || !parts.length) parts.push(plural(d, 'jour'));
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts.at(-1) : parts[0];
}
const inDays = (n) => (n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : `Dans ${nf(n)} jours`);

// ---------- Jalons ----------
const DAY_STEPS = [100, 200, 300, 365, 500, 700, 777, 1000, 1111, 1500, 2000, 2222, 2500, 3000, 3333, 3500, 4000, 4444, 4500, 5000, 5555, 6000, 6666, 7000, 7777, 8000, 8888, 9000, 9999, 10000];
function nextYearly(month, day, from) {
  let d = new Date(from.getFullYear(), month, day);
  if (d < from) d = new Date(from.getFullYear() + 1, month, day);
  return d;
}
// Toutes les dates (les vôtres + automatiques) entre deux jours inclus
export const AUTO_KINDS = [
  ['days', 'Les jalons de jours ensemble (1 000 jours…)'],
  ['anniv', 'Votre anniversaire de couple'],
  ['birthday', 'Vos anniversaires (depuis vos profils)'],
  ['fete', 'La Saint-Valentin'],
];
export const autoOn = (kind) => h.getState().autoDates?.[kind] !== false;
export function allEvents() {
  const s = h.getState();
  const list = [...(s.events || [])];
  const next = s.couple?.next; // ancien « prochain moment »
  if (next?.date) list.push({ id: '_next', label: next.label, date: next.date });
  return list;
}
export function datesBetween(from, to) {
  const s = h.getState();
  const out = [];
  allEvents().forEach((e) => {
    const d = parseDay(e.date);
    if (d >= from && d <= to) out.push({ ...e, date: d, key: e.date, kind: 'event' });
  });
  const since = s.couple?.since ? parseDay(s.couple.since) : null;
  const yearly = (month, day, label, kind) => {
    for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
      const d = new Date(y, month, day);
      if (d >= from && d <= to) out.push({ date: d, label: typeof label === 'function' ? label(y) : label, kind, auto: true });
    }
  };
  if (since) {
    if (autoOn('days')) {
      const steps = [...DAY_STEPS];
      for (let n = 11000; n <= 40000; n += 1000) steps.push(n);
      steps.forEach((n) => {
        const d = new Date(since); d.setDate(d.getDate() + n);
        if (d >= from && d <= to) out.push({ date: d, label: `${nf(n)} jours ensemble`, kind: 'days', auto: true });
      });
    }
    if (autoOn('anniv')) {
      yearly(since.getMonth(), since.getDate(), (y) => `${plural(y - since.getFullYear(), 'an')} ensemble`, 'anniv');
      for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'anniv' && out[i].date <= since) out.splice(i, 1);
    }
  }
  if (autoOn('fete')) yearly(1, 14, 'Saint-Valentin', 'fete');
  if (autoOn('birthday')) ['p1', 'p2'].forEach((p) => {
    const b = s.profiles?.[p]?.birthday;
    if (b) { const bd = parseDay(b); yearly(bd.getMonth(), bd.getDate(), `Anniversaire de ${h.name(p)}`, 'birthday'); }
  });
  return out.sort((a, b) => a.date - b.date || (a.time || '').localeCompare(b.time || ''));
}
export function milestones() {
  const t = today0();
  const end = new Date(t); end.setDate(end.getDate() + 400);
  return datesBetween(t, end).map((m) => ({ ...m, in: daysBetween(t, m.date) }));
}

// ---------- Humeurs ----------
export const MOODS = [
  { e: '🥰', l: 'Amour' }, { e: '😊', l: 'Joie' }, { e: '😌', l: 'Calme' },
  { e: '😴', l: 'Fatigue' }, { e: '😤', l: 'Agacement' }, { e: '😢', l: 'Tristesse' },
];

// ---------- Onglet Aujourd'hui ----------
export function todayView() {
  const { esc, name, color, heart, me, other, getState, dayKey, formatDate, dailyText, isMyTurn, sessionTitle } = h;
  const s = getState();
  const k = dayKey();
  const d = s.daily[k];
  const q = dailyText(d, k);
  const mine = d?.answers?.[me()];
  const both = d?.answers?.p1 && d?.answers?.p2;
  const o = other(me());
  const letterState = both ? 'open' : mine ? 'sealed' : 'todo';
  const letterNote = both ? 'Vos deux réponses sont ouvertes.' : mine ? `Ta réponse est scellée. On attend ${esc(name(o))}.` : 'Écris ta réponse, elle restera secrète.';
  const hour = new Date().getHours();
  const hello = hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';

  const since = s.couple?.since ? parseDay(s.couple.since) : null;
  const days = since ? daysBetween(since, today0()) : null;
  const ms = milestones();
  const todayMs = ms.filter((m) => m.in === 0);
  const nextMs = ms.find((m) => m.in > 0);

  const moodToday = s.moods?.[k] || {};
  const myMood = moodToday[me()];
  const theirMood = moodToday[o];

  const todo = s.sessions.filter((x) => isMyTurn(x) || (h.isDone(x) && h.needsGate(x)) || (x.game === 'who' && h.isDone(x) && !x.seen?.[me()])).slice(-5).reverse();

  h.shell(`
    <section class="today-head">
      <p class="date">${esc(formatDate(k))}</p>
      <h1 class="title">${hello} ${esc(name(me()))}</h1>
      <a href="#nous" class="days-chip">${heart()} ${days !== null && days >= 0 ? `${nf(days)} ${days > 1 ? 'jours' : 'jour'} ensemble` : 'Ajoutez votre date de début'}</a>
    </section>

    ${todayMs.filter((m) => m.auto).map((m) => `<div class="celebrate">${heart()} <span>Aujourd’hui : <b>${esc(m.label)}</b></span></div>`).join('')}
    ${h.liveBanner()}

    <a href="#daily" class="letter ${letterState}">
      <span class="seal">${heart()}</span>
      <span class="l-kicker">La question du jour</span>
      <span class="l-q">${esc(q)}</span>
      <span class="l-note">${letterNote}</span>
    </a>

    ${h.homeAgenda()}

    ${store().MODE !== 'local' ? (() => {
      const on = store().isOnline(o);
      return `<div class="presence ${on ? 'on' : ''}">
        <span class="p-dot"></span>
        <span class="p-txt">${on ? `${esc(name(o))} est dans l’app en ce moment` : `${esc(name(o))} n’est pas dans l’app`}</span>
        <button class="kiss" data-action="nudge" data-kind="kiss" aria-label="Envoyer un bisou à ${esc(name(o))}">${heart()} Bisou</button>
      </div>`;
    })() : ''}

    <section>
      <h2 class="sub">Ton humeur du jour</h2>
      <div class="moods" role="group" aria-label="Choisis ton humeur">
        ${MOODS.map((m, i) => `<button class="mood ${myMood === i ? 'on' : ''}" aria-pressed="${myMood === i}" data-action="mood" data-i="${i}"><span class="m-e">${m.e}</span><span class="m-l">${m.l}</span></button>`).join('')}
      </div>
      <p class="hint mood-other">${theirMood !== undefined
        ? `<span style="color:${color(o)}">${esc(name(o))}</span> ressent : ${MOODS[theirMood].e} ${MOODS[theirMood].l}`
        : `${esc(name(o))} n’a pas encore partagé son humeur aujourd’hui.`}</p>
    </section>

    <section>
      <h2 class="sub">À faire</h2>
      ${todo.length
        ? `<div class="pcs">${todo.map((x) => h.sessionCard(x, { showGame: true })).join('')}</div>`
        : '<p class="empty">Rien en attente. <a class="link" href="#jouer">Lancer un jeu</a></p>'}
    </section>

    ${store().MODE === 'local' ? `<p class="holder">C’est ${esc(name(me()))} qui tient le téléphone. <button class="link" data-action="switch">Passer à ${esc(name(o))}</button></p>` : ''}
  `, { back: false, cls: 'home' });
  if (todayMs.length) setTimeout(() => h.burstOn('.celebrate', 24), 400);
}
const store = () => h.store;

// ---------- Onglet Jouer ----------
// Petites illustrations des tuiles de jeux (traits fins, aux couleurs de l'app)
export const GAME_ICONS = {
  who: '<circle cx="17" cy="20" r="7"/><circle cx="31" cy="20" r="7"/><path d="M6 40c1-7 6-10 11-10s9 2 11 6M24 36c2-4 5-6 7-6 5 0 10 3 11 10"/><path d="M24 7.5c0-2 1.6-3.2 3.3-3.2s3 1.2 3 2.8c0 2.3-3 2.4-3 4.6" stroke-linecap="round"/>',
  tier: '<rect x="6" y="8" width="8" height="8" rx="2" class="f1"/><rect x="6" y="20" width="8" height="8" rx="2" class="f2"/><rect x="6" y="32" width="8" height="8" rx="2" class="f3"/><path d="M19 12h20M19 24h14M19 36h8" stroke-linecap="round"/>',
  wyr: '<path d="M24 6v36" stroke-dasharray="3 4"/><path d="M8 18l8-8M8 18l8 8M8 18h12M40 30l-8-8M40 30l-8 8M40 30H28" stroke-linecap="round" stroke-linejoin="round"/>',
  know: '<path d="M24 41s-14-8.6-18.3-16.3C3.1 20.1 4.8 12.8 11 10.6c4.3-1.5 8.8.4 11.3 4l1.7 2.4 1.7-2.4c2.5-3.6 7-5.5 11.3-4 6.2 2.2 7.9 9.5 5.3 14.1C38 32.4 24 41 24 41z"/><path d="M21 21.5c0-2 1.4-3.5 3.2-3.5s3.2 1.4 3.2 3.2c0 2.6-3.2 2.6-3.2 5.3M24.2 31v.4" stroke-linecap="round"/>',
  daily: '<rect x="6" y="11" width="36" height="26" rx="3"/><path d="M6 13l18 13 18-13" stroke-linejoin="round"/><circle cx="24" cy="26" r="4" class="f1"/>',
  wheel: '<circle cx="24" cy="25" r="16"/><path d="M24 9v32M8 25h32M12.7 13.7l22.6 22.6M35.3 13.7L12.7 36.3"/><circle cx="24" cy="25" r="3.5" class="f1"/><path d="M24 3l-3 5h6z" class="f2"/>',
  scores: '<path d="M14 8h20v8c0 6-4.5 10-10 10S14 22 14 16z"/><path d="M14 11H8c0 5 3 8 7 8M34 11h6c0 5-3 8-7 8M24 26v7M16 40h16M18 40c0-4 2.7-7 6-7s6 3 6 7" stroke-linecap="round"/>',
};
export function playView() {
  const { esc, name, getState, isMyTurn, computeScores } = h;
  const s = getState();
  const pending = (game) => s.sessions.filter((x) => x.game === game && (isMyTurn(x) || (h.isDone(x) && h.needsGate(x)))).length;
  const sc = computeScores();
  const tierCount = (s.tierlists || []).length;
  const tile = (href, key, title, sub, badge = 0) => `
    <a href="${href}" class="tile2 t-${key}">
      ${badge ? `<span class="t2-badge">${badge > 1 ? badge : 'À toi'}</span>` : ''}
      <svg class="t2-ic" viewBox="0 0 48 48" aria-hidden="true">${GAME_ICONS[key]}</svg>
      <span class="t2-title">${title}</span>
      <span class="t2-sub">${sub}</span>
    </a>`;
  h.shell(`
    <h1 class="title">Ce soir, on joue à…</h1>
    ${h.liveBanner()}
    ${h.getState().live?.kind !== 'tier' && h.getState().live && h.getState().live.status !== 'done' ? '' : `<a href="#soiree" class="live-card" data-action="${h.getState().live?.kind === 'tier' ? 'soiree-new' : ''}">
      <span class="lc-kicker">En direct, à deux</span>
      <span class="lc-title">Soirée à deux</span>
      <span class="lc-desc">20 minutes en même temps sur vos deux téléphones : paris, débats, tier list… et un gage pour le perdant.</span>
      <span class="btn primary">Lancer une soirée</span>
    </a>`}
    <div class="tiles2">
      ${tile('#who', 'who', 'Qui de nous deux', '10 questions', pending('who'))}
      ${tile('#tier', 'tier', 'Tier list', tierCount ? `${tierCount} enregistrée${tierCount > 1 ? 's' : ''}` : 'De S à F, ensemble')}
      ${tile('#wyr', 'wyr', 'Tu préfères', '8 dilemmes', pending('wyr'))}
      ${tile('#know', 'know', 'Qui me connaît', 'L’un répond, l’autre devine', pending('know'))}
      ${tile('#daily', 'daily', 'Question du jour', 'Une par jour')}
      ${tile('#wheel', 'wheel', 'La roue', 'Elle décide pour vous')}
    </div>
    <a href="#scores" class="scores-row">
      <svg class="t2-ic sm" viewBox="0 0 48 48" aria-hidden="true">${GAME_ICONS.scores}</svg>
      <span><b>Tableau des scores</b><br><span class="hint">${esc(name('p1'))} ${sc.pts.p1}, ${esc(name('p2'))} ${sc.pts.p2}</span></span>
      <span class="chev">›</span>
    </a>
  `, { back: false });
}

// ---------- Onglet Nous ----------
let counterMode = 0; // 0 jours, 1 durée, 2 secondes
let nousEdit = null;
export const PROFILE_FIELDS = [
  ['nick', 'Surnom'],
  ['birthday', 'Anniversaire', 'date'],
  ['food', 'Plat préféré'],
  ['color', 'Couleur préférée'],
  ['sizes', 'Tailles (vêtements, chaussures, bague)'],
  ['gifts', 'Idées cadeaux'],
];

export function liveCounterText() {
  const since = h.getState().couple?.since;
  if (!since) return '';
  const start = parseDay(since);
  if (counterMode === 2) return nf(Math.max(0, Math.floor((Date.now() - start) / 1000)));
  return '';
}

export function nousView() {
  const { esc, name, color, heart, avatar, getState, me, computeScores } = h;
  const s = getState();
  const c = s.couple || {};
  const since = c.since ? parseDay(c.since) : null;
  const t = today0();
  const days = since ? daysBetween(since, t) : null;
  const ms = milestones().slice(0, 4);
  const sc = computeScores();
  const canEdit = (p) => store().MODE === 'local' || p === me();
  const todayKeyStr = h.dayKey();

  let counter;
  if (!since || nousEdit === 'since') {
    counter = `
      <form class="panel center-form" data-action="set-since">
        <p class="kicker">Depuis quand êtes-vous ensemble ?</p>
        <input type="date" name="since" required max="${todayKeyStr}" value="${esc(c.since || '')}" aria-label="Date de début">
        <button class="btn primary" type="submit">Enregistrer</button>
        ${since ? '<button type="button" class="link" data-action="nous-edit" data-e="">Annuler</button>' : ''}
      </form>`;
  } else {
    const big = counterMode === 0 ? nf(days) : counterMode === 1 ? durationText(since, t) : liveCounterText();
    const unit = counterMode === 0 ? (days > 1 ? 'jours ensemble' : 'jour ensemble') : counterMode === 1 ? 'ensemble' : 'secondes ensemble';
    counter = `
      <button class="counter mode-${counterMode}" data-action="counter-mode" aria-label="Changer l’affichage du compteur">
        <span class="c-big" id="live">${big}</span>
        <span class="c-unit">${unit}</span>
        <span class="c-since">depuis le ${longDate(since)}</span>
      </button>
      <p class="hint center">Touche le compteur pour changer d’affichage. <button class="link" data-action="nous-edit" data-e="since">Modifier la date</button></p>`;
  }

  const dates = (c.dates || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const timeline = [
    ...(since ? [{ id: '_since', label: 'Le début de notre histoire', date: c.since, fixed: true }] : []),
    ...dates,
  ].sort((a, b) => a.date.localeCompare(b.date));

  const profile = (p) => {
    const pr = s.profiles?.[p] || {};
    if (nousEdit === `profile-${p}`) {
      return `<form class="panel" data-action="set-profile" data-p="${p}">
        <p class="kicker" style="color:${color(p)}">${esc(name(p))}</p>
        ${PROFILE_FIELDS.map(([k, l, type]) => `<label>${l}<input name="${k}" ${type ? `type="${type}"` : 'maxlength="80"'} value="${esc(pr[k] || '')}"></label>`).join('')}
        <div class="row-btns"><button class="btn primary" type="submit">Enregistrer</button><button type="button" class="btn line" data-action="nous-edit" data-e="">Annuler</button></div>
      </form>`;
    }
    const filled = PROFILE_FIELDS.filter(([k]) => pr[k]);
    return `<div class="pcard" style="--c:${color(p)}">
      <div class="p-head">${avatar(p, 'lg')}<div><b>${esc(name(p))}</b>${pr.nick ? `<span class="hint">« ${esc(pr.nick)} »</span>` : ''}</div></div>
      ${filled.filter(([k]) => k !== 'nick').map(([k, l, type]) => `<p class="p-line"><span>${l}</span>${esc(type === 'date' ? shortDate(parseDay(pr[k])) : pr[k])}</p>`).join('') || '<p class="hint">Rien pour l’instant.</p>'}
      ${canEdit(p) ? `<button class="link" data-action="nous-edit" data-e="profile-${p}">${filled.length ? 'Modifier' : 'Remplir'} ${p === me() ? 'mon profil' : 'son profil'}</button>` : ''}
    </div>`;
  };

  h.shell(`
    <section class="names">
      <h1><span style="color:${color('p1')}">${esc(name('p1'))}</span><span class="amp">&amp;</span><span style="color:${color('p2')}">${esc(name('p2'))}</span></h1>
    </section>

    ${counter}

    <section>
      <h2 class="sub">Les prochaines dates</h2>
      ${ms.length ? `<ul class="facts ms-list">${ms.map((m) => `<li class="${m.in === 0 ? 'today' : ''}"><span class="f-n">${m.in === 0 ? heart() : nf(m.in)}</span><span><b>${esc(m.label)}</b><br>${m.in === 0 ? 'C’est aujourd’hui !' : `${m.in === 1 ? 'demain' : `dans ${m.in} jours`}, le ${shortDate(m.date)}`}${m.time ? ` à ${esc(m.time)}` : ''}</span></li>`).join('')}</ul>` : '<p class="empty">Rien de prévu pour l’instant.</p>'}
      <a class="btn line" href="#agenda">Ajouter ou modifier des dates</a>
    </section>

    <section>
      <h2 class="sub">Notre histoire</h2>
      ${timeline.length ? `<ol class="timeline">${timeline.map((e) => `
        <li><span class="t-dot">${heart()}</span><div><span class="t-date">${longDate(parseDay(e.date))}</span><span class="t-label">${esc(e.label)}</span></div>
        ${e.fixed ? '' : `<button class="x" data-action="del-date" data-id="${e.id}" aria-label="Supprimer ${esc(e.label)}">×</button>`}</li>`).join('')}</ol>` : '<p class="empty">Ajoutez les grandes dates de votre histoire.</p>'}
      ${nousEdit === 'date'
        ? `<form class="panel" data-action="add-date">
            <label>Le moment<input name="label" required maxlength="50" placeholder="Premier voyage ensemble"></label>
            <label>La date<input type="date" name="date" required max="${todayKeyStr}"></label>
            <div class="row-btns"><button class="btn primary" type="submit">Ajouter</button><button type="button" class="btn line" data-action="nous-edit" data-e="">Annuler</button></div>
            <div class="chips suggest">${['Premier rendez-vous', 'Premier bisou', 'Premier « je t’aime »', 'Premier voyage', 'On emménage ensemble', 'Fiançailles'].map((x) => `<button type="button" class="chip" data-action="suggest-date" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
          </form>`
        : '<button class="btn line" data-action="nous-edit" data-e="date">Ajouter une date</button>'}
    </section>

    <section>
      <h2 class="sub">Nos chiffres</h2>
      <ul class="facts">
        <li><span class="f-n">${sc.streak}</span><span>${sc.streak > 1 ? 'jours' : 'jour'} d’affilée à répondre tous les deux à la question du jour</span></li>
        <li><span class="f-n">${sc.days}</span><span>${sc.days > 1 ? 'questions du jour ouvertes' : 'question du jour ouverte'} ensemble</span></li>
        <li><span class="f-n">${sc.sameDays}</span><span>${sc.sameDays > 1 ? 'questions du jour' : 'question du jour'} où vous avez répondu pareil</span></li>
        <li><span class="f-n">${sc.agree === null ? '?' : sc.agree + ' %'}</span><span>d’accord en moyenne à Qui de nous deux</span></li>
        <li><span class="f-n">${sc.compat === null ? '?' : sc.compat + ' %'}</span><span>de compatibilité à Tu préfères</span></li>
        <li><span class="f-n">${(s.memories || []).length}</span><span>souvenirs dans le bocal</span></li>
        <li><span class="f-n">${store().getPhotos().length}</span><span>photos dans votre album</span></li>
      </ul>
    </section>

    <section>
      <h2 class="sub">Nos petits profils</h2>
      <div class="profiles">${profile('p1')}${profile('p2')}</div>
    </section>
  `, { back: false, cls: 'nous' });
}

export const nousActions = {
  'counter-mode'() { counterMode = (counterMode + 1) % 3; h.render(); },
  'nous-edit'(el) { nousEdit = el.dataset.e || null; h.render(); },
  'set-since'(form) {
    const v = new FormData(form).get('since');
    if (!v) return;
    nousEdit = null;
    h.update((s) => { s.couple ||= {}; s.couple.since = v; });
    h.burst(window.innerWidth / 2, 220, 30);
  },
  'set-next'(form) {
    const f = new FormData(form);
    nousEdit = null;
    h.update((s) => { s.couple ||= {}; s.couple.next = { label: f.get('label').trim(), date: f.get('date') }; });
  },
  'clear-next'() { nousEdit = null; h.update((s) => { if (s.couple) delete s.couple.next; }); },
  'add-date'(form) {
    const f = new FormData(form);
    nousEdit = null;
    h.update((s) => { s.couple ||= {}; (s.couple.dates ||= []).push({ id: h.uid(), label: f.get('label').trim(), date: f.get('date') }); });
    h.toast('Date ajoutée');
  },
  'suggest-date'(el) { const i = el.closest('form').querySelector('[name=label]'); i.value = el.dataset.v; i.focus(); },
  'del-date'(el) { h.update((s) => { s.couple.dates = (s.couple.dates || []).filter((x) => x.id !== el.dataset.id); }); },
  'set-profile'(form) {
    const p = form.dataset.p;
    const f = new FormData(form);
    nousEdit = null;
    h.update((s) => {
      s.profiles ||= {};
      const pr = (s.profiles[p] ||= {});
      PROFILE_FIELDS.forEach(([k]) => { const v = (f.get(k) || '').trim(); if (v) pr[k] = v; else delete pr[k]; });
    });
    h.toast('Profil enregistré');
  },
  mood(el) {
    const i = Number(el.dataset.i);
    const k = h.dayKey();
    h.burst(h.tap.x, h.tap.y, 8);
    h.update((s) => { s.moods ||= {}; (s.moods[k] ||= {})[s.me] = i; });
  },
};

// Le compteur en secondes avance tout seul
setInterval(() => {
  if (counterMode !== 2) return;
  const el = document.getElementById('live');
  if (el) el.textContent = liveCounterText();
}, 1000);

// ---------- Onglet Souvenirs : album photo + bocal ----------
let souvTab = 'album';
let drawn = null;
let addingMemory = false;
let viewer = null;        // id de la photo ouverte en grand
let confirmPhotoDel = false;
let uploading = null;     // { done, total }
let memoryPhoto = null;   // photo compressée en attente pour un souvenir

// Compresse une image du téléphone en JPEG léger (≈ 150 à 500 Ko)
async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('Cette image ne peut pas être lue.'));
      i.src = url;
    });
    let max = 1280, q = .82, out = '';
    for (let t = 0; t < 6; t++) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', q);
      if (out.length < 600000) break;
      max = Math.round(max * .8);
      q = Math.max(.6, q - .06);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
const fileDay = (f) => h.dayKey(new Date(f.lastModified || Date.now()));
const photoDate = (p) => (p.date ? parseDay(p.date) : new Date(p.createdAt));
function monthLabel(d) {
  const s = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function souvenirsView() {
  const { esc } = h;
  h.shell(`
    <h1 class="title">Nos souvenirs</h1>
    <div class="seg" role="tablist">
      <button role="tab" aria-selected="${souvTab === 'album'}" data-action="souv-tab" data-v="album">Album</button>
      <button role="tab" aria-selected="${souvTab === 'bocal'}" data-action="souv-tab" data-v="bocal">Bocal</button>
    </div>
    ${souvTab === 'album' ? albumBlock() : bocalBlock()}
    ${viewer ? viewerBlock() : ''}
  `, { back: false });
  document.body.classList.toggle('noscroll', !!viewer);
}

// Petit « hasard » stable par photo : même inclinaison à chaque affichage
function seeded(id, n) {
  let x = 0;
  for (const ch of String(id)) x = (x * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(x) % n;
}
const handDate = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
let editingCaption = false;

function albumBlock() {
  const { esc } = h;
  const list = store().getPhotos().slice().sort((a, b) => photoDate(b) - photoDate(a) || b.createdAt - a.createdAt);
  const groups = [];
  list.forEach((p) => {
    const label = monthLabel(photoDate(p));
    if (!groups.length || groups.at(-1).label !== label) groups.push({ label, items: [] });
    groups.at(-1).items.push(p);
  });
  const tapes = ['rose', 'gold', 'lilac'];
  const pola = (p, i) => {
    const r = (seeded(p.id, 7) - 3) * 1.1;
    const wide = i % 5 === 0 && i > 0;
    return `
      <button class="pola ${wide ? 'wide' : ''}" style="--r:${r}deg" data-action="open-photo" data-id="${p.id}" aria-label="Ouvrir la photo${p.caption ? ` : ${esc(p.caption)}` : ''}">
        <span class="tape ${tapes[seeded(p.id + 't', 3)]}" style="--t:${(seeded(p.id + 'r', 9) - 4) * 2}deg"></span>
        <img src="${p.data}" alt="" loading="lazy" decoding="async">
        <span class="pola-cap">${esc(p.caption || handDate(photoDate(p)))}</span>
      </button>`;
  };
  return `
    <label class="btn primary file-btn ${uploading ? 'busy' : ''}">
      ${uploading ? `Ajout de la photo ${uploading.done + 1} sur ${uploading.total}…` : 'Coller de nouvelles photos'}
      <input type="file" accept="image/*" multiple data-change="add-photos" ${uploading ? 'disabled' : ''}>
    </label>
    ${groups.length ? groups.map((g, gi) => `
      <section class="page" style="--pr:${gi % 2 ? .6 : -.5}deg">
        <h2 class="page-title">${esc(g.label)} ${h.heart()}</h2>
        <div class="polas">${g.items.map(pola).join('')}</div>
        <span class="page-count">${g.items.length} souvenir${g.items.length > 1 ? 's' : ''}</span>
      </section>`).join('')
      : `<section class="page empty-page">
          <h2 class="page-title">Notre album ${h.heart()}</h2>
          <div class="pola ghost" style="--r:-3deg"><span class="tape rose" style="--t:-4deg"></span><span class="ghost-img"></span><span class="pola-cap">Votre première photo ici</span></div>
          <p class="hand-note">Collez-y vos plus beaux moments à deux.</p>
        </section>`}`;
}

function viewerBlock() {
  const { esc, name, color } = h;
  const list = store().getPhotos().slice().sort((a, b) => photoDate(b) - photoDate(a) || b.createdAt - a.createdAt);
  const i = list.findIndex((p) => p.id === viewer);
  if (i < 0) { viewer = null; return ''; }
  const p = list[i];
  const mem = (h.getState().memories || []).find((m) => m.photoId === p.id);
  const cap = p.caption || mem?.text || '';
  return `
    <div class="viewer" role="dialog" aria-label="Photo">
      <div class="v-top">
        <button class="v-btn" data-action="close-photo" aria-label="Fermer">×</button>
        <span class="v-count">${i + 1} / ${list.length}</span>
        <span class="v-spacer"></span>
      </div>
      <div class="v-img" data-swipe="1">
        ${i > 0 ? `<button class="v-nav prev" data-action="nav-photo" data-id="${list[i - 1].id}" aria-label="Photo précédente">‹</button>` : ''}
        <figure class="v-pola" style="--r:${(seeded(p.id, 7) - 3) * .6}deg">
          <span class="tape gold" style="--t:-3deg"></span>
          <img src="${p.data}" alt="">
          ${editingCaption
            ? `<form class="cap-form" data-action="save-caption" data-id="${p.id}"><input name="caption" maxlength="80" value="${esc(p.caption || '')}" placeholder="Écris une légende…" aria-label="Légende"><button class="btn primary" type="submit">OK</button></form>`
            : `<figcaption>${cap ? esc(cap) : `<span class="cap-empty">${handDate(photoDate(p))}</span>`}</figcaption>`}
        </figure>
        ${i < list.length - 1 ? `<button class="v-nav next" data-action="nav-photo" data-id="${list[i + 1].id}" aria-label="Photo suivante">›</button>` : ''}
      </div>
      <div class="v-info">
        <p class="hint">${handDate(photoDate(p))}, collée par <span style="color:${color(p.by)}">${esc(name(p.by))}</span></p>
        ${!editingCaption ? `<button class="link" data-action="edit-caption">${p.caption ? 'Modifier la légende' : 'Écrire une légende'}</button>` : ''}
        ${confirmPhotoDel
          ? `<div class="row-btns"><button class="btn danger" data-action="del-photo" data-id="${p.id}">Supprimer</button><button class="btn line" data-action="del-photo-no">Garder</button></div>`
          : '<button class="link danger-link" data-action="del-photo-ask">Retirer cette photo de l’album</button>'}
      </div>
    </div>`;
}

function bocalBlock() {
  const { esc, name, color, me } = h;
  const list = (h.getState().memories || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
  const pick = drawn && list.find((m) => m.id === drawn);
  const photoOf = (m) => m.photoId && store().getPhotos().find((p) => p.id === m.photoId);
  const pickPhoto = pick && photoOf(pick);
  return `
    <p class="lead">Glissez-y les petits moments à ne pas oublier. Un soir de pluie, piochez-en un au hasard.</p>
    <div class="jar-zone">
      <button class="jar" data-action="draw-memory" ${list.length ? '' : 'disabled'} aria-label="Piocher un souvenir">
        <svg viewBox="0 0 120 140" aria-hidden="true"><path class="jar-lid" d="M34 10h52v14H34z"/><path class="jar-body" d="M38 24h44v10c14 6 20 18 20 32v48c0 12-8 20-20 20H38c-12 0-20-8-20-20V66c0-14 6-26 20-32z"/>
        ${list.slice(0, 14).map((_, i) => `<path class="jar-h" transform="translate(${28 + (i * 23) % 60} ${118 - Math.floor(i / 3) * 14}) scale(.55)" d="M12 21s-6.7-4.3-9.3-8.1C.9 10.3 1.6 6.4 4.9 5.2c2.3-.8 4.6.2 5.9 2.1l1.2 1.6 1.2-1.6c1.3-1.9 3.6-2.9 5.9-2.1 3.3 1.2 4 5.1 2.2 7.7C18.7 16.7 12 21 12 21z" style="fill:${i % 2 ? 'var(--gold)' : 'var(--rose)'}"/>`).join('')}</svg>
        <span>${list.length ? 'Piocher un souvenir' : 'Le bocal est vide'}</span>
      </button>
      ${pick ? `<article class="answer drawn" style="--c:${color(pick.by)}">
        ${pickPhoto ? `<button class="mem-ph" data-action="open-photo" data-id="${pickPhoto.id}"><img src="${pickPhoto.data}" alt=""></button>` : ''}
        <p>${esc(pick.text)}</p><span class="sign">${pick.date ? longDate(parseDay(pick.date)) + ', ' : ''}glissé par ${esc(name(pick.by))}</span></article>` : ''}
    </div>

    ${addingMemory
      ? `<form class="write" data-action="add-memory">
          <textarea name="text" rows="4" required maxlength="500" placeholder="Le jour où on a raté le train et fini à la plage…"></textarea>
          <label>Quand ? (facultatif)<input type="date" name="date" max="${h.dayKey()}"></label>
          <label class="btn line file-btn">${memoryPhoto ? 'Photo ajoutée, changer' : 'Ajouter une photo (facultatif)'}<input type="file" accept="image/*" data-change="memory-photo"></label>
          ${memoryPhoto ? `<img class="mem-preview" src="${memoryPhoto.data}" alt="">` : ''}
          <div class="row-btns"><button class="btn primary" type="submit">Glisser dans le bocal</button><button type="button" class="btn line" data-action="memory-form" data-v="0">Annuler</button></div>
        </form>`
      : '<button class="btn primary" data-action="memory-form" data-v="1">Ajouter un souvenir</button>'}

    ${list.length ? `<h2 class="sub">Tous vos souvenirs</h2><ul class="recap mem-list">${list.map((m) => {
      const ph = photoOf(m);
      return `<li>
        ${ph ? `<button class="mem-thumb" data-action="open-photo" data-id="${ph.id}" aria-label="Voir la photo"><img src="${ph.data}" alt="" loading="lazy"></button>` : ''}
        <span class="r-q">${m.date ? longDate(parseDay(m.date)) : 'Sans date'}, par ${esc(name(m.by))}</span>
        <span class="r-a">${esc(m.text)}</span>
        ${m.by === me() || store().MODE === 'local' ? `<button class="link danger-link" data-action="del-memory" data-id="${m.id}">Retirer</button>` : ''}</li>`;
    }).join('')}</ul>` : ''}`;
}

export const souvenirsActions = {
  'souv-tab'(el) { souvTab = el.dataset.v; h.render(); },
  'memory-form'(el) { addingMemory = el.dataset.v === '1'; memoryPhoto = null; h.render(); },
  async 'add-photos'(input) {
    const files = [...input.files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
    input.value = '';
    if (!files.length) return;
    uploading = { done: 0, total: files.length };
    h.render();
    let failed = 0;
    for (const f of files) {
      try {
        const data = await compress(f);
        await store().addPhoto({ id: h.uid(), data, by: h.me(), date: fileDay(f), createdAt: Date.now() });
      } catch (e) {
        failed++;
      }
      uploading.done++;
      h.render();
    }
    uploading = null;
    h.render();
    if (failed) h.toast(`${failed} photo${failed > 1 ? 's' : ''} n’a pas pu être ajoutée`);
    else { h.toast(files.length > 1 ? `${files.length} photos ajoutées` : 'Photo ajoutée'); h.burst(window.innerWidth / 2, 200, 20); }
  },
  async 'memory-photo'(input) {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    try {
      memoryPhoto = { data: await compress(f), date: fileDay(f) };
    } catch (e) {
      h.toast(e.message);
    }
    // on garde le texte déjà tapé
    const form = document.querySelector('form[data-action=add-memory]');
    const keep = form && { text: form.text.value, date: form.date.value };
    h.render();
    const nf2 = document.querySelector('form[data-action=add-memory]');
    if (keep && nf2) { nf2.text.value = keep.text; nf2.date.value = keep.date; }
  },
  async 'add-memory'(form) {
    const f = new FormData(form);
    const text = f.get('text').trim();
    if (!text) return;
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const m = { id: h.uid(), text, date: f.get('date') || '', by: h.me(), createdAt: Date.now() };
    if (memoryPhoto) {
      const pid = h.uid();
      try {
        await store().addPhoto({ id: pid, data: memoryPhoto.data, by: h.me(), date: m.date || memoryPhoto.date, createdAt: Date.now() });
        m.photoId = pid;
      } catch {
        h.toast('La photo n’a pas pu être ajoutée');
      }
    }
    addingMemory = false;
    memoryPhoto = null;
    drawn = m.id;
    h.update((s) => { (s.memories ||= []).push(m); });
    h.burst(window.innerWidth / 2, 260, 22);
  },
  'draw-memory'() {
    const list = h.getState().memories || [];
    if (!list.length) return;
    let m;
    do { m = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && m.id === drawn);
    drawn = m.id;
    h.render();
    h.burstOn('.jar', 14);
  },
  'del-memory'(el) {
    if (drawn === el.dataset.id) drawn = null;
    h.update((s) => { s.memories = (s.memories || []).filter((x) => x.id !== el.dataset.id); });
  },
  'open-photo'(el) { viewer = el.dataset.id; confirmPhotoDel = false; editingCaption = false; h.render(); },
  'nav-photo'(el) { viewer = el.dataset.id; confirmPhotoDel = false; editingCaption = false; h.render(); },
  'close-photo'() { viewer = null; confirmPhotoDel = false; editingCaption = false; h.render(); },
  'edit-caption'() { editingCaption = true; h.render(); setTimeout(() => document.querySelector('.cap-form input')?.focus(), 0); },
  async 'save-caption'(form) {
    const caption = new FormData(form).get('caption').trim();
    editingCaption = false;
    try { await store().setPhotoCaption(form.dataset.id, caption); } catch { h.toast('Légende non enregistrée'); }
    h.render();
  },
  'del-photo-ask'() { confirmPhotoDel = true; h.render(); },
  'del-photo-no'() { confirmPhotoDel = false; h.render(); },
  async 'del-photo'(el) {
    const id = el.dataset.id;
    const list = store().getPhotos().slice().sort((a, b) => photoDate(b) - photoDate(a) || b.createdAt - a.createdAt);
    const i = list.findIndex((p) => p.id === id);
    viewer = list[i + 1]?.id || list[i - 1]?.id || null;
    confirmPhotoDel = false;
    try { await store().deletePhoto(id); h.toast('Photo supprimée'); } catch { h.toast('Suppression impossible pour le moment'); }
    h.render();
  },
};

// Balayer pour changer de photo, Échap pour fermer
let touchX = null;
document.addEventListener('touchstart', (e) => { if (e.target.closest('[data-swipe]')) touchX = e.touches[0].clientX; }, { passive: true });
document.addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) < 50) return;
  document.querySelector(`.v-nav.${dx < 0 ? 'next' : 'prev'}`)?.click();
});
document.addEventListener('keydown', (e) => {
  if (!viewer) return;
  if (e.key === 'Escape') souvenirsActions['close-photo']();
  if (e.key === 'ArrowRight') document.querySelector('.v-nav.next')?.click();
  if (e.key === 'ArrowLeft') document.querySelector('.v-nav.prev')?.click();
});

// ---------- Confidentialité ----------
export function privacyView() {
  h.shell(`
    <h1 class="title">Confidentialité</h1>
    <div class="legal">
      <p class="hint">Dernière mise à jour : novembre 2026</p>
      <h2 class="sub">Ce que l’app enregistre</h2>
      <p>Ton prénom, ton adresse e-mail (pour te connecter), et ce que vous créez à deux : réponses aux questions, parties, humeurs, dates, profils, souvenirs et photos de l’album.</p>
      <h2 class="sub">Qui peut le voir</h2>
      <p>Uniquement vous deux. Les données sont stockées chez Google Firebase (serveurs en Europe) et protégées par des règles qui limitent l’accès aux deux membres du couple. Elles ne sont ni vendues ni partagées.</p>
      <h2 class="sub">Publicité et suivi</h2>
      <p>L’app ne contient aucune publicité et ne suit pas ton activité dans d’autres apps ou sites.</p>
      <h2 class="sub">Tes droits</h2>
      <p>Tu peux modifier tes informations et supprimer une photo à tout moment, et supprimer ton compte depuis les Réglages : ton compte et ta place dans le couple sont alors effacés. Si vous partez tous les deux, toutes vos données et photos sont supprimées.</p>
    </div>`);
}
