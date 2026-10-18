import { useState } from "react";
import type { Crop } from "../entities/crop/types";
import { createCrop, updateCrop } from "../shared/api/crops";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function CropForm({
  crop,
  onSave,
  onCancel,
}: {
  crop?: Crop;
  onSave: (value: Crop) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(crop?.name ?? "");
  const [code, setCode] = useState(crop?.code ?? "");
  const [vegetation, setVegetation] = useState(
    String(crop?.vegetationPeriod ?? ""),
  );
  const [plannedYield, setYield] = useState(String(crop?.plannedYield ?? ""));
  return (
    <ProductionForm
      title={crop ? "Редактировать культуру" : "Создать культуру"}
      onCancel={onCancel}
      onSubmit={async () => {
        const input = {
          name: name.trim(),
          code: code.trim(),
          vegetationPeriod: Number(vegetation),
          plannedYield: plannedYield === "" ? null : Number(plannedYield),
        };
        onSave(
          crop ? await updateCrop(crop.id, input) : await createCrop(input),
        );
      }}
    >
      <FormInput
        label="Название культуры"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FormInput
        label="Код культуры"
        required
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <FormInput
        label="Вегетация, дней"
        type="number"
        required
        step="1"
        value={vegetation}
        onChange={(e) => setVegetation(e.target.value)}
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
