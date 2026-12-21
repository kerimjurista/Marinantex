import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UiState {
  isSidebarOpen: boolean;
  /** Masaüstünde kullanıcının seçtiği daraltma tercihi; localStorage'da tutulur. */
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (isOpen: boolean) => void;
}

const isDesktop = () => typeof window !== 'undefined' && !window.matchMedia('(max-width: 767px)').matches;

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      isSidebarOpen: true,
      sidebarCollapsed: false,
      toggleSidebar: () =>
        set((state) => {
          const isSidebarOpen = !state.isSidebarOpen;
          // Mobil menü açıp kapatmak masaüstü tercihini değiştirmez.
          return isDesktop() ? { isSidebarOpen, sidebarCollapsed: !isSidebarOpen } : { isSidebarOpen };
        }),
      setSidebarOpen: (isOpen) => set({ isSidebarOpen: isOpen }),
    }),
    {
      name: 'lexlieu.sidebar.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ sidebarCollapsed: state.sidebarCollapsed }),
      // Sunucu çıktısıyla eşleşmesi için tercih, kenar çubuğu bağlandıktan sonra okunur.
      skipHydration: true,
    },
  ),
);
