// Android/iOS: keep the login in AsyncStorage; Firestore uses its memory cache (writes still queue offline).
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirebaseApp } from 'firebase/app';
import { Auth, initializeAuth } from 'firebase/auth';
import { Firestore, initializeFirestore } from 'firebase/firestore';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getReactNativePersistence } = require('@firebase/auth') as {
  getReactNativePersistence: (s: typeof AsyncStorage) => never;
};

export const platformAuth = (app: FirebaseApp): Auth =>
  initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });

export const platformDb = (app: FirebaseApp): Firestore =>
  initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

export const GOOGLE_POPUP = false;
