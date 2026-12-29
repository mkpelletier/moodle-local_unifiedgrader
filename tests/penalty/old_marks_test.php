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
 * Tests for assignment marks stored with the marker's penalties already off (before 2.8.1).
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_unifiedgrader;

use local_unifiedgrader\penalty\compat;
use local_unifiedgrader\penalty\service;

/**
 * Tests for assignment marks stored with the marker's penalties already off (before 2.8.1).
 *
 * The marker gave 80 of 100 with a 5% penalty; the old version stored 75.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\penalty_manager
 * @covers     \local_unifiedgrader\feedback_data_helper
 * @covers     ::local_unifiedgrader_note_penalties_inside_marks
 * @covers     ::local_unifiedgrader_advanced_grading_totals
 */
final class old_marks_test extends \advanced_testcase {
    /** @var int When 2.8.1 was installed on the site. */
    private int $installed;

    protected function setUp(): void {
        global $CFG, $DB;
        parent::setUp();
        $this->resetAfterTest();
        $this->setAdminUser();
        require_once($CFG->libdir . '/gradelib.php');
        require_once($CFG->dirroot . '/local/unifiedgrader/db/upgradelib.php');
        compat::reset_cache();
        set_config('gradepenalty_enabledmodules', '');

        $this->installed = time() - 100 * DAYSECS;
        $DB->delete_records('upgrade_log', ['plugin' => 'local_unifiedgrader']);
        foreach (['2026073100' => -DAYSECS, '2026080600' => 0, '2026122900' => 90 * DAYSECS] as $version => $offset) {
            $DB->insert_record('upgrade_log', (object) [
                'type' => 0, 'plugin' => 'local_unifiedgrader', 'targetversion' => (string) $version,
                'info' => 'Test', 'userid' => 2, 'timemodified' => $this->installed + $offset,
            ]);
        }
    }

    /**
     * A paper marked with the old version: a stored mark of 75 with 5% off, and 75 in the gradebook.
     *
     * @param int $marked When it was marked.
     * @param int $penalised When the penalty was added.
     * @return \stdClass With cmid, userid, courseid, assignid and itemid.
     */
    private function old_paper(int $marked = 0, int $penalised = 0): \stdClass {
        global $DB;
        $marked = $marked ?: $this->installed - 10 * DAYSECS;
        $gen = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $s = $gen->create_grading_scenario('assign', ['modparams' => ['grade' => 100, 'gradepenalty' => 1]]);
        $userid = (int) $s->students[0]->id;
        $gen->create_assign_submission($s->activity, $userid);
        external\save_grade::execute((int) $s->cm->id, $userid, 75.0);
        $penaltyid = penalty_manager::save_penalty((int) $s->cm->id, $userid, 2, 'wordcount', '', 5);
        $DB->update_record('local_unifiedgrader_penalty', (object) [
            'id' => $penaltyid,
            'timecreated' => $penalised ?: $marked - MINSECS,
            'timemodified' => $penalised ?: $marked - MINSECS,
        ]);
        $DB->set_field('assign_grades', 'timemodified', $marked, ['assignment' => $s->activity->id, 'userid' => $userid]);
        return (object) [
            'cmid' => (int) $s->cm->id,
            'userid' => $userid,
            'courseid' => (int) $s->course->id,
            'assignid' => (int) $s->activity->id,
            'itemid' => (int) $DB->get_field('grade_items', 'id', [
                'itemmodule' => 'assign', 'iteminstance' => $s->activity->id,
            ]),
            'penaltyid' => $penaltyid,
        ];
    }

    /**
     * The student's final grade in the gradebook.
     *
     * @param \stdClass $paper From old_paper().
     * @return float
     */
    private function final_grade(\stdClass $paper): float {
        global $DB;
        return (float) $DB->get_field('grade_grades', 'finalgrade', ['itemid' => $paper->itemid, 'userid' => $paper->userid]);
    }

    /**
     * The mark a penalty is noted as being inside, or null.
     *
     * @param \stdClass $paper From old_paper().
     * @return float|null
     */
    private function inside(\stdClass $paper): ?float {
        return penalty_manager::get_penalties($paper->cmid, $paper->userid)[0]['insidegrade'];
    }

