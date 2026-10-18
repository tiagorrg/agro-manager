import { create } from "zustand";
import type { Season } from "../entities/season/types";
import { fetchSeasons } from "../shared/api/seasons";
export const SELECTED_SEASON_KEY = "agro:selectedSeasonId";
interface SeasonStore {
  seasons: Season[];
  selectedSeasonId: string | null;
  loading: boolean;
  error: Error | null;
  dataRevision: number;
  loadSeasons: () => Promise<void>;
  selectSeason: (id: string) => void;
  invalidateData: () => void;
}
let requestId = 0;
function remember(id: string | null) {
  try { if (id) localStorage.setItem(SELECTED_SEASON_KEY, id); else localStorage.removeItem(SELECTED_SEASON_KEY); }
  catch { /* Selection remains usable when browser preference persistence is unavailable. */ }
}
export const useSeasonStore = create<SeasonStore>((set, get) => ({
  seasons: [], selectedSeasonId: null, loading: false, error: null, dataRevision: 0,
  loadSeasons: async () => {
    const currentRequest = ++requestId;
    set({loading: true, error: null});
    try {
      const seasons = (await fetchSeasons()).slice().sort((a,b) => b.dateEnd.localeCompare(a.dateEnd) || (a.id === b.id ? 0 : a.id < b.id ? -1 : 1));
      if (currentRequest !== requestId) return;
      let remembered = get().selectedSeasonId;
      if (!remembered) { try { remembered = localStorage.getItem(SELECTED_SEASON_KEY); } catch { /* optional preference */ } }
      const selectedSeasonId = seasons.find(s => s.id === remembered)?.id ?? seasons[0]?.id ?? null;
      remember(selectedSeasonId);
      set({seasons, selectedSeasonId, loading: false, error: null});
    } catch (error) {
      if (currentRequest === requestId) set({seasons: [], selectedSeasonId: null, loading: false, error: error instanceof Error ? error : new Error(String(error))});
    }
  },
  selectSeason: id => {
    if (!get().seasons.some(s => s.id === id)) return;
    remember(id); set({selectedSeasonId: id});
  },
  invalidateData: () => set(state => ({dataRevision: state.dataRevision + 1})),
}));
