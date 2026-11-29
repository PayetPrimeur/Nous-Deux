// Stockage de l'app.
// - Mode "local" : tout reste sur ce téléphone (localStorage), on se passe le téléphone.
// - Mode "firebase" : chacun se connecte avec son compte, les données sont partagées en direct
//   via un seul document Firestore : couples/{COUPLE_ID}.

import { firebaseConfig, COUPLE_ID } from './firebase-config.js';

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
// Les photos sont compressées et rangées à part : couples/{COUPLE_ID}/photos/{id} dans Firestore,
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
let busy = false;

// État de connexion, lu par l'interface
export const auth = { ready: false, user: null, joined: false, error: '' };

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
    fb.ref = F.doc(fb.db, 'couples', COUPLE_ID);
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
    unsubDoc?.();
    unsubDoc = null;
    photoUnsub?.();
    photoUnsub = null;
    photos = [];
    emitPhotos();
    auth.user = u;
    auth.error = '';
    auth.joined = false;
    if (!u) {
      state = { ...emptyData(), me: 'p1' };
      auth.ready = true;
      emit();
      return;
    }
    try {
      await join(u);
    } catch (e) {
      auth.ready = true;
      auth.error = message(e);
      emit();
      return;
    }
    unsubDoc = fb.F.onSnapshot(fb.ref, (snap) => {
      const d = { ...emptyData(), ...(snap.data() || {}) };
      state = { ...d, me: slotOf(d, u.uid) };
      auth.ready = true;
      auth.joined = !!state.me;
      emit();
    }, (e) => {
      auth.error = message(e);
      emit();
    });
    const col = fb.F.collection(fb.db, 'couples', COUPLE_ID, 'photos');
    photoUnsub = fb.F.onSnapshot(fb.F.query(col, fb.F.orderBy('createdAt', 'desc')), (snap) => {
      photos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emitPhotos();
    }, () => { /* pas encore membre ou hors ligne */ });
  });
}

const slotOf = (d, uid) => (d.players?.p1?.uid === uid ? 'p1' : d.players?.p2?.uid === uid ? 'p2' : null);

// Au premier login, on prend la place libre (p1 puis p2). Après, le couple est verrouillé.
async function join(u) {
  await fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(fb.ref);
    const d = { ...emptyData(), ...(snap.exists() ? snap.data() : {}) };
    if (slotOf(d, u.uid)) return;
    d.players ||= {};
    const slot = !d.players.p1 ? 'p1' : !d.players.p2 ? 'p2' : null;
    if (!slot) throw new Error('Ce couple a déjà ses deux membres.');
    d.players[slot] = { name: pendingName || u.displayName || u.email.split('@')[0], uid: u.uid };
    d.uids = [...(d.uids || []), u.uid];
    tx.set(fb.ref, d);
  });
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
      fn(st);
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
  await fb.F.setDoc(fb.F.doc(fb.db, 'couples', COUPLE_ID, 'photos', p.id), p);
}
export async function deletePhoto(id) {
  if (MODE === 'local') {
    await idbDel(id);
    photos = photos.filter((x) => x.id !== id);
    emitPhotos();
    return;
  }
  await fb.F.deleteDoc(fb.F.doc(fb.db, 'couples', COUPLE_ID, 'photos', id));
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
  const snap0 = await fb.F.getDoc(fb.ref);
  if (snap0.exists() && (snap0.data().uids || []).filter((x) => x !== u.uid).length === 0) {
    const all = await fb.F.getDocs(fb.F.collection(fb.db, 'couples', COUPLE_ID, 'photos'));
    await Promise.all(all.docs.map((d) => fb.F.deleteDoc(d.ref)));
  }
  await fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(fb.ref);
    if (!snap.exists()) return;
    const d = snap.data();
    const slot = slotOf(d, u.uid);
    const uids = (d.uids || []).filter((x) => x !== u.uid);
    // Dernier membre qui part : on efface tout
    const next = uids.length ? { ...d, uids } : { ...emptyData(), uids };
    if (uids.length && slot) delete next.players[slot];
    tx.set(fb.ref, next);
  });
  unsubDoc?.();
  unsubDoc = null;
  photoUnsub?.();
  photoUnsub = null;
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
    'permission-denied': 'Accès refusé : ce couple a déjà ses deux membres.',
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
