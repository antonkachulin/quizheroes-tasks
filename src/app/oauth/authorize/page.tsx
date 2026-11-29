import { redirect } from "next/navigation";
import {
  authorizationRequest,
  hashToken,
  randomToken,
  codeExpiration,
} from "@/lib/oauth";
import { sessionUser } from "@/lib/request-auth";
import { prisma } from "@/lib/prisma";

export default async function Authorize({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(raw))
    if (typeof value === "string") query.set(key, value);
  let auth;
  try {
    auth = authorizationRequest(query);
  } catch {
    return <main className="p-8">Некорректный запрос подключения.</main>;
  }
  const user = await sessionUser();
  const returnTo = `/oauth/authorize?${query}`;
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  const queryString = query.toString();
  async function consent(form: FormData) {
    "use server";
    const current = await sessionUser();
    if (!current) redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
    const verified = authorizationRequest(new URLSearchParams(queryString));
    const target = new URL(verified.redirectUri);
    target.searchParams.set("state", verified.state);
    target.searchParams.set("iss", verified.origin);
    if (form.get("decision") !== "allow")
      target.searchParams.set("error", "access_denied");
    else {
      const code = randomToken();
      await prisma.oAuthGrant.create({
        data: {
          userId: current.id,
          clientId: verified.clientId,
          resource: verified.resource,
          scope: verified.scope,
          codeHash: hashToken(code),
          codeChallenge: verified.challenge,
          redirectUri: verified.redirectUri,
          codeExpiresAt: codeExpiration(),
        },
      });
      target.searchParams.set("code", code);
    }
    redirect(target.toString());
  }
  const labels: Record<string, string> = {
    "employees:read": "Список сотрудников",
    "tasks:read": "Доступные вам задачи",
    "tasks:write": "Создание задач после подтверждения",
    "calendar:read": "Доступные вам события",
    "calendar:write": "Создание событий после подтверждения",
  };
  return (
    <main className="mx-auto max-w-xl space-y-5 p-8">
      <h1 className="text-2xl font-bold">Подключить ChatGPT</h1>
      <p>
        Аккаунт: {user.login}. ChatGPT получит доступ к следующим действиям:
      </p>
      <ul>
        {auth.scope.split(" ").map((scope) => (
          <li key={scope}>• {labels[scope]}</li>
        ))}
      </ul>
      <p>
        Приватные задачи других сотрудников останутся недоступны. Создание задач
        и событий требует отдельного подтверждения.
      </p>
      <form action={consent} className="flex gap-4">
        <button
          name="decision"
          value="allow"
          className="rounded bg-slate-900 px-4 py-2 text-white"
        >
          Разрешить
        </button>
        <button name="decision" value="deny">
          Отмена
        </button>
      </form>
    </main>
  );
}
