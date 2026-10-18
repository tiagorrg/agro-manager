import { useState, useEffect } from "react";
import { useSelectedSeasonData } from "../shared/lib/useSeasonData";
import { useSeasonStore } from "../store/seasonStore";
import { fetchFields } from "../shared/api/fields";
import { fetchEquipment } from "../shared/api/equipment";
import {
  createOperation,
  updateOperation,
  type SeasonalCreateOperationInput,
} from "../shared/api/operations";
import type { Operation, OperationType } from "../entities/operation/types";
import ProductionForm, { FormInput } from "./ProductionForm";
const TYPES: OperationType[] = [
  "Посев",
  "Обработка",
  "Уборка",
  "ВнесениеУдобрений",
];
export default function OperationEditForm({
  operation,
  defaultDate,
  onSave,
  onClose,
}: {
  operation?: Operation;
  defaultDate?: string;
  onSave: (value: Operation) => void;
  onClose: () => void;
}) {
  const { data: fields, loading, error } = useSelectedSeasonData(fetchFields);
  const {
    data: equipment,
    loading: loadingEquipment,
    error: equipmentError,
  } = useSelectedSeasonData(fetchEquipment);
  const seasonId = useSeasonStore((s) => s.selectedSeasonId);
  const [plantingId, setPlanting] = useState(operation?.plantingId ?? "");
  const [type, setType] = useState<OperationType>(operation?.type ?? "Посев");
  const [date, setDate] = useState(operation?.plannedDate ?? defaultDate ?? "");
  const [start, setStart] = useState(operation?.plannedTimeStart ?? "");
  const [end, setEnd] = useState(operation?.plannedTimeEnd ?? "");
  const [actualDate, setActualDate] = useState(operation?.actualDate ?? "");
  const [actualStart, setActualStart] = useState(
    operation?.actualTimeStart ?? "",
  );
  const [actualEnd, setActualEnd] = useState(operation?.actualTimeEnd ?? "");
  const [equipmentIds, setEquipment] = useState(operation?.equipmentIds ?? []);
  const [description, setDescription] = useState(operation?.description ?? "");
  useEffect(() => {
    if (fields && !plantingId)
      setPlanting(fields.find((f) => f.planting)?.planting?.id ?? "");
  }, [fields, plantingId]);
  const plantedFields = fields?.filter((f) => f.planting) ?? [];
  return (
    <ProductionForm
      title={operation ? "Редактировать операцию" : "Новая задача"}
      testId="operation-form"
      submitLabel={operation ? "Сохранить" : "Создать"}
      onCancel={onClose}
      disabled={
        loading ||
        loadingEquipment ||
        !!error ||
        !!equipmentError ||
        !plantingId
      }
      onSubmit={async () => {
        const input: SeasonalCreateOperationInput = {
          plantingId,
          type,
          plannedDate: date,
        };
        if (start || operation) input.plannedTimeStart = start || null;
        if (end || operation) input.plannedTimeEnd = end || null;
        if (equipmentIds.length || operation) input.equipmentIds = equipmentIds;
        if (operation?.calendarStatus === "Выполнено") {
          input.actualDate = actualDate;
          input.actualTimeStart = actualStart || null;
          input.actualTimeEnd = actualEnd || null;
        }
        if (description || operation)
          input.description = description.trim() || null;
        const result = operation
          ? await updateOperation(operation.id, input)
          : await createOperation(input);
        if (useSeasonStore.getState().selectedSeasonId === seasonId)
          onSave(result);
      }}
    >
      {(error || equipmentError) && (
        <p role="alert" data-testid="error-message">
          {error || equipmentError}
        </p>
      )}
      {!loading && !plantedFields.length && (
        <p>Нет посевов в выбранном сезоне. Сначала добавьте посев.</p>
      )}
      <label className="grid gap-1 text-sm">
        Посев (поле и культура)
        <select
          aria-label="Посев (поле и культура)"
          required
          value={plantingId}
          onChange={(e) => setPlanting(e.target.value)}
          className="rounded-lg border p-2"
        >
          <option value="">Выберите посев</option>
          {plantedFields.map((f) => (
            <option key={f.id} value={f.planting!.id}>
              {f.name} · {f.currentCrop?.name} · {f.planting!.area} га
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Тип операции
        <select
          aria-label="Тип операции"
          value={type}
          onChange={(e) => {
            const value = TYPES.find((t) => t === e.target.value);
            if (value) setType(value);
          }}
          className="rounded-lg border p-2"
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t === "ВнесениеУдобрений" ? "Внесение удобрений" : t}
            </option>
          ))}
        </select>
      </label>
      <FormInput
        label="Плановая дата"
        type="date"
        required
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2">
        <FormInput
          label="Плановое начало"
          type="time"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
        <FormInput
          label="Плановый конец"
          type="time"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </div>
      {operation?.calendarStatus === "Выполнено" && (
        <>
          <FormInput
            label="Фактическая дата"
            type="date"
            required
            value={actualDate}
            onChange={(e) => setActualDate(e.target.value)}
          />
          <FormInput
            label="Фактическое начало"
            type="time"
            value={actualStart}
            onChange={(e) => setActualStart(e.target.value)}
          />
          <FormInput
            label="Фактический конец"
            type="time"
            value={actualEnd}
            onChange={(e) => setActualEnd(e.target.value)}
          />
        </>
      )}
      <fieldset className="grid gap-1">
        <legend className="text-sm mb-1">Техника (можно несколько)</legend>
        {equipment?.map((item) => (
          <label key={item.id} className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={equipmentIds.includes(item.id)}
              onChange={(e) =>
                setEquipment((ids) =>
                  e.target.checked
                    ? [...ids, item.id]
                    : ids.filter((id) => id !== item.id),
                )
              }
            />
            {item.name} · {item.model}
          </label>
        ))}
      </fieldset>
      <FormInput
        label="Описание"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
    </ProductionForm>
  );
}
