// Android: native Google account picker (Credential Manager), then Firebase sign-in with the ID token.
// Needs googleClientIds.web (Firebase → Authentication → Google → Web SDK configuration) and the
// release key's SHA-1 registered on the Android app in Firebase project settings.
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import React from 'react';
import { googleClientIds } from '../config/firebase';
import { AppError, backend } from '../lib/backend';
import { useSubmit } from '../lib/useSubmit';
import { GoogleSignInButton } from './GoogleButton';
import { ErrorNote } from './ui';

let configured = false;
function configure() {
  if (configured) return;
  GoogleSignin.configure({ webClientId: googleClientIds.web });
  configured = true;
}

async function signIn() {
  configure();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Always show the account chooser (several family members may share a phone).
  await GoogleSignin.signOut().catch(() => {});
  try {
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return; // cancelled
    const token = res.data.idToken;
    if (!token) throw new AppError('google/no-token', 'Google से टोकन नहीं मिला · Google returned no ID token (check the Web client ID)');
    await backend.signInGoogleIdToken(token);
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) return;
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE)
        throw new AppError(e.code, 'Google Play Services नहीं मिला · Google Play Services is missing');
      // DEVELOPER_ERROR (code 10) = SHA-1 / client ID mismatch in Google Cloud.
      throw new AppError(String(e.code), `Google लॉगिन नहीं हुआ · Google sign-in failed (${e.code}${e.code === '10' || e.code === 'DEVELOPER_ERROR' ? ': app fingerprint not registered' : ''})`);
    }
    throw e;
  }
}

export function GoogleButton() {
  const submit = useSubmit();
  if (!googleClientIds.web) return null;
  return (
    <>
      <GoogleSignInButton onPress={() => submit.run(signIn)} disabled={submit.busy} />
      <ErrorNote message={submit.error} />
    </>
  );
}
