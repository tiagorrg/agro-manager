import { useState } from "react";
import { useAuth } from "../features/auth";
import { useSeasonStore } from "../store/seasonStore";
import type { Operation } from "../entities/operation/types";
import {
  deleteOperation,
  patchOperationStatus,
} from "../shared/api/operations";
import OperationEditForm from "./OperationEditForm";
import OperationCompletionForm from "./OperationCompletionForm";
import EntityDeleteDialog from "./EntityDeleteDialog";
import RescheduleModal from "./RescheduleModal";
import { rescheduleOperation } from "../shared/api/operations";
import { FormModal } from "./ProductionForm";
/** All entry points share explicit completion inputs and wait for server DTOs. */
export default function OperationActions({
  operation,
}: {
  operation: Operation;
}) {
  const { user } = useAuth();
  const seasonId = useSeasonStore((s) => s.selectedSeasonId);
  const [action, setAction] = useState<
    "edit" | "complete" | "delete" | "reschedule" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (user?.role !== "agronomist") return null;
  const close = () => setAction(null);
  async function start() {
    setError(null);
    setSaving(true);
    try {
      await patchOperationStatus(operation.id, "В процессе");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div key={seasonId} className="flex flex-wrap items-center gap-2 text-xs">
      {operation.calendarStatus === "Запланировано" && (
        <button
          disabled={saving}
          onClick={start}
          className="text-blue-700 underline"
        >
          Начать
        </button>
      )}
      {operation.calendarStatus !== "Выполнено" && (
        <>
          <button
            onClick={() => setAction("complete")}
            className="text-green-700 underline"
          >
            Завершить
          </button>
          <button onClick={() => setAction("reschedule")} className="underline">
            Перенести
          </button>
        </>
      )}
      <button onClick={() => setAction("edit")} className="underline">
        Изменить операцию
      </button>
      <button
        onClick={() => setAction("delete")}
        className="text-red-700 underline"
      >
        Удалить операцию
      </button>
      {error && (
        <p role="alert" data-testid="error-message">
          {error}
        </p>
      )}
      {action === "edit" && (
        <FormModal>
          <OperationEditForm
            operation={operation}
            onSave={close}
            onClose={close}
          />
        </FormModal>
      )}
      {action === "complete" && (
        <FormModal>
          <OperationCompletionForm
            operation={operation}
            onSave={close}
            onCancel={close}
          />
        </FormModal>
      )}
      {action === "delete" && (
        <EntityDeleteDialog
          label={`${operation.type} · ${operation.plannedDate}`}
          onDelete={() => deleteOperation(operation.id)}
          onDeleted={close}
          onCancel={close}
        />
      )}
      {action === "reschedule" && (
        <RescheduleModal
          op={operation}
          onClose={close}
          onConfirm={async (id, date, start, end) => {
            await rescheduleOperation(id, date, start, end);
          }}
        />
      )}
    </div>
  );
}
