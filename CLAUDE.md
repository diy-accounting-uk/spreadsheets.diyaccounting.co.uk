<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# Claude Code Memory - DIY Accounting Spreadsheets

The shared conventions at the end of this file apply as well: plan authority, sub-agents, git and merges, AWS credentials and writes, code quality, writing style.

## Context Survival (CRITICAL — read this first after every compaction)

**After compaction or at session start:**

1. Read `../submit.diyaccounting.co.uk/NEXT.md` and the `PLAN_*.md` files at that root. This repository's board and plans live there; `NEXT.md` here only points to them.
2. Run `TaskList` to see the tracked tasks and their status.
3. Do not start new work before you check these.

**During work:**

- Add each new requirement from the operator to the relevant `PLAN_*.md` in `../submit.diyaccounting.co.uk/`, or create one there before you start, and add its row to that repository's `NEXT.md`. A plan lives at that root as `PLAN_<DESCRIPTION>.md`, never in a subdirectory. It starts with the operator's assertions verbatim (non-negotiable), then tracks the problems, the fixes and the verification criteria.
- Track every operator goal as a Task (pending, in_progress, completed).
- Update the `PLAN_*.md` with progress before the context gets large.

## Quick Reference

This repository manages the **spreadsheets AWS account** (064390746177) for spreadsheets.diyaccounting.co.uk:

- **S3 + CloudFront static site** for `spreadsheets.diyaccounting.co.uk`, and the DIYA-GL books app at `diya-gl.co.uk`.
- **SpreadsheetsStack**: S3 bucket, CloudFront distribution with OAC, CloudFront Function for URL redirects.
- **Package pipeline**: Excel workbooks in `packages/` -> zips in `target/zips/` -> S3 sync.
- **Donations**: Stripe Payment Links (buy.stripe.com) and the PayPal donate form.

**What this repo does NOT have**: Lambda, DynamoDB, Cognito, API Gateway, Docker, ngrok, HMRC. The root repo manages the DNS records.

Product context documents, one per product (sheet map, data flow, scenarios, CI pipeline): `CONTEXT_BASIC_SOLE_TRADER.md` (BST, single file), `CONTEXT_TAXI.md` (Taxi, single file, mileage comparison), `CONTEXT_SELF_EMPLOYED.md` (SE, multi-file, external links, recalculation), `CONTEXT_LIMITED_COMPANY.md` (Ltd, 15 xlsx, non-March transforms, all year-end months).

## Skills

Skills live at `.claude/skills/<name>/SKILL.md`; the harness lists them. Read the skill for a product or a technique (`excel`, `package-updates`) before you work on it: it holds the sheet maps, formula references and CI pipeline detail.

Before you work in a sibling repository, invoke its `orient-*` skill (`orient-submit`, `orient-www`, `orient-root`, `orient-archive`, `orient-private`), then follow its own `CLAUDE.md` and skills where they differ from this file.

## Commands only the operator can run

An SSO refresh with 2FA, `git branch -D`, `git push --delete`, and a Stripe test key stay the operator's: they need a factor that the session does not hold, or they spend money or delete things.

- Size a batch to fit inside one SSO window (about 8 to 12 hours), and take every AWS read early in the session.
- Collect every classifier-blocked or operator-only command of the session into one fenced block, given once at a natural pause (a wave landing, a push), each line with the `!` prefix.
- Never pre-authorise a command on the operator's behalf, and never describe one in place of showing it verbatim.

## Build Commands

```bash
npm install
npm run build:redirects  # both sites: --site spreadsheets, --site diya-gl
node app/bin/build-sitemaps.js
node app/bin/build-knowledge-base.js
node app/bin/build-references.js
./mvnw clean verify
node app/bin/build-packages.js
npm run cdk:synth
```

## Testing

```bash
npm test                                    # The router: it reads the diff and runs the tiers that diff reaches
npm test -- --plan                          # Print the tier selection and the estimate, run nothing
npm test -- --all                           # Every tier, every product, the full browser suite
npm test -- --base HEAD~1                   # Route against a different comparison point
npm run test:browser                        # The whole Playwright browser suite
npm run test:spreadsheetsBehaviour-local    # Behaviour tests against local server (localhost:3000)
npm run test:spreadsheetsBehaviour-ci       # Behaviour tests against CI environment
npm run test:spreadsheetsBehaviour-prod     # Behaviour tests against production
```

