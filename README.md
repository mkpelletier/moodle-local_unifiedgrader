# Unified Grader

One marking screen for Moodle assignments, forums, quizzes and BigBlueButton sessions: the student's work on the left, the grade and feedback on the right. Grades go to the normal Moodle gradebook.

Release 3.2.1. Developed and documented on **Moodle 5.3**.

Full documentation ships with the plugin: open the **?** button in the grader, or go to `/local/unifiedgrader/help.php`. It has separate parts for teachers, students, administrators and developers, with screenshots.

## What it does

### One grading screen
- Submission preview beside the marking panel, with split, preview-only, grading-only and stacked dual-file layouts
- Student list with search, filters (submitted, not submitted, graded, ungraded, late), sorting and group selection
- Assignments, whole-forum and rated forums, manually marked quiz questions, and BigBlueButton recordings with engagement figures
- Follows assignment settings such as blind marking, group submissions, marking workflow and multiple attempts

### Annotation
- PDFs and images open with annotation tools: comments, text and area highlights, strikethrough, tick, cross and query marks that attach to a phrase, shapes, a pen, five colours, undo and redo
- Word and other office files, and online text, are shown as PDFs through a document converter enabled in Moodle
- Students see the marked document with margin comments and can download it as a PDF

### Grades and feedback
- Numeric and scale grades, rubrics and marking guides, with an optional manual override
- On group submissions, one grade, feedback and set of annotations for the whole team
- Rich-text feedback with images and recorded audio or video, and feedback files
- Comment library with tags, course codes, shared comments and site-wide defaults
- Other plugins can add a panel beside the marking form and, read-only, use the comment library: Teach Assist suggests saved comments that fit each criterion
- Private teacher notes, and a message thread with the student on each piece of work
- Auto-save, with an offline queue and recovery of unsaved changes

### New in 3.0
- **Post grades** for one student, a group or the whole class, or on a date. Quiz grades can be posted too (off by default)
- **Friction Feedback**: a posted mark stays hidden until the student has read each part of the feedback
- **Late penalties** applied the same way to assignments, forums and quizzes, from Moodle's grade penalty rules, with one switch per activity (Moodle 5.3)
- **Dates & extensions**: every date and limit for one student in one dialogue, with one-click extensions and a penalty preview
- **Academic integrity**: refer a submission for review, optionally opening your institution's report form with the details filled in
- **Proctoring review priority** on quizzes, read from Quilgo, ProctorLink, AutoProctor or SMOWL
- Settings grouped into five pages behind a tile index

See [CHANGES.md](CHANGES.md) for the full history.

## Requirements

- **Moodle 5.3** is the version this release is developed, tested and documented on.
- **Moodle 5.1** is the minimum (`requires` 2025100600). On 5.1 and 5.2, which have no core quiz due date, late penalties and quiz due dates behave as they did in release 2.13. Moodle 5.0 is not supported; stay on release 2.13 there.
- A PHP version supported by your Moodle release.
- Moodle's cron, for the scheduled tasks.

## Optional integrations

None of these is required. Each is detected when needed, and its part of the interface is hidden when it is absent.

| For | You need |
|-----|----------|
| Annotating Word files and online text | A document converter enabled in Moodle |
| Automatic late penalties | Moodle's grade penalty rules (due date rule) |
| Plagiarism results in the grader | Any Moodle plagiarism plugin |
| Proctoring review priority | The Moodle plugin of Quilgo, ProctorLink, AutoProctor or SMOWL |
| BigBlueButton engagement figures | Session summaries enabled on the BigBlueButton plugin and server |
| Rubrics on BigBlueButton activities | `bbbext_advgrd` |
| Recorded audio and video feedback | A recorder plugin for the TinyMCE editor |
| Portfolio submissions | The Byblos assignment submission plugin |
| Translated submissions and feedback | `local_nida` |

`quizaccess_duedate` is legacy. Moodle 5.3 has the quiz due date in core, and the plugin ignores the access rule there. Before uninstalling it on an upgraded site, let the `migrate_penalties` task run once (or run `php local/unifiedgrader/cli/migrate_penalties.php`).

## For developers: adding a grader panel

