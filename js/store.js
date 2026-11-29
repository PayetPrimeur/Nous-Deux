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
    return;
  }

  fb.A.onAuthStateChanged(fb.auth, async (u) => {
    unsubDoc?.();
    unsubDoc = null;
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
    return;
  }
  await update((s) => { s.daily = {}; s.sessions = []; s.wheels = {}; });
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
