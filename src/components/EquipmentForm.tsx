import { useState } from "react";
import type { Equipment } from "../entities/equipment/types";
import { createEquipment, updateEquipment } from "../shared/api/equipment";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function EquipmentForm({
  equipment,
  onSave,
  onCancel,
}: {
  equipment?: Equipment;
  onSave: (value: Equipment) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(equipment?.name ?? "");
  const [type, setType] = useState(equipment?.type ?? "");
  const [model, setModel] = useState(equipment?.model ?? "");
  const [regNumber, setReg] = useState(equipment?.regNumber ?? "");
  return (
    <ProductionForm
      title={equipment ? "Редактировать технику" : "Создать технику"}
      onCancel={onCancel}
      onSubmit={async () => {
        const input = {
          name: name.trim(),
          type: type.trim(),
          model: model.trim(),
          regNumber: regNumber.trim() || null,
        };
        onSave(
          equipment
            ? await updateEquipment(equipment.id, input)
            : await createEquipment(input),
        );
      }}
    >
      <FormInput
        label="Название техники"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FormInput
        label="Тип техники"
        required
        value={type}
        onChange={(e) => setType(e.target.value)}
      />
      <FormInput
        label="Модель"
        required
        value={model}
        onChange={(e) => setModel(e.target.value)}
      />
      <FormInput
        label="Регистрационный номер"
        value={regNumber}
        onChange={(e) => setReg(e.target.value)}
      />
    </ProductionForm>
  );
}
