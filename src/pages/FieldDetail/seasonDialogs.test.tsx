import "@testing-library/jest-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import FieldDetailPage from "./index";
import { AuthProvider } from "../../features/auth";
import { useSeasonStore } from "../../store/seasonStore";
import { fetchFieldDetail, deleteField } from "../../shared/api/fields";
import { deletePlanting } from "../../shared/api/plantings";
import { demoRequest } from "../../shared/demo/api";
import type { FieldDetail } from "../../entities/field/types";

let mockFieldId = "field1";
const mockNavigate = jest.fn();
const mockSaveRequests: Array<{ target: string; resolve: () => void }> = [];
jest.mock(
  "react-router-dom",
  () => ({
    useParams: () => ({ id: mockFieldId }),
    useNavigate: () => mockNavigate,
  }),
  { virtual: true },
);
jest.mock("../../shared/api/fields", () => ({
  fetchFieldDetail: jest.fn(),
  deleteField: jest.fn(),
}));
jest.mock("../../shared/api/plantings", () => ({ deletePlanting: jest.fn() }));
jest.mock("../../components/PlantingForm", () => ({
  __esModule: true,
  default: ({
    planting,
    seasonId,
    onSave,
  }: {
    planting: { id: string };
    seasonId: string;
    onSave: () => void;
  }) => (
    <div data-testid="planting-dialog">
      Посев {seasonId}
      <button
        onClick={() => {
          mockSaveRequests.push({ target: planting.id, resolve: onSave });
        }}
      >
        Сохранить посев с задержкой
      </button>
    </div>
  ),
}));
jest.mock("../../components/HarvestForm", () => ({
  __esModule: true,
  default: ({
    plantingId,
    onSave,
  }: {
    plantingId: string;
    onSave: () => void;
  }) => (
    <div data-testid="harvest-dialog">
      Сбор {plantingId}
      <button
        onClick={() => {
          mockSaveRequests.push({ target: plantingId, resolve: onSave });
        }}
      >
        Сохранить сбор с задержкой
      </button>
    </div>
  ),
}));

let detailA: FieldDetail;
let detailB: FieldDetail;
beforeEach(async () => {
  jest.clearAllMocks();
  mockSaveRequests.length = 0;
  mockFieldId = "field1";
  localStorage.clear();
  sessionStorage.setItem(
    "agro_user",
    JSON.stringify({
      role: "agronomist",
      name: "Агроном",
      login: "agronomist",
    }),
  );
  detailA = await demoRequest<FieldDetail>(
    "/fields/field1?seasonId=demo-season-2025",
  );
  detailB = await demoRequest<FieldDetail>(
    "/fields/field1?seasonId=demo-season-2026",
  );
  (fetchFieldDetail as jest.Mock).mockImplementation(
    (id: string, seasonId: string) =>
      Promise.resolve(seasonId === detailA.seasonId ? detailA : detailB),
  );
  (deleteField as jest.Mock).mockResolvedValue({ deleted: true });
  (deletePlanting as jest.Mock).mockResolvedValue({ deleted: true });
  useSeasonStore.setState({
    selectedSeasonId: detailA.seasonId,
    seasons: [],
    dataRevision: 0,
    error: null,
    loading: false,
  });
});
function show() {
  return render(
    <AuthProvider>
      <FieldDetailPage />
    </AuthProvider>,
  );
}
async function switchSeason() {
  act(() => useSeasonStore.setState({ selectedSeasonId: detailB.seasonId }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Изменить посев" }),
    ).toBeInTheDocument(),
  );
}

test.each([
  ["planting", "Изменить посев", "Сохранить посев с задержкой"],
  ["harvest", "Зарегистрировать сбор", "Сохранить сбор с задержкой"],
])(
  "%s save from A cannot close or retarget a new season B dialog",
  async (kind, openLabel, saveLabel) => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: openLabel }));
    fireEvent.click(screen.getByRole("button", { name: saveLabel }));
    expect(mockSaveRequests[0].target).toBe(detailA.planting!.id);
    await switchSeason();
    expect(screen.queryByTestId(`${kind}-dialog`)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: openLabel }));
    expect(screen.getByTestId(`${kind}-dialog`)).toHaveTextContent(
      kind === "planting" ? detailB.seasonId! : detailB.planting!.id,
    );
    act(() => mockSaveRequests[0].resolve());
    expect(screen.getByTestId(`${kind}-dialog`)).toBeInTheDocument();
  },
);
test.each(["field", "planting"])(
  "%s deletion confirmation is discarded on season change and new confirmation uses only B target",
  async (kind) => {
    show();
    const button = kind === "field" ? "Удалить поле" : "Удалить посев";
    fireEvent.click(await screen.findByRole("button", { name: button }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await switchSeason();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deletePlanting).not.toHaveBeenCalled();
    expect(deleteField).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: button }));
    fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    if (kind === "planting") {
      expect(deletePlanting).toHaveBeenCalledWith(detailB.planting!.id);
      expect(deletePlanting).not.toHaveBeenCalledWith(detailA.planting!.id);
    } else expect(deleteField).toHaveBeenCalledWith(detailB.id);
  },
);
test("late deletion from A cannot dismiss a newly opened B confirmation", async () => {
  let finish!: () => void;
  (deletePlanting as jest.Mock).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Удалить посев" }));
  fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
  await switchSeason();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Удалить посев" }));
  await act(async () => finish());
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(deletePlanting).toHaveBeenCalledTimes(1);
  expect(deletePlanting).toHaveBeenCalledWith(detailA.planting!.id);
});
test("field route change also closes the old field editor", async () => {
  const view = show();
  fireEvent.click(await screen.findByRole("button", { name: "Редактировать" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  mockFieldId = "field2";
  view.rerender(
    <AuthProvider>
      <FieldDetailPage />
    </AuthProvider>,
  );
  await screen.findByRole("button", { name: "Редактировать" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
test("late field deletion cannot navigate away from the new season view", async () => {
  let finish!: () => void;
  (deleteField as jest.Mock).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Удалить поле" }));
  fireEvent.click(screen.getByRole("button", { name: "Удалить" }));
  await switchSeason();
  fireEvent.click(screen.getByRole("button", { name: "Удалить посев" }));
  await act(async () => finish());
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
