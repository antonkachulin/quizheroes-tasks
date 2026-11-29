import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionToken } from "@/lib/session";
import { QuizHeroesLogo } from "@/components/quizheroes-logo";
import LoginForm from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const requested = (await searchParams).returnTo;
  const returnTo =
    requested &&
    /^\/(oauth\/authorize(?:\?|$)|integrations(?:\/confirm\/[a-zA-Z0-9_-]+)?$)/.test(
      requested,
    )
      ? requested
      : "/tasks";
  const sessionCookie = (await cookies()).get("session")?.value;
  const session = verifySessionToken(sessionCookie);

  if (session) {
    redirect(returnTo);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#eef2f7] px-4 py-10">
      <QuizHeroesLogo className="mb-6 h-9 w-auto sm:h-10" priority />
      <LoginForm returnTo={returnTo} />
    </main>
  );
}
