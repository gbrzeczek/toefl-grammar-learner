import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";

export default async function SignInPage() {
  const session = await auth();
  if (session?.user) redirect("/");

  return (
    <main className="signin-wrap">
      <div className="card hero signin-card">
        <span className="brand-mark lg">ITP</span>
        <h1>Grammar Trainer</h1>
        <p className="lead">
          Sign in to save your progress and pick up where you left off on any
          device.
        </p>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button className="btn lg google-btn" type="submit">
            <span className="g-mark">G</span>
            Sign in with Google
          </button>
        </form>
      </div>
      <p className="small muted center">
        Your progress is stored privately against your account.
      </p>
    </main>
  );
}
