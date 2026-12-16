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

namespace local_unifiedgrader\penalty;

use local_unifiedgrader\adapter\adapter_factory;
use mod_quiz\quiz_attempt;
use mod_quiz\quiz_settings;
use question_engine;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/quiz/locallib.php');
require_once($CFG->libdir . '/gradelib.php');

/**
 * Quiz penalties before Moodle 5.3, where the gradebook cell is pinned.
 *
 * Before 5.3 a deduction is held by pushing the reduced grade and overriding
 * the cell, so that the quiz cannot put its own total back. The quizaccess_duedate
 * rule does this for the late penalty, and Unified Grader for its own penalties
 * (word count, other). A new mark from the quiz must still reach the gradebook,
 * less every deduction in force.
 *
 * Moodle 5.1 and 5.2 run this for real in CI. On 5.3 the pre-5.3 path is
 * forced by putting mod_quiz's version back before the quiz due date, which is
 * the switch both this plugin and quizaccess_duedate read.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\observer
 * @covers     \local_unifiedgrader\adapter\quiz_adapter
 */
final class quiz_legacy_penalties_test extends \advanced_testcase {
    /** @var int The due date: five days ago. */
    private int $duedate;

    protected function setUp(): void {
        parent::setUp();
        $this->resetAfterTest();
        if (compat::unified()) {
            // Moodle 5.1 (2025100600) quiz version: before the quiz due date.
            set_config('version', 2025100600, 'mod_quiz');
        }
        compat::reset_cache();
        if (compat::unified()) {
            $this->markTestSkipped('Could not select the pre-5.3 penalty path.');
        }
        set_config('enable_quiz', 1, 'local_unifiedgrader');
        $this->duedate = time() - 5 * DAYSECS;
    }

    protected function tearDown(): void {
        compat::reset_cache();
        parent::tearDown();
    }

    /**
     * Control: the late penalty alone, from quizaccess_duedate, survives marking.
     */
    public function test_late_penalty_alone_survives_marking(): void {
        $s = $this->scenario(true);
        $this->mark($s, 2, 6.0);
        $this->assert_final($s, 60.0 - 10.0);
        $this->mark($s, 1, 6.0);
        $this->assert_final($s, 100.0 - 10.0);
    }

    /**
     * Unified Grader's own penalty alone survives marking, latest and earlier attempt.
     */
    public function test_own_penalty_alone_survives_marking(): void {
        $s = $this->scenario(false);
        $this->mark($s, 2, 6.0);
        $this->penalise($s, 5);
        $this->assert_final($s, 60.0 - 5.0);

        $this->mark($s, 2, 3.0);
        $this->assert_final($s, 30.0 - 5.0);
        $this->mark($s, 1, 6.0);
        $this->assert_final($s, 100.0 - 5.0);
    }

    /**
     * Both together: the late penalty and Unified Grader's own one each come off once.
     */
    public function test_late_and_own_penalties_survive_marking(): void {
        $s = $this->scenario(true);
        $this->mark($s, 2, 6.0);
        $this->penalise($s, 5);
        $this->assert_final($s, 60.0 - 10.0 - 5.0);

        $this->mark($s, 2, 3.0);
        $this->assert_final($s, 30.0 - 10.0 - 5.0);
        $this->mark($s, 1, 6.0);
        $this->assert_final($s, 100.0 - 10.0 - 5.0);
    }

    /**
     * A new, better attempt submitted after Unified Grader's penalty reaches the gradebook.
     */
    public function test_own_penalty_survives_a_new_attempt(): void {
        // Two true/false questions (4 and 6 marks), nothing to mark by hand.
        $s = $this->scenario(false, false, false);
        $this->penalise($s, 5);
        $this->assert_final($s, 40.0 - 5.0);

        // Attempt 2, both right: 100.
        $this->attempt($s, 2, 1, time(), 1);
        $this->assert_final($s, 100.0 - 5.0);
    }

