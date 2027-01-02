import { create } from 'zustand';
import type { OfficeActionKind } from '@/lib/assistant/office-actions';
import { DEFAULT_SETTINGS, type AssistantSettings } from '@/lib/assistant/bubble';

export type AssistantPanelTab = 'site' | 'chat' | 'office';

interface AssistantStoreState {
  isOpen: boolean;
  tab: AssistantPanelTab;
  action: OfficeActionKind;
  wide: boolean;
  settings: AssistantSettings;
  position: { x: number; y: number } | null;
  lastSignalId: string;
  /** Başka bölümden sohbete taşınan soru; sohbet alınca boşaltır. */
  question: string;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setTab: (tab: AssistantPanelTab) => void;
  setAction: (action: OfficeActionKind) => void;
  setWide: (wide: boolean) => void;
  setSettings: (settings: AssistantSettings) => void;
  setPosition: (position: { x: number; y: number }) => void;
  setLastSignalId: (id: string) => void;
  setQuestion: (question: string) => void;
}

export const useAssistantStore = create<AssistantStoreState>((set) => ({
  isOpen: false,
  tab: 'chat',
  action: 'task',
  wide: false,
  settings: DEFAULT_SETTINGS,
  position: null,
  lastSignalId: '',
  question: '',
  setOpen: (isOpen) => set({ isOpen }),
  toggleOpen: () => set((state) => ({ isOpen: !state.isOpen })),
  setTab: (tab) => set({ tab }),
  setAction: (action) => set({ action }),
  setWide: (wide) => set({ wide }),
  setSettings: (settings) => set({ settings }),
  setPosition: (position) => set({ position }),
  setLastSignalId: (lastSignalId) => set({ lastSignalId }),
  setQuestion: (question) => set({ question }),
}));
