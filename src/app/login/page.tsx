import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { LanguageToggle } from "@/components/language-toggle";
import { getLocale } from "@/lib/auth/actions";
import { getSessionUser } from "@/lib/auth/session";

// RSC: already signed in → home. Form island posts to the login action.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  const locale = await getLocale();
  const session = await getSessionUser().catch(() => null);
  if (session) redirect("/");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <LanguageToggle locale={locale} />
      </div>
      <LoginForm locale={locale} />
    </div>
  );
}
