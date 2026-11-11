export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function isRetryable(error: unknown): boolean {
  if (error instanceof HttpError) return error.status === 429 || error.status >= 500;
  return true; // network errors, timeouts
}

/** Run fn, retrying with exponential backoff (honours Retry-After). Gives up after `retries` extra attempts. */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: { retries: number; baseMs: number; shouldRetry?: (e: unknown) => boolean },
): Promise<T> {
  const shouldRetry = opts.shouldRetry ?? isRetryable;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      if (attempt >= opts.retries || !shouldRetry(error)) throw error;
      const wait = error instanceof HttpError && error.retryAfterMs ? error.retryAfterMs : opts.baseMs * 2 ** attempt;
      await sleep(Math.min(wait, 60_000));
    }
  }
}
