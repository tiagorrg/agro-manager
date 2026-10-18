import { useEffect, useState } from "react";
import type { Planting } from "../entities/planting/types";
import type { Crop } from "../entities/crop/types";
import { fetchCrops } from "../shared/api/crops";
import { createPlanting, updatePlanting } from "../shared/api/plantings";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function PlantingForm({
  fieldId,
  seasonId,
  planting,
  onSave,
  onCancel,
}: {
  fieldId: string;
  seasonId: string;
  planting?: Planting;
  onSave: (value: Planting) => void;
  onCancel: () => void;
}) {
  const [crops, setCrops] = useState<Crop[]>([]);
  const [loadError, setError] = useState<string | null>(null);
  const [cropId, setCrop] = useState(planting?.cropId ?? "");
  const [area, setArea] = useState(String(planting?.area ?? ""));
  const [plannedYield, setYield] = useState(
    String(planting?.plannedYield ?? ""),
  );
  useEffect(() => {
    let active = true;
    fetchCrops()
      .then((value) => {
        if (active) setCrops(value);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <ProductionForm
      title={planting ? "Редактировать посев" : "Добавить посев"}
      testId="planting-form"
      onCancel={onCancel}
      disabled={!crops.length || !!loadError}
      onSubmit={async () => {
        const input = {
          fieldId,
          seasonId,
          cropId,
          area: Number(area),
          plannedYield: plannedYield === "" ? null : Number(plannedYield),
        };
        onSave(
          planting
            ? await updatePlanting(planting.id, input)
            : await createPlanting(input),
        );
      }}
    >
      {loadError && (
        <p role="alert" data-testid="error-message">
          {loadError}
        </p>
      )}
      <label className="grid gap-1 text-sm">
        Культура
        <select
          aria-label="Культура"
          required
          value={cropId}
          onChange={(e) => setCrop(e.target.value)}
          className="rounded-lg border p-2"
        >
          <option value="">Выберите культуру</option>
          {crops.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <FormInput
        label="Площадь посева, га"
        type="number"
        required
        step="any"
        value={area}
        onChange={(e) => setArea(e.target.value)}
      />
      <FormInput
        label="Плановая урожайность, ц/га"
        type="number"
        step="any"
        value={plannedYield}
        onChange={(e) => setYield(e.target.value)}
      />
    </ProductionForm>
  );
}
