# AGENTS.md

This is a personal-use project integrating AtCoder with VS Code through two extensions. Optimize for a pleasant daily workflow, simplicity, and development velocity.

## Working in this repository

- Use README.md for product context, ARCHITECTURE.md for the current design, and relevant GitHub issues for direction.
- Treat plans, MVP boundaries, and architectural details as evolving guidance. Make reasonable implementation decisions independently and adjust them when a simpler approach emerges.
- Target Windows Chromium with VS Code connected to WSL 2. Keep files, Python execution, and C++ compilation and execution in the WSL distribution that hosts the workspace.
- Prefer a small working increment over exhaustive completeness. Avoid premature abstractions, infrastructure, and ceremony.
- Keep changes reasonably focused; related improvements are welcome when they simplify the project.
- Write all source code comments in English. Otherwise, follow sensible existing conventions.

## Product priorities

- The objective is to solve more problems and develop reusable competitive programming libraries, not to maximize extension features.
- Keep the initial release focused on the existing MVP: problem opening, language switching, temporary and selective persistent storage, local sample testing, and manual submission. Later enhancements must not block v0.1.0.
- Prioritize VS Code initiated submission and prepare-only code reflection after the initial release. Library usage and on-demand bundling are the next major improvements. Structured learning backlog metadata is optional; the existing archive is sufficient until real usage demonstrates a need.
- Real-time source synchronization is an implementation choice, not a product requirement. Keep it while it works well, and simplify or replace it when doing so makes submission or bundling easier. Do not refactor it merely for architectural purity.
- Keep editable source and generated submission artifacts separate. Never overwrite an editor buffer or source file with bundled output. Prefer an existing bundler and on-demand generation; use temporary artifacts only as needed.
- Default to temporary practice drafts. Preserve valuable code selectively for offline reuse; keep optional structured learning metadata separate from source files.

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
- Use the official AtCoder UI and existing browser session for authentication, CAPTCHA, and submission. A single explicit user-initiated Submit action in VS Code may be delegated to the official browser form, subject to the applicable rules and verified UI behavior. Do not implement unattended, scheduled, bulk, or automatically retried submissions, CAPTCHA bypass or automatic solving, or direct submission that circumvents the official workflow.
- Keep a prepare-only operation available when implementing VS Code initiated submission. If authentication or CAPTCHA requires attention, allow the user to complete it through the normal browser UI. Validate the target problem, language, and prepared code before submission; prevent duplicate requests and never automatically retry an uncertain submission outcome.

## Handoff

Briefly summarize meaningful changes, important design decisions, verification actually performed, and remaining issues. Update documentation when it materially helps future work; use ADRs only when the reasoning is worth preserving. Avoid unnecessary process and reporting.
