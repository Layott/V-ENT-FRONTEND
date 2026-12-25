'use client';

import { useEffect, useState } from 'react';

// The published coin rates, asked of the server. The starting values match the
// published rate, so a figure is never blank while the answer is on its way.
export default function usePrizeRates() {
  const [rates, setRates] = useState({ ngn_per_coin: 1000, ngn_per_usd: 1500 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/prize-rates/`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && body?.data) setRates(body.data);
      } catch {
        /* the starting values stand */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return rates;
}
