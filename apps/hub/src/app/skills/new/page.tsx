"use client";

import "../../admin.css";
import { useSay } from "language/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/api";
import { OWNERS, SettingsFields, SkillForm, type SkillSettings, useRefusing } from "@/components/SkillFields";

export default function NewSkillPage() {
  const say = useSay();
  const router = useRouter();
  const refusing = useRefusing();
  const [chosen, setSettings] = useState<SkillSettings | null>(null);
  const settings = chosen ?? { enabled: true, shared: false, agents: OWNERS.filter((id) => !refusing.includes(id)) };
  return (
    <main className="stack report slim">
      <p><Link className="tap" href="/skills">{say("← Skille", "← Skills")}</Link></p>
      <h1>{say("Nowy skill", "New skill")}</h1>
      <SkillForm start={{ name: "", description: "", content: "" }} action={say("Zapisz skill", "Save the skill")} onSave={async (text) => {
        const { id } = await api<{ id: string }>("/api/skills", { method: "POST", body: { text, settings } });
        router.push(`/skills/${id}`);
      }}>
        <SettingsFields refusing={refusing} value={settings} onChange={setSettings} />
      </SkillForm>
    </main>
  );
}
