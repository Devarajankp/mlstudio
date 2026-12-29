/**
 * AI providers – all three have a free tier and can be called straight from the user's own device with the user's own key.
 * The key is stored only on this device, encrypted (see secrets.ts), and is sent only to the provider the person chose.
 */
import { desktop } from '../app';
import { getSecret, setSecret, wipeSecrets } from './secrets';

export type ProviderId = 'gemini' | 'groq' | 'openrouter';

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  tagline: string;
  keyUrl: string;
  keyHint: string;
  defaultModel: string;
  /** can this provider read pictures directly? (otherwise we always convert pictures to text on the device) */
  vision: boolean;
  steps: string[];
  note: string;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    tagline: 'Best for Malayalam and other Indian languages · recommended',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Starts with AIza…',
    defaultModel: 'gemini-flash-latest', // Google keeps this name pointing at its current Flash model
    vision: true,
    steps: [
      'Open the link below. Sign in with any Google (Gmail) account.',
      'Press the blue “Create API key” button. If it asks for a project, choose “Create API key in new project”.',
      'Your key appears (it looks like AIzaSy…). Press the copy icon next to it.',
      'Come back here, paste it in the box and press “Save & test”.',
    ],
    note: 'Free daily allowance, no card needed. Google may use text sent on the free plan to improve its products, so avoid private or confidential documents.',
  },
  {
    id: 'groq',
    name: 'Groq',
    tagline: 'Very fast answers · good for English and quick edits',
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'Starts with gsk_…',
    defaultModel: 'llama-3.3-70b-versatile',
    vision: false,
    steps: [
      'Open the link below and sign up (Google or email login is fine).',
      'Press “Create API Key”, type any name (for example “Malayalam Studio”) and press Submit.',
      'Copy the key shown (starts with gsk_). Groq shows it only once, so copy it now.',
      'Come back here, paste it in the box and press “Save & test”.',
    ],
    note: 'Free allowance with per-minute and per-day limits. Malayalam quality is weaker than Gemini on some models.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: 'One key, many free models',
    keyUrl: 'https://openrouter.ai/keys',
    keyHint: 'Starts with sk-or-…',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    vision: false,
    steps: [
      'Open the link below and sign in (Google or GitHub is fine).',
      'Press “Create Key”, give it any name and press Create.',
      'Copy the key (starts with sk-or-).',
      'Come back here, paste it in the box and press “Save & test”. Choose a model that ends with “:free” — those cost nothing.',
    ],
    note: 'Models whose name ends with “:free” have a small daily limit. Free models can change or be busy at times.',
  },
];

export const providerInfo = (id: ProviderId): ProviderInfo => PROVIDERS.find((p) => p.id === id)!;

/* ------------------------------------------------------------------ settings (device only) */
export interface AiSettings {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** turn pictures / PDFs into text on this device before sending (saves the free allowance) */
  localFirst: boolean;
  /** languages used when reading pictures: Tesseract codes joined with + */
  ocrLangs: string;
}
const KEY = 'msx-ai-settings';
const DEFAULTS: AiSettings = { provider: 'gemini', keys: {}, models: {}, localFirst: true, ocrLangs: 'eng+mal' };

/**
 * Only the harmless choices (provider, model, switches) go to localStorage.
 * API keys are kept in the encrypted store (see secrets.ts) and live in memory only while the app is open.
 */
export async function loadAi(): Promise<AiSettings> {
  let saved: Partial<AiSettings> & { keys?: unknown } = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
  if ('keys' in saved) { // clean up: a key must never sit in plain storage
    delete saved.keys;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* ignore */ }
  }
  const s: AiSettings = { ...DEFAULTS, ...saved, keys: {} };
  for (const p of PROVIDERS) { const k = await getSecret(p.id); if (k) s.keys[p.id] = k; }
  return s;
}
/** Save the harmless choices. Keys are NOT saved here – use saveKey(). */
export function saveAi(s: AiSettings): void {
  const { keys: _keys, ...plain } = s; void _keys;
  try { localStorage.setItem(KEY, JSON.stringify(plain)); } catch { /* storage blocked: settings last until reload */ }
}
/** Encrypt and store one key (empty text forgets it). Returns false if it could not be stored safely. */
export async function saveKey(s: AiSettings, provider: ProviderId, key: string): Promise<boolean> {
  const clean = key.replace(/\s+/g, '');
  const ok = await setSecret(provider, clean);
  if (ok) { if (clean) s.keys[provider] = clean; else delete s.keys[provider]; }
  return ok;
}
/** Remove every key from this device. */
export async function forgetAllKeys(s: AiSettings): Promise<void> { await wipeSecrets(); s.keys = {}; }

