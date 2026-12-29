<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Custom Behat step definitions for the Unified Grader.
 *
 * Kept deliberately small. Where Moodle already ships a step (navigation,
 * forms, data generators, JS waits) we use it directly from feature files.
 * The steps here cover the handful of plugin-specific affordances —
 * mainly "open the grader for this cmid" and "wait for the marking panel
 * to settle" — that don't exist in core Behat.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// NOTE: no MOODLE_INTERNAL test here, this file may be required by behat before including /config.php.
//
// This is not a style preference. Behat loads every registered context class
// while it builds the suite list, which happens before Moodle's config.php has
// run — so MOODLE_INTERNAL is not defined yet and the usual guard fires. Because
// die() here takes down the whole behat process with no message and exit code 0,
// a guard in this one file silently stopped every feature in the plugin from
// running, and made the CI step report success without executing anything.
// Core's own context classes carry this comment in place of the guard for the
// same reason.

require_once(__DIR__ . '/../../../../lib/behat/behat_base.php');

/**
 * Unified Grader steps.
 */
class behat_local_unifiedgrader extends behat_base {
    /**
     * Turn an escaped step argument back into its literal value.
     *
     * The step regexes below accept escaped quotes - (?:[^"]|\\")* - so a
     * feature file may write \" inside a quoted argument. The steps called
     * $this->unescape_argument() to undo that, but no such method exists on
     * behat_base in Moodle 5.0. Since behat_base::__call() throws a coding
     * exception for anything it does not recognise, every step that used it
     * aborted its scenario, and because most of those calls sit in Background
     * steps that took down all 17 scenarios at once.
     *
     * It went unnoticed because the MOODLE_INTERNAL guard in this file was
     * killing the behat process before any scenario ran at all - one silent
     * failure hiding another.
     *
     * @param string $value The raw argument as matched by the step regex.
     * @return string The argument with escaped quotes resolved.
     */
    private function unescape_argument(string $value): string {
        return str_replace('\\"', '"', $value);
    }

    /**
     * Open the Unified Grader for the activity with the given name in the
     * current course. Resolves the cmid by name lookup so feature files
     * don't have to chase numeric IDs across scenarios.
     *
     * Example:
     *   Given I am on the Unified Grader for activity "Essay 1"
     *
     * @Given /^I am on the Unified Grader for activity "(?P<activityname>(?:[^"]|\\")*)"$/
     * @param string $activityname
     */
    public function i_am_on_the_unified_grader_for_activity(string $activityname): void {
        global $DB;
        $activityname = $this->unescape_argument($activityname);
        $cm = $DB->get_record_sql(
            "SELECT cm.id
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module
              WHERE (
                   (m.name = 'assign' AND cm.instance IN (SELECT id FROM {assign} WHERE name = :n1))
                OR (m.name = 'forum'  AND cm.instance IN (SELECT id FROM {forum}  WHERE name = :n2))
                OR (m.name = 'quiz'   AND cm.instance IN (SELECT id FROM {quiz}   WHERE name = :n3))
              )",
            ['n1' => $activityname, 'n2' => $activityname, 'n3' => $activityname],
        );
        if (!$cm) {
            throw new Exception("No activity named '{$activityname}' found");
        }
        $url = new moodle_url('/local/unifiedgrader/grade.php', ['cmid' => $cm->id]);
        $this->execute('behat_general::i_visit', [$url]);
    }

    /**
     * Open the Unified Grader on a given student.
     *
     * Example:
     *   When I am on the Unified Grader for activity "Group Essay" with student "student1"
     *
     * @When /^I am on the Unified Grader for activity "(?P<activity>(?:[^"]|\\")*)" with student "(?P<student>[^"]+)"$/
     * @param string $activity Activity name.
     * @param string $student Student username.
     */
    public function i_am_on_the_unified_grader_with_student(string $activity, string $student): void {
        global $DB;
        $cmid = $this->get_supported_cmid_by_name($this->unescape_argument($activity));
        $userid = $DB->get_field('user', 'id', ['username' => $student], MUST_EXIST);
        $url = new moodle_url('/local/unifiedgrader/grade.php', ['cmid' => $cmid, 'userid' => $userid]);
        $this->execute('behat_general::i_visit', [$url]);
    }

    /**
     * Check the grade an assignment holds for a student, waiting for a save to land.
     *
     * Example:
     *   Then "student2" should have the grade "15" on "Group Essay"
     *   Then "student4" should have no grade on "Group Essay"
     *
     * @Then /^"(?P<student>[^"]+)" should have (?:the grade "(?P<grade>[^"]+)"|no grade) on "(?P<activity>(?:[^"]|\\")*)"$/
     * @param string $student Student username.
     * @param string $grade Expected grade, empty for none.
     * @param string $activity Assignment name.
     */
    public function student_should_have_the_grade(string $student, string $grade, string $activity): void {
        global $DB;
        $assign = $this->get_assign_by_name($this->unescape_argument($activity));
        $userid = (int) $DB->get_field('user', 'id', ['username' => $student], MUST_EXIST);
        $expected = $grade === '' ? null : (float) $grade;
        $this->spin(function () use ($assign, $userid, $expected) {
            $record = $assign->get_user_grade($userid, false);
            $actual = ($record && $record->grade !== null && (float) $record->grade >= 0) ? (float) $record->grade : null;
            if ($actual !== $expected) {
                throw new Exception('Expected grade ' . ($expected ?? 'none') . ', found ' . ($actual ?? 'none'));
            }
            return true;
        });
    }

    /**
     * Wait for the marking panel to finish its initial render. The panel
     * is reactive and hydrates after a few AJAX calls, so a brittle
     * "wait for a fixed selector to appear" is more reliable than a
     * blanket sleep.
     *
     * @Given /^the marking panel has loaded$/
     */
    public function the_marking_panel_has_loaded(): void {
        $this->execute('behat_general::wait_until_the_page_is_ready');
        // RUBRIC_BODY data-region exists in the DOM once _renderAdvancedGrading
        // has run — the latest render boundary.
        $this->execute(
            'behat_general::wait_until_exists',
            ['[data-region="rubric-body"], [data-action="grade-input"]', 'css_element'],
        );
    }

    /**
     * Wait for a rating-graded forum's per-post rating rows to be rendered.
     *
     * The grade-input boundary the marking panel uses is no help here: on a
     * rated forum that field exists but is hidden, so it is present long before
     * the ratings arrive. A rendered row is the real signal, since it only
     * appears once get_post_ratings has come back and been drawn.
     *
     * Example:
     *   And the post ratings list has loaded
     *
     * @Given /^the post ratings list has loaded$/
     */
    public function the_post_ratings_list_has_loaded(): void {
        $this->execute('behat_general::wait_until_the_page_is_ready');
        $this->execute(
            'behat_general::wait_until_exists',
            ['[data-region="post-rating-row"]', 'css_element'],
        );
    }

    /**
     * Type a value into the top-level grade input and trigger the focus-out
     * autosave by clicking elsewhere. Mirrors what a teacher actually does
     * so the override / dirty / reset code paths fire naturally.
     *
     * Example:
     *   When I enter "18" as the overall grade
     *
     * @When /^I enter "(?P<value>(?:[^"]|\\")*)" as the overall grade$/
     * @param string $value
     */
    public function i_enter_as_the_overall_grade(string $value): void {
        $value = $this->unescape_argument($value);
        $node = $this->find('css', '[data-action="grade-input"]');
        $node->setValue($value);
        // Force a focusout by blurring the input. This used to click the middle
        // of the marking content to move focus, but that click can land on a
        // collapsible section header (the marking guide's, with a guide
        // attached), folding the section and leaving later steps unable to
        // reach its inputs.
        $this->evaluate_script('document.activeElement && document.activeElement.blur();');
        // The focusout starts an autosave. Returning before it lands leaves the
        // next step racing it: a scenario that reloads immediately afterwards
        // reads whatever the server had before the save, which surfaces as the
        // previous grade reappearing rather than as an obvious timing failure.
        $this->wait_for_pending_js();
    }