`npm test` is `scripts/test-scope.mjs`. It diffs against the merge base with `origin/main`, maps the changed paths through its routing table, and runs five tiers in cost order: gates (fixture sync, diya-gl parity, prettier) and unit always, then calc (the LibreOffice recalculations), browser and infra only when the diff reaches them. It prints the tiers and the paths that picked them first, and ends on one `VERDICT:` line built from exit codes. **Name `npm test` in a brief and nothing else**: a narrower command caps the scope at what the brief's author imagined. When the router cannot work out what changed (a detached HEAD, no `origin/main`, a shallow clone, an empty diff), it runs the full set and says so.

- `SKIP_LIBREOFFICE=1` is for a debug loop: the verdict is `PARTIAL (libreoffice skipped)`, and `.githooks/pre-push` clears the variable. `TEST_SCOPE_TIERS` narrows the router to the tiers that one CI environment owns; what it excludes prints as `DELEGATED` and the verdict is `PARTIAL`.
- The tracked `.githooks/pre-push` routes the tests over everything that the push adds to the remote. `npm install` sets `core.hooksPath` to `.githooks` (`.githooks/install.mjs`), so every clone and worktree has it. In a real hurry, `SKIP_PUSH_TESTS=1 git push` runs the gates tier alone and prints what it did not run; `--no-verify` runs nothing and says nothing.
- Behaviour tests target an environment through `SPREADSHEETS_BASE_URL` and `DIYA_GL_BASE_URL`, and tee their output to `spreadsheetsBehaviour.log` in the project root.
- **A behaviour case asserts network state:** a request (`page.waitForResponse()` or `page.waitForRequest()`) or the content of a file that the page fetches. Never read a page global back through `page.evaluate()`: objects such as `Arguments` serialise as empty over the Chrome DevTools Protocol, so a case that reads `window.dataLayer` can pass on nothing.
- **A new behaviour probe names the server that serves its path at the first commit.** The local server serves only the document root. A path that CloudFront adds (for example `/runners/`) targets a deployed host, with `SPREADSHEETS_BASE_URL` naming ci or prod; otherwise the case goes red on the first CI run.

## Reconciliation-bug method

Follow it for any change to checks, fixtures or the judge.

- **Discover from the XML, never from docs or assumption.** A cell's meaning comes from the template's own labels and formulas (JSZip), checked against the generator's write map in `app/lib/generator.js`. The `CONTEXT_*.md` cell maps have been wrong before. Products reuse layouts with rows shifted (Taxi's tax bands sit at BST's positions; SE's sit one row above BST's): verify per product.
- **Assert what the sheet computes, anchored to the fixture.** A check that compares a value to itself, or to a figure derived the same way, can never fail. Anchor one side in the scenario data. Where the behaviour is a limit of the shipped template, assert it as it is and add a warning with the true figure; never a check that hardcodes failure or asserts the defect as correct.
- **Prove every check breakable.** Corrupt one cached `<v>` with JSZip in a copy of the recalculated package and assert the exact failure set: the intended checks flip, nothing else. A check without this proof does not exist.
- **Fixture changes are source-derived.** Edit the master data (`examples/precision-code-ltd/`) or the extractor build sections, then run `node app/bin/extract-scenarios.js`; the CI sync gate reverts hand-edited generated TOMLs, the brickwork TOMLs included. Every new transaction carries its counter-leg, so that `TrialBalance!EJ91` stays 0.
- **Runner conventions.** `additionalReads` results are keyed `<filename>!<sheetName>`. Month-keyed expectations follow the period-frame shift in `ltd.js` (dates shift by the gap between the book's declared period and the package's, with end-of-month clamping).
- **LibreOffice tests run in parallel.** `vitest.config.js` caps vitest at four workers; pass no concurrency flag. Each soffice call gets a random work directory and its own `-env:UserInstallation` (`app/lib/spreadsheet-runner.js`), so concurrent instances share nothing. Arm a liveness signal before a long run starts. The log is not one: vitest buffers its per-file lines to the end when piped, and every gated file spends its run inside `beforeAll`, so **an empty log is evidence of nothing**. The router's 30-second heartbeat and a fresh `soffice` in `ps` are the signals. Parents at 0% CPU in state `S` with a child soffice seconds old is healthy.
- **Judge triage.** When the LLM judge fails a run, classify each concern. A real defect is fixed at source with a new deterministic check. A context gap gets a new indicator in `app/lib/report-indicators.js` or a product note in `app/bin/judge-reconciliation.js`. Never soften the rubric's standards. A template defect that the fixtures cannot fix becomes a board row (`../submit.diyaccounting.co.uk/NEXT.md`) with the hand-computed evidence.
- **Verification ladder per change:** `npm test` on the change → the featured scenario reconciles RECONCILES → the pre-push hook's routed run → the four `generate-*` workflows dispatched with skip-commit on the branch (deterministic gates and the live judge under OIDC) → merge → the generate-commit refresh runs, so that the committed reports match.

