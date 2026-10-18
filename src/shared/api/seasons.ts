import {apiClient, withSeason} from "./client";
import type {Season} from "../../entities/season/types";
import {useSeasonStore} from "../../store/seasonStore";
export type SeasonInput = Omit<Season, "id">;
export const fetchSeasons = (seasonId?: string): Promise<Season[]> => apiClient.get(withSeason("/seasons", seasonId));
export async function createSeason(input: SeasonInput): Promise<Season> {
  const result = await apiClient.post<Season>("/seasons", input);
  await useSeasonStore.getState().loadSeasons();
  return result;
}
export async function updateSeason(id: string, input: Partial<SeasonInput>): Promise<Season> {
  const result = await apiClient.put<Season>(`/seasons/${id}`, input);
  await useSeasonStore.getState().loadSeasons();
  return result;
}
export async function deleteSeason(id: string): Promise<{deleted: true}> {
  const result = await apiClient.delete<{deleted: true}>(`/seasons/${id}`);
  await useSeasonStore.getState().loadSeasons();
  return result;
}
