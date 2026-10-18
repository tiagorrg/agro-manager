import {apiClient, withSeason} from "./client";
import type {Planting} from "../../entities/planting/types";
export type PlantingInput = Omit<Planting, "id">;
export const fetchPlantings = (seasonId?: string): Promise<Planting[]> => apiClient.get(withSeason("/plantings", seasonId));
export async function createPlanting(input: PlantingInput): Promise<Planting> {
  const result = await apiClient.post<Planting>("/plantings", input);
  return result;
}
export async function updatePlanting(id: string, input: Partial<PlantingInput>): Promise<Planting> {
  const result = await apiClient.put<Planting>(`/plantings/${id}`, input);
  return result;
}
export async function deletePlanting(id: string): Promise<{deleted: true}> {
  const result = await apiClient.delete<{deleted: true}>(`/plantings/${id}`);
  return result;
}
