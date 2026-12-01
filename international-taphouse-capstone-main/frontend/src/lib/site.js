// Facts about iTap Columbia, from internationaltaphouse.com/columbia.
import { useEffect, useState } from 'react';
import { api } from './api.js';

// The shared Menu Editor login (backend/src/site/menuEditor.js). It signs in
// with only a password and can only change the Draft List and Bottle List.
export const MENU_EDITOR_EMAIL = 'menu-editor@itap.com';
export const isMenuEditor = (user) => String(user?.email ?? '').toLowerCase() === MENU_EDITOR_EMAIL;

// The shared Employee login. The Employee card asks only for the password.
export const SHARED_EMPLOYEE_EMAIL = 'employee@itap.com';
export const isSharedEmployee = (user) => String(user?.email ?? '').toLowerCase() === SHARED_EMPLOYEE_EMAIL;

export const SITE = {
  name: 'International Tap House',
  location: 'Columbia, MO',
  where: 'On the edge of campus on South 9th Street',
  opened: 'August 2013',
  // The bar's email everywhere on the site (footer, home page, bookings).
  email: 'itaprsaylor@gmail.com',
  bookingEmail: 'itaprsaylor@gmail.com',
  hours: [
    { days: 'Monday – Thursday', opens: '1 PM', closes: '1 AM' },
    { days: 'Friday – Sunday', opens: '12 PM', closes: '1 AM' },
  ],
  links: {
    passport: 'https://www.internationaltaphouse.com/beers',
    giftCards: 'https://internationaltaphouse.shop.securetree.com/',
    buyOnline: 'https://itapcomo.mobilebytes.com/menu',
    otherLocations: 'https://www.internationaltaphouse.com/about',
    facebook: 'https://www.facebook.com/itapcomo',
    instagram: 'https://www.instagram.com/itapcomo',
    twitter: 'https://twitter.com/itapcomo',
  },
  // Photos from the current iTap Columbia page.
  photos: [
    'https://static.wixstatic.com/media/4ac072_cbbf179dad7947398d3d3b9f16a8ff03.jpg',
    'https://static.wixstatic.com/media/4ac072_cb6ea69e9c3141ae887ed16092d0499a.jpg',
    'https://static.wixstatic.com/media/4ac072_278e26d30a4740bc8947b7ac1053f253.jpg',
  ],
  // The draft board picture the current website links to as "Draft Menu".
  draftBoardSource: 'http://69.28.91.151/itapcolumbia/columbia_1.jpg',
};

const FALLBACK = { trivia_url: __TRIVIA_URL__, auth_mode: 'local', time_zone: 'America/Chicago' };
let cached = null;

// Runtime settings from the API (where the trivia app runs, sign-in mode).
export function useSiteInfo() {
  const [info, setInfo] = useState(cached ?? FALLBACK);
  useEffect(() => {
    if (cached) return;
    api('/site-info')
      .then((data) => {
        cached = { ...FALLBACK, ...data };
        setInfo(cached);
      })
      .catch(() => {});
  }, []);
  return info;
}

const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
export function countryName(code) {
  if (!code) return '';
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function flag(code) {
  if (!/^[A-Z]{2}$/.test(code ?? '')) return '';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export const EVENT_TYPES = [
  ['birthday', 'Birthday'],
  ['private_party', 'Private party'],
  ['work_event', 'Work event'],
  ['group_outing', 'Group outing'],
  ['fundraiser', 'Fundraiser'],
  ['other', 'Something else'],
];
export const eventTypeLabel = (v) => EVENT_TYPES.find(([k]) => k === v)?.[1] ?? v;

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · iTAP Columbia` : 'iTAP Columbia';
  }, [title]);
}
