/** Accounts van de lokale demo-seed. Alleen voor je eigen computer en de e2e-tests, nooit voor productie. */
export const DEMO_PASSWORD = "demo-wachtwoord-lokaal";

/**
 * Sleutel voor de authenticator-app van de demo-beheerder. De e2e-tests zetten hem via DEMO_TWO_FACTOR=true klaar;
 * bij een gewone demo-seed stel je tweestapsverificatie zelf in bij de eerste login.
 */
export const DEMO_TOTP = { secret: "demo-tweestaps-sleut", key: "MRSW23ZNOR3WKZLTORQXA4ZNONWGK5LU" }; // key = base32

export const DEMO_ACCOUNTS = {
  consultant: { name: "Ivo Demo", email: "consultant@demo.test" },
  editor: { name: "Eva Editor", email: "editor@demo.test" },
  viewer: { name: "Victor Viewer", email: "viewer@demo.test" },
};

/** De editor en viewer zijn alleen lid van de eerste organisatie. */
export const DEMO_ORGANIZATIONS = [
  { name: "Demo Installatietechniek", slug: "demo-installatie", share: 0.5 },
  { name: "Demo Marketingbureau", slug: "demo-marketing", share: 0.3 },
  { name: "Demo Softwarehuis", slug: "demo-software", share: 0.2 },
];
