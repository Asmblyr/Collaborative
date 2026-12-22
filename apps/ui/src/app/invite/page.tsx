import { InvitationForm } from "@/components/auth/invitation-form";
import { getUiCopy } from "@/lib/ui-copy-server";
import { BrandMark } from "@/components/layout/brand-mark";

export default async function InvitePage() {
  const copy = await getUiCopy();

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-6 py-12">
      <section className="w-full space-y-6 rounded-2xl border bg-card p-8 shadow-sm">
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground">
            <BrandMark className="size-5" />
            <span>Quorum</span>
          </p>
          <h1 className="text-2xl font-semibold">
            {copy("Вход по приглашению")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {copy(
              "Используйте ссылку администратора. Письмо и пароль для первого входа не нужны.",
            )}
          </p>
        </div>
        <InvitationForm />
      </section>
    </main>
  );
}
