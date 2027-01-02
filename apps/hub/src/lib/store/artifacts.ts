import { generateId } from "ai";
import { type Database, json, type Queries } from "database";
import { say } from "language";
import { z } from "zod";
import { type TrailArtifact, type AgentId, type ArtifactCompared, type ArtifactKind, type ArtifactRow, type ArtifactSaved, type ArtifactVersion, type ArtifactView, linkTo } from "../contract";
import { NotFound } from "../respond";

const MAX_NAME = 200;
export const artifactName = z.strictObject({
  name: z.string().trim().min(1, { error: () => say("Nazwa jest pusta.", "The name is empty.") }).max(MAX_NAME, { error: () => say(`Nazwa może mieć najwyżej ${MAX_NAME} znaków.`, `A name may have at most ${MAX_NAME} characters.`) }),
});

export interface Made {
  owner: string;
  agentId: AgentId;
  kind: ArtifactKind;
  /** Of an Artifact that exists, or one that the agent gave to a new one. */
  key: string;
  name: string;
  /** Not kept when the result stays with the agent. Then every save is a new version, because there is nothing to compare. */
  content: unknown;
  /** Missing for a result made without a message. */
  conversationId?: string;
  runId?: string;
}
/** Where the versions of two histories are after they became one. */
export type Joined = { from: { id: string; version: number }; to: { id: string; version: number } }[];
export interface FoundVersion extends Pick<Made, "agentId" | "kind" | "key" | "name" | "content"> {
  conversationId: string | null;
  runId: string | null;
}

const ROW = `SELECT id, agent_id AS "agentId", kind, name, version, updated_at AS "updatedAt" FROM artifacts`;
const noArtifact = () => new NotFound(say("Nie ma takiego artefaktu.", "There is no such artifact."));
const noVersion = () => new NotFound(say("Nie ma takiej wersji.", "There is no such version."));

/** The lasting results of the agents. Somebody else's looks like one that does not exist, for an admin too. A saved version never changes. */
export class ArtifactStore {
  constructor(private readonly db: Database) {}

  list(owner: string): Promise<ArtifactRow[]> {
    return this.db.all(`${ROW} WHERE owner = $1 ORDER BY updated_at DESC, id`, [owner]);
  }

  async get(id: string, owner: string): Promise<ArtifactView> {
    const found = await this.db.one<ArtifactRow>(`${ROW} WHERE id = $1 AND owner = $2`, [id, owner]);
    if (!found) throw noArtifact();
    const versions = await this.db.all<ArtifactView["versions"][number]>(`SELECT v.version, v.created_at AS "createdAt", CASE WHEN c.id IS NOT NULL THEN json_build_object('id', c.id, 'title', c.title) WHEN v.conversation_id IS NOT NULL THEN to_json('deleted'::text) END AS conversation
      FROM artifact_versions v LEFT JOIN conversations c ON c.id = v.conversation_id AND c.owner = $2 WHERE v.artifact_id = $1 ORDER BY v.version DESC`, [id, owner]);
    return { ...found, versions };
  }

  async version(id: string, version: number, owner: string): Promise<ArtifactVersion> {
    const found = await this.db.one<ArtifactVersion & Pick<Made, "kind" | "key">>(`SELECT v.version, v.created_at AS "createdAt", v.content, a.kind, a.key FROM artifact_versions v JOIN artifacts a ON a.id = v.artifact_id WHERE a.id = $1 AND v.version = $2 AND a.owner = $3`, [id, version, owner]);
    if (!found) throw noVersion();
    const { kind, key, content, ...rest } = found;
    return { ...rest, content: content ?? linkTo[kind]?.(key) };
  }

  /** The reports and messages of a person in which these Invoices are. */
  async withInvoices(ids: string[], owner: string): Promise<TrailArtifact[]> {
    const found = await this.db.all<TrailArtifact>(`WITH found AS (
        SELECT a.id, a.kind, a.version AS last, v.version, v.created_at, v.content FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id
        WHERE a.owner = $1 AND a.agent_id = 'invoices' AND CASE a.kind
          WHEN 'monthReport' THEN EXISTS (SELECT 1 FROM json_array_elements(v.content -> 'invoices') AS one WHERE one ->> 'id' = ANY ($2))
          WHEN 'companyMessage' THEN EXISTS (SELECT 1 FROM json_array_elements(v.content -> 'about') AS one WHERE one ->> 'invoice' = ANY ($2)) END)
      SELECT DISTINCT ON (id) id, kind, last, version, created_at AS "createdAt", content,
        ARRAY(SELECT other.version FROM found AS other WHERE other.id = found.id AND other.version <> found.version ORDER BY other.version DESC) AS others
      FROM found ORDER BY id, version DESC`, [owner, ids]);
    return found.map((one) => (one.kind === "monthReport" ? { ...one, content: { ...one.content, invoices: one.content.invoices.filter(({ id }) => ids.includes(id)) } } : one));
  }

  /** Everything that an agent and a conversation need to go on from this version. */
  async whole(id: string, version: number, owner: string): Promise<FoundVersion> {
    const found = await this.db.one<FoundVersion>(`SELECT a.agent_id AS "agentId", a.kind, a.key, a.name, v.content, v.conversation_id AS "conversationId", v.run_id AS "runId" FROM artifact_versions v JOIN artifacts a ON a.id = v.artifact_id WHERE a.id = $1 AND v.version = $2 AND a.owner = $3`, [id, version, owner]);
    if (!found) throw noVersion();
    return { ...found, content: found.content ?? linkTo[found.kind]?.(found.key) };
  }

