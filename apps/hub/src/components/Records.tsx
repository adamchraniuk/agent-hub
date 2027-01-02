import { useSay } from "language/react";
import type { ReactNode } from "react";

export interface Column<Row> {
  name: string;
  number?: boolean;
  /** On a narrow screen it goes under the main cell: "more" waits there behind a button, "brief" is always in sight, without its name. */
  narrow?: "more" | "brief";
  cell: (row: Row) => ReactNode;
}

export function Records<Row>({ label, columns, rows, keyOf, main = 0 }: { label: string; columns: Column<Row>[]; rows: Row[]; keyOf: (row: Row, i: number) => string; /** The column that takes the others under it. */ main?: number }) {
  const say = useSay();
  const [more, brief] = (["more", "brief"] as const).map((kind) => columns.filter(({ narrow }) => narrow === kind));
  const look = ({ number, narrow }: Column<Row>) => [number && "number", narrow && "minor"].filter(Boolean).join(" ") || undefined;
  return (
    <table className="records" aria-label={label}>
      <thead><tr>{columns.map((column) => <th key={column.name} scope="col" className={look(column)}>{column.name}</th>)}</tr></thead>
      <tbody>{rows.map((row, at) => (
        <tr key={keyOf(row, at)}>{columns.map((column, i) => (
          <td key={column.name} className={look(column)}>
            {column.cell(row)}
            {i === main && brief!.length > 0 && <span className="under at-once">{brief!.map((one) => <span key={one.name}>{one.cell(row)}</span>)}</span>}
            {i === main && more!.length > 0 && <details className="under"><summary>{say("Więcej", "More")}</summary>{more!.map((one) => <div key={one.name}>{one.name}: {one.cell(row)}</div>)}</details>}
          </td>
        ))}</tr>
      ))}</tbody>
    </table>
  );
}
