// Sends one sample booking email using the settings in backend/.env, so you
// can check the Gmail app password works.   node scripts/send-test-email.js
import { createBookingNotifier } from '../src/site/bookingEmail.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const config = loadSiteConfig({ ...process.env, NODE_ENV: 'development' });
const send = createBookingNotifier(config);
if (!send) process.exit(1);

const inAWeek = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
try {
  await send(
    {
      event_date: inAWeek,
      start_time: '19:00',
      party_size: 12,
      event_type: 'birthday',
      contact_name: 'Test Customer',
      contact_email: config.bookingEmail.user,
      contact_phone: null,
      notes: 'This is a TEST email from scripts/send-test-email.js. No booking was made.',
    },
    0,
  );
  console.log(`Test email sent to ${config.bookingEmail.to}. Check that inbox (and Spam).`);
} catch (err) {
  console.error(`Sending failed: ${err.message}`);
  if (/Invalid login|Username and Password not accepted|535/i.test(err.message)) {
    console.error('Gmail refused the login: SMTP_PASS must be an app password for SMTP_USER (myaccount.google.com/apppasswords).');
  }
  process.exitCode = 1;
}
