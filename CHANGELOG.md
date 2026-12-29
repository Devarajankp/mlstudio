# Changelog
## 1.3.6 – 2026-12-29
- AI: if the free allowance of the active provider is used up, the request is automatically answered by another provider you have already set up (Gemini → Groq → OpenRouter) and a message says so.
- Windows app: if nothing arrives within 30 s through one route (the app itself or the page), the request is retried through the other route; the one that works is remembered. *Test connection* shows which route answered.
## 1.3.5 – 2026-12-29
- Windows app: AI requests are now sent by the app itself instead of through the page (no browser CORS / preflight in the way). Only https to Gemini, Groq and OpenRouter is allowed; answers still stream in live.
- AI settings: new **Test connection** button – shows step by step whether the key is accepted and how many seconds the model takes to send its first word, so a slow or blocked connection can be pinpointed.
## 1.3.4 – 2026-12-29
- AI: new Gemini models "think" for a long time before writing the first word, which made long Malayalam documents time out. The app now asks Gemini for little or no thinking (and falls back automatically if a model refuses that setting), and waits up to 150 s for the first word, then 60 s between pieces.
- AI: a **progress area** while it works – seconds counter, moving bar, live word count while the answer is being written, a hint when it is slow, and a **Stop** button (keeps what was written so far).
- Update window made much lighter (no blur, no heavy animations) – on older PCs the blur and animations could make the whole screen feel frozen. The download now retries 3 times by itself and shows the reason if it still fails.
## 1.3.3 – 2026-12-29
- AI: answers now **stream in live** as the AI writes them, so long Malayalam documents no longer end with "did not answer in time". The app only gives up if nothing at all arrives for 40 seconds (90 s for the first words).
- AI panel: tidier on small screens – one *What should the AI do?* drop-down instead of a block of 16 buttons, narrower panel, and on screens under ~1150 px it slides over the page instead of squeezing the document.
## 1.3.2 – 2026-12-29
- When you are online, the app checks for a new version after start-up and **pops up the update window** by itself (once per launch; *Later* closes it).
- Windows app: fixed the screen/computer freezing during *Update now*. The global typing hooks are now switched off while the update downloads and installs (they share a thread with the downloader), progress updates are throttled and the download is a plain full download.
- AI: *Save & test* no longer hangs. It now only asks the provider which models your key can use (this also picks a working model and uses none of your free allowance), and every AI request gives up with a clear message after 45 seconds instead of waiting forever.
## 1.3.1 – 2026-12-29
- AI: if the AI company retires or renames a model, the app now finds a model your key can use, switches to it, remembers it and retries — nothing to fix by hand. The default Gemini model is now the self-updating `gemini-flash-latest`.
- AI: choosing a provider you already added a key for now makes it the active one; the settings line says plainly which provider and model are used.
## 1.3.0 – 2026-12-28
- New **AI assistant** (header **AI** button) in a panel on the right of the page: write a document, improve, fix grammar, change tone, translate (Malayalam, English, Hindi, Tamil, Kannada, Telugu, Bengali, Marathi, Gujarati, Punjabi, Urdu), summarize, expand, shorten, format, create email, key points, continue writing, letters/notices, titles, meeting minutes and Manglish → Malayalam. The answer follows the language you write in. Malayalam answers are placed in a Malayalam font automatically.
- Free to run: uses **your own free API key** from Google Gemini, Groq or OpenRouter. A first-time wizard explains, step by step, how to get one. No account with us, no server of ours.
- **Your key is stored only on your device, encrypted** (Windows app: Windows DPAPI; browser: AES-256-GCM with a non-extractable key). It is never put in the page's normal storage, URLs, logs or error text, and is only sent to the provider you picked. A Content-Security-Policy blocks sending data anywhere else. *Remove key / Remove all keys* in AI settings.
- Attach text, Markdown, Word, PDF or pictures: they are turned into text **on your computer first** (PDF text reader, OCR for scans and pictures – English + Malayalam), so far less is sent to the AI and the free allowance lasts longer.
- **One-click update** in the Windows app (installed version): *About → Update now* shows a download animation, an installing animation, then restarts on the new version. Portable copies open the download page instead.
- New opening (splash) animation; respects *reduce motion*.
## 1.2.5 – 2026-12-18
- Windows app: starts with Windows **quietly in the tray** (no window). Scroll Lock / the tray icon switch typing on; open the editor from the tray when you need it. Toggle in Settings → *Start with Windows*.
- Fixed: the side rulers no longer run past the end of the paper.
- New **About** button at the top right. When a newer version exists it turns amber with an *Update x.y.z* badge; the About window explains how to get it.
- New **Kalkandam library** in *Get fonts online*: search 700+ Malayalam fonts (Unicode, ML-TT, MLW-TT), see a live sample in each font and install it. Browser: remembered until site data is cleared. Windows app: also installed into Windows for your user and remembered by the app.
## 1.2.4 – 2026-11-22
- Fixed: fonts you added now show in the font list straight after the app starts (no need to open *My fonts* first).
- Font list now starts with *Recently used*, and has **＋ Add font…** and **⬇ Get fonts online…** buttons.
- New *Get fonts online*: one-click install of open-licence (SIL OFL) Malayalam fonts, downloaded directly from their public source.

## 1.2.3 – 2026-11-22
- New independently written ML-TT / FML-TT (ISFOC) converter; the old converter was removed. ML and FML share one layout.
- Unicode → Manglish is now a small original rule set.

## 1.2.2 – 2026-11-22
- Removed the separate Handwriting Studio; install your own handwriting font in *My fonts* and use it on the writing pad.
- New: Copy as ML / Copy as FML, and Save plain text as Unicode, ML or FML series.
- Legal review: see LEGAL.md.

## 1.2.1 – 2026-11-22
- Fonts: removed all proprietary legacy fonts; bundled only SIL OFL 1.1 fonts and added Meera, Rachana, Karumbi, Keraleeyam, Dyuthi, Anjali Old Lipi, Uroob, Anek Malayalam and Baloo Chettan 2, with full attributions.

## 1.2.0 – 2026-11-22
- Compact Word-style header: tabs, document name, sections and Save on one row; window buttons in the Windows app.
- On-screen keyboard fits any screen width and stays small.
- Theme colours (7 soft themes + custom), dark mode, interface size, high contrast, reduced motion.
- Accessibility: screen-reader labels and announcements, skip link, read-aloud, keyboard help.
- About dialog with version, update check, credits.
- Objects (picture, text box, line, table) can be resized, moved and rotated; mini floating toolbar; picture effects.
- Document tabs, blank start, zoom slider, rulers on four sides, direct Print.
- Windows app: fonts installer, session restore, Scroll Lock light sync, Manglish layout with suggestion pop-up, refined tray, settings and compact overlays, update from web.
## 1.0.0
- First release.

