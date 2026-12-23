import { describe, expect, it } from "vitest";
import { PAGE_GAP_PX, createPageBoxes, pageAt, planTable } from "../apps/web/lib/editor/pagination";

const SHEET = 1000;
const STEP = SHEET + PAGE_GAP_PX;
const boxOf = createPageBoxes(SHEET, () => ({ top: 100, bottom: 100 }));
const rows = (count: number, height: number) => Array.from({ length: count }, () => ({ height, splittable: true }));

describe("createPageBoxes", () => {
  it("places the text area of each page below the previous sheet", () => {
    expect(boxOf(0)).toEqual({ top: 100, bottom: 900 });
    expect(boxOf(2)).toEqual({ top: 2 * STEP + 100, bottom: 2 * STEP + 900 });
  });

  it("keeps room for text when the letterhead is taller than the sheet", () => {
    const { top, bottom } = createPageBoxes(SHEET, () => ({ top: 5000, bottom: 100 }))(0);
    expect(bottom).toBeGreaterThan(top);
    expect(bottom).toBeLessThanOrEqual(SHEET);
  });
});

describe("pageAt", () => {
  it("counts the space between two sheets as the next page", () => {
    expect(pageAt(900, boxOf)).toBe(0);
    expect(pageAt(950, boxOf)).toBe(1);
    expect(pageAt(STEP + 100, boxOf)).toBe(1);
  });
});

describe("planTable", () => {
  it("leaves a table that fits alone", () => {
    expect(planTable(100, rows(4, 200), boxOf)).toEqual({ breaks: [], crossed: [] });
  });

  it("moves the first row that does not fit to the top of the next page", () => {
    // 700'den başlayan iki satır 900'de biter; üçüncü satır sonraki sayfanın başına iner.
    expect(planTable(700, rows(3, 100), boxOf)).toEqual({ breaks: [{ row: 2, height: STEP + 100 - 900 }], crossed: [0] });
  });

  it("splits a long table on every page", () => {
    const plan = planTable(100, rows(20, 100), boxOf);
    expect(plan.breaks.map((item) => item.row)).toEqual([8, 16]);
    expect(plan.crossed).toEqual([0, 1]);
  });

  it("does not add a break when the whole table starts on the next page", () => {
    expect(planTable(850, rows(2, 100), boxOf)).toEqual({ breaks: [], crossed: [] });
  });

  it("keeps rows joined by a merged cell together", () => {
    const joined = [{ height: 100, splittable: true }, { height: 100, splittable: true }, { height: 100, splittable: false }];
    expect(planTable(700, joined, boxOf).breaks).toEqual([{ row: 1, height: STEP + 100 - 800 }]);
  });

  it("lets a row taller than a page run over the gap", () => {
    expect(planTable(100, rows(1, 1500), boxOf)).toEqual({ breaks: [], crossed: [0] });
  });
});
