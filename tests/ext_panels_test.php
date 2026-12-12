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

use local_unifiedgrader\hook\grader_panels;

/**
 * Tests for the grader_panels hook and the panel collector.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(grader_panels::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(ext_panels::class)]
final class ext_panels_test extends \advanced_testcase {
    /**
     * Make a hook for a fresh assignment.
     *
     * @return grader_panels
     */
    private function make_hook(): grader_panels {
        $course = $this->getDataGenerator()->create_course();
        $assign = $this->getDataGenerator()->create_module('assign', ['course' => $course->id]);
        $cm = get_fast_modinfo($course)->get_cm($assign->cmid);
        return new grader_panels(\context_module::instance($cm->id), $cm, 'assign', 42);
    }

    /**
     * The constructor values are readable and no panels exist at first.
     */
    public function test_getters(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->assertSame('assign', $hook->get_activitytype());
        $this->assertSame(42, $hook->get_viewerid());
        $this->assertSame($hook->get_cm()->id, $hook->get_context()->instanceid);
        $this->assertSame([], $hook->get_panels());
    }

    /**
     * A valid panel is stored with its arguments, in order.
     */
    public function test_add_panel(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $hook->add_panel('first_one', 'First', 'local_example/panel', ['a' => [1, 2]]);
        $hook->add_panel('second', 'Second <b>', 'local_example/sub/panel');
        $panels = $hook->get_panels();
        $this->assertCount(2, $panels);
        $this->assertSame('first_one', $panels[0]['id']);
        $this->assertSame(['a' => [1, 2]], $panels[0]['args']);
        $this->assertSame('Second <b>', $panels[1]['title']);
    }

    /**
     * Bad ids, duplicate ids, bad module names and unencodable arguments are refused.
     *
     * @param string $id Panel id.
     * @param string $module Module name.
     * @param array $args Arguments.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalid_panel_provider')]
    public function test_add_panel_invalid(string $id, string $module, array $args): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->expectException(\coding_exception::class);
        $hook->add_panel($id, 'Title', $module, $args);
    }

    /**
     * Invalid panel definitions.
     *
     * @return array
     */
    public static function invalid_panel_provider(): array {
        return [
            'id starts with digit' => ['1abc', 'local_x/y', []],
            'id has capital' => ['Abc', 'local_x/y', []],
            'id has dash' => ['a-b', 'local_x/y', []],
            'empty id' => ['', 'local_x/y', []],
            'module without slash' => ['abc', 'local_x', []],
            'module with capital' => ['abc', 'local_x/Y', []],
            'module with dots' => ['abc', 'local_x/../y', []],
            'args not encodable' => ['abc', 'local_x/y', ['bad' => NAN]],
        ];
    }

    /**
     * Ids must be unique.
     */
    public function test_duplicate_id(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $hook->add_panel('same', 'One', 'local_x/y');
        $this->expectException(\coding_exception::class);
        $hook->add_panel('same', 'Two', 'local_x/y');
    }

    /**
     * Panels added by a callback come back as template rows, with the args as JSON.
     */
    public function test_collect_returns_rows(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $seen = null;
        $this->redirectHook(grader_panels::class, function (grader_panels $h) use (&$seen): void {
            $seen = [$h->get_activitytype(), $h->get_viewerid()];
            $h->add_panel('one', 'One', 'local_x/y', ['k' => 'v']);
        });
        $rows = ext_panels::collect($hook->get_context(), $hook->get_cm(), 'assign', 7);
        $this->assertSame(['assign', 7], $seen);
        $this->assertCount(1, $rows);
        $this->assertSame('one', $rows[0]['id']);
        $this->assertSame('{"k":"v"}', $rows[0]['argsjson']);
    }

    /**
     * With no callbacks there are no panels.
     */
    public function test_collect_empty(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->assertSame([], ext_panels::collect($hook->get_context(), $hook->get_cm(), 'assign', 7));
    }

    /**
     * A callback that throws is reported and the grader carries on with no extra panels.
     */
    public function test_collect_survives_failing_callback(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->redirectHook(grader_panels::class, function (grader_panels $h): void {
            $h->add_panel('ok', 'Ok', 'local_x/y');
            throw new \coding_exception('boom');
        });
        $rows = ext_panels::collect($hook->get_context(), $hook->get_cm(), 'assign', 7);
        $this->assertSame([], $rows);
        $this->assertDebuggingCalled();
    }

    /**
     * A panel goes at the end unless it asks to sit before the teacher notes.
     */
    public function test_placement(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $hook->add_panel('last', 'Last', 'local_x/y');
        $hook->add_panel('early', 'Early', 'local_x/y', [], grader_panels::PLACEMENT_BEFORE_NOTES);
        $panels = $hook->get_panels();
        $this->assertSame(grader_panels::PLACEMENT_END, $panels[0]['placement']);
        $this->assertSame(grader_panels::PLACEMENT_BEFORE_NOTES, $panels[1]['placement']);
    }

    /**
     * An unknown placement is refused.
     */
    public function test_invalid_placement(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->expectException(\coding_exception::class);
        $hook->add_panel('abc', 'Title', 'local_x/y', [], 'top');
    }

    /**
     * The template data lists every panel, and each placement on its own.
     */
    public function test_template_data_splits_by_placement(): void {
        $this->resetAfterTest();
        $hook = $this->make_hook();
        $this->redirectHook(grader_panels::class, function (grader_panels $h): void {
            $h->add_panel('one', 'One', 'local_x/y');
            $h->add_panel('two', 'Two', 'local_x/y', [], grader_panels::PLACEMENT_BEFORE_NOTES);
        });
        $data = ext_panels::template_data(ext_panels::collect($hook->get_context(), $hook->get_cm(), 'assign', 7));
        $this->assertTrue($data['hasextpanels']);
        $this->assertCount(2, $data['extpanels']);
        $this->assertSame(['one'], array_column($data['extpanelsend'], 'id'));
        $this->assertSame(['two'], array_column($data['extpanelsbeforenotes'], 'id'));

        $none = ext_panels::template_data([]);
        $this->assertFalse($none['hasextpanels']);
        $this->assertSame([], $none['extpanelsbeforenotes']);
    }
}