Another plugin can add a collapsible card to the marking side of the grader with the `\local_unifiedgrader\hook\grader_panels` hook. Register a callback in `db/hooks.php`:

```php
$callbacks = [
    [
        'hook' => \local_unifiedgrader\hook\grader_panels::class,
        'callback' => [\local_example\hook_callbacks::class, 'grader_panels'],
    ],
];
```

```php
public static function grader_panels(\local_unifiedgrader\hook\grader_panels $hook): void {
    if ($hook->get_activitytype() !== 'assign'
            || !has_capability('local/example:view', $hook->get_context(), $hook->get_viewerid())) {
        return;
    }
    $hook->add_panel('local_example_notes', get_string('panel_title', 'local_example'), 'local_example/grader_panel', ['limit' => 3]);
}
```

`add_panel($id, $title, $amdmodule, $args, $placement)`: the id is unique, lower case letters, digits and underscores; the title is plain text; the module is an AMD module name. The hook also offers `get_context()`, `get_cm()`, `get_activitytype()` (assign, forum, quiz, bbb) and `get_viewerid()`. A callback that throws is ignored and the grader still loads. `$placement` is `grader_panels::PLACEMENT_END` (the default, after everything else) or `grader_panels::PLACEMENT_BEFORE_NOTES` (just above the teacher notes).

The AMD module exports two functions:

```js
export const init = (container, {cmid, args}) => { /* once; build the markup inside container */ };
export const setStudent = (container, {cmid, userid, attemptid, attemptnumber, activitytype}) => { /* on every student or attempt change */ };
```

`container` is the card body; escape anything you put in it. `attemptid` is the quiz attempt id for quizzes and 0 otherwise. `attemptnumber` (version 3) is the submission's attempt number, from 0; `setStudent` is called again when the teacher picks another attempt of an assignment. A module that fails to load or throws shows "This panel could not load." in its own card.

To work with the feedback editor, import `local_unifiedgrader/grader_api`:

- `canInsertFeedback()` returns true when the editor is available and editable for the current student.
- `insertFeedback(text, {mode: 'append' | 'replace'})` returns a promise that resolves to true when the plain text was put in the editor (escaped, blank lines become paragraphs). It marks the feedback as unsaved like typing does, and never saves. `replace` asks the teacher first when the editor already holds text.
- `insertFeedback()` also takes `heading` (plain text; the text goes under that heading, which is added once) and `expect` (`{cmid, userid, attemptid}`; nothing is inserted when another student is on screen). `API_VERSION` is 2 or more when they are supported.
- `getCurrentStudent()` returns `{cmid, userid, attemptid}`, and from version 3 `attemptnumber`, which `expect` can also check.

Version 3 of the browser API (`API_VERSION >= 3`) adds the following. Like the rest of the API, nothing here saves. The grader's own saving rules apply: it saves when focus leaves the marking guide and before moving to another student. The exception is a criterion filled with a `note` that the teacher has not changed: before moving to another student or attempt, the grader asks first.

- **Layout.** `getLayout()` returns `'both'`, `'preview'` or `'grade'`. `setLayout(layout)` switches it, as the layout buttons do. `onLayoutChange(callback)` calls `callback(layout, previous)` and returns a function that stops it. The grader's container also fires `local_unifiedgrader:layoutchanged`.
- **Panel modes.** `setPanelMode(panelid, 'normal' | 'side' | 'fill')`:
  - `side` shows the panel in a column left of the marking side while the grading-only layout is on, and leaves it in its place in other layouts;
  - `fill` gives the panel the whole marking side in any layout that shows it;
  - one panel at a time can do either.

  `setPanelMode()` returns `{mode, effective}`, and so does `getPanelMode(panelid)`. The panel's section fires `local_unifiedgrader:panelmodechanged` when it moves.
- **Show in preview.** `showInPreview({fileid | filename, page, text, occurrence}, {expect, reveal, focus})` opens the file and marks the words, looking first on the page given. Without a file it uses the online text. Case, spacing, curly quotes and dash styles are ignored; when a long quote is not found whole, its opening words are tried.
  - It resolves to `{found: 'text' | 'page' | false, page, partial}`.
  - When only the page is found, the page is outlined.
  - It switches out of the grading-only layout unless `reveal` is false.
  - It moves focus to the place unless `focus` is false.

  `clearPreviewMark()` removes the mark.