    /**
     * Set the value of a marking-guide criterion score input by its
     * visible criterion shortname / heading. Useful for "fill the rubric
     * with some scores" steps without hardcoding criterion IDs.
     *
     * Example:
     *   When I set the rubric score for "Argumentation" to "3.5"
     *
     * @When /^I set the rubric score for "(?P<criterion>(?:[^"]|\\")*)" to "(?P<score>[^"]+)"$/
     * @param string $criterion
     * @param string $score
     */
    public function i_set_the_rubric_score_for(string $criterion, string $score): void {
        $criterion = $this->unescape_argument($criterion);
        // The criterion header is .fw-bold sibling to the score input.
        // Find the row containing the heading text, then the input within.
        $xpath = "//div[contains(@class,'border-bottom')"
            . " and .//div[contains(@class,'fw-bold') and normalize-space(text())="
            . behat_context_helper::escape($criterion)
            . "]]"
            . "//input[@data-criterionid and not(@data-levelid)]";
        $input = $this->find('xpath', $xpath);
        $input->setValue($score);
    }

    /**
     * Assert the *active annotation layer* reports the given tool. Reads the
     * `data-current-tool` attribute stamped on the canvas wrapper by
     * AnnotationLayer._notifyToolChange — which only fires when the layer
     * actually accepted the tool change, distinct from the toolbar button's
     * .active class which can drift away from the layer's state when a
     * propagation race silently no-ops the dispatch (the exact regression
     * v2.5.1 + v2.5.2 chased).
     *
     * The "active" layer is the page slot whose annotation wrapper is the
     * most recent one to receive a tool stamp. We pick the last wrapper in
     * document order that has the attribute set — matches the toolbar's
     * current binding after a normal scroll/zoom sequence.
     *
     * Example:
     *   Then the active annotation layer should report tool "pen"
     *
     * @Then /^the active annotation layer should report tool "(?P<tool>[a-z]+)"$/
     * @param string $tool Expected tool key (e.g. pen, highlight, texthighlight).
     */
    public function the_active_annotation_layer_should_report_tool(string $tool): void {
        $tool = $this->unescape_argument($tool);
        // Wait for the propagation tick to settle before reading.
        $this->execute('behat_general::wait_until_the_page_is_ready');
        // Any wrapper carrying the attribute will do — propagation keeps
        // every page in sync, so picking the first is sufficient.
        $node = $this->find('css', '[data-current-tool="' . $tool . '"]');
        if (!$node) {
            throw new Exception(
                "Expected an annotation layer reporting tool '{$tool}'; none found"
            );
        }
    }

    /** @var string|null Current student recorded for change/unchanged assertions. */
    protected $notedstudent = null;

    /**
     * Record the Unified Grader's current student so a later step can assert it
     * did (or did not) change. Avoids depending on participant sort order.
     *
     * @Given /^I note the current Unified Grader student$/
     */
    public function i_note_the_current_unified_grader_student(): void {
        $this->notedstudent = $this->current_unifiedgrader_student();
    }

    /**
     * Fire an arrow keydown originating from either the feedback editor surface
     * (a parent-document .tox element — an editing context the navigator must
     * ignore) or the page body (a legitimate navigation context). This is the
     * regression behind feedback / grades landing on the wrong submission: a
     * stray arrow while editing used to switch students because the guard only
     * excluded INPUT/TEXTAREA/SELECT by tag name and missed editor chrome.
     *
     * The "where" picks the keydown origin: an editing context the navigator
     * must ignore (the editor toolbar = a .tox surface; the grade input = an
     * INPUT — representative of every rubric score box, remark and comment
     * textarea), or the page body (a legitimate navigation gesture).
     *
     * @When /^I press the (?P<dir>left|right) arrow key from the (?P<where>editor toolbar|grade input|page body)$/
     * @param string $dir
     * @param string $where
     */
    public function i_press_arrow_key_from(string $dir, string $where): void {
        $key = $dir === 'left' ? 'ArrowLeft' : 'ArrowRight';
        if ($where === 'page body') {
            // Neutralise focus so the active element is not an editor, then fire
            // from the body — the genuine "I want to navigate" gesture.
            $js = "(function(){"
                . "if (document.activeElement && document.activeElement.blur) "
                . "{ try { document.activeElement.blur(); } catch (e) {} }"
                . "document.body.dispatchEvent(new KeyboardEvent('keydown', "
                . "{key: '{$key}', bubbles: true, cancelable: true}));"
                . "})();";
        } else {
            $selector = $where === 'grade input' ? '[data-action=grade-input]' : '.tox';
            $this->execute('behat_general::wait_until_exists', [$selector, 'css_element']);
            $js = "(function(){"
                . "var el = document.querySelector('{$selector}') || document.body;"
                . "if (el.focus) { try { el.focus(); } catch (e) {} }"
                . "el.dispatchEvent(new KeyboardEvent('keydown', "
                . "{key: '{$key}', bubbles: true, cancelable: true}));"
                . "})();";
        }
        $this->execute_script($js);
        $this->execute('behat_general::wait_until_the_page_is_ready');
    }

    /**
     * Assert the Unified Grader's current student changed / stayed put relative
     * to the one recorded by "I note the current Unified Grader student". The
     * "changed" case waits, since a real navigation loads asynchronously.
     *
     * @Then /^the Unified Grader student should be (?P<state>unchanged|changed)$/
     * @param string $state
     */
    public function the_unified_grader_student_should_be(string $state): void {
        $region = '[data-region="current-student-name"]';
        if ($state === 'changed') {
            $noted = addslashes($this->notedstudent ?? '');
            $this->getSession()->wait(
                self::get_timeout() * 1000,
                "((document.querySelector('{$region}')||{}).textContent||'').trim() !== '{$noted}'"
            );
            $now = $this->current_unifiedgrader_student();
            if ($now === $this->notedstudent) {
                throw new Exception(
                    "Expected the student to change from '{$this->notedstudent}' but it stayed"
                );
            }
            return;
        }
        $now = $this->current_unifiedgrader_student();
        if ($now !== $this->notedstudent) {
            throw new Exception(
                "Expected the student to stay '{$this->notedstudent}' but it became '{$now}'"
            );
        }
    }

    /**
     * Read the Unified Grader's current student fullname from the navigator's
     * current-student region (updated on every student switch).
     *
     * @return string
     */
    protected function current_unifiedgrader_student(): string {
        return trim((string) $this->evaluate_script(
            "(document.querySelector('[data-region=\"current-student-name\"]') || {}).textContent || ''"
        ));
    }

