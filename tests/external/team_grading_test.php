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

namespace local_unifiedgrader\external;

use local_unifiedgrader\adapter\adapter_factory;
use local_unifiedgrader\penalty\compat;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/assign/locallib.php');

/**
 * Saving one grade and feedback for every member of a team (issue #26).
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\external\save_grade
 * @covers     \local_unifiedgrader\adapter\assign_adapter::get_grading_team
 */
final class team_grading_test extends \advanced_testcase {
    /**
     * A team assignment out of 100, as the teacher.
     *
     * Students 0-2 are Team Blue, student 3 is Team Red on their own, student 4
     * is in no group and student 5 is in both teams. Team Blue has submitted.
     *
     * @param array $modparams Extra assignment settings.
     * @return \stdClass The grading scenario, with blue, red, assign and gradeitem.
     */
    private function team_scenario(array $modparams = []): \stdClass {
        $plugingen = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $s = $plugingen->create_grading_scenario('assign', [
            'studentcount' => 6,
            'modparams' => array_merge(['teamsubmission' => 1, 'grade' => 100], $modparams),
        ]);
        $gen = $this->getDataGenerator();
        $s->blue = $gen->create_group(['courseid' => $s->course->id, 'name' => 'Team Blue']);
        $s->red = $gen->create_group(['courseid' => $s->course->id, 'name' => 'Team Red']);
        foreach ([0, 1, 2, 5] as $i) {
            $gen->create_group_member(['groupid' => $s->blue->id, 'userid' => $s->students[$i]->id]);
        }
        foreach ([3, 5] as $i) {
            $gen->create_group_member(['groupid' => $s->red->id, 'userid' => $s->students[$i]->id]);
        }

        $s->assign = new \assign($s->context, $s->cm, $s->course);
        $this->submit_for_team($s, (int) $s->students[0]->id);
        $s->gradeitem = \grade_item::fetch([
            'itemtype' => 'mod', 'itemmodule' => 'assign', 'iteminstance' => $s->activity->id, 'itemnumber' => 0,
        ]);
        $this->setUser($s->teacher);
        return $s;
    }

    /**
     * Submit the team's work, as one of its members.
     *
     * @param \stdClass $s The scenario.
     * @param int $userid A team member.
     */
    private function submit_for_team(\stdClass $s, int $userid): void {
        global $DB;
        $submission = $s->assign->get_group_submission($userid, 0, true);
        $submission->status = ASSIGN_SUBMISSION_STATUS_SUBMITTED;
        $submission->timemodified = time();
        $DB->update_record('assign_submission', $submission);
    }

    /**
     * Save for a student, as the marking panel does.
     *
     * @param \stdClass $s The scenario.
     * @param int $userid The student on screen.
     * @param bool $applytogroup Whether to save for the whole team.
     * @param array $extra Other save_grade arguments, by name.
     * @return array The web service's cleaned result.
     */
    private function save(\stdClass $s, int $userid, bool $applytogroup, array $extra = []): array {
        $result = save_grade::execute(
            (int) $s->cm->id,
            $userid,
            $extra['grade'] ?? 72.0,
            $extra['feedback'] ?? '<p>Well argued as a team.</p>',
            FORMAT_HTML,
            $extra['advancedgradingdata'] ?? '',
            $extra['draftitemid'] ?? 0,
            0,
            $extra['attemptnumber'] ?? -1,
            false,
            $applytogroup,
        );
        return \core_external\external_api::clean_returnvalue(save_grade::execute_returns(), $result);
    }

    /**
     * A student's grade and feedback, as the grader reads them back.
     *
     * @param \stdClass $s The scenario.
     * @param int $i The student's index.
     * @return array get_grade_data's result.
     */
    private function grade_of(\stdClass $s, int $i): array {
        return adapter_factory::create((int) $s->cm->id)->get_grade_data((int) $s->students[$i]->id);
    }

    /**
     * Every member of the team gets the grade and feedback; nobody else does.
     */
    public function test_applies_to_every_member_of_the_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $result = $this->save($s, (int) $s->students[1]->id, true);