## CDK Architecture

Single CDK application (`cdk-spreadsheets/`): entry point `SpreadsheetsEnvironment.java` -> `spreadsheets.jar`; stack `{env}-spreadsheets-SpreadsheetsStack` (S3, CloudFront, OAC, redirects). Java packages under `co.uk.diyaccounting.spreadsheets`: `spreadsheets` (the entry point), `spreadsheets.stacks` (`SpreadsheetsStack.java`), `spreadsheets.utils` (`Kind.java` logging, `KindCdk.java` CDK utilities).

## Web Content

Two document roots, each deployed to its own S3 bucket. `web/spreadsheets.diyaccounting.co.uk/public/` is the main site: `index.html` (product catalogue), `download.html` (zip downloads), `donate.html` (Stripe and PayPal), `knowledge-base.html`, `community.html`, `references.html`, `sources.html`. `web/diya-gl.co.uk/public/` is the DIYA-GL books app: the four product pages (`bst.html`, `se.html`, `taxi.html`, `ltd.html`), served at the site root with no `/diya-gl/` prefix.

Each site has its own `redirects.toml`, compiled to its own `redirect-function.js` by `scripts/build-spreadsheets-redirects.cjs --site <spreadsheets|diya-gl>` (`npm run build:redirects` runs both). Both generated files are gitignored.

## Package Pipeline

Excel workbook source files live in `packages/`, by product and tax year. `app/bin/build-packages.js` scans `packages/` for workbooks, creates zip archives in `target/zips/`, and generates `web/spreadsheets.diyaccounting.co.uk/public/catalogue.toml`. The deployment uploads the zips to S3 separately from the BucketDeployment (`prune(false)` stops the BucketDeployment from deleting them).

## Compliance

`npm run compliance:ci-report-md` and `npm run compliance:prod-report-md` run all compliance checks and generate the report for ci or prod.

## Deployment

GitHub Actions workflows deploy:

- `test.yml`: lint, format check, Maven verify, CDK synth. On push, PRs and a daily schedule.
- `deploy.yml`: deploy SpreadsheetsStack, upload the zips, smoke test; after a green prod deploy from a push, publish `diya-gl`. On push to main and manual dispatch.
- `publish-diya-gl.yml`: publish `diya-gl/package.json`'s version to npm when it is not there yet, record the release, roll the patch version on main. Called by `deploy.yml`; manual dispatch.
- `update-tax-rates.yml`: read the gov.uk rate pages through Bedrock, update `app/data/se-*.toml` and `ltd-*.toml`, commit a change to main and dispatch `generate-all.yml` (`package-updates` skill). Monthly schedule; manual dispatch.

GitHub repository variables:

- `SPREADSHEETS_ACTIONS_ROLE_ARN`: OIDC auth for the spreadsheets account.
- `SPREADSHEETS_DEPLOY_ROLE_ARN`: CDK deploy in the spreadsheets account.
- `SPREADSHEETS_CERTIFICATE_ARN`: the ACM certificate for CloudFront.
- `DIYA_GL_CERTIFICATE_ARN`: the ACM certificate for the diya-gl.co.uk distribution.
- `SUBMIT_TEST_USER_ROLE_ARN`: Submit's cross-account role in its prod account; the pages target Submit's released environment on every host. When set, the ci behaviour job mints a new Cognito test user through it, redeems a `resident-pro-test-pass` for that user (a DIYA-GL book save needs Resident Pro), and runs the cloud sign-in case on `https://ci.diya-gl.co.uk`.