    /**
     * A value a teacher typed into the gradebook is left alone by a later penalty.
     */
    public function test_teacher_override_is_left_alone(): void {
        $s = $this->scenario(false);
        $this->mark($s, 2, 6.0);
        $this->item($s)->update_final_grade((int) $s->student->id, 77.0, 'gradebook', false);

        $this->penalise($s, 5);
        $this->mark($s, 2, 3.0);
        $this->assert_final($s, 77.0);
        $this->assertTrue((bool) $this->cell($s)->is_overridden(), 'still the teacher\'s override');
    }

    /**
     * A cell pinned by this plugin before 3.2.3 is released by the next save in the grader.
     */
    public function test_old_pin_is_released_by_marking(): void {
        $s = $this->scenario(false);
        $this->mark($s, 2, 6.0);
        $this->penalise($s, 5);
        // The pin the earlier code put on a penalised quiz cell.
        $this->item($s)->update_final_grade((int) $s->student->id, 55.0, gradebook_writer::SOURCE, false);
        $this->assertTrue((bool) $this->cell($s)->is_overridden());

        $this->mark($s, 2, 3.0);
        $this->assert_final($s, 30.0 - 5.0);
        $this->assertFalse((bool) $this->cell($s)->is_overridden(), 'pin released');
    }

    /**
     * A quiz worth 100: true/false 4 marks, essay 6, highest attempt counts.
     *
     * Attempt 1 is half a day late (10% under the access rule), true/false right.
     * Attempt 2 is three days late, true/false wrong. Both essays await marking.
     *
     * @param bool $duedaterule Whether the quizaccess_duedate late penalty is on.
     * @param bool $secondattempt Whether to make attempt 2.
     * @param bool $essay False for a second true/false question in place of the essay;
     *                    attempt 1 then answers it wrongly.
     * @return \stdClass
     */
    private function scenario(bool $duedaterule, bool $secondattempt = true, bool $essay = true): \stdClass {
        global $DB;

        $gen = $this->getDataGenerator();
        $course = $gen->create_course();
        $quiz = $gen->get_plugin_generator('mod_quiz')->create_instance([
            'course' => $course->id, 'questionsperpage' => 0, 'grade' => 100.0, 'sumgrades' => 0,
            'attempts' => 0, 'grademethod' => QUIZ_GRADEHIGHEST,
        ]);
        $qgen = $gen->get_plugin_generator('core_question');
        $cat = $qgen->create_question_category();
        quiz_add_quiz_question($qgen->create_question('truefalse', null, ['category' => $cat->id])->id, $quiz, 0, 4);
        $second = $essay ? 'essay' : 'truefalse';
        quiz_add_quiz_question($qgen->create_question($second, null, ['category' => $cat->id])->id, $quiz, 0, 6);
        \mod_quiz\grade_calculator::create(quiz_settings::create($quiz->id))->recompute_quiz_sumgrades();
        $cm = get_coursemodule_from_instance('quiz', $quiz->id);

        if ($duedaterule) {
            if (!\core_component::get_component_directory('quizaccess_duedate')) {
                $this->markTestSkipped('quizaccess_duedate is not installed.');
            }
            // 2.1.0 recalculates through quiz_save_best_grade(), removed in Moodle 5.2.
            if ((int) get_config('quizaccess_duedate', 'version') < 2026121600) {
                $this->markTestSkipped('quizaccess_duedate before 2.1.1 fails on Moodle 5.2 and later.');
            }
            $DB->insert_record('quizaccess_duedate_instances', (object) [
                'quizid' => $quiz->id, 'duedate' => $this->duedate, 'penaltyenabled' => 1,
                'penalty' => 10, 'penaltycapenabled' => 0, 'penaltycap' => 0,
            ]);
        }

        $teacher = $gen->create_user();
        $student = $gen->create_user();
        $gen->enrol_user($teacher->id, $course->id, 'editingteacher');
        $gen->enrol_user($student->id, $course->id, 'student');

        $s = (object) ['quiz' => $quiz, 'cm' => $cm, 'teacher' => $teacher, 'student' => $student];
        $this->attempt($s, 1, 1, $this->duedate + DAYSECS / 2, $essay ? null : 0);
        if ($secondattempt) {
            $this->attempt($s, 2, 0, $this->duedate + 3 * DAYSECS);
        }
        $this->setUser($teacher);
        return $s;
    }

