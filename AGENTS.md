# AGENTS.md

This is a personal-use project integrating AtCoder with VS Code through two extensions. Optimize for a pleasant daily workflow, simplicity, and development velocity.

## Working in this repository

- Use README.md for product context, ARCHITECTURE.md for the current design, and relevant GitHub issues for direction.
- Treat plans, MVP boundaries, and architectural details as evolving guidance. Make reasonable implementation decisions independently and adjust them when a simpler approach emerges.
- Target Windows Chromium with VS Code connected to WSL 2. Keep files, Python execution, and C++ compilation and execution in the WSL distribution that hosts the workspace.
- Prefer a small working increment over exhaustive completeness. Avoid premature abstractions, infrastructure, and ceremony.
- Keep changes reasonably focused; related improvements are welcome when they simplify the project.
- Write all source code comments in English. Otherwise, follow sensible existing conventions.

## Verification

- Tests are a means of verification, not the objective. Optimize for correct, useful behavior rather than green checks or coverage metrics.
- Choose verification proportional to the change and its risks: targeted tests, type checks, builds, or manual smoke tests as appropriate.
- Do not routinely run the entire regression suite or add tests solely to satisfy a checklist. Broader checks are useful when the impact is broad or before a release.
- Give particular attention to data loss, accidental overwrites, problem/language isolation, and authentication.
- Do not weaken meaningful assertions, hard-code answers, or distort behavior merely to make tests pass.
- If verification is expensive or unavailable, use a practical alternative where possible and state important unverified behavior. Never claim checks were run when they were not.

## Boundaries

- Protect user code, including unsaved edits, when switching languages, migrating storage, or cleaning temporary files. Never silently overwrite conflicting data or automatically delete persistent files.
- Keep automatic cleanup opt-in and confined to expired drafts in extension-managed storage. Skip drafts still in use and verify paths before deletion.
- Keep extension communication local and authenticated. Validate untrusted messages and paths, avoid arbitrary command execution, and protect credentials and pairing tokens.
- Use the official AtCoder UI for authentication, CAPTCHA, and manual submission. Do not implement CAPTCHA bypass or automatic submission.

## Handoff

Briefly summarize meaningful changes, important design decisions, verification actually performed, and remaining issues. Update documentation when it materially helps future work; use ADRs only when the reasoning is worth preserving. Avoid unnecessary process and reporting.
