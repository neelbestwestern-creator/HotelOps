import { expect, it } from "vitest";
import { rateCalendar } from "./rateCalendar";

it("keeps missing dates and negotiated rates null and separates room types/currencies", () => {
  const rows = [
    {
      business_date: "2026-11-01",
      dimension: "King",
      payload: { currency: "USD", current_bar: "100", comparable_rate: "110" },
    },
    {
      business_date: "2026-11-03",
      dimension: "King",
      payload: {
        currency: "USD",
        current_bar: "105",
        group_rate: "0",
        corporate_rate: "98",
      },
    },
    {
      business_date: "2026-11-02",
      dimension: "Queen",
      payload: { currency: "USD", current_bar: "999" },
    },
    {
      business_date: "2026-11-02",
      dimension: "King",
      payload: { currency: "CAD", current_bar: "999" },
    },
  ];
  expect(rateCalendar(rows, "2026-11-01", "2026-11-03", "King", "USD")).toEqual(
    [
      {
        date: "2026-11-01",
        bar: 100,
        comparable: 110,
        group: null,
        corporate: null,
      },
      {
        date: "2026-11-02",
        bar: null,
        comparable: null,
        group: null,
        corporate: null,
      },
      {
        date: "2026-11-03",
        bar: 105,
        comparable: null,
        group: 0,
        corporate: 98,
      },
    ],
  );
});
