import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LivekitCallRoom } from "@/components/livekit-call-room";
import { requireUser } from "@/lib/auth";
import { resolveCallRoom } from "@/lib/livekit";

export const metadata: Metadata = { title: "Call" };

export default async function CallPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const { supabase, user } = await requireUser(`/dashboard/call/${roomId}`);
  if (!z.guid().safeParse(roomId).success) notFound();

  const room = await resolveCallRoom(supabase, roomId).catch(() => null);
  if (!room) notFound();

  const { data: members } = await supabase
    .from("family_members")
    .select("id, display_name, user_id")
    .eq("family_id", room.familyId);
  const people = (members ?? [])
    .filter((member) => member.user_id !== user.id)
    .map((member) => ({ id: member.id, name: member.display_name }));

  return (
    <div className="space-y-4">
      <Link
        href={room.member ? `/dashboard/family/${roomId}` : "/dashboard"}
        className="text-sm font-medium text-primary"
      >
        ← Back
      </Link>
      <h1 className="text-2xl font-semibold">
        {room.member ? `Call with ${room.title}` : `${room.title} group call`}
      </h1>
      <LivekitCallRoom
        roomId={roomId}
        familyId={room.familyId}
        oneToOne={Boolean(room.member)}
        people={people}
      />
    </div>
  );
}
