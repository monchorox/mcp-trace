# Contributing to mcp-trace

Thanks for contributing to `mcp-trace`! The project has **zero runtime dependencies** and runs on Node.js 20+.

## Local Setup

```bash
npm install
npm run typecheck
npm test
```

## Pull Request Guidelines

- Pick an open, unassigned issue (especially `good first issue` or `help wanted`) and comment `/assign` before opening a PR so the bot assigns it to you.
- To give more people a chance to contribute, please take **one `good first issue` at a time** per contributor.
- Keep runtime dependencies at zero unless discussed in an issue first.
- Include tests in `test/` and verify `npm run typecheck` and `npm test` pass cleanly.
- Reference the issue in your commit or PR body (e.g. `Fixes #1`).
