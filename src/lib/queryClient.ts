"client";

import { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isSessionExpired } from "./api";


/**
 * How long a query's data is considered fresh. While fresh, mounts and
 * window-focus events do not trigger a network request.
 */
export const DEFAULT_STALE_TIME_MS = 30_000; // 30 seconds

/**
 * How long unused query data stays in memory before being garbage-collected.
 * Kept well above `staleTime` so back-navigation within a session is served
 * from cache.
 */
export const DEFAULT_GC_TIME_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Maximum number of automatic retries for a failed query (#900). Only
 * transient failures — network errors, timeouts, 408/429 and 5xx from
 * Horizon or mergepay-api — are retried; 4xx and schema-validation errors
 * fail fast. See `src/lib/retryPolicy.ts`.
 */
export const DEFAULT_RETRY_COUNT = MAX_TRANSIENT_RETRIES;

/**
 * Global `retry` predicate: never retry once the session has ended (a login
 * is required), otherwise defer to the shared transient-error policy.
 */
export function queryRetry(failureCount: number, error: unknown): boolean {
  if (isSessionExpired()) return false;
  return shouldRetryRequest(failureCount, error, {
    maxRetries: DEFAULT_RETRY_COUNT,
  });
}

/**
 * Global `retryDelay`: exponential backoff (1s, 2s, 4s… capped at 30s) with
 * a little jitter so many tabs retrying after a Horizon blip do not land in
 * the same instant. A server `Retry-After` hint is honoured when longer.
 */
export function queryRetryDelay(failureCount: number, error: unknown): number {
  return retryDelayWithBackoff(failureCount, error, { jitter: 0.2 });
}
/**
 * Factory for creating a configured QueryClient instance with centralized
 * caching, garbage collection, and robust error handling policies.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 30 seconds default stale time for non-critical reads
        staleTime: 30_000,
        // 10 minutes garbage collection time
        gcTime: 10 * 60_000,
        // Intelligent retry strategy: max 2 retries, exponential backoff
        retry: (failureCount, error: any) => {
          if (error?.status === 401 || error?.status === 403 || error?.status === 404) {
            return false;
          }
          return failureCount < 2;
        },
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30_000),
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        throwOnError: false,
      },
      queryCache: {
        // Global error handler for query failures using sonner toast integration
        onError: (error: any) => {
          const message = error?.message || "Failed to fetch data.";
          toast.error("Query Error", {
            description: message,
            id: "global-query-error",
          });
        },
      },
      mutations: {
        // Global error handler for mutations using sonner toast integration
        onError: (error: any) => {
          const message = error?.message || "An unexpected error occurred.";
          toast.error("Operation failed", {
            description: message,
            id: "global-mutation-error",
          });
        },
      },
    },
  });
}
