import { useState } from "react";
import type { CalendarOperation } from "../shared/api/operations";
import ProductionForm, { FormInput, FormModal } from "./ProductionForm";
export default function RescheduleModal({
  op,
  onClose,
  onConfirm,
}: {
  op: CalendarOperation;
  onClose: () => void;
  onConfirm: (
    id: string,
    date: string,
    start?: string,
    end?: string,
  ) => void | Promise<void>;
}) {
  const [date, setDate] = useState(op.plannedDate),
    [start, setStart] = useState(op.plannedTimeStart ?? ""),
    [end, setEnd] = useState(op.plannedTimeEnd ?? "");
  return (
    <FormModal>
      <ProductionForm
        title="Перенести задачу"
        submitLabel="Перенести"
        onCancel={onClose}
        onSubmit={async () => {
          await onConfirm(op.id, date, start || undefined, end || undefined);
          onClose();
        }}
      >
        <FormInput
          label="Новая дата"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <FormInput
          label="Начало"
          type="time"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
        <FormInput
          label="Конец"
          type="time"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </ProductionForm>
    </FormModal>
  );
}
