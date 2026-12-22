import { prepareTestDatabase } from "../../scripts/prepare-test-db";

export default async function setup() {
  await prepareTestDatabase("crm_test");
}