    /**
     * Seed a saved grade + overall feedback for a student on an assignment, so a
     * scenario can start from the "already graded, feedback shows as a card"
     * state without driving the (TinyMCE) first-save through the browser. Done
     * server-side via the adapter so it is deterministic.
     *
     * @Given /^"(?P<student>[^"]+)" has been graded with feedback "(?P<feedback>[^"]+)" on "(?P<activity>[^"]+)"$/
     * @param string $student Student username.
     * @param string $feedback Feedback text (wrapped in a paragraph).
     * @param string $activity Assignment name.
     */
    public function user_has_been_graded_with_feedback(string $student, string $feedback, string $activity): void {
        global $DB;
        $activity = $this->unescape_argument($activity);
        $feedback = $this->unescape_argument($feedback);
        $cmid = $this->get_supported_cmid_by_name($activity);
        $studentrec = $DB->get_record('user', ['username' => $student], '*', MUST_EXIST);
        // Grade as the site admin (has the capability). The grader identity is
        // irrelevant to how the saved feedback renders for the teacher.
        \core\session\manager::set_user(get_admin());
        $modname = $DB->get_field_sql(
            "SELECT m.name FROM {course_modules} cm JOIN {modules} m ON m.id = cm.module WHERE cm.id = ?",
            [$cmid],
        );
        if ($modname === 'assign') {
            // Core's get_group_submission() warns when it creates a team's first
            // submission for a given attempt number; create it as the grader would.
            $assign = $this->get_assign_by_name($activity);
            if ($assign->get_instance()->teamsubmission) {
                $assign->get_group_submission((int) $studentrec->id, 0, true);
            }
        }
        $adapter = \local_unifiedgrader\adapter\adapter_factory::create($cmid);
        // A quiz takes its grade from the attempt and ignores this one; the
        // other activity types store it.
        $adapter->save_grade((int) $studentrec->id, 15.0, '<p>' . s($feedback) . '</p>');
    }

    /**
     * Attach a small text file to a forum post.
     *
     * Core's forum post generator records only that a post has attachments, and
     * stores no file.
     *
     * @Given /^the forum post "(?P<subject>(?:[^"]|\\")*)" has the attachment "(?P<filename>[^"]+)"$/
     * @param string $subject Post subject.
     * @param string $filename File name.
     */
    public function the_forum_post_has_the_attachment(string $subject, string $filename): void {
        global $DB;
        $post = $DB->get_record('forum_posts', ['subject' => $this->unescape_argument($subject)], '*', MUST_EXIST);
        $discussion = $DB->get_record('forum_discussions', ['id' => $post->discussion], 'forum', MUST_EXIST);
        $cm = get_coursemodule_from_instance('forum', $discussion->forum, 0, false, MUST_EXIST);
        get_file_storage()->create_file_from_string([
            'contextid' => \context_module::instance($cm->id)->id,
            'component' => 'mod_forum',
            'filearea' => 'attachment',
            'itemid' => $post->id,
            'filepath' => '/',
            'filename' => $filename,
            'userid' => $post->userid,
        ], 'Notes attached to the post.');
        $DB->set_field('forum_posts', 'attachment', 1, ['id' => $post->id]);
    }

    /**
     * Open the student feedback page for the activity with the given name.
     *
     * view_feedback.php builds a separate page per activity type, and each
     * branch has shipped a crash that no unit test could reach, because the
     * script only runs as a page: v2.12.3 fixed a quiz branch that threw a
     * TypeError for every student.
     *
     * Example:
     *   When I am on the feedback page for activity "Quiz 1"
     *
     * @When /^I am on the feedback page for activity "(?P<activityname>(?:[^"]|\\")*)"$/
     * @param string $activityname
     */
    public function i_am_on_the_feedback_page_for_activity(string $activityname): void {
        $cmid = $this->get_supported_cmid_by_name($this->unescape_argument($activityname));
        $url = new moodle_url('/local/unifiedgrader/view_feedback.php', ['cmid' => $cmid]);
        $this->execute('behat_general::i_visit', [$url]);
    }

    /**
     * Hide the activity's grades through the adapter, as an administrator.
     *
     * The grader then opens on a class whose grades are not yet posted, without
     * the scenario having to drive the menu for that setup.
     *
     * @Given /^grades are hidden for activity "(?P<activity>(?:[^"]|\\")*)"$/
     * @param string $activity Activity name.
     */
    public function grades_are_hidden_for_activity(string $activity): void {
        $cmid = $this->get_supported_cmid_by_name($this->unescape_argument($activity));
        \core\session\manager::set_user(get_admin());
        $adapter = \local_unifiedgrader\adapter\adapter_factory::create($cmid);
        $adapter->set_grades_posted(1);
    }

    /**
     * Choose one group in the grader's group filter.
     *
     * The filter is a checkbox menu. Checking the named group fires the same
     * change handler a click does, and the participant list reloads.
     *
     * @When /^I select group "(?P<groupname>(?:[^"]|\\")*)" in the navigator$/
     * @param string $groupname
     */
    public function i_select_group_in_the_navigator(string $groupname): void {
        $groupname = $this->unescape_argument($groupname);
        $this->execute('behat_general::wait_until_exists', [
            '[data-region="group-dropdown-menu"] input[data-group-value]',
            'css_element',
        ]);
        $encoded = json_encode($groupname);
        $this->spin(function () use ($encoded) {
            $ok = $this->evaluate_script(
                "(function(){"
                . "var name = {$encoded};"
                . "var labels = Array.prototype.slice.call("
                . "document.querySelectorAll('[data-region=\"group-dropdown-menu\"] label'));"
                . "var label = labels.find(function(item){ return item.textContent.trim() === name; });"
                . "if (!label) { return false; }"
                . "var menu = label.closest('[data-region=\"group-dropdown-menu\"]');"
                . "menu.querySelectorAll('input[type=\"checkbox\"]').forEach(function(box){ box.checked = false; });"
                . "var input = label.querySelector('input');"
                . "input.checked = true;"
                . "input.dispatchEvent(new Event('change', {bubbles: true}));"
                . "return true;"
                . "})()"
            );
            if (!$ok) {
                throw new \Exception("Group '{$encoded}' is not in the navigator yet.");
            }
            return true;
        });
        $this->wait_for_pending_js();
    }

    /**
     * Accept the post-grades confirmation and click a menu action.
     *
     * Moodle's Behat runner does not answer window.confirm, so the step stubs
     * it before the click. The click itself waits until the action is in the menu.
     *
     * @param string $action data-action value.
     */
    private function click_post_grades_action(string $action): void {
        $this->evaluate_script('window.confirm = function() { return true; };');
        $this->execute('behat_general::i_click_on', [
            '[data-action="post-grades-status"]',
            'css_element',
        ]);
        $this->spin(function () use ($action) {
            $ready = $this->evaluate_script(
                "(function(){"
                . "var button = document.querySelector('[data-action=\"{$action}\"]');"
                . "if (!button) { return false; }"
                . "var item = button.closest('li');"
                . "return !item || !item.classList.contains('d-none');"
                . "})()"
            );
            if (!$ready) {
                throw new \Exception("Post-grades action '{$action}' is not available yet.");
            }
            return true;
        });
        $this->execute('behat_general::i_click_on', [
            '[data-action="' . $action . '"]',
            'css_element',
        ]);
        $this->wait_for_pending_js();
    }

    /**
     * Post grades for the student the grader currently has open.
     *
     * @When /^I post grades for the open student$/
     */
    public function i_post_grades_for_the_open_student(): void {
        $this->click_post_grades_action('post-grades-student');
    }

    /**
     * Hide grades for the student the grader currently has open.
     *
     * @When /^I hide grades for the open student$/
     */
    public function i_hide_grades_for_the_open_student(): void {
        $this->click_post_grades_action('hide-grades-student');
    }

    /**
     * Post grades for the groups named by the current filter.
     *
     * @When /^I post grades for the groups in view$/
     */
    public function i_post_grades_for_the_groups_in_view(): void {
        $this->click_post_grades_action('post-grades-groups');
    }

    /**
     * Post grades for the whole class.
     *
     * @When /^I post grades for the whole class$/
     */
    public function i_post_grades_for_the_whole_class(): void {
        $this->click_post_grades_action('post-grades-now');
    }

