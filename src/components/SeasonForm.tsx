import { useState } from "react";
import type { Season } from "../entities/season/types";
import { createSeason, updateSeason } from "../shared/api/seasons";
import ProductionForm, { FormInput } from "./ProductionForm";
export default function SeasonForm({
  season,
  onSave,
  onCancel,
}: {
  season?: Season;
  onSave: (value: Season) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(season?.name ?? "");
  const [dateStart, setStart] = useState(season?.dateStart ?? "");
  const [dateEnd, setEnd] = useState(season?.dateEnd ?? "");
  return (
    <ProductionForm
      title={season ? "Редактировать сезон" : "Создать сезон"}
      onCancel={onCancel}
      onSubmit={async () => {
        const input = { name: name.trim(), dateStart, dateEnd };
        onSave(
          season
            ? await updateSeason(season.id, input)
            : await createSeason(input),
        );
      }}
    >
      <FormInput
        label="Название сезона"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FormInput
        label="Начало сезона"
        type="date"
        required
        value={dateStart}
        onChange={(e) => setStart(e.target.value)}
      />
      <FormInput
        label="Конец сезона"
        type="date"
        required
        value={dateEnd}
        onChange={(e) => setEnd(e.target.value)}
      />
    </ProductionForm>
  );
}
