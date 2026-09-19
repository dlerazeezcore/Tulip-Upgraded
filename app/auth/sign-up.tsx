// Sign-up is no longer a separate flow: one WhatsApp code both signs in and
// creates the account (see src/screens/auth/useSignIn.ts and the backend's
// /api/v1/auth/user/continue).
//
// The route is KEPT as a redirect rather than deleted, because shipped native
// builds, deep links and any bookmarked /auth/sign-up URL still point here.
// returnTo is carried through so a sign-up started from checkout still lands
// back at checkout.
import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function SignUpRedirect() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  return <Redirect href={returnTo ? `/auth/sign-in?returnTo=${returnTo}` : '/auth/sign-in'} />;
}
