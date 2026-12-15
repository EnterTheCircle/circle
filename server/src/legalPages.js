/** Public HTML Privacy / Terms for App Store review (hosted on the API origin). */

const CSS = `
  :root { color-scheme: dark; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: #0B0B0B;
    color: #F4F0E8;
    line-height: 1.55;
  }
  main { max-width: 40rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  h1 { font-size: 1.75rem; margin: 0 0 0.35rem; letter-spacing: -0.02em; }
  .updated { color: #6F6A64; font-size: 0.85rem; margin-bottom: 1.75rem; }
  h2 {
    color: #D6B477;
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin: 1.5rem 0 0.4rem;
  }
  p { color: #A39E96; margin: 0 0 0.75rem; font-size: 0.98rem; }
  a { color: #D6B477; }
`;

function page(title, updated, sections) {
  const blocks = sections
    .map(
      (s) => `<h2>${s.title}</h2>\n<p>${s.body}</p>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title} · Circle</title>
<style>${CSS}</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p class="updated">Last updated · ${updated}</p>
  ${blocks}
</main>
</body>
</html>`;
}

export const PRIVACY_HTML = page('Privacy Policy', 'December 2026', [
  {
    title: 'What we collect',
    body: 'Phone number (account key), optional email, name, date of birth (age check only), profile photo, city, profession, interests, Open to topics, device contacts you choose to share for matching, push notification tokens, and usage events needed to run Circle Pulse and intros.',
  },
  {
    title: 'How we use it',
    body: 'To create your account, confirm you are 18+, show people you know, power warm introductions, deliver Circle Pulse and push alerts, and keep the product secure. We do not sell your personal data.',
  },
  {
    title: 'Who can see what',
    body: 'Direct Circle connections see more of your profile. Date of birth is never shown to other members. Friends-of-friends follow your privacy toggles (including Ghost mode). Pulse stays between participants. Contact details you type in a Pulse are shared only with that person.',
  },
  {
    title: 'Retention &amp; deletion',
    body: 'You can delete your account anytime in Profile → Delete account. That removes your profile, sessions, Circle links, Known links, intros, Pulse, and push tokens from our systems.',
  },
  {
    title: 'Contact',
    body: 'Questions about privacy: <a href="mailto:surya.khannaa@gmail.com">surya.khannaa@gmail.com</a>',
  },
]);

export const TERMS_HTML = page('Terms of Use', 'December 2026', [
  {
    title: 'The product',
    body: 'Circle helps you see real-world connections and ask for warm introductions. Reach-out happens in Circle Pulse — warm intros, no cold email or cold pitches.',
  },
  {
    title: 'Your account',
    body: 'You must use a phone number you control and be at least 18. Keep your login secure. You are responsible for content you send in Pulse and intro requests.',
  },
  {
    title: 'Acceptable use',
    body: 'No spam, harassment, scraping, impersonation, or attempts to bypass privacy or Pulse gating. We may suspend accounts that break these rules.',
  },
  {
    title: 'Availability',
    body: 'Circle is provided as-is. Features may change. We are not liable for missed introductions or third-party actions.',
  },
  {
    title: 'Contact',
    body: 'Questions: <a href="mailto:surya.khannaa@gmail.com">surya.khannaa@gmail.com</a>',
  },
]);

/** Canonical public URLs (domain: khannalabs.app). API also serves /privacy|/terms as fallback. */
export const LEGAL_PRIVACY_URL = 'https://khannalabs.app/privacy';
export const LEGAL_TERMS_URL = 'https://khannalabs.app/terms';
