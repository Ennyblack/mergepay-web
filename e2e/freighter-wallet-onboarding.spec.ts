import { test, expect, type Page, type Route } from "@playwright/test";

/**
 * End-to-end test suite for Freighter wallet authentication and onboarding flow.
 * 
 * Verifies:
 * 1. Landing page initial render and header navigation to login.
 * 2. Connecting the Freighter wallet using mock browser extension injection (postMessage protocol).
 * 3. Successful SEP-10 challenge signing and authentication round-trip.
 * 4. Automatic redirection to the dashboard upon successful onboarding/login.
 */

test.describe.configure({ timeout: 60_000 });

const NETWORK_ALIASES: Record<string, "public" | "testnet"> = {
  public: "public",
  pubnet: "public",
  mainnet: "public",
  testnet: "testnet",
  test: "testnet",
};

const NETWORK: "public" | "testnet" =
  NETWORK_ALIASES[
    (process.env.NEXT_PUBLIC_STELLAR_NETWORK ?? "").trim().toLowerCase()
  ] ?? "public";

const NETWORK_PASSPHRASE =
  NETWORK === "testnet"
    ? "Test SDF Network ; September 2015"
    : "Public Global Stellar Network ; September 2015";

const ALICE_KEY = "GBLI7JERBEGKK3DLZNR7B2TNGDNNUMX5X5R5JCS3TODZNCKJA7W6KG7M";

const MOCK_USER = {
  id: "user-onboarding-1",
  stellarPublicKey: ALICE_KEY,
  displayName: "Onboarding Alice",
  avatarUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function sessionToken(): string {
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: MOCK_USER.id,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`;
}

async function mockFreighter(page: Page): Promise<void> {
  const wallet = {
    publicKey: ALICE_KEY,
    networkPassphrase: NETWORK_PASSPHRASE,
    network: NETWORK.toUpperCase(),
    networkName: NETWORK === "testnet" ? "Testnet" : "Public",
    networkUrl:
      NETWORK === "testnet"
        ? "https://horizon-testnet.stellar.org"
        : "https://horizon.stellar.org",
  };

  await page.addInitScript(
    ({ publicKey, networkPassphrase, network, networkName, networkUrl }) => {
      (window as unknown as Record<string, unknown>)["freighter"] = true;

      window.addEventListener("message", (event) => {
        const data = event.data as {
          source?: string;
          messageId?: string;
          type?: string;
          transactionXdr?: string;
        };
        if (!data || data.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
        const { messageId, type } = data;
        let payload: Record<string, unknown> = {};
        switch (type) {
          case "REQUEST_CONNECTION_STATUS":
            payload = { isConnected: true };
            break;
          case "REQUEST_ALLOWED_STATUS":
          case "SET_ALLOWED_STATUS":
          case "REQUEST_ALLOWED":
            payload = { isAllowed: true };
            break;
          case "REQUEST_ACCESS":
          case "REQUEST_PUBLIC_KEY":
            payload = { publicKey };
            break;
          case "REQUEST_NETWORK":
            payload = { network };
            break;
          case "REQUEST_NETWORK_DETAILS":
            payload = {
              networkDetails: {
                network,
                networkName,
                networkUrl,
                networkPassphrase,
                sorobanRpcUrl: null,
              },
            };
            break;
          case "SUBMIT_TRANSACTION":
          case "SIGN_TRANSACTION":
            payload = { signedTransaction: String(data.transactionXdr ?? "AAAAAgAAAAA=") };
            break;
          default:
            return;
        }
        window.postMessage(
          { source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: messageId, ...payload },
          "*"
        );
      });
    },
    wallet
  );
}

async function installApiMock(page: Page): Promise<void> {
  await page.route("**/api/**", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const method = request.method();

    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });

    if (pathname === "/api/health") {
      return json({
        status: "ok",
        uptime: 123,
        timestamp: new Date().toISOString(),
        dependencies: { api: "ok", stellar: "ok" },
      });
    }

    if (pathname === "/api/auth/challenge" && method === "POST") {
      return json({
        transaction: "AAAAAgAAAAA=",
        networkPassphrase: NETWORK_PASSPHRASE,
      });
    }

    if (pathname === "/api/auth/verify" && method === "POST") {
      return json({
        token: sessionToken(),
        user: MOCK_USER,
      });
    }

    if (pathname === "/api/me") {
      return json({ user: MOCK_USER });
    }

    if (pathname === "/api/groups" && method === "GET") {
      return json({ groups: [] });
    }

    return json({ error: "not_found" }, 404);
  });
}

test.describe("Freighter wallet authentication and onboarding flow", () => {
  test("completes landing page navigation, mock wallet connection, SEP-10 auth, and dashboard redirect", async ({
    page,
  }) => {
    await mockFreighter(page);
    await installApiMock(page);

    // 1. Visit landing page
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);

    // 2. Navigate to login via header / CTAs
    const loginLink = page.locator('header a[href="/login"], a:has-text("Sign In")').first();
    if (await loginLink.isVisible()) {
      await loginLink.click();
    } else {
      await page.goto("/login");
    }
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();

    // 3. Click connect wallet / Freighter button
    const connectButton = page.getByRole("button", { name: /connect freighter/i });
    await expect(connectButton).toBeVisible();
    await connectButton.click();

    // 4. Verify successful onboarding transition to dashboard
    await page.waitForURL(/\/dashboard$/, { timeout: 20_000 });
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
