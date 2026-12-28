import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Download, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { APP_VERSION, RELEASES_URL, desktop } from '../lib/app';
import { getUpdate, isUpdaterOpen, setUpdaterOpen, subscribeUpdate, subscribeUpdater } from '../lib/updates';
import './updateDialog.css';

type Phase = 'ask' | 'download' | 'install' | 'error' | 'manual';
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

/** "Update now": download animation, then installing animation, then the app restarts on the new version. Free: files come from the GitHub release. */
export function UpdateDialog() {
  const open = useSyncExternalStore(subscribeUpdater, isUpdaterOpen);
  const upd = useSyncExternalStore(subscribeUpdate, getUpdate);
  const [phase, setPhase] = useState<Phase>('ask');
  const [pct, setPct] = useState(0);
  const [info, setInfo] = useState('');
  const [err, setErr] = useState('');
  const busy = useRef(false);

  useEffect(() => { if (open) { setPhase('ask'); setPct(0); setInfo(''); setErr(''); busy.current = false; } }, [open]);
  useEffect(() => {
    const d = desktop();
    if (!open || !d?.onUpdProgress) return;
    return d.onUpdProgress((p) => { setPct(Math.max(0, Math.min(100, p.percent))); setInfo(`${mb(p.done)} of ${mb(p.total)} · ${mb(p.perSecond)}/s`); });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy.current) setUpdaterOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  if (!open || !upd) return null;
  const d = desktop();

  const start = async () => {
    busy.current = true;
    if (upd.kind === 'web') { // web files: the browser (or the app's web copy) just needs a refresh
      setPhase('download');
      if (d) { setInfo('Fetching the new files…'); await d.checkUpdate(); }
      setPct(100); setPhase('install');
      setTimeout(() => window.location.reload(), 1600);
      return;
    }
    const sup = await d?.updSupport?.();
    if (!d || !sup?.native) { busy.current = false; setPhase('manual'); return; }
    setPhase('download');
    const r = await d.updDownload!();
    if (!r.ok) { busy.current = false; setErr(r.error || 'The update could not be downloaded.'); setPhase('error'); return; }
    setPct(100); setPhase('install');
    await d.updInstall!();
  };

  return (
    <div className="msx-upd-back" role="dialog" aria-modal="true" aria-label="Update Malayalam Studio">
      <div className="msx-upd">
        <div className={`msx-upd-art ${phase}`} aria-hidden="true">
          {phase === 'install' ? <RefreshCw size={34} className="msx-upd-gear" /> : phase === 'download' ? <Download size={34} className="msx-upd-arrow" /> : <Sparkles size={34} />}
        </div>
        {phase === 'ask' && (<>
          <h2>Version {upd.version} is ready</h2>
          <p>You have {desktop()?.version || APP_VERSION}. The update downloads here, installs itself and the app restarts. Please save your work first.</p>
          <div className="msx-upd-row"><button type="button" className="msx-upd-btn" onClick={() => setUpdaterOpen(false)}>Later</button><button type="button" className="msx-upd-btn primary" onClick={() => void start()}>Update now</button></div>
        </>)}
        {phase === 'download' && (<>
          <h2>Downloading version {upd.version}…</h2>
          <div className={`msx-upd-bar${pct <= 0 ? ' indeterminate' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><i style={{ width: `${Math.max(pct, 4)}%` }} /></div>
          <p className="msx-upd-info">{pct > 0 ? `${Math.round(pct)}% · ${info}` : info || 'Starting…'}</p>
        </>)}
        {phase === 'install' && (<>
          <h2>Installing…</h2>
          <div className="msx-upd-bar indeterminate"><i style={{ width: '100%' }} /></div>
          <p className="msx-upd-info">{d ? 'Malayalam Studio will close and open again in a few seconds.' : 'Reloading with the new version…'}</p>
        </>)}
        {phase === 'manual' && (<>
          <h2>Update by download</h2>
          <p>{d ? 'This copy (portable or unpacked) cannot update itself. Download the new version, then run it.' : 'Download the new version.'}</p>
          <div className="msx-upd-row"><button type="button" className="msx-upd-btn" onClick={() => setUpdaterOpen(false)}>Close</button><button type="button" className="msx-upd-btn primary" onClick={() => { const u = upd.url || RELEASES_URL; if (d) d.openExternal(u); else window.open(u, '_blank', 'noopener'); setUpdaterOpen(false); }}>Open download page</button></div>
        </>)}
        {phase === 'error' && (<>
          <h2>Update did not finish</h2>
          <p role="alert">{err}</p>
          <div className="msx-upd-row"><button type="button" className="msx-upd-btn" onClick={() => setUpdaterOpen(false)}>Close</button><button type="button" className="msx-upd-btn primary" onClick={() => void start()}>{busy.current ? <Loader2 size={14} className="msx-upd-gear" /> : null}Try again</button></div>
        </>)}
      </div>
    </div>
  );
}
