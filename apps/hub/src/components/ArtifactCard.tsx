import type { ArtifactKind, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PlotLine } from "./PlotLine";
import { TextCard } from "./TextCard";

const CARDS: { [K in ArtifactKind]: (content: HubData[K], onOpen: () => void) => React.ReactNode } = {
  pcBuilds: (content) => <PcCard data={content} active={false} onChoose={() => {}} />,
  text: (content) => <TextCard data={content} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: (content, onOpen) => <PlotLine data={content} onOpen={onOpen} />,
};

export const ArtifactCard = ({ kind, content, onOpen }: { kind: ArtifactKind; content: unknown; onOpen: () => void }) => CARDS[kind](content as never, onOpen);
