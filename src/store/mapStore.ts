import { create } from "zustand";
import { fetchFieldDetail } from "../shared/api/fields";
import { useSeasonStore } from "./seasonStore";
import type { Field, FieldDetail } from "../entities/field/types";
interface MapStore {
  selectedFieldId: string | null;
  selectedDetail: FieldDetail | null;
  error: string | null;
  selectField: (field: Field) => void;
  clearSelection: () => void;
  reloadSelection: () => void;
}
let activeRequestId = 0;
export const useMapStore = create<MapStore>((set, get) => {
  const load = (id: string, seasonId: string | null) => {
    const requestId = ++activeRequestId;
    set({selectedFieldId:id, selectedDetail:null, error:null});
    if (!seasonId) return;
    fetchFieldDetail(id, seasonId).then(detail => {
      if (requestId === activeRequestId) set({selectedDetail:detail});
    }).catch(error => {
      if (requestId === activeRequestId) set({error:error instanceof Error ? error.message : String(error)});
    });
  };
  return {
    selectedFieldId:null, selectedDetail:null, error:null,
    selectField: field => {
      const seasonId = useSeasonStore.getState().selectedSeasonId;
      if (!seasonId) { get().clearSelection(); return; }
      load(field.id, seasonId);
    },
    reloadSelection: () => { const id = get().selectedFieldId; if (id) load(id, useSeasonStore.getState().selectedSeasonId); },
    clearSelection: () => { ++activeRequestId; set({selectedFieldId:null, selectedDetail:null, error:null}); },
  };
});
// Synchronous invalidation also prevents the first render after a season change
// from observing the old detail. The same counter protects field/season/revision races.
useSeasonStore.subscribe((state, previous) => {
  if (state.selectedSeasonId !== previous.selectedSeasonId || state.dataRevision !== previous.dataRevision) {
    if (!state.selectedSeasonId) useMapStore.getState().clearSelection();
    else useMapStore.getState().reloadSelection();
  }
});