/* A key is only ever sent to these three hosts, over https. */
const ALLOWED_HOSTS = new Set(['generativelanguage.googleapis.com', 'api.groq.com', 'openrouter.ai']);
function redact(text: string, s?: AiSettings): string {
  let t = text;
  for (const k of Object.values(s?.keys ?? {})) if (k && k.length > 6) t = t.split(k).join('••••');
  return t.replace(/(AIza[\w-]{10,}|gsk_[\w]{10,}|sk-or-[\w-]{10,})/g, '••••');
}
export const isConfigured = (s: AiSettings): boolean => !!s.keys[s.provider];
export const modelOf = (s: AiSettings): string => s.models[s.provider] || providerInfo(s.provider).defaultModel;

/* ------------------------------------------------------------------ chat */
export interface ChatPart { text?: string; image?: { mime: string; base64: string } }
export interface ChatMsg { role: 'system' | 'user' | 'assistant'; parts: ChatPart[] }

export class AiError extends Error {
  constructor(message: string, readonly kind: 'key' | 'limit' | 'network' | 'model' | 'other' = 'other', readonly silent = false) { super(message); }
}

function explain(status: number, body: string): AiError {
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(body)) return new AiError('This key was not accepted. Copy it again from the provider page and paste it without spaces.', 'key');
  if (status === 401 || status === 403) return new AiError('This key was not accepted. Copy it again from the provider page and paste it without spaces.', 'key');
  if (status === 429) return new AiError('The free limit was reached for now (too many requests or today’s allowance used). Wait a minute and try again, or switch to another provider in the AI settings.', 'limit');
  if (status === 404) return new AiError('This model is not available for your key. Open AI settings and pick another model.', 'model');
  if (status >= 500) return new AiError('The AI service is busy. Please try again in a moment.', 'other');
  return new AiError(`The AI service said no (${status}). ${body.slice(0, 160)}`, 'other');
}

/**
 * One place that sends requests. In the Windows app they are sent by the app itself (main process); in the browser by fetch().
 * Both give back a normal Response whose body can be read piece by piece.
 */
let jobId = 1;
let aiBus: { off: () => void; jobs: Map<number, { head: (s: number) => void; chunk: (t: string) => void; end: (e: string) => void }> } | null = null;
function desktopFetch(url: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
  const d = desktop()!;
  if (!aiBus) {
    const jobs = new Map<number, { head: (s: number) => void; chunk: (t: string) => void; end: (e: string) => void }>();
    const off = d.onAi!((kind, id, payload) => { const j = jobs.get(id); if (!j) return; if (kind === 'head') j.head(Number(payload)); else if (kind === 'chunk') j.chunk(String(payload)); else j.end(String(payload)); });
    aiBus = { off, jobs };
  }
  const bus = aiBus;
  const id = jobId++;
  const enc = new TextEncoder();
  return new Promise<Response>((resolve, reject) => {
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    let headed = false;
    const body = new ReadableStream<Uint8Array>({ start(c) { ctrl = c; } });
    const finish = (err?: string) => { bus.jobs.delete(id); if (!headed) { reject(new Error(err || 'failed')); return; } if (err) ctrl.error(new Error(err)); else ctrl.close(); };
    bus.jobs.set(id, {
      head: (status) => { headed = true; resolve(new Response(body, { status })); },
      chunk: (t) => { try { ctrl.enqueue(enc.encode(t)); } catch { /* closed */ } },
      end: (err) => finish(err || undefined),
    });
    signal.addEventListener('abort', () => d.aiAbort!(id), { once: true });
    const h = new Headers(init.headers); const headers: Record<string, string> = {}; h.forEach((v, k) => { headers[k] = v; });
    void d.aiFetch!(id, url, String(init.method || 'GET'), headers, typeof init.body === 'string' ? init.body : undefined).then((r) => { if (r.error && !headed) finish(r.error); });
  });
}
export type Route = 'app' | 'page';
export let lastRoute: Route = 'page';
const send = (url: string, init: RequestInit, signal: AbortSignal, route: Route = 'app'): Promise<Response> =>
  route === 'app' && desktop()?.aiFetch && desktop()?.onAi ? desktopFetch(url, init, signal) : fetch(url, { ...init, signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });

