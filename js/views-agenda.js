// Onglet « Agenda » : calendrier partagé + listes de choses à faire.
import { parseDay, today0, daysBetween, datesBetween, allEvents, AUTO_KINDS, autoOn } from './views-couple.js';

let h;
export function initAgendaViews(helpers) { h = helpers; }

let tab = 'cal';            // cal | todo
let month = null;           // premier jour du mois affiché
let selected = null;        // 'AAAA-MM-JJ'
let editing = null;         // null | 'new' | id d'un événement
let newDate = '';
let showAuto = false;
let listId = null;          // liste de choses à faire ouverte
let editingList = null;     // null | 'new' | id
let todoWho = '';           // '' (nous deux) | 'p1' | 'p2'

const key = (d) => h.dayKey(d);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayTitle = (d) => cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
const KIND_LABEL = { days: 'Jalon', anniv: 'Anniversaire de couple', birthday: 'Anniversaire', fete: 'Fête' };

export function agendaView(param = '') {
  // #agenda-AAAA-MM-JJ ouvre directement ce jour-là, #agenda-todo les listes, #agenda-new le formulaire
  if (param) {
    history.replaceState(null, '', '#agenda');
    if (/^\d{4}-\d{2}-\d{2}$/.test(param)) {
      tab = 'cal';
      selected = param;
      const d = parseDay(param);
      month = new Date(d.getFullYear(), d.getMonth(), 1);
    } else if (param === 'todo') tab = 'todo';
    else if (param === 'new') { tab = 'cal'; editing = 'new'; newDate = ''; }
  }
  h.shell(`
    <h1 class="title">Agenda</h1>
    <div class="seg" role="tablist">
      <button role="tab" aria-selected="${tab === 'cal'}" data-action="ag-tab" data-v="cal">Calendrier</button>
      <button role="tab" aria-selected="${tab === 'todo'}" data-action="ag-tab" data-v="todo">À faire</button>
    </div>
    ${tab === 'cal' ? calendarBlock() : todoBlock()}
  `);
}

// ---------- Calendrier ----------
function eventForm(ev) {
  const { esc } = h;
  return `
    <form class="panel" data-action="ev-save" data-id="${ev?.id || ''}">
      <p class="kicker">${ev ? 'Modifier la date' : 'Nouvelle date'}</p>
      <label>Quoi ?<input name="label" required maxlength="60" value="${esc(ev?.label || '')}" placeholder="Dîner chez mes parents"></label>
      <div class="row-btns">
        <label>Le<input type="date" name="date" required value="${esc(ev?.date || newDate || selected || h.dayKey())}"></label>
        <label>À (facultatif)<input type="time" name="time" value="${esc(ev?.time || '')}"></label>
      </div>
      <label>Note (facultatif)<input name="note" maxlength="120" value="${esc(ev?.note || '')}"></label>
      <div class="row-btns"><button class="btn primary" type="submit">Enregistrer</button><button type="button" class="btn line" data-action="ev-cancel">Annuler</button></div>
      ${ev ? `<button type="button" class="link danger-link" data-action="ev-del" data-id="${ev.id}">Supprimer cette date</button>` : ''}
    </form>`;
}

function itemRow(m, { showDate = true } = {}) {
  const { esc, heart } = h;
  const t = today0();
  const n = daysBetween(t, m.date);
  const when = n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n > 0 ? `Dans ${n} jours` : '';
  return `
    <li class="ev ${m.auto ? 'auto' : ''}">
      <span class="ev-date"><b>${m.date.getDate()}</b>${m.date.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</span>
      <span class="ev-main">
        <span class="ev-label">${m.auto ? heart('mini') + ' ' : ''}${esc(m.label)}</span>
        <span class="ev-sub">${[showDate && when, m.time, m.auto && KIND_LABEL[m.kind], m.note].filter(Boolean).map(esc).join(', ')}</span>
      </span>
      ${m.auto ? '' : `<button class="ev-edit" data-action="ev-edit" data-id="${m.id}" aria-label="Modifier ${esc(m.label)}">Modifier</button>`}
    </li>`;
}

