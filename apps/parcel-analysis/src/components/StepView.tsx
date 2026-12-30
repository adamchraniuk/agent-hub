import type { ReactNode } from "react";

export function StepView({ children, next }: { children: ReactNode; next?: ReactNode }) {
  return (
    <>
      <div className="content">{children}</div>
      {next && <footer className="next">{next}</footer>}
    </>
  );
}
