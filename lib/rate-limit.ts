type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export const LOGIN_MAX_FAILURES = 8;
export const LOGIN_WINDOW_MS = 10 * 60 * 1000;

function currentBucket(key: string): Bucket | undefined {
  const now = Date.now();
  for (const [storedKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(storedKey);
  }
  return buckets.get(key);
}

export function clientKey(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  if (realIp?.trim()) return realIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local";
}

export function isLoginBlocked(key: string): boolean {
  const bucket = currentBucket(key);
  return bucket !== undefined && bucket.count >= LOGIN_MAX_FAILURES;
}

export function recordLoginFailure(key: string): void {
  const bucket = currentBucket(key);
  if (bucket) {
    bucket.count += 1;
  } else {
    buckets.set(key, { count: 1, resetAt: Date.now() + LOGIN_WINDOW_MS });
  }
}
