import { useEffect, useRef, useState, useCallback } from "react";
import { useSeasonStore } from "../../store/seasonStore";
interface DataState<T> {
  data: T | null; loading: boolean; error: string | null;
  seasonId: string | null; revision: number; reloadId: number; requestKey: string;
}
/** Fetch identity is explicit: callers include local filters in requestKey. */
export function useSeasonData<T>(fetcher: (seasonId: string) => Promise<T>, seasonId: string | null, dataRevision: number, requestKey = "") {
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const [reloadId, setReloadId] = useState(0);
  const [state, setState] = useState<DataState<T>>({data:null, loading:!!seasonId, error:null, seasonId:null, revision:-1, reloadId:-1, requestKey:""});
  useEffect(() => {
    let cancelled = false;
    const identity = {seasonId, revision:dataRevision, reloadId, requestKey};
    setState({...identity, data:null, loading:!!seasonId, error:null});
    if (seasonId) {
      Promise.resolve().then(() => fetchRef.current(seasonId)).then(data => {
        if (!cancelled) setState({...identity, data, loading:false, error:null});
      }).catch(error => {
        if (!cancelled) setState({...identity, data:null, loading:false, error:error instanceof Error ? error.message : String(error)});
      });
    }
    return () => {cancelled = true;};
  }, [seasonId, dataRevision, reloadId, requestKey]);
  const reload = useCallback(() => setReloadId(id => id + 1), []);
  // Effects run after render: never expose old data for even that first render.
  const current = state.seasonId === seasonId && state.revision === dataRevision && state.reloadId === reloadId && state.requestKey === requestKey;
  return {data:current ? state.data : null, loading:current ? state.loading : !!seasonId, error:current ? state.error : null, reload};
}
export function useSelectedSeasonData<T>(fetcher: (seasonId: string) => Promise<T>, requestKey = "") {
  const seasonId = useSeasonStore(s => s.selectedSeasonId);
  const revision = useSeasonStore(s => s.dataRevision);
  return useSeasonData(fetcher, seasonId, revision, requestKey);
}
