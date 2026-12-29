import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { marked } from 'marked';
import { Copy, FileUp, KeyRound, Loader2, Send, Settings, Sparkles, Trash2, X } from 'lucide-react';
import { AiError, PROVIDERS, chatAuto, connect, diagnose, forgetAllKeys, isConfigured, listModels, loadAi, modelOf, providerInfo, rankModels, saveAi, saveKey, testKey, type AiSettings, type ChatMsg, type ProviderId } from '../../lib/ai/providers';
import { LANGS, OPS, SCRIPT_RANGES, TONES, buildPrompt, hasMalayalam, type OpId } from '../../lib/ai/prompts';
import { extractFile, stopOcr, type Extracted } from '../../lib/ai/files';
import { secureAvailable } from '../../lib/ai/secrets';
import { DEFAULT_FONT, fontByFamily, quoteFamily } from '../../lib/fonts';
import { docToUnicodeText } from '../../editor/docTools';
import './ai.css';

interface Bubble { id: number; role: 'user' | 'ai'; text: string; op?: OpId; error?: boolean }
let uid = 1;

const mdToHtml = (md: string) => marked.parse(md, { async: false, gfm: true, breaks: true }) as string;

interface Props { editor: Editor; onClose(): void; toast(m: string): void; openFonts(): void }

