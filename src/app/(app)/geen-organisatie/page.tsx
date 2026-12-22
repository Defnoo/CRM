import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CreateOrgButton } from "@/components/org/create-org-dialog";
import { AppShell } from "@/components/shell/app-shell";
import { Page } from "@/components/shell/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth/session";
import { listMemberships } from "@/server/context/memberships";

export const metadata: Metadata = { title: "Welkom" };

export default async function NoOrganizationPage() {
  const user = await requireUser();
  const organizations = await listMemberships(user.id);
  if (organizations.length > 0) redirect("/");
  return (
    <AppShell user={user} organizations={[]}>
      <Page title="Welkom">
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>{user.isPlatformAdmin ? "Maak je eerste organisatie" : "Nog geen organisatie"}</CardTitle>
            <CardDescription>
              {user.isPlatformAdmin
                ? "Elke klant krijgt een eigen organisatie. Daarna kun je er medewerkers aan toevoegen."
                : "Je account is nog niet aan een organisatie gekoppeld. Neem contact op met je contactpersoon."}
            </CardDescription>
          </CardHeader>
          {user.isPlatformAdmin && (
            <CardContent>
              <CreateOrgButton />
            </CardContent>
          )}
        </Card>
      </Page>
    </AppShell>
  );
}
