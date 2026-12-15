import { eachDayOfInterval, format, parseISO } from "date-fns";

export type RateRecord = {
  business_date: string;
  dimension: string;
  payload: unknown;
};
export function rateCalendar(
  rows: RateRecord[],
  start: string,
  end: string,
  room: string,
  currency: string,
) {
  const observations = new Map(
    rows
      .filter(
        (row) =>
          row.dimension === room &&
          (row.payload as Record<string, unknown>).currency === currency,
      )
      .map((row) => [
        row.business_date,
        row.payload as Record<string, unknown>,
      ]),
  );
  const amount = (value: unknown) =>
    value == null || value === "" || !Number.isFinite(Number(value))
      ? null
      : Number(value);
  return eachDayOfInterval({ start: parseISO(start), end: parseISO(end) }).map(
    (day) => {
      const date = format(day, "yyyy-MM-dd");
      const row = observations.get(date);
      return {
        date,
        bar: amount(row?.current_bar),
        comparable: amount(row?.comparable_rate),
        group: amount(row?.group_rate),
        corporate: amount(row?.corporate_rate),
      };
    },
  );
}
