import { useState } from "react";
import type { Harvest } from "../entities/harvest/types";
import { createHarvest, updateHarvest } from "../shared/api/harvests";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function HarvestForm({
  plantingId,
  harvest,
  onSave,
  onCancel,
}: {
  plantingId: string;
  harvest?: Harvest;
  onSave: (value: Harvest) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(harvest?.date ?? "");
  const [gross, setGross] = useState(String(harvest?.grossHarvest ?? ""));
  const [area, setArea] = useState(String(harvest?.harvestedArea ?? ""));
  const [quality, setQuality] = useState(harvest?.grainQuality ?? "");
  return (
    <ProductionForm
      title={harvest ? "Редактировать сбор" : "Зарегистрировать сбор"}
      testId="harvest-form"
      onCancel={onCancel}
      onSubmit={async () => {
        const input = {
          plantingId,
          date,
          grossHarvest: Number(gross),
          harvestedArea: Number(area),
          grainQuality: quality.trim() || null,
        };
        onSave(
          harvest
            ? await updateHarvest(harvest.id, input)
            : await createHarvest(input),
        );
      }}
    >
      <FormInput
        label="Дата сбора"
        type="date"
        required
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <FormInput
        label="Масса, т"
        type="number"
        required
        step="any"
        value={gross}
        onChange={(e) => setGross(e.target.value)}
      />
      <FormInput
        label="Убранная площадь, га"
        type="number"
        required
        step="any"
        value={area}
        onChange={(e) => setArea(e.target.value)}
      />
      <FormInput
        label="Качество зерна"
        value={quality}
        onChange={(e) => setQuality(e.target.value)}
      />
    </ProductionForm>
  );
}
