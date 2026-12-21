import { AppShell } from "@/components/shell/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// V0: lege layout. Vanaf V1 wordt dit een doorverwijzing (admin → laatste organisatie, of inloggen).
export default function HomePage() {
  return (
    <AppShell title="Welkom">
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Het fundament staat</CardTitle>
          <CardDescription>
            Dit is de lege basis van het Lead-CRM. Inloggen, organisaties en de wisselaar komen in fase V1.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Controleer de verbinding met de database op <code className="text-foreground">/api/health</code>.
        </CardContent>
      </Card>
    </AppShell>
  );
}
