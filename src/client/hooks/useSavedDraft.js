import { useEffect, useRef, useState } from 'react';
import { getDraft, saveDraft, deleteDraft } from '../api/drafts.js';
import { IS_DEMO } from '../config/demo.js';
import { useAuth } from '../context/AuthContext.jsx';

// A draft belongs to this signed-in author and form context. Version checks keep
// another open browser tab from silently replacing newer saved work.
export function useSavedDraft(kind, contextId, onRestore, enabled = true) {
  const { user } = useAuth();
  const restore = useRef(onRestore);
  restore.current = onRestore;
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(enabled && !IS_DEMO);
  const [error, setError] = useState('');
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setDraft(null);
    setError('');
    if (!enabled || IS_DEMO) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getDraft(kind, contextId)
      .then((saved) => {
        if (!active) return;
        setDraft(saved);
        restore.current(saved?.data ?? null, saved);
      })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, contextId, enabled, user?.id, loadKey]);

  async function save(data, files, retainFileIds) {
    const saved = await saveDraft(kind, contextId, data, draft?.version ?? 0, files, retainFileIds, draft?.id);
    setDraft(saved);
    setError('');
    return saved;
  }

  async function discard() {
    if (draft) await deleteDraft(kind, contextId, draft);
    setDraft(null);
    setError('');
  }

  return {
    draft, loading, error, save, discard,
    retry: () => setLoadKey((value) => value + 1),
    published: () => setDraft(null),
    publishFields: draft ? { draftId: draft.id, draftVersion: draft.version } : {},
  };
}