function calendarBlock() {
  const { esc } = h;
  const t = today0();
  if (!month) month = new Date(t.getFullYear(), t.getMonth(), 1);
  const first = new Date(month);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const inMonth = datesBetween(first, last);
  const byDay = {};
  inMonth.forEach((m) => { (byDay[key(m.date)] ||= []).push(m); });
  const offset = (first.getDay() + 6) % 7; // lundi en premier
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cd empty"></span>');
  for (let d = 1; d <= last.getDate(); d++) {
    const date = new Date(month.getFullYear(), month.getMonth(), d);
    const k = key(date);
    const items = byDay[k] || [];
    cells.push(`<button class="cd ${k === key(t) ? 'today' : ''} ${k === selected ? 'sel' : ''} ${date < t ? 'past' : ''}" data-action="ag-day" data-k="${k}" aria-label="${dayTitle(date)}${items.length ? `, ${items.length} date${items.length > 1 ? 's' : ''}` : ''}">
      <span>${d}</span>${items.length ? `<i class="dots">${items.slice(0, 3).map((m) => `<b class="${m.auto ? 'a' : 'e'}"></b>`).join('')}</i>` : ''}
    </button>`);
  }

  const selDate = selected ? parseDay(selected) : null;
  const selItems = selected ? datesBetween(selDate, selDate) : [];
  const end = new Date(t); end.setDate(end.getDate() + 365);
  const upcoming = datesBetween(t, end).slice(0, 12);
  const editEv = editing && editing !== 'new' ? allEvents().find((e) => e.id === editing) : null;

  return `
    <div class="cal">
      <div class="cal-head">
        <button class="cal-nav" data-action="ag-month" data-d="-1" aria-label="Mois précédent">‹</button>
        <span>${cap(month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</span>
        <button class="cal-nav" data-action="ag-month" data-d="1" aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => `<span class="cw">${x}</span>`).join('')}${cells.join('')}</div>
      ${month.getMonth() !== t.getMonth() || month.getFullYear() !== t.getFullYear() ? '<button class="link cal-today" data-action="ag-today">Revenir à aujourd’hui</button>' : ''}
    </div>

    ${editing ? eventForm(editEv) : ''}

    ${selected && !editing ? `
      <section class="day-panel">
        <h2 class="sub">${dayTitle(selDate)}</h2>
        ${selItems.length ? `<ul class="evs">${selItems.map((m) => itemRow(m, { showDate: false })).join('')}</ul>` : '<p class="empty">Rien de prévu ce jour-là.</p>'}
        <button class="btn primary" data-action="ev-new" data-k="${selected}">Ajouter une date ce jour-là</button>
      </section>` : ''}

    ${!selected && !editing ? '<button class="btn primary" data-action="ev-new">Ajouter une date</button>' : ''}

    <section>
      <h2 class="sub">À venir</h2>
      ${upcoming.length ? `<ul class="evs">${upcoming.map((m) => itemRow(m)).join('')}</ul>` : '<p class="empty">Rien de prévu. Ajoutez votre prochaine sortie, un rendez-vous, un voyage…</p>'}
    </section>

    <section>
      <button class="link" data-action="ag-auto">${showAuto ? 'Masquer' : 'Choisir'} les dates ajoutées automatiquement</button>
      ${showAuto ? `<div class="panel auto-panel">
        ${AUTO_KINDS.map(([k, l]) => `<label class="check"><input type="checkbox" data-change="ag-auto-set" data-k="${k}" ${autoOn(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}
      </div>` : ''}
    </section>`;
}

// ---------- À faire ----------
function todoBlock() {
  const { esc, name, color, me, other, avatar } = h;
  const lists = h.getState().todos || [];
  if (!lists.find((l) => l.id === listId)) listId = lists[0]?.id || null;
  const list = lists.find((l) => l.id === listId);
  const items = list?.items || [];
  const todo = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const whoChip = (w) => (w ? `<span class="who-chip" style="--c:${color(w)}">${esc(name(w))}</span>` : '');
  const row = (i) => `
    <li class="td-row ${i.done ? 'done' : ''}">
      <button class="tick" data-action="td-toggle" data-id="${i.id}" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.text)}">${i.done ? h.heart() : ''}</button>
      <span class="td-text">${esc(i.text)}</span>
      ${whoChip(i.who)}
      <button class="x" data-action="td-del" data-id="${i.id}" aria-label="Supprimer ${esc(i.text)}">×</button>
    </li>`;

  const listForm = (l) => `
    <form class="panel" data-action="list-save" data-id="${l?.id || ''}">
      <label>${l ? 'Renommer la liste' : 'Nom de la nouvelle liste'}<input name="name" required maxlength="40" value="${esc(l?.name || '')}" placeholder="Courses, voyage à Rome, travaux…"></label>
      <div class="row-btns"><button class="btn primary" type="submit">Enregistrer</button><button type="button" class="btn line" data-action="list-cancel">Annuler</button></div>
      ${l ? `<button type="button" class="link danger-link" data-action="list-del" data-id="${l.id}">Supprimer cette liste</button>` : ''}
    </form>`;

  if (!lists.length && editingList !== 'new') {
    return `
      <div class="empty-album">${h.heart()}<p>Pas encore de liste.<br>Courses, préparatifs de voyage, petits travaux : notez tout à deux.</p></div>
      <div class="chips suggest">${['Courses', 'À faire à la maison', 'Idées de sorties', 'Films à voir'].map((x) => `<button class="chip" data-action="list-quick" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <button class="btn primary" data-action="list-new">Créer une liste</button>`;
  }

  return `
    <div class="list-tabs">
      ${lists.map((l) => {
        const left = (l.items || []).filter((i) => !i.done).length;
        return `<button class="ltab ${l.id === listId ? 'on' : ''}" data-action="list-open" data-id="${l.id}">${esc(l.name)}${left ? ` <small>${left}</small>` : ''}</button>`;
      }).join('')}
      <button class="ltab add" data-action="list-new" aria-label="Nouvelle liste">+</button>
    </div>
    ${editingList ? listForm(editingList === 'new' ? null : list) : ''}
    ${list && !editingList ? `
      <form class="add-todo" data-action="td-add">
        <input name="text" required maxlength="100" placeholder="Ajouter à « ${esc(list.name)} »" autocomplete="off">
        <button class="btn primary" type="submit" aria-label="Ajouter">+</button>
      </form>
      <div class="who-pick" role="group" aria-label="Pour qui ?">
        <span class="hint">Pour</span>
        ${[['', 'Nous deux'], [me(), 'Moi'], [other(me()), name(other(me()))]].map(([w, l]) => `<button class="chip ${todoWho === w ? 'on' : ''}" data-action="td-who" data-w="${w}">${esc(l)}</button>`).join('')}
      </div>
      ${todo.length ? `<ul class="todos">${todo.map(row).join('')}</ul>` : '<p class="empty">Tout est fait. Bravo à vous deux !</p>'}
      ${done.length ? `<details class="done-list"><summary>${done.length} terminé${done.length > 1 ? 's' : ''}</summary><ul class="todos">${done.map(row).join('')}</ul>
        <button class="link danger-link" data-action="td-clear">Effacer les éléments terminés</button></details>` : ''}
      <p class="foot"><button class="link" data-action="list-edit">Renommer ou supprimer cette liste</button></p>` : ''}`;
}

