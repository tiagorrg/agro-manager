import { useSelectedSeasonData } from "../../shared/lib/useSeasonData";
import { useSeasonStore } from "../../store/seasonStore";
import { useState, useMemo } from "react";
import {
  fetchOperations,
  patchOperationStatus,
  rescheduleOperation,
  type CalendarStatus,
} from "../../shared/api/operations";
import type { OperationType } from "../../entities/operation/types";
import { useAuth } from "../../features/auth";
import CalendarHeader from "../../components/CalendarHeader";
import CalendarWeekGrid from "../../components/CalendarWeekGrid";
import CalendarDayPanel from "../../components/CalendarDayPanel";
import CalendarSidebar from "../../components/CalendarSidebar";
import NewTaskModal from "../../components/NewTaskModal";

const ALL_TYPES = new Set<OperationType>(["Посев", "Обработка", "Уборка", "ВнесениеУдобрений"]);

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  d.setHours(0, 0, 0, 0);
  return d;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function CalendarPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "agronomist";
  const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(() => new Date());
  const {data, loading, error} = useSelectedSeasonData(fetchOperations);
  const operations = useMemo(() => data ?? [], [data]);
  const seasonId = useSeasonStore(s => s.selectedSeasonId);
  const [mutationSeason, setMutationSeason] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [activeTypes, setActiveTypes] = useState<Set<OperationType>>(ALL_TYPES);
  const [showNewTask, setShowNewTask] = useState(false);

  const goToToday = () => {
    const today = new Date();
    setWeekStart(getWeekStart(today));
    setSelectedDay(today);
  };

  const goToPrev = () =>
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });

  const goToNext = () =>
    setWeekStart((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });

  const handleDayClick = (day: Date) => {
    setSelectedDay((prev) => (prev && isSameDay(prev, day) ? null : day));
  };

  const handleSelectDay = (day: Date) => {
    setWeekStart(getWeekStart(day));
    setSelectedDay(day);
  };

  const handleTypeToggle = (type: OperationType) => {
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  const handleStatusChange = async (opId: string, newStatus: CalendarStatus) => {
    setMutationSeason(seasonId);
    setMutationError(null);
    try { await patchOperationStatus(opId, newStatus); }
    catch (error) { if (useSeasonStore.getState().selectedSeasonId === seasonId) setMutationError(error instanceof Error ? error.message : String(error)); }
  };

  // Операции текущей недели с учётом фильтров
  const filteredOps = useMemo(
    () => operations.filter((op) => activeTypes.has(op.type)),
    [operations, activeTypes]
  );

  // Операции выбранного дня
  const dayOps = useMemo(() => {
    if (!selectedDay) return [];
    return filteredOps.filter((op) =>
      isSameDay(new Date(op.date + "T00:00:00"), selectedDay)
    );
  }, [filteredOps, selectedDay]);

  const handleReschedule = async (opId: string, date: string, timeStart?: string, timeEnd?: string) => {
    setMutationSeason(seasonId);
    setMutationError(null);
    try { await rescheduleOperation(opId, date, timeStart, timeEnd); }
    catch (error) { if (useSeasonStore.getState().selectedSeasonId === seasonId) setMutationError(error instanceof Error ? error.message : String(error)); throw error; }
  };

  const handleCreate = () => { setShowNewTask(false); };

  return (
    <div className="flex flex-col gap-4">
      {mutationSeason === seasonId && mutationError && <p role="alert" className="text-red-600">{mutationError}</p>}
      <CalendarHeader
        weekStart={weekStart}
        onToday={goToToday}
        onPrev={goToPrev}
        onNext={goToNext}
        onNewTask={canEdit ? () => setShowNewTask(true) : undefined}
      />

      {showNewTask && (
        <NewTaskModal
          key={seasonId}
          defaultDate={selectedDay?.toISOString().slice(0, 10)}
          onClose={() => setShowNewTask(false)}
          onCreate={handleCreate}
        />
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:gap-5 lg:items-start">
        {/* Левая боковая панель */}
        <CalendarSidebar
          operations={filteredOps}
          activeTypes={activeTypes}
          onTypeToggle={handleTypeToggle}
          onSelectDay={handleSelectDay}
        />

        {/* Основное содержимое */}
        <div className="flex-1 flex flex-col gap-4 min-w-0 lg:order-none order-first">
          <CalendarWeekGrid
            weekStart={weekStart}
            operations={filteredOps}
            selectedDay={selectedDay}
            loading={loading}
            error={error}
            onDayClick={handleDayClick}
          />

          {selectedDay && (
            <CalendarDayPanel
              day={selectedDay}
              operations={dayOps}
              canEdit={canEdit}
              onStatusChange={handleStatusChange}
              onReschedule={handleReschedule}
              onClose={() => setSelectedDay(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
