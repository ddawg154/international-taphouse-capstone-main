import { useState } from 'react';
import { api } from '../lib/api.js';
import { EVENT_TYPES, SITE, eventTypeLabel, useTitle } from '../lib/site.js';

// Today's date in Columbia, for the date picker's minimum.
function todayCentral() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}

// A ready-to-send email to the bar, filled in with whatever is in the form so far.
function bookingMailto(f) {
  const blank = '____';
  const date = f.event_date
    ? new Date(`${f.event_date}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : '';
  const time = f.start_time
    ? new Date(`2000-01-01T${f.start_time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : '';
  const subject = `Event request${date ? ` for ${date}` : ''}`;
  const body = [
    'Hi iTap,',
    '',
    "I'd like to book an event at International Tap House Columbia.",
    '',
    `Kind of event: ${f.event_type ? eventTypeLabel(f.event_type) : blank}`,
    `Date: ${date || blank}`,
    `Start time: ${time || blank}`,
    `Party size: ${f.party_size || blank}`,
    '',
    `Name: ${f.contact_name || blank}`,
    `Phone: ${f.contact_phone || blank}`,
    '',
    'Anything else:',
    f.notes || '',
    '',
    'Thanks!',
  ].join('\r\n');
  return `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const EMPTY = {
  event_date: '',
  start_time: '',
  party_size: '',
  event_type: '',
  contact_name: '',
  contact_email: '',
  contact_phone: '',
  notes: '',
  website: '',
};

export function Book() {
  useTitle('Book an Event');
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const [message, setMessage] = useState('');
  const min = todayCentral();

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function check() {
    const e = {};
    if (!form.event_date) e.event_date = 'Pick a date';
    else if (form.event_date < min) e.event_date = 'Pick today or a later date';
    if (!form.start_time) e.start_time = 'Pick a start time';
    const size = Number(form.party_size);
    if (!Number.isInteger(size) || size < 1) e.party_size = 'How many people?';
    else if (size > 500) e.party_size = 'For more than 500 people, email us';
    if (!form.event_type) e.event_type = 'Pick the kind of event';
    if (!form.contact_name.trim()) e.contact_name = 'Your name, please';
    if (!/^\S+@\S+\.\S+$/.test(form.contact_email.trim())) e.contact_email = 'A valid email, so we can reply';
    if (form.contact_phone.trim() && !/^[0-9+().\-\s]{7,30}$/.test(form.contact_phone.trim())) {
      e.contact_phone = 'Numbers only, like (573) 555-0123';
    }
    return e;
  }

  async function submit(e) {
    e.preventDefault();
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`book-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setStatus('sending');
    setMessage('');
    try {
      await api('/booking-requests', {
        method: 'POST',
        body: {
          event_date: form.event_date,
          start_time: form.start_time,
          party_size: Number(form.party_size),
          event_type: form.event_type,
          contact_name: form.contact_name.trim(),
          contact_email: form.contact_email.trim(),
          contact_phone: form.contact_phone.trim() || null,
          notes: form.notes.trim() || null,
          ...(form.website ? { website: form.website } : {}),
        },
      });
      setStatus('sent');
    } catch (err) {
      setStatus('idle');
      setErrors(err.fields ?? {});
      setMessage(err.message);
    }
  }

  const field = (name, label, input, hint) => (
    <div className={`field ${errors[name] ? 'has-error' : ''}`}>
      <label htmlFor={`book-${name}`}>{label}</label>
      {input}
      {hint && !errors[name] && <span className="hint">{hint}</span>}
      {errors[name] && (
        <span className="field-error" id={`book-${name}-err`}>
          {errors[name]}
        </span>
      )}
    </div>
  );
  const aria = (name) => ({ id: `book-${name}`, 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `book-${name}-err` : undefined });

  if (status === 'sent') {
    return (
      <div className="narrow">
        <h1 className="plank header-plank">
          Request <span className="amp">Sent!</span>
        </h1>
        <div className="plank big">
          <p className="chalk-green" style={{ fontFamily: 'var(--font-marker)', fontSize: 26 }}>
            Thanks, {form.contact_name.split(' ')[0]}!
          </p>
          <p>
            We got your request for <strong>{form.party_size}</strong> people on{' '}
            <strong>{new Date(`${form.event_date}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</strong>.
            Someone from iTap will reach out at <strong>{form.contact_email}</strong> to confirm. Your event isn't
            booked until we confirm it.
          </p>
          <button
            type="button"
            className="btn yellow mt"
            onClick={() => {
              setForm(EMPTY);
              setStatus('idle');
            }}
          >
            Send another request
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cols book-cols">
      <section>
        <h1 className="plank header-plank">
          Book an <span className="amp">Event</span>
        </h1>
        <form className="plank big flat book-form" onSubmit={submit} noValidate>
          <p className="muted">
            Send us the details and iTap staff will get back to you to confirm. No payment is taken online.
          </p>

          <fieldset>
            <legend className="chalk-yellow">The event</legend>
            <div className="grid-2">
              {field('event_date', 'Date', <input type="date" min={min} value={form.event_date} onChange={set('event_date')} {...aria('event_date')} />)}
              {field('start_time', 'Start time', <input type="time" value={form.start_time} onChange={set('start_time')} {...aria('start_time')} />)}
              {field(
                'party_size',
                'Party size',
                <input type="number" inputMode="numeric" min="1" max="500" placeholder="e.g. 20" value={form.party_size} onChange={set('party_size')} {...aria('party_size')} />,
              )}
              {field(
                'event_type',
                'Kind of event',
                <select value={form.event_type} onChange={set('event_type')} {...aria('event_type')}>
                  <option value="">Choose one…</option>
                  {EVENT_TYPES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>,
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend className="chalk-yellow">How to reach you</legend>
            <div className="grid-2">
              {field('contact_name', 'Your name', <input type="text" autoComplete="name" maxLength={100} value={form.contact_name} onChange={set('contact_name')} {...aria('contact_name')} />)}
              {field(
                'contact_email',
                'Email',
                <input type="email" autoComplete="email" inputMode="email" maxLength={200} value={form.contact_email} onChange={set('contact_email')} {...aria('contact_email')} />,
              )}
              {field(
                'contact_phone',
                'Phone (optional)',
                <input type="tel" autoComplete="tel" maxLength={30} value={form.contact_phone} onChange={set('contact_phone')} {...aria('contact_phone')} />,
              )}
            </div>
            {field(
              'notes',
              'Anything else? (optional)',
              <textarea rows={4} maxLength={1000} placeholder="Space you'd like, what you're celebrating, questions…" value={form.notes} onChange={set('notes')} {...aria('notes')} />,
            )}
          </fieldset>

          {/* Spam trap: hidden from people, filled in by bots. */}
          <div className="hp" aria-hidden="true">
            <label htmlFor="book-website">Website</label>
            <input id="book-website" type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
          </div>

          {message && (
            <p className="error" role="alert">
              {message}
            </p>
          )}
          <button className="btn yellow block mt" type="submit" disabled={status === 'sending'}>
            {status === 'sending' ? 'Sending…' : 'Send request'}
          </button>
        </form>
      </section>

      <aside>
        <h2 className="plank header-plank">Good to know</h2>
        <div className="plank big">
          <ul className="plain-list">
            <li>This is a request. Your date is held once staff confirm it with you.</li>
            <li>
              Questions? Email <a href={bookingMailto(form)}>{SITE.email}</a>.
            </li>
          </ul>
        </div>

        <h2 className="plank header-plank mt">
          Rather <span className="amp">email?</span>
        </h2>
        <div className="plank big">
          <p>
            Click below and your email app opens a message to <strong>{SITE.email}</strong> with a booking template
            ready to fill in. Anything you've already typed in the form is filled in for you.
          </p>
          <a className="btn pink block mt" href={bookingMailto(form)}>
            Email {SITE.email}
          </a>
        </div>
      </aside>
    </div>
  );
}
