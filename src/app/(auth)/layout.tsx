export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <p className="font-heading text-lg font-semibold">Lead-CRM</p>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
