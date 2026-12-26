import { SummarizeButton } from "@/components/summarize-button";
import { TimelineAudio } from "@/components/timeline-audio";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { parseSummary } from "@/lib/intelligence";
import { languageName } from "@/lib/languages";
import type { Channel, InteractionRow } from "@/lib/supabase/database.types";

const CHANNEL_LABEL: Record<Channel, string> = {
  voice_letter: "Voice letter",
  webrtc: "Call",
  ai_call: "AI check-in",
  manual_log: "In touch",
};

export function Timeline({
  interactions,
  timeZone,
}: {
  interactions: InteractionRow[];
  timeZone: string;
}) {
  const format = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });

  if (interactions.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing here yet.</p>;
  }

  return (
    <ol className="space-y-3">
      {interactions.map((item) => {
        const summary = parseSummary(item.summary_json);
        return (
          <li key={item.id}>
            <Card>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge>{CHANNEL_LABEL[item.channel]}</Badge>
                  <time dateTime={item.created_at} className="text-xs text-muted-foreground">
                    {format.format(new Date(item.created_at))}
                    {item.duration_sec > 0
                      ? ` · ${Math.floor(item.duration_sec / 60)}:${String(item.duration_sec % 60).padStart(2, "0")}`
                      : ""}
                  </time>
                </div>
                {summary ? <p className="text-sm font-medium">{summary.summary}</p> : null}
                {item.transcript_raw && item.transcript_raw.length > 300 ? (
                  <details className="text-sm text-muted-foreground">
                    <summary className="min-h-(--tap) cursor-pointer py-2">Read the words</summary>
                    <p className="whitespace-pre-line" lang={item.source_lang ?? undefined}>
                      {item.transcript_raw}
                    </p>
                  </details>
                ) : item.transcript_raw ? (
                  <p
                    className="text-sm whitespace-pre-line text-muted-foreground"
                    lang={item.source_lang ?? undefined}
                  >
                    {item.transcript_raw}
                  </p>
                ) : null}
                {item.transcript_translated &&
                item.transcript_translated !== item.transcript_raw ? (
                  <p lang={item.target_lang ?? undefined}>{item.transcript_translated}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {item.translated_audio_path ? (
                    <TimelineAudio
                      interactionId={item.id}
                      kind="translated"
                      label={`Play in ${languageName(item.target_lang)}`}
                    />
                  ) : null}
                  {item.source_audio_path ? (
                    <TimelineAudio
                      interactionId={item.id}
                      kind="original"
                      label={item.channel === "webrtc" ? "Play recording" : "Play original"}
                    />
                  ) : null}
                  {!summary && item.transcript_raw ? (
                    <SummarizeButton interactionId={item.id} />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
