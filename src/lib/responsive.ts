import { Platform, useWindowDimensions } from 'react-native';

/** True on web at desktop widths — used to switch to "web as web" layouts. */
export function useIsWideWeb(breakpoint = 1024): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= breakpoint;
}
