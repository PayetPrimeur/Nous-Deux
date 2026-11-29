// Stockage de l'app.
// - Mode "local" : tout reste sur ce téléphone (localStorage), on se passe le téléphone.
// - Mode "firebase" : chacun se connecte avec son compte, les données sont partagées en direct
//   via un document Firestore par couple : couples/{coupleId}.
//   users/{uid} retient le couple de chacun, codes/{CODE} sert à rejoindre avec un code.

import { firebaseConfig, COUPLE_ID as LEGACY_COUPLE_ID } from './firebase-config.js';

// Si Firebase est injoignable (ex. aperçu hors ligne), l'app repasse en mode local.
export let MODE = firebaseConfig ? 'firebase' : 'local';
const SDK = 'https://www.gstatic.com/firebasejs/11.0.2';
const KEY = 'couple:v1';

const listeners = new Set();
const emit = () => listeners.forEach((l) => l(state));

function emptyData() {
  return { players: null, uids: [], daily: {}, sessions: [], wheels: {}, couple: {}, profiles: {}, moods: {}, memories: [] };
}

let state = { ...emptyData(), me: 'p1' };

// ---------- Photos (album) ----------
// Les photos sont compressées et rangées à part : couples/{coupleId}/photos/{id} dans Firestore,
// ou IndexedDB en mode local. (Firebase Storage demanderait le forfait payant Blaze.)
let photos = [];
let photoUnsub = null;
const photoListeners = new Set();
export const getPhotos = () => photos;
export function onPhotos(l) { photoListeners.add(l); }
const emitPhotos = () => photoListeners.forEach((l) => l(photos));
const byNewest = (a, b) => b.createdAt - a.createdAt;
let fb = null;
let unsubDoc = null;
let pendingName = '';
let coupleId = null;
let coupleUnsub = null;
let busy = false;

// État de connexion, lu par l'interface
// needPair : connecté mais pas encore dans un couple ; waiting : couple créé, on attend l'autre
export const auth = { ready: false, user: null, joined: false, needPair: false, waiting: false, error: '' };

export const getState = () => state;
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------- Démarrage ----------
export async function init() {
  if (MODE === 'local') {
    state = loadLocal();
    auth.ready = true;
    auth.joined = true;
    emit();
    loadLocalPhotos();
    return;
  }
  try {
    const [A0, A, F] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]);
    const app = A0.initializeApp(firebaseConfig);
    fb = { A, F, auth: A.getAuth(app), db: F.getFirestore(app) };
  } catch (e) {
    MODE = 'local';
    state = loadLocal();
    auth.ready = true;
    auth.joined = true;
    emit();
    loadLocalPhotos();
    return;
  }

  fb.A.onAuthStateChanged(fb.auth, async (u) => {
    detach();
    auth.user = u;
    auth.error = '';
    auth.joined = false;
    auth.needPair = false;
    auth.waiting = false;
    if (!u) {
      state = { ...emptyData(), me: 'p1' };
      auth.ready = true;
      emit();
      return;
    }
    try {
      const cid = await findCouple(u);
      if (cid) attach(cid);
      else { auth.needPair = true; auth.ready = true; emit(); }
    } catch (e) {
      auth.ready = true;
      auth.error = message(e);
      emit();
    }
  });
}

const slotOf = (d, uid) => (d.players?.p1?.uid === uid ? 'p1' : d.players?.p2?.uid === uid ? 'p2' : null);
const userRef = (uid) => fb.F.doc(fb.db, 'users', uid);
const coupleRef = (cid) => fb.F.doc(fb.db, 'couples', cid);
const photosCol = () => fb.F.collection(fb.db, 'couples', coupleId, 'photos');
const myName = (u) => pendingName || u.displayName || u.email.split('@')[0];

function detach() {
  unsubDoc?.(); unsubDoc = null;
  photoUnsub?.(); photoUnsub = null;
  coupleId = null;
  fb && (fb.ref = null);
  photos = [];
  emitPhotos();
}

