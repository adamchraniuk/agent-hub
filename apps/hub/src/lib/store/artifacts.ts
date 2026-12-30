import { generateId } from "ai";
import { type Database, json, type Queries } from "database";
import { say } from "language";
import { z } from "zod";
import type { AgentId, ArtifactKind, ArtifactRow, ArtifactVersion, ArtifactView } from "../contract";
import { NotFound } from "../respond";

const MAX_NAME = 200;
export const artifactName = z.strictObject({
  name: z.string().trim().min(1, { error: () => say("Nazwa jest pusta.", "The name is empty.") }).max(MAX_NAME, { error: () => say(`Nazwa może mieć najwyżej ${MAX_NAME} znaków.`, `A name may have at most ${MAX_NAME} characters.`) }),
});

/** What an agent has made. */
export interface Made {
  owner: string;
  agentId: AgentId;
  kind: ArtifactKind;
  /** Of an Artifact that exists, or one that the agent gave to a new one. */
  key: string;
  name: string;
  /** Null when the result stays with the agent. Then every save is a new version, because there is nothing to compare. */
  content: unknown;
  /** Missing for a result made without a message. */
  conversationId?: string;
  runId?: string;
}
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
    const versions = await this.db.all<ArtifactView["versions"][number]>(`SELECT v.version, v.created_at AS "createdAt", CASE WHEN c.id IS NOT NULL THEN json_build_object('id', c.id, 'title', c.title) END AS conversation
      FROM artifact_versions v LEFT JOIN conversations c ON c.id = v.conversation_id AND c.owner = $2 WHERE v.artifact_id = $1 ORDER BY v.version DESC`, [id, owner]);
    return { ...found, versions };
  }

  async version(id: string, version: number, owner: string): Promise<ArtifactVersion> {
    const found = await this.db.one<ArtifactVersion>(`SELECT v.version, v.created_at AS "createdAt", v.content FROM artifact_versions v JOIN artifacts a ON a.id = v.artifact_id WHERE a.id = $1 AND v.version = $2 AND a.owner = $3`, [id, version, owner]);
    if (!found) throw noVersion();
    return found;
  }

  /** Everything that an agent and a conversation need to go on from this version. */
  async whole(id: string, version: number, owner: string): Promise<FoundVersion> {
    const found = await this.db.one<FoundVersion>(`SELECT a.agent_id AS "agentId", a.kind, a.key, a.name, v.content, v.conversation_id AS "conversationId", v.run_id AS "runId" FROM artifact_versions v JOIN artifacts a ON a.id = v.artifact_id WHERE a.id = $1 AND v.version = $2 AND a.owner = $3`, [id, version, owner]);
    if (!found) throw noVersion();
    return found;
  }

  /** The person's name stays: the agent no longer changes it with the next versions. */
  async rename(id: string, name: string, owner: string): Promise<void> {
    if (!(await this.db.run("UPDATE artifacts SET name = $1, renamed = true WHERE id = $2 AND owner = $3", [name, id, owner]))) throw noArtifact();
  }

  async remove(id: string, owner: string): Promise<void> {
    if (!(await this.db.run("DELETE FROM artifacts WHERE id = $1 AND owner = $2", [id, owner]))) throw noArtifact();
  }

  /** Adds a version when the content is not the same as in the last one. `within` is the transaction of the caller. */
  save(made: Made, within?: Queries): Promise<{ id: string; name: string; version: number }> {
    const work = async (db: Queries) => {
      const now = new Date().toISOString();
      // Also holds the row, so two answers about one artifact number their versions one after another.
      const { id, name, version } = (await db.one<{ id: string; name: string; version: number }>(`INSERT INTO artifacts (id, owner, agent_id, kind, key, name, version, updated_at) VALUES ($1, $2, $3, $4, $5, $6, 0, $7)
        ON CONFLICT (owner, agent_id, kind, key) DO UPDATE SET name = CASE WHEN artifacts.renamed THEN artifacts.name ELSE EXCLUDED.name END RETURNING id, name, version`, [generateId(), made.owner, made.agentId, made.kind, made.key, made.name, now]))!;
      const content = made.content === null ? null : json(made.content);
      if (await db.one("SELECT 1 FROM artifact_versions WHERE artifact_id = $1 AND version = $2 AND content::jsonb = $3::jsonb", [id, version, content])) return { id, name, version };
      await db.run("INSERT INTO artifact_versions (artifact_id, version, content, conversation_id, run_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)", [id, version + 1, content, made.conversationId ?? null, made.runId ?? null, now]);
      await db.run("UPDATE artifacts SET version = $1, updated_at = $2 WHERE id = $3", [version + 1, now, id]);
      return { id, name, version: version + 1 };
    };
    return within ? work(within) : this.db.together(work);
  }
}
