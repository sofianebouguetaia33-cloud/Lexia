import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';

function getFirebaseClientConfig(): FirebaseOptions | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
  const apiKey = env.VITE_FIREBASE_API_KEY;
  const projectId = env.VITE_FIREBASE_PROJECT_ID;
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN;
  if (!apiKey || !projectId) {
    return null;
  }
  return {
    apiKey,
    projectId,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
  };
}

const clientConfig = getFirebaseClientConfig();
const app =
  getApps().length > 0
    ? getApp()
    : clientConfig
      ? initializeApp(clientConfig)
      : null;

export const firebaseAuth = app ? getAuth(app) : null;
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth client non configuré (variables VITE_FIREBASE_* manquantes).');
  }
  return signInWithPopup(firebaseAuth, googleAuthProvider);
};

export const firebaseLogOut = () => {
  if (!firebaseAuth) return Promise.resolve();
  return signOut(firebaseAuth);
};
