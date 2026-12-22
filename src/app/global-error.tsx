"use client";

/** Alleen als de root-layout zelf faalt. Vervangt het hele document, dus zonder de stijlen van de app. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="nl">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "6rem 1.5rem", textAlign: "center" }}>
        <title>Er ging iets mis · Lead-CRM</title>
        <h1>Er ging iets mis</h1>
        <p>Probeer het opnieuw. Blijft dit gebeuren, neem dan contact op met je contactpersoon.</p>
        <button type="button" onClick={() => retry()} style={{ font: "inherit", padding: "0.5rem 1rem" }}>
          Opnieuw proberen
        </button>
      </body>
    </html>
  );
}
