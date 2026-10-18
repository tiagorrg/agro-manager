import {apiClient, withSeason} from "./client";
import type {Equipment} from "../../entities/equipment/types";
export type EquipmentInput = Omit<Equipment, "id">;
export const fetchEquipment = (seasonId?: string): Promise<Equipment[]> => apiClient.get(withSeason("/equipment", seasonId));
export async function createEquipment(input: EquipmentInput): Promise<Equipment> {
  const result = await apiClient.post<Equipment>("/equipment", input);
  return result;
}
export async function updateEquipment(id: string, input: Partial<EquipmentInput>): Promise<Equipment> {
  const result = await apiClient.put<Equipment>(`/equipment/${id}`, input);
  return result;
}
export async function deleteEquipment(id: string): Promise<{deleted: true}> {
  const result = await apiClient.delete<{deleted: true}>(`/equipment/${id}`);
  return result;
}
