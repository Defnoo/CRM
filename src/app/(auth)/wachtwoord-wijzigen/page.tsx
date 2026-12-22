import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Kies een nieuw wachtwoord" };

export default async function ForcedPasswordChangePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/account");
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>Kies een nieuw wachtwoord</h1>
          </CardTitle>
          <CardDescription>
            Welkom {user.name}. Je bent ingelogd met een tijdelijk wachtwoord. Kies eerst een eigen wachtwoord.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm isTemporary />
        </CardContent>
      </Card>
      <div className="mt-2 text-center">
        <SignOutButton />
      </div>
    </>
  );
}
