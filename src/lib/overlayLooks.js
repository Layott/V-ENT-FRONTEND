// The server doors of the overlay looks, the production kit and the studio
// files, for a tournament or an event. Every answer comes back the same way:
// {ok, body, data, code}. A request that got no answer is code NETWORK; a
// server that answered with its own failure is SERVER_ERROR.

const API = process.env.NEXT_PUBLIC_API_URL;

export function looksApi(kind, ownerRef, token) {
  const owner = `${API}/${kind}/${ownerRef}`;

  const call = async (path, { method = 'GET', body } = {}) => {
    const file = typeof FormData !== 'undefined' && body instanceof FormData;
    try {
      const res = await fetch(`${owner}/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body && !file ? { 'Content-Type': 'application/json' } : {}),
        },
        body: file || !body ? body : JSON.stringify(body),
      });
      const answer = await res.json().catch(() => ({}));
      return {
        ok: res.ok && answer.status === 'success',
        body: answer, data: answer.data || {},
        code: res.status >= 500 ? 'SERVER_ERROR' : answer.code || '',
      };
    } catch {
      return { ok: false, body: {}, data: {}, code: 'NETWORK' };
    }
  };

  return {
    overlays: () => call('overlays/'),
    elements: (id) => call(`overlays/${id}/elements/`),
    looks: (id) => call(`overlays/${id}/looks/`),
    saveLooks: (id, looks, version) => call(`overlays/${id}/looks/`, { method: 'PUT', body: { looks, version } }),
    saveWiring: (id, bindings, version) => call(`overlays/${id}/bindings/`, { method: 'POST', body: { bindings, version } }),
    kit: () => call('kit/'),
    saveKit: (kit, version) => call('kit/', { method: 'PUT', body: { kit, version } }),
    applyKit: (keys, to) => call('kit/apply/', { method: 'POST', body: { keys, to } }),
    assets: () => call('studio/assets/'),
    upload: (file) => {
      const form = new FormData();
      form.append('file', file);
      form.append('name', file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      return call('studio/assets/', { method: 'POST', body: form });
    },
    deleteAsset: (assetId) => call(`studio/assets/${assetId}/`, { method: 'DELETE' }),
  };
}

/* One thing on the page changing what is stored (a kit save or apply, a file
   removed, an overlay saved) tells everything else on the page that reads it,
   BEFORE and after. Before, so a screen holding unsaved work can see whether
   what it read is still what is stored: what differs afterwards is then this
   action's own doing, and not somebody else's. */
const listening = new Set();

/** `listener()` runs before the action; what it resolves to runs after it. */
export function onMoving(listener) {
  listening.add(listener);
  return () => { listening.delete(listener); };
}

/** Run `action`, telling every listener but the one that is doing it. */
export async function moving(action, self) {
  const afters = await Promise.all([...listening].filter((l) => l !== self).map((l) => l()));
  try {
    return await action();
  } finally {
    await Promise.all(afters.map((after) => after?.()));
  }
}

/** Where a studio file is used, as names to say before it is deleted. */
export const usedByNames = (usedBy, kitWord) => [...new Set((usedBy || []).map((p) => (p.kit ? kitWord : p.name)))];
