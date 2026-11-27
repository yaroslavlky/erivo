import { useState, type FormEvent } from "react";

import { errorMessage, login, me, setToken } from "../api";
import { Field } from "../components/ui";
import type { Me } from "../types";

export function LoginPage({ onLogin }: { onLogin: (user: Me) => void }) {
  const [email, setEmail] = useState("demo@errata.local");
  const [password, setPassword] = useState("demo-password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const issued = await login(email, password);
      setToken(issued.token);
      onLogin(await me());
    } catch (caught) {
      setToken(null);
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="text-2xl font-semibold tracking-tight">Errata</div>
          <div className="mt-1 text-sm text-base-content/55">Вход в панель учёта ошибок</div>
        </div>

        <form
          className="space-y-4 rounded-box border border-base-300 bg-base-200 p-6"
          onSubmit={(event) => void submit(event)}
        >
          <Field label="Email">
            <input
              className="input w-full"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </Field>
          <Field label="Пароль">
            <input
              className="input w-full"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </Field>

          {error && (
            <div role="alert" className="alert alert-error alert-soft text-sm">
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy && <span className="loading loading-spinner loading-sm" />}
            Войти
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-base-content/40">
          Демо-доступ уже подставлен в поля
        </p>
      </div>
    </div>
  );
}
