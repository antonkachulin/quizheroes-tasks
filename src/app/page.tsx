import Link from "next/link";
import { QuizHeroesLogo } from "@/components/quizheroes-logo";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#eef2f7] px-6 py-12">
      <QuizHeroesLogo className="h-16 w-auto sm:h-20" priority />
      <p className="mt-5 text-center text-lg font-medium text-slate-700 sm:text-xl">
        Система задач QuizHeroes
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
        >
          Войти
        </Link>
        <Link
          href="/tasks"
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
        >
          Открыть задачи
        </Link>
      </div>
    </main>
  );
}
