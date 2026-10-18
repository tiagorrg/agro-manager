import {useAuth} from "../../features/auth";
import {useSeasonStore} from "../../store/seasonStore";
import OperationsTable from "../../components/OperationsTable";
import NewTaskModal from "../../components/NewTaskModal";
import { useSelectedSeasonData } from "../../shared/lib/useSeasonData";
import { useState, useMemo } from "react";
import { fetchOperations } from "../../shared/api/operations";
import { Select } from "../../shared/ui-kit/select";
import type { OperationType } from "../../entities/operation/types";

const TYPE_LABELS: Record<OperationType, string> = {
  Посев:               "Посев",
  Обработка:           "Обработка",
  Уборка:              "Уборка",
  ВнесениеУдобрений:  "Внесение удобрений",
};

function localDate(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export default function OperationsPage() {
  const {user}=useAuth();
  const seasonId=useSeasonStore(s=>s.selectedSeasonId);
  const [newTask,setNewTask]=useState(false);
  const {data, loading, error} = useSelectedSeasonData(fetchOperations);
  const ops = useMemo(() => (data ?? []).slice().sort((a,b) => b.date.localeCompare(a.date)), [data]);

  // Фильтры
  const [filterField, setFilterField]   = useState("");
  const [filterType, setFilterType]     = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [dateFrom, setDateFrom]         = useState("");
  const [dateTo, setDateTo]             = useState("");

  // Уникальные поля для select-ов
  const fieldOptions = useMemo(() => {
    const seen = new Map<string, string>();
    ops.forEach((op) => {
      if (op.field) seen.set(op.fieldId, op.field.name);
    });
    return Array.from(seen.entries());
  }, [ops]);

  const filtered = useMemo(() => {
    return ops.filter((op) => {
      if (filterField  && op.fieldId         !== filterField)  return false;
      if (filterType   && op.type            !== filterType)   return false;
      if (filterStatus && op.calendarStatus  !== filterStatus) return false;
      if (dateFrom     && op.date < dateFrom)                  return false;
      if (dateTo       && op.date > dateTo)                    return false;
      return true;
    });
  }, [ops, filterField, filterType, filterStatus, dateFrom, dateTo]);

  const clearFilters = () => {
    setFilterField(""); setFilterType(""); setFilterStatus("");
    setDateFrom(""); setDateTo("");
  };
  const hasFilters = filterField || filterType || filterStatus || dateFrom || dateTo;

  return (
    <div className="max-w-5xl mx-auto py-6 flex flex-col gap-5">
      {newTask && <NewTaskModal key={seasonId} onClose={()=>setNewTask(false)} onCreate={()=>setNewTask(false)}/>}
      {/* Заголовок */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-gray-800">Журнал операций</h1>
        {user?.role === "agronomist" && <button onClick={()=>setNewTask(true)} className="rounded-lg bg-green-700 px-4 py-2 text-white">Новая задача</button>}
        {!loading && (
          <span className="text-sm text-gray-400">{filtered.length} из {ops.length}</span>
        )}
      </div>

      {/* Фильтры */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
        {/* Поле */}
        <div className="flex min-w-0 flex-col gap-1 lg:min-w-[160px]">
          <label className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">Поле</label>
          <Select
            value={filterField}
            onChange={setFilterField}
            buttonClassName="min-h-8 py-1.5"
            options={[
              { value: "", label: "Все поля" },
              ...fieldOptions.map(([id, name]) => ({ value: id, label: name })),
            ]}
          />
        </div>

        {/* Тип */}
        <div className="flex min-w-0 flex-col gap-1 lg:min-w-[160px]">
          <label className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">Тип</label>
          <Select
            value={filterType}
            onChange={setFilterType}
            buttonClassName="min-h-8 py-1.5"
            options={[
              { value: "", label: "Все типы" },
              ...(Object.keys(TYPE_LABELS) as OperationType[]).map((t) => ({ value: t, label: TYPE_LABELS[t] })),
            ]}
          />
        </div>

        {/* Статус */}
        <div className="flex min-w-0 flex-col gap-1 lg:min-w-[150px]">
          <label className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">Статус</label>
          <Select
            value={filterStatus}
            onChange={setFilterStatus}
            buttonClassName="min-h-8 py-1.5"
            options={[
              { value: "", label: "Все статусы" },
              { value: "Запланировано", label: "Запланировано" },
              { value: "В процессе", label: "В процессе" },
              { value: "Выполнено", label: "Выполнено" },
            ]}
          />
        </div>

        {/* Дата от */}
        <div className="flex min-w-0 flex-col gap-1">
          <label className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">С</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-500"
          />
        </div>

        {/* Дата до */}
        <div className="flex min-w-0 flex-col gap-1">
          <label className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">По</label>
          <input
            type="date"
            value={dateTo}
            max={localDate(new Date())}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-500"
          />
        </div>

        {hasFilters && (
          <button
            onClick={clearFilters}
            className="px-3 py-1.5 text-sm text-gray-400 hover:text-gray-600 transition-colors sm:self-end lg:self-end"
          >
            Сбросить
          </button>
        )}
      </div>

      {/* Состояния */}
      {loading && (
        <div className="flex flex-col gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-center h-32 text-red-400 text-sm">
          Не удалось загрузить операции
        </div>
      )}

      {/* Таблица */}
      {!loading && !error && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {filtered.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
              Операций не найдено
            </div>
          ) : (
            <div className="px-4"><OperationsTable operations={filtered}/></div>
          )}
        </div>
      )}
    </div>
  );
}