// Retrouve le couple de ce compte (y compris l'ancien couple unique « nous-deux »)
async function findCouple(u) {
  const us = await fb.F.getDoc(userRef(u.uid));
  if (us.exists() && us.data().coupleId) return us.data().coupleId;
  try {
    const legacy = await fb.F.getDoc(coupleRef(LEGACY_COUPLE_ID));
    if (legacy.exists() && (legacy.data().uids || []).includes(u.uid)) {
      await fb.F.setDoc(userRef(u.uid), { coupleId: LEGACY_COUPLE_ID });
      return LEGACY_COUPLE_ID;
    }
  } catch { /* pas d'ancien couple */ }
  return null;
}

function attach(cid) {
  const u = auth.user;
  coupleId = cid;
  fb.ref = coupleRef(cid);
  unsubDoc = fb.F.onSnapshot(fb.ref, (snap) => {
    const d = { ...emptyData(), ...(snap.data() || {}) };
    state = { ...d, me: slotOf(d, u.uid) };
    auth.ready = true;
    auth.needPair = !state.me;
    auth.joined = !!state.me;
    auth.waiting = !!state.me && (d.uids || []).length < 2;
    emit();
    if (state.me && !d.code) ensureCode(cid);
  }, (e) => {
    auth.error = message(e);
    auth.ready = true;
    emit();
  });
  photoUnsub = fb.F.onSnapshot(fb.F.query(photosCol(), fb.F.orderBy('createdAt', 'desc')), (snap) => {
    photos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    emitPhotos();
  }, () => { /* hors ligne */ });
}

// ---------- Créer ou rejoindre un couple ----------
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans O/0/I/1 pour éviter les confusions
const randomCode = (n = 6) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
export const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1').slice(0, 6);
export const coupleCode = () => state.code || '';

// Les anciens couples (créés avant les codes) reçoivent leur code automatiquement
let ensuring = false;
async function newFreeCode() {
  for (let i = 0; i < 6; i++) {
    const c = randomCode();
    if (!(await fb.F.getDoc(fb.F.doc(fb.db, 'codes', c))).exists()) return c;
  }
  throw new Error('Impossible de créer un code, réessaie.');
}
async function ensureCode(cid) {
  if (ensuring) return;
  ensuring = true;
  try {
    const code = await newFreeCode();
    await fb.F.setDoc(fb.F.doc(fb.db, 'codes', code), { coupleId: cid, createdBy: fb.auth.currentUser.uid, createdAt: Date.now() });
    await fb.F.updateDoc(coupleRef(cid), { code });
  } catch (e) {
    auth.error = message(e);
    emit();
  } finally {
    ensuring = false;
  }
}

export async function createCouple() {
  need();
  const u = fb.auth.currentUser;
  const code = await newFreeCode();
  const cid = fb.F.doc(fb.F.collection(fb.db, 'couples')).id;
  const batch = fb.F.writeBatch(fb.db);
  batch.set(coupleRef(cid), { ...emptyData(), uids: [u.uid], players: { p1: { name: myName(u), uid: u.uid } }, code, createdAt: Date.now() });
  batch.set(fb.F.doc(fb.db, 'codes', code), { coupleId: cid, createdBy: u.uid, createdAt: Date.now() });
  batch.set(userRef(u.uid), { coupleId: cid });
  await batch.commit();
  auth.needPair = false;
  attach(cid);
}

