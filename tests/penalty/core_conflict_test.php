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
 * Tests for the warning that late penalties are on in both Moodle and Unified Grader.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_unifiedgrader;

use core\check\result;
use local_unifiedgrader\penalty\compat;
use local_unifiedgrader\penalty\core_conflict;
use local_unifiedgrader\task\migrate_penalties;

/**
 * Tests for the warning that late penalties are on in both Moodle and Unified Grader.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\penalty\core_conflict
 * @covers     \local_unifiedgrader\check\latepenalties
 * @covers     \local_unifiedgrader\task\migrate_penalties
 */
final class core_conflict_test extends \advanced_testcase {
    protected function setUp(): void {
        parent::setUp();
        compat::reset_cache();
        if (!compat::unified()) {
            $this->markTestSkipped('Unified late penalties need Moodle 5.3 or later.');
        }
        $this->resetAfterTest();
        set_config('enable_assign', 1, 'local_unifiedgrader');
    }

    /**
     * The status report warns while Moodle's own penalties are on for assignments.
     */
    public function test_status_check(): void {
        set_config('gradepenalty_enabledmodules', '');
        $this->assertSame(result::OK, (new check\latepenalties())->get_result()->get_status());

        set_config('gradepenalty_enabledmodules', 'assign');
        $result = (new check\latepenalties())->get_result();
        $this->assertSame(result::WARNING, $result->get_status());
        $this->assertStringContainsString('section=supportedplugins', $result->get_details());

        // Unified Grader does not grade assignments here, so there is nothing to choose.
        set_config('enable_assign', 0, 'local_unifiedgrader');
        $this->assertFalse(core_conflict::exists());
    }

    /**
     * Moodle finds the check.
     */
    public function test_status_check_is_registered(): void {
        $classes = array_map('get_class', \core\check\manager::get_checks('status'));
        $this->assertContains(check\latepenalties::class, $classes);
    }

    /**
     * Administrators get one message, also on a site that migrated earlier, and settings stay as they are.
     */
    public function test_admins_are_told_once(): void {
        set_config(migrate_penalties::DONE_FLAG, time(), 'local_unifiedgrader');
        set_config('gradepenalty_enabledmodules', 'assign');
        $sink = $this->redirectMessages();
        $task = new migrate_penalties();

        $task->execute();
        $task->execute();
        $messages = $sink->get_messages();
        $this->assertCount(count(get_admins()), $messages);
        $this->assertSame('penaltyconflict', $messages[0]->eventtype);
        $this->assertStringContainsString('section=supportedplugins', $messages[0]->fullmessagehtml);
        $this->assertSame('assign', get_config('core', 'gradepenalty_enabledmodules'));

        // Put right, then switched on again: worth another message.
        $sink->clear();
        set_config('gradepenalty_enabledmodules', '');
        $task->execute();
        $this->assertCount(0, $sink->get_messages());
        set_config('gradepenalty_enabledmodules', 'assign');
        $task->execute();
        $this->assertCount(count(get_admins()), $sink->get_messages());
    }
}
