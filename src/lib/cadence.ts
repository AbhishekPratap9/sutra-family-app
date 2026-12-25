const DAY_MS = 86_400_000;

export type CadenceStatus = {
  /** Whole days since the last contact, or null if there has been none. */
  daysSinceContact: number | null;
  /** Fraction of the cadence window used; 1 or more means a call is due. */
  progress: number;
  overdue: boolean;
  dueInDays: number;
};

export function cadenceStatus(
  member: { last_contact_at: string | null; created_at: string; cadence_days: number },
  now: Date = new Date(),
): CadenceStatus {
  // A new relative starts their window on the day they were added.
  const since = new Date(member.last_contact_at ?? member.created_at).getTime();
  const elapsedDays = Math.max(0, (now.getTime() - since) / DAY_MS);
  const progress = elapsedDays / member.cadence_days;
  return {
    daysSinceContact: member.last_contact_at ? Math.floor(elapsedDays) : null,
    progress,
    overdue: progress >= 1,
    dueInDays: Math.max(0, Math.ceil(member.cadence_days - elapsedDays)),
  };
}