export async function joinCouple(rawCode) {
  need();
  const u = fb.auth.currentUser;
  const code = normalizeCode(rawCode);
  if (code.length !== 6) throw new Error('Le code fait 6 caractères.');
  if (code === state.code) throw new Error('C’est ton propre code : envoie-le plutôt à ta moitié.');
  const c = await fb.F.getDoc(fb.F.doc(fb.db, 'codes', code));
  if (!c.exists()) throw new Error('Ce code n’existe pas. Vérifie-le avec ta moitié.');
  const cid = c.data().coupleId;
  // Si on avait déjà créé un couple vide (en attente), on le quitte après avoir rejoint l'autre
  const oldCid = coupleId && coupleId !== cid && auth.waiting ? coupleId : null;
  const oldCode = oldCid ? state.code : '';
  await fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(coupleRef(cid));
    if (!snap.exists()) throw new Error('Ce couple n’existe plus.');
    const d = { ...emptyData(), ...snap.data() };
    if (!slotOf(d, u.uid)) {
      if ((d.uids || []).length >= 2) throw new Error('Ce couple est déjà complet.');
      d.players ||= {};
      const slot = !d.players.p1 ? 'p1' : 'p2';
      d.players[slot] = { name: myName(u), uid: u.uid };
      d.uids = [...(d.uids || []), u.uid];
      tx.set(coupleRef(cid), d);
    }
    tx.set(userRef(u.uid), { coupleId: cid });
  });
  try { localStorage.removeItem('pendingCode'); } catch { /* rien */ }
  auth.needPair = false;
  auth.waiting = false;
  detach();
  if (oldCid) {
    try {
      if (oldCode) await fb.F.deleteDoc(fb.F.doc(fb.db, 'codes', oldCode));
      await fb.F.updateDoc(coupleRef(oldCid), { uids: fb.F.arrayRemove(u.uid) });
    } catch { /* l'ancien couple vide restera, sans conséquence */ }
  }
  attach(cid);
}

// ---------- Écriture ----------
export async function update(fn) {
  if (MODE === 'local') {
    fn(state);
    saveLocal();
    emit();
    return;
  }
  if (busy) return; // évite les doubles clics pendant l'envoi
  busy = true;
  try {
    await fb.F.runTransaction(fb.db, async (tx) => {
      const snap = await tx.get(fb.ref);
      const st = { ...emptyData(), ...snap.data(), me: state.me };
      const before = JSON.stringify(st);
      fn(st);
      if (JSON.stringify(st) === before) return; // rien n'a changé : on n'écrit pas (évite les boucles)
      delete st.me;
      tx.set(fb.ref, st);
    });
  } catch (e) {
    auth.error = message(e);
    emit();
  } finally {
    busy = false;
  }
}

// Écrit un seul champ du document du couple (présence, prêt à révéler, bisou…)
export async function setField(path, value) {
  if (MODE === 'local') {
    let o = state;
    for (const k of path.slice(0, -1)) o = (o[k] ||= {});
    o[path.at(-1)] = value;
    saveLocal();
    emit();
    return;
  }
  if (!fb?.ref) return;
  try { await fb.F.updateDoc(fb.ref, new fb.F.FieldPath(...path), value); } catch (e) { /* hors ligne : ce n'est pas grave */ }
}

// Présence : chacun signale régulièrement qu'il a l'app ouverte
export const isOnline = (p) => MODE === 'local' || (Date.now() - (state.players?.[p]?.seen || 0) < 75000);
export function touchPresence() {
  if (MODE === 'local' || !state.me || document.hidden) return;
  setField(['players', state.me, 'seen'], Date.now());
}

// En mode local seulement : changer la personne qui tient le téléphone
export function setMe(p) {
  if (MODE !== 'local') return;
  state.me = p;
  saveLocal();
  emit();
}

export async function resetAll() {
  if (MODE === 'local') {
    state = { ...emptyData(), me: 'p1' };
    saveLocal();
    emit();
    try { await idbReq('readwrite', (st) => st.clear()); } catch { /* rien */ }
    photos = [];
    emitPhotos();
    return;
  }
  await update((s) => { s.daily = {}; s.sessions = []; s.wheels = {}; s.couple = {}; s.profiles = {}; s.moods = {}; s.memories = []; });
  await Promise.all(photos.map((p) => deletePhoto(p.id)));
}

export async function addPhoto(p) {
  if (MODE === 'local') {
    await idbPut(p);
    photos = [p, ...photos].sort(byNewest);
    emitPhotos();
    return;
  }
  await fb.F.setDoc(fb.F.doc(photosCol(), p.id), p);
}
export async function setPhotoCaption(id, caption) {
  if (MODE === 'local') {
    const p = photos.find((x) => x.id === id);
    if (!p) return;
    p.caption = caption;
    await idbPut(p);
    emitPhotos();
    return;
  }
  await fb.F.updateDoc(fb.F.doc(photosCol(), id), { caption });
}
export async function deletePhoto(id) {
  if (MODE === 'local') {
    await idbDel(id);
    photos = photos.filter((x) => x.id !== id);
    emitPhotos();
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(photosCol(), id));
}