- **Criteria.** `getCriteria()` returns `{method, criteria: [{id, name, maxscore, ranged, levels}]}` for the rubric, the marking guide or a quiz's manually marked questions, or null. `fillCriterion(criterionid, values, {expect, note})` fills one criterion as typing or clicking would, unsaved:
  - for a guide or a quiz question, `values` is `{score, remark}`, with `remark` in plain text. A quiz comment in a rich text editor gets it as escaped paragraphs; the previous values then carry `remarkhtml`, the editor's HTML, which goes back in unchanged;
  - for a rubric, it is `{levelid, score}`. Filling never triggers the save that a rubric click makes.

  `note` shows a badge on the criterion until the teacher changes it; the change fires `local_unifiedgrader:criterionedited`. `fillCriterion()` resolves to the previous values, which undo the fill, or to null.

  While a badge shows, `hasUnreviewedSuggestions()` is true, and moving to another student or attempt asks the teacher first. A save removes the badges and fires `local_unifiedgrader:criteriasaved`, detail `{criterionids}`.

Version 4 (`API_VERSION >= 4`) lets a panel show the marking fields itself. It still saves nothing:

- `getCriterionValues(criterionid)` returns one criterion as it stands, saved or not: `{levelid, score}` for a rubric, `{score, remark}` for a guide or quiz question (plus `remarkhtml` when the comment is a rich text editor), or null.
- Whenever a criterion changes, whoever changed it, the grader's container gets `local_unifiedgrader:criterionchanged`, detail `{criterionid}`.
- `fillCriterion(criterionid, values, {expect, edited: true})` is for what the teacher typed or chose in the panel: no badge is shown, and a badge already there goes, as if they had changed the grader's own field.
- `getFeedback()` returns `{html}`, the overall feedback as it stands, or null; `setFeedback(html, {expect})` replaces it as the teacher typing would, unsaved. Whenever it changes, the grader's container gets `local_unifiedgrader:feedbackchanged`.
- `createRichTextEditor(textarea)` makes a panel's textarea a rich text editor set up as the grader's are, without files, or resolves to null when the site's editor is not TinyMCE. Remove it (`editor.remove()`) before taking the textarea out of the page.
- Under a panel in `fill` mode, the grader shows its own bar: the grade as it stands, whether it is saved, and its Save button, which saves with the usual checks.

Version 5 (`API_VERSION >= 5`) adds recording. It still saves nothing:

- `createRichTextEditor(textarea, {feedback: true})` makes the editor for a panel's copy of the overall feedback. It can hold files, kept with the overall feedback's own, so the site's recorder and image button work in it.
- `canRecordFeedback()` tells whether the teacher can record audio into the overall feedback: the feedback editor must have an audio recorder (SATS Recorder, or Moodle's own).
- `recordFeedback({script, expect})` opens that recorder, with `script` (plain text to read aloud) shown in it. The recording goes at the end of the overall feedback, unsaved. Resolves to whether the recorder opened.

Version 6 (`API_VERSION >= 6`) adds penalties:

- `getPenalties()` returns the penalties of the student on screen: `[{id, category, label, percentage}]`. Whenever they change, the grader's container gets `local_unifiedgrader:penaltieschanged`.
- `applyPenalty({category: 'wordcount' | 'other', percentage, label, expect})` gives the student a penalty, as the Penalties button does. Unlike the rest of the API it saves at once, so call it only when the teacher clicks a button that says so. It resolves to whether the penalty was saved, and refuses when `expect` names another student or the activity is graded with a scale.

## For developers: reading the comment library

`\local_unifiedgrader\api\comment_library_reader` is a stable, read-only API:

- `can_use(int $userid)`: whether the user may use the library.
- `get_visible(int $userid, int $courseid, bool $shared = false)`: the comments the user is offered in the course, as `library_comment` values (id, content, tags, coursecode, shared, ownerid, ownertype, timemodified). `$shared` adds comments shared by colleagues for the same course code or for every course, when the user holds `local/unifiedgrader:sharecomments`.
- `get_tags(int $userid, int $courseid)` and `get_coursecode(int $courseid)`: what a plugin needs to offer the existing `local_unifiedgrader_save_library_comment` web service.
- `existing_ids(array $ids)`: which comments still exist.

Saving stays with the web services, on an explicit action of the teacher.

## Installation

1. Extract the plugin to `local/unifiedgrader` in your Moodle code (`public/local/unifiedgrader` on Moodle 5.3).
2. Log in as an administrator and complete the installation from the notifications page.
3. Open **Site administration > Plugins > Local plugins > Unified Grader** and choose a settings page from the index.

Only assignment grading is on by default. Forums, quizzes and BigBlueButton are switched on under **General**.

## Usage

A **Unified Grader** item appears in the navigation of supported activities, and the activity's **Grade** button opens the grader, for users who hold `local/unifiedgrader:grade` (editing teachers and managers by default). Non-editing teachers need that capability granted before they can mark.

Students see a banner on the activity page, such as **View Annotated Feedback**, once their grade is posted.

## Settings

The settings index has five pages. The built-in help lists every setting with its key, default and meaning.

| Page | Settings |
|------|----------|
| General | Which activities open in the grader (`enable_assign`, `enable_forum`, `enable_quiz`, `enable_bigbluebuttonbn`), and `enable_submission_comments` |
| Grading | `onlinetext_as_pdf`, `allow_manual_grade_override`, `enable_quiz_post_grades`, `extensionpresets`, `quizgenuineattemptpct` |
| Comment library | `require_systemdefault_approval`, `coursecode_regex`, and the library management and moderation tools |
| Friction feedback | `friction_enable`, `friction_seconds`, `friction_daysbeforeend`, `friction_daysafterpost`, `friction_invitation` |
| Academic integrity | `enable_report_form`, `report_form_url`, `proctoring_services`, and the settings of each ticked proctoring service |

## Capabilities

| Capability | Allows | Default roles |
|------------|--------|---------------|
| `local/unifiedgrader:grade` | Open the grader; save grades, feedback, annotations and penalties; post grades; change a student's dates | Editing teacher, Manager |
| `local/unifiedgrader:viewall` | Reserved. It does not open the grader | Teacher, Editing teacher, Manager |
| `local/unifiedgrader:viewnotes` | Read teacher notes | Teacher, Editing teacher, Manager |
| `local/unifiedgrader:managenotes` | Add and delete teacher notes | Editing teacher, Manager |
| `local/unifiedgrader:viewfeedback` | Open the feedback page, download the feedback PDF, use submission comments | Student, Teacher, Editing teacher, Manager |
| `local/unifiedgrader:refer` | Refer a submission for an academic integrity review, and resolve a referral | Editing teacher, Manager |
| `local/unifiedgrader:viewproctoring` | See proctoring markers and the Proctoring card | Editing teacher, Manager |
| `local/unifiedgrader:sharecomments` | Copy a shared comment into your own library (site level) | Editing teacher, Manager |
| `local/unifiedgrader:managesystemdefaults` | Maintain system-default comments and approve suggestions (site level) | Manager |
| `local/unifiedgrader:moderatelibraries` | Moderate and export teachers' comment libraries (site level) | Manager |

## Languages

English, Afrikaans, German, Greek, Spanish, French, Hebrew, Italian, Portuguese, Russian, Swahili, Xhosa and Zulu. The built-in help page is in English.

## Privacy

The plugin implements Moodle's Privacy API for the data it stores.

## Third-party libraries

Bundled in `thirdparty/`; nothing is loaded from external servers.

- **PDF.js** v4.10.38 (Apache-2.0): PDF rendering
- **Fabric.js** v6.9.1 (MIT): the annotation layer
- **pdf-lib** v1.17.1 (MIT): PDFs with the annotations printed in

## License

This plugin is licensed under the [GNU GPL v3 or later](https://www.gnu.org/copyleft/gpl.html).

Copyright 2026 South African Theological Seminary (mathieu@sats.ac.za).
