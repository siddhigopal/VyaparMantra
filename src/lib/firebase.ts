import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const isFirebaseConnected = Boolean(
  firebaseConfig?.apiKey && firebaseConfig?.projectId && firebaseConfig?.firestoreDatabaseId,
);

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithFirebaseGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithFirebaseEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);
export const signUpWithFirebaseEmail = (email: string, password: string) =>
  createUserWithEmailAndPassword(auth, email, password);
export const sendFirebasePasswordReset = (email: string) => sendPasswordResetEmail(auth, email);
export const updateFirebaseDisplayName = (user: FirebaseUser, displayName: string) =>
  updateProfile(user, { displayName });
export const sendFirebaseVerificationEmail = (user: FirebaseUser) => sendEmailVerification(user);
export const signOutFirebase = () => signOut(auth);

export function canUseDirectFirestore(user: { provider: string }): boolean {
  return user.provider === 'firebase' && Boolean(auth.currentUser?.emailVerified);
}

let connectionChecked = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore client is offline. Please verify Firebase configuration.');
    }
  }
}

void testFirestoreConnection();
