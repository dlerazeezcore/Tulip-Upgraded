// ─── eSIM catalogue: countries + regions + bundles ───

export type Bundle = {
  id: string;
  placeId: string;
  type: 'fixed' | 'unlimited';
  gb: number | null; // null = unlimited
  days: number;
  usd: number;
  popular?: boolean;
  // Present when the bundle came from the live provider catalog (enables ordering).
  packageCode?: string;
  providerPriceMinor?: number;
  periodNum?: number;
  /** Backend-computed IQD sale price (per-country/per-bundle rules applied). When
   *  present the UI shows/charges this instead of recomputing from the global markup. */
  saleIqdMinor?: number;
};

export type PaymentMethod = { id: 'fib' | 'loyalty'; name: string; desc: string };

export const PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'fib', name: 'FIB', desc: 'First Iraqi Bank' },
  { id: 'loyalty', name: 'Loyalty', desc: 'Pay with loyalty' },
];
