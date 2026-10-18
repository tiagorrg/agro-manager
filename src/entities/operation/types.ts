import type { Field } from "../field/types";
import type { Crop } from "../crop/types";
import type { Equipment } from "../equipment/types";
export type OperationType =
  | "Посев"
  | "Обработка"
  | "Уборка"
  | "ВнесениеУдобрений";
export type OperationStatus = "План" | "Факт";
export type CalendarStatus = "Запланировано" | "В процессе" | "Выполнено";
export interface Operation {
  id: string;
  plantingId: string;
  seasonId: string;
  fieldId: string;
  cropId: string;
  type: OperationType;
  status: OperationStatus;
  calendarStatus: CalendarStatus;
  plannedDate: string;
  date: string;
  plannedTimeStart: string | null;
  plannedTimeEnd: string | null;
  actualDate: string | null;
  actualTimeStart: string | null;
  actualTimeEnd: string | null;
  timeStart: string | null;
  timeEnd: string | null;
  description: string | null;
  equipmentIds: string[];
  equipmentList: Equipment[];
  equipmentId: string | null;
  equipment: Equipment | null;
  field: Field;
  crop: Crop;
}
