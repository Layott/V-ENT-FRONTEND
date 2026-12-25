/**
 * What kinds of organisation there are, from the server's own list
 * (`Organization.TYPE_CHOICES`), for every form that asks. Null until it arrives.
 */
import { useEffect, useState } from 'react';
import { getJson } from '@/lib/apiCache';

export function useOrgTypes() {
  const [types, setTypes] = useState(null);
  useEffect(() => {
    let on = true;
    getJson(`${process.env.NEXT_PUBLIC_API_URL}/organization/types/`).then(body => {
      if (on) setTypes(body?.data?.types || null);
    }).catch(() => {});
    return () => { on = false; };
  }, []);
  return types;
}
