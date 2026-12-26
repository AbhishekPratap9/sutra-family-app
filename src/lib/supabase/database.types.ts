/** Row types mirroring supabase/migrations. */

export type MemberRole = "admin" | "member" | "elder";
export type Channel = "webrtc" | "voice_letter" | "ai_call" | "manual_log";
export type Direction = "inbound" | "outbound";
export type NudgeType = "push_reminder" | "ai_checkin_call";
export type NudgeStatus = "pending" | "sent" | "cancelled" | "failed";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type FamilyRow = {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
};

export type FamilyMemberRow = {
  id: string;
  family_id: string;
  user_id: string | null;
  display_name: string;
  relation_label: string;
  preferred_lang: string;
  timezone: string;
  phone_e164: string | null;
  email: string | null;
  address: string | null;
  quiet_hours_start: string;
  quiet_hours_end: string;
  cadence_days: number;
  keyterms: string[];
  ai_call_consent_at: string | null;
  voice_clone_consent_at: string | null;
  sarvam_voice_speaker: string;
  role: MemberRole;
  last_contact_at: string | null;
  created_at: string;
};

export type InteractionRow = {
  id: string;
  family_id: string;
  member_id: string;
  created_by: string | null;
  channel: Channel;
  direction: Direction;
  duration_sec: number;
  source_audio_path: string | null;
  translated_audio_path: string | null;
  source_lang: string | null;
  target_lang: string | null;
  transcript_raw: string | null;
  transcript_translated: string | null;
  summary_json: Json | null;
  prism_flags: Json | null;
  retention_expires_at: string;
  created_at: string;
};

export type MemoryFactRow = {
  id: string;
  family_id: string;
  member_id: string;
  fact_text: string;
  due_date: string | null;
  source_interaction_id: string | null;
  resolved: boolean;
  created_at: string;
};

export type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
};

export type ScheduledNudgeRow = {
  id: string;
  family_id: string;
  member_id: string;
  run_at: string;
  nudge_type: NudgeType;
  status: NudgeStatus;
  created_at: string;
};

export type WebhookEventRow = {
  event_id: string;
  provider: string;
  received_at: string;
};

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      families: Table<FamilyRow, "name" | "created_by">;
      family_members: Table<FamilyMemberRow, "family_id" | "display_name" | "relation_label">;
      interactions: Table<InteractionRow, "family_id" | "member_id" | "channel" | "direction">;
      memory_facts: Table<MemoryFactRow, "family_id" | "member_id" | "fact_text">;
      push_subscriptions: Table<PushSubscriptionRow, "user_id" | "endpoint" | "p256dh" | "auth">;
      scheduled_nudges: Table<
        ScheduledNudgeRow,
        "family_id" | "member_id" | "run_at" | "nudge_type"
      >;
      webhook_events: Table<WebhookEventRow, "event_id" | "provider">;
    };
    Views: Record<never, never>;
    Functions: {
      is_family_member: { Args: { target_family_id: string }; Returns: boolean };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
