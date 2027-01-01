/**
 * Saves a page's lines as they are filled in (Daily Output; user, 1 Jan 2027: "saved as it gets filled"). Each line is
 * saved on its own and one save at a time, so an earlier answer never lands over a later figure; what changed while a save
 * was out goes next. A save that could not get through is kept and tried again; one the server refuses is not, and says why.
 */
export const RETRY_MS = 8000;
/** Refused for what was sent or who sent it: sending it again changes nothing. */
const refused = (err) => err?.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);

/**
 * @param {(id: string, body: object) => Promise<object>} send
 * @param {(id: string, line: object) => void} onSaved
 * @param {(states: Record<string, { state: 'saving'|'waiting'|'refused', body: object, message?: string }>) => void} onChange
 */
export function createLineSaver({ send, onSaved, onChange, retryMs = RETRY_MS }) {
  const lines = new Map();   // id → { state, body: not yet saved, message }
  let timer = null; let closed = false;
  const tell = () => { if (!closed) onChange(Object.fromEntries([...lines].map(([id, l]) => [id, { ...l }]))); };

  const run = async (id) => {
    const l = lines.get(id);
    if (!l || l.out) return;
    const body = l.body;
    Object.assign(l, { out: true, state: 'saving', body: {}, sent: body, message: undefined });
    tell();
    try {
      const line = await send(id, body);
      l.out = false; l.sent = null;
      if (Object.keys(l.body).length) { run(id); return; }
      lines.delete(id);
      if (!closed) onSaved(id, line);
    } catch (err) {
      // what was typed meanwhile stands over what did not get through
      Object.assign(l, { out: false, sent: null, body: { ...body, ...l.body }, state: refused(err) ? 'refused' : 'waiting', message: err?.message ?? String(err) });
      if (l.state === 'waiting' && !timer) timer = setTimeout(retry, retryMs);
    }
    tell();
  };
  const retry = () => {
    clearTimeout(timer); timer = null;
    for (const [id, l] of lines) if (l.state === 'waiting') run(id);
  };

  return {
    save(id, body) {
      const l = lines.get(id);
      if (l) Object.assign(l.body, body); else lines.set(id, { state: 'saving', body: { ...body } });
      if (!l?.out) run(id);
    },
    retry,
    /** Something typed here is not in the system yet. */
    unsaved: () => lines.size > 0,
    open() { closed = false; tell(); },
    /** The page is gone: nothing more is told, and what still waits keeps being tried. */
    close() { closed = true; },
  };
}
