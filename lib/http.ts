const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

export async function fetchText(
  url: string,
  opts?: { timeoutMs?: number; headers?: Record<string, string> },
): Promise<string> {
  const timeoutMs = opts?.timeoutMs ?? 9000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: {
        "User-Agent": DEFAULT_UA,
        Accept: "*/*",
        ...(opts?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const utf8 = buf.toString("utf8");
    if (!utf8.includes("\uFFFD")) return utf8;
    try {
      return new TextDecoder("euc-kr").decode(buf);
    } catch {
      return utf8;
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(
  url: string,
  opts?: { timeoutMs?: number; headers?: Record<string, string> },
): Promise<T> {
  const text = await fetchText(url, {
    timeoutMs: opts?.timeoutMs,
    headers: {
      Accept: "application/json,text/plain,*/*",
      ...(opts?.headers ?? {}),
    },
  });
  return JSON.parse(text) as T;
}

export async function settled<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch {
    return null;
  }
}
