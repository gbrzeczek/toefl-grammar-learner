import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadSnapshot, loadStudyDays } from "@/lib/progress";
import Trainer from "@/components/Trainer";

export default async function Page() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const [snapshot, studyDays] = await Promise.all([
    loadSnapshot(session.user.id),
    loadStudyDays(session.user.id),
  ]);
  const user = {
    name: session.user.name ?? null,
    image: session.user.image ?? null,
  };

  return <Trainer initialSnapshot={snapshot} studyDays={studyDays} user={user} />;
}