  /** The person's name stays: the agent no longer changes it with the next versions. */
  async rename(id: string, name: string, owner: string): Promise<void> {
    if (!(await this.db.run("UPDATE artifacts SET name = $1, renamed = true WHERE id = $2 AND owner = $3", [name, id, owner]))) throw noArtifact();
  }

  async remove(id: string, owner: string): Promise<void> {
    if (!(await this.db.run("DELETE FROM artifacts WHERE id = $1 AND owner = $2", [id, owner]))) throw noArtifact();
  }

  /** By the content, in the same way as `save` finds that nothing has changed. */
  async compare({ owner, agentId, kind, key, content }: Made): Promise<ArtifactCompared> {
    const found = await this.db.one<ArtifactCompared>(`SELECT a.version, COALESCE(v.content::jsonb = $5::jsonb, false) AS same FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id AND v.version = a.version
      WHERE a.owner = $1 AND a.agent_id = $2 AND a.kind = $3 AND a.key = $4`, [owner, agentId, kind, key, json(content)]);
    return found ?? { version: null, same: false };
  }

  /** Adds a version when the content is not the same as in the last one. `within` is the transaction of the caller. */
  save(made: Made, within?: Queries): Promise<ArtifactSaved> {
    const work = async (db: Queries) => {
      const now = new Date().toISOString();
      // Also holds the row, so two answers about one artifact number their versions one after another.
      const { id, name, version } = (await db.one<{ id: string; name: string; version: number }>(`INSERT INTO artifacts (id, owner, agent_id, kind, key, name, version, updated_at) VALUES ($1, $2, $3, $4, $5, $6, 0, $7)
        ON CONFLICT (owner, agent_id, kind, key) DO UPDATE SET name = CASE WHEN artifacts.renamed THEN artifacts.name ELSE EXCLUDED.name END RETURNING id, name, version`, [generateId(), made.owner, made.agentId, made.kind, made.key, made.name, now]))!;
      const content = linkTo[made.kind] ? null : json(made.content);
      if (await db.one("SELECT 1 FROM artifact_versions WHERE artifact_id = $1 AND version = $2 AND content::jsonb = $3::jsonb", [id, version, content])) return { id, name, version, added: false };
      await db.run("INSERT INTO artifact_versions (artifact_id, version, content, conversation_id, run_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)", [id, version + 1, content, made.conversationId ?? null, made.runId ?? null, now]);
      await db.run("UPDATE artifacts SET version = $1, updated_at = $2 WHERE id = $3", [version + 1, now, id]);
      return { id, name, version: version + 1, added: true };
    };
    return within ? work(within) : this.db.together(work);
  }

  /**
   * Gives an account the Artifacts of its guests. When both have one under the same key, their versions become one history in the order of time.
   * The guest's address stays, because it may be open on the screen while the person signs in. Gives the histories that it joined, one after another: a version may be in several of them.
   */
  async adopt(id: string, guests: string[], db: Queries): Promise<Joined[]> {
    type Held = { id: string; name: string; renamed: boolean; updatedAt: string };
    const held = `SELECT id, name, renamed, updated_at AS "updatedAt"`;
    const joined: Joined[] = [];
    for (const theirs of await db.all<Held & Pick<Made, "agentId" | "kind" | "key">>(`${held}, agent_id AS "agentId", kind, key FROM artifacts WHERE owner = ANY($1) ORDER BY updated_at, id FOR UPDATE`, [guests])) {
      const mine = await db.one<Held>(`${held} FROM artifacts WHERE owner = $1 AND agent_id = $2 AND kind = $3 AND key = $4 FOR UPDATE`, [id, theirs.agentId, theirs.kind, theirs.key]);
      if (mine) {
        // The numbers are negative for a moment, so that no two versions have the same one.
        const versions = await db.all<{ id: string; version: number; next: number }>(`WITH line AS (SELECT artifact_id, version, row_number() OVER (ORDER BY created_at, artifact_id, version) AS next FROM artifact_versions WHERE artifact_id IN ($1, $2))
          UPDATE artifact_versions v SET artifact_id = $1, version = -line.next FROM line WHERE v.artifact_id = line.artifact_id AND v.version = line.version RETURNING line.artifact_id AS id, line.version, line.next`, [theirs.id, mine.id]);
        await db.run("UPDATE artifact_versions SET version = -version WHERE artifact_id = $1", [theirs.id]);
        await db.run("DELETE FROM artifacts WHERE id = $1", [mine.id]);
        const { name } = [mine, theirs].find((a) => a.renamed) ?? (mine.updatedAt > theirs.updatedAt ? mine : theirs);
        await db.run("UPDATE artifacts SET name = $1, renamed = $2, version = $3, updated_at = GREATEST(updated_at, $4) WHERE id = $5", [name, mine.renamed || theirs.renamed, versions.length, mine.updatedAt, theirs.id]);
        joined.push(versions.map(({ next, ...from }) => ({ from, to: { id: theirs.id, version: next } })));
      }
      await db.run("UPDATE artifacts SET owner = $1 WHERE id = $2", [id, theirs.id]);
    }
    return joined;
  }
}
