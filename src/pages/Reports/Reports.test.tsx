import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import ReportsPage from "./index";
import { useSeasonStore } from "../../store/seasonStore";
import { fetchReports } from "../../shared/api/reports";
import { fetchFields } from "../../shared/api/fields";
import { fetchCube, fetchAnalyticsFacts } from "../../shared/api/analytics";

let mockInitialQuery = "";
const mockSetParamsCalls: Record<string, string>[] = [];

jest.mock(
  "react-router-dom",
  () => {
    const React = require("react");
    return {
      useInRouterContext: () => true,
      Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
        <a href={to} className={className}>
          {children}
        </a>
      ),
      useSearchParams: () => {
        const [query, setQuery] = React.useState(mockInitialQuery);
        const params = new URLSearchParams(query);
        const setSearchParams = (next: Record<string, string>) => {
          mockSetParamsCalls.push(next);
          setQuery(new URLSearchParams(next).toString());
        };
        return [params, setSearchParams];
      },
    };
  },
  { virtual: true }
);

jest.mock("../../shared/api/reports");
jest.mock("../../shared/api/fields");
jest.mock("../../shared/api/analytics");
jest.mock("../../features/auth", () => ({
  useAuth: () => ({ user: { role: "agronomist" } }),
}));

beforeEach(() => {
  mockInitialQuery = "";
  mockSetParamsCalls.length = 0;
  useSeasonStore.setState({ selectedSeasonId: "season2026", loading: false });
  (fetchReports as jest.Mock).mockResolvedValue({
    totals: { operations: 2, fields: 1, totalArea: 100 },
    insights: ["Выполнено 50% операций"],
    byType: { Посев: 2 },
    byStatus: { Выполнено: 1, Запланировано: 1 },
    yieldByYear: { "2025": 200 },
    byField: [{ id: "f1", name: "Поле №1", completed: 1, total: 2 }],
  });
  (fetchFields as jest.Mock).mockResolvedValue([]);
  (fetchCube as jest.Mock).mockResolvedValue({ snapshot: null, rows: [] });
  (fetchAnalyticsFacts as jest.Mock).mockResolvedValue({ snapshot: null, facts: [] });
});

test("defaults to operations tab and switches to yield analytics tab", async () => {
  render(<ReportsPage />);

  const operationsTab = screen.getByRole("tab", { name: "Оперативный отчёт" });
  const yieldTab = screen.getByRole("tab", { name: "Анализ урожайности" });
  expect(operationsTab.getAttribute("aria-selected")).toBe("true");
  expect(yieldTab.getAttribute("aria-selected")).toBe("false");
  expect(await screen.findByText("Отчет по хозяйству")).toBeTruthy();

  fireEvent.click(yieldTab);
  expect(yieldTab.getAttribute("aria-selected")).toBe("true");
  expect(mockSetParamsCalls).toEqual([{ tab: "yield" }]);
  expect(await screen.findByText(/Витрина урожайности ещё не создана/)).toBeTruthy();

  fireEvent.click(operationsTab);
  expect(operationsTab.getAttribute("aria-selected")).toBe("true");
  expect(mockSetParamsCalls[1]).toEqual({});
  expect(await screen.findByText("Отчет по хозяйству")).toBeTruthy();
});

test("opens yield analytics directly when ?tab=yield is active", async () => {
  mockInitialQuery = "tab=yield";
  render(<ReportsPage />);

  expect(screen.getByRole("tab", { name: "Анализ урожайности" }).getAttribute("aria-selected")).toBe("true");
  expect(await screen.findByText(/Витрина урожайности ещё не создана/)).toBeTruthy();
});
