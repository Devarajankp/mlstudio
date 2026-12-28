/**
 * Turn attached files into plain text / Markdown ON THIS DEVICE, so only a small amount of text is sent to the AI
 * (saves the free allowance, and the original file never leaves the computer).
 */
export interface Extracted { name: string; text: string; how: string; chars: number; truncated: boolean; image?: { mime: string; base64: string } }

export const MAX_FILE_MB = 25;
export const MAX_CHARS = 60_000; // per file, keeps requests inside free limits

const ext = (n: string) => (n.split('.').pop() || '').toLowerCase();
const clip = (t: string) => ({ text: t.length > MAX_CHARS ? t.slice(0, MAX_CHARS) : t, truncated: t.length > MAX_CHARS });

async function toBase64(f: Blob): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

async function readDocx(f: File): Promise<string> {
  const mammoth = await import('mammoth');
  const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() });
  return htmlToMarkdown(r.value);
}

/** Small HTML → Markdown for headings, lists, bold, paragraphs (enough for Word documents). */
export function htmlToMarkdown(html: string): string {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return n.textContent ?? '';
    if (n.nodeType !== 1) return '';
    const el = n as HTMLElement;
    const inner = () => Array.from(el.childNodes).map(walk).join('');
    switch (el.tagName.toLowerCase()) {
      case 'h1': return `\n# ${inner()}\n\n`;
      case 'h2': return `\n## ${inner()}\n\n`;
      case 'h3': case 'h4': return `\n### ${inner()}\n\n`;
      case 'p': return `${inner()}\n\n`;
      case 'br': return '\n';
      case 'strong': case 'b': return `**${inner()}**`;
      case 'em': case 'i': return `*${inner()}*`;
      case 'ul': return `${Array.from(el.children).map((li) => `- ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'ol': return `${Array.from(el.children).map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'tr': return `| ${Array.from(el.children).map((c) => walk(c).trim()).join(' | ')} |\n`;
      case 'table': return `\n${inner()}\n`;
      default: return inner();
    }
  };
  return walk(d.body).replace(/\n{3,}/g, '\n\n').trim();
}

async function readPdf(f: File, ocrLangs: string, onStatus: (s: string) => void): Promise<{ text: string; how: string }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  let out = '';
  for (let i = 1; i <= doc.numPages && out.length < MAX_CHARS; i++) {
    onStatus(`Reading page ${i} of ${doc.numPages}…`);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    out += tc.items.map((it) => ('str' in it ? it.str + ('hasEOL' in it && it.hasEOL ? '\n' : ' ') : '')).join('').trim() + '\n\n';
  }
  // a scanned PDF has almost no real text: read the pages as pictures instead
  if (out.replace(/\s/g, '').length < 40 * Math.min(doc.numPages, 3)) {
    let ocr = '';
    const pages = Math.min(doc.numPages, 12);
    for (let i = 1; i <= pages && ocr.length < MAX_CHARS; i++) {
      onStatus(`Scanned PDF — reading page ${i} of ${pages} with OCR…`);
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 2 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise;
      ocr += (await ocrImage(c, ocrLangs, onStatus)) + '\n\n';
    }
    return { text: ocr, how: `scanned PDF → OCR (${pages} page${pages > 1 ? 's' : ''})` };
  }
  return { text: out, how: `PDF text (${doc.numPages} page${doc.numPages > 1 ? 's' : ''})` };
}

type Worker = import('tesseract.js').Worker;
let ocrWorker: { langs: string; w: Worker } | null = null;
export async function ocrImage(src: Blob | HTMLCanvasElement, langs: string, onStatus: (s: string) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  if (!ocrWorker || ocrWorker.langs !== langs) {
    await ocrWorker?.w.terminate();
    onStatus('Getting the text reader ready (first time downloads language data, then it is remembered)…');
    ocrWorker = { langs, w: await createWorker(langs, 1, { logger: (m) => { if (m.status === 'recognizing text') onStatus(`Reading the picture… ${Math.round(m.progress * 100)}%`); } }) };
  }
  const r = await ocrWorker.w.recognize(src);
  return r.data.text.trim();
}
export async function stopOcr(): Promise<void> { await ocrWorker?.w.terminate(); ocrWorker = null; }

export async function extractFile(f: File, opts: { ocrLangs: string; localFirst: boolean; visionOk: boolean; onStatus?: (s: string) => void }): Promise<Extracted> {
  const onStatus = opts.onStatus ?? (() => {});
  if (f.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`“${f.name}” is larger than ${MAX_FILE_MB} MB. Please use a smaller file.`);
  const e = ext(f.name);
  const done = (raw: string, how: string, image?: Extracted['image']): Extracted => {
    const c = clip(raw.trim());
    return { name: f.name, text: c.text, how, chars: c.text.length, truncated: c.truncated, image };
  };
  if (['txt', 'md', 'markdown', 'csv', 'text', 'log'].includes(e) || f.type.startsWith('text/')) return done(await f.text(), 'text file');
  if (e === 'html' || e === 'htm') return done(htmlToMarkdown(await f.text()), 'web page → text');
  if (e === 'docx') { onStatus('Reading Word document…'); return done(await readDocx(f), 'Word → Markdown'); }
  if (e === 'mlstudio') {
    try {
      const j = JSON.parse(await f.text());
      const walk = (n: { text?: string; content?: unknown[] }): string => (n.text ?? '') + (Array.isArray(n.content) ? n.content.map((c) => walk(c as never)).join(n.content.length > 1 ? '\n' : '') : '');
      return done(walk(j.doc ?? j), 'Malayalam Studio file → text');
    } catch { throw new Error('Could not read this .mlstudio file.'); }
  }
  if (e === 'pdf') { const r = await readPdf(f, opts.ocrLangs, onStatus); return done(r.text, r.how); }
  if (f.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(e)) {
    if (!opts.localFirst && opts.visionOk) return { name: f.name, text: '', how: 'picture sent as it is', chars: 0, truncated: false, image: { mime: f.type || 'image/png', base64: await toBase64(f) } };
    return done(await ocrImage(f, opts.ocrLangs, onStatus), 'picture → OCR text');
  }
  throw new Error(`“${f.name}” is not a supported type. Use a text, Markdown, Word (.docx), PDF or picture file.`);
}
