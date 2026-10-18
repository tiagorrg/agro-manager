import type { Operation } from "../entities/operation/types";
import OperationActions from "./OperationActions";
export default function OperationsTable({
  operations,
}: {
  operations: Operation[];
}) {
  if (!operations.length)
    return <p className="text-sm text-gray-500">Нет операций</p>;
  return (
    <ul className="divide-y">
      {operations
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((op) => (
          <li
            key={op.id}
            data-testid={`operation-${op.id}`}
            className="grid gap-2 py-3 text-sm"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">
                {op.type === "ВнесениеУдобрений"
                  ? "Внесение удобрений"
                  : op.type}{" "}
                · {op.field.name}
              </span>
              <span>{op.calendarStatus}</span>
            </div>
            <p>
              План: {op.plannedDate}
              {op.plannedTimeStart
                ? ` · ${op.plannedTimeStart}–${op.plannedTimeEnd ?? "—"}`
                : ""}
              {op.actualDate ? ` · Факт: ${op.actualDate}` : ""}
            </p>
            <p>
              Техника:{" "}
              {op.equipmentList
                .map((e) => `${e.name} · ${e.model}`)
                .join("; ") || "Не назначена"}
            </p>
            {op.description && <p>{op.description}</p>}
            <OperationActions key={`${op.id}:${op.seasonId}`} operation={op} />
          </li>
        ))}
    </ul>
  );
}
