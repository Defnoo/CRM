import "dotenv/config";
import { withDatabase } from "../../scripts/prepare-test-db";

process.env.DATABASE_URL = withDatabase(process.env.DATABASE_URL, "crm_test");
process.env.BETTER_AUTH_SECRET = "alleen-voor-tests-alleen-voor-tests-1234";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.APP_ENV = "test";
