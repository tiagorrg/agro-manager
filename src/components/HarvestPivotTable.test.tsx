import { render, screen } from "@testing-library/react";
import HarvestPivotTable, { totals, drillFilters } from "./HarvestPivotTable";

const rows = [
  { fieldId: "a", fieldName: "Поле А", cropId: "w", cropName: "Пшеница", grossHarvest: 10, harvestedArea: 2, yield: 50 },
  { fieldId: "b", fieldName: "Поле Б", cropId: "w", cropName: "Пшеница", grossHarvest: 20, harvestedArea: 8, yield: 25 },
];

test("changing row/column orientation preserves weighted totals", () => {
  const { rerender } = render(
    <HarvestPivotTable rows={rows} rowDimension="field" columnDimension="crop" onDrill={() => {}} />
  );
  const firstTotal = screen.getByTestId("pivot-total");
  expect(firstTotal.textContent).toContain("30 ц/га");
  expect(firstTotal.textContent).toContain("30 т · 10 га");
  expect(firstTotal.getAttribute("title")).toBe("30 т · 10 га · 30 ц/га");

  rerender(<HarvestPivotTable rows={rows} rowDimension="crop" columnDimension="field" onDrill={() => {}} />);
  const secondTotal = screen.getByTestId("pivot-total");
  expect(secondTotal.textContent).toContain("30 ц/га");
  expect(secondTotal.getAttribute("title")).toBe("30 т · 10 га · 30 ц/га");
});

test("missing facts differ from recorded zero", () => {
  const { rerender } = render(
    <HarvestPivotTable rows={[]} rowDimension="field" columnDimension="" onDrill={() => {}} />
  );
  expect(screen.getByText("Нет данных в выбранном срезе")).toBeTruthy();

  rerender(
    <HarvestPivotTable
      rows={[{ ...rows[0], grossHarvest: 0, yield: 0 }]}
      rowDimension="field"
      columnDimension=""
      onDrill={() => {}}
    />
  );
  const total = screen.getByTestId("pivot-total");
  expect(total.textContent).toContain("0 ц/га");
  expect(total.textContent).toContain("0 т · 2 га");
  expect(totals([]).yield).toBeNull();
});

test("pivot holes are not synthetic zero facts and weighted column totals do not average yields", () => {
  render(
    <HarvestPivotTable
      rows={[...rows, { fieldId: "a", fieldName: "Поле А", cropId: "r", cropName: "Рожь", grossHarvest: 0, harvestedArea: 3, yield: 0 }]}
      rowDimension="field"
      columnDimension="crop"
      onDrill={() => {}}
    />
  );
  expect(screen.getAllByText("—")).toHaveLength(1);
  const total = screen.getByTestId("pivot-total");
  expect(total.textContent).toContain("23,08 ц/га");
  expect(total.textContent).toContain("30 т · 13 га");
  expect(total.getAttribute("title")).toBe("30 т · 13 га · 23,0769 ц/га");
});

test("natural sorting orders Field №2 before Field №10", () => {
  render(
    <HarvestPivotTable
      rows={[
        { fieldId: "f10", fieldName: "Поле №10", cropId: "w", cropName: "Пшеница", grossHarvest: 10, harvestedArea: 2, yield: 50 },
        { fieldId: "f2", fieldName: "Поле №2", cropId: "w", cropName: "Пшеница", grossHarvest: 20, harvestedArea: 4, yield: 50 },
        { fieldId: "f1", fieldName: "Поле №1", cropId: "w", cropName: "Пшеница", grossHarvest: 30, harvestedArea: 6, yield: 50 },
      ]}
      rowDimension="field"
      columnDimension=""
      onDrill={() => {}}
    />
  );
  const rowHeaders = Array.from(document.querySelectorAll("tbody th")).map((el) => el.textContent);
  expect(rowHeaders).toEqual(["Поле №1", "Поле №2", "Поле №10"]);
});

test("single-axis and farm-summary modes do not duplicate totals", () => {
  const { rerender } = render(
    <HarvestPivotTable rows={rows} rowDimension="field" columnDimension="" onDrill={() => {}} />
  );
  expect(screen.queryByRole("columnheader", { name: "Итого" })).toBeNull();
  expect(screen.getAllByTestId("pivot-total")).toHaveLength(1);

  rerender(<HarvestPivotTable rows={rows} rowDimension="" columnDimension="crop" onDrill={() => {}} />);
  expect(document.querySelector("tfoot")).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Итого" })).toBeTruthy();
  expect(screen.getAllByTestId("pivot-total")).toHaveLength(1);

  rerender(<HarvestPivotTable rows={rows} rowDimension="" columnDimension="" onDrill={() => {}} />);
  expect(document.querySelector("tfoot")).toBeNull();
  expect(screen.queryByRole("columnheader", { name: "Итого" })).toBeNull();
  expect(screen.getAllByTestId("pivot-total")).toHaveLength(1);
});

test("day plus month drilldown stays one day in either axis orientation", () => {
  const dated = [{ ...rows[0], date: "2024-02-12", month: "2024-02" }];
  expect(drillFilters(dated, ["date", "month"])).toEqual({ dateFrom: "2024-02-12", dateTo: "2024-02-12" });
  expect(drillFilters(dated, ["month", "date"])).toEqual({ dateFrom: "2024-02-12", dateTo: "2024-02-12" });
  expect(drillFilters(dated, ["month"])).toEqual({ dateFrom: "2024-02-01", dateTo: "2024-02-29" });
});
