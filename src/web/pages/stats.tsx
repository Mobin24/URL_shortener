import { useEffect, useState } from "react";
import type { Stats } from "../api.ts";
import { api, messageOf } from "../api.ts";
import { DayChart } from "../components/day-chart.tsx";
import { PageTitle } from "../components/page-title.tsx";
import { Tape } from "../components/tape.tsx";
import { formatClicks, formatNumber, isExpired } from "../format.ts";
import { PageLink } from "../router.tsx";

const PERIODS = [7, 30, 90];
const BROWSER_NAMES: Record<string, string> = { bot: "Bots", other: "Others" };

export function StatsPage({ id }: { id: number }) {
  const [period, setPeriod] = useState(30);
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt retries
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);
    api
      .stats(id, period)
      .then((result) => !ignore && setStats(result))
      .catch((err) => !ignore && setError(messageOf(err)))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [id, period, attempt]);

  return (
    <main>
      <p>
        <PageLink to="/">Back to your links</PageLink>
      </p>
      {stats && (
        <header className="stats-header">
          <PageTitle title={`Clicks for ${stats.link.code}`}>
            <span className="hidden">Clicks for </span>
            <Tape code={stats.link.code} faded={isExpired(stats.link)} />
          </PageTitle>
          <p className="target">{stats.link.targetUrl}</p>
        </header>
      )}

      <section className="sheet" aria-busy={loading}>
        <fieldset className="periods">
          <legend className="hidden">Period</legend>
          {PERIODS.map((days) => (
            <label key={days}>
              <input
                type="radio"
                name="period"
                checked={days === period}
                onChange={() => setPeriod(days)}
              />
              {days} days
            </label>
          ))}
        </fieldset>

        {error && (
          <div className="error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </button>
          </div>
        )}
        {!stats && !error && <p>Loading clicks…</p>}
        {stats && !error && (
          <div className={loading ? "stats loading" : "stats"}>
            <h2>
              {formatClicks(stats.clicks)} in the last {stats.days.length} days
            </h2>
            <DayChart days={stats.days} />
            {stats.clicks === 0 ? (
              <p>Share {stats.link.shortUrl} and its clicks show up here.</p>
            ) : (
              <div className="breakdowns">
                <Breakdown
                  title="Sites people came from"
                  rows={stats.referrers.map(({ host, clicks }) => [
                    host,
                    clicks,
                  ])}
                  total={stats.clicks}
                  empty="No site sent these clicks. They came from apps, private pages or a typed address."
                />
                <Breakdown
                  title="Browsers"
                  rows={stats.browsers.map(({ browser, clicks }) => [
                    BROWSER_NAMES[browser] ?? browser,
                    clicks,
                  ])}
                  total={stats.clicks}
                />
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

function Breakdown({
  title,
  rows,
  total,
  empty,
}: {
  title: string;
  rows: [string, number][];
  total: number;
  empty?: string;
}) {
  return (
    <section>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul className="breakdown">
          {rows.map(([name, clicks]) => (
            <li key={name}>
              <span className="name">{name}</span>
              <span>{formatNumber(clicks)}</span>
              <span
                className="share"
                style={{ width: `${(clicks / total) * 100}%` }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
