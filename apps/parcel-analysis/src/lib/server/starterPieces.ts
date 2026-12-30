import { STARTER_PIECES } from "../garden/pieces/sets/rows";

const rows = STARTER_PIECES.map((p, position) => ({
  position, id: p.id, piece_set: p.set, name_pl: p.name.pl, name_en: p.name.en, style: p.style, materials: p.materials,
  width: p.width, depth: p.depth, height: p.height, round: p.round ?? false, build: p.build, settings: p.settings, description: p.description, traits: p.traits,
}));

/** The rows may change until the first release that has them. After it this text must stay the same, and a correction is a migration of its own. */
export const FIRST_PIECES = `
CREATE TABLE pieces (
  position INTEGER NOT NULL, id TEXT PRIMARY KEY, piece_set TEXT NOT NULL, name_pl TEXT NOT NULL, name_en TEXT NOT NULL, style TEXT NOT NULL, materials JSONB NOT NULL,
  width DOUBLE PRECISION NOT NULL CHECK (width > 0), depth DOUBLE PRECISION NOT NULL CHECK (depth > 0), height DOUBLE PRECISION NOT NULL CHECK (height > 0),
  round BOOLEAN NOT NULL, build TEXT NOT NULL, settings JSONB NOT NULL, description TEXT NOT NULL, traits JSONB NOT NULL DEFAULT '{}'
);
INSERT INTO pieces SELECT * FROM jsonb_populate_recordset(NULL::pieces, '${JSON.stringify(rows).replaceAll("'", "''")}'::jsonb);
`;
