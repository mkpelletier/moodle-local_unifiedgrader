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
 * A quiz late penalty stays in the gradebook when the quiz pushes a new grade.
 *
 * Each new raw grade from the quiz resets grade_grades.deductedmark to 0; the
 * user_graded observer must put the deduction back, without a gradebook
 * override. Here the new grades come from marking essays in the grader, on an
 * earlier attempt as well as the latest, and then from full regrades.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\observer
 * @covers     \local_unifiedgrader\penalty\gradebook_writer
 * @covers     \local_unifiedgrader\adapter\quiz_adapter
 */
final class quiz_penalty_survives_marking_test extends \advanced_testcase {
    /**
     * Marking a late quiz's essays, earlier attempt included, and regrading keep the penalty.
     */
    public function test_penalty_survives_marking_and_regrades(): void {
        global $DB;

        compat::reset_cache();
        if (!compat::unified()) {
            $this->markTestSkipped('Unified late penalties need Moodle 5.3 or later.');
        }
        $this->resetAfterTest();
        set_config('enable_quiz', 1, 'local_unifiedgrader');

        // Up to a day late 10%, up to two days late 20%.
        $systemid = \context_system::instance()->id;
        foreach ([[DAYSECS, 10], [2 * DAYSECS, 20]] as $i => [$overdueby, $penalty]) {
            $DB->insert_record('gradepenalty_duedate_rule', (object) [
                'contextid' => $systemid, 'sortorder' => $i, 'overdueby' => $overdueby, 'penalty' => $penalty,
                'usermodified' => 0, 'timecreated' => time(), 'timemodified' => time(),
            ]);
        }

        $duedate = time() - 5 * DAYSECS;
        $gen = $this->getDataGenerator();
        $course = $gen->create_course();
        $quiz = $gen->get_plugin_generator('mod_quiz')->create_instance([
            'course' => $course->id, 'questionsperpage' => 0, 'grade' => 100.0, 'sumgrades' => 0,
            'attempts' => 0, 'grademethod' => QUIZ_GRADEHIGHEST, 'duedate' => $duedate, 'timeclose' => 0,
        ]);
        $qgen = $gen->get_plugin_generator('core_question');
        $cat = $qgen->create_question_category();
        quiz_add_quiz_question($qgen->create_question('truefalse', null, ['category' => $cat->id])->id, $quiz, 0, 4);
        quiz_add_quiz_question($qgen->create_question('essay', null, ['category' => $cat->id])->id, $quiz, 0, 6);
        \mod_quiz\grade_calculator::create(quiz_settings::create($quiz->id))->recompute_quiz_sumgrades();
        $cm = get_coursemodule_from_instance('quiz', $quiz->id);
        activity_settings::set_enabled((int) $cm->id, true);

        $teacher = $gen->create_user();
        $student = $gen->create_user();
        $gen->enrol_user($teacher->id, $course->id, 'editingteacher');
        $gen->enrol_user($student->id, $course->id, 'student');

        // Attempt 1 half a day late: 10% (a rule applies up to its lateness).
        // The first genuine attempt decides the penalty.
        $this->attempt($quiz, $student, 1, 1, $duedate + DAYSECS / 2);
        // Attempt 2 three days late, true/false wrong; on its own it would be over 20%.
        $this->attempt($quiz, $student, 2, 0, $duedate + 3 * DAYSECS);

        $this->setUser($teacher);
        $adapter = adapter_factory::create((int) $cm->id);
        $slot = (int) json_decode(
            $adapter->get_grade_data_for_attempt((int) $student->id, 1)['gradingdefinition'],
            true,
        )['criteria'][0]['id'];
        $mark = function (int $attempt, float $essay) use ($adapter, $student, $slot): void {
            $adapter->save_grade((int) $student->id, null, '', FORMAT_HTML, [
                'method' => 'quizmanual',
                'questions' => [$slot => ['mark' => $essay, 'comment' => '']],
            ], 0, 0, $attempt);
        };

        // The latest attempt first: (0 + 6) / 10 = 60, less 10% of 100.
        $mark(2, 6.0);
        $this->assert_cell($quiz, (int) $student->id, 60.0, 10.0);

        // Then the earlier attempt, which becomes the highest: (4 + 6) / 10 = 100.
        $mark(1, 6.0);
        $this->assert_cell($quiz, (int) $student->id, 100.0, 10.0);

        // A change of mark on the earlier attempt: (4 + 3) / 10 = 70.
        $mark(1, 3.0);
        $this->assert_cell($quiz, (int) $student->id, 70.0, 10.0);

        // The quiz pushing its grades again, and a full gradebook regrade.
        quiz_update_grades($quiz, (int) $student->id, true);
        $this->assert_cell($quiz, (int) $student->id, 70.0, 10.0);
        grade_force_full_regrading($course->id);
        grade_regrade_final_grades($course->id);
        $this->assert_cell($quiz, (int) $student->id, 70.0, 10.0);

        // A quiz regrade of every attempt, as from the quiz's results report.
        \mod_quiz\grade_calculator::create(quiz_settings::create($quiz->id))->recompute_all_final_grades();
        quiz_update_grades($quiz, (int) $student->id);
        $this->assert_cell($quiz, (int) $student->id, 70.0, 10.0);
    }

