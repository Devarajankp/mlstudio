/**
 * Kalkandam font library (https://kalkandam.in) – a public Malayalam font catalogue with a free, key-less API.
 * Malayalam Studio only asks that site for its font list and downloads the file the user chooses.
 * The fonts belong to their respective owners; kalkandam.in is responsible for hosting and serving them.
 */
import { desktop } from './app';
import type { Series } from './legacy';

export const KALKANDAM = 'https://kalkandam.in';

export interface KFont {
  id: string;
  name: string;
  family: string;
  css_family?: string;
  style?: string;
  weight?: number;
  italic?: boolean;
  collection?: string;
  encoding: 'unicode' | 'ml' | 'fml' | 'kv';
  variable?: boolean;
  file_format?: string;
  woff2_url?: string;
  ttf_url?: string;
  license?: string;
  paid?: boolean;
  owner?: string;
  copyright?: string;
}

export const seriesOf = (f: KFont): Series | null => (f.encoding === 'unicode' ? 'unicode' : f.encoding === 'ml' ? 'ml' : f.encoding === 'fml' ? 'fml' : null);

/** The Windows app fetches through its own process (no browser web-address limits); the browser uses fetch. */
async function getBytes(url: string): Promise<ArrayBuffer> {
  const d = desktop();
  if (d?.fetchBytes) return d.fetchBytes(url);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

export async function searchKalkandam(q: string, encoding: string, limit = 30): Promise<{ total: number; fonts: KFont[] }> {
  const p = new URLSearchParams();
  if (q.trim()) p.set('q', q.trim());
  if (encoding) p.set('encoding', encoding);
  p.set('limit', String(limit));
  const url = `${KALKANDAM}/api/fonts?${p}`;
  const d = desktop();
  const j = d?.fetchBytes
    ? JSON.parse(new TextDecoder().decode(await d.fetchBytes(url)))
    : await fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  const fonts = ((j.fonts ?? []) as KFont[]).filter((f) => seriesOf(f) && !f.paid);
  return { total: Number(j.total ?? fonts.length), fonts };
}

/** File to download: the app wants the .ttf/.otf (it can also install it into Windows); the browser takes the lighter .woff2. */
export const fileUrl = (f: KFont): string | undefined => (desktop()?.installFont ? f.ttf_url || f.woff2_url : f.woff2_url || f.ttf_url);

export async function downloadFont(f: KFont): Promise<{ bytes: ArrayBuffer; url: string }> {
  const url = fileUrl(f);
  if (!url) throw new Error('no download link');
  return { bytes: await getBytes(url), url };
}

/** Load just enough of a font to draw a sample of it (used for the preview line). */
const previewed = new Set<string>();
export async function loadPreview(f: KFont): Promise<string | null> {
  const url = f.woff2_url || f.ttf_url;
  if (!url) return null;
  const fam = `kk-${f.id}`;
  if (previewed.has(fam)) return fam;
  try {
    const face = new FontFace(fam, await getBytes(url));
    await face.load();
    document.fonts.add(face);
    previewed.add(fam);
    return fam;
  } catch {
    return null;
  }
}
