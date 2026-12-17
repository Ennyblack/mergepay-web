import { describe, it, expect } from "vitest";
import { createQueryClient } from "../queryClient";

describe("createQueryClient", () => {
  it("configures default options appropriately", () => {
    const client = createQueryClient();
    const options = client.getDefaultOptions();

    expect(options.queries?.staleTime).toBe(30_000);
    expect(options.queries?.gcTime).toBe(10 * 60_000);
    expect(options.queries?.refetchOnWindowFocus).toBe(true);
  });
});
