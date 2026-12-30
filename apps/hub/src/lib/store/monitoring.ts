import type { Database } from "database";
import type { AgentHealth, HubHistory, HubLoad } from "../contract";

/** Times count only for work that came to its end. A task that was stopped or lost its worker has no time of work of its own. */
const WORKED = "status IN ('ok', 'error', 'waiting') AND (record ->> 'ms')::float8 > 0";
const MS = "(record ->> 'ms')::float8";
const WAIT = `GREATEST(EXTRACT(EPOCH FROM (record ->> 'endedAt')::timestamptz - started_at)::float8 * 1000 - ${MS}, 0)`;
const middle = (value: string, when: string) => `percentile_cont(0.5) WITHIN GROUP (ORDER BY ${value}) FILTER (WHERE ${when})`;

/** Numbers about the work of everybody, for admins. Never what anybody wrote. */
export class MonitoringStore {
  constructor(private readonly db: Database) {}

  atWork(): Promise<HubLoad["tasks"]> {
    return this.db.all(`SELECT agent_id AS "agentId", status, COUNT(*) AS count, MIN(started_at) AS oldest FROM runs WHERE status IN ('queued', 'running', 'waiting') GROUP BY agent_id, status ORDER BY agent_id, status`);
  }

  /** The last days, today included, as the calendar of the given time zone counts them. */
  history(days: number, zone: string): Promise<HubHistory> {
    return this.db.together(async (db) => {
      const { from } = (await db.one<{ from: string }>(`SELECT (date_trunc('day', now() AT TIME ZONE $2) - ($1::int - 1) * interval '1 day') AT TIME ZONE $2 AS "from"`, [days, zone]))!;
      const DAY = "to_char(started_at AT TIME ZONE $2, 'YYYY-MM-DD')";
      return {
        from,
        agents: await db.all<AgentHealth>(`SELECT agent_id AS "agentId", COUNT(*) AS tasks,
            COUNT(*) FILTER (WHERE status = 'error') AS failed, COUNT(*) FILTER (WHERE status = 'aborted') AS stopped, COUNT(*) FILTER (WHERE status = 'interrupted') AS interrupted,
            ${middle(MS, WORKED)} AS "typicalMs", MAX(${MS}) FILTER (WHERE ${WORKED}) AS "worstMs",
            ${middle(WAIT, `${WORKED} AND record ? 'endedAt'`)} AS "typicalWaitMs", MAX(${WAIT}) FILTER (WHERE ${WORKED} AND record ? 'endedAt') AS "worstWaitMs"
          FROM runs WHERE started_at >= $1 AND status NOT IN ('queued', 'running') GROUP BY agent_id ORDER BY tasks DESC, agent_id`, [from]),
        choices: await db.all<HubHistory["choices"][number]>(`SELECT record -> 'route' ->> 'by' AS by, COUNT(*) AS count FROM runs
          WHERE started_at >= $1 AND record -> 'route' ->> 'by' IS NOT NULL AND record -> 'decides' IS NULL GROUP BY 1 ORDER BY count DESC, by`, [from]),
        days: await db.all<HubHistory["days"][number]>(`SELECT ${DAY} AS day, COUNT(*) AS tasks, COUNT(*) FILTER (WHERE status IN ('error', 'interrupted')) AS failed FROM runs WHERE started_at >= $1 GROUP BY 1 ORDER BY 1 DESC`, [from, zone]),
        usage: await db.all<HubHistory["usage"][number]>(`SELECT ${DAY} AS day, agent_id AS "agentId", used ->> 'model' AS model, SUM((used ->> 'input')::float8) AS input, SUM((used ->> 'output')::float8) AS output
          FROM runs CROSS JOIN LATERAL jsonb_array_elements(record -> 'usage') AS used WHERE started_at >= $1 GROUP BY 1, 2, 3 ORDER BY 1 DESC, 2, 3`, [from, zone]),
      };
    }, { readOnly: true });
  }
}
