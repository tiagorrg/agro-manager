import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../../features/auth";
import { useSeasonStore } from "../../store/seasonStore";
import { fetchSeasons, deleteSeason } from "../../shared/api/seasons";
import { fetchCrops, deleteCrop } from "../../shared/api/crops";
import { fetchEquipment, deleteEquipment } from "../../shared/api/equipment";
import type { Season } from "../../entities/season/types";
import type { Crop } from "../../entities/crop/types";
import type { Equipment } from "../../entities/equipment/types";
import SeasonForm from "../../components/SeasonForm";
import CropForm from "../../components/CropForm";
import EquipmentForm from "../../components/EquipmentForm";
import EntityDeleteDialog from "../../components/EntityDeleteDialog";
import { FormModal } from "../../components/ProductionForm";
type Editor =
  | { kind: "season"; value?: Season }
  | { kind: "crop"; value?: Crop }
  | { kind: "equipment"; value?: Equipment };
function Catalog({
  title,
  children,
  create,
}: {
  title: string;
  children: ReactNode;
  create?: () => void;
}) {
  return (
    <section className="rounded-xl border bg-white p-5">
      <div className="flex justify-between items-center gap-3 mb-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {create && (
          <button onClick={create} className="text-green-700 underline">
            Добавить
          </button>
        )}
      </div>
      <ul className="divide-y">{children}</ul>
    </section>
  );
}
export default function ReferenceDataPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "agronomist";
  const revision = useSeasonStore((s) => s.dataRevision);
  const [seasons, setSeasons] = useState<Season[]>([]),
    [crops, setCrops] = useState<Crop[]>([]),
    [equipment, setEquipment] = useState<Equipment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [remove, setRemove] = useState<{
    label: string;
    run: () => Promise<unknown>;
  } | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchSeasons(), fetchCrops(), fetchEquipment()])
      .then(([s, c, e]) => {
        if (active) {
          setSeasons(s);
          setCrops(c);
          setEquipment(e);
          setError(null);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  const close = () => setEditor(null);
  function actions(edit: Editor, label: string, run: () => Promise<unknown>) {
    return (
      canEdit && (
        <div className="flex gap-3 text-xs">
          <button onClick={() => setEditor(edit)} className="underline">
            Изменить
          </button>
          <button
            onClick={() => setRemove({ label, run })}
            className="underline text-red-700"
          >
            Удалить
          </button>
        </div>
      )
    );
  }
  return (
    <div className="max-w-4xl mx-auto py-6 grid gap-5">
      <h1 className="text-xl font-bold">Справочники</h1>
      {!canEdit && <p>Доступно только чтение</p>}
      {loading && <p>Загрузка справочников…</p>}
      {error && (
        <p role="alert" data-testid="error-message">
          {error}
        </p>
      )}
      <Catalog
        title="Сезоны"
        create={canEdit ? () => setEditor({ kind: "season" }) : undefined}
      >
        {!loading && !seasons.length && (
          <li>
            Нет сезонов. Создайте первый сезон, включая даты его начала и
            окончания.
          </li>
        )}
        {seasons.map((s) => (
          <li
            key={s.id}
            className="py-3 grid gap-2"
            data-testid={`season-${s.id}`}
          >
            <p>
              {s.name} · {s.dateStart} — {s.dateEnd}
            </p>
            {actions({ kind: "season", value: s }, s.name, () =>
              deleteSeason(s.id),
            )}
          </li>
        ))}
      </Catalog>
      <Catalog
        title="Культуры"
        create={canEdit ? () => setEditor({ kind: "crop" }) : undefined}
      >
        {crops.map((c) => (
          <li
            key={c.id}
            className="py-3 grid gap-2"
            data-testid={`crop-${c.id}`}
          >
            <p>
              {c.name} · {c.code} · {c.vegetationPeriod} дней · План{" "}
              {c.plannedYield ?? "—"} ц/га
            </p>
            {actions({ kind: "crop", value: c }, c.name, () =>
              deleteCrop(c.id),
            )}
          </li>
        ))}
      </Catalog>
      <Catalog
        title="Техника"
        create={canEdit ? () => setEditor({ kind: "equipment" }) : undefined}
      >
        {equipment.map((e) => (
          <li
            key={e.id}
            className="py-3 grid gap-2"
            data-testid={`equipment-${e.id}`}
          >
            <p>
              {e.name} · {e.type} · {e.model} · {e.regNumber ?? "Без номера"}
            </p>
            {actions({ kind: "equipment", value: e }, e.name, () =>
              deleteEquipment(e.id),
            )}
          </li>
        ))}
      </Catalog>
      {editor && (
        <FormModal>
          {editor.kind === "season" ? (
            <SeasonForm season={editor.value} onSave={close} onCancel={close} />
          ) : editor.kind === "crop" ? (
            <CropForm crop={editor.value} onSave={close} onCancel={close} />
          ) : (
            <EquipmentForm
              equipment={editor.value}
              onSave={close}
              onCancel={close}
            />
          )}
        </FormModal>
      )}
      {remove && (
        <EntityDeleteDialog
          label={remove.label}
          onDelete={remove.run}
          onDeleted={() => setRemove(null)}
          onCancel={() => setRemove(null)}
        />
      )}
    </div>
  );
}