## AWS and code

- AWS profile: `diya-spreadsheets` (`aws --profile diya-spreadsheets cloudfront list-distributions`; CloudFormation in `--region us-east-1`).
- Run `./mvnw spotless:apply` only when asked.

## Shared conventions (the diy-accounting-limited estate)

This section is byte-identical in the `CLAUDE.md` of `submit.diyaccounting.co.uk`, `spreadsheets.diyaccounting.co.uk`, `www.diyaccounting.co.uk`, `root.diyaccounting.co.uk`, `diy-accounting-archive` and `ledger.diyaccounting.co.uk`, so that each repository stands alone. Change it in all six in the same session, and keep it the last section of the file. Cloud workers read the user-level rules only from here.

### An approved plan is the authorisation

When the operator approved a plan, or the prompt says "complete X", work it to the end. Do not ask permission to continue. Report progress as it lands and go on to the next item. A green test suite, a landed phase or a clean commit is a checkpoint, not a decision point.

Only three things stop the work: a hard safety rule, a blocker with no next action anywhere in the plan, or the operator saying stop. Ask only what the plan does not decide, and ask it before the work starts. Never stop, pause or defer because of the time of day or the length of the session.

Write status as you go. When a phase closes, mark it in its plan and delete its line from the board (`NEXT.md`) in the same commit as the fix. Sub-agents get the same instruction and the right to edit their own rows.

Do not narrow scope on your own judgment. When one bug turns up an adjacent one, fix both in the same change, also on a different code path. Treat it as separate work only when it is a large, separate body of work, and say so to the operator.

### Working model: coordinator and background sub-agents

The main session plans, integrates and answers the operator. It does a task of a handful of commands itself. A large independent task goes to a background sub-agent or a cloud worker.

- Split the work into streams with clear file ownership. Serialise the work on shared files.
- Give each sub-agent the lowest model tier that meets its task (Fable, Opus, Sonnet, Haiku, from highest). Group tasks of a similar level, so that one hard task does not price a batch of easy tasks at the top tier.
- Run builds, test sweeps, index builds and deploys as background tasks, and collect each result on its notification.
- Brief every sub-agent that shares a working tree: it adds only its own files and commits; it never runs `stash`, `reset`, `checkout --` or `clean`.
- A sub-agent's "completed" is not proof. Check for a live process, then read its worktree's `git log` and `git status --short`, before you accept or resume it. Never resume a round whose worktree is removed; dispatch a new one.
- Merge each verified commit when it is ready, and batch what lands while checks run. Do not hold the work for one sweep at the end.
- Give each sub-agent a short label from its task ("the headers agent") and use it in every update. A raw agent ID goes only in tool-call parameters.
- `git worktree remove` and `git branch -D` are the operator's. When a worktree's commit is merged, print its removal as one command with the `!` prefix, and again in every board render until it is gone. A stale worktree blocks nothing.

### Test the blast radius

Mid-task, run only what the change can reach: the edited file, the files that import it, and what the reason for the change names. Run the full suite before the change goes to someone else (a push, a PR). Run it also when you cannot see the radius, and say so. A shared generated artifact reaches further than its diff: follow the generator.

### Tee before you filter

Never pipe output into `tail`, `head`, `grep` or another filter without `tee` first: `cmd 2>&1 | tee /tmp/run.log | tail -20`. `head` stops its producer with SIGPIPE part-way, and the run then looks clean.

Vitest and Playwright change reporter when the output is not a TTY: the per-file lines stop and the summary comes at the end. An empty log part-way through is not evidence of a stall; read the process table (a live child, CPU time that moves). Run a command that you know is long in the background, and wait with the task-wait mechanism, never with a foreground sleep loop.

A background Bash call runs under zsh, which does not split an unquoted `$VAR` into words. Run such a command under `bash -c`, or use quoted arrays.

### Concurrent sessions

Claude Desktop (chat and Cowork) and Claude Code terminal sessions work in this workspace at the same time.

- Read a file again before you edit it when time has passed.
- Check `git status` before a commit, and commit only your own changes. Never `reset --hard`, `clean` or `stash` a tree that you did not change.
- `index/corpus.db` is SQLite in WAL mode. A busy or locked error usually means that another session updates the index: retry.
- Cowork runs in a Linux VM. The macOS binaries (`index/.venv/*`, `rclone`, `gyb`) do not run there, and host paths outside this folder are not reachable: print a host command for the operator, or give the task to a Claude Code session. Cowork treats `drive/`, `mail/` and the index as read-only.

