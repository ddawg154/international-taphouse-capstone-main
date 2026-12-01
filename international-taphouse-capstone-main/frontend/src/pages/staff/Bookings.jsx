import { useState } from 'react';
import { eventTypeLabel } from '../../lib/site.js';
import { useLoad, useStaffApi } from './useStaffApi.js';

const STATUS_COLOR = { new: 'chalk-yellow', confirmed: 'chalk-green', declined: 'chalk-orange', cancelled: 'muted' };

function niceDate(d) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
function niceTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function Bookings() {
  const call = useStaffApi();
  const [when, setWhen] = useState('upcoming');
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useLoad('/admin/booking-requests', { when, status }, [when, status]);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  async function deleteBooking(id) {
    setBusy(id);
    setActionError('');
    try {
      await call(`/admin/booking-requests/${id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      reload();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function setBookingStatus(id, next) {
    setBusy(id);
    setActionError('');
    try {
      await call(`/admin/booking-requests/${id}`, { method: 'PATCH', body: { status: next } });
      reload();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <div className="plank big flat portal-toolbar">
        <div>
          <label htmlFor="bk-when">Show</label>
          <select id="bk-when" value={when} onChange={(e) => setWhen(e.target.value)}>
            <option value="upcoming">Upcoming events</option>
            <option value="past">Past events</option>
            <option value="all">All</option>
          </select>
        </div>
        <div>
          <label htmlFor="bk-status">Status</label>
          <select id="bk-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="new">New</option>
            <option value="confirmed">Confirmed</option>
            <option value="declined">Declined</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <button type="button" className="btn sm" onClick={reload}>
          Refresh
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {actionError && <p className="error">{actionError}</p>}
      {loading && !data && <p className="muted">Loading…</p>}
      {data && data.booking_requests.length === 0 && <p className="muted center plank big flat">No booking requests here.</p>}

      <ul className="booking-list">
        {data?.booking_requests.map((b) => (
          <li key={b.id} className="plank big booking">
            <div className="booking-top">
              <div>
                <div className="booking-when chalk-yellow">
                  {niceDate(b.event_date)} · {niceTime(b.start_time)}
                </div>
                <div className="booking-what">
                  {eventTypeLabel(b.event_type)} · <strong>{b.party_size}</strong> people
                </div>
              </div>
              <span className={`pill ${STATUS_COLOR[b.status]}`}>{b.status}</span>
            </div>
            <div className="booking-contact">
              {b.contact_name ? (
                <>
                  <strong>{b.contact_name}</strong> · <a href={`mailto:${b.contact_email}`}>{b.contact_email}</a>
                  {b.contact_phone && (
                    <>
                      {' '}
                      · <a href={`tel:${b.contact_phone.replace(/[^0-9+]/g, '')}`}>{b.contact_phone}</a>
                    </>
                  )}
                </>
              ) : (
                <span className="muted">Contact details removed (90-day privacy rule).</span>
              )}
            </div>
            {b.notes && <p className="booking-notes">“{b.notes}”</p>}
            <div className="booking-actions">
              {b.status !== 'confirmed' && (
                <button type="button" className="btn sm green" disabled={busy === b.id} onClick={() => setBookingStatus(b.id, 'confirmed')}>
                  Confirm
                </button>
              )}
              {b.status !== 'declined' && (
                <button type="button" className="btn sm" disabled={busy === b.id} onClick={() => setBookingStatus(b.id, 'declined')}>
                  Decline
                </button>
              )}
              {b.status === 'confirmed' && (
                <button type="button" className="btn sm" disabled={busy === b.id} onClick={() => setBookingStatus(b.id, 'cancelled')}>
                  Cancel
                </button>
              )}
              {b.status !== 'new' && (
                <button type="button" className="btn sm" disabled={busy === b.id} onClick={() => setBookingStatus(b.id, 'new')}>
                  Back to new
                </button>
              )}
              {confirmDelete === b.id ? (
                <>
                  <button type="button" className="btn sm pink" disabled={busy === b.id} onClick={() => deleteBooking(b.id)}>
                    Yes, delete it
                  </button>
                  <button type="button" className="btn sm" onClick={() => setConfirmDelete(null)}>
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" className="btn sm pink" onClick={() => setConfirmDelete(b.id)}>
                  Delete
                </button>
              )}
              <span className="muted small booking-meta">
                Sent {new Date(b.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                {b.handled_by_name && ` · last handled by ${b.handled_by_name}`}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
