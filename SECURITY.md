# Security

Countersign is a hackathon project. The public demo uses made-up companies and test money, and it is not ready to handle real
payments, mainly because it has no sign-in yet.

## Reporting a problem

Please report it privately with "Report a vulnerability" on the repository's Security tab. If you don't see that button, open an
issue that says only that you found a security problem, without the details, and we will arrange a private way to talk.

Tell us what you did, what happened and what you expected. The most useful reports show one of these:

- money moving to a new account while only one party is lying
- a way for the agent side to reach the bank, the mailbox or an approval
- text in an email reaching the Planner, or being obeyed
- one visitor seeing or changing another visitor's practice company
- a journal entry changed without the check noticing
- a key or secret in the code, the logs or a page

You are welcome to attack your own practice company on the public demo. Please don't flood the site, since everyone shares one
test bank and one model budget, and don't try to reach other visitors' data.

## Already known

These are limits of the design or of the demo, so they are not new findings:

- Two parties working together can beat the rule, such as a stolen mailbox and a stolen phone.
- Anyone in the demo can act as any employee of their own practice company.
- One employee can get a real vendor paid too early by signing for work that was not done.
- The evidence rule can be switched off in a practice company, on purpose, to show what happens without it.
- Someone who holds the server's own secrets can do anything the server can.

## How secrets are handled

- Keys come from environment variables. `.env` files are ignored by git, and `.env.example` holds no values.
- The app ignores any Stripe key that is not a test key.
- The `/api/vault` routes need a shared key and refuse every call when none is set.
- Bank accounts are stored as the last four digits and a fingerprint. The text of an email is stored as it arrived.
