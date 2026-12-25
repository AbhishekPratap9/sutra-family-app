/** Prompt-injection delimiting and quiet-hours arithmetic. */

export const TRANSCRIPT_TAG = "untrusted_transcript";

/**
 * Wraps user-derived text in delimiters the system prompt treats as data.
 * Any look-alike tag inside the text is removed so it cannot close the block.
 */
export function wrapUntrusted(text: string, tag: string = TRANSCRIPT_TAG): string {
  // Matches opening or closing forms, with stray spaces or attributes.
  const lookalike = new RegExp(`<\\s*/?\\s*${tag}[^>]*>?`, "gi");
  let cleaned = text;
  // Repeat until stable so that nested fragments cannot reassemble into a tag.
  for (let previous = ""; previous !== cleaned; ) {
    previous = cleaned;
    cleaned = cleaned.replace(lookalike, " ");
  }
  return `<${tag}>\n${cleaned.trim()}\n</${tag}>`;
}

function toMinutes(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

export function minutesInTimeZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: "hour" | "minute") => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return value("hour") * 60 + value("minute");
}

/**
 * True when `date`, seen in the member's time zone, falls inside their quiet
 * hours. The window may wrap midnight (22:00 to 07:30). An unknown time zone
 * counts as quiet, so nobody is disturbed by mistake.
 */
export function isWithinQuietHours(
  date: Date,
  member: { timezone: string; quiet_hours_start: string; quiet_hours_end: string },
): boolean {
  let now: number;
  try {
    now = minutesInTimeZone(date, member.timezone);
  } catch {
    return true;
  }
  const start = toMinutes(member.quiet_hours_start);
  const end = toMinutes(member.quiet_hours_end);
  if (start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}
