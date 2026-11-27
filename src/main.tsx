import { createRoot } from 'react-dom/client';
import { App } from './App';
import { getState } from './store';
import { applyTheme } from './lib/themes';
import './styles.css';

// Paint the saved theme before the first render so there's no color flash.
applyTheme(getState().settings.theme);

createRoot(document.getElementById('root')!).render(<App />);
