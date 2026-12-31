import React from 'react';
import { isAfterglowPage, isSkybreakPage } from './navigation';
import ReactDOM from 'react-dom/client';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import App from './App';
import './styles.css';

const root = document.getElementById('root');
if (root && isSkybreakPage(window.location)) {
  document.title = 'Skybreak — Game Night';
  root.textContent = 'Loading Skybreak…';
  void import('./games/skybreak/launch').then(({ start }) => start(root)).catch(() => {
    root.innerHTML = '<p>Skybreak needs WebGL 2 and WebAssembly. Reload to try again.</p><a href="/">All games</a>';
  });
} else if (root && isAfterglowPage(window.location)) {
  document.title = 'Afterglow — Game Night';
  root.textContent = 'Loading Afterglow…';
  void import('./games/afterglow/game.mjs').then(({ launchRace }) =>
    launchRace(root, () => window.location.assign('/'), localStorage.getItem('afterglow.sound') !== 'off'),
  ).catch(() => {
    root.innerHTML = '<p>Afterglow could not load. Reload the page to retry.</p><a href="/">All games</a>';
  });
} else if (root) ReactDOM.createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