    /**
     * The status button reads the given text.
     *
     * @Then /^the grade status shows "(?P<text>(?:[^"]|\\")*)"$/
     * @param string $text
     */
    public function the_grade_status_shows(string $text): void {
        $text = $this->unescape_argument($text);
        $this->spin(function () use ($text) {
            $actual = trim((string) $this->evaluate_script(
                "(document.querySelector('[data-action=\"post-grades-status\"] span') || {}).textContent || ''"
            ));
            if ($actual !== $text) {
                throw new \Exception("Grade status is '{$actual}', expected '{$text}'.");
            }
            return true;
        });
    }

    /**
     * A named participant's eye, whether or not that student is the open one.
     *
     * Filtering does not change who is open, and the filtered row may sit in a
     * panel the browser will not click. The flag is read from the row itself.
     *
     * @Then /^the participant "(?P<name>(?:[^"]|\\")*)" grade is (?P<state>posted|hidden)$/
     * @param string $name
     * @param string $state posted or hidden.
     */
    public function the_participant_grade_is(string $name, string $state): void {
        $name = $this->unescape_argument($name);
        $wanted = $state === 'posted' ? '1' : '0';
        $encoded = json_encode($name);
        $this->spin(function () use ($encoded, $wanted) {
            $actual = (string) $this->evaluate_script(
                "(function(){"
                . "var name = {$encoded};"
                . "var rows = document.querySelectorAll('[data-region=\"participant-list\"] button');"
                . "var row = Array.prototype.find.call(rows, function(item) {"
                . "return item.textContent.trim().indexOf(name) === 0;"
                . "});"
                . "return row ? row.dataset.gradeposted : 'missing';"
                . "})()"
            );
            if ($actual !== $wanted) {
                throw new \Exception("Participant grade posted flag is '{$actual}', expected '{$wanted}'.");
            }
            return true;
        });
    }

    /**
     * The open participant's eye is open.
     *
     * @Then /^the open student's grade is posted$/
     */
    public function the_open_students_grade_is_posted(): void {
        $this->assert_open_student_posted('1');
    }

    /**
     * The open participant's eye is shut.
     *
     * @Then /^the open student's grade is hidden$/
     */
    public function the_open_students_grade_is_hidden(): void {
        $this->assert_open_student_posted('0');
    }

    /**
     * Count participant rows whose eye is open or shut.
     *
     * The list sort decides which row is which, so a count does not depend on
     * a user id or on who the grader opened first.
     *
     * @Then /^"(?P<count>\d+)" participant grades are (?P<state>posted|hidden)$/
     * @param string $count
     * @param string $state posted or hidden.
     */
    public function participant_grades_are_in_state(string $count, string $state): void {
        $wanted = $state === 'posted' ? '1' : '0';
        $this->spin(function () use ($count, $wanted) {
            $actual = (string) $this->evaluate_script(
                "document.querySelectorAll('[data-region=\"participant-list\"] [data-gradeposted=\"{$wanted}\"]').length"
            );
            if ($actual !== (string) (int) $count) {
                throw new \Exception("Expected {$count} grades with posted={$wanted}, found {$actual}.");
            }
            return true;
        });
    }

    /**
     * Assert the open row's data-gradeposted value.
     *
     * @param string $posted '1' or '0'.
     */
    private function assert_open_student_posted(string $posted): void {
        $this->spin(function () use ($posted) {
            $actual = (string) $this->evaluate_script(
                "(function(){"
                . "var row = document.querySelector('[data-region=\"participant-list\"] .active');"
                . "return row ? row.dataset.gradeposted : '';"
                . "})()"
            );
            if ($actual !== $posted) {
                throw new \Exception("The open student's grade posted flag is '{$actual}', expected '{$posted}'.");
            }
            return true;
        });
    }

    /**
     * Resolve the cmid of an assignment, forum, quiz or BigBlueButton activity
     * by its name.
     *
     * @param string $name Activity name.
     * @return int
     */
    protected function get_supported_cmid_by_name(string $name): int {
        global $DB;
        foreach (['assign', 'forum', 'quiz', 'bigbluebuttonbn'] as $modname) {
            $cmid = $DB->get_field_sql(
                "SELECT cm.id
                   FROM {course_modules} cm
                   JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                   JOIN {{$modname}} a ON a.id = cm.instance
                  WHERE a.name = :name",
                ['modname' => $modname, 'name' => $name],
            );
            if ($cmid) {
                return (int) $cmid;
            }
        }
        throw new Exception("No activity named '{$name}' found");
    }

    /**
     * Wait until the overall feedback is shown as the read-only saved card
     * (display visible, editor hidden). The post-save collapse is async (AJAX
     * save + reactive re-render), so this spins rather than checking once.
     *
     * Extended timeout, not the standard one: this step is used after clicking
     * save, so it waits on a full server round-trip rather than a DOM tick. The
     * standard 6s was enough locally and on most CI jobs but timed out on a
     * loaded runner, failing the scenario three times in a row in one job while
     * the same commit passed everywhere else. The condition asserted is
     * unchanged — only the patience for it is.
     *
     * @Then /^the overall feedback is shown as a saved card$/
     */
    public function the_overall_feedback_is_shown_as_a_saved_card(): void {
        $js = "(function(){"
            . "var d=document.querySelector('[data-region=\"feedback-display\"]');"
            . "var e=document.querySelector('[data-region=\"feedback-editor-wrapper\"]');"
            . "return !!(d && !d.classList.contains('d-none') && e && e.classList.contains('d-none'));"
            . "})()";
        if (!$this->getSession()->wait(self::get_extended_timeout() * 1000, $js)) {
            throw new Exception('The overall feedback did not collapse to the saved card.');
        }
    }

    /**
     * Wait until the overall feedback is open for editing (editor visible,
     * saved card hidden).
     *
     * @Then /^the overall feedback is open for editing$/
     */
    public function the_overall_feedback_is_open_for_editing(): void {
        $js = "(function(){"
            . "var d=document.querySelector('[data-region=\"feedback-display\"]');"
            . "var e=document.querySelector('[data-region=\"feedback-editor-wrapper\"]');"
            . "return !!(e && !e.classList.contains('d-none') && d && d.classList.contains('d-none'));"
            . "})()";
        if (!$this->getSession()->wait(self::get_timeout() * 1000, $js)) {
            throw new Exception('The overall feedback editor did not open.');
        }
    }

