import { useState } from "react";
import type { Operation } from "../entities/operation/types";
import { patchOperationStatus } from "../shared/api/operations";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function OperationCompletionForm({
  operation,
  onSave,
  onCancel,
}: {
  operation: Operation;
  onSave: (value: Operation) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(operation.actualDate ?? "");
  const [start, setStart] = useState(operation.actualTimeStart ?? "");
  const [end, setEnd] = useState(operation.actualTimeEnd ?? "");
  return (
    <ProductionForm
      title="Завершение операции"
      testId="complete-operation"
      submitLabel="Завершить операцию"
      onCancel={onCancel}
      onSubmit={async () => {
        onSave(
          await patchOperationStatus(operation.id, "Выполнено", {
            actualDate: date,
            actualTimeStart: start || null,
            actualTimeEnd: end || null,
          }),
        );
      }}
    >
      <p className="text-sm">
        {operation.type} · {operation.field.name}. Укажите фактическую дату
        выполнения.
      </p>
      <FormInput
        label="Фактическая дата"
        type="date"
        required
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <FormInput
        label="Фактическое начало"
        type="time"
        value={start}
        onChange={(e) => setStart(e.target.value)}
      />
      <FormInput
        label="Фактический конец"
        type="time"
        value={end}
        onChange={(e) => setEnd(e.target.value)}
      />
    </ProductionForm>
  );
}
