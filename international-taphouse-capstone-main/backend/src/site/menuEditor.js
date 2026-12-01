// The shared "Menu Editor" login. It signs in with just a password on its own
// screen and can only add, edit, and remove drinks (Draft List, Bottle List):
// the beer and tap routes. Bookings, analytics, staff accounts, and password
// changes are blocked for it below.
import { forbidden } from '../lib/errors.js';

export const MENU_EDITOR_EMAIL = 'menu-editor@itap.com';

export const isMenuEditor = (user) => String(user?.email ?? '').toLowerCase() === MENU_EDITOR_EMAIL;

export function blockMenuEditor(req, res, next) {
  if (isMenuEditor(req.staffUser)) return next(forbidden('The Menu Editor login can only change the drink lists'));
  return next();
}

// The shared Employee login: the Employee card on the sign-in page asks only
// for the password and signs in as this account.
export const SHARED_EMPLOYEE_EMAIL = 'employee@itap.com';
