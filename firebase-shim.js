import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, collection, getDoc, setDoc, updateDoc, addDoc, onSnapshot, query, orderBy, where }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

// Podkładka: udaje bazę, pokój i użytkownika, które gra dostaje w Claude.
const flat = (o, pre = '', out = {}) => {
  for (const k in o) {
    const v = o[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, pre + k + '.', out);
    else out[pre + k] = v;
  }
  return out;
};

const ready = (async () => {
  if (String(firebaseConfig.apiKey).startsWith('WSTAW')) throw new Error('Uzupełnij firebase-config.js');
  const app = initializeApp(firebaseConfig), auth = getAuth(app);
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  return { fs: getFirestore(app), uid: auth.currentUser.uid };
})();
ready.catch(e => {
  console.error(e);
  document.addEventListener('DOMContentLoaded', () => {
    const a = document.getElementById('app');
    if (a) a.textContent = 'Nie udało się połączyć z Firebase: ' + e.message;
  });
});

const sd = s => ({ id: s.id, exists: s.exists(), data: () => s.data() });
async function build() {
  const { fs, uid } = await ready;
  const doc_ = p => {
    const r = doc(fs, p);
    return {
      id: r.id,
      get: async () => sd(await getDoc(r)),
      set: x => setDoc(r, x),
      update: x => updateDoc(r, flat(x)),
      onSnapshot: (n, e) => onSnapshot(r, s => n(sd(s)), e)
    };
  };
  const col = (p, f, dir) => ({
    orderBy: (f2, d) => col(p, f2, d),
    onSnapshot: (n, e) => onSnapshot(
      f ? query(collection(fs, p), orderBy(f, dir || 'asc')) : collection(fs, p),
      q => n({ docs: q.docs.map(d => ({ id: d.id, data: () => d.data() })) }), e)
  });
  const db = { doc: doc_, collection: col };

  const user = {
    id: async () => uid,
    profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: 'Gracz ' + i.slice(0, 4).toUpperCase() }]))
  };

  const hs = [], t0 = Date.now();
  onSnapshot(query(collection(fs, 'reactions'), where('t', '>', t0)), q =>
    q.docChanges().forEach(c => {
      if (c.type === 'added') hs.forEach(h => h.t === 'react' && h.f({ data: { e: c.doc.data().e } }));
    }));
  const room = {
    emit: async (topic, data) => { await addDoc(collection(fs, 'reactions'), { e: String(data.e), t: Date.now() }); },
    on: (topic, f) => { const h = { t: topic, f }; hs.push(h); return () => hs.splice(hs.indexOf(h), 1); }
  };
  return { db, user, room };
}
const caps = build();
window.claude = { use: async n => { try { return (await caps)[n] || null; } catch (e) { return null; } } };