export function AiPanel({ editor, onClose, toast, openFonts }: Props) {
  const [s, setS] = useState<AiSettings | null>(null);
  const [secure, setSecure] = useState(true);
  const [view, setView] = useState<'chat' | 'settings'>('chat');
  const [op, setOp] = useState<OpId>('write');
  const [lang, setLang] = useState('ml');
  const [tone, setTone] = useState<string>(TONES[0]);
  const [prompt, setPrompt] = useState('');
  const [useDoc, setUseDoc] = useState(true);
  const [files, setFiles] = useState<Extracted[]>([]);
  const [busy, setBusy] = useState('');
  const [live, setLive] = useState('');
  const [secs, setSecs] = useState(0);
  const ctlRef = useRef<AbortController | null>(null);
  const liveRef = useRef('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abort = useRef(0);

  useEffect(() => { void loadAi().then(setS); void secureAvailable().then(setSecure); return () => { void stopOcr(); }; }, []);
  useEffect(() => { // seconds counter while the AI works
    if (!busy) { setSecs(0); return; }
    const t0 = Date.now(); const iv = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [!!busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [bubbles, busy]);

  const update = (patch: Partial<AiSettings>) => setS((cur) => { if (!cur) return cur; const n = { ...cur, ...patch }; saveAi(n); return n; });

  const opInfo = OPS.find((o) => o.id === op)!;

  const selectedText = () => { const { from, to, empty } = editor.state.selection; return empty ? '' : editor.state.doc.textBetween(from, to, '\n'); };

  const run = useCallback(async (override?: { op: OpId; prompt: string }) => {
    if (!s || busy) return;
    const theOp = override?.op ?? op;
    const info = OPS.find((o) => o.id === theOp)!;
    const instruction = override?.prompt ?? prompt;
    const sel = selectedText();
    const text = info.needsText || theOp === 'chat' ? (sel || (useDoc ? docToUnicodeText(editor) : '')) : '';
    const attachments = files.map((f) => `--- ${f.name} ---\n${f.text}`).join('\n\n');
    if (info.needsText && !text.trim() && !attachments.trim()) { toast(`“${info.label}” needs some text — select it on the page, or attach a file`); return; }
    if (!info.needsText && !instruction.trim() && !attachments.trim()) { toast('Describe what you want first'); return; }
    const { system, user } = buildPrompt({ op: theOp, prompt: instruction, text, attachments, lang, tone });
    const history: ChatMsg[] = theOp === 'chat'
      ? bubbles.filter((b) => !b.error).slice(-6).map((b) => ({ role: b.role === 'ai' ? 'assistant' : 'user', parts: [{ text: b.text }] }))
      : [];
    const images = files.filter((f) => f.image).map((f) => ({ image: f.image! }));
    const ticket = ++abort.current;
    setBubbles((b) => [...b, { id: uid++, role: 'user', text: `${info.icon} ${info.label}${instruction.trim() ? ` — ${instruction.trim()}` : ''}${sel ? '  (selected text)' : ''}` }]);
    setPrompt('');
    setBusy('Waiting for the AI…'); liveRef.current = '';
    const ctl = new AbortController(); ctlRef.current = ctl;
    try {
      const { text: out, switched, via } = await chatAuto(s, [{ role: 'system', parts: [{ text: system }] }, ...history, { role: 'user', parts: [{ text: user }, ...images] }], { temperature: theOp === 'grammar' ? 0.1 : 0.5, signal: ctl.signal, onText: (t) => { liveRef.current = t; if (ticket === abort.current) { setLive(t); setBusy('Writing…'); } } });
      if (via) toast(`${providerInfo(s.provider).name} free limit reached — answered by ${via} instead`);
      if (switched) { setS({ ...s }); toast(`The AI model was updated automatically to ${switched}`); }
      if (ticket === abort.current) setBubbles((b) => [...b, { id: uid++, role: 'ai', text: out.trim(), op: theOp }]);
    } catch (e) {
      if (ctl.signal.aborted) { if (liveRef.current.trim()) setBubbles((b) => [...b, { id: uid++, role: 'ai', text: liveRef.current.trim(), op: theOp }]); toast('Stopped'); return; }
      const msg = e instanceof AiError ? e.message : 'Something went wrong. Please try again.';
      if (ticket === abort.current) setBubbles((b) => [...b, { id: uid++, role: 'ai', text: msg, error: true }]);
      if (e instanceof AiError && e.kind === 'key') setView('settings');
    } finally { if (ticket === abort.current) { setBusy(''); setLive(''); } }
  }, [s, busy, op, prompt, useDoc, files, lang, tone, bubbles, editor, toast]);

  const attach = async (list: FileList | null) => {
    if (!list || !s) return;
    for (const f of Array.from(list)) {
      try {
        setBusy(`Reading ${f.name}…`);
        const r = await extractFile(f, { ocrLangs: s.ocrLangs, localFirst: s.localFirst, visionOk: providerInfo(s.provider).vision, onStatus: setBusy });
        setFiles((x) => [...x, r]);
        if (r.truncated) toast(`“${f.name}” is long — only the first part is used to stay inside the free limit`);
        else if (!r.chars && !r.image) toast(`No text found in “${f.name}”`);
      } catch (e) { toast(e instanceof Error ? e.message : 'Could not read that file'); }
    }
    setBusy('');
    if (fileRef.current) fileRef.current.value = '';
  };

  /* ---- put the answer on the page; make sure a font that can show the script is used ---- */
  const place = (md: string, mode: 'insert' | 'replace' | 'all') => {
    const html = mdToHtml(md);
    const { from, to } = editor.state.selection;
    let start = from;
    const chain = editor.chain().focus();
    if (mode === 'all') { chain.clearContent().run(); start = 1; }
    else if (mode === 'replace' && from !== to) { chain.deleteSelection().run(); }
    const sizeBefore = editor.state.doc.content.size;
    editor.chain().focus().insertContentAt(mode === 'all' ? 1 : editor.state.selection.from, html).run();
    const end = start + (editor.state.doc.content.size - sizeBefore);
    if (hasMalayalam(md)) {
      const cur = fontByFamily(String(editor.getAttributes('textStyle').fontFamily ?? ''));
      if (!cur || cur.series !== 'unicode') { editor.chain().setTextSelection({ from: start, to: Math.max(start, end) }).setFontFamily(quoteFamily(DEFAULT_FONT)).setTextSelection(Math.max(start, end)).run(); toast('Malayalam answer placed using a Malayalam font'); }
    }
  };
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Copy was blocked — select the text and press Ctrl+C'); } };

  const otherScript = (t: string) => SCRIPT_RANGES.find(([, re]) => re.test(t))?.[0];

  if (!s) return <aside className="msx-ai no-print"><div className="msx-ai-body"><p className="msx-ai-muted">Loading…</p></div></aside>;
  const ready = isConfigured(s);

  return (
    <aside className="msx-ai no-print" aria-label="AI writing assistant">
      <header className="msx-ai-head">
        <Sparkles size={15} /> <b>AI assistant</b>{ready && <button type="button" className="msx-ai-link" title="Change the AI model" onClick={() => setView('settings')}>{modelOf(s)}</button>}
        <span className="msx-ai-spacer" />
        {ready && <button type="button" className="msx-ai-ib" title="AI settings" aria-label="AI settings" onClick={() => setView(view === 'chat' ? 'settings' : 'chat')}><Settings size={15} /></button>}
        <button type="button" className="msx-ai-ib" title="Close AI panel" aria-label="Close AI panel" onClick={onClose}><X size={16} /></button>
      </header>

      {!ready || view === 'settings'
        ? <Setup s={s} setS={setS} update={update} secure={secure} first={!ready} onDone={() => setView('chat')} toast={toast} />
        : (
          <>
            <div className="msx-ai-ops">
              <select value={op} onChange={(e) => setOp(e.target.value as OpId)} aria-label="What should the AI do?">
                {OPS.map((o) => <option key={o.id} value={o.id}>{o.icon} {o.label}</option>)}
              </select>
              <span className="msx-ai-muted">{opInfo.hint}</span>
            </div>
            <div className="msx-ai-body">
              {!bubbles.length && (
                <div className="msx-ai-hint">
                  <b>{opInfo.icon} {opInfo.label}</b> — {opInfo.hint}.<br />
                  {opInfo.needsText ? 'Select text on the page first, or leave nothing selected to use the whole document.' : 'Type what you need below, for example: “ഒരു ലീവ് അപേക്ഷ എഴുതുക” or “Write a notice about Onam holiday”.'}
                  <br /><span className="msx-ai-muted">The answer comes in the language you write in (or the language you pick).</span>
                </div>
              )}
              {bubbles.map((b) => (
                <div key={b.id} className={`msx-ai-b ${b.role}${b.error ? ' err' : ''}`}>
                  {b.role === 'user' ? b.text : (
                    <>
                      <div className="msx-ai-ans" dangerouslySetInnerHTML={b.error ? undefined : { __html: mdToHtml(b.text) }}>{b.error ? b.text : undefined}</div>
                      {!b.error && (
                        <div className="msx-ai-acts">
                          <button type="button" onClick={() => place(b.text, 'insert')}>Insert</button>
                          <button type="button" onClick={() => place(b.text, 'replace')} title="Replace the selected text">Replace selection</button>
                          <button type="button" onClick={() => { if (confirm('Replace the whole document with this answer?')) place(b.text, 'all'); }}>Replace all</button>
                          <button type="button" onClick={() => copy(b.text)} aria-label="Copy"><Copy size={12} /></button>
                        </div>
                      )}
                      {!b.error && otherScript(b.text) && !hasMalayalam(b.text) && (
                        <div className="msx-ai-note">If these {otherScript(b.text)} letters show as empty boxes, your computer needs a font for that script (Windows usually has one; otherwise install “Noto Sans” for it).</div>
                      )}
                      {!b.error && hasMalayalam(b.text) && <div className="msx-ai-note">Malayalam is placed in a Malayalam font automatically. <button type="button" className="msx-ai-link" onClick={openFonts}>Browse more Malayalam fonts</button></div>}
                    </>
                  )}
                </div>
              ))}
              {live && <div className="msx-ai-b ai"><div className="msx-ai-ans" dangerouslySetInnerHTML={{ __html: mdToHtml(live) }} /></div>}
              {busy && (
                <div className="msx-ai-busy" role="status">
                  <div className="msx-ai-busyrow"><Loader2 size={14} className="msx-ai-spin" /> <b>{busy}</b> <span className="msx-ai-spacer" /><span>{secs} s</span><button type="button" className="msx-ai-link" onClick={() => ctlRef.current?.abort()}>Stop</button></div>
                  <div className="msx-ai-prog" aria-hidden="true"><i /></div>
                  <small>{live ? `${live.trim().split(/\s+/).filter(Boolean).length} words so far — the answer is being written live.` : secs < 20 ? 'Sending your request…' : 'Still waiting. Long documents can take up to a minute or two; you can press Stop any time.'}</small>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <div className="msx-ai-compose">
              {(opInfo.usesLang || opInfo.usesTone) && (
                <div className="msx-ai-row">
                  {opInfo.usesLang && <label>Language <select value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map((l) => <option key={l.id} value={l.id}>{l.native} · {l.name}</option>)}</select></label>}
                  {opInfo.usesTone && <label>Tone <select value={tone} onChange={(e) => setTone(e.target.value)}>{TONES.map((t) => <option key={t}>{t}</option>)}</select></label>}
                </div>
              )}
              {opInfo.needsText && <label className="msx-ai-chk"><input type="checkbox" checked={useDoc} onChange={(e) => setUseDoc(e.target.checked)} /> Use the whole document when nothing is selected</label>}
              {!!files.length && (
                <div className="msx-ai-files">
                  {files.map((f, i) => (
                    <span key={i} className="msx-ai-chip" title={`${f.how} · ${f.chars.toLocaleString()} characters`}>
                      {f.name} <i>{f.image ? 'picture' : `${Math.ceil(f.chars / 1000)}k`}</i>
                      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={11} /></button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                value={prompt}
                rows={3}
                placeholder={opInfo.needsText ? 'Optional: tell the AI more (for example “make it shorter”)…' : 'Describe what you want…  (Ctrl+Enter to send)'}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run(); } }}
              />
              <div className="msx-ai-row">
                <input ref={fileRef} type="file" hidden multiple accept=".txt,.md,.markdown,.csv,.html,.htm,.docx,.pdf,.mlstudio,image/*" onChange={(e) => void attach(e.target.files)} />
                <button type="button" className="msx-ai-btn ghost" onClick={() => fileRef.current?.click()} title="Attach text, Word, PDF or picture. Read on this device first; only the text is sent."><FileUp size={14} /> Attach</button>
                <button type="button" className="msx-ai-btn ghost" onClick={() => void run({ op: 'chat', prompt })} disabled={!!busy || !prompt.trim()} title="Ask a free question or follow up on the last answer">Ask</button>
                <span className="msx-ai-spacer" />
                {bubbles.length > 0 && <button type="button" className="msx-ai-ib" title="Clear the conversation" aria-label="Clear the conversation" onClick={() => setBubbles([])}><Trash2 size={14} /></button>}
                <button type="button" className="msx-ai-btn" disabled={!!busy} onClick={() => void run()}><Send size={14} /> {opInfo.label}</button>
              </div>
            </div>
          </>
        )}
    </aside>
  );
}

/* ------------------------------------------------------------------ first-time setup + settings */
function Setup({ s, setS, update, secure, first, onDone, toast }: { s: AiSettings; setS: React.Dispatch<React.SetStateAction<AiSettings | null>>; update(p: Partial<AiSettings>): void; secure: boolean; first: boolean; onDone(): void; toast(m: string): void }) {
  const [pid, setPid] = useState<ProviderId>(s.provider);
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; err?: string }>({});
  const [models, setModels] = useState<string[]>([]);
  const [diag, setDiag] = useState<string[] | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const p = providerInfo(pid);
  const has = !!s.keys[pid];

  const refreshModels = async (cfg: AiSettings, id: ProviderId) => { try { setModels(await listModels(cfg, id)); } catch { setModels([]); } };
  useEffect(() => { if (s.keys[pid]) void refreshModels(s, pid); else setModels([]); }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveAndTest = async () => {
    const clean = key.replace(/\s+/g, '');
    if (clean.length < 12) return setState({ err: 'That looks too short. Paste the whole key.' });
    setState({ busy: true }); // checks the key by asking which models it can use (no allowance spent)
    const draft: AiSettings = { ...s, provider: pid, keys: { ...s.keys, [pid]: clean } };
    let chosen = s.models[pid] || p.defaultModel;
    try { chosen = await connect(draft, pid); }
    catch (e) { return setState({ err: e instanceof AiError ? e.message : 'Test failed.' }); }
    s.models[pid] = chosen;
    const stored = await saveKey(s, pid, clean);
    if (!stored) return setState({ err: 'Could not store the key safely on this device, so it was NOT saved.' });
    setKey(''); setShow(false);
    const next = { ...s, provider: pid, keys: { ...s.keys, [pid]: clean }, models: { ...s.models, [pid]: chosen } };
    setS(next); saveAi(next); setState({});
    toast(`${p.name} connected · model ${chosen}`);
    void refreshModels(next, pid);
    if (first) onDone();
  };
  const forget = async () => {
    if (!confirm('Remove all saved API keys from this device?')) return;
    const n = { ...s }; await forgetAllKeys(n); setS({ ...n, keys: {} }); setState({}); toast('All keys removed from this device');
  };

  return (
    <div className="msx-ai-body msx-ai-setup">
      {first
        ? <><h3>Set up your free AI helper (one time)</h3><p className="msx-ai-muted">The AI runs on a free account with the company you choose. You need a free <b>API key</b> — it is like a password that lets this app talk to the AI for you. Takes about 2 minutes.</p></>
        : <h3>AI settings</h3>}

      <div className="msx-ai-prov">
        {PROVIDERS.map((x) => (
          <button key={x.id} type="button" className={pid === x.id ? 'on' : ''} onClick={() => { setPid(x.id); setState({}); if (s.keys[x.id] && s.provider !== x.id) update({ provider: x.id }); }}>
            <b>{x.name}{s.keys[x.id] ? ' ✓' : ''}</b><span>{x.tagline}</span>
          </button>
        ))}
      </div>

      {!has && (
        <ol className="msx-ai-steps">
          {p.steps.map((t, i) => <li key={i}>{t}</li>)}
        </ol>
      )}
      <a className="msx-ai-btn link" href={p.keyUrl} target="_blank" rel="noopener noreferrer">{has ? 'Open the key page' : `1 · Open ${p.name} key page ↗`}</a>

      <label className="msx-ai-field">
        <span><KeyRound size={13} /> {has ? 'Replace your key' : '2 · Paste your key here'} <i>({p.keyHint})</i></span>
        <div className="msx-ai-keyrow">
          <input type={show ? 'text' : 'password'} value={key} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name="msx-ai-key" placeholder={has ? '•••••••• saved' : 'Paste key'} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveAndTest(); }} />
          <button type="button" className="msx-ai-btn ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
      </label>
      {state.err && <div className="msx-ai-err" role="alert">{state.err}</div>}
      <div className="msx-ai-row">
        <button type="button" className="msx-ai-btn" disabled={state.busy || !key.trim()} onClick={() => void saveAndTest()}>{state.busy ? <><Loader2 size={14} className="msx-ai-spin" /> Testing…</> : '3 · Save & test'}</button>
        {!first && <button type="button" className="msx-ai-btn ghost" onClick={onDone}>Back</button>}
      </div>
      <p className="msx-ai-note">{p.note}</p>

      <div className="msx-ai-safe">
        🔒 <b>Your key stays on this computer.</b> It is stored {secure ? 'encrypted' : 'only for this session (this browser cannot encrypt storage)'} — {typeof window !== 'undefined' && (window as unknown as { mlDesktop?: unknown }).mlDesktop ? 'by Windows' : 'by your browser with AES-256'} — and is never uploaded to us or to any server except the AI company you chose, only when you press a button. Nobody else can read it from this page. Remove it any time below.
      </div>

      {has && (
        <>
          <label className="msx-ai-field">
            <span>Model for {p.name}</span>
            <select value={s.models[pid] || p.defaultModel} onChange={(e) => update({ provider: pid, models: { ...s.models, [pid]: e.target.value } })}>
              {[...new Set([s.models[pid] || p.defaultModel, ...models])].map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="msx-ai-chk"><input type="radio" name="useprov" checked={s.provider === pid} onChange={() => update({ provider: pid })} /> Use {p.name} for my requests</label>
          <label className="msx-ai-chk"><input type="checkbox" checked={s.localFirst} onChange={(e) => update({ localFirst: e.target.checked })} /> Turn pictures and PDFs into text on this computer first (saves your free allowance)</label>
          <label className="msx-ai-field"><span>Languages in pictures (OCR)</span>
            <select value={s.ocrLangs} onChange={(e) => update({ ocrLangs: e.target.value })}>
              <option value="eng+mal">English + Malayalam</option><option value="eng">English only</option><option value="mal">Malayalam only</option>
            </select>
          </label>
          <div className="msx-ai-row">
            <button type="button" className="msx-ai-btn ghost" onClick={async () => { const n = { ...s }; await saveKey(n, pid, ''); setS({ ...n, keys: { ...n.keys } }); toast(`${p.name} key removed`); }}>Remove {p.name} key</button>
            <button type="button" className="msx-ai-btn danger" onClick={() => void forget()}>Remove all keys</button>
          </div>
          <div className="msx-ai-row"><button type="button" className="msx-ai-btn ghost" disabled={diagBusy} onClick={() => { setDiag([]); setDiagBusy(true); void diagnose({ ...s, provider: pid }, (l) => setDiag((d) => [...(d ?? []), l])).finally(() => setDiagBusy(false)); }}>{diagBusy ? 'Testing…' : 'Test connection'}</button></div>
          {diag && <pre className="msx-ai-diag">{diag.join('\n')}</pre>}
          {isConfigured(s) && <div className="msx-ai-row"><button type="button" className="msx-ai-btn" onClick={onDone}>Done</button></div>}
        </>
      )}
      <p className="msx-ai-muted small">{s.keys[pid] ? '' : `${p.name} has no key yet — add one above to use it. `}Now used for your requests: <b>{providerInfo(s.provider).name}</b> · {modelOf(s)}</p>
    </div>
  );
}
