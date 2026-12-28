/** "Is there a newer version?" – shared by the header About button and the About dialog. */
import { APP_VERSION, IS_DESKTOP, REPO, desktop, isNewer, latestVersion } from './app';

export interface UpdateInfo {
  version: string;
  /** web = reload (browser) / refresh (desktop web files); app = new Windows installer */
  kind: 'web' | 'app';
  url: string;
}

let current: UpdateInfo | null = null;
const listeners = new Set<() => void>();
export const subscribeUpdate = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getUpdate = (): UpdateInfo | null => current;

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  let found: UpdateInfo | null = null;
  try {
    if (IS_DESKTOP && REPO) {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (r.ok) {
        const rel = await r.json();
        const v = String(rel.tag_name || '').replace(/^v/, '');
        if (v && isNewer(v, desktop()?.version || APP_VERSION)) found = { version: v, kind: 'app', url: String(rel.html_url || '') };
      }
    }
  } catch { /* offline */ }
  if (!found) {
    const l = await latestVersion();
    if (l && isNewer(l.version)) found = { version: l.version, kind: 'web', url: '' };
  }
  current = found;
  listeners.forEach((l) => l());
  return found;
}

/* ---- the "Update now" window (opened from About / the header badge) ---- */
let updaterOpen = false;
const openListeners = new Set<() => void>();
export const subscribeUpdater = (fn: () => void): (() => void) => { openListeners.add(fn); return () => openListeners.delete(fn); };
export const isUpdaterOpen = (): boolean => updaterOpen;
export function setUpdaterOpen(v: boolean): void { updaterOpen = v; openListeners.forEach((l) => l()); }