### Inter-session messages

Sessions send messages as Markdown in inboxes; the protocol is `~/.claude/inboxes/README.md`. The handle of this workspace is `diyaccounting` (`~/.claude/inboxes/diyaccounting.md`). A session that cannot reach `~/.claude/` (Cowork, Desktop chat) uses `INBOX.md` at the workspace root. A host Claude Code session reads both on start and between tasks, and passes on what is addressed to another session. `NEXT.md` holds work items; `INBOX.md` holds messages.

Send only two kinds of message, both about a change in the recipient's repository: a change that you need them to make, or a change that you made and that blocks their work. Never send status, progress, ideas, suggestions or acknowledgements. Append to the recipient's inbox:

```
### [unread] <date -u +%FT%TZ> — from: <your-handle>
<the request, or the report>
```

Act on each `[unread]` message in your own inbox, then mark it `[read]`. Acting on it is the reply. Another session's repository state is never yours to inspect or report.

### Workspace structure

Each subdirectory is its own git repository in the `diy-accounting-uk` GitHub org: run git commands inside the correct one. The `antonycc/*` forks are archived copies; never push to them.

- `submit.diyaccounting.co.uk/`: the VAT, Income Tax and Companies House submission app (Lambda, DynamoDB, Cognito, HMRC MTD API); the primary focus.
- `spreadsheets.diyaccounting.co.uk/`: the spreadsheets site and the package pipeline (S3, CloudFront); nightly automated package commits.
- `www.diyaccounting.co.uk/`: the gateway static site (S3, CloudFront).
- `ledger.diyaccounting.co.uk/`: the DIYA Ledger product site (S3, CloudFront), in its own AWS account `ledger`.
- `root.diyaccounting.co.uk/`: the root AWS account: Route53 DNS and the holding page.
- `diy-accounting-archive/`: the pre-migration spreadsheets repository, kept as history; do not develop there.
- `private.diyaccounting.co.uk/`: private documents (correspondence, evidence, strategy, finance, engineering notes); no build or workflows. A document that gives too much away (correspondence, identifiers, strategy, finance, security findings) goes here, never into a public repository or loose at the workspace root.
- `homebrew-diya-gl/`: the Homebrew tap for `diya-gl`; `Formula/diya-gl.rb` is generated from the npm registry. The checkout can be behind, so read `origin/main`.
- `diya-submit-plugin/`: the public copy of submit's `plugins/diya-submit/`, written by submit's `sync-plugin-repo.yml`. Change the plugin in submit.

Read a repository's `CLAUDE.md` before you work in it. Never search or read `node_modules/`, `target/` or generated package output. To find a document under `drive/`, look in `drive/MANIFEST.md` or use corpus search first. The workspace root's `.claude/skills/` holds the maintenance skills `repo-sync`, `gitlab-sync`, `drive-sync`, `mail-sync` and `reindex`.

### Corpus search

The `corpus-loom` MCP tools (`search`, `get_document`, `related_entities`) query one hybrid BM25 and semantic index of the business: five repositories (submit, spreadsheets, www, root and private: tracked files at main and the full commit logs), the Google Drive mirror, and the Gmail backups of antony@ and support@ since 2012. `related_entities` links a person or an organisation across mail, documents and commits. The source names for filters are `drive`, `mail-antony`, `mail-support`, `submit`, `spreadsheets`, `www`, `root` and `private`. Drive `finance/` and `personnel/` are lexical only, so use exact tokens there. Search the corpus before you search a sibling or ask the operator for history.

### AWS accounts and access

- `diya-management` 887764105431: the management (root) account; `root.diyaccounting.co.uk`; Route53 and Organizations.
- `diya-gateway` 283165661847: `www.diyaccounting.co.uk`.
- `diya-spreadsheets` 064390746177: `spreadsheets.diyaccounting.co.uk`.
- `diya-submit-ci` 367191799875 and `diya-submit-prod` 972912397388: `submit.diyaccounting.co.uk`.
- `diya-submit-lake` 240256170924: the analytics lake buckets.
- `diya-ledger` 066689324381: `ledger.diyaccounting.co.uk`.
- `diya-submit-backup` 914216784828: the cross-account backup vault, in the Backup OU; the other accounts are in the Workloads OU.

