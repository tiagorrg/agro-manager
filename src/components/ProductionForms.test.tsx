import "@testing-library/jest-dom";
import { webcrypto } from "crypto";
beforeAll(() =>
  Object.defineProperty(globalThis, "crypto", {
    value: webcrypto,
    configurable: true,
  }),
);
import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { AuthProvider } from "../features/auth";
import { demoRequest } from "../shared/demo/api";
import { useSeasonStore } from "../store/seasonStore";
import { ApiError } from "../shared/api/client";
import * as operationsApi from "../shared/api/operations";
import FieldEditModal from "./FieldEditModal";
import PlantingForm from "./PlantingForm";
import HarvestForm from "./HarvestForm";
import OperationEditForm from "./OperationEditForm";
import OperationCompletionForm from "./OperationCompletionForm";
import EntityDeleteDialog from "./EntityDeleteDialog";
import SeasonForm from "./SeasonForm";
import CropForm from "./CropForm";
import EquipmentForm from "./EquipmentForm";
import OperationsTable from "./OperationsTable";
import CalendarDayPanel from "./CalendarDayPanel";
import FieldHeader from "./FieldHeader";
import type { FieldDetail, Field } from "../entities/field/types";
import type { Operation } from "../entities/operation/types";
import type { Season } from "../entities/season/types";
jest.mock("../shared/config", () => ({ IS_DEMO_MODE: true, API_URL: "" }));
const cancel = jest.fn();
function show(node: React.ReactNode) {
  return render(<AuthProvider>{node}</AuthProvider>);
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function submit() {
  fireEvent.click(
    screen.getByRole("button", {
      name: /^(Сохранить|Создать|Завершить операцию)$/,
    }),
  );
}
beforeEach(async () => {
  localStorage.clear();
  sessionStorage.setItem(
    "agro_user",
    JSON.stringify({
      login: "agronomist",
      name: "Агроном",
      role: "agronomist",
    }),
  );
  const seasons = await demoRequest<Season[]>("/seasons");
  useSeasonStore.setState({
    selectedSeasonId: "demo-season-2026",
    seasons,
    error: null,
    loading: false,
    dataRevision: 0,
  });
  jest.clearAllMocks();
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});
test("field → planting → operation → completion → harvest uses explicit relations, closed geometry and equipment list", async () => {
  const saved = jest.fn();
  show(<FieldEditModal onSave={saved} onClose={cancel} />);
  fill("Название поля", "Учебное поле");
  fill("Площадь, га", "10");
  fill("Граница поля", "53 35\n53 35.01\n53.01 35.01");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  const field: Field = saved.mock.calls[0][0];
  expect(field.coordinates?.coordinates[0][0]).toEqual(
    field.coordinates?.coordinates[0].slice(-1)[0],
  );
  cleanup();
  saved.mockClear();
  show(
    <PlantingForm
      fieldId={field.id}
      seasonId="demo-season-2026"
      onSave={saved}
      onCancel={cancel}
    />,
  );
  await screen.findByRole("option", { name: "Пшеница озимая" });
  fill("Культура", "crp1");
  fill("Площадь посева, га", "10");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  const planting = saved.mock.calls[0][0];
  cleanup();
  saved.mockClear();
  show(
    <OperationEditForm
      onSave={saved}
      onClose={cancel}
      defaultDate="2026-07-01"
    />,
  );
  await screen.findByRole("option", { name: /Учебное поле/ });
  fill("Посев (поле и культура)", planting.id);
  fireEvent.click(screen.getByLabelText(/Torum/));
  fireEvent.click(screen.getByLabelText(/Horsch/));
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  const operation: Operation = saved.mock.calls[0][0];
  expect(operation.plantingId).toBe(planting.id);
  expect(operation.equipmentIds).toHaveLength(2);
  expect(operation.actualDate).toBeNull();
  cleanup();
  saved.mockClear();
  show(
    <OperationCompletionForm
      operation={operation}
      onSave={saved}
      onCancel={cancel}
    />,
  );
  fill("Фактическая дата", "2026-07-02");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  const completed: Operation = saved.mock.calls[0][0];
  expect(completed.date).toBe("2026-07-02");
  expect(completed.calendarStatus).toBe("Выполнено");
  cleanup();
  saved.mockClear();
  show(
    <>
      <OperationsTable operations={[completed]} />
      <HarvestForm plantingId={planting.id} onSave={saved} onCancel={cancel} />
    </>,
  );
  expect(screen.getByText(/Torum.*Horsch/)).toBeInTheDocument();
  fill("Дата сбора", "2026-07-03");
  fill("Масса, т", "20");
  fill("Убранная площадь, га", "10");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].yield).toBe(20);
});
test("failed completion preserves entered actual date", async () => {
  const field = await demoRequest<FieldDetail>(
    "/fields/field1?seasonId=demo-season-2026",
  );
  jest
    .spyOn(operationsApi, "patchOperationStatus")
    .mockRejectedValue(
      new ApiError(422, "VALIDATION_ERROR", "Дата вне сезона"),
    );
  const saved = jest.fn();
  show(
    <OperationCompletionForm
      operation={field.operations[0]}
      onSave={saved}
      onCancel={cancel}
    />,
  );
  const actualDateInput = screen.getByLabelText("Фактическая дата");
  fill("Фактическая дата", "2027-01-01");
  submit();
  await waitFor(() =>
    expect(screen.getByTestId("error-message")).toHaveTextContent(
      "Дата вне сезона",
    ),
  );
  expect(actualDateInput).toHaveValue("2027-01-01");
  expect(saved).not.toHaveBeenCalled();
  expect(useSeasonStore.getState().dataRevision).toBe(0);
});
test("second crop same field and season displays conflict and retains input", async () => {
  show(
    <PlantingForm
      fieldId="field1"
      seasonId="demo-season-2026"
      onSave={jest.fn()}
      onCancel={cancel}
    />,
  );
  await screen.findByRole("option", { name: "Пшеница озимая" });
  fill("Культура", "crp2");
  fill("Площадь посева, га", "5");
  submit();
  expect(await screen.findByTestId("error-message")).toHaveTextContent(
    "На поле уже есть посев в этом сезоне",
  );
  expect(screen.getByLabelText("Культура")).toHaveValue("crp2");
  expect(screen.getByLabelText("Площадь посева, га")).toHaveValue(5);
  expect(useSeasonStore.getState().dataRevision).toBe(0);
});
test("invalid harvest area and date preserve all entered values", async () => {
  const field = await demoRequest<FieldDetail>(
    "/fields/field1?seasonId=demo-season-2026",
  );
  show(
    <HarvestForm
      plantingId={field.planting!.id}
      onSave={jest.fn()}
      onCancel={cancel}
    />,
  );
  fill("Дата сбора", "2027-01-01");
  fill("Масса, т", "20");
  fill("Убранная площадь, га", "999");
  submit();
  expect(await screen.findByTestId("error-message")).not.toBeEmptyDOMElement();
  expect(screen.getByLabelText("Дата сбора")).toHaveValue("2027-01-01");
  expect(screen.getByLabelText("Убранная площадь, га")).toHaveValue(999);
});
test("invalid boundary coordinates are rejected without creating field", async () => {
  const saved = jest.fn();
  show(<FieldEditModal onSave={saved} onClose={cancel} />);
  fill("Название поля", "Плохая граница");
  fill("Площадь, га", "10");
  fill("Граница поля", "91 35\n53 35.01\n53.01 35.01");
  submit();
  expect(await screen.findByTestId("error-message")).toHaveTextContent(
    /широту/,
  );
  expect(saved).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Название поля")).toHaveValue("Плохая граница");
});
test("referenced deletion remains visible and does not announce success", async () => {
  const done = jest.fn();
  const storedBefore = await demoRequest("/crops/crp1");
  let rejectedStatus: number | undefined;
  show(
    <EntityDeleteDialog
      label="Пшеница"
      onDelete={async () => {
        try {
          return await demoRequest("/crops/crp1", { method: "DELETE" });
        } catch (error) {
          rejectedStatus =
            error instanceof Error && "status" in error
              ? Number(error.status)
              : undefined;
          throw error;
        }
      }}
      onDeleted={done}
      onCancel={cancel}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
  expect(await screen.findByTestId("error-message")).not.toBeEmptyDOMElement();
  expect(done).not.toHaveBeenCalled();
  expect(rejectedStatus).toBe(409);
  expect(await demoRequest("/crops/crp1")).toEqual(storedBefore);
});
test("reference forms create seasons crops and equipment", async () => {
  const saved = jest.fn();
  show(<SeasonForm onSave={saved} onCancel={cancel} />);
  fill("Название сезона", "Озимый 2028");
  fill("Начало сезона", "2027-09-01");
  fill("Конец сезона", "2028-08-31");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].dateStart).toBe("2027-09-01");
  cleanup();
  saved.mockClear();
  show(<CropForm onSave={saved} onCancel={cancel} />);
  fill("Название культуры", "Гречиха");
  fill("Код культуры", "BUCK");
  fill("Вегетация, дней", "100");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  cleanup();
  saved.mockClear();
  show(<EquipmentForm onSave={saved} onCancel={cancel} />);
  fill("Название техники", "Трактор учебный");
  fill("Тип техники", "Трактор");
  fill("Модель", "T1");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
});
test("switching season renders the first historical crop for a field", async () => {
  const field = await demoRequest<Field>("/fields", {
    method: "POST",
    body: JSON.stringify({ name: "История", area: 10, coordinates: null }),
  });
  for (const [seasonId, cropId] of [
    ["demo-season-2025", "crp1"],
    ["demo-season-2026", "crp2"],
  ])
    await demoRequest("/plantings", {
      method: "POST",
      body: JSON.stringify({ fieldId: field.id, seasonId, cropId, area: 10 }),
    });
  const current = await demoRequest<FieldDetail>(
    `/fields/${field.id}?seasonId=demo-season-2026`,
  );
  const first = await demoRequest<FieldDetail>(
    `/fields/${field.id}?seasonId=demo-season-2025`,
  );
  const { rerender } = render(<FieldHeader field={current} />);
  expect(screen.getByText(/Подсолнечник · 10 га/)).toBeInTheDocument();
  rerender(<FieldHeader field={first} />);
  expect(screen.getByText(/Пшеница озимая · 10 га/)).toBeInTheDocument();
  expect(screen.queryByText(/Подсолнечник · 10 га/)).not.toBeInTheDocument();
});
test("editing a field preserves null boundary and all existing inner contours", async () => {
  const base = await demoRequest<Field>("/fields", {
    method: "POST",
    body: JSON.stringify({ name: "Без границы", area: 10, coordinates: null }),
  });
  const saved = jest.fn();
  show(<FieldEditModal field={base} onSave={saved} onClose={cancel} />);
  fill("Название поля", "Переименовано");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].coordinates).toBeNull();
  cleanup();
  saved.mockClear();
  const coordinates = {
    type: "Polygon",
    coordinates: [
      [
        [35, 53],
        [36, 53],
        [36, 54],
        [35, 53],
      ],
      [
        [35.2, 53.2],
        [35.3, 53.2],
        [35.3, 53.3],
        [35.2, 53.2],
      ],
    ],
  };
  const existing = await demoRequest<Field>(`/fields/${base.id}`, {
    method: "PUT",
    body: JSON.stringify({ coordinates }),
  });
  show(<FieldEditModal field={existing} onSave={saved} onClose={cancel} />);
  fill("Название поля", "С контурами");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].coordinates).toEqual(coordinates);
});
test("completed operation actual date can be corrected through edit and returned DTO is used", async () => {
  const field = await demoRequest<FieldDetail>(
    "/fields/field1?seasonId=demo-season-2026",
  );
  const operation = await operationsApi.patchOperationStatus(
    field.operations[0].id,
    "Выполнено",
    { actualDate: "2026-07-01" },
  );
  const saved = jest.fn();
  show(
    <OperationEditForm operation={operation} onSave={saved} onClose={cancel} />,
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeEnabled(),
  );
  fill("Фактическая дата", "2026-07-02");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(saved.mock.calls[0][0].date).toBe("2026-07-02");
  expect(saved.mock.calls[0][0].actualDate).toBe("2026-07-02");
});
test("guest cannot submit production or reference forms", () => {
  sessionStorage.setItem(
    "agro_user",
    JSON.stringify({ login: "guest", name: "Гость", role: "guest" }),
  );
  show(
    <>
      <FieldEditModal onSave={jest.fn()} onClose={cancel} />
      <SeasonForm onSave={jest.fn()} onCancel={cancel} />
    </>,
  );
  expect(
    screen.queryByRole("button", { name: /Сохранить|Создать/ }),
  ).not.toBeInTheDocument();
  expect(screen.getAllByText("Доступно только чтение").length).toBe(2);
});


