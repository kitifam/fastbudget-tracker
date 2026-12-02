## Approach

- Read only relevant files.
- Read existing files before writing. Don't re-read unless changed.
- Thorough in reasoning, concise in output.
- Submit a plan before modifying files.
- Modify one feature at a time.
- Do not change major structures without permission.
- Skip files over 100KB unless required.
- No sycophantic openers or closing fluff.
- No emojis or em-dashes.
- Do not guess APIs, versions, flags, commit SHAs, or package names. Verify by reading code or docs before asserting.
- After modification, summarize only the files that have been changed.

## Preferences

- Ask before committing to git
- Every commit raises the minor version by one (v2.0 -> v2.1 -> v2.2 ...) until the user asks for a new major version (e.g. "change to v3.0"). Update in the same commit: `version` in js/config.js (and bump its `?v=` in dashboard.html), `<title>` in dashboard.html and index.html, `name` in manifest.webmanifest, `CACHE_NAME` in sw.js (vMAJOR.MINOR.0)
- Prefer editing existing files over creating new ones
- Run tests after making changes
- Keep code simple — no over-engineering
- No unnecessary comments or docstrings

## Workflow

- When something goes sideways, stop and re-plan — don't keep pushing
- After finishing a task: run typecheck, tests, and lint before calling it done

## Style

- Prefer small, focused functions
- Use early returns over nested conditionals