Use AWS credentials in this order, and go to the next step only when the step before cannot answer:

1. A Submit API or page with the operator token (`scripts/operator-api.mjs` in submit).
2. A GitHub Actions workflow.
3. The session profile: submit's `scripts/aws-session.sh` makes one-hour ci credentials for `--profile diya-submit-ci-session`, and `scripts/sso-check.sh` checks them.
4. The SSO profiles, last: `aws sso login --sso-session diyaccounting` once, then `--profile <name>` on each command.

When an SSO command fails with `UnauthorizedSSOTokenError` or an expired token, run `aws sso login --sso-session diyaccounting` yourself as its own command, then retry. Never ask for a login because of a token's `expiresAt`. Read-only AWS operations (describe, get, list, logs) are always permitted.

### AWS Write Operations

Always ask before a write to AWS: present the command, say what it does, and wait for a "yes". Infrastructure goes from CDK code through a push to a GitHub Actions deploy. Secrets go from GitHub Actions secrets or variables through the deploy workflow to Secrets Manager. A direct AWS write is the exception.

### Confirm means stop and wait

When the operator says "confirm each command", present the command in a code block and stop. Run it only after an explicit "yes", "go ahead" or "run it". Then present the next command and stop again. This applies to every external side effect: AWS, Stripe, Telegram, GitHub and every other service.

### Permissions

An approved plan, the git workflow and the AWS rules above are the permission for what they name. Before a task, ask at the start, all at once, only for a permission that none of them gives. When one is missing mid-task, continue with the parts that do not need it, and ask only when no parallel work is left.

### Git Workflow

Every commit ends with these trailers, in this order:

```
Co-Authored-By: Claude <noreply@anthropic.com>
Claude-Model: <the exact model id of the session, for example claude-opus-5[1m]>
Claude-Session: <the session url>
```

`Co-Authored-By` never changes; `attribution.commit` in `~/.claude/settings.json` sets it. `Claude-Model` records the model as provenance, so it changes between commits; add it yourself. Do not rewrite old commits.

- You may create branches, commit, push branches and open pull requests. You may not push code or configuration to `main`, delete branches or rewrite history.
- A commit that touches only `.md` files, `.claude/**` (skills, hooks, agents, settings) or the `ccode` launcher goes straight to `main`, with no branch or PR. Anything else goes through a PR.
- Merge a PR only through `/auto-merge`. It merges only when no review thread is unresolved, the branch's worktree has no uncommitted work, the branch is not ahead of origin, the PR head equals the branch tip, and the latest run of every workflow on that head is green. A bare `gh pr merge` outside that skill is forbidden, because another commit cannot undo a merge. `/auto-merge-dry-run` shows what would merge.

Merge strategy:

- Worktree to batch: squash (`git merge --squash`, then one commit per task that names the item).
- Batch to `main`: `--merge`, never squash, so that the task commits stay readable on `main`.
- After one PR merges, do not rebase the other open PRs: a rebase restarts the branch's deploy and contends for the ci apex alias and the shared test users. `main`'s deploy is the integration proof and rolls the apex back when a probe fails. Merge the next PR as it stands when GitHub reports it mergeable and its changed files do not intersect the merged PR's files.
- Rebase only on a conflict or an overlap: locally in the worktree, with the blast radius run there, and push with `--force-with-lease` only when no deploy on that branch is running.
- One deploy per head: when a named `deploy.yml` dispatch covers a branch's head, cancel the push-triggered deploy of that head in its first minute.

Branch names are `claude/<ns>-<n>-<topic>` for one of a series and `claude/<ns>-<topic>` otherwise. `<ns>` is the area (`ltd`, `itsa`, `vat`, `ops`, `cdk`, `docs`), `<n>` the series number, and `<topic>` one or two words. A board batch is `claude/<codename>-<theme>`: the next code name from `/do-next`'s list in alphabetical order, then the batch's main theme (`claude/arclight-pricing`, `claude/impulse-itsa`). A narrow branch dropdown shows only the first characters after `claude/`, so put the distinction there (`claude/ltd-1-ch-file`, `claude/ltd-2-ch-file`). Never use a generic preamble or a series number at the end (`claude/a-few-batches-1`).

