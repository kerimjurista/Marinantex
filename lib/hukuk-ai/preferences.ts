import { modes } from './context';
export const defaults = { mode: modes[0], history: true, enter: true, large: false, suggestions: true };
export function preferences(owner: string) {
  try {
    const raw = JSON.parse(localStorage.getItem('lexlieu.noblerai.' + owner) || '{}');
    return {
      mode: modes.includes(raw.mode) ? String(raw.mode) : modes[0],
      history: raw.history !== false,
      enter: raw.enter !== false,
      large: raw.large === true,
      suggestions:
        typeof raw.suggestions === 'boolean'
          ? raw.suggestions
          : localStorage.getItem('noblerai.hideSuggestions') !== '1',
    };
  } catch {
    return defaults;
  }
}
export function savePreferences(owner: string, value: typeof defaults) {
  localStorage.setItem('lexlieu.noblerai.' + owner, JSON.stringify(value));
}