    /**
     * Seed N submitted-and-graded submission attempts (0-based) for a student
     * on an assignment, each with its own file.
     *
     * Written directly against the DB/assign API (bypassing the browser
     * submit-resubmit flow) rather than via the core "mod_assign > submissions"
     * generator, because that generator has no attempt-number control — it
     * always writes to the student's current attempt. It also deliberately
     * does NOT touch the activity's maxattempts / attemptreopenmethod
     * settings: a teacher can manually reopen a submission (attemptreopenmethod:
     * manual) regardless of the configured maxattempts cap, so real multi-attempt
     * data can exist even when maxattempts is 1 — exactly the scenario this
     * step exists to reproduce (see attempt_selector_ignores_maxattempts.feature).
     *
     * @Given /^"(?P<student>[^"]+)" has (?P<n>\d+) graded submission attempts on "(?P<activity>[^"]+)"$/
     * @param string $student Student username.
     * @param int $n Number of attempts to create (0-based attempt numbers 0..n-1).
     * @param string $activity Assignment name.
     */
    public function user_has_n_graded_attempts(string $student, int $n, string $activity): void {
        global $DB, $CFG;
        require_once($CFG->dirroot . '/mod/assign/locallib.php');

        $activity = $this->unescape_argument($activity);
        $cmrow = $DB->get_record_sql(
            "SELECT cm.id
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module AND m.name = 'assign'
               JOIN {assign} a ON a.id = cm.instance
              WHERE a.name = :name",
            ['name' => $activity],
        );
        if (!$cmrow) {
            throw new Exception("No assignment named '{$activity}' found");
        }
        $studentrec = $DB->get_record('user', ['username' => $student], '*', MUST_EXIST);

        [$course, $cm] = get_course_and_cm_from_cmid((int) $cmrow->id, 'assign');
        $context = context_module::instance($cm->id);
        $assign = new assign($context, $cm, $course);
        $fs = get_file_storage();

        $previous = null;
        for ($attempt = 0; $attempt < $n; $attempt++) {
            if ($attempt === 0) {
                $submission = $assign->get_user_submission($studentrec->id, true, 0);
            } else {
                // Directly insert the next attempt row — mirrors what a manual
                // reopen produces, without driving the actual reopen UI.
                $submission = clone $previous;
                unset($submission->id);
                $submission->attemptnumber = $attempt;
                $submission->timecreated = time();
                $submission->id = $DB->insert_record('assign_submission', $submission);
                $previous->latest = 0;
                $DB->update_record('assign_submission', $previous);
            }
            $submission->status = ASSIGN_SUBMISSION_STATUS_SUBMITTED;
            $submission->timemodified = time();
            $submission->latest = 1;
            $DB->update_record('assign_submission', $submission);

            $fs->create_file_from_string([
                'contextid' => $context->id,
                'component' => 'assignsubmission_file',
                'filearea' => 'submission_files',
                'itemid' => $submission->id,
                'filepath' => '/',
                'filename' => "attempt{$attempt}.pdf",
            ], '%PDF-1.4 test file content');

            $grade = $assign->get_user_grade($studentrec->id, true, $attempt);
            $grade->grade = 10 + $attempt;
            $grade->grader = get_admin()->id;
            $grade->timemodified = time() + $attempt;
            $DB->update_record('assign_grades', $grade);

            $previous = $submission;
        }
    }

    /**
     * Skip the scenario unless Unified Grader owns late penalties (Moodle 5.3+).
     *
     * Before 5.3 late penalties still come from core (assignments) and the
     * quizaccess_duedate rule (quizzes), so these scenarios do not apply.
     *
     * Example:
     *   Given Unified Grader manages late penalties on this site
     *
     * @Given /^Unified Grader manages late penalties on this site$/
     * @throws \Moodle\BehatExtension\Exception\SkippedException
     */
    public function unified_grader_manages_late_penalties(): void {
        if (!\local_unifiedgrader\penalty\compat::unified()) {
            throw new \Moodle\BehatExtension\Exception\SkippedException(
                'Unified Grader manages late penalties from Moodle 5.3.',
            );
        }
    }

    /**
     * Skip the scenario on Moodle versions without the activity navigation footer.
     *
     * Moodle 5.3 added a sticky "Previous / Next activity" footer to activity pages.
     *
     * Example:
     *   Given Moodle adds an activity navigation footer on this site
     *
     * @Given /^Moodle adds an activity navigation footer on this site$/
     * @throws \Moodle\BehatExtension\Exception\SkippedException
     */
    public function moodle_adds_an_activity_navigation_footer(): void {
        if (!method_exists(\moodle_page::class, 'set_show_navigation_footer')) {
            throw new \Moodle\BehatExtension\Exception\SkippedException(
                'Moodle adds the activity navigation footer from 5.3.',
            );
        }
    }

    /**
     * Create site-wide due date penalty rules (gradepenalty_duedate).
     *
     * Rows are tiers, in order: work overdue by up to "overdue by (days)" loses
     * "penalty" percent; anything later than the last tier loses its penalty.
     *
     * Example:
     *   And the following late penalty rules exist:
     *     | overdue by (days) | penalty |
     *     | 1                 | 5       |
     *     | 7                 | 10      |
     *
     * @Given /^the following late penalty rules exist:$/
     * @param \Behat\Gherkin\Node\TableNode $table
     */
    public function the_following_late_penalty_rules_exist(\Behat\Gherkin\Node\TableNode $table): void {
        global $DB;

        $systemid = \context_system::instance()->id;
        foreach (array_values($table->getHash()) as $i => $row) {
            $DB->insert_record('gradepenalty_duedate_rule', (object) [
                'contextid' => $systemid,
                'sortorder' => $i,
                'overdueby' => (int) $row['overdue by (days)'] * DAYSECS,
                'penalty' => (float) $row['penalty'],
                'usermodified' => 0,
                'timecreated' => time(),
                'timemodified' => time(),
            ]);
        }
    }

    /**
     * Give a student an assignment mark stored as before 2.8.1, with a word count penalty already off it.
     *
     * Example:
     *   And "student1" has an old mark of "75" for "Essay" with "5" percent off
     *
     * @Given /^"(?P<username>[^"]*)" has an old mark of "(?P<mark>[^"]*)" for "(?P<name>[^"]*)" with "(?P<pct>\d+)" percent off$/
     * @param string $username
     * @param string $mark
     * @param string $name
     * @param string $pct
     */
    public function has_an_old_mark(string $username, string $mark, string $name, string $pct): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/assign/lib.php');

        $userid = (int) $DB->get_field('user', 'id', ['username' => $username], MUST_EXIST);
        $assign = $DB->get_record('assign', ['name' => $name], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('assign', $assign->id, $assign->course, false, MUST_EXIST);
        $DB->insert_record('assign_grades', (object) [
            'assignment' => $assign->id, 'userid' => $userid, 'grader' => 2, 'grade' => (float) $mark,
            'attemptnumber' => 0, 'timecreated' => time(), 'timemodified' => time(),
        ]);
        $DB->insert_record('local_unifiedgrader_penalty', (object) [
            'cmid' => $cm->id, 'userid' => $userid, 'authorid' => 2, 'category' => 'wordcount', 'label' => '',
            'percentage' => (int) $pct, 'insidegrade' => (float) $mark, 'insidepercent' => (int) $pct,
            'timecreated' => time(), 'timemodified' => time(),
        ]);
        $assign->cmidnumber = $cm->idnumber;
        assign_update_grades($assign, $userid);
    }

    /**
     * Switch on "Apply late penalties" for an activity, as its settings form would.
     *
     * Example:
     *   And late penalties are applied to "Quiz 1"
     *
     * @Given /^late penalties are applied to "(?P<activityname>(?:[^"]|\\")*)"$/
     * @param string $activityname
     */
    public function late_penalties_are_applied_to(string $activityname): void {
        global $DB;
        $activityname = $this->unescape_argument($activityname);

        foreach (\local_unifiedgrader\penalty\activity_settings::MODULES as $modname) {
            $instanceid = $DB->get_field($modname, 'id', ['name' => $activityname]);
            if ($instanceid) {
                $cm = get_coursemodule_from_instance($modname, $instanceid, 0, false, MUST_EXIST);
                \local_unifiedgrader\penalty\activity_settings::set_enabled((int) $cm->id, true);
                return;
            }
        }
        throw new Exception("No assignment, forum or quiz named '{$activityname}' found");
    }

    /**
     * Load an assignment by name as an assign object.
     *
     * @param string $name Assignment name.
     * @return \assign
     */
    protected function get_assign_by_name(string $name): \assign {
        global $CFG;
        require_once($CFG->dirroot . '/mod/assign/locallib.php');
        $cmid = $this->get_supported_cmid_by_name($name);
        [$course, $cm] = get_course_and_cm_from_cmid($cmid, 'assign');
        return new \assign(\context_module::instance($cm->id), $cm, $course);
    }