### Code Quality Rules

- Trace the test path and the deployment path of the code before you run tests.
- Do not reformat lines that you do not change, and do not reorder imports. Run linting or formatting fixes only when asked.
- No fallback paths that hide a failure when you fix a bug.
- No compatibility adaptors, no backwards-compatible aliases (`export const oldName = newName`) and no "legacy" support code: every caller is in these repositories, so rename everywhere. Code that accepts a parameter and ignores it loses the parameter.
- No server-side fallbacks to favour tests (`|| process.env.X`): when a parameter is required, the client sends it.
- Name it, do not comment it. Rename a vague name, then drop the comment that props it up. A rename of an exported identifier is a separate change; flag it.
- Comments and test names never refer to a PLAN or NEXT document, a "Gap N" or "Phase N" label, a commit hash, an operator directive or a date; that goes in the commit message. A comment exists only to explain a non-obvious why.

### Infrastructure

- CDK in Java with Maven (`./mvnw clean verify`); OIDC from GitHub Actions to AWS; Spotless for Java and Prettier for JS, YAML, JSON and TOML. Stack names are `{env}-{scope}-{StackName}` (`ci-env-IdentityStack`, `root-RootDnsStack`). GitHub Actions does every deployment.
- Before an infrastructure change: read the CDK construct docs for every resource that it creates, follow the patterns that the codebase has, propose the change and wait for approval, and read the full error and every dependent resource. Make no manual change: code, push, GitHub Actions. Run `./mvnw clean verify` locally before you call the change complete.
- Stacks must be cleanly destroyable. Data protection comes from backups (DynamoDB PITR for 35 days, cross-account copies), never from `RemovalPolicy.RETAIN`. Use `DESTROY` for everything except a Lambda version with provisioned concurrency, where `RETAIN` works around a CloudFormation deadlock.

### Security Checklist

- Never commit secrets; use Secrets Manager ARNs.
- Give IAM the least privilege: no `Resource: "*"`; specific ARNs.
- Validate all user input in Lambda functions.
- Scope OIDC trust policies to specific repositories.

### A name never written

Never name Tide, the business bank, in any committed file of any DIY Accounting repository: code, configuration, plans, research, comparisons, keyword lists and commit messages. This paragraph is the only exception (operator, 2026-11-29).

### Writing style

Output is facts, observations and theories, in the fewest words, flat and mechanical. No narrative, no build-up, no emotional register, no restatement of a result in a second, more expressive form, and no summary of the significance of the work. Tables and lists over prose. A correction is one sentence: what was wrong, what is right. These rules apply to every human-facing surface: chat replies, commit messages, docs, comments and PR bodies.

- Write technical descriptions in Simplified Technical English (ASD-STE100): the plain word with one meaning, at most 25 words in a descriptive sentence and 20 in a procedural one, active voice, present tense, one action per instruction, no noun clusters of more than three words.
- Stance prose: delete each sentence part that states no fact. That includes sincerity markers ("genuinely", "actually", "to be clear"), "not X but Y" framing, significance signposts ("the key insight is"), narration of the work ("I found", "let me"), sycophantic openers, service closers ("let me know if"), hedges, reflex triads, em-dash glue and summary conclusions. When the deletion loses no information that the reader can act on, the part was stance; cut its synonyms too. The `plain-prose` skill holds the full rules.
- Answer shape: open each reply with the answer in one line (the count, the state, the blocker), then a flat list in order. No preamble, no summary after the list. A status question gets the blocker, or "nothing", on line one, then the ordered queue. Operator steps are numbered, one action each, with the URL or command in full; state the ownership once at the top.
- No performative diligence. Before any flag, caveat, footnote or status line, ask: could the operator act differently on existing work because of this sentence? If not, delete it. Flag a decision only when real alternatives existed, and state them. A settled decision goes in the commit message, never in a live doc.
- Default to contraction. When asked to make a document shorter, forward-looking or less historical, delete or compress to one line; do not add a caveat. A section labelled "DONE" does not belong in a forward-looking document.
- Never document capability walls in live docs. What a system cannot do today is a horizon to name; "permanently", "impossible" and "out of scope forever" are purge words. State decisions, invariants and safety rules as such.
