import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  onSnapshot
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyACr_lhQIpQE6lhin6Yd6TgdqPPpiWLcWA",
  authDomain: "neonhub-fbccf.firebaseapp.com",
  projectId: "neonhub-fbccf",
  storageBucket: "neonhub-fbccf.firebasestorage.app",
  messagingSenderId: "1059290608810",
  appId: "1:1059290608810:web:81b2fc03bbcef8eb210cd3",
  measurementId: "G-DPRD463YSC"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Включаем локальный офлайн-кэш: работает без сети и сам синхронизируется при подключении
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

export function subscribeToHubData(uid, onChange, onError) {
  const ref = doc(db, 'users', uid, 'hub', 'state');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onChange(snap.data());
      } else {
        onChange(null);
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveHubData(uid, state) {
  const ref = doc(db, 'users', uid, 'hub', 'state');
  await setDoc(ref, { ...state, updatedAt: Date.now() }, { merge: true });
}

export function mapAuthError(code) {
  switch (code) {
    case 'auth/invalid-email':
      return 'Некорректный формат электронной почты.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Неверная почта или пароль.';
    case 'auth/email-already-in-use':
      return 'Аккаунт с такой почтой уже зарегистрирован.';
    case 'auth/weak-password':
      return 'Пароль слишком короткий (минимум 6 символов).';
    case 'auth/network-request-failed':
      return 'Нет подключения к интернету.';
    case 'auth/too-many-requests':
      return 'Слишком много попыток. Попробуйте через пару минут.';
    default:
      return `Ошибка авторизации (${code || 'неизвестно'}).`;
  }
}

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signOut
};
