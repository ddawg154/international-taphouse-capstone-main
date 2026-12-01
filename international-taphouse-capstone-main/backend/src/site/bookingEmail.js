// Emails staff when someone sends the "Book an Event" form.
//
// Settings (backend/.env):
//   BOOKING_EMAIL_TO   where requests go (default itaprsaylor@gmail.com)
//   SMTP_USER          the Gmail address that sends them
//   SMTP_PASS          a Gmail *app password* for that account (not its normal password)
//   SMTP_HOST / SMTP_PORT   optional, default smtp.gmail.com / 465
//
// With SMTP_USER or SMTP_PASS blank, emails are off and bookings are only saved
// (staff still see them under Staff Login → Bookings). A failed email never
// stops a booking from being saved; the error is printed in the server window.

const EVENT_LABELS = {
  birthday: 'Birthday',
  private_party: 'Private party',
  work_event: 'Work event',
  group_outing: 'Group outing',
  fundraiser: 'Fundraiser',
  other: 'Something else',
};

function niceDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

function niceTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function bookingEmailText(b, id) {
  const lines = [
    'A new event request came in from the iTap website.',
    '',
    `Event:       ${EVENT_LABELS[b.event_type] ?? b.event_type}`,
    `Date:        ${niceDate(b.event_date)}`,
    `Start time:  ${niceTime(b.start_time)}`,
    `Party size:  ${b.party_size}`,
    '',
    `Name:        ${b.contact_name}`,
    `Email:       ${b.contact_email}`,
    `Phone:       ${b.contact_phone ?? '(not given)'}`,
    '',
    'Notes:',
    b.notes ? b.notes : '(none)',
    '',
    '---',
    `Request #${id}. Reply to this email to answer ${b.contact_name} directly.`,
    'To mark it confirmed or declined: website → Staff Login → Bookings.',
  ];
  return lines.join('\n');
}

export function bookingEmailSubject(b) {
  return `New event request: ${EVENT_LABELS[b.event_type] ?? 'Event'}, ${niceDate(b.event_date)} (${b.party_size} people)`;
}

// Returns send(booking, id) → Promise, or null when email isn't set up.
export function createBookingNotifier(config) {
  const { to, user, pass, host, port } = config.bookingEmail;
  if (!to || !user || !pass) {
    console.log('Booking emails: OFF (set SMTP_USER and SMTP_PASS in backend/.env to turn them on).');
    return null;
  }
  console.log(`Booking emails: ON, sending to ${to}.`);

  let transport = null;
  async function getTransport() {
    if (transport) return transport;
    let nodemailer;
    try {
      nodemailer = (await import('nodemailer')).default;
    } catch {
      throw new Error('The "nodemailer" package is missing. Run "npm install" in backend/.');
    }
    transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
    return transport;
  }

  return async function send(booking, id) {
    const t = await getTransport();
    await t.sendMail({
      from: `"iTap Website" <${user}>`,
      to,
      replyTo: `"${booking.contact_name.replace(/["\r\n]/g, '')}" <${booking.contact_email}>`,
      subject: bookingEmailSubject(booking),
      text: bookingEmailText(booking, id),
    });
  };
}
