import type { ReactNode } from "react";
import { act, render, screen, within } from "@testing-library/react";
import Navbar from "./index";
import { useSeasonStore } from "../../store/seasonStore";
import { fetchOperations } from "../../shared/api/operations";
import { fetchSeasons } from "../../shared/api/seasons";

let mockPathname = "/fields";
let mockSearch = "";

jest.mock(
  "react-router-dom",
  () => ({
    Link: ({
      to,
      children,
      className,
      ...rest
    }: {
      to: string;
      children: ReactNode;
      className?: string;
    }) => (
      <a href={to} className={className} {...rest}>
        {children}
      </a>
    ),
    NavLink: ({
      to,
      children,
      className,
    }: {
      to: string;
      children: ReactNode;
      className?: string | ((state: { isActive: boolean }) => string);
    }) => (
      <a href={to} className={typeof className === "function" ? className({ isActive: false }) : className}>
        {children}
      </a>
    ),
    useLocation: () => ({ pathname: mockPathname, search: mockSearch }),
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);

jest.mock("../../features/auth", () => ({
  useAuth: () => ({ user: { name: "Иван Агроном", role: "agronomist" }, logout: jest.fn() }),
}));
jest.mock("../../shared/api/operations");
jest.mock("../../shared/api/seasons");

beforeEach(() => {
  mockPathname = "/fields";
  mockSearch = "";
  useSeasonStore.setState({ selectedSeasonId: "s1", seasons: [], loading: false, error: null });
  (fetchOperations as jest.Mock).mockResolvedValue([]);
  (fetchSeasons as jest.Mock).mockResolvedValue([
    { id: "s1", name: "2026", dateStart: "2025-09-01", dateEnd: "2026-12-31" },
  ]);
});

test("renders 5 top-level sections and logo link to /dashboard", async () => {
  render(<Navbar />);
  await act(async () => {});
  const mainNav = screen.getByRole("navigation", { name: "Основная навигация" });
  const links = within(mainNav).getAllByRole("link");
  expect(links.map((link) => link.textContent?.trim())).toEqual([
    "AgroScope",
    "Поля",
    "Работы",
    "Отчёты",
    "Документы",
    "Данные",
  ]);
  expect(links[0].getAttribute("href")).toBe("/dashboard");
});

test("shows contextual subnav on section routes and marks active sublink", async () => {
  const { rerender } = render(<Navbar />);
  await act(async () => {});
  let subNav = screen.getByRole("navigation", { name: "Подразделы" });
  expect(within(subNav).getByRole("link", { name: "Список" }).getAttribute("aria-current")).toBe("page");
  expect(within(subNav).getByRole("link", { name: "Карта" }).getAttribute("aria-current")).toBeNull();

  mockPathname = "/operations";
  rerender(<Navbar />);
  subNav = screen.getByRole("navigation", { name: "Подразделы" });
  expect(within(subNav).getByRole("link", { name: "Календарь" }).getAttribute("aria-current")).toBeNull();
  expect(within(subNav).getByRole("link", { name: "Журнал" }).getAttribute("aria-current")).toBe("page");

  mockPathname = "/reports";
  mockSearch = "?tab=yield";
  rerender(<Navbar />);
  subNav = screen.getByRole("navigation", { name: "Подразделы" });
  expect(within(subNav).getByRole("link", { name: "Оперативный отчёт" }).getAttribute("aria-current")).toBeNull();
  expect(within(subNav).getByRole("link", { name: "Анализ урожайности" }).getAttribute("aria-current")).toBe(
    "page"
  );

  mockPathname = "/reference-data";
  mockSearch = "";
  rerender(<Navbar />);
  subNav = screen.getByRole("navigation", { name: "Подразделы" });
  expect(within(subNav).getByRole("link", { name: "Справочники" }).getAttribute("aria-current")).toBe("page");
  expect(within(subNav).getByRole("link", { name: "XML-обмен" }).getAttribute("aria-current")).toBeNull();
});

test("hides subnav on /dashboard, /documents and /fields/:id", async () => {
  const { rerender } = render(<Navbar />);
  await act(async () => {});
  for (const path of ["/dashboard", "/documents", "/fields/field1"]) {
    mockPathname = path;
    rerender(<Navbar />);
    expect(screen.queryByRole("navigation", { name: "Подразделы" })).toBeNull();
  }
});
