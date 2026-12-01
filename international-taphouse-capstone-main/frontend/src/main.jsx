import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { RouterProvider } from './lib/router.jsx';
import { SessionProvider } from './lib/session.jsx';
import './styles/site.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider>
      <SessionProvider>
        <App />
      </SessionProvider>
    </RouterProvider>
  </StrictMode>,
);
