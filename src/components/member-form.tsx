"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/client-api";
import { LANGUAGES } from "@/lib/languages";
import { isTtsLanguage, resolveSpeaker, VOICES_BY_LANG, voiceLabel } from "@/lib/sarvam/voices";
import type { FamilyMemberRow, FamilyRow } from "@/lib/supabase/database.types";

const TIME_ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Qatar",
  "Asia/Kuwait",
  "Asia/Muscat",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Vancouver",
  "Australia/Sydney",
  "Australia/Perth",
  "Pacific/Auckland",
];

export function MemberForm({
  member,
  families = [],
  onSaved,
}: {
  member?: FamilyMemberRow;
  families?: FamilyRow[];
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState(member?.preferred_lang ?? "hi-IN");
  const id = member?.id ?? "new";
  const timeZones =
    member && !TIME_ZONES.includes(member.timezone) ? [member.timezone, ...TIME_ZONES] : TIME_ZONES;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "");
    const voice = text("sarvam_voice_speaker");
    const payload = {
      display_name: text("display_name"),
      relation_label: text("relation_label"),
      preferred_lang: language,
      timezone: text("timezone"),
      phone_e164: text("phone_e164"),
      email: text("email"),
      address: text("address"),
      quiet_hours_start: text("quiet_hours_start"),
      quiet_hours_end: text("quiet_hours_end"),
      cadence_days: Number(text("cadence_days")),
      keyterms: text("keyterms")
        .split(",")
        .map((term) => term.trim())
        .filter(Boolean),
      ...(voice ? { sarvam_voice_speaker: voice } : {}),
      ...(data.get("family_id") ? { family_id: text("family_id") } : {}),
    };

    setBusy(true);
    try {
      await api(member ? `/api/family/${member.id}` : "/api/family", {
        method: member ? "PATCH" : "POST",
        json: payload,
      });
      toast.success(member ? "Saved." : `${payload.display_name} added.`);
      if (!member) form.reset();
      router.refresh();
      onSaved?.();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <div>
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          name="display_name"
          required
          maxLength={80}
          defaultValue={member?.display_name}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-relation`}>Relation</Label>
        <Input
          id={`${id}-relation`}
          name="relation_label"
          required
          maxLength={40}
          placeholder="Mum, Thatha, Cousin…"
          defaultValue={member?.relation_label}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-lang`}>Preferred language</Label>
        <Select
          id={`${id}-lang`}
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
        >
          {LANGUAGES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label} · {option.native}
              {option.voice ? "" : " (text only)"}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-voice`}>Voice for their letters</Label>
        {isTtsLanguage(language) ? (
          <Select
            key={language}
            id={`${id}-voice`}
            name="sarvam_voice_speaker"
            defaultValue={resolveSpeaker(language, member?.sarvam_voice_speaker)}
          >
            {VOICES_BY_LANG[language].map((voice) => (
              <option key={voice} value={voice}>
                {voiceLabel(voice)}
              </option>
            ))}
          </Select>
        ) : (
          <p className="py-2 text-sm text-muted-foreground">Text translation only.</p>
        )}
      </div>
      <div>
        <Label htmlFor={`${id}-tz`}>Time zone</Label>
        <Select id={`${id}-tz`} name="timezone" defaultValue={member?.timezone ?? "Asia/Kolkata"}>
          {timeZones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replace("_", " ")}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-phone`}>Phone (optional)</Label>
        <Input
          id={`${id}-phone`}
          name="phone_e164"
          type="tel"
          placeholder="+91…"
          defaultValue={member?.phone_e164 ?? ""}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-email`}>Email (optional)</Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          maxLength={254}
          autoComplete="off"
          defaultValue={member?.email ?? ""}
        />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${id}-address`}>Address (optional)</Label>
        <Textarea
          id={`${id}-address`}
          name="address"
          maxLength={500}
          autoComplete="off"
          defaultValue={member?.address ?? ""}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-cadence`}>Call every (days)</Label>
        <Input
          id={`${id}-cadence`}
          name="cadence_days"
          type="number"
          min={1}
          max={90}
          required
          defaultValue={member?.cadence_days ?? 3}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label htmlFor={`${id}-qs`}>Quiet from</Label>
          <Input
            id={`${id}-qs`}
            name="quiet_hours_start"
            type="time"
            required
            defaultValue={member?.quiet_hours_start.slice(0, 5) ?? "22:00"}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-qe`}>Quiet until</Label>
          <Input
            id={`${id}-qe`}
            name="quiet_hours_end"
            type="time"
            required
            defaultValue={member?.quiet_hours_end.slice(0, 5) ?? "07:30"}
          />
        </div>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${id}-keyterms`}>Names and words to listen for (comma separated)</Label>
        <Input
          id={`${id}-keyterms`}
          name="keyterms"
          placeholder="Hometown, family names, medicines"
          defaultValue={member?.keyterms.join(", ")}
        />
      </div>
      {!member && families.length > 1 ? (
        <div className="sm:col-span-2">
          <Label htmlFor={`${id}-family`}>Family</Label>
          <Select id={`${id}-family`} name="family_id">
            {families.map((family) => (
              <option key={family.id} value={family.id}>
                {family.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <Button type="submit" className="sm:col-span-2" disabled={busy}>
        {busy ? "Saving…" : member ? "Save changes" : "Add family member"}
      </Button>
    </form>
  );
}