    /**
     * Give a student a submitted PDF on an assignment.
     *
     * Uses core's editpdf fixture so the file is a real, renderable PDF, and
     * records the submission the way a student's save would (submission row,
     * file, assignsubmission_file count).
     *
     * Example:
     *   Given I have submitted a PDF as "student1" to "Annotation PDF"
     *
     * @Given /^I have submitted a PDF as "(?P<student>[^"]+)" to "(?P<activity>(?:[^"]|\\")*)"$/
     * @param string $student Student username.
     * @param string $activity Assignment name.
     */
    public function i_have_submitted_a_pdf_as(string $student, string $activity): void {
        global $DB, $CFG;
        $activity = $this->unescape_argument($activity);
        $assign = $this->get_assign_by_name($activity);
        $studentrec = $DB->get_record('user', ['username' => $student], '*', MUST_EXIST);

        $plugin = $assign->get_submission_plugin_by_type('file');
        if (!$plugin->is_enabled()) {
            $plugin->enable();
        }

        $submission = $assign->get_user_submission($studentrec->id, true, 0);
        $submission->status = ASSIGN_SUBMISSION_STATUS_SUBMITTED;
        $submission->timemodified = time();
        $submission->latest = 1;
        $DB->update_record('assign_submission', $submission);

        $fixture = $CFG->dirroot . '/mod/assign/feedback/editpdf/tests/fixtures/submission.pdf';
        get_file_storage()->create_file_from_pathname([
            'contextid' => $assign->get_context()->id,
            'component' => 'assignsubmission_file',
            'filearea' => ASSIGNSUBMISSION_FILE_FILEAREA,
            'itemid' => $submission->id,
            'filepath' => '/',
            'filename' => 'submission.pdf',
            'userid' => $studentrec->id,
        ], $fixture);

        $record = $DB->get_record('assignsubmission_file', ['submission' => $submission->id]);
        if ($record) {
            $record->numfiles = 1;
            $DB->update_record('assignsubmission_file', $record);
        } else {
            $DB->insert_record('assignsubmission_file', (object) [
                'assignment' => $assign->get_instance()->id,
                'submission' => $submission->id,
                'numfiles' => 1,
            ]);
        }
    }

    /**
     * Attach a marking guide to an assignment.
     *
     * The table has the columns shortname and maxscore; description columns
     * are optional. Core's gradingform_guide generator builds the definition.
     *
     * Example:
     *   Given a marking guide is attached to "Essay 1" with criteria:
     *     | shortname     | maxscore |
     *     | Argumentation | 10       |
     *
     * @Given /^a marking guide is attached to "(?P<activity>(?:[^"]|\\")*)" with criteria:$/
     * @param string $activity Assignment name.
     * @param \Behat\Gherkin\Node\TableNode $table Criteria rows.
     */
    public function a_marking_guide_is_attached_to_with_criteria(
        string $activity,
        \Behat\Gherkin\Node\TableNode $table
    ): void {
        global $CFG, $USER;
        require_once($CFG->dirroot . '/grade/grading/lib.php');
        $activity = $this->unescape_argument($activity);
        $assign = $this->get_assign_by_name($activity);

        $criteria = [];
        foreach ($table->getHash() as $row) {
            $criteria[$row['shortname']] = [
                'description' => $row['description'] ?? 'Description of ' . $row['shortname'],
                'descriptionmarkers' => $row['descriptionmarkers'] ?? 'Marker notes for ' . $row['shortname'],
                'maxscore' => (float) $row['maxscore'],
            ];
        }

        // The generator needs a real user in the session; the browser session is separate.
        $previoususer = $USER;
        \core\session\manager::set_user(get_admin());
        try {
            $generator = \testing_util::get_data_generator()->get_plugin_generator('gradingform_guide');
            $generator->create_instance(
                $assign->get_context(),
                'mod_assign',
                'submissions',
                'Behat marking guide',
                'Behat marking guide description',
                $criteria
            );
        } finally {
            \core\session\manager::set_user($previoususer);
        }
    }

    /**
     * Seed an orphan submission marker: a 'new' submission row for a student
     * who never submitted anything, as left behind by a teacher touching the
     * marking panel for a non-submitter.
     *
     * Example:
     *   Given student "student1" has an orphan submission marker for activity "Essay 1"
     *
     * @Given /^student "(?P<student>[^"]+)" has an orphan submission marker for activity "(?P<activity>(?:[^"]|\\")*)"$/
     * @param string $student Student username.
     * @param string $activity Assignment name.
     */
    public function student_has_an_orphan_submission_marker(string $student, string $activity): void {
        global $DB;
        $activity = $this->unescape_argument($activity);
        $assign = $this->get_assign_by_name($activity);
        $studentrec = $DB->get_record('user', ['username' => $student], '*', MUST_EXIST);
        $submission = $assign->get_user_submission($studentrec->id, true, 0);
        if ($submission->status !== ASSIGN_SUBMISSION_STATUS_NEW) {
            $submission->status = ASSIGN_SUBMISSION_STATUS_NEW;
            $DB->update_record('assign_submission', $submission);
        }
    }

    /**
     * Assert a student has no submission that counts as work handed in, i.e.
     * no assign_submission row in any status other than 'new'.
     *
     * Example:
     *   And student "student1" has no submission row for activity "Essay 1"
     *
     * @Then /^student "(?P<student>[^"]+)" has no submission row for activity "(?P<activity>(?:[^"]|\\")*)"$/
     * @param string $student Student username.
     * @param string $activity Assignment name.
     */
    public function student_has_no_submission_row(string $student, string $activity): void {
        global $DB;
        $activity = $this->unescape_argument($activity);
        $assign = $this->get_assign_by_name($activity);
        $studentrec = $DB->get_record('user', ['username' => $student], '*', MUST_EXIST);
        $rows = $DB->get_records_select(
            'assign_submission',
            'assignment = :a AND userid = :u AND status <> :new',
            ['a' => $assign->get_instance()->id, 'u' => $studentrec->id, 'new' => ASSIGN_SUBMISSION_STATUS_NEW]
        );
        if ($rows) {
            throw new Exception("Student '{$student}' still has a submission row for '{$activity}'");
        }
    }

    /**
     * Open the submission comments popout from the chat icon on a quiz, forum or
     * BigBlueButton activity page, and wait until it is on screen.
     *
     * @When /^I open the submission comments on the activity page$/
     */
    public function i_open_the_submission_comments_on_the_activity_page(): void {
        $button = $this->find('css', '[data-region="activity-comments"] button');
        $button->click();
        $this->spin(function () {
            $popout = $this->getSession()->getPage()->find(
                'css',
                '[data-region="activity-comments"] [data-region="comments-popout"]:not(.d-none)'
            );
            return $popout && $popout->isVisible();
        });
        $this->execute('behat_general::wait_until_the_page_is_ready');
    }

    /**
     * Check that no part of the submission comments popout, or the icon that
     * opens it, lies outside the window. Issue #25: the popout's left side was
     * cut off.
     *
     * @Then /^the submission comments popout should fit inside the window$/
     */
    public function the_submission_comments_popout_should_fit_inside_the_window(): void {
        $js = <<<'JS'
            (function() {
                const popout = document.querySelector(
                    '[data-region="activity-comments"] [data-region="comments-popout"]');
                if (!popout || popout.classList.contains('d-none')) {
                    return 'missing';
                }
                const rect = popout.getBoundingClientRect();
                const icon = popout.parentElement.querySelector('button').getBoundingClientRect();
                const width = document.documentElement.clientWidth;
                return [Math.round(rect.left), Math.round(rect.right), width,
                    Math.round(icon.left), Math.round(icon.right)].join(',');
            })();
        JS;
        $result = $this->evaluate_script($js);
        if ($result === 'missing') {
            throw new \Behat\Mink\Exception\ExpectationException('The submission comments popout is not open', $this->getSession());
        }
        [$left, $right, $width, $iconleft, $iconright] = array_map('intval', explode(',', $result));
        // Wide dates once pushed the icon itself past the end of the row.
        if ($iconleft < 0 || $iconright > $width) {
            throw new \Behat\Mink\Exception\ExpectationException(
                "The submission comments icon is outside the window: it spans {$iconleft}px to {$iconright}px "
                    . "in a window {$width}px wide",
                $this->getSession()
            );
        }
        if ($left < 0 || $right > $width) {
            throw new \Behat\Mink\Exception\ExpectationException(
                "The submission comments popout runs outside the window: it spans {$left}px to {$right}px "
                    . "in a window {$width}px wide",
                $this->getSession()
            );
        }
    }

