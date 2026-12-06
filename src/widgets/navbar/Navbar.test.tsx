import type { ReactNode } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
      ...rest
    }: {
      to: string;
      children: ReactNode;
      className?: string | ((state: { isActive: boolean }) => string);
    }) => (
      <a
        href={to}
        className={typeof className === "function" ? className({ isActive: false }) : className}
        {...rest}
      >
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

test("renders 5 top-level sections, logo link to /dashboard, and dropdown toggles on click", async () => {
  render(<Navbar />);
  await act(async () => {});
  const mainNav = screen.getByRole("navigation", { name: "Основная навигация" });

  expect(within(mainNav).getByRole("link", { name: "AgroScope" }).getAttribute("href")).toBe(
    "/dashboard"
  );
  expect(within(mainNav).getByRole("link", { name: "Документы" }).getAttribute("href")).toBe(
    "/documents"
  );

  for (const label of ["Поля", "Работы", "Отчёты", "Данные"]) {
    const trigger = within(mainNav).getByRole("button", { name: label });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  }

  const fieldsBtn = within(mainNav).getByRole("button", { name: "Поля" });
  fireEvent.click(fieldsBtn);
  expect(fieldsBtn.getAttribute("aria-expanded")).toBe("true");
  expect(within(mainNav).getByRole("link", { name: /Список/ }).getAttribute("aria-current")).toBe("page");
  expect(within(mainNav).getByRole("link", { name: /Карта/ }).getAttribute("aria-current")).toBeNull();

  fireEvent.keyDown(window, { key: "Escape" });
  expect(fieldsBtn.getAttribute("aria-expanded")).toBe("false");
});

test("highlights active sublink inside desktop dropdown and mobile subnav", async () => {
  mockPathname = "/reports";
  mockSearch = "?tab=yield";
  const { rerender } = render(<Navbar />);
  await act(async () => {});

  const mainNav = screen.getByRole("navigation", { name: "Основная навигация" });
  const reportsBtn = within(mainNav).getByRole("button", { name: "Отчёты" });
  fireEvent.click(reportsBtn);
  expect(
    within(mainNav).getByRole("link", { name: /Анализ урожайности/ }).getAttribute("aria-current")
  ).toBe("page");
  expect(
    within(mainNav).getByRole("link", { name: /Оперативный отчёт/ }).getAttribute("aria-current")
  ).toBeNull();

  const subNav = screen.getByRole("navigation", { name: "Подразделы" });
  expect(within(subNav).getByRole("link", { name: "Анализ урожайности" }).getAttribute("aria-current")).toBe(
    "page"
  );

  mockPathname = "/reference-data";
  mockSearch = "";
  rerender(<Navbar />);
  expect(
    within(screen.getByRole("navigation", { name: "Подразделы" }))
      .getByRole("link", { name: "Справочники" })
      .getAttribute("aria-current")
  ).toBe("page");
});

test("hides mobile subnav on /dashboard, /documents and /fields/:id", async () => {
  const { rerender } = render(<Navbar />);
  await act(async () => {});
  for (const path of ["/dashboard", "/documents", "/fields/field1"]) {
    mockPathname = path;
    rerender(<Navbar />);
    expect(screen.queryByRole("navigation", { name: "Подразделы" })).toBeNull();
  }
});
