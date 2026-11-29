// Invoke from an externally managed scheduler once per minute after deployment approval.
const origin = process.env.APP_URL;
const secret = process.env.CALENDAR_CRON_SECRET;
if (!origin || !secret) throw new Error("APP_URL and CALENDAR_CRON_SECRET are required");
const endpoint = new URL("/api/calendar/reminders/run", origin);
if (endpoint.protocol !== "https:") throw new Error("HTTPS required");
const response = await fetch(endpoint, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(55000),
  redirect: "error",
});
if (!response.ok) throw new Error(`Calendar reminders failed: HTTP ${response.status}`);
console.log(await response.json());
