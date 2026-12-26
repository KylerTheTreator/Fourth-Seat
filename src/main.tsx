import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initPwa } from './app/pwa/register';
import { initRouter } from './app/router';
import { initTheme } from './app/theme';
import './ui/theme.css';

initRouter();
initTheme();
initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
