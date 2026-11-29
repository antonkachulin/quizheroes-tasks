import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sessionUser } from "@/lib/request-auth";
import { prisma } from "@/lib/prisma";

export default async function Integrations() {
  const user = await sessionUser();
  if (!user) redirect("/login?returnTo=/integrations");
  const grants = await prisma.oAuthGrant.findMany({
    where: { userId: user.id, revokedAt: null, refreshHash: { not: null } },
    select: { id: true, createdAt: true, scope: true },
    orderBy: { createdAt: "desc" },
  });
  async function revoke(form: FormData) {
    "use server";
    const current = await sessionUser();
    if (!current) redirect("/login");
    await prisma.oAuthGrant.updateMany({
      where: { id: String(form.get("id")), userId: current.id },
      data: { revokedAt: new Date() },
    });
    revalidatePath("/integrations");
  }
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-bold">Подключения ChatGPT</h1>
      <p>Аккаунт: {user.login}</p>
      {grants.length === 0 && <p>Активных подключений нет.</p>}
      {grants.map((grant) => (
        <form
          action={revoke}
          key={grant.id}
          className="space-y-2 rounded border p-4"
        >
          <p>
            Подключено{" "}
            {grant.createdAt.toLocaleString("ru-RU", {
              timeZone: "Europe/Belgrade",
            })}
          </p>
          <p>Разрешения: {grant.scope}</p>
          <input type="hidden" name="id" value={grant.id} />
          <button className="text-red-700">Отозвать доступ</button>
        </form>
      ))}
      <a href="/tasks">Вернуться к задачам</a>
    </main>
  );
}
