/** Accounts van de lokale demo-seed. Alleen voor je eigen computer en de e2e-tests, nooit voor productie. */
export const DEMO_PASSWORD = "demo-wachtwoord-lokaal";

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
