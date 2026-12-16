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

namespace local_unifiedgrader\adapter;

use mod_quiz\quiz_attempt;
use mod_quiz\quiz_settings;
use question_engine;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/quiz/locallib.php');

/**
 * With several attempts, the grade pane shows each attempt's own mark beside the quiz grade.
 *
 * The quiz grade is the grading method's pick over the attempts, so on an
 * earlier attempt it differs from that attempt's mark. The adapter sends both.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers \local_unifiedgrader\adapter\quiz_adapter
 */
final class quiz_attempt_grades_test extends \advanced_testcase {
    /**
     * Each attempt's mark comes with the grading method, whichever attempt is on screen.
     */
    public function test_grade_data_carries_each_attempt_mark(): void {
        $this->resetAfterTest();
        set_config('enable_quiz', 1, 'local_unifiedgrader');

        [$quiz, $teacher, $student] = $this->setup_quiz();
        $this->attempt($quiz, $student, 1, 0);
        $this->attempt($quiz, $student, 2, 1);

        $cm = get_coursemodule_from_instance('quiz', $quiz->id);
        $this->setUser($teacher);
        $adapter = adapter_factory::create($cm->id);

        $first = $adapter->get_grade_data_for_attempt((int) $student->id, 1);
        // The quiz grade is the highest attempt's, even on attempt 1.
        $this->assertEqualsWithDelta(100.0, (float) $first['grade'], 0.001);
        $this->assertSame((int) QUIZ_GRADEHIGHEST, $first['grademethod']);
        $this->assertCount(2, $first['attemptgrades']);
        $this->assertSame(1, $first['attemptgrades'][0]['attemptnumber']);
        $this->assertEqualsWithDelta(0.0, $first['attemptgrades'][0]['grade'], 0.001);
        $this->assertSame(2, $first['attemptgrades'][1]['attemptnumber']);
        $this->assertEqualsWithDelta(100.0, $first['attemptgrades'][1]['grade'], 0.001);

        $latest = $adapter->get_grade_data((int) $student->id);
        $this->assertEquals($first['attemptgrades'], $latest['attemptgrades']);
    }

    /**
     * The new fields pass the web service's return definition.
     */
    public function test_external_returns_accept_attempt_marks(): void {
        $this->resetAfterTest();
        set_config('enable_quiz', 1, 'local_unifiedgrader');

        [$quiz, $teacher, $student] = $this->setup_quiz();
        $this->attempt($quiz, $student, 1, 1);
        $this->attempt($quiz, $student, 2, 0);

        $cm = get_coursemodule_from_instance('quiz', $quiz->id);
        $this->setUser($teacher);
        $result = \local_unifiedgrader\external\get_grade_data::execute($cm->id, (int) $student->id, 2);
        $clean = \core_external\external_api::clean_returnvalue(
            \local_unifiedgrader\external\get_grade_data::execute_returns(),
            $result,
        );
        $this->assertCount(2, $clean['attemptgrades']);
        $this->assertEqualsWithDelta(100.0, $clean['grade'], 0.001);
    }

    /**
     * A quiz out of 100 with one true/false question, highest grade counts.
     *
     * @return array [$quiz, $teacher, $student]
     */
    private function setup_quiz(): array {
        $gen = $this->getDataGenerator();
        $course = $gen->create_course();
        $quiz = $gen->get_plugin_generator('mod_quiz')->create_instance([
            'course' => $course->id,
            'questionsperpage' => 0,
            'grade' => 100.0,
            'sumgrades' => 0,
            'grademethod' => QUIZ_GRADEHIGHEST,
        ]);

        $qgen = $gen->get_plugin_generator('core_question');
        $cat = $qgen->create_question_category();
        $truefalse = $qgen->create_question('truefalse', null, ['category' => $cat->id]);
        quiz_add_quiz_question($truefalse->id, $quiz, 0, 4);
        \mod_quiz\grade_calculator::create(quiz_settings::create($quiz->id))->recompute_quiz_sumgrades();

        $teacher = $gen->create_user();
        $student = $gen->create_user();
        $gen->enrol_user($teacher->id, $course->id, 'editingteacher');
        $gen->enrol_user($student->id, $course->id, 'student');
        return [$quiz, $teacher, $student];
    }

    /**
     * Finish an attempt with the given true/false answer.
     *
     * @param \stdClass $quiz The quiz.
     * @param \stdClass $student The student.
     * @param int $number Attempt number.
     * @param int $answer 1 for true (right), 0 for false (wrong).
     */
    private function attempt(\stdClass $quiz, \stdClass $student, int $number, int $answer): void {
        $this->setUser($student);
        $timenow = time();
        $quizobj = quiz_settings::create($quiz->id, $student->id);
        $quba = question_engine::make_questions_usage_by_activity('mod_quiz', $quizobj->get_context());
        $quba->set_preferred_behaviour($quizobj->get_quiz()->preferredbehaviour);
        $attempt = quiz_create_attempt($quizobj, $number, null, $timenow, false, (int) $student->id);
        quiz_start_new_attempt($quizobj, $quba, $attempt, $number, $timenow);
        quiz_attempt_save_started($quizobj, $quba, $attempt);

        $attemptobj = quiz_attempt::create($attempt->id);
        $attemptobj->process_submitted_actions($timenow, false, [1 => ['answer' => $answer]]);
        $attemptobj->process_submit($timenow, false);
        $attemptobj->process_grade_submission($timenow);
        $this->setUser();
    }
}
