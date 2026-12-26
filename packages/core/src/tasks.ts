import type { Observation, TaskDefinition, TaskId } from './types.js';

export const TEST_IDENTITY = {
  name: 'Agent Ready Test',
  email: 'agent-test@example.com',
  password: 'AgentReady-Test-123',
};

export const TASKS: Record<TaskId, TaskDefinition> = {
  'find-pricing': {
    id: 'find-pricing',
    title: 'Find pricing',
    goal: 'Find the page that lists this product\'s prices or plans. Say done once you are on it.',
    humanBaselineSteps: 2,
    blockFormSubmits: false,
  },
  'sign-up': {
    id: 'sign-up',
    title: 'Sign up',
    goal: `Open the sign-up / create account form and fill it in with name "${TEST_IDENTITY.name}", email "${TEST_IDENTITY.email}" and password "${TEST_IDENTITY.password}". Do NOT submit the form: say done once every one of these fields that the form shows is filled. Forms often ask for the rest, such as the password, on a later page: do not look for fields that are not shown.`,
    humanBaselineSteps: 4,
    blockFormSubmits: true,
  },
  'add-to-cart': {
    id: 'add-to-cart',
    title: 'Add to cart / start trial',
    goal: 'If this is a shop, add any product to the cart and open the cart. If it is a software product, open the start-free-trial or get-started flow. Never enter payment details. Say done once you see the cart or the trial form.',
    humanBaselineSteps: 3,
    blockFormSubmits: true,
  },
};

export const DEFAULT_TASKS: TaskId[] = ['find-pricing', 'sign-up', 'add-to-cart'];

const AMOUNT = /(\$|€|£|₹)\s?\d|\d\s?(\$|€|£|₹)|\b(usd|eur|inr|rs\.?)\s?\d/gi;

const SIGNUP = /sign[-_ ]?up|register|create[-_ ](an |your )?account|get[-_ ]started|start (your )?(free )?trial|try (it )?(for )?free|join (for free|now|today)/i;

// One form for both new and returning users, opened as a pop-up: an email field, no password, "Continue with email".
const isSharedAccountForm = (obs: Observation) =>
  !!obs.popup && obs.elements.some((e) => e.type === 'email') && !obs.elements.some((e) => e.type === 'password') && obs.elements.some((e) => /^continue with (e-?mail|google)/i.test(e.name));

// Checks the page itself, so an agent that says "done" too early is not counted as a success.
export function verifyTask(task: TaskId, obs: Observation, filledInputs: Set<string>): boolean {
  const url = obs.url.toLowerCase();
  const head = `${obs.title} ${url}`.toLowerCase();
  const text = obs.text.toLowerCase();
  switch (task) {
    case 'find-pricing':
    {
      const amounts = obs.text.match(AMOUNT)?.length ?? 0;
      if (/pricing|plans|price/.test(head)) return amounts > 0 || /contact (sales|us)|custom pricing/.test(text);
      return amounts >= 2 && /\b(pricing|plans)\b/.test(text.slice(0, 600)) && /per (month|user|seat|year)|\/\s?(mo|month|yr|year|user)\b/.test(text);
    }
    case 'sign-up': {
      const hasPassword = obs.elements.some((e) => e.type === 'password');
      // A newsletter box is not a sign-up form.
      const onSignupPage = SIGNUP.test(head) || isSharedAccountForm(obs) || (obs.frames ?? []).some((f) => SIGNUP.test(f)) || obs.elements.some((e) => SIGNUP.test(e.name));
      if (!onSignupPage) return false;
      // Email-first flows show the password step only after submitting, which we never do.
      return filledInputs.has('email') && (filledInputs.has('password') || filledInputs.has('name') || !hasPassword);
    }
    case 'add-to-cart':
      return (
        isSharedAccountForm(obs) ||
        // Many sites open the sign-up form as a pop-up and keep the same address.
        (!!obs.popup && obs.elements.some((e) => e.type === 'email') && [...(obs.frames ?? []), ...obs.elements.map((e) => e.name)].some((s) => SIGNUP.test(s))) ||
        /cart|basket|bag|checkout|trial|sign[-_]?up|register|get[-_]?started|create[-_]?account|onboarding|join|start/.test(url) ||
        /added to (your )?(cart|bag|basket)|your (cart|bag|basket)|shopping cart|start your (free )?trial/.test(text)
      );
  }
}
