import { apiClient, withSeason } from "./client";
import type { Field, FieldDetail } from "../../entities/field/types";

export const fetchFields = (seasonId?: string): Promise<Field[]> => apiClient.get(withSeason("/fields", seasonId));
export type PhysicalField = Pick<Field, "id" | "name" | "area" | "cadastralNumber" | "coordinates">;
export const fetchFieldsCatalog = (): Promise<PhysicalField[]> => apiClient.get("/fields/catalog");
export const fetchFieldDetail = (id: string, seasonId?: string) => apiClient.get<FieldDetail>(withSeason(`/fields/${id}`, seasonId));

export interface UpdateFieldInput {
  name?: string;
  area?: number;
  cadastralNumber?: string | null;
  coordinates?: Field["coordinates"];
}

export const updateField = async (id: string, data: UpdateFieldInput): Promise<Field> => {
  const result = await apiClient.put<Field>(`/fields/${id}`, data);
  return result;
};

export type CreateFieldInput = Pick<Field, "name" | "area"> & Partial<Pick<Field, "cadastralNumber" | "coordinates">>;
export const createField = (input: CreateFieldInput): Promise<Field> => apiClient.post("/fields", input);
export const deleteField = (id: string): Promise<{deleted: true}> => apiClient.delete(`/fields/${id}`);
