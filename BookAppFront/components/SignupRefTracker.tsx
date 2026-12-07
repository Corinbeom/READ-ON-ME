import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useSelector } from 'react-redux';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { attributionApi } from '@/src/services/api';
import type { RootState } from '@/src/store';
import { SIGNUP_REF_KEY, nextStoredRef, parseSignupRef, shouldForgetRef } from '@/src/utils/signupRef';

export default function SignupRefTracker() {
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const incoming = parseSignupRef(window.location.search);
    if (!incoming) return;
    void AsyncStorage.getItem(SIGNUP_REF_KEY).then(async (stored) => {
      const next = nextStoredRef(stored, incoming);
      if (next && next !== stored) await AsyncStorage.setItem(SIGNUP_REF_KEY, next);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    void AsyncStorage.getItem(SIGNUP_REF_KEY).then(async (ref) => {
      if (!active || !ref) return;
      let status: number | undefined;
      try {
        status = (await attributionApi.record(ref)).status;
      } catch (error: any) {
        status = error?.response?.status;
      }
      if (shouldForgetRef(status)) await AsyncStorage.removeItem(SIGNUP_REF_KEY);
    }).catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated]);

  return null;
}
