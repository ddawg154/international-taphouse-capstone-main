import { useState } from 'react';
import { useLoad } from './useStaffApi.js';

const RANGES = [
  [7, 'Last 7 days'],
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
];

function fromDate(days) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

// Which drinks people look at most. A "view" is a drink card kept open for at
// least 3 seconds, counted once per drink per visit, with no personal data.
export function Analytics() {
  const [days, setDays] = useState(30);
  const { data, error, loading } = useLoad('/admin/analytics/top-beers', { from: fromDate(days), limit: 15 }, [days]);
  const max = Math.max(1, ...(data?.beers.map((b) => b.views) ?? [1]));
  const maxDay = Math.max(1, ...(data?.daily.map((d) => d.views) ?? [1]));

  return (
    <section>
      <div className="plank big flat portal-toolbar">
        <div>
          <label htmlFor="an-range">Time range</label>
          <select id="an-range" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {RANGES.map(([d, l]) => (
              <option key={d} value={d}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {data && (
          <div className="stat">
            <span className="stat-num chalk-yellow">{data.total_views}</span>
            <span className="muted small">drink views</span>
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && !data && <p className="muted">Loading…</p>}

      {data && (
        <div className="cols analytics-cols">
          <div>
            <h2 className="plank header-plank">
              Most <span className="amp">Viewed</span>
            </h2>
            <div className="plank big flat">
              {data.beers.length === 0 ? (
                <p className="muted">No views yet in this range.</p>
              ) : (
                <ol className="bars">
                  {data.beers.map((b) => (
                    <li key={b.id}>
                      <div className="bar-label">
                        <span className="bar-name">{b.name}</span>
                        <span className="muted small">
                          {b.brewery_name}
                          {b.serving_type === 'draft' && b.tap_number ? ` · tap #${b.tap_number}` : ''}
                          {b.status === 'archived' ? ' · rotated off' : ''}
                        </span>
                      </div>
                      <div className="bar-track" aria-hidden="true">
                        <span className="bar-fill" style={{ width: `${(b.views / max) * 100}%` }} />
                      </div>
                      <span className="bar-num">{b.views}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
          <div>
            <h2 className="plank header-plank">
              By <span className="amp">Day</span>
            </h2>
            <div className="plank big flat">
              {data.daily.length === 0 ? (
                <p className="muted">Nothing yet.</p>
              ) : (
                <div className="day-chart" role="img" aria-label="Drink views per day">
                  {data.daily.map((d) => (
                    <div key={d.day} className="day-col" title={`${d.day}: ${d.views} views`}>
                      <span className="day-bar" style={{ height: `${(d.views / maxDay) * 100}%` }} />
                      <span className="day-label">{d.day.slice(5).replace('-', '/')}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small mt">A view counts when someone keeps a drink open for 3+ seconds (once per drink per visit). No personal info is stored.</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