// IndexedDB pour les photos en mode local
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('nous-deux', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbReq(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = fn(db.transaction('photos', mode).objectStore('photos'));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
const idbPut = (p) => idbReq('readwrite', (st) => st.put(p));
const idbDel = (id) => idbReq('readwrite', (st) => st.delete(id));
async function loadLocalPhotos() {
  try { photos = (await idbReq('readonly', (st) => st.getAll())).sort(byNewest); } catch { photos = []; }
  emitPhotos();
}

// ---------- Comptes ----------
function need() {
  if (!fb) throw new Error('Impossible de joindre Firebase. Vérifie ta connexion internet.');
}
export async function signIn(email, password) {
  need();
  await fb.A.signInWithEmailAndPassword(fb.auth, email, password);
}
export async function signUp(name, email, password) {
  need();
  pendingName = name;
  const cred = await fb.A.createUserWithEmailAndPassword(fb.auth, email, password);
  await fb.A.updateProfile(cred.user, { displayName: name });
}
export async function resetPassword(email) {
  need();
  await fb.A.sendPasswordResetEmail(fb.auth, email);
}
// Suppression de compte (obligatoire sur l'App Store et Google Play)
export async function deleteAccount(password) {
  need();
  const u = fb.auth.currentUser;
  const cred = fb.A.EmailAuthProvider.credential(u.email, password);
  await fb.A.reauthenticateWithCredential(u, cred);
  // Si l'autre est déjà parti, on efface aussi toutes les photos avant de quitter
  const snap0 = fb.ref ? await fb.F.getDoc(fb.ref) : null;
  if (snap0?.exists() && (snap0.data().uids || []).filter((x) => x !== u.uid).length === 0) {
    const all = await fb.F.getDocs(photosCol());
    await Promise.all(all.docs.map((d) => fb.F.deleteDoc(d.ref)));
    if (snap0.data().code) { try { await fb.F.deleteDoc(fb.F.doc(fb.db, 'codes', snap0.data().code)); } catch { /* rien */ } }
  }
  if (fb.ref) await fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(fb.ref);
    if (!snap.exists()) return;
    const d = snap.data();
    const slot = slotOf(d, u.uid);
    const uids = (d.uids || []).filter((x) => x !== u.uid);
    // Dernier membre qui part : on efface tout
    const next = uids.length ? { ...d, uids } : { ...emptyData(), uids, code: d.code || '' };
    if (uids.length && slot) delete next.players[slot];
    tx.set(fb.ref, next);
  });
  try { await fb.F.deleteDoc(userRef(u.uid)); } catch { /* rien */ }
  detach();
  await fb.A.deleteUser(u);
}

export async function signOut() {
  need();
  await fb.A.signOut(fb.auth);
}

export function message(e) {
  const code = e?.code || '';
  const map = {
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
    'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
    'auth/user-not-found': 'Aucun compte avec cet e-mail.',
    'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connecte-toi plutôt.',
    'auth/weak-password': 'Le mot de passe doit faire au moins 6 caractères.',
    'auth/invalid-email': "Cet e-mail n'est pas valide.",
    'auth/too-many-requests': 'Trop d’essais. Réessaie dans quelques minutes.',
    'auth/network-request-failed': 'Pas de connexion internet.',
    'permission-denied': 'Accès refusé. Vérifie que les règles Firestore sont à jour.',
    'auth/configuration-not-found': 'La connexion par e-mail n’est pas encore activée dans Firebase (Authentication > Sign-in method).',
    'auth/operation-not-allowed': 'La connexion par e-mail n’est pas activée dans Firebase (Authentication > Sign-in method).',
    'auth/requires-recent-login': 'Par sécurité, reconnecte-toi puis réessaie.',
    'auth/missing-password': 'Entre ton mot de passe.',
  };
  return map[code] || e?.message || 'Une erreur est survenue.';
}

// ---------- Mode local ----------
function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...emptyData(), me: 'p1', ...JSON.parse(raw) } : { ...emptyData(), me: 'p1' };
  } catch {
    return { ...emptyData(), me: 'p1' };
  }
}
function saveLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* stockage indisponible */ }
}
