import './styles/globals.css';
import { Theme } from '@astryxdesign/core/theme';
import { ToastViewport } from '@astryxdesign/core/Toast';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { defaultThemeSlug, themeModes, themes } from './astryx-themes.js';

const root = document.getElementById('root');
if (!root) throw new Error('missing root');

createRoot(root).render(
  <StrictMode>
    <Theme theme={themes[defaultThemeSlug]} mode={themeModes[defaultThemeSlug] ?? 'system'}>
      {/* Bottom left, clear of the file drawer on the right. */}
      <ToastViewport position="bottomStart" maxVisible={3}>
        <App />
      </ToastViewport>
    </Theme>
  </StrictMode>,
);
