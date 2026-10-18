import { useState } from "react";
import { createField, updateField } from "../shared/api/fields";
import type { Field, FieldCoordinates } from "../entities/field/types";
import ProductionForm, { FormInput, FormModal } from "./ProductionForm";
function boundaryText(coordinates: FieldCoordinates | null | undefined) {
  return (
    coordinates?.coordinates
      .map((ring) => ring.map(([lon, lat]) => `${lat} ${lon}`).join("\n"))
      .join("\n\n") ?? ""
  );
}
/** The operator enters latitude/longitude; the API receives closed GeoJSON rings. */
function parseBoundary(text: string): FieldCoordinates {
  const coordinates: [number, number][][] = [];
  for (const contour of text.trim().split(/\n\s*\n/)) {
    const points: [number, number][] = [];
    for (const line of contour.split("\n")) {
      const values = line.trim().split(/[;\s]+/);
      const [lat, lon] = values.map((value) => Number(value.replace(",", ".")));
      if (
        values.length !== 2 ||
        !values.every((value) => /^-?\d+(?:[.,]\d+)?$/.test(value)) ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      )
        throw new Error(
          "Укажите широту от −90 до 90 и долготу от −180 до 180, по одной паре на строку",
        );
      points.push([lon, lat]);
    }
    if (new Set(points.map((point) => point.join(","))).size < 3)
      throw new Error("Для каждого контура нужны минимум три разные вершины");
    if (
      points[0][0] !== points[points.length - 1][0] ||
      points[0][1] !== points[points.length - 1][1]
    )
      points.push([...points[0]]);
    coordinates.push(points);
  }
  return { type: "Polygon", coordinates };
}
export default function FieldEditModal({
  field,
  onClose,
  onSave,
}: {
  field?: Field;
  onClose: () => void;
  onSave: (value: Field) => void;
}) {
  const [name, setName] = useState(field?.name ?? "");
  const [area, setArea] = useState(String(field?.area ?? ""));
  const [cadastral, setCadastral] = useState(field?.cadastralNumber ?? "");
  const initialBoundary = boundaryText(field?.coordinates);
  const [boundary, setBoundary] = useState(initialBoundary);
  return (
    <FormModal>
      <ProductionForm
        title={field ? "Редактировать поле" : "Создать поле"}
        onCancel={onClose}
        onSubmit={async () => {
          const coordinates =
            field && boundary === initialBoundary
              ? field.coordinates
              : parseBoundary(boundary);
          const input = {
            name: name.trim(),
            area: Number(area),
            cadastralNumber: cadastral.trim() || null,
            coordinates,
          };
          onSave(
            field
              ? await updateField(field.id, input)
              : await createField(input),
          );
        }}
      >
        <FormInput
          label="Название поля"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <FormInput
          label="Площадь, га"
          type="number"
          step="any"
          required
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <FormInput
          label="Кадастровый номер"
          value={cadastral}
          onChange={(e) => setCadastral(e.target.value)}
        />
        <label className="grid gap-1 text-sm">
          Граница поля
          <textarea
            required={!field}
            rows={5}
            value={boundary}
            onChange={(e) => setBoundary(e.target.value)}
            placeholder={"46.26 39.53\n46.26 39.54\n46.27 39.54"}
            className="w-full rounded-lg border p-2 text-sm"
          />
        </label>
        <p className="text-xs text-gray-500">
          Широта и долгота, одна вершина на строку. Укажите минимум три вершины:
          контур замкнётся автоматически. Отделяйте внутренние контуры пустой
          строкой. При редактировании можно оставить существующую границу без
          изменений.
        </p>
      </ProductionForm>
    </FormModal>
  );
}
