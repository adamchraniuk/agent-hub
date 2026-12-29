"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/api";
import { OWNERS, SettingsFields, SkillForm, type SkillSettings } from "@/components/SkillFields";

export default function NewSkillPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<SkillSettings>({ enabled: true, shared: false, agents: OWNERS });
  return (
    <main className="stack">
      <p><Link href="/skills">← Skille</Link></p>
      <h1 className="heading">Nowy skill</h1>
      <SkillForm start={{ name: "", description: "", content: "" }} action="Zapisz skill" onSave={async (text) => {
        const { id } = await api<{ id: string }>("/api/skills", { method: "POST", body: { text, settings } });
        router.push(`/skills/${id}`);
      }}>
        <SettingsFields value={settings} onChange={setSettings} />
      </SkillForm>
    </main>
  );
}
