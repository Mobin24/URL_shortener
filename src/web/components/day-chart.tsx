import type { CSSProperties } from "react";
import { useState } from "react";
import type { Stats } from "../api.ts";
import { formatClicks, formatDay, formatNumber } from "../format.ts";

/** The smallest of 2, 4, 10, 20, 40, 100... that fits, so ticks are whole. */
function axisTop(highest: number): number {
  for (let unit = 1; ; unit *= 10) {
    for (const top of [2 * unit, 4 * unit, 10 * unit]) {
      if (highest <= top) return top;
    }
  }
}

export function DayChart({ days }: { days: Stats["days"] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = axisTop(Math.max(...days.map(({ clicks }) => clicks)));
  const last = days.length - 1;
  const shown = active === null ? undefined : days[active];
  const describe = (index: number) => {
    const day = days[index];
    return day ? `${formatClicks(day.clicks)} on ${formatDay(day.date)}` : "";
  };

  return (
    <figure className="chart">
      <div className="plot">
        {[top, top / 2, 0].map((tick) => (
          <span
            key={tick}
            className="tick"
            style={{ bottom: `${(tick / top) * 100}%` }}
          >
            {formatNumber(tick)}
          </span>
        ))}
        <div className="bars" onPointerLeave={() => setActive(null)}>
          {days.map(({ date, clicks }, index) => (
            <div
              key={date}
              className={index === active ? "bar active" : "bar"}
              style={
                { "--height": `${(clicks / top) * 100}%` } as CSSProperties
              }
              onPointerEnter={() => setActive(index)}
            />
          ))}
        </div>
        {shown && active !== null && (
          <div
            className="tip"
            style={{ left: `${((active + 0.5) / days.length) * 100}%` }}
          >
            <strong>{formatClicks(shown.clicks)}</strong>{" "}
            {formatDay(shown.date)}
          </div>
        )}
        {/* Lets the keyboard and screen readers step through the days. */}
        <input
          type="range"
          className="hidden"
          aria-label="Day"
          min={0}
          max={last}
          value={active ?? last}
          aria-valuetext={describe(active ?? last)}
          onFocus={() => setActive(active ?? last)}
          onBlur={() => setActive(null)}
          onChange={(event) => setActive(Number(event.target.value))}
        />
      </div>
      <div className="day-axis" aria-hidden="true">
        {[0, Math.floor(last / 2), last].map((index) => (
          <span key={index}>{formatDay(days[index]?.date ?? "")}</span>
        ))}
      </div>
      <figcaption>Days start at midnight UTC.</figcaption>
      <details>
        <summary>Show the numbers</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Clicks</th>
            </tr>
          </thead>
          <tbody>
            {days.toReversed().map(({ date, clicks }) => (
              <tr key={date}>
                <td>{formatDay(date)}</td>
                <td>{formatNumber(clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