    /**
     * Mark an attempt's essay in the grader.
     *
     * @param \stdClass $s The scenario.
     * @param int $attempt Attempt number.
     * @param float $essay The essay mark, out of 6.
     */
    private function mark(\stdClass $s, int $attempt, float $essay): void {
        $this->setUser($s->teacher);
        $adapter = adapter_factory::create((int) $s->cm->id);
        $slot = (int) json_decode(
            $adapter->get_grade_data_for_attempt((int) $s->student->id, $attempt)['gradingdefinition'],
            true,
        )['criteria'][0]['id'];
        // The grader's save, as the save_grade web service makes it for a quiz.
        $adapter->save_grade((int) $s->student->id, null, '', FORMAT_HTML, [
            'method' => 'quizmanual',
            'questions' => [$slot => ['mark' => $essay, 'comment' => '']],
        ], 0, 0, $attempt);
    }

    /**
     * Add a Unified Grader "other" penalty, as the grader's penalty button does.
     *
     * @param \stdClass $s The scenario.
     * @param int $percentage The percentage.
     */
    private function penalise(\stdClass $s, int $percentage): void {
        $this->setUser($s->teacher);
        \local_unifiedgrader\external\save_penalty::execute(
            (int) $s->cm->id,
            (int) $s->student->id,
            'other',
            'Referencing',
            $percentage,
        );
    }

    /**
     * The quiz's grade item.
     *
     * @param \stdClass $s The scenario.
     * @return \grade_item
     */
    private function item(\stdClass $s): \grade_item {
        return \grade_item::fetch([
            'itemtype' => 'mod', 'itemmodule' => 'quiz', 'iteminstance' => $s->quiz->id, 'itemnumber' => 0,
        ]);
    }

    /**
     * The student's gradebook cell.
     *
     * @param \stdClass $s The scenario.
     * @return \grade_grade
     */
    private function cell(\stdClass $s): \grade_grade {
        return \grade_grade::fetch(['itemid' => $this->item($s)->id, 'userid' => (int) $s->student->id]);
    }

    /**
     * The gradebook's final grade.
     *
     * @param \stdClass $s The scenario.
     * @param float $expected Expected final grade.
     */
    private function assert_final(\stdClass $s, float $expected): void {
        $grade = $this->cell($s);
        $this->assertNotFalse($grade, 'gradebook cell');
        $this->assertEqualsWithDelta($expected, (float) $grade->finalgrade, 0.01, 'final grade');
    }

    /**
     * Finish an attempt.
     *
     * @param \stdClass $s The scenario.
     * @param int $number Attempt number.
     * @param int $tf 1 for the right true/false answer, 0 for the wrong one.
     * @param int $when When it was submitted.
     * @param int|null $secondtf Answer to a second true/false question, or null for the essay.
     */
    private function attempt(\stdClass $s, int $number, int $tf, int $when, ?int $secondtf = null): void {
        $this->setUser($s->student);
        $quizobj = quiz_settings::create($s->quiz->id, $s->student->id);
        $quba = question_engine::make_questions_usage_by_activity('mod_quiz', $quizobj->get_context());
        $quba->set_preferred_behaviour($quizobj->get_quiz()->preferredbehaviour);
        $attempt = quiz_create_attempt($quizobj, $number, null, $when - 600, false, (int) $s->student->id);
        quiz_start_new_attempt($quizobj, $quba, $attempt, $number, $when - 600);
        quiz_attempt_save_started($quizobj, $quba, $attempt);
        $attemptobj = quiz_attempt::create($attempt->id);
        $responses = [1 => ['answer' => $tf]];
        $responses[2] = $secondtf === null
            ? ['answer' => '<p>An essay.</p>', 'answerformat' => FORMAT_HTML]
            : ['answer' => $secondtf];
        $attemptobj->process_submitted_actions($when, false, $responses);
        $attemptobj->process_submit($when, false);
        $attemptobj->process_grade_submission($when);
        $this->setUser();
    }
}
