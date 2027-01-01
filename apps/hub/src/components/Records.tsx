import { useSay } from "language/react";
import type { ReactNode } from "react";

export interface Column<Row> {
  name: string;
  number?: boolean;
  /** On a narrow screen it waits under the first cell, with its name. */
  minor?: boolean;
  cell: (row: Row) => ReactNode;
}

export function Records<Row>({ label, columns, rows, keyOf }: { label: string; columns: Column<Row>[]; rows: Row[]; keyOf: (row: Row) => string }) {
  const say = useSay();
  const minor = columns.filter((column) => column.minor);
  const look = ({ number, minor }: Column<Row>) => [number && "number", minor && "minor"].filter(Boolean).join(" ") || undefined;
  return (
    <table className="records" aria-label={label}>
      <thead><tr>{columns.map((column) => <th key={column.name} scope="col" className={look(column)}>{column.name}</th>)}</tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={keyOf(row)}>{columns.map((column, i) => (
          <td key={column.name} className={look(column)}>
            {column.cell(row)}
            {i === 0 && minor.length > 0 && <details className="under"><summary>{say("Więcej", "More")}</summary>{minor.map((one) => <div key={one.name}>{one.name}: {one.cell(row)}</div>)}</details>}
          </td>
        ))}</tr>
      ))}</tbody>
    </table>
  );
}
