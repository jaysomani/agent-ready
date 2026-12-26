export const TITLES: Record<string, string> = { 'find-pricing': 'Find pricing', 'sign-up': 'Sign up', 'add-to-cart': 'Add to cart / start trial' };
export const SHORT_TITLES: Record<string, string> = { 'find-pricing': 'Pricing', 'sign-up': 'Sign up', 'add-to-cart': 'Trial or cart' };
export const REASONS: Record<string, string> = {
  captcha: 'Blocked by a captcha', 'cookie-banner': 'Stuck behind a cookie banner', 'modal-trap': 'Trapped by a pop-up',
  'element-not-found': 'Could not click what it needed', loop: 'Went in circles', timeout: 'Ran out of steps or time',
  'gave-up': 'Gave up', 'navigation-error': 'Page failed to load', 'provider-error': 'Model error (not the site\'s fault)',
  'not-verified': 'Thought it was done, but was not',
};

export const scoreColor = (score: number | null) => (score == null ? 'var(--muted)' : score >= 80 ? 'var(--ok)' : score >= 50 ? 'var(--warn)' : 'var(--bad)');

// What a site owner can do about it, by blocker or by the reason an attempt failed.
export const FIXES: Record<string, { problem: string; fix: string }> = {
  captcha: { problem: 'A human check stops the agent', fix: 'Show the check when a form is sent, not when a page opens. Allow the agents you want to serve.' },
  'cookie-wall': { problem: 'A cookie banner covers the page', fix: 'Use a small banner that leaves the page usable, with a plain “Reject” button.' },
  'modal-trap': { problem: 'A pop-up has no clear way out', fix: 'Give every pop-up a real close button with a label.' },
  'unlabeled-buttons': { problem: 'Some buttons have no name', fix: 'Add text or an aria-label to icon buttons. Without one, an agent reads “no label”.' },
  'element-not-found': { problem: 'The agent could not click what it chose', fix: 'Do not open pop-ups over the page by themselves, and keep buttons in place while the page loads.' },
  loop: { problem: 'The agent went in circles', fix: 'Make every click change something it can read: the address, the title or a message.' },
  timeout: { problem: 'It took too many steps', fix: 'Link to pricing and sign-up straight from the top of the home page.' },
  'not-verified': { problem: 'The agent thought it was done', fix: 'Use clear page titles and headings, such as “Pricing” or “Create your account”.' },
};
