import { say } from "language";
import type { ArtifactKind, ArtifactVersion, HubData } from "@/lib/contract";
import { CompanyMessageCard } from "./CompanyMessageCard";
import { MonthReportCard } from "./MonthReportCard";
import { PcCard } from "./PcCard";
import { PcWindow } from "./PcWindow";
import { PlotLine } from "./PlotLine";
import { TextCompare } from "./TextCompare";

/** Goes on from this version in its conversation, with a message or with a button of the card. */
type GoOn = (words: string, act?: Record<string, unknown>) => Promise<boolean>;
interface Ways { onOpen: () => void; onGoOn: GoOn; busy: boolean }

const CARDS: { [K in ArtifactKind]: (content: HubData[K], ways: Ways, version: ArtifactVersion) => React.ReactNode } = {
  pcBuilds: (content, _, { version }) => (content.cards?.length ? <PcWindow id="saved" data={content} instead={<p>{say(`Żeby wziąć ten zestaw, kliknij „Kontynuuj od v${version}” i wybierz go w rozmowie.`, `To take this build, press “Continue from v${version}” and choose it in the chat.`)}</p>} /> : <PcCard data={content} />),
  text: (content, { onGoOn, busy }, { version, before }) => <TextCompare key={version} data={content} before={before} onAsk={onGoOn} onSave={onGoOn} busy={busy} />,
  monthReport: (content) => <MonthReportCard data={content} />,
  companyMessage: (content) => <CompanyMessageCard data={content} />,
  parcel: (content, { onOpen }) => <PlotLine data={content} onOpen={onOpen} />,
};

export const ArtifactCard = ({ kind, version, ...ways }: Ways & { kind: ArtifactKind; version: ArtifactVersion }) => CARDS[kind](version.content as never, ways, version);
