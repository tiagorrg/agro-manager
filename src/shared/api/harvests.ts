import {apiClient, withSeason} from "./client";
import type {Harvest} from "../../entities/harvest/types";
export type HarvestInput = Pick<Harvest, "plantingId" | "date" | "grossHarvest" | "harvestedArea"> & {grainQuality?: string | null};
export const fetchHarvests = (seasonId?: string): Promise<Harvest[]> => apiClient.get(withSeason("/harvests", seasonId));
export async function createHarvest(input: HarvestInput): Promise<Harvest> {
  const result = await apiClient.post<Harvest>("/harvests", input);
  return result;
}
export async function updateHarvest(id: string, input: Partial<HarvestInput>): Promise<Harvest> {
  const result = await apiClient.put<Harvest>(`/harvests/${id}`, input);
  return result;
}
export async function deleteHarvest(id: string): Promise<{deleted: true}> {
  const result = await apiClient.delete<{deleted: true}>(`/harvests/${id}`);
  return result;
}