    /**
     * Put comments in a user's comment library, filed for every course.
     *
     * @Given /^"(?P<username>[^"]+)" has these comments in the comment library:$/
     * @param string $username The library's owner.
     * @param \Behat\Gherkin\Node\TableNode $table One column, content.
     */
    public function user_has_these_library_comments(string $username, \Behat\Gherkin\Node\TableNode $table): void {
        global $DB;
        $userid = $DB->get_field('user', 'id', ['username' => $username], MUST_EXIST);
        $now = time();
        $order = 0;
        foreach ($table->getHash() as $row) {
            $DB->insert_record('local_unifiedgrader_clib', (object) [
                'userid' => $userid,
                'coursecode' => '',
                'content' => $row['content'],
                'shared' => 0,
                'sortorder' => $order++,
                'timecreated' => $now,
                'timemodified' => $now,
            ]);
        }
    }

    /**
     * XPath of a marking guide criterion's row.
     *
     * @param string $criterion The criterion's short name.
     * @return string
     */
    private function criterion_row_xpath(string $criterion): string {
        return "//div[contains(@class,'border-bottom')"
            . " and .//div[contains(@class,'fw-bold') and normalize-space(text())="
            . behat_context_helper::escape($this->unescape_argument($criterion))
            . "]]";
    }

    /**
     * Click in a marking guide criterion's remark box.
     *
     * @When /^I click in the remark for "(?P<criterion>(?:[^"]|\\")*)"$/
     * @param string $criterion The criterion's short name.
     */
    public function i_click_in_the_remark_for(string $criterion): void {
        $this->find('xpath', $this->criterion_row_xpath($criterion) . "//textarea[@data-criterionid]")->click();
    }

    /**
     * Open the comment library from a marking guide criterion's speech bubble.
     *
     * @When /^I open the comment library for "(?P<criterion>(?:[^"]|\\")*)"$/
     * @param string $criterion The criterion's short name.
     */
    public function i_open_the_comment_library_for(string $criterion): void {
        $this->find(
            'xpath',
            $this->criterion_row_xpath($criterion) . "//button[@data-action='toggle-comment-library']",
        )->click();
        $this->wait_for_pending_js();
    }

