import { useState, useEffect } from 'react';

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  // Strip the temporary cache-busting param added by AppUpdateBanner after reload.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_u')) {
        url.searchParams.delete('_u');
        const clean = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', clean || '/');
      }
    } catch {
      // Ignore malformed URL environments
    }
  }, []);

  useEffect(() => {
    let currentScript: string | null = null;

    // Find the currently running JS bundle hash
    const scripts = document.getElementsByTagName('script');
    for (let i = 0; i < scripts.length; i++) {
      if (scripts[i].src.includes('/assets/index-')) {
        currentScript = scripts[i].src.split('/').pop() || null;
        break;
      }
    }

    const checkForUpdate = async () => {
      // Skip in local development or if update is already detected
      if (!currentScript || updateAvailable) return;

      try {
        // Fetch the latest index.html from Vercel, bypassing the browser cache
        const res = await fetch(`/?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const html = await res.text();

        // Extract the latest JS bundle hash
        const match = html.match(/\/assets\/index-[a-zA-Z0-9_-]+\.js/);
        if (match) {
          const latestScript = match[0].split('/').pop();
          if (latestScript && latestScript !== currentScript) {
            setUpdateAvailable(true);
          }
        }
      } catch {
        // Silent fail on network errors (e.g., user is offline)
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };

    // Check on focus, iOS PWA app resume (visibilitychange), and every 5 minutes
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = setInterval(checkForUpdate, 5 * 60 * 1000);

    return () => {
      window.removeEventListener('focus', checkForUpdate);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(interval);
    };
  }, [updateAvailable]);

  return { updateAvailable };
}
