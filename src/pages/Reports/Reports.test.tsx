import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import ReportsPage from "./index";
import { useSeasonStore } from "../../store/seasonStore";
import { fetchReports } from "../../shared/api/reports";
import { fetchFields } from "../../shared/api/fields";
import { fetchCube, fetchAnalyticsFacts } from "../../shared/api/analytics";

let mockInitialQuery = "";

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
        const [query] = React.useState(mockInitialQuery);
        return [new URLSearchParams(query), jest.fn()];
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

test("renders operations report by default", async () => {
  render(<ReportsPage />);

  expect(screen.getByRole("heading", { level: 1, name: "Отчёты" })).toBeTruthy();
  expect(await screen.findByText("Отчет по хозяйству")).toBeTruthy();
  expect(fetchCube).not.toHaveBeenCalled();
});

test("renders yield analytics when ?tab=yield is active", async () => {
  mockInitialQuery = "tab=yield";
  render(<ReportsPage />);

  expect(screen.getByRole("heading", { level: 1, name: "Анализ урожайности" })).toBeTruthy();
  expect(await screen.findByText(/Витрина урожайности ещё не создана/)).toBeTruthy();
  expect(fetchReports).not.toHaveBeenCalled();
});
