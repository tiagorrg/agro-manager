import { useSeasonStore, SELECTED_SEASON_KEY } from './seasonStore';
import { fetchSeasons } from '../shared/api/seasons';
jest.mock('../shared/api/seasons', () => ({ fetchSeasons: jest.fn() }));
const seasons = [
  { id: 'old', name: 'old', dateStart: '2024-01-01', dateEnd: '2024-12-31' },
  { id: 'b', name: 'B', dateStart: '2025-01-01', dateEnd: '2025-12-31' },
  { id: 'a', name: 'A', dateStart: '2025-01-01', dateEnd: '2025-12-31' },
];
beforeEach(() => { localStorage.clear(); useSeasonStore.setState({seasons: [], selectedSeasonId: null, loading: false, error: null, dataRevision: 0}); (fetchSeasons as jest.Mock).mockResolvedValue(seasons); });
it('defaults to latest end date and ascending ID tie', async () => { await useSeasonStore.getState().loadSeasons(); expect(useSeasonStore.getState().selectedSeasonId).toBe('a'); });
it('restores a valid remembered season', async () => { localStorage.setItem(SELECTED_SEASON_KEY, 'old'); await useSeasonStore.getState().loadSeasons(); expect(useSeasonStore.getState().selectedSeasonId).toBe('old'); });
it('replaces missing remembered season and invalidates removed selection', async () => { localStorage.setItem(SELECTED_SEASON_KEY, 'deleted'); await useSeasonStore.getState().loadSeasons(); expect(localStorage.getItem(SELECTED_SEASON_KEY)).toBe('a'); (fetchSeasons as jest.Mock).mockResolvedValue([]); await useSeasonStore.getState().loadSeasons(); expect(useSeasonStore.getState().selectedSeasonId).toBeNull(); expect(localStorage.getItem(SELECTED_SEASON_KEY)).toBeNull(); });
it('invalidates shared data revision', () => { useSeasonStore.getState().invalidateData(); expect(useSeasonStore.getState().dataRevision).toBe(1); });
