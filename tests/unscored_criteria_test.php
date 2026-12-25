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

namespace local_unifiedgrader;

use local_unifiedgrader\adapter\adapter_factory;

/**
 * Saving a marking guide part-way through marking.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(unscored_criteria::class)]
final class unscored_criteria_test extends \advanced_testcase {
    /**
     * An activity marked with a guide of two criteria out of 10.
     *
     * @param string $type assign or forum.
     * @return array The adapter, the student's id and the ids of the two criteria.
     */
    private function guide_activity(string $type): array {
        global $CFG;
        require_once($CFG->dirroot . '/grade/grading/form/guide/tests/generator/guide.php');
        require_once($CFG->dirroot . '/grade/grading/form/guide/tests/generator/criterion.php');

        $this->resetAfterTest();
        $generator = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $forum = $type === 'forum';
        $scenario = $generator->create_grading_scenario($type, [
            'studentcount' => 1,
            'enable' => true,
            'modparams' => $forum ? ['grade_forum' => 20] : ['grade' => 20, 'assignfeedback_comments_enabled' => 1],
        ]);
        $this->setAdminUser();
        $controller = $this->getDataGenerator()->get_plugin_generator('core_grading')->create_instance(
            $scenario->cm->context,
            $forum ? 'mod_forum' : 'mod_assign',
            $forum ? 'forum' : 'submissions',
            'guide',
        );
        $guide = new \tests\gradingform_guide\generator\guide('Guide', 'Two criteria');
        foreach (['Argument', 'Sources'] as $name) {
            $guide->add_criteria(new \tests\gradingform_guide\generator\criterion($name, $name, 'Markers', 10));
        }
        $controller->update_definition($guide->get_definition());
        $criteria = array_map('intval', array_keys($controller->get_definition()->guide_criteria));
        $student = $scenario->students[0];
        if ($forum) {
            $generator->create_forum_post($scenario->activity, $student->id, ['message' => '<p>A post.</p>']);
        }
        $this->setUser($scenario->teacher);
        return [adapter_factory::create($scenario->cm->id), (int) $student->id, $criteria];
    }

    /**
     * The scores and remarks as the grader would load them.
     *
     * @param \local_unifiedgrader\adapter\base_adapter $adapter The adapter.
     * @param int $userid The student.
     * @return array Criterion id => [score, remark].
     */
    private function loaded(\local_unifiedgrader\adapter\base_adapter $adapter, int $userid): array {
        $fill = json_decode($adapter->get_grade_data($userid)['rubricdata'], true);
        return array_map(fn(array $row): array => [$row['score'], $row['remark']], $fill['criteria']);
    }

    /**
     * The two kinds of activity with a grading form in core.
     *
     * @return array
     */
    public static function activities(): array {
        return ['assignment' => ['assign'], 'forum' => ['forum']];
    }

    /**
     * A criterion without a score stays without one, however often it is saved, and a real zero stays zero.
     *
     * @param string $type assign or forum.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('activities')]
    public function test_empty_score_is_not_zero(string $type): void {
        [$adapter, $userid, [$argument, $sources]] = $this->guide_activity($type);
        $data = ['criteria' => [
            $argument => ['score' => '7', 'remark' => 'Sound.'],
            $sources => ['score' => '', 'remark' => 'To be scored.'],
        ]];
        $adapter->save_grade($userid, 7.0, '', FORMAT_HTML, $data);
        $adapter->save_grade($userid, 7.0, '', FORMAT_HTML, $data);
        $this->assertEquals(
            [$argument => [7, 'Sound.'], $sources => ['', 'To be scored.']],
            $this->loaded($adapter, $userid),
        );
        $this->assertEquals(7.0, $adapter->get_grade_data($userid)['grade']);

        // The teacher now gives it a zero, which is a score.
        $data['criteria'][$sources]['score'] = '0';
        $adapter->save_grade($userid, 7.0, '', FORMAT_HTML, $data);
        $this->assertSame(0, $this->loaded($adapter, $userid)[$sources][0]);

        // And takes it back.
        $data['criteria'][$sources]['score'] = '';
        $adapter->save_grade($userid, 7.0, '', FORMAT_HTML, $data);
        $this->assertSame('', $this->loaded($adapter, $userid)[$sources][0]);
    }

    /**
     * Remarks written before any score is given are kept, and the work stays without a grade.
     *
     * @param string $type assign or forum.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('activities')]
    public function test_remark_without_grade_is_kept(string $type): void {
        [$adapter, $userid, [$argument, $sources]] = $this->guide_activity($type);
        $adapter->save_grade($userid, null, '', FORMAT_HTML, ['criteria' => [
            $argument => ['score' => '', 'remark' => 'Written first.'],
            $sources => ['score' => '', 'remark' => ''],
        ]]);
        $this->assertSame(['', 'Written first.'], $this->loaded($adapter, $userid)[$argument]);
        $this->assertNull($adapter->get_grade_data($userid)['grade']);
    }

    /**
     * Only a score counts as one: a remark does not, and a zero does.
     */
    public function test_has_score(): void {
        $this->assertFalse(unscored_criteria::has_score([]));
        $this->assertFalse(unscored_criteria::has_score(['criteria' => [1 => ['score' => '', 'remark' => 'Text']]]));
        $this->assertTrue(unscored_criteria::has_score(['criteria' => [1 => ['score' => '0', 'remark' => '']]]));
    }
}
