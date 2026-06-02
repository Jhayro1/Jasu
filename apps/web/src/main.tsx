import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@jasu/ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

