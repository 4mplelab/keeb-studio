import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './styles/tokens.css';
import {App} from './App';
import {HelpPage, isHelpPath} from './components/HelpPage';
import {PrivacyPage, isPrivacyPath} from './components/PrivacyPage';
import {DialogProvider} from './components/Dialog';
import {lang} from './lib/i18n';
import {TooltipProvider} from './components/ui/tooltip';
import {OverflowTips} from './components/OverflowTips';

document.documentElement.lang = lang;

// BASE/help is this app's help, a page of its own (opened in a new tab from the headers' ?).
// BASE/privacy is the privacy policy, only on a site built with Google Analytics.
createRoot(document.getElementById('root')!).render(isHelpPath()
  ? <StrictMode><HelpPage /></StrictMode>
  : isPrivacyPath() ? <StrictMode><PrivacyPage /></StrictMode>
  : <StrictMode><TooltipProvider><DialogProvider><App /><OverflowTips /></DialogProvider></TooltipProvider></StrictMode>);
