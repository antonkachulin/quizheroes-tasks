"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

const loginFieldClass =
  "h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const login = String(formData.get("login") ?? "");
    const password = String(formData.get("password") ?? "");

    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password }),
    });

    setIsSubmitting(false);

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      setError(payload?.error ?? "Не удалось войти");
      return;
    }

    router.push("/tasks");
    router.refresh();
  }

  return (
    <div className="w-full max-w-[390px]">
      <div className="rounded-[28px] border border-slate-200/70 bg-white p-8 shadow-sm sm:p-9">
        <div className="text-center">
          <p className="text-xl font-semibold text-slate-900">Добро пожаловать</p>
          <p className="mt-1.5 text-sm text-slate-500">
            Рабочее пространство команды QuizHeroes
          </p>
        </div>
        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label
              htmlFor="login"
              className="mb-1.5 block text-xs font-medium text-slate-500"
            >
              Логин
            </label>
            <input
              id="login"
              name="login"
              type="text"
              required
              autoComplete="username"
              className={loginFieldClass}
            />
          </div>
          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-medium text-slate-500"
            >
              Пароль
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className={loginFieldClass}
            />
          </div>
          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={isSubmitting}
            className="h-12 w-full rounded-xl bg-slate-900 px-4 text-base font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50"
          >
            {isSubmitting ? "Вход…" : "Войти"}
          </button>
        </form>
      </div>
    </div>
  );
}