    /**
     * The upgrade notes only penalties that were there when an old mark was stored, and changes no grade.
     */
    public function test_upgrade_finds_old_marks(): void {
        global $DB;
        $old = $this->old_paper();
        $after = $this->old_paper($this->installed - 10 * DAYSECS, $this->installed - 9 * DAYSECS);
        $new = $this->old_paper($this->installed + DAYSECS);
        $grades = $DB->get_records('grade_grades', null, 'id');
        $marks = $DB->get_records('assign_grades', null, 'id');

        $this->assertSame(1, local_unifiedgrader_note_penalties_inside_marks(2026122900));

        $this->assertEqualsWithDelta(75, $this->inside($old), 0.001);
        $this->assertNull($this->inside($after));
        $this->assertNull($this->inside($new));
        $this->assertEquals($grades, $DB->get_records('grade_grades', null, 'id'));
        $this->assertEquals($marks, $DB->get_records('assign_grades', null, 'id'));

        // Running it again finds nothing more.
        $this->assertSame(0, local_unifiedgrader_note_penalties_inside_marks(2026122900));
    }

    /**
     * A site that started with a later version has no such marks; one that skips 2.8.1 has only such marks.
     */
    public function test_upgrade_depends_on_the_site_history(): void {
        global $DB;
        $paper = $this->old_paper();
        $DB->delete_records('upgrade_log', ['plugin' => 'local_unifiedgrader']);
        $this->assertSame(0, local_unifiedgrader_note_penalties_inside_marks(2026122900));
        $this->assertNull($this->inside($paper));

        $this->assertSame(1, local_unifiedgrader_note_penalties_inside_marks(2026073100));
        $this->assertEqualsWithDelta(75, $this->inside($paper), 0.001);
    }

    /**
     * A mark equal to its marking guide total never had the penalty taken off.
     *
     * @dataProvider guide_provider
     * @param float $score What the guide comes to, of 100.
     * @param int $noted How many penalties the upgrade should note.
     */
    public function test_upgrade_compares_the_marking_guide(float $score, int $noted): void {
        global $DB;
        $paper = $this->old_paper();
        $areaid = $DB->insert_record('grading_areas', (object) [
            'contextid' => \context_module::instance($paper->cmid)->id,
            'component' => 'mod_assign', 'areaname' => 'submissions', 'activemethod' => 'guide',
        ]);
        $definitionid = $DB->insert_record('grading_definitions', (object) [
            'areaid' => $areaid, 'method' => 'guide', 'name' => 'Guide', 'status' => 20,
            'timecreated' => 1, 'usercreated' => 2, 'timemodified' => 1, 'usermodified' => 2,
        ]);
        $criterionid = $DB->insert_record('gradingform_guide_criteria', (object) [
            'definitionid' => $definitionid, 'sortorder' => 1, 'shortname' => 'Argument', 'maxscore' => 50,
        ]);
        $instanceid = $DB->insert_record('grading_instances', (object) [
            'definitionid' => $definitionid, 'raterid' => 2, 'status' => 1, 'timemodified' => 1,
            'itemid' => $DB->get_field('assign_grades', 'id', ['assignment' => $paper->assignid]),
        ]);
        $DB->insert_record('gradingform_guide_fillings', (object) [
            'instanceid' => $instanceid, 'criterionid' => $criterionid, 'score' => $score / 2,
        ]);

        $this->assertSame($noted, local_unifiedgrader_note_penalties_inside_marks(2026122900));
    }

    /**
     * Guide totals for a stored mark of 75 with a 5% penalty.
     *
     * @return array
     */
    public static function guide_provider(): array {
        return [
            'the penalty is off the mark' => [80, 1],
            'the mark is the guide total' => [75, 0],
        ];
    }

    /**
     * Nothing that works the grade out afresh takes the penalty off a second time.
     */
    public function test_penalty_is_not_taken_off_again(): void {
        if (!compat::unified()) {
            $this->markTestSkipped('Needs Moodle 5.3 or later.');
        }
        $paper = $this->old_paper();
        $this->put_in_gradebook($paper, 75, 0);
        local_unifiedgrader_note_penalties_inside_marks(2026122900);

        external\get_penalties::execute($paper->cmid, $paper->userid);
        $this->assertEqualsWithDelta(75, $this->final_grade($paper), 0.01, 'opened');
        external\save_grade::execute($paper->cmid, $paper->userid, 75.0);
        $this->assertEqualsWithDelta(75, $this->final_grade($paper), 0.01, 'saved again');
        service::resync($paper->cmid, $paper->userid);
        $this->assertEqualsWithDelta(75, $this->final_grade($paper), 0.01, 'settings changed');

        // A new mark is a mark as given, so the penalty comes off it.
        external\save_grade::execute($paper->cmid, $paper->userid, 80.0);
        $this->assertEqualsWithDelta(75, $this->final_grade($paper), 0.01, 'given the full mark');
        external\save_grade::execute($paper->cmid, $paper->userid, 60.0);
        $this->assertEqualsWithDelta(55, $this->final_grade($paper), 0.01, 'marked again');
    }

