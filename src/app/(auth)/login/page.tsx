import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Inloggen" };

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>Inloggen</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <LoginForm />
      </CardContent>
    </Card>
  );
}
