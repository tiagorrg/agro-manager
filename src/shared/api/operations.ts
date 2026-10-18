import { apiClient, withSeason } from "./client";
import type { Operation, OperationType } from "../../entities/operation/types";
import type { CalendarStatus } from "../../entities/operation/types";
export type { CalendarStatus } from "../../entities/operation/types";
export type CalendarOperation = Operation;

export interface LegacyCreateOperationInput {
  fieldId: string;
  cropId?: string;
  type: OperationType;
  date: string;
  timeStart?: string;
  timeEnd?: string;
}

export interface SeasonalCreateOperationInput {
  plantingId: string;
  type: OperationType;
  plannedDate: string;
  plannedTimeStart?: string | null;
  plannedTimeEnd?: string | null;
  calendarStatus?: CalendarStatus;
  actualDate?: string | null;
  actualTimeStart?: string | null;
  actualTimeEnd?: string | null;
  equipmentIds?: string[];
  description?: string | null;
}
export type CreateOperationInput =
  | LegacyCreateOperationInput
  | SeasonalCreateOperationInput;

export const fetchOperations = (seasonId?: string): Promise<CalendarOperation[]> =>
  apiClient.get<CalendarOperation[]>(withSeason("/operations", seasonId));

export const createOperation = (
  data: CreateOperationInput,
): Promise<CalendarOperation> =>
  apiClient.post<CalendarOperation>("/operations", data);

export const rescheduleOperation = (
  id: string,
  date: string,
  timeStart?: string,
  timeEnd?: string,
): Promise<CalendarOperation> =>
  apiClient.patch<CalendarOperation>(`/operations/${id}/reschedule`, {
    date,
    timeStart,
    timeEnd,
  });

export const patchOperationStatus = (
  id: string,
  calendarStatus: CalendarStatus,
  actual: Pick<SeasonalCreateOperationInput, "actualDate" | "actualTimeStart" | "actualTimeEnd"> = {},
): Promise<CalendarOperation> =>
  apiClient.patch<CalendarOperation>(`/operations/${id}/status`, {
    calendarStatus,
    ...actual,
  });

export const updateOperation = (id: string, input: Partial<SeasonalCreateOperationInput>): Promise<CalendarOperation> =>
  apiClient.put(`/operations/${id}`, input);
export const deleteOperation = (id: string): Promise<{deleted: true}> => apiClient.delete(`/operations/${id}`);
