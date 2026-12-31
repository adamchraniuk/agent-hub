import type { ArtifactKind, ArtifactVersion, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PcCompare } from "./PcCompare";
import { PlotLine } from "./PlotLine";
import { TextCompare } from "./TextCompare";

const CARDS: { [K in ArtifactKind]: (content: HubData[K], onOpen: () => void, before: ArtifactVersion["before"]) => React.ReactNode } = {
  pcBuilds: (content) => (content.cards?.length ? <PcCompare data={content} /> : <PcCard data={content} />),
  text: (content, _, before) => <TextCompare data={content} before={before} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: (content, onOpen) => <PlotLine data={content} onOpen={onOpen} />,
};

export const ArtifactCard = ({ kind, version: { content, before }, onOpen }: { kind: ArtifactKind; version: ArtifactVersion; onOpen: () => void }) => CARDS[kind](content as never, onOpen, before);
