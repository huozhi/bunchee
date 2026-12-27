# Working on bunchee

## Pull requests

The title decides the label, and the label decides the section in the release notes. Start every title with one of these prefixes; a scope and `!` are allowed, as in `fix(css): ...`.

| Prefix                                                  | Label     | Section      |
| ------------------------------------------------------- | --------- | ------------ |
| `feat`, `feature`, `breaking`                           | `feature` | Features     |
| `fix`, `perf`, `refactor`, `enhance`, `improve`, `dx`   | `enhance` | Improvements |
| anything else, such as `docs`, `test`, `ci` and `chore` | none      | Misc         |

- The Release Drafter workflow adds the label when a pull request is opened or pushed to. Check that it did with `gh pr view <number> --json labels`.
- Add the label yourself with `gh pr edit <number> --add-label <label>` when it is missing. This is always needed for pull requests from forks, and after changing the prefix of a title without pushing again.
- The mapping lives in `.github/release-drafter.yml`. Update this table when you change it.

## Workflows

- Do not use `pull_request_target`. GitHub blocks it on public repositories by default, and the run ends in `startup_failure` before any job starts. Use `pull_request`.
- A `startup_failure` has no logs, and running it again does not help. The reason is in the annotations on the page of the run.

## Before pushing

Run `pnpm typecheck` and `pnpm test`. For changes to the build output, also run `pnpm build && pnpm test:post`.
