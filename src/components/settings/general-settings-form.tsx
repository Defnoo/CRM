"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import { orgPath } from "@/lib/routes";
import { updateOrganizationAction } from "@/server/organizations/actions";

export function GeneralSettingsForm(props: { name: string; slug: string; isReadOnly: boolean }) {
  const router = useRouter();
  const { run, isPending, error, fieldErrors } = useAction();
  const [name, setName] = useState(props.name);
  const [slug, setSlug] = useState(props.slug);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(
      () => updateOrganizationAction(props.slug, { name, slug }),
      (updated) => {
        toast.success("Instellingen opgeslagen");
        if (updated.slug !== props.slug) router.replace(orgPath(updated.slug, "instellingen"));
      },
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <FieldGroup>
        <FormError>{error}</FormError>
        <FormField
          id="naam"
          label="Naam"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          disabled={props.isReadOnly}
          error={fieldErrors.name}
        />
        <FormField
          id="slug"
          label="Url-naam"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          required
          disabled={props.isReadOnly}
          description={
            slug === props.slug
              ? `De url is /o/${slug}`
              : "Let op: bestaande links en bladwijzers naar de oude url werken daarna niet meer."
          }
          error={fieldErrors.slug}
        />
        {!props.isReadOnly && (
          <Button type="submit" disabled={isPending} className="sm:self-start">
            {isPending ? "Bezig met opslaan…" : "Opslaan"}
          </Button>
        )}
      </FieldGroup>
    </form>
  );
}
