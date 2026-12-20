import { createRoot } from 'react-dom/client';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { setDemoModeActive } from './lib/supabase.ts';
import { installDemoFetchInterceptor } from './lib/demoInterceptor.ts';
import DemoPage from './components/DemoPage.tsx';
import './index.css';

// Activate isolated in-memory demo mode before React mounts any component
setDemoModeActive(true);
installDemoFetchInterceptor();

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <DemoPage />
  </ThemeProvider>
);