async function http(url: string, init: RequestInit): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new AiError('Blocked: keys are only sent to the AI provider you chose.');
  let r: Response;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45_000); // never wait forever
  let text: string;
  try {
    r = await send(url, init, ctl.signal);
    text = await r.text();
  } catch (e) {
    throw new AiError(ctl.signal.aborted ? 'The AI service did not answer in time. Check your internet connection and try again.' : 'Could not connect. Check your internet connection (and that no firewall or antivirus blocks this app).', 'network');
  } finally { clearTimeout(timer); }
  if (!r.ok) throw explain(r.status, redact(text));
  try { return JSON.parse(text); } catch { throw new AiError('The AI service sent an unreadable answer. Try again.'); }
}

/**
 * Streaming request: the answer arrives piece by piece (so long Malayalam documents are not cut off by a timeout).
 * Gives up only if NOTHING arrives for a while (first piece: 150 s; afterwards 60 s).
 */
async function httpStreamOnce(url: string, init: RequestInit, pick: (j: unknown) => string, onText: ((soFar: string) => void) | undefined, signal: AbortSignal | undefined, route: Route, firstMs: number): Promise<string> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new AiError('Blocked: keys are only sent to the AI provider you chose.');
  const ctl = new AbortController();
  let timer = setTimeout(() => ctl.abort(), firstMs);
  const bump = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), 60_000); };
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', () => ctl.abort(), { once: true }); }
  let out = '';
  try {
    const r = await send(url, init, ctl.signal, route);
    if (!r.ok) throw explain(r.status, redact(await r.text()));
    if (!r.body) { out = pick(JSON.parse(await r.text())); return out; }
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bump();
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try { const piece = pick(JSON.parse(data)); if (piece) { out += piece; onText?.(out); } } catch { /* partial / keep-alive line */ }
      }
    }
    return out;
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (signal?.aborted) throw new AiError('Stopped.', 'other');
    if (out) return out; // connection dropped late: keep what arrived
    throw new AiError(ctl.signal.aborted ? 'The AI service did not answer in time. Check your internet connection and try again.' : 'Could not connect. Check your internet connection (and that no firewall or antivirus blocks this app).', 'network', true);
  } finally { clearTimeout(timer); }
}

/**
 * In the Windows app a request is tried through the app first and, if nothing at all arrives, again through the page
 * (some PCs / security programs only let one of the two routes through). The route that works is remembered.
 */
async function httpStream(url: string, init: RequestInit, pick: (j: unknown) => string, onText?: (soFar: string) => void, signal?: AbortSignal): Promise<string> {
  const both = !!(desktop()?.aiFetch && desktop()?.onAi);
  const plan: Array<[Route, number]> = both
    ? (lastRoute === 'page' ? [['page', 30_000], ['app', 30_000], ['page', 150_000]] : [['app', 30_000], ['page', 30_000], ['app', 150_000]])
    : [['page', 150_000]];
  let err: unknown;
  for (const [route, ms] of plan) {
    try { const out = await httpStreamOnce(url, init, pick, onText, signal, route, ms); lastRoute = route; return out; }
    catch (e) { err = e; if (signal?.aborted || !(e instanceof AiError) || !e.silent) throw e; }
  }
  throw err;
}

const textOf = (m: ChatMsg) => m.parts.map((p) => p.text ?? '').join('\n');

