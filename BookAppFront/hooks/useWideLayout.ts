import { Platform, useWindowDimensions } from 'react-native';
import { isWideViewport } from '@/src/utils/screenFrame';

export function useWideLayout() {
  return isWideViewport(Platform.OS, useWindowDimensions().width);
}
