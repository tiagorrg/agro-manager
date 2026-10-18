import { act, renderHook, waitFor } from '@testing-library/react';
import { useSeasonData } from './useSeasonData';
it('late season response cannot replace current data', async () => {
  let resolveA!: (value: {seasonId: string}) => void;
  const fetcher = jest.fn((id: string) => id === 'seasonA' ? new Promise<{seasonId:string}>(r => {resolveA = r;}) : Promise.resolve({seasonId: id}));
  const { result, rerender } = renderHook(({season}) => useSeasonData(fetcher, season, 0), {initialProps:{season:'seasonA'}});
  rerender({season: 'seasonB'});
  await waitFor(() => expect(result.current.data?.seasonId).toBe('seasonB'));
  await act(async () => {resolveA({seasonId:'seasonA'});});
  expect(result.current.data?.seasonId).toBe('seasonB'); expect(result.current.loading).toBe(false);
});
it('never exposes previous data during the render of another season or revision', async () => {
  const seen: Array<string | null> = [];
  const fetcher = jest.fn(async (id: string) => ({seasonId:id}));
  const {result, rerender} = renderHook(({season, revision}) => { const value = useSeasonData(fetcher, season, revision); seen.push(value.data?.seasonId ?? null); return value; }, {initialProps:{season:'A',revision:0}});
  await waitFor(() => expect(result.current.data?.seasonId).toBe('A'));
  seen.length = 0; rerender({season:'B',revision:0}); expect(seen[0]).toBeNull();
  await waitFor(() => expect(result.current.data?.seasonId).toBe('B'));
  seen.length = 0; rerender({season:'B',revision:1}); expect(seen[0]).toBeNull();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
});
it('does not request a default season while no season is selected', () => { const fetcher = jest.fn(); const {result} = renderHook(() => useSeasonData(fetcher, null, 0)); expect(fetcher).not.toHaveBeenCalled(); expect(result.current.data).toBeNull(); });
it('late failure cannot replace the new season success and reload uses current season', async () => {
  let rejectA!: (reason: Error) => void;
  const fetcher = jest.fn((id: string) => id === 'A' ? new Promise<{seasonId:string}>((_r,j) => {rejectA=j;}) : Promise.resolve({seasonId:id}));
  const {result,rerender} = renderHook(({season})=>useSeasonData(fetcher,season,0), {initialProps:{season:'A'}});
  await waitFor(()=>expect(fetcher).toHaveBeenCalledWith('A'));
  rerender({season:'B'}); await waitFor(()=>expect(result.current.data?.seasonId).toBe('B'));
  await act(async()=>rejectA(new Error('old failure'))); expect(result.current.error).toBeNull();
  act(()=>result.current.reload()); expect(result.current.data).toBeNull();
  await waitFor(()=>expect(result.current.data?.seasonId).toBe('B')); expect(fetcher).toHaveBeenLastCalledWith('B');
});