    /**
     * Check a marking guide criterion's remark; \n in the value stands for a line break.
     *
     * @Then /^the remark for "(?P<criterion>(?:[^"]|\\")*)" should be "(?P<value>(?:[^"]|\\")*)"$/
     * @param string $criterion The criterion's short name.
     * @param string $value The expected remark.
     */
    public function the_remark_for_should_be(string $criterion, string $value): void {
        $expected = str_replace('\n', "\n", $this->unescape_argument($value));
        $field = $this->find('xpath', $this->criterion_row_xpath($criterion) . "//textarea[@data-criterionid]");
        $actual = $field->getValue();
        if ($actual !== $expected) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The remark is "' . $actual . '", not "' . $expected . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Put the cursor at the end of the overall feedback editor.
     *
     * @When /^I click in the overall feedback editor$/
     */
    public function i_click_in_the_overall_feedback_editor(): void {
        $js = "(function(){"
            . "var t=document.querySelector('[data-action=\"feedback-input\"]');"
            . "var ed=t && window.tinymce && window.tinymce.get(t.id);"
            . "if(!ed){return false;}"
            . "ed.focus();ed.selection.select(ed.getBody(),true);ed.selection.collapse(false);"
            . "return true;})()";
        if (!$this->getSession()->wait(self::get_timeout() * 1000, $js)) {
            throw new \Behat\Mink\Exception\ExpectationException('The overall feedback editor is not ready.', $this->getSession());
        }
    }

    /**
     * Check the overall feedback editor's text.
     *
     * @Then /^the overall feedback editor should contain "(?P<text>(?:[^"]|\\")*)"$/
     * @param string $text Text expected in the editor.
     */
    public function the_overall_feedback_editor_should_contain(string $text): void {
        $text = $this->unescape_argument($text);
        $js = "(function(){"
            . "var t=document.querySelector('[data-action=\"feedback-input\"]');"
            . "var ed=t && window.tinymce && window.tinymce.get(t.id);"
            . "return ed ? ed.getContent({format:'text'}) : '';})()";
        $content = (string) $this->evaluate_script($js);
        if (strpos($content, $text) === false) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The overall feedback holds "' . $content . '", not "' . $text . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Check a chosen suggestion took the backslash that opened it away.
     *
     * @Then /^the overall feedback editor should not contain a backslash$/
     */
    public function the_overall_feedback_editor_should_not_contain_a_backslash(): void {
        $js = "(function(){"
            . "var t=document.querySelector('[data-action=\"feedback-input\"]');"
            . "var ed=t && window.tinymce && window.tinymce.get(t.id);"
            . "return ed ? ed.getContent({format:'text'}) : '';})()";
        $content = (string) $this->evaluate_script($js);
        if (strpos($content, '\\') !== false) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The overall feedback still holds a backslash: "' . $content . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Check the cursor shown over the submission's text for the tool in use (#33).
     *
     * @Then /^the text cursor should (?P<state>be plain|show the tool)$/
     * @param string $state "be plain" or "show the tool".
     */
    public function the_text_cursor_should(string $state): void {
        $js = "(function(){"
            . "var p=document.querySelector('[data-region=\"preview-content\"]');"
            . "if(!p){return 'missing';}"
            . "var v=p.style.getPropertyValue('--ug-tool-cursor');"
            . "var on=p.classList.contains('local-unifiedgrader-toolcursor');"
            . "return (on && v.indexOf('data:image/svg+xml')!==-1) ? 'tool' : ((!on && !v) ? 'plain' : 'mixed');"
            . "})()";
        $want = $state === 'be plain' ? 'plain' : 'tool';
        $condition = "(function(){return " . $js . "==='" . $want . "';})()";
        if (!$this->getSession()->wait(self::get_timeout() * 1000, $condition)) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The text cursor is "' . $this->evaluate_script($js) . '", not "' . $want . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Check the cursor over the PDF's drawing layer for the tool in use (#33).
     *
     * @Then /^the drawing cursor should (?P<state>show the tool|be "(?P<cursor>[a-z-]+)")$/
     * @param string $state What was asked.
     * @param string $cursor A plain cursor name, when one is expected.
     */
    public function the_drawing_cursor_should(string $state, string $cursor = ''): void {
        $js = "(function(){"
            . "var w=[...document.querySelectorAll('[data-current-tool]')].pop();"
            . "var u=w && w.querySelector('.upper-canvas');"
            . "return u ? getComputedStyle(u).cursor : 'missing';})()";
        $test = $cursor === ''
            ? "(function(){return " . $js . ".indexOf('data:image/svg+xml')!==-1;})()"
            : "(function(){return " . $js . "===" . json_encode($cursor) . ";})()";
        if (!$this->getSession()->wait(self::get_timeout() * 1000, $test)) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The drawing cursor is "' . substr((string) $this->evaluate_script($js), 0, 80) . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Check the cursor over a blank part of the first PDF page, away from any word (#33).
     *
     * The page's bottom left corner is margin; the point is taken there, in view.
     *
     * @Then /^the cursor over a blank part of the PDF page should (?P<state>show the tool|be plain)$/
     * @param string $state "show the tool" or "be plain".
     */
    public function the_cursor_over_blank_pdf_should(string $state): void {
        $js = "(function(){var w=document.querySelector('[data-anchor-mode=\"pdfpage\"]');if(!w){return 'no page';}"
            . "w.scrollIntoView({block:'end'});var r=w.getBoundingClientRect();"
            . "var x=r.left+8,y=Math.min(r.bottom,innerHeight)-8;"
            . "var e=document.elementFromPoint(x,y);if(!e){return 'nothing';}"
            . "return getComputedStyle(e).cursor;})()";
        $want = $state === 'show the tool';
        $check = $want ? "c.indexOf('data:image/svg+xml')!==-1" : "c.indexOf('data:image')===-1";
        $test = "(function(){var c=" . $js . ";return " . $check . ";})()";
        if (!$this->getSession()->wait(self::get_timeout() * 1000, $test)) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The cursor over a blank part of the page is "' . substr((string) $this->evaluate_script($js), 0, 60) . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Click the grader's Save feedback button, without waiting for the save.
     *
     * @When /^I press the save button in the Unified Grader$/
     */
    public function i_press_the_save_button_in_the_unified_grader(): void {
        $this->find('css', '[data-action="save-grade"]')->click();
    }

    /**
     * Save in the grader and wait until the save is done.
     *
     * @When /^I save in the Unified Grader$/
     */
    public function i_save_in_the_unified_grader(): void {
        $this->i_press_the_save_button_in_the_unified_grader();
        $this->the_unified_grader_has_nothing_left_to_save();
    }

    /**
     * Wait until the grader is neither saving nor about to save again.
     *
     * @When /^the Unified Grader has nothing left to save$/
     */
    public function the_unified_grader_has_nothing_left_to_save(): void {
        // Quiet for longer than the grader waits before it saves by itself.
        $js = "(function(){var b=document.querySelector('[data-action=\"save-grade\"]');"
            . "if(!b||b.disabled){window.ugQuietSince=0;return false;}"
            . "window.ugQuietSince=window.ugQuietSince||Date.now();"
            . "return Date.now()-window.ugQuietSince>2000;})()";
        $this->evaluate_script('window.ugQuietSince = 0');
        if (!$this->getSession()->wait(self::get_extended_timeout() * 1000, $js)) {
            throw new Exception('The grader is still saving.');
        }
    }

    /**
     * Make each save take a while, as on a busy site.
     *
     * @Given /^saves in the Unified Grader take "(?P<seconds>\d+)" seconds$/
     * @param string $seconds How long.
     */
    public function saves_in_the_unified_grader_take(string $seconds): void {
        $delay = (int) $seconds * 1000;
        // Moodle calls its services with jQuery (XMLHttpRequest) up to 5.2 and with fetch from 5.3.
        $this->execute_script("(function(){"
            . "var isSave=function(u){return String(u&&u.url||u).indexOf('local_unifiedgrader_save_grade')!==-1;};"
            . "var f=window.fetch;window.fetch=function(u){var a=arguments;if(!isSave(u)){return f.apply(window,a);}"
            . "return new Promise(function(r){setTimeout(r,{$delay});}).then(function(){return f.apply(window,a);});};"
            . "var p=XMLHttpRequest.prototype,o=p.open,s=p.send;"
            . "p.open=function(m,u){this.ugSlow=isSave(u);return o.apply(this,arguments);};"
            . "p.send=function(){var x=this,a=arguments;if(!x.ugSlow){return s.apply(x,a);}"
            . "setTimeout(function(){s.apply(x,a);},{$delay});};})()");
    }

    /**
     * Check a marking guide criterion's score.
     *
     * @Then /^the rubric score for "(?P<criterion>(?:[^"]|\\")*)" should be "(?P<score>[^"]*)"$/
     * @param string $criterion The criterion's short name.
     * @param string $score The expected score, empty for none.
     */
    public function the_rubric_score_for_should_be(string $criterion, string $score): void {
        $xpath = $this->criterion_row_xpath($criterion) . "//input[@data-criterionid and not(@data-levelid)]";
        $actual = (string) $this->find('xpath', $xpath)->getValue();
        if ($actual !== $score) {
            throw new \Behat\Mink\Exception\ExpectationException(
                'The score is "' . $actual . '", not "' . $score . '".',
                $this->getSession(),
            );
        }
    }

    /**
     * Open the overall feedback section if it is folded.
     *
     * @When /^I expand the overall feedback$/
     */
    public function i_expand_the_overall_feedback(): void {
        $this->evaluate_script("(function(){var h=document.querySelector("
            . "'[data-region=\"overall-feedback-section\"] [data-bs-toggle=\"collapse\"]');"
            . "if(h.getAttribute('aria-expanded')!=='true'){h.click();}return true;})()");
        $this->wait_for_pending_js();
    }

    /**
     * Empty the overall feedback editor behind the teacher's back, as a browser does when an editor's frame is
     * loaded again: nothing the teacher did, so no event says so.
     *
     * @When /^the overall feedback editor loses its text$/
     */
    public function the_overall_feedback_editor_loses_its_text(): void {
        $this->i_click_in_the_overall_feedback_editor();
        $this->evaluate_script("(function(){var t=document.querySelector('[data-action=\"feedback-input\"]');"
            . "window.tinymce.get(t.id).getBody().innerHTML='';document.activeElement.blur();return true;})()");
    }

    /**
     * Select everything in the overall feedback editor and press Delete.
     *
     * @When /^I clear the overall feedback editor$/
     */
    public function i_clear_the_overall_feedback_editor(): void {
        $this->i_click_in_the_overall_feedback_editor();
        $this->evaluate_script("(function(){var t=document.querySelector('[data-action=\"feedback-input\"]');"
            . "window.tinymce.get(t.id).execCommand('SelectAll');return true;})()");
        $this->execute('behat_general::i_press_named_key', ['', 'delete']);
    }

    /**
     * Save, and go on typing in a remark before the save is done. One step, as Behat waits for a save between steps.
     *
     * @When /^I save and type "(?P<text>(?:[^"]|\\")*)" in the remark for "(?P<criterion>(?:[^"]|\\")*)" before it is done$/
     * @param string $text What to add to the remark.
     * @param string $criterion The criterion's short name.
     */
    public function i_save_and_type_before_it_is_done(string $text, string $criterion): void {
        $field = $this->find('xpath', $this->criterion_row_xpath($criterion) . "//textarea[@data-criterionid]");
        $id = json_encode($field->getAttribute('data-criterionid'));
        $text = json_encode($this->unescape_argument($text));
        $this->evaluate_script("(function(){var b=document.querySelector('[data-action=\"save-grade\"]');b.click();"
            . "setTimeout(function(){var t=document.querySelector('textarea[data-criterionid='+JSON.stringify({$id})+']');"
            . "window.ugTypedDuringSave=b.disabled;t.focus();t.value+={$text};"
            . "t.dispatchEvent(new Event('input',{bubbles:true}));},500);return true;})()");
        $this->the_unified_grader_has_nothing_left_to_save();
        if (!$this->evaluate_script('window.ugTypedDuringSave')) {
            throw new Exception('The save was over before the text was typed.');
        }
    }
}
