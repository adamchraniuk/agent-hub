import { type IconName, ICONS } from "./icons";

export const Icon = ({ name }: { name: IconName }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
