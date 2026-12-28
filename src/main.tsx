import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './editor.css';

createRoot(document.getElementById('root')!).render(<App />);

// opening animation: stays at least ~0.9 s so it never just flashes, then fades away
const splash = document.getElementById('msx-splash');
if (splash) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const wait = reduced ? 0 : Math.max(0, 900 - performance.now());
  setTimeout(() => { splash.classList.add('gone'); setTimeout(() => splash.remove(), 600); }, wait);
}