// ---------- Actions ----------
const uidOf = () => h.uid();
export const agendaActions = {
  'ag-tab'(el) { tab = el.dataset.v; editing = null; editingList = null; h.render(); },
  'ag-month'(el) { month = new Date(month.getFullYear(), month.getMonth() + Number(el.dataset.d), 1); h.render(); },
  'ag-today'() { const t = today0(); month = new Date(t.getFullYear(), t.getMonth(), 1); selected = key(t); h.render(); },
  'ag-day'(el) { selected = selected === el.dataset.k ? null : el.dataset.k; editing = null; h.render(); },
  'ag-auto'() { showAuto = !showAuto; h.render(); },
  'ag-auto-set'(el) { const k = el.dataset.k; const v = el.checked; h.update((s) => { s.autoDates ||= {}; s.autoDates[k] = v; }); },
  'ev-new'(el) { editing = 'new'; newDate = el.dataset.k || selected || ''; h.render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'ev-edit'(el) { editing = el.dataset.id; h.render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'ev-cancel'() { editing = null; h.render(); },
  'ev-save'(form) {
    const f = new FormData(form);
    const id = form.dataset.id;
    const ev = { id: id && id !== '_next' ? id : uidOf(), label: f.get('label').trim(), date: f.get('date'), time: f.get('time') || '', note: (f.get('note') || '').trim(), by: h.me() };
    if (!ev.label || !ev.date) return;
    editing = null;
    selected = ev.date;
    const d = parseDay(ev.date);
    month = new Date(d.getFullYear(), d.getMonth(), 1);
    h.update((s) => {
      s.events = (s.events || []).filter((e) => e.id !== ev.id);
      s.events.push(ev);
      if (id === '_next' && s.couple) delete s.couple.next;
    });
    h.toast(id ? 'Date modifiée' : 'Date ajoutée');
  },
  'ev-del'(el) {
    const id = el.dataset.id;
    editing = null;
    h.update((s) => {
      if (id === '_next') { if (s.couple) delete s.couple.next; return; }
      s.events = (s.events || []).filter((e) => e.id !== id);
    });
    h.toast('Date supprimée');
  },

  'list-open'(el) { listId = el.dataset.id; editingList = null; h.render(); },
  'list-new'() { editingList = 'new'; h.render(); },
  'list-edit'() { editingList = listId; h.render(); },
  'list-cancel'() { editingList = null; h.render(); },
  'list-quick'(el) {
    const l = { id: uidOf(), name: el.dataset.v, items: [] };
    listId = l.id;
    h.update((s) => { (s.todos ||= []).push(l); });
  },
  'list-save'(form) {
    const nameV = new FormData(form).get('name').trim();
    if (!nameV) return;
    const id = form.dataset.id;
    editingList = null;
    if (id) h.update((s) => { const l = (s.todos || []).find((x) => x.id === id); if (l) l.name = nameV; });
    else { const l = { id: uidOf(), name: nameV, items: [] }; listId = l.id; h.update((s) => { (s.todos ||= []).push(l); }); }
  },
  'list-del'(el) {
    const id = el.dataset.id;
    editingList = null;
    listId = null;
    h.update((s) => { s.todos = (s.todos || []).filter((l) => l.id !== id); });
    h.toast('Liste supprimée');
  },
  'td-who'(el) { todoWho = el.dataset.w; h.render(); setTimeout(() => document.querySelector('.add-todo input')?.focus(), 0); },
  'td-add'(form) {
    const text = new FormData(form).get('text').trim();
    if (!text) return;
    const item = { id: uidOf(), text, who: todoWho, done: false, by: h.me(), createdAt: Date.now() };
    h.update((s) => { const l = (s.todos || []).find((x) => x.id === listId); if (l) (l.items ||= []).push(item); });
    setTimeout(() => document.querySelector('.add-todo input')?.focus(), 0);
  },
  'td-toggle'(el) {
    const id = el.dataset.id;
    if (el.getAttribute('aria-checked') !== 'true') h.burst(h.tap.x, h.tap.y, 8);
    h.update((s) => {
      const l = (s.todos || []).find((x) => x.id === listId);
      const it = l?.items?.find((i) => i.id === id);
      if (it) it.done = !it.done;
    });
  },
  'td-del'(el) { const id = el.dataset.id; h.update((s) => { const l = (s.todos || []).find((x) => x.id === listId); if (l) l.items = l.items.filter((i) => i.id !== id); }); },
  'td-clear'() { h.update((s) => { const l = (s.todos || []).find((x) => x.id === listId); if (l) l.items = l.items.filter((i) => !i.done); }); },
};

// Bloc agenda de l'accueil : la semaine qui vient, les prochaines dates et les choses à faire
export function homeAgenda() {
  const { esc, heart } = h;
  const t = today0();
  const end = new Date(t); end.setDate(end.getDate() + 6);
  const week = datesBetween(t, end);
  const byDay = {};
  week.forEach((m) => { (byDay[key(m.date)] ||= []).push(m); });
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(t); d.setDate(d.getDate() + i); return d; });
  const far = new Date(t); far.setDate(far.getDate() + 365);
  const next = datesBetween(t, far).slice(0, 3);
  const lists = h.getState().todos || [];
  const todoCount = lists.flatMap((l) => (l.items || []).filter((i) => !i.done && (!i.who || i.who === h.me()))).length;
  const when = (d) => { const n = daysBetween(t, d); return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })); };
  return `
    <section class="home-ag">
      <div class="ha-head"><h2 class="sub">Agenda</h2><a class="link" href="#agenda">Tout voir</a></div>
      <div class="week">${days.map((d, i) => {
        const items = byDay[key(d)] || [];
        return `<a class="wd ${i === 0 ? 'today' : ''} ${items.length ? 'has' : ''}" href="#agenda-${key(d)}" aria-label="${dayTitle(d)}${items.length ? `, ${items.length} date${items.length > 1 ? 's' : ''}` : ''}">
          <span class="wd-l">${d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</span>
          <span class="wd-n">${d.getDate()}</span>
          <i class="dots">${items.slice(0, 3).map((m) => `<b class="${m.auto ? 'a' : 'e'}"></b>`).join('')}</i>
        </a>`;
      }).join('')}</div>
      ${next.length ? `<ul class="ha-next">${next.map((m) => `<li><span class="ha-when">${esc(when(m.date))}${m.time ? `, ${esc(m.time)}` : ''}</span><span class="ha-label">${m.auto ? heart('mini') + ' ' : ''}${esc(m.label)}</span></li>`).join('')}</ul>` : '<p class="empty">Rien de prévu. Une sortie, un dîner, un voyage ?</p>'}
      <div class="ha-actions">
        <a class="btn line" href="#agenda-new">Ajouter une date</a>
        <a class="btn line" href="#agenda-todo">${todoCount ? `À faire (${todoCount})` : 'Listes à faire'}</a>
      </div>
    </section>`;
}

// Pour l'onglet Aujourd'hui
export function todayAgenda() {
  const t = today0();
  const items = datesBetween(t, t);
  const lists = h.getState().todos || [];
  const mine = lists.flatMap((l) => (l.items || []).filter((i) => !i.done && (!i.who || i.who === h.me())));
  return { items, todoCount: mine.length };
}
