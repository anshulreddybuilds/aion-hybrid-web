# AION Hybrid Web (Ghost-Math)

## Session rules
- **Read the handoff first:** it lives on the `notes` branch, not on `main` (`git show origin/notes:HANDOFF.md`). Don't redo what it records.
- **Check for an existing repo, package or skill before building anything new.**
- **Run tests through rtk, and report failures only** (e.g. `rtk node tests/ghost.test.mjs`); quote the real summary line.
- **Read only the lines you need** (offset/limit, grep first). No whole-file dumps of the big bundles (`public/hybrid.bundle.js`).
- **At 60% context:** update `HANDOFF.md` on the `notes` branch (Start here block + a dated section), then start a fresh session.
- **Before writing any Firebase AI Logic or App Check code, load the `firebase-ai-logic-basics` skill.**
- Commit locally only. No push, no deploy, never touch the live or preview site unless Anshul says so.
- Tool split: Claude Code leads, Codex CLI (`codex exec -s read-only`) reviews every fix before commit, Cursor CLI (`%LOCALAPPDATA%\cursor-agent\agent.cmd`) does small edits and UI polish.
