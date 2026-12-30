import type { ArtifactKind, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PcCompare } from "./PcCompare";
import { PlotLine } from "./PlotLine";
import { TextCard } from "./TextCard";

const CARDS: { [K in ArtifactKind]: (content: HubData[K], onOpen: () => void) => React.ReactNode } = {
  pcBuilds: (content) => (content.cards?.length ? <PcCompare data={content} /> : <PcCard data={content} />),
  text: (content) => <TextCard data={content} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: (content, onOpen) => <PlotLine data={content} onOpen={onOpen} />,
};

export const ArtifactCard = ({ kind, content, onOpen }: { kind: ArtifactKind; content: unknown; onOpen: () => void }) => CARDS[kind](content as never, onOpen);