async function operationWithBothDates() {
  const field = await demoRequest<FieldDetail>("/fields/field1?seasonId=demo-season-2026");
  return operationsApi.updateOperation(field.operations[0].id, {
    calendarStatus: "В процессе", plannedDate: "2026-07-01", plannedTimeStart: "09:00", plannedTimeEnd: "10:00",
    actualDate: "2026-07-02", actualTimeStart: "11:00", actualTimeEnd: "12:00",
  });
}
test("in-progress editor shows both sets, preserves unchanged actual and supports edits and null clearing", async () => {
  const operation = await operationWithBothDates();
  const saved = jest.fn();
  show(<OperationEditForm operation={operation} onSave={saved} onClose={cancel} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeEnabled());
  expect(screen.getByLabelText("Плановая дата")).toHaveValue("2026-07-01");
  expect(screen.getByLabelText("Плановое начало")).toHaveValue("09:00");
  expect(screen.getByLabelText("Плановый конец")).toHaveValue("10:00");
  expect(screen.getByLabelText("Фактическая дата")).toHaveValue("2026-07-02");
  expect(screen.getByLabelText("Фактическое начало")).toHaveValue("11:00");
  expect(screen.getByLabelText("Фактический конец")).toHaveValue("12:00");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(saved.mock.calls[0][0]).toMatchObject({ actualDate: "2026-07-02", actualTimeStart: "11:00", actualTimeEnd: "12:00" });
  fill("Фактическая дата", "2026-07-03"); fill("Фактическое начало", "13:00"); fill("Фактический конец", "14:00");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
  expect(saved.mock.calls[1][0]).toMatchObject({ actualDate: "2026-07-03", actualTimeStart: "13:00", actualTimeEnd: "14:00", date: "2026-07-03" });
  fill("Фактическая дата", ""); fill("Фактическое начало", ""); fill("Фактический конец", "");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
  expect(saved.mock.calls[2][0]).toMatchObject({ actualDate: null, actualTimeStart: null, actualTimeEnd: null, date: "2026-07-01", timeStart: "09:00", timeEnd: "10:00" });
});
test("completed editor requires actual date and rejects clearing through the submit boundary", async () => {
  const started = await operationWithBothDates();
  const operation = await operationsApi.patchOperationStatus(started.id, "Выполнено");
  const saved = jest.fn();
  show(<OperationEditForm operation={operation} onSave={saved} onClose={cancel} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Сохранить" })).toBeEnabled());
  fill("Фактическая дата", "");
  expect(screen.getByLabelText("Фактическая дата")).toBeRequired();
  fireEvent.submit(screen.getByTestId("operation-form"));
  expect(await screen.findByTestId("error-message")).not.toBeEmptyDOMElement();
  expect(saved).not.toHaveBeenCalled();
});
test.each(["Запланировано", "В процессе", "Выполнено"] as const)("guest sees full plan/actual in journal and calendar for %s", async (calendarStatus) => {
  const operation = { ...await operationWithBothDates(), calendarStatus };
  sessionStorage.setItem("agro_user", JSON.stringify({ login: "guest", name: "Гость", role: "guest" }));
  for (const view of [<OperationsTable operations={[operation]} />, <CalendarDayPanel day={new Date(2026,6,2)} operations={[operation]} canEdit={false} onClose={cancel} />]) {
    show(view);
    expect(screen.getByText(/План:.*2026-07-01.*09:00.*10:00/)).toBeInTheDocument();
    expect(screen.getByText(/Факт:.*2026-07-02.*11:00.*12:00/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Редактировать|Удалить|Перенести|Начать|Завершить/ })).not.toBeInTheDocument();
    cleanup();
  }
});
test("read-only plan/actual uses explicit absences without borrowing planned times", async () => {
  const operation = { ...await operationWithBothDates(), actualDate: null, actualTimeStart: null, actualTimeEnd: null };
  show(<OperationsTable operations={[operation]} />);
  expect(screen.getByText(/Факт: дата не указана.*начало не указано.*конец не указан/)).toBeInTheDocument();
});