export async function chat(s: AiSettings, messages: ChatMsg[], opts: { temperature?: number; maxTokens?: number; onText?: (soFar: string) => void; signal?: AbortSignal } = {}): Promise<string> {
  const key = s.keys[s.provider];
  if (!key) throw new AiError('Add your API key in AI settings first.', 'key');
  const model = modelOf(s);
  if (s.provider === 'gemini') {
    const system = messages.filter((m) => m.role === 'system').map(textOf).join('\n');
    const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: m.parts.map((p) => (p.image ? { inline_data: { mime_type: p.image.mime, data: p.image.base64 } } : { text: p.text ?? '' })),
    }));
    // "Thinking" models can spend a minute thinking before the first word. For writing tasks that only slows things down,
    // so ask for little/no thinking. If a model rejects the setting, try the next option, and finally none.
    const thinkingTries: Array<Record<string, unknown> | null> = /gemini-3/i.test(model) ? [{ thinkingLevel: 'low' }, null]
      : /pro|gemma/i.test(model) ? [null]
        : [{ thinkingBudget: 0 }, { thinkingLevel: 'low' }, null];
    let out = '';
    for (let i = 0; i < thinkingTries.length; i++) {
      const th = thinkingTries[i];
      try {
        out = await httpStream(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            contents,
            generationConfig: { temperature: opts.temperature ?? 0.5, ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}), ...(th ? { thinkingConfig: th } : {}) },
          }),
        }, (j) => ((j as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> }).candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join(''), opts.onText, opts.signal);
        break;
      } catch (e) {
        const last = i === thinkingTries.length - 1;
        if (last || !(e instanceof AiError) || e.kind === 'key' || e.kind === 'limit' || e.kind === 'network' || e.kind === 'model' || opts.signal?.aborted) throw e;
        // anything else (usually "400: this setting is not supported by this model") → next option
      }
    }
    if (!out) throw new AiError('The AI sent an empty answer (it may have declined, or the model is busy). Try again or reword your request.');
    return out;
  }
  // Groq and OpenRouter speak the same "OpenAI-style" format
  const base = s.provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://openrouter.ai/api/v1';
  const msgs = messages.map((m) => {
    const imgs = m.parts.filter((p) => p.image);
    if (!imgs.length) return { role: m.role, content: textOf(m) };
    return { role: m.role, content: m.parts.map((p) => (p.image ? { type: 'image_url', image_url: { url: `data:${p.image.mime};base64,${p.image.base64}` } } : { type: 'text', text: p.text ?? '' })) };
  });
  const out = await httpStream(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...(s.provider === 'openrouter' ? { 'X-Title': 'Malayalam Studio' } : {}) },
    body: JSON.stringify({ model, messages: msgs, stream: true, temperature: opts.temperature ?? 0.5, ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}) }),
  }, (j) => (j as { choices?: Array<{ delta?: { content?: string } }> }).choices?.[0]?.delta?.content ?? '', opts.onText, opts.signal);
  if (!out) throw new AiError('The AI sent an empty answer. Try again or pick another model.');
  return out;
}

/** The models this key can use (so the list never goes out of date). */
export async function listModels(s: AiSettings, provider = s.provider): Promise<string[]> {
  const key = s.keys[provider];
  if (!key) return [];
  if (provider === 'gemini') {
    const j = (await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } })) as { models?: Array<{ name: string; supportedGenerationMethods?: string[] }> };
    return (j.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent') && /gemini|gemma/i.test(m.name)).map((m) => m.name.replace(/^models\//, ''));
  }
  const base = provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://openrouter.ai/api/v1';
  const j = (await http(`${base}/models`, { headers: { authorization: `Bearer ${key}` } })) as { data?: Array<{ id: string }> };
  let ids = (j.data ?? []).map((m) => m.id);
  if (provider === 'openrouter') ids = ids.filter((i) => i.endsWith(':free'));
  if (provider === 'groq') ids = ids.filter((i) => !/whisper|tts|guard|embed/i.test(i));
  return ids.sort();
}

/** Save-and-test: one tiny request. */
export async function testKey(s: AiSettings): Promise<void> {
  await chat(s, [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }], { maxTokens: 16, temperature: 0 });
}

