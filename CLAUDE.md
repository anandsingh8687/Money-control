# Claude guidance

Read [AGENTS.md](AGENTS.md) first and follow it: it is the contract for every person and agent working here.

The short version:

1. Start every session by reading `docs/CONTEXT.md`, then `docs/STATUS.md`, then `docs/SPEC.md`.
2. End every session by adding a dated entry to the *Session log* in `docs/CONTEXT.md` and updating
   `docs/STATUS.md`. CI fails a code change that does not touch `docs/CONTEXT.md`.
3. Never commit personal data, partner data, the partner's link or any key. The repository is public.
4. Never name the partner platform in anything a customer sees, and never make a claim on the banned list
   in `packages/core/src/copy.ts`.
5. `npm test && npm run typecheck && npm run lint && npm run build` before every push.
