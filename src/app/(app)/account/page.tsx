import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { TwoFactorCard } from "@/components/auth/two-factor-card";
import { AppShell } from "@/components/shell/app-shell";
import { Page } from "@/components/shell/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { listMemberships } from "@/server/context/memberships";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  const memberships = await listMemberships(user.id);
  return (
    <AppShell user={user} organizations={memberships}>
      <Page title="Account">
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>{user.name}</CardTitle>
            <CardDescription>{user.email}</CardDescription>
          </CardHeader>
        </Card>
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>Wachtwoord wijzigen</CardTitle>
            <CardDescription>Op andere apparaten word je daarna uitgelogd.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>
        <TwoFactorCard isEnabled={user.hasTwoFactor} isRequired={user.isPlatformAdmin} />
      </Page>
    </AppShell>
  );
}
