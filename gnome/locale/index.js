// What he says by himself, without asking Pi. A new language is one file like en.js, imported and listed here:
// the settings, the bubble, the preferences and the quick commands pick it up from this list.
import GLib from 'gi://GLib';
import en from './en.js';
import pl from './pl.js';

export const LOCALES = {en, pl};

// Languages he can only answer in, because the model speaks them; his own remarks and buttons stay English then
export const ANSWERS = {de: 'Deutsch', es: 'Español', fr: 'Français', it: 'Italiano', nl: 'Nederlands', pt: 'Português', uk: 'Українська'};

// 'auto': he answers in the language he is written to, and his own lines follow the system
export const words = lang => {
    if (lang === 'auto')
        lang = GLib.get_language_names().map(l => l.slice(0, 2)).find(l => l in LOCALES);
    return LOCALES[lang] ?? en;
};
