export type User = { id: number; email: string };

export type ShortLink = {
  id: number;
  code: string;
  shortUrl: string;
  targetUrl: string;
  createdAt: string;
  expiresAt: string | null;
};
export type ListedLink = ShortLink & { clicks: number };
export type LinkPage = { links: ListedLink[]; next: number | null };
export type Stats = {
  link: ShortLink;
  clicks: number;
  days: { date: string; clicks: number }[];
  referrers: { host: string; clicks: number }[];
  browsers: { browser: string; clicks: number }[];
};

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Fired on window when the server no longer accepts the session. */
export const SIGNED_OUT = "signed-out";

async function request<T>(
  method: string,
  path: string,
  body?: object,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new ApiError(
      0,
      "The server is not answering. Check that it is running, then try again.",
    );
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  if (response.status === 401 && !path.startsWith("/auth/")) {
    window.dispatchEvent(new Event(SIGNED_OUT));
  }
  throw new ApiError(
    response.status,
    data?.message ?? "The server could not answer. Try again soon.",
  );
}

type Credentials = { email: string; password: string };
type Changes = { targetUrl?: string; expiresAt?: string | null };

export const api = {
  me: () => request<User>("GET", "/auth/me"),
  signUp: (body: Credentials) => request<User>("POST", "/auth/signup", body),
  logIn: (body: Credentials) => request<User>("POST", "/auth/login", body),
  logOut: () => request<unknown>("POST", "/auth/logout"),
  links: (before?: number) =>
    request<LinkPage>("GET", `/links${before ? `?before=${before}` : ""}`),
  createLink: (body: Changes & { targetUrl: string; alias?: string }) =>
    request<ShortLink>("POST", "/links", body),
  editLink: (id: number, body: Changes) =>
    request<ShortLink>("PATCH", `/links/${id}`, body),
  deleteLink: (id: number) => request<void>("DELETE", `/links/${id}`),
  stats: (id: number, days: number) =>
    request<Stats>("GET", `/links/${id}/stats?days=${days}`),
};

export const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";
