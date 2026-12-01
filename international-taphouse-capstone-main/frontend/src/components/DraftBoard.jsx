import { useEffect, useState } from 'react';
import { apiUrl } from '../lib/api.js';
import { boardDay, formatBoardDay } from '../lib/draftBoard.js';
import { SITE } from '../lib/site.js';

// The same draft board picture the current iTap website shows. It is loaded
// through the API, which fetches it once a day (11 AM Central) so it changes
// exactly once every 24 hours and works on an https page. If the API is not
// reachable, it falls back to the original address.
export function DraftBoard({ compact = false }) {
  const [day, setDay] = useState(() => boardDay());
  const [stage, setStage] = useState('api'); // api → direct → failed

  // If the page stays open past 11 AM, switch to the new day's picture.
  useEffect(() => {
    const t = setInterval(() => {
      const next = boardDay();
      setDay((cur) => {
        if (cur !== next) setStage('api');
        return next;
      });
    }, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const src =
    stage === 'api' ? apiUrl(`/draft-board.jpg?day=${day}`) : `${SITE.draftBoardSource}?day=${day}`;

  return (
    <figure className={`draft-board ${compact ? 'compact' : ''}`}>
      {stage !== 'failed' ? (
        <a href={src} target="_blank" rel="noopener" className="draft-board-link" title="Open full size">
          <img
            src={src}
            alt="Photo of today's iTap Columbia draft list board"
            loading={compact ? 'lazy' : 'eager'}
            onError={() => setStage((s) => (s === 'api' ? 'direct' : 'failed'))}
          />
        </a>
      ) : (
        <div className="draft-board-missing">
          <p className="notice">The draft board picture isn't loading right now.</p>
          <p className="muted small">
            The searchable list below is always up to date, or{' '}
            <a href={SITE.draftBoardSource} target="_blank" rel="noopener">
              open the board picture directly
            </a>
            .
          </p>
        </div>
      )}
      <figcaption className="muted small">
        Draft board for {formatBoardDay(day)} · updates every day at 11 AM
      </figcaption>
    </figure>
  );
}