    /**
     * A late paper from a frozen gradebook keeps its grade when the new calculation is accepted.
     */
    public function test_accepting_the_new_calculation(): void {
        global $DB;
        if (!compat::unified()) {
            $this->markTestSkipped('Needs Moodle 5.3 or later.');
        }
        $DB->insert_record('gradepenalty_duedate_rule', (object) [
            'contextid' => \context_system::instance()->id, 'sortorder' => 0, 'overdueby' => 10 * DAYSECS,
            'penalty' => 20, 'usermodified' => 0, 'timecreated' => 1, 'timemodified' => 1,
        ]);
        $paper = $this->old_paper();
        $DB->set_field('assign', 'duedate', time() - 5 * DAYSECS, ['id' => $paper->assignid]);
        $this->put_in_gradebook($paper, 55, 20);
        $freeze = 'gradebook_calculations_freeze_' . $paper->courseid;
        set_config($freeze, \core_grades\penalty_manager::PENALTY_CALCULATION_FREEZE_VERSION);
        local_unifiedgrader_note_penalties_inside_marks(2026122900);

        external\save_grade::execute($paper->cmid, $paper->userid, 75.0);
        $this->assertEqualsWithDelta(55, $this->final_grade($paper), 0.01, 'saved while frozen');

        // What Moodle's "Accept grade changes" button does.
        $this->put_in_gradebook($paper, 55, 20);
        \core_grades\penalty_manager::repair_penalised_rawgrade($paper->courseid);
        $DB->set_field('grade_items', 'needsupdate', 1, ['courseid' => $paper->courseid]);
        unset_config($freeze);
        grade_regrade_final_grades($paper->courseid);
        $this->assertEqualsWithDelta(55, $this->final_grade($paper), 0.01, 'accepted');
        external\get_penalties::execute($paper->cmid, $paper->userid);
        $this->assertEqualsWithDelta(55, $this->final_grade($paper), 0.01, 'opened after accepting');
    }

    /**
     * A penalty that is changed later costs only the difference.
     */
    public function test_changed_penalty(): void {
        $paper = $this->old_paper();
        local_unifiedgrader_note_penalties_inside_marks(2026122900);
        $this->assertEqualsWithDelta(0, penalty_manager::get_total_deduction($paper->cmid, $paper->userid, 100), 0.001);

        external\save_penalty::execute($paper->cmid, $paper->userid, 'wordcount', '', 8);
        $this->assertEqualsWithDelta(3, penalty_manager::get_total_deduction($paper->cmid, $paper->userid, 100), 0.001);

        // One that is added later comes off in full.
        external\save_penalty::execute($paper->cmid, $paper->userid, 'other', 'Sources', 10);
        $this->assertEqualsWithDelta(13, penalty_manager::get_total_deduction($paper->cmid, $paper->userid, 100), 0.001);
    }

    /**
     * The student's card adds up: the mark before the penalty, the penalty, and the grade they have.
     */
    public function test_student_card_adds_up(): void {
        $paper = $this->old_paper();
        local_unifiedgrader_note_penalties_inside_marks(2026122900);
        $card = feedback_data_helper::penalty_breakdown($paper->cmid, $paper->userid, [
            'gradevalue' => 75.0, 'percentage' => 75, 'maxgrade' => 100,
        ]);
        $this->assertSame('80 / 100', $card['awarded']);
        $this->assertSame('-5', $card['rows'][0]['marks']);
        $this->assertSame('-5', $card['totalmarks']);
        $this->assertSame('75 / 100', $card['final']);
    }

    /**
     * Set the gradebook cell as Moodle 5.0 left it, with every penalty off the raw grade.
     *
     * @param \stdClass $paper From old_paper().
     * @param float $grade The raw and final grade.
     * @param float $deducted The late deduction recorded beside it.
     */
    private function put_in_gradebook(\stdClass $paper, float $grade, float $deducted): void {
        global $DB;
        $cell = $DB->get_record('grade_grades', ['itemid' => $paper->itemid, 'userid' => $paper->userid], '*', MUST_EXIST);
        $cell->rawgrade = $grade;
        $cell->finalgrade = $grade;
        $cell->deductedmark = $deducted;
        $DB->update_record('grade_grades', $cell);
    }
}
