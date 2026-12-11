'use client';

// The currencies an event's ticket prices may be set in (inbox 642), as the
// server says: GET /event/price-currencies/. Naira first; each row carries its
// step and the least a card can be charged in it. Asked once per page load and
// shared, because the create and edit screens both need it and the list only
// changes when the payment account does.

import { useEffect, useState } from 'react';

const NAIRA_ONLY = [{ code: 'NGN', label: 'Nigerian naira', step: '0.01', minimum: '0' }];
let cached = null;
let pending = null;

function ask() {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/price-currencies/`)
      .then(res => res.json())
      .then(body => {
        const rows = body?.status === 'success' ? body.data?.currencies : null;
        cached = Array.isArray(rows) && rows.length ? rows : NAIRA_ONLY;
        return cached;
      })
      .catch(() => {
        // Not cached, so the next page asks again. Naira meanwhile: it is
        // always chargeable, and offering a currency nobody confirmed is not.
        pending = null;
        return NAIRA_ONLY;
      });
  }
  return pending;
}

export default function usePriceCurrencies() {
  const [list, setList] = useState(cached || NAIRA_ONLY);
  const [loading, setLoading] = useState(!cached);
  useEffect(() => {
    let live = true;
    ask().then(rows => {
      if (!live) return;
      setList(rows);
      setLoading(false);
    });
    return () => { live = false; };
  }, []);
  return { currencies: list, loading };
}
