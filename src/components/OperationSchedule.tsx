import type { Operation } from "../entities/operation/types";

/** Both stored sets are readable independently of status and calendar projection. */
export default function OperationSchedule({ operation }: { operation: Operation }) {
  return (
    <div className="grid gap-1 text-xs">
      <p>План: {operation.plannedDate || "дата не указана"} · {operation.plannedTimeStart || "начало не указано"} — {operation.plannedTimeEnd || "конец не указан"}</p>
      <p>Факт: {operation.actualDate || "дата не указана"} · {operation.actualTimeStart || "начало не указано"} — {operation.actualTimeEnd || "конец не указан"}</p>
    </div>
  );
}
