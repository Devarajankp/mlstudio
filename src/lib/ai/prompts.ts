/** The things the AI panel can do, and the instructions sent for each. */
export interface Lang { id: string; name: string; native: string }
export const LANGS: Lang[] = [
  { id: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { id: 'en', name: 'English', native: 'English' },
  { id: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { id: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { id: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { id: 'te', name: 'Telugu', native: 'తెలుగు' },
  { id: 'bn', name: 'Bengali', native: 'বাংলা' },
  { id: 'mr', name: 'Marathi', native: 'मराठी' },
  { id: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  { id: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { id: 'ur', name: 'Urdu', native: 'اردو' },
];
export const langName = (id: string) => LANGS.find((l) => l.id === id)?.name ?? 'English';

export const TONES = ['Professional', 'Friendly', 'Formal', 'Simple and clear', 'Persuasive', 'Respectful (official)'] as const;

export type OpId =
  | 'write' | 'improve' | 'grammar' | 'tone' | 'translate' | 'summarize' | 'expand' | 'shorten'
  | 'format' | 'email' | 'keypoints' | 'continue' | 'letter' | 'title' | 'minutes' | 'manglish' | 'chat';

export interface Op {
  id: OpId;
  icon: string;
  label: string;
  hint: string;
  /** needs text from the page (selection or whole document) */
  needsText: boolean;
  /** shows the language / tone pickers */
  usesLang?: boolean;
  usesTone?: boolean;
}

export const OPS: Op[] = [
  { id: 'write', icon: '✍️', label: 'Write document', hint: 'Describe what you need — the AI writes it', needsText: false, usesLang: true },
  { id: 'improve', icon: '✨', label: 'Improve writing', hint: 'Rewrite so it reads better', needsText: true },
  { id: 'grammar', icon: '✅', label: 'Fix grammar', hint: 'Correct spelling, grammar and punctuation only', needsText: true },
  { id: 'tone', icon: '🎩', label: 'Change tone', hint: 'Professional, friendly, formal…', needsText: true, usesTone: true },
  { id: 'translate', icon: '🌐', label: 'Translate', hint: 'Into the language you pick', needsText: true, usesLang: true },
  { id: 'summarize', icon: '📝', label: 'Summarize', hint: 'A short summary', needsText: true },
  { id: 'expand', icon: '➕', label: 'Expand', hint: 'Add detail and explanation', needsText: true },
  { id: 'shorten', icon: '✂️', label: 'Shorten', hint: 'Same meaning, fewer words', needsText: true },
  { id: 'format', icon: '📑', label: 'Format document', hint: 'Add headings, sections and lists', needsText: true },
  { id: 'email', icon: '📧', label: 'Create email', hint: 'Subject and body from your idea', needsText: false, usesLang: true, usesTone: true },
  { id: 'keypoints', icon: '🔑', label: 'Key points', hint: 'Pull out the important points', needsText: true },
  { id: 'continue', icon: '➡️', label: 'Continue writing', hint: 'Carry on from where the text stops', needsText: true },
  { id: 'letter', icon: '📨', label: 'Letter / notice', hint: 'Official letter, application or notice', needsText: false, usesLang: true, usesTone: true },
  { id: 'title', icon: '🏷️', label: 'Suggest titles', hint: 'Five title ideas', needsText: true },
  { id: 'minutes', icon: '🗒️', label: 'Meeting minutes', hint: 'Turn rough notes into minutes', needsText: true },
  { id: 'manglish', icon: 'ക', label: 'Manglish → Malayalam', hint: 'Roman letters to Malayalam script', needsText: true },
];

const COMMON = [
  'You are the writing assistant inside "Malayalam Studio", a word processor.',
  'Reply with ONLY the finished text, in Markdown (use # headings, - lists and **bold** only where they help). No greeting, no explanation, no code fences.',
  'Malayalam must be written in proper Unicode Malayalam script, never in Roman letters (unless asked). Keep names, numbers and dates exact.',
  'Never invent facts, figures, quotes or contact details; if something is needed but missing, leave a clear [placeholder].',
].join('\n');

export interface RunOpts {
  op: OpId;
  /** the person's instruction / description (may be empty for simple operations) */
  prompt: string;
  /** selected text, or the whole document */
  text: string;
  /** text taken from attached files */
  attachments: string;
  lang: string;
  tone: string;
}

/** Build the system + user messages. The reply language follows the person's request unless they pick one. */
export function buildPrompt(o: RunOpts): { system: string; user: string } {
  const L = langName(o.lang);
  const sameLang = 'Write the result in the SAME language as the text/request (if mixed, use the main language of the request).';
  const task: Record<OpId, string> = {
    write: `Write a complete, well-organised document as requested. Write it in ${L}.`,
    improve: `Rewrite the text so it reads clearly and naturally. Keep the meaning and the facts. ${sameLang}`,
    grammar: `Correct spelling, grammar and punctuation only. Do not change wording, style or meaning more than needed. ${sameLang}`,
    tone: `Rewrite the text in a ${o.tone.toLowerCase()} tone. Keep the meaning and facts. ${sameLang}`,
    translate: `Translate the text into ${L}. Keep the meaning, names, numbers and layout.`,
    summarize: `Summarize the text briefly and clearly. ${sameLang}`,
    expand: `Expand the text with helpful detail and explanation, keeping the same style and facts. ${sameLang}`,
    shorten: `Shorten the text to about half its length. Keep every important fact. ${sameLang}`,
    format: `Organise the text into a properly structured document: a title, headings, short paragraphs and lists where suitable. Do not change the meaning; do not drop content. ${sameLang}`,
    email: `Write a ready-to-send email in ${L}, in a ${o.tone.toLowerCase()} tone. Start with a line "Subject: …", then a blank line, then greeting, body and sign-off.`,
    keypoints: `Extract the key points as a short bullet list. ${sameLang}`,
    continue: `Continue the text naturally from where it stops, in the same language, style and tone. Return ONLY the new continuation, not the original text.`,
    letter: `Write a complete letter / application / notice in ${L}, in a ${o.tone.toLowerCase()} style, with date, address block, subject line, body and closing as suitable for the situation described.`,
    title: `Suggest five good titles for the text, as a numbered list. ${sameLang}`,
    minutes: `Turn the rough notes into clear meeting minutes: Date/attendees (if given), Agenda, Discussion, Decisions, Action items with owners. ${sameLang}`,
    manglish: 'Convert the Manglish (Malayalam written in Roman letters) into correct Malayalam script. Keep English words that are normally written in English.',
    chat: `Answer helpfully and briefly. ${sameLang}`,
  };
  const parts: string[] = [];
  if (o.prompt.trim()) parts.push(`INSTRUCTION FROM THE PERSON:\n${o.prompt.trim()}`);
  if (o.text.trim()) parts.push(`TEXT:\n${o.text.trim()}`);
  if (o.attachments.trim()) parts.push(`ATTACHED FILES (text read from them):\n${o.attachments.trim()}`);
  if (!parts.length) parts.push('(no text given)');
  return { system: `${COMMON}\n\nTASK: ${task[o.op]}`, user: parts.join('\n\n') };
}

/** Rough check: does the answer contain this script? Used to pick a font that can show it. */
export const hasMalayalam = (t: string) => /[\u0D00-\u0D7F]/.test(t);
export const SCRIPT_RANGES: Array<[string, RegExp]> = [
  ['Devanagari', /[\u0900-\u097F]/], ['Bengali', /[\u0980-\u09FF]/], ['Gurmukhi', /[\u0A00-\u0A7F]/], ['Gujarati', /[\u0A80-\u0AFF]/],
  ['Tamil', /[\u0B80-\u0BFF]/], ['Telugu', /[\u0C00-\u0C7F]/], ['Kannada', /[\u0C80-\u0CFF]/], ['Arabic', /[\u0600-\u06FF]/],
];
