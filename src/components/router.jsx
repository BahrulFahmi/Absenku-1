import { useEffect, useState } from 'react';

// Router hash sederhana: #/k/beranda, #/a/dashboard, dst.
export function useRoute() {
  const [h, setH] = useState(() => window.location.hash);
  useEffect(() => {
    const f = () => setH(window.location.hash);
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h.replace(/^#\/?/, '');
}

export const go = (p) => { window.location.hash = '#/' + p; };

export function Redirect({ to }) {
  useEffect(() => { go(to); }, [to]);
  return null;
}