        $this->assertTrue($result['success']);
        $this->assertSame((int) $s->students[1]->id, $result['members'][0]['userid']);
        $this->assertEqualsCanonicalizing(
            [(int) $s->students[0]->id, (int) $s->students[1]->id, (int) $s->students[2]->id],
            array_column($result['members'], 'userid'),
        );
        $this->assertSame(['saved'], array_values(array_unique(array_column($result['members'], 'status'))));

        foreach ([0, 1, 2] as $i) {
            $data = $this->grade_of($s, $i);
            $this->assertEqualsWithDelta(72.0, $data['grade'], 0.001, "Student {$i}");
            $this->assertStringContainsString('Well argued as a team.', $data['feedback'], "Student {$i}");
            $cell = \grade_grade::fetch(['itemid' => $s->gradeitem->id, 'userid' => $s->students[$i]->id]);
            $this->assertEqualsWithDelta(72.0, $cell->finalgrade, 0.001, "Gradebook for student {$i}");
        }
        foreach ([3, 4] as $i) {
            $this->assertNull($this->grade_of($s, $i)['grade'], "Student {$i} is not in Team Blue");
        }
    }

    /**
     * A word count penalty goes to the whole team when asked, and is removed from the whole team; others do not.
     */
    public function test_word_count_penalty_applies_to_the_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $this->save($s, (int) $s->students[0]->id, true);
        $cmid = (int) $s->cm->id;
        $percentages = fn(): array => array_map(
            fn(int $i): int => \local_unifiedgrader\penalty_manager::get_total_percentage($cmid, (int) $s->students[$i]->id),
            [0, 1, 2, 3],
        );

        save_penalty::execute($cmid, (int) $s->students[1]->id, 'other', 'Conduct', 5, 0, true);
        $this->assertSame([0, 5, 0, 0], $percentages(), 'Another penalty is about one person');

        $saved = save_penalty::execute($cmid, (int) $s->students[0]->id, 'wordcount', '', 7, 0, true);
        $this->assertSame([7, 12, 7, 0], $percentages());

        // Again, with another percentage: it takes the place of the first.
        save_penalty::execute($cmid, (int) $s->students[0]->id, 'wordcount', '', 9, 0, true);
        $this->assertSame([9, 14, 9, 0], $percentages());

        delete_penalty::execute($cmid, $saved['penaltyid'], true);
        $this->assertSame([0, 5, 0, 0], $percentages());

        save_penalty::execute($cmid, (int) $s->students[2]->id, 'wordcount', '', 7);
        $this->assertSame([0, 5, 7, 0], $percentages(), 'Without the switch, the one student');
    }

    /**
     * With the switch off, only the student on screen is graded, as before.
     */
    public function test_without_applytogroup_only_the_student_is_saved(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $result = $this->save($s, (int) $s->students[0]->id, false);

        $this->assertTrue($result['success']);
        $this->assertSame([], $result['members']);
        $this->assertEqualsWithDelta(72.0, $this->grade_of($s, 0)['grade'], 0.001);
        $this->assertNull($this->grade_of($s, 1)['grade']);
    }

    /**
     * A student in no group, or in two, has no team: only they are saved.
     *
     * mod_assign would put both in its "default group" and grade every
     * ungrouped student at once.
     */
    public function test_student_without_exactly_one_group_is_saved_alone(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        // Their work is in mod_assign's default group. Saving for a student
        // there before it has a submission trips an undefined variable in
        // assign::get_group_submission(), with or without a team save.
        $this->submit_for_team($s, (int) $s->students[4]->id);
        $adapter = adapter_factory::create((int) $s->cm->id);

        foreach ([4, 5] as $i) {
            $this->assertNull($adapter->get_grading_team((int) $s->students[$i]->id), "Student {$i}");
            $result = $this->save($s, (int) $s->students[$i]->id, true, ['grade' => 40.0]);
            $this->assertSame([], $result['members'], "Student {$i}");
            $this->assertEqualsWithDelta(40.0, $this->grade_of($s, $i)['grade'], 0.001, "Student {$i}");
        }
        foreach ([0, 1, 2, 3] as $i) {
            $this->assertNull($this->grade_of($s, $i)['grade'], "Student {$i}");
        }
    }

    /**
     * The team is reported with its name, its members and its current attempt.
     */
    public function test_grading_team_describes_the_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $team = adapter_factory::create((int) $s->cm->id)->get_grading_team((int) $s->students[2]->id);

        $this->assertSame((int) $s->blue->id, $team['groupid']);
        $this->assertSame('Team Blue', $team['name']);
        $this->assertEqualsCanonicalizing(
            [(int) $s->students[0]->id, (int) $s->students[1]->id, (int) $s->students[2]->id],
            $team['userids'],
        );
        $this->assertSame(0, $team['attemptnumber']);

        $this->assertNull(adapter_factory::create((int) $s->cm->id)->get_grading_team((int) $s->students[2]->id + 1000));
    }

    /**
     * An individual assignment has no teams.
     */
    public function test_individual_assignment_has_no_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario(['teamsubmission' => 0]);

        $result = $this->save($s, (int) $s->students[0]->id, true);

        $this->assertSame([], $result['members']);
        $this->assertNull($this->grade_of($s, 1)['grade']);
    }

    /**
     * The marking panel's switch is told the team, by the web service it loads from.
     */
    public function test_team_summary_names_the_team_and_its_members(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $result = \core_external\external_api::clean_returnvalue(
            get_grade_data::execute_returns(),
            get_grade_data::execute((int) $s->cm->id, (int) $s->students[0]->id),
        );

        $team = $result['team'];
        $this->assertSame('team', $team['state']);
        $this->assertSame('Team Blue', $team['name']);
        $this->assertSame(3, $team['membercount']);
        $this->assertSame(0, $team['othersdiffer']);
        $this->assertEqualsCanonicalizing(
            [fullname($s->students[0]), fullname($s->students[1]), fullname($s->students[2])],
            array_column($team['members'], 'fullname'),
        );
    }

    /**
     * Members with a grade or feedback of their own are counted, until the team's replaces it.
     */
    public function test_team_summary_counts_members_with_their_own_mark(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $adapter = adapter_factory::create((int) $s->cm->id);

        $this->save($s, (int) $s->students[1]->id, false, ['grade' => 50.0, 'feedback' => '<p>Ben alone.</p>']);
        $this->assertSame(1, $adapter->get_team_summary((int) $s->students[0]->id)['othersdiffer']);
        // Student 1 has the mark; the others have none, so nothing of theirs would be lost.
        $this->assertSame(0, $adapter->get_team_summary((int) $s->students[1]->id)['othersdiffer']);

        $this->save($s, (int) $s->students[0]->id, true);
        $this->assertSame(0, $adapter->get_team_summary((int) $s->students[0]->id)['othersdiffer']);
        $this->assertSame(0, $adapter->get_team_summary((int) $s->students[2]->id)['othersdiffer']);
    }

    /**
     * A student in no group, or in two, has no team; an individual assignment has no summary.
     */
    public function test_team_summary_without_a_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $adapter = adapter_factory::create((int) $s->cm->id);

        foreach ([4, 5] as $i) {
            $team = $adapter->get_team_summary((int) $s->students[$i]->id);
            $this->assertSame('nogroup', $team['state']);
            $this->assertSame(0, $team['membercount']);
        }

        $individual = $this->team_scenario(['teamsubmission' => 0]);
        $this->assertNull(adapter_factory::create((int) $individual->cm->id)->get_team_summary(
            (int) $individual->students[0]->id,
        ));
    }

    /**
     * Under blind marking the switch gives the team's size, not who is in it.
     */
    public function test_team_summary_under_blind_marking(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario(['blindmarking' => 1]);

        $team = adapter_factory::create((int) $s->cm->id)->get_team_summary((int) $s->students[0]->id);

        $this->assertSame('team', $team['state']);
        $this->assertSame('', $team['name']);
        $this->assertSame([], $team['members']);
        $this->assertSame(3, $team['membercount']);
    }

    /**
     * A member whose gradebook mark was overridden, and a member whose grade is
     * already released, still get the team's mark.
     *
     * mod_assign's own apply-to-team skips both without a word.
     */
    public function test_overridden_and_released_members_get_the_mark(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario(['markingworkflow' => 1]);

        $s->gradeitem->update_final_grade((int) $s->students[1]->id, 40, 'gradebook');
        $flags = $s->assign->get_user_flags((int) $s->students[2]->id, true);
        $flags->workflowstate = ASSIGN_MARKING_WORKFLOW_STATE_RELEASED;
        $s->assign->update_user_flags($flags);

        $result = $this->save($s, (int) $s->students[0]->id, true);

        $this->assertSame(['saved'], array_values(array_unique(array_column($result['members'], 'status'))));
        foreach ([1, 2] as $i) {
            $this->assertEqualsWithDelta(72.0, $this->grade_of($s, $i)['grade'], 0.001, "Student {$i}");
        }
        $flags = $s->assign->get_user_flags((int) $s->students[2]->id, false);
        $this->assertSame(ASSIGN_MARKING_WORKFLOW_STATE_RELEASED, $flags->workflowstate);
    }

    /**
     * A member whose gradebook cell is locked is reported, and the rest are saved.
     */
    public function test_locked_member_is_reported_and_the_others_saved(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $lockedid = (int) $s->students[2]->id;
        $s->gradeitem->update_final_grade($lockedid, 40, 'gradebook');
        $cell = \grade_grade::fetch(['itemid' => $s->gradeitem->id, 'userid' => $lockedid]);
        $cell->set_locked(1);

        $result = $this->save($s, (int) $s->students[0]->id, true);

        $this->assertTrue($result['success']);
        $outcomes = array_column($result['members'], null, 'userid');
        $this->assertSame('saved', $outcomes[(int) $s->students[1]->id]['status']);
        $this->assertSame('failed', $outcomes[$lockedid]['status']);
        $this->assertNotEmpty($outcomes[$lockedid]['message']);
        $this->assertEqualsWithDelta(72.0, $this->grade_of($s, 1)['grade'], 0.001);
        $cell = \grade_grade::fetch(['itemid' => $s->gradeitem->id, 'userid' => $lockedid]);
        $this->assertEqualsWithDelta(40.0, $cell->finalgrade, 0.001);
    }

    /**
     * A rubric filling reaches every member, with the grade it gives.
     */
    public function test_rubric_is_applied_to_every_member(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $rubricgen = $this->getDataGenerator()->get_plugin_generator('gradingform_rubric');
        $rubricgen->create_instance($s->context, 'mod_assign', 'submissions', 'Team rubric', '', [
            'Argument' => ['Missing' => 0, 'Partial' => 1, 'Complete' => 2],
        ]);
        $definition = adapter_factory::create((int) $s->cm->id)->get_grading_definition();
        $criterion = $definition['criteria'][0];
        $complete = end($criterion['levels']);

        $filling = json_encode(['criteria' => [$criterion['id'] => ['levelid' => $complete['id'], 'remark' => '']]]);
        // The marking panel sends the rubric's total along with the filling.
        $result = $this->save($s, (int) $s->students[0]->id, true, ['grade' => 100.0, 'advancedgradingdata' => $filling]);

        $this->assertSame(['saved'], array_values(array_unique(array_column($result['members'], 'status'))));
        foreach ([0, 1, 2] as $i) {
            $this->assertEqualsWithDelta(100.0, $this->grade_of($s, $i)['grade'], 0.001, "Student {$i}");
        }
    }

    /**
     * An image pasted into the feedback is stored for every member, not only
     * the student on screen.
     */
    public function test_pasted_image_reaches_every_member(): void {
        global $CFG, $DB;
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $usercontext = \context_user::instance($s->teacher->id);
        $draftitemid = file_get_unused_draft_itemid();
        get_file_storage()->create_file_from_string([
            'contextid' => $usercontext->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => $draftitemid, 'filepath' => '/', 'filename' => 'diagram.png',
        ], 'not really a png');
        $url = "{$CFG->wwwroot}/draftfile.php/{$usercontext->id}/user/draft/{$draftitemid}/diagram.png";

        $this->save($s, (int) $s->students[0]->id, true, [
            'feedback' => '<p>See <img src="' . $url . '" alt="diagram"></p>',
            'draftitemid' => $draftitemid,
        ]);

        foreach ([0, 1, 2] as $i) {
            $grade = $s->assign->get_user_grade((int) $s->students[$i]->id, false, 0);
            $comment = $DB->get_record('assignfeedback_comments', ['grade' => $grade->id], '*', MUST_EXIST);
            $this->assertStringContainsString('@@PLUGINFILE@@/diagram.png', $comment->commenttext, "Student {$i}");
            $this->assertStringNotContainsString('draftfile.php', $comment->commenttext, "Student {$i}");
            $this->assertTrue(get_file_storage()->file_exists(
                $s->context->id,
                'assignfeedback_comments',
                'feedback',
                $grade->id,
                '/',
                'diagram.png',
            ), "File for student {$i}");
        }
    }

    /**
     * A save that reopens the submission grades every member on the attempt
     * that was marked, and opens only one new attempt for the team.
     */
    public function test_reopening_keeps_every_member_on_the_marked_attempt(): void {
        global $DB;
        $this->resetAfterTest();
        $s = $this->team_scenario([
            'attemptreopenmethod' => ASSIGN_ATTEMPT_REOPEN_METHOD_AUTOMATIC,
            'maxattempts' => ASSIGN_UNLIMITED_ATTEMPTS,
        ]);

        $this->save($s, (int) $s->students[0]->id, true);

        $this->assertSame(2, $DB->count_records('assign_submission', [
            'assignment' => $s->activity->id, 'groupid' => $s->blue->id,
        ]));
        foreach ([0, 1, 2] as $i) {
            $grade = $s->assign->get_user_grade((int) $s->students[$i]->id, false, 0);
            $this->assertNotFalse($grade, "Student {$i}");
            $this->assertEqualsWithDelta(72.0, (float) $grade->grade, 0.001, "Student {$i}");
        }
    }

    /**
     * Each member keeps their own late penalty: a member with an extension
     * gets the team's mark without the deduction the others have.
     */
    public function test_each_member_keeps_their_own_late_penalty(): void {
        global $DB;
        $this->resetAfterTest();
        compat::reset_cache();
        if (!compat::unified()) {
            $this->markTestSkipped('Unified late penalties need Moodle 5.3 or later.');
        }
        $systemid = \context_system::instance()->id;
        foreach ([[DAYSECS, 10], [2 * DAYSECS, 20]] as $i => [$overdueby, $penalty]) {
            $DB->insert_record('gradepenalty_duedate_rule', (object) [
                'contextid' => $systemid, 'sortorder' => $i, 'overdueby' => $overdueby, 'penalty' => $penalty,
                'usermodified' => 0, 'timecreated' => time(), 'timemodified' => time(),
            ]);
        }
        $s = $this->team_scenario(['duedate' => time() - 5 * DAYSECS, 'gradepenalty' => 1]);
        $s->assign->save_user_extension((int) $s->students[1]->id, time() + DAYSECS);

        $this->save($s, (int) $s->students[0]->id, true);

        $final = fn(int $i) => (float) \grade_grade::fetch([
            'itemid' => $s->gradeitem->id, 'userid' => $s->students[$i]->id,
        ])->finalgrade;
        $this->assertEqualsWithDelta(52.0, $final(0), 0.001, 'Late: 20% of 100 off');
        $this->assertEqualsWithDelta(72.0, $final(1), 0.001, 'Extension: no deduction');
        $this->assertEqualsWithDelta(52.0, $final(2), 0.001, 'Late: 20% of 100 off');
    }
}
