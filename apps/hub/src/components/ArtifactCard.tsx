import { say } from "language";
import type { ArtifactKind, ArtifactVersion, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PcWindow } from "./PcWindow";
import { PlotLine } from "./PlotLine";
import { TextCompare } from "./TextCompare";

const CARDS: { [K in ArtifactKind]: (content: HubData[K], onOpen: () => void, { before, version }: ArtifactVersion) => React.ReactNode } = {
  pcBuilds: (content, _, { version }) => (content.cards?.length ? <PcWindow id="saved" data={content} instead={<p>{say(`Żeby wziąć ten budżet, kliknij „Kontynuuj od v${version}” i przesuń suwak w rozmowie.`, `To take this budget, press “Continue from v${version}” and move the slider in the chat.`)}</p>} /> : <PcCard data={content} />),
  text: (content, _, { before }) => <TextCompare data={content} before={before} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: (content, onOpen) => <PlotLine data={content} onOpen={onOpen} />,
};

export const ArtifactCard = ({ kind, version, onOpen }: { kind: ArtifactKind; version: ArtifactVersion; onOpen: () => void }) => CARDS[kind](version.content as never, onOpen, version);
