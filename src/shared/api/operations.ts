import { apiClient } from "./client";
import type { Operation, OperationType } from "../../entities/operation/types";
export type { CalendarStatus } from "../../entities/operation/types";
import type { CalendarStatus } from "../../entities/operation/types";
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

export const fetchOperations = (): Promise<CalendarOperation[]> =>
  apiClient.get<CalendarOperation[]>("/operations");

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
): Promise<CalendarOperation> =>
  apiClient.patch<CalendarOperation>(`/operations/${id}/status`, {
    calendarStatus,
  });
