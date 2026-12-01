import { createRoot } from 'react-dom/client';
import '@fontsource/noto-serif-sc/700.css';
import '@fontsource/noto-serif-sc/900.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './styles/base.css';
import './styles/home.css';
import './styles/report.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
