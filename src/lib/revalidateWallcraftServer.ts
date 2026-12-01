const DEFAULT_WALLCRAFT_WEB_URL = 'https://www.wallcraftthailand.com';

export async function notifyWallcraftVisitPlansChanged(reason: string): Promise<void> {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) return;

  const rawTargets = process.env.WALLCRAFT_WEB_URL?.trim() || DEFAULT_WALLCRAFT_WEB_URL;
  const targets = rawTargets
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  await Promise.allSettled(
    targets.map(async (baseUrl) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        await fetch(`${baseUrl}/api/revalidate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-revalidate-secret': secret,
          },
          body: JSON.stringify({ visitPlansOnly: true, reason }),
          cache: 'no-store',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    })
  );
}
