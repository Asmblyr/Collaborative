"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import {
  ssoStartErrorMessage,
  startBrowserSso,
  type LoginProvider,
} from "@/lib/sso";
import { useUiCopy } from "@/lib/ui-copy";

export function SsoProviders({
  providers,
  next,
}: {
  providers: LoginProvider[];
  next: string;
}) {
  const copy = useUiCopy();
  const [pendingProvider, setPendingProvider] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (!providers.length) {
    return null;
  }

  async function submit(event: FormEvent<HTMLFormElement>, providerId: string) {
    event.preventDefault();
    if (pendingProvider) {
      return;
    }

    setPendingProvider(providerId);
    setError("");
    try {
      const url = await startBrowserSso(providerId, {
        intent: "login",
        next,
      });
      window.location.assign(url);
    } catch (cause) {
      setError(ssoStartErrorMessage(cause));
      setPendingProvider(null);
    }
  }

  return (
    <div className="space-y-3 border-t pt-5">
      <p className="text-center text-xs text-muted-foreground">
        {copy("Или через подключённый аккаунт")}
      </p>
      {error && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {copy(error)}
        </p>
      )}
      {providers.map((provider) => (
        <form
          key={provider.id}
          action={`/sign/sso/${provider.id}`}
          method="post"
          onSubmit={(event) => void submit(event, provider.id)}
        >
          <input
            type="hidden"
            name="intent"
            value="login"
          />
          <input
            type="hidden"
            name="next"
            value={next}
          />
          <Button
            variant="outline"
            type="submit"
            disabled={pendingProvider !== null}
            className="w-full"
          >
            {copy("Войти через")} {provider.label}
          </Button>
        </form>
      ))}
    </div>
  );
}
