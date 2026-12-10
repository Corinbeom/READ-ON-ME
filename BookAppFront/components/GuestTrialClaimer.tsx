import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { guestTrialApi, libraryLookupApi } from '@/src/services/api';
import type { AppDispatch, RootState } from '@/src/store';
import { setMyLibrary } from '@/src/store/authSlice';
import { commitLibraryImport } from '@/src/store/libraryStatusSlice';
import customAlert from '@/src/utils/alert';
import { GUEST_TRIAL_KEY, readStoredTrial } from '@/src/utils/guestTrial';
import { shortLibraryName } from '@/src/utils/libraryAvailability';

let claiming: Promise<void> | null = null;

/** 가입 전 체험에서 남긴 도서관·목록을 서재로 옮긴다. 이미 정한 도서관은 바꾸지 않는다. */
export function claimGuestTrial(dispatch: AppDispatch): Promise<void> {
  claiming ??= (async () => {
    const trial = readStoredTrial(await AsyncStorage.getItem(GUEST_TRIAL_KEY).catch(() => null));
    if (!trial) {
      await AsyncStorage.removeItem(GUEST_TRIAL_KEY).catch(() => {});
      return;
    }
    let librarySet = false;
    try {
      await libraryLookupApi.mine(undefined, { handleErrorLocally: true });
    } catch (failure: any) {
      if (failure?.response?.status !== 409) return;
      try {
        const { data } = await libraryLookupApi.setMine({ libCode: trial.libCode, libName: trial.libName });
        dispatch(setMyLibrary(data.data));
        librarySet = true;
      } catch {
        return;
      }
    }
    let added = 0;
    if (trial.isbns.length) {
      const result = await dispatch(commitLibraryImport(trial.isbns));
      if (!commitLibraryImport.fulfilled.match(result)) return;
      added = result.payload.added;
    }
    await AsyncStorage.removeItem(GUEST_TRIAL_KEY).catch(() => {});
    void guestTrialApi.claimed().catch(() => {});
    const parts = [librarySet ? `내 도서관을 ${shortLibraryName(trial.libName)}으로 정했고` : '', `${added}권을 읽고 싶은 책에 담았어요.`];
    customAlert('체험한 목록을 옮겼어요', `${parts.filter(Boolean).join(' ')} 대출 중인 책은 서재에서 알림을 켜 두세요.`);
  })().finally(() => { claiming = null; });
  return claiming;
}

export default function GuestTrialClaimer() {
  const dispatch = useDispatch<AppDispatch>();
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  useEffect(() => {
    if (isAuthenticated) void claimGuestTrial(dispatch);
  }, [isAuthenticated, dispatch]);
  return null;
}