    /**
     * The gradebook cell: raw grade, deduction and final grade, with no override.
     *
     * @param \stdClass $quiz The quiz.
     * @param int $userid The student.
     * @param float $raw Expected raw grade.
     * @param float $deduction Expected deduction.
     */
    private function assert_cell(\stdClass $quiz, int $userid, float $raw, float $deduction): void {
        $item = \grade_item::fetch([
            'itemtype' => 'mod', 'itemmodule' => 'quiz', 'iteminstance' => $quiz->id, 'itemnumber' => 0,
        ]);
        $grade = \grade_grade::fetch(['itemid' => $item->id, 'userid' => $userid]);
        $this->assertEqualsWithDelta($raw, (float) $grade->rawgrade, 0.01, 'raw grade');
        $this->assertEqualsWithDelta($deduction, (float) $grade->deductedmark, 0.01, 'deducted mark');
        $this->assertEqualsWithDelta($raw - $deduction, (float) $grade->finalgrade, 0.01, 'final grade');
        $this->assertFalse((bool) $grade->is_overridden(), 'no gradebook override');
    }

    /**
     * Finish an attempt: true/false answered as given, and an essay for the teacher.
     *
     * @param \stdClass $quiz The quiz.
     * @param \stdClass $student The student.
     * @param int $number Attempt number.
     * @param int $tf 1 for the right answer, 0 for the wrong one.
     * @param int $when When it was submitted.
     */
    private function attempt(\stdClass $quiz, \stdClass $student, int $number, int $tf, int $when): void {
        $this->setUser($student);
        $quizobj = quiz_settings::create($quiz->id, $student->id);
        $quba = question_engine::make_questions_usage_by_activity('mod_quiz', $quizobj->get_context());
        $quba->set_preferred_behaviour($quizobj->get_quiz()->preferredbehaviour);
        $attempt = quiz_create_attempt($quizobj, $number, null, $when - 600, false, (int) $student->id);
        quiz_start_new_attempt($quizobj, $quba, $attempt, $number, $when - 600);
        quiz_attempt_save_started($quizobj, $quba, $attempt);
        $attemptobj = quiz_attempt::create($attempt->id);
        $attemptobj->process_submitted_actions($when, false, [
            1 => ['answer' => $tf],
            2 => ['answer' => '<p>An essay.</p>', 'answerformat' => FORMAT_HTML],
        ]);
        $attemptobj->process_submit($when, false);
        $attemptobj->process_grade_submission($when);
        $this->setUser();
    }
}
