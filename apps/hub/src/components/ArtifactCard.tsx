import type { ArtifactKind, PcBuildsData, TextData } from "@/lib/contract";
import { PcCard } from "./PcCard";
import { TextCard } from "./TextCard";

const CARDS: Record<ArtifactKind, (content: unknown) => React.ReactNode> = {
  pcBuilds: (content) => <PcCard data={content as PcBuildsData} active={false} onChoose={() => {}} />,
  text: (content) => <TextCard data={content as TextData} />,
};

/** A saved version, drawn as in the chat. */
export const ArtifactCard = ({ kind, content }: { kind: ArtifactKind; content: unknown }) => CARDS[kind](content);
