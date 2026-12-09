# Contributing

Issues are optional and are not prerequisites for implementation, pull requests, or integration.
Record the problem, scope, and acceptance criteria in the task or pull request when no issue is used.
Use the bug report or change request template in `.github/ISSUE_TEMPLATE/`.
Check open issues and pull requests for overlapping work before editing shared files.
Keep one writer per shared resource and preserve unrelated changes.
Record a material assumption with the result so the reviewer can evaluate it from the pull request alone.

## Verification

Use the [verification map](docs/verification.md) to choose checks and evidence for the affected consumer.
Keep generated and vendored material out of mechanical prose edits.
Review changed links and rendered human-facing documentation.

Record exact commands, exit statuses, observed results, and material limitations.
Keep failed and unrun checks distinct from passing evidence.
Reuse passing checks only when relevant behavior, inputs, configuration, and tools remain unchanged.

## Commits And Pull Requests

Create a feature branch from the current named base branch.
Never push directly to protected branches or the named base branch.
Push the feature branch and open its pull request before independent review.
Keep commits small and reviewable.
Separate each commit title from its body with a blank line.
Explain the reason, main changes, verification, and material limitations in the body.
Write each complete body sentence on its own line and separate paragraphs with blank lines.

Use the [pull request template](.github/pull_request_template.md) for the resulting behavior, scope, verification, and limitations.
Link an issue when one exists and use a closing reference only when the change satisfies its acceptance criteria.
Complete independent review of the complete posted change and resolve acceptance blockers and required checks before normal integration.

After the platform records the pull request merge, locate the base worktree.
Confirm `git -C /path/to/base-worktree branch --show-current` reports `<base>`.
If no base worktree can be located or verified on `<base>`, including one with detached `HEAD`, stop and report a blocker.
Do not switch another worktree's branch, create a competing worktree, or run the pull from an unverified checkout.
Continue only through an authorized recovery path.
Run `git -C /path/to/base-worktree pull --ff-only <remote> <base>` there before dependent work or cleanup.
If fast-forward synchronization fails, report the blocker without creating a local merge or rewriting history.
Compare the local named base ref, its remote-tracking ref, and the platform's posted merge record.
For `main`, compare local `main`, `<remote>/main`, and the recorded merge result.
Require both refs to point to the same commit and the recorded merge result to be an ancestor of that commit.
Account for later base advances rather than requiring the current tips to equal an older merge result.
Resolve readback discrepancies before dependent work or removing task-owned branches or worktrees.
