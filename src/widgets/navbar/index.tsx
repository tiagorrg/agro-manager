import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useSelectedSeasonData } from "../../shared/lib/useSeasonData";
import { useAuth } from "../../features/auth";
import { fetchOperations } from "../../shared/api/operations";
import logo from "../../shared/assets/logo.svg";
import SeasonSelector from "../../components/SeasonSelector";

type SubIconKind = "list" | "map" | "calendar" | "journal" | "chart" | "cube" | "book" | "xml";

interface SubLinkItem {
  to: string;
  label: string;
  description: string;
  badge?: string;
  icon: SubIconKind;
  isActive: (pathname: string, search: string) => boolean;
}

interface NavSection {
  id: string;
  to: string;
  label: string;
  matchPaths: string[];
  subLinks?: SubLinkItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    id: "fields",
    to: "/fields",
    label: "Поля",
    matchPaths: ["/fields", "/map"],
    subLinks: [
      {
        to: "/fields",
        label: "Список",
        description: "Карточки всех участков",
        icon: "list",
        isActive: (p) => p === "/fields",
      },
      {
        to: "/map",
        label: "Карта",
        description: "Полигоны полей на карте",
        icon: "map",
        isActive: (p) => p === "/map",
      },
    ],
  },
  {
    id: "work",
    to: "/calendar",
    label: "Работы",
    matchPaths: ["/calendar", "/operations"],
    subLinks: [
      {
        to: "/calendar",
        label: "Календарь",
        description: "Недельное планирование",
        icon: "calendar",
        isActive: (p) => p === "/calendar",
      },
      {
        to: "/operations",
        label: "Журнал",
        description: "Таблица всех операций",
        icon: "journal",
        isActive: (p) => p === "/operations",
      },
    ],
  },
  {
    id: "reports",
    to: "/reports",
    label: "Отчёты",
    matchPaths: ["/reports", "/analytics"],
    subLinks: [
      {
        to: "/reports",
        label: "Оперативный отчёт",
        description: "Сводка по работам и печать",
        icon: "chart",
        isActive: (p, s) => p === "/reports" && new URLSearchParams(s).get("tab") !== "yield",
      },
      {
        to: "/reports?tab=yield",
        label: "Анализ урожайности",
        description: "Сравнение по полям и сезонам",
        badge: "OLAP",
        icon: "cube",
        isActive: (p, s) =>
          (p === "/reports" && new URLSearchParams(s).get("tab") === "yield") || p === "/analytics",
      },
    ],
  },
  {
    id: "documents",
    to: "/documents",
    label: "Документы",
    matchPaths: ["/documents"],
  },
  {
    id: "data",
    to: "/reference-data",
    label: "Данные",
    matchPaths: ["/reference-data", "/data-exchange"],
    subLinks: [
      {
        to: "/reference-data",
        label: "Справочники",
        description: "Сезоны, культуры и техника",
        icon: "book",
        isActive: (p) => p === "/reference-data",
      },
      {
        to: "/data-exchange",
        label: "XML-обмен",
        description: "Импорт и экспорт всей базы",
        icon: "xml",
        isActive: (p) => p === "/data-exchange",
      },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  agronomist: "Агроном",
  manager: "Менеджер",
  guest: "Гость",
};

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function isSectionMatch(section: NavSection, pathname: string): boolean {
  return section.matchPaths.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );
}

function SubIcon({ kind, className = "w-3.5 h-3.5 shrink-0" }: { kind: SubIconKind; className?: string }) {
  const props = {
    "aria-hidden": true as const,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
  };
  switch (kind) {
    case "list":
      return (
        <svg {...props}>
          <path d="M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01" />
        </svg>
      );
    case "map":
      return (
        <svg {...props}>
          <path d="M3 5.5 7.5 4l5 1.5L17 4v10.5L12.5 16l-5-1.5L3 16V5.5Z" />
          <path d="M7.5 4v10.5M12.5 5.5V16" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...props}>
          <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
          <path d="M6.5 2.5v3M13.5 2.5v3M3 8.5h14" />
        </svg>
      );
    case "journal":
      return (
        <svg {...props}>
          <path d="M5 4h10a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 15 17H5a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 5 4Z" />
          <path d="M7 8h6M7 11.5h6M7 14.5h3.5" />
        </svg>
      );
    case "chart":
      return (
        <svg {...props}>
          <path d="M4 16V10M9 16V6M14 16V12M2.5 16.5h15" />
        </svg>
      );
    case "cube":
      return (
        <svg {...props}>
          <path d="m10 3 6 3.5v7L10 17l-6-3.5v-7L10 3Z" />
          <path d="m4 6.5 6 3.5 6-3.5M10 10v7" />
        </svg>
      );
    case "book":
      return (
        <svg {...props}>
          <path d="M4.5 4.5A2 2 0 0 1 6.5 3H16v13H6.5a2 2 0 0 0-2 2V4.5Z" />
          <path d="M4.5 16.5H16" />
        </svg>
      );
    case "xml":
      return (
        <svg {...props}>
          <path d="m7 6.5-3.5 3.5L7 13.5M13 6.5l3.5 3.5L13 13.5M11 5l-2 10" />
        </svg>
      );
  }
}

