# Behat tests for local_unifiedgrader

A small `@local_unifiedgrader_critical` smoke pack targeting the user-flow
regressions PHPUnit can't catch — the ones we've actually shipped fixes
for and want to lock in.

## Scope

These tests are deliberately narrow. The plugin already has 392 PHPUnit
tests covering managers, adapters, web services, hooks and privacy at
the server-call boundary. Behat covers what PHPUnit *can't*:

- Sequences of UI events (focus → input → focusout → autosave)
- Reactive-framework rendering after AJAX completes
- Cross-page persistence (preferences, dirty state)
- DOM affordances that look correct in isolation but interact badly
  (override badge, dash escape hatches, group filter)

If a regression you're worried about can be exercised by a single
`function test_*` then it belongs in PHPUnit, not here.

## What's covered

Each feature file targets a specific user flow we've shipped a fix for
and want a regression test against. A scenario that is not ready to run
can be tagged `@local_unifiedgrader_wip` and left out of the green run;
none are tagged at the moment.

| File | Critical flow |
|---|---|
| `grade_override.feature` | Manual grade override survives subsequent rubric edits |
| `grade_reset.feature` | `-` clears grade, `--` clears grade + orphan submission, stray characters don't throw |
| `group_filter.feature` | Default group selection + per-cmid persistence across refreshes |
| `student_feedback_view.feature` | The student feedback page loads for assignments, forums, quizzes and BBB — the v2.12.1 quiz crash |
| `forum_feedback_banner.feature` | A graded student sees the feedback banner inside a forum discussion, not only on the list of discussions |
| `quiz_question_comment_editor.feature` | A manually marked quiz question's comment is a TinyMCE editor, and a formatted comment saves and reloads |
| `annotation_toolbar_after_zoom.feature` | Tool clicks still dispatch to the active annotation layer after a zoom — the v2.5.1 / v2.5.2 stuck-tool regression |
| `navigation_footer.feature` | Moodle 5.3+ only: the "Previous / Next activity" footer is absent from the grader and from the student feedback page, released or not (and present on the activity itself, so the check means something) |
| `late_penalties.feature` | Moodle 5.3+ only (skipped before): the quiz settings' late penalty switch, a late attempt penalised in the grader and gradebook with no marking, a due date override on the quiz's own page removing it, and no penalty with the switch off |
| `saving_keeps_work.feature` | Saved feedback is still there after a second save and when its section is opened again, clearing it on purpose is kept, and a criterion without a score stays empty while a typed 0 stays 0 |

Worth adding next (not in this scaffold):

- Comment library pill scoping (system + current course only)
- Universal comment cross-course visibility
- Quiz post-grades dialog mentions only Marks / Max Marks / Overall feedback
- Override indicator + Reset to rubric total action

## Running locally

From the Moodle root:

```bash
# One-time: initialise the Behat environment
php admin/tool/phpunit/cli/init.php  # only needed for the parallel DBs
php admin/tool/behat/cli/init.php

# Run only this plugin's critical smoke pack
php admin/tool/behat/cli/run.php --tags='@local_unifiedgrader_critical&&~@local_unifiedgrader_wip'

# Run a single feature
php admin/tool/behat/cli/run.php tests/behat/grade_override.feature
```

The `~@local_unifiedgrader_wip` exclusion skips the WIP stubs so the
green run stays meaningful.

## Running in CI

`.github/workflows/ci.yml` already has a Behat step conditional on
`plugin/tests/behat` existing. Adding this directory turns it on — no
workflow edit needed. The CI step runs the entire plugin Behat suite
across the matrix (PHP 8.2 / 8.3 × MariaDB / Postgres).

If the Behat job's runtime becomes a bottleneck, narrow the CI to just
the critical tag:

```yaml
- name: Behat features
  run: moodle-plugin-ci behat --profile chrome --tags '@local_unifiedgrader_critical&&~@local_unifiedgrader_wip' ./plugin
```

## Custom step definitions

`behat_local_unifiedgrader.php` ships these plugin-specific steps, among others:

- `I am on the Unified Grader for activity "<name>"` — resolves cmid by activity name
- `the marking panel has loaded` — waits for the reactive panel to settle
- `I enter "<value>" as the overall grade` — types into the grade input and triggers focusout
- `I set the rubric score for "<criterion>" to "<score>"` — fills a marking-guide score input by criterion name
- `"<student>" has been graded with feedback "<text>" on "<activity>"` — saves a grade and feedback through the adapter, for any supported activity type
- `I am on the feedback page for activity "<name>"` — opens `view_feedback.php` for that activity
- `Unified Grader manages late penalties on this site` — skips the scenario below Moodle 5.3
- `the following late penalty rules exist:` — site-wide `gradepenalty_duedate` tiers (`overdue by (days)`, `penalty`)
- `late penalties are applied to "<name>"` — ticks the activity's "Apply late penalties" switch
- `I have submitted a PDF as "<student>" to "<activity>"` — gives the student a submitted PDF (core's editpdf fixture)
- `a marking guide is attached to "<activity>" with criteria:` — builds a marking guide (columns `shortname`, `maxscore`) with core's gradingform_guide generator
- `student "<student>" has an orphan submission marker for activity "<activity>"` — seeds the empty `new` submission row a stray click leaves behind
- `student "<student>" has no submission row for activity "<activity>"` — asserts no submission beyond status `new` remains
- `Moodle adds an activity navigation footer on this site` — skips the scenario below Moodle 5.3

Everything else uses core Moodle steps (`behat_general`, `behat_forms`,
`behat_navigation`, `behat_data_generators`). Prefer extending core
behaviour through scenarios before adding more step definitions here —
the maintenance burden is proportional to how custom you go.
