"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

const loginFieldClass =
  "h-[52px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";

function loginErrorMessage(payload: { error?: string } | null): string {
  const raw = payload?.error;
  if (raw === "Invalid credentials") {
    return "Неверный логин или пароль";
  }
  if (raw === "Login and password are required") {
    return "Введите логин и пароль";
  }
  return raw ?? "Не удалось войти";
}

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

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ login, password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(loginErrorMessage(payload));
        setIsSubmitting(false);
        return;
      }

      // Cookie session уже сохранена браузером из Set-Cookie ответа /api/login.
      // Только replace на /tasks — без router.refresh(): refresh перезапрашивает
      // текущий /login, где page.tsx делает redirect("/tasks"), и эта серверная
      // навигация гоняется с клиентской → иногда пустой белый экран.
      router.replace("/tasks");
    } catch {
      setError("Не удалось войти. Проверьте соединение и попробуйте снова.");
      setIsSubmitting(false);
    }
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
              disabled={isSubmitting}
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
              disabled={isSubmitting}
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
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-base font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <span
                  className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white"
                  aria-hidden
                />
                Входим...
              </>
            ) : (
              "Войти"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
