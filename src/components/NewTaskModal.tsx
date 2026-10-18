import { FormModal } from "./ProductionForm";
import OperationEditForm from "./OperationEditForm";
import type { CalendarOperation } from "../shared/api/operations";
export default function NewTaskModal({
  defaultDate,
  onClose,
  onCreate,
}: {
  defaultDate?: string;
  onClose: () => void;
  onCreate: (operation: CalendarOperation) => void;
}) {
  return (
    <FormModal>
      <OperationEditForm
        defaultDate={defaultDate}
        onClose={onClose}
        onSave={onCreate}
      />
    </FormModal>
  );
}
