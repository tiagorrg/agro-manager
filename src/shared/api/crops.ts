import {apiClient, withSeason} from "./client";
import type {Crop} from "../../entities/crop/types";
export type CropInput = Omit<Crop, "id">;
export const fetchCrops = (seasonId?: string): Promise<Crop[]> => apiClient.get(withSeason("/crops", seasonId));
export async function createCrop(input: CropInput): Promise<Crop> {
  const result = await apiClient.post<Crop>("/crops", input);
  return result;
}
export async function updateCrop(id: string, input: Partial<CropInput>): Promise<Crop> {
  const result = await apiClient.put<Crop>(`/crops/${id}`, input);
  return result;
}
export async function deleteCrop(id: string): Promise<{deleted: true}> {
  const result = await apiClient.delete<{deleted: true}>(`/crops/${id}`);
  return result;
}
