export const decisionKey = 'lexlieu.preferences.v1';
export const optionalKeys = [
  'babylexit_assistant_corner_stats_v1',
  'babylexit_assistant_style_profile_v1',
  'babylexit_assistant_command_history_v1',
  'babylexit_assistant_feedback_v1',
  'babylexit_assistant_bubble_position_v2',
  'babylexit_assistant_panel_mode_v1',
  'babylexit_assistant_pinned_actions_v1',
  'babylexit_assistant_settings_v1',
  'dashboard.news.readIds.v1',
  'dashboard.news.savedIds.v1',
  'dashboard.news.saved.v2',
  'dashboard.news.mutedTags.v1',
];
export function choice(): boolean | null {
  try {
    const value = JSON.parse(localStorage.getItem(decisionKey) || 'null');
    return value?.version === 1 && typeof value.functional === 'boolean' ? value.functional : null;
  } catch {
    return null;
  }
}
export function decide(functional: boolean) {
  if (!functional) for (const key of optionalKeys) localStorage.removeItem(key);
  localStorage.setItem(decisionKey, JSON.stringify({ version: 1, functional, at: new Date().toISOString() }));
  window.dispatchEvent(new Event('lexlieu-choice'));
}
export const optionalStorage = {
  getItem(key: string) {
    try {
      return choice() === true ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    try {
      if (choice() === true) localStorage.setItem(key, value);
    } catch {}
  },
};