function DesktopDropdown({
  section,
  isOpen,
  pathname,
  search,
  onSelect,
}: {
  section: NavSection;
  isOpen: boolean;
  pathname: string;
  search: string;
  onSelect: () => void;
}) {
  const [itemPill, setItemPill] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 0,
    visible: false,
  });
  const [hoveredTo, setHoveredTo] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setHoveredTo(null);
      setItemPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    }
  }, [isOpen]);

  return (
    <div
      aria-hidden={!isOpen}
      className={[
        "absolute left-0 top-full mt-2 min-w-[260px] rounded-xl bg-white border border-gray-200/80 shadow-lg shadow-gray-900/10 p-1.5 z-[1050]",
        "origin-top transition-all duration-200 ease-out",
        isOpen
          ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
          : "opacity-0 scale-95 -translate-y-1.5 pointer-events-none",
      ].join(" ")}
    >
      <div
        className="relative flex flex-col gap-0.5"
        onMouseLeave={() => {
          setHoveredTo(null);
          setItemPill((prev) => ({ ...prev, visible: false }));
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 right-0 top-0 rounded-lg bg-green-50/85 transition-[transform,height,opacity] duration-150 ease-out"
          style={{
            transform: `translateY(${itemPill.top}px)`,
            height: `${itemPill.height}px`,
            opacity: itemPill.visible ? 1 : 0,
          }}
        />
        {section.subLinks?.map((sub) => {
          const active = sub.isActive(pathname, search);
          const highlighted = active || hoveredTo === sub.to;
          return (
            <Link
              key={sub.to}
              to={sub.to}
              tabIndex={isOpen ? 0 : -1}
              aria-current={active ? "page" : undefined}
              onClick={onSelect}
              onMouseEnter={(event) => {
                const el = event.currentTarget;
                setHoveredTo(sub.to);
                setItemPill({ top: el.offsetTop, height: el.offsetHeight, visible: true });
              }}
              onFocus={(event) => {
                const el = event.currentTarget;
                setHoveredTo(sub.to);
                setItemPill({ top: el.offsetTop, height: el.offsetHeight, visible: true });
              }}
              className="relative z-10 flex items-center gap-3 px-2.5 py-2 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/35"
            >
              <span
                className={[
                  "w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0",
                  highlighted ? "bg-green-100/90 text-green-700" : "bg-gray-100 text-gray-500",
                ].join(" ")}
              >
                <SubIcon kind={sub.icon} className="w-4 h-4 shrink-0" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span
                    className={`text-sm transition-colors ${
                      active ? "font-semibold text-green-800" : "font-medium text-gray-800"
                    }`}
                  >
                    {sub.label}
                  </span>
                  {sub.badge && (
                    <span
                      aria-hidden="true"
                      className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-green-50 text-green-700"
                    >
                      {sub.badge}
                    </span>
                  )}
                </span>
                <span className="block text-xs text-gray-400 truncate">{sub.description}</span>
              </span>
              {active && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-green-primary shrink-0" />}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { data: operations } = useSelectedSeasonData(fetchOperations);
  const todayCount = (operations ?? []).filter(
    (op) => op.date === todayStr() && op.calendarStatus !== "Выполнено"
  ).length;
  const [menuOpen, setMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [navPill, setNavPill] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });
  const navListRef = useRef<HTMLUListElement | null>(null);

  const activeSection = NAV_SECTIONS.find((section) => isSectionMatch(section, pathname));
  const showSubNav = Boolean(activeSection?.subLinks && !pathname.startsWith("/fields/"));

  useEffect(() => {
    setOpenDropdown(null);
  }, [pathname, search]);

  useEffect(() => {
    if (!openDropdown) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (navListRef.current && !navListRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenDropdown(null);
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openDropdown]);

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    setOpenDropdown(null);
    logout();
    navigate("/login");
  };

  const moveNavPill = (el: HTMLElement, isActiveTab: boolean) => {
    setNavPill({
      left: el.offsetLeft,
      width: el.offsetWidth,
      visible: !isActiveTab,
    });
  };

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-[1000]">
      <nav
        className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center gap-3 lg:gap-6"
        aria-label="Основная навигация"
      >
        {/* Логотип */}
        <NavLink
          to="/dashboard"
          onClick={() => setOpenDropdown(null)}
          className="flex items-center gap-2 shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/35"
        >
          <span className="flex items-center justify-center w-7 h-7 rounded-md bg-green-primary">
            <img src={logo} alt="" aria-hidden="true" className="w-4 h-4" />
          </span>
          <span className="text-base font-semibold text-green-primary tracking-tight">
            AgroScope
          </span>
        </NavLink>

        {/* Верхние разделы (Desktop lg+) */}
        <ul
          ref={navListRef}
          onMouseLeave={() => setNavPill((prev) => ({ ...prev, visible: false }))}
          className="hidden lg:flex items-center gap-1 relative"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-md bg-gray-100/95 transition-[transform,width,opacity] duration-200 ease-out"
            style={{
              transform: `translateX(${navPill.left}px)`,
              width: `${navPill.width}px`,
              opacity: navPill.visible ? 1 : 0,
            }}
          />
          {NAV_SECTIONS.map((section) => {
            const active = isSectionMatch(section, pathname);
            const isOpen = openDropdown === section.id;

            if (section.subLinks) {
              return (
                <li
                  key={section.id}
                  className="relative"
                  onMouseEnter={(event) => moveNavPill(event.currentTarget, active)}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="true"
                    onClick={() => setOpenDropdown(isOpen ? null : section.id)}
                    onFocus={(event) => moveNavPill(event.currentTarget.parentElement!, active)}
                    className={[
                      "relative z-10 px-3 py-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors inline-flex items-center gap-1.5",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/35",
                      active
                        ? "bg-green-primary text-white shadow-sm hover:bg-green-700"
                        : isOpen
                          ? "text-gray-900 bg-gray-100/80"
                          : "text-gray-600 hover:text-gray-900",
                    ].join(" ")}
                  >
                    <span>{section.label}</span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      } ${active ? "text-white/85" : "text-gray-400"}`}
                    >
                      <path d="M5.5 7.5 10 12l4.5-4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {section.id === "work" && todayCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
                        {todayCount > 9 ? "9+" : todayCount}
                      </span>
                    )}
                  </button>

                  <DesktopDropdown
                    section={section}
                    isOpen={isOpen}
                    pathname={pathname}
                    search={search}
                    onSelect={() => setOpenDropdown(null)}
                  />
                </li>
              );
            }

            return (
              <li
                key={section.id}
                className="relative"
                onMouseEnter={(event) => moveNavPill(event.currentTarget, active)}
              >
                <NavLink
                  to={section.to}
                  onClick={() => setOpenDropdown(null)}
                  onFocus={(event) => moveNavPill(event.currentTarget.parentElement!, active)}
                  className={() =>
                    [
                      "relative z-10 px-3 py-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors inline-flex items-center",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/35",
                      active
                        ? "bg-green-primary text-white shadow-sm hover:bg-green-700"
                        : "text-gray-600 hover:text-gray-900",
                    ].join(" ")
                  }
                >
                  {section.label}
                </NavLink>
              </li>
            );
          })}
        </ul>

        {/* Сезон, пользователь и мобильное меню */}
        <div className="ml-auto flex items-center gap-2 sm:gap-3 shrink-0">
          <SeasonSelector />

          <div className="hidden lg:flex items-center gap-3 pl-1 border-l border-gray-100">
            <span className="hidden xl:inline text-sm text-gray-700 font-medium">{user?.name}</span>
            <span className="hidden xl:inline text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
              {ROLE_LABELS[user?.role ?? "guest"] ?? "Гость"}
            </span>
            <button
              onClick={handleLogout}
              className="text-sm text-gray-400 hover:text-red-500 transition-colors"
              aria-label="Выйти из системы"
            >
              Выйти
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="lg:hidden w-10 h-10 inline-flex items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 transition-colors"
            aria-label={menuOpen ? "Закрыть меню" : "Открыть меню"}
            aria-expanded={menuOpen}
          >
            <span className="sr-only">{menuOpen ? "Закрыть меню" : "Открыть меню"}</span>
            <span className="flex flex-col gap-1.5" aria-hidden="true">
              <span
                className={`block h-0.5 w-5 rounded-full bg-current transition-transform ${
                  menuOpen ? "translate-y-2 rotate-45" : ""
                }`}
              />
              <span
                className={`block h-0.5 w-5 rounded-full bg-current transition-opacity ${
                  menuOpen ? "opacity-0" : ""
                }`}
              />
              <span
                className={`block h-0.5 w-5 rounded-full bg-current transition-transform ${
                  menuOpen ? "-translate-y-2 -rotate-45" : ""
                }`}
              />
            </span>
          </button>
        </div>
      </nav>

      {/* Контекстная подпанель подразделов только для мобильных (< lg) */}
      {showSubNav && activeSection?.subLinks && (
        <div className="lg:hidden bg-gray-50/80 border-t border-gray-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-1.5">
            <nav
              aria-label="Подразделы"
              className="grid grid-cols-2 sm:inline-flex bg-gray-200/60 p-0.5 rounded-lg gap-0.5"
            >
              {activeSection.subLinks.map((sub) => {
                const active = sub.isActive(pathname, search);
                return (
                  <Link
                    key={sub.to}
                    to={sub.to}
                    aria-current={active ? "page" : undefined}
                    className={[
                      "inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs sm:text-sm transition-all whitespace-nowrap",
                      active
                        ? "bg-white text-green-700 font-medium shadow-sm"
                        : "text-gray-600 hover:text-gray-900",
                    ].join(" ")}
                  >
                    <SubIcon kind={sub.icon} />
                    <span>{sub.label}</span>
                    {sub.badge && (
                      <span
                        aria-hidden="true"
                        className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                          active ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {sub.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Мобильное меню (drawer) */}
      <div
        className={`fixed inset-0 z-[1100] lg:hidden transition ${
          menuOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
        aria-hidden={!menuOpen}
      >
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          className={`absolute inset-0 bg-gray-950/45 transition-opacity duration-300 ${
            menuOpen ? "opacity-100" : "opacity-0"
          }`}
          aria-label="Закрыть меню"
          tabIndex={menuOpen ? 0 : -1}
        />

        <aside
          className={`relative h-full w-[82vw] max-w-xs bg-white shadow-2xl shadow-gray-950/25 transition-transform duration-300 ease-out flex flex-col overflow-y-auto ${
            menuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
          aria-label="Мобильное меню"
        >
          <div className="px-4 py-4 flex items-center justify-between gap-3 border-b border-gray-100">
            <NavLink
              to="/dashboard"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 shrink-0"
              tabIndex={menuOpen ? 0 : -1}
            >
              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-green-primary">
                <img src={logo} alt="" aria-hidden="true" className="w-4 h-4" />
              </span>
              <span className="text-base font-semibold text-green-primary tracking-tight">
                AgroScope
              </span>
            </NavLink>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 transition-colors text-2xl leading-none"
              aria-label="Закрыть меню"
              tabIndex={menuOpen ? 0 : -1}
            >
              ×
            </button>
          </div>

          <div className="px-4 py-4 flex items-center justify-between gap-3 border-b border-gray-100">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">{user?.name}</p>
              <p className="text-xs text-gray-400">{ROLE_LABELS[user?.role ?? "guest"] ?? "Гость"}</p>
            </div>
            <button
              onClick={handleLogout}
              className="text-sm font-medium text-gray-500 hover:text-red-500 transition-colors"
              tabIndex={menuOpen ? 0 : -1}
            >
              Выйти
            </button>
          </div>

          <div className="px-3 py-3 space-y-3">
            {NAV_SECTIONS.map((section) =>
              section.subLinks ? (
                <div key={section.id} className="space-y-1">
                  <p className="px-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {section.label}
                  </p>
                  <ul className="grid gap-0.5">
                    {section.subLinks.map((sub) => {
                      const active = sub.isActive(pathname, search);
                      return (
                        <li key={sub.to}>
                          <Link
                            to={sub.to}
                            onClick={() => setMenuOpen(false)}
                            tabIndex={menuOpen ? 0 : -1}
                            aria-current={active ? "page" : undefined}
                            className={[
                              "flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                              active
                                ? "bg-green-primary text-white"
                                : "text-gray-700 hover:bg-gray-100",
                            ].join(" ")}
                          >
                            <span className="inline-flex items-center gap-2">
                              <SubIcon kind={sub.icon} />
                              <span>{sub.label}</span>
                            </span>
                            {sub.badge && (
                              <span
                                aria-hidden="true"
                                className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                                  active ? "bg-white/20 text-white" : "bg-green-50 text-green-700"
                                }`}
                              >
                                {sub.badge}
                              </span>
                            )}
                            {sub.to === "/calendar" && todayCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[11px] font-bold leading-none">
                                {todayCount > 9 ? "9+" : todayCount}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <ul key={section.id} className="grid gap-0.5">
                  <li>
                    <Link
                      to={section.to}
                      onClick={() => setMenuOpen(false)}
                      tabIndex={menuOpen ? 0 : -1}
                      aria-current={isSectionMatch(section, pathname) ? "page" : undefined}
                      className={[
                        "flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                        isSectionMatch(section, pathname)
                          ? "bg-green-primary text-white"
                          : "text-gray-700 hover:bg-gray-100",
                      ].join(" ")}
                    >
                      <span>{section.label}</span>
                    </Link>
                  </li>
                </ul>
              )
            )}
          </div>
        </aside>
      </div>
    </header>
  );
}
