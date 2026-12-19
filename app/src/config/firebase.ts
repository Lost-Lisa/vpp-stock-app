// Firebase project settings for VPP. The web config is public by design (security comes from
// firestore.rules). Fill these from Firebase console → Project settings → Your apps → Web app
// (README step 1). While apiKey is empty the app runs in demo mode (data kept in this browser).
export const firebaseConfig = {
  apiKey: 'AIzaSyBHmov7JCCV6eM-SK5XA6uO3uPnjaG-erE',
  authDomain: 'vpp-15cef.firebaseapp.com',
  projectId: 'vpp-15cef',
  storageBucket: 'vpp-15cef.firebasestorage.app',
  messagingSenderId: '600940493623',
  appId: '1:600940493623:web:1f0fa4c0d94516e65678b2',
};

/** False until the Firebase web config above is filled in. */
export const firebaseReady = !!firebaseConfig.apiKey && !!firebaseConfig.appId;

/**
 * Google sign-in inside the Android app: the OAuth "Web client ID" from
 * Firebase console → Authentication → Sign-in method → Google → Web SDK configuration.
 * The APK's release-key SHA-1 must also be added to the Android app in Firebase project settings.
 * Empty = the Android app shows only username + PIN login (the website always has Google).
 */
export const googleClientIds = {
  web: '',
};

/** Hidden e-mail domain used for username + PIN accounts (Firebase e-mail/password auth). */
export const PIN_EMAIL_DOMAIN = 'pin.vpp-stock.app';

/** Entries before 2 PM are "1st half", from 2 PM on "2nd half". */
export const HALF_CUTOFF_HOUR = 14;

/** Delivery challan numbers: VPP-2026-0001. */
export const CHALLAN_PREFIX = 'VPP';

/**
 * Database layout version this app understands. Rule for every future version:
 * only ADD collections/fields, never rename or remove, and bump this with a migration in
 * store/migrations.ts. An older app opening a newer database is asked to update.
 */
export const APP_SCHEMA = 4;
export const APP_VERSION = '1.0.0';
