import { Alert, AlertDescription } from "@/components/ui/alert";

export function FormError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
