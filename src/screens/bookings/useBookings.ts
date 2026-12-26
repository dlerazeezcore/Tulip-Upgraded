import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { LucideIcon } from 'lucide-react-native';
import { SERVICES } from '@/data/services';
import { useEsimStore } from '@/state/esimStore';
import { useIsWideWeb } from '@/lib/responsive';

export type BookingTileVM = {
  id: string;
  Icon: LucideIcon;
  color: string;
  tint: string;
  title: string;
  sub: string;
  /** Only live services open a list; the rest say "coming soon". */
  live: boolean;
};

export function useBookings() {
  const { t: tr } = useTranslation();
  const router = useRouter();
  const isWide = useIsWideWeb();
  const esims = useEsimStore((s) => s.esims);

  // eSIM is the only live service today; its counts are real (from the store).
  const tiles = useMemo<BookingTileVM[]>(() => {
    const active = esims.filter((e) => e.status === 'active').length;
    const esimSub =
      active > 0 ? tr('bookings.active', { count: active }) : esims.length ? tr('bookings.noneActive') : tr('bookings.noneYet');
    return SERVICES.map((svc) => {
      const isEsim = svc.id === 'esim';
      return {
        id: svc.id,
        live: isEsim,
        Icon: svc.Icon,
        color: svc.color,
        tint: svc.tint,
        title: isEsim
          ? tr('bookings.myEsims')
          : svc.id === 'hotels'
            ? tr('bookings.myStays')
            : tr('bookings.myService', { label: tr(`serviceNames.${svc.id}`) }),
        sub: isEsim
          ? `${esims.length} ${esims.length === 1 ? tr('bookings.item') : tr('bookings.items')} · ${esimSub}`
          : tr('bookings.comingSoon'),
      };
    });
  }, [esims, tr]);

  return {
    isWide,
    tiles,
    // FE-4: eSIM is the only live "manage" surface. Non-live tiles have no data
    // and would land on an empty screen, so route only eSIM into manage and let
    // the UI present the rest as coming-soon.
    openManage: (id: string) => {
      if (id === 'esim') router.push('/manage/esim');
    },
  };
}
