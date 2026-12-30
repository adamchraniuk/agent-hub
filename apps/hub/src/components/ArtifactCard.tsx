import type { ArtifactKind, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PlotFrame } from "./PlotFrame";
import { TextCard } from "./TextCard";

const CARDS: { [K in ArtifactKind]: (content: HubData[K], parcelAgent: string) => React.ReactNode } = {
  pcBuilds: (content) => <PcCard data={content} active={false} onChoose={() => {}} />,
  text: (content) => <TextCard data={content} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: ({ parcelId }, parcelAgent) => <PlotFrame agent={parcelAgent} id={parcelId} />,
};

/** A saved version, drawn as in the chat. */
export const ArtifactCard = ({ kind, content, parcelAgent }: { kind: ArtifactKind; content: unknown; parcelAgent: string }) => CARDS[kind](content as never, parcelAgent);
