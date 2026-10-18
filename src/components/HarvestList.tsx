import { useState } from "react";
import { useAuth } from "../features/auth";
import type { Harvest } from "../entities/harvest/types";
import { deleteHarvest } from "../shared/api/harvests";
import HarvestForm from "./HarvestForm";
import EntityDeleteDialog from "./EntityDeleteDialog";
import { FormModal } from "./ProductionForm";
const formatQuantity = (value: number) =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 4 });

export default function HarvestList({ harvests }: { harvests: Harvest[] }) {
  const { user } = useAuth();
  const [edit, setEdit] = useState<Harvest | null>(null);
  const [remove, setRemove] = useState<Harvest | null>(null);
  return (
    <section className="rounded-xl border bg-white p-5">
      <h2 className="font-semibold mb-3">Сборы урожая</h2>
      {!harvests.length && (
        <p className="text-sm text-gray-500">Нет зарегистрированных сборов</p>
      )}
      <ul className="divide-y">
        {harvests.map((h) => (
          <li
            key={h.id}
            data-testid={`harvest-${h.id}`}
            className="py-3 text-sm grid gap-2"
          >
            <p>
              {h.date} · {formatQuantity(h.grossHarvest)} т · {formatQuantity(h.harvestedArea)} га · {formatQuantity(h.yield)}{" "}
              ц/га{h.grainQuality ? ` · ${h.grainQuality}` : ""}
            </p>
            {user?.role === "agronomist" && (
              <div className="flex gap-3">
                <button onClick={() => setEdit(h)} className="underline">
                  Изменить сбор
                </button>
                <button
                  onClick={() => setRemove(h)}
                  className="text-red-700 underline"
                >
                  Удалить сбор
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {edit && (
        <FormModal>
          <HarvestForm
            harvest={edit}
            plantingId={edit.plantingId}
            onSave={() => setEdit(null)}
            onCancel={() => setEdit(null)}
          />
        </FormModal>
      )}
      {remove && (
        <EntityDeleteDialog
          label={`Сбор ${remove.date}`}
          onDelete={() => deleteHarvest(remove.id)}
          onDeleted={() => setRemove(null)}
          onCancel={() => setRemove(null)}
        />
      )}
    </section>
  );
}