/** Best-first order of the models a key can use: small/fast stable ones first, previews and heavy ones last. */
export function rankModels(list: string[], exclude: string[] = []): string[] {
  const score = (m: string) => (/lite/i.test(m) ? 1 : 0) + (/preview|exp|thinking|image|tts|live|pro|audio|vision-only/i.test(m) ? 5 : 0) + (/flash|llama|instruct|gemma/i.test(m) ? 0 : 3);
  return list.filter((m) => !exclude.includes(m)).sort((a, b) => score(a) - score(b));
}

/**
 * Like chat(), but if the saved model has been retired or renamed (a 404 "model" error) it looks up what the key can use now,
 * switches to a working one, remembers it, and retries — so a provider changing model names never breaks the panel.
 */
export async function chatAuto(s: AiSettings, messages: ChatMsg[], opts: { temperature?: number; maxTokens?: number; onText?: (soFar: string) => void; signal?: AbortSignal } = {}): Promise<{ text: string; switched?: string; via?: string }> {
  try { return { text: await chat(s, messages, opts) }; }
  catch (e) {
    if (e instanceof AiError && e.kind === 'limit') { // free allowance used up: try another provider the person already set up
      for (const o of PROVIDERS.filter((x) => x.id !== s.provider && s.keys[x.id])) {
        try { return { text: await chat({ ...s, provider: o.id }, messages, opts), via: o.name }; }
        catch (er) { if (!(er instanceof AiError) || er.kind !== 'limit' && er.kind !== 'model') throw er; }
      }
      throw e;
    }
    if (!(e instanceof AiError) || e.kind !== 'model') throw e;
    const tried = [modelOf(s)];
    for (const m of rankModels(await listModels(s), tried).slice(0, 5)) {
      try {
        const text = await chat({ ...s, models: { ...s.models, [s.provider]: m } }, messages, opts);
        s.models[s.provider] = m; saveAi(s);
        return { text, switched: m };
      } catch (er) { if (!(er instanceof AiError) || (er.kind !== 'model' && er.kind !== 'limit')) throw er; }
    }
    throw e;
  }
}

/**
 * Check a key without spending any of the free allowance: ask the provider which models the key can use.
 * Returns the model to use (the saved/default one if the key can use it, otherwise the best one it can).
 */
export async function connect(s: AiSettings, provider: ProviderId): Promise<string> {
  const list = await listModels(s, provider); // a bad key fails here with a friendly message
  const want = s.models[provider] || providerInfo(provider).defaultModel;
  if (!list.length || list.includes(want)) return want;
  const best = rankModels(list)[0];
  return best || want;
}

/** Step-by-step connection check shown in AI settings, so a slow or blocked connection can be pinpointed. */
export async function diagnose(s: AiSettings, say: (line: string) => void): Promise<void> {
  const t0 = performance.now(); const sec = () => `${((performance.now() - t0) / 1000).toFixed(1)} s`;
  const via = desktop()?.aiFetch ? 'the app' : 'the browser';
  say(`Sending requests through ${via}.`);
  try { const l = await listModels(s); say(`✓ Key accepted, ${l.length} models available (${sec()}).`); } catch (e) { say(`✗ Key check failed (${sec()}): ${e instanceof AiError ? e.message : 'error'}`); return; }
  const t1 = performance.now(); let first = 0;
  const ctl = new AbortController(); const kill = setTimeout(() => ctl.abort(), 60_000);
  try {
    const out = await chat(s, [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }], { maxTokens: 64, temperature: 0, signal: ctl.signal, onText: () => { if (!first) first = performance.now() - t1; } });
    say(`✓ (via ${lastRoute === 'app' ? 'the app' : 'the page'}) ${modelOf(s)} answered "${out.trim().slice(0, 20)}" — first word after ${(first / 1000).toFixed(1)} s, total ${((performance.now() - t1) / 1000).toFixed(1)} s.`);
  } catch (e) { say(`✗ ${modelOf(s)} gave no answer within ${((performance.now() - t1) / 1000).toFixed(0)} s: ${e instanceof AiError ? e.message : 'error'}`); }
  finally { clearTimeout(kill); }
}
