const date = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});
const utcDay = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("en");

export const formatDate = (iso: string) => date.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
/** For the days in statistics, which the server counts in UTC. */
export const formatDay = (day: string) => utcDay.format(new Date(day));
export const formatNumber = (value: number) => number.format(value);
export const formatClicks = (count: number) =>
  `${formatNumber(count)} ${count === 1 ? "click" : "clicks"}`;

export const isExpired = ({ expiresAt }: { expiresAt: string | null }) =>
  expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();

/** The value a datetime-local input needs, in the viewer's time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const local = new Date(iso);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 16);
}

export const fromLocalInput = (value: string) =>
  value ? new Date(value).toISOString() : null;

/** People paste addresses without the scheme, so assume https. */
export const withScheme = (address: string) =>
  /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
