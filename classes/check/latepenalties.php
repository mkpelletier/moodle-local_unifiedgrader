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
 * Status check: late penalties on assignments are managed in one place.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_unifiedgrader\check;

use core\check\check;
use core\check\result;
use local_unifiedgrader\penalty\core_conflict;

/**
 * Warns while both Moodle and Unified Grader have late penalties on for assignments.
 */
class latepenalties extends check {
    /**
     * Name shown in the system status report.
     *
     * @return string
     */
    #[\Override]
    public function get_name(): string {
        return get_string('check_latepenalties', 'local_unifiedgrader');
    }

    /**
     * A link to the setting to change.
     *
     * @return \action_link|null
     */
    #[\Override]
    public function get_action_link(): ?\action_link {
        return new \action_link(core_conflict::settings_url(), get_string('gradepenalty_supportedplugins', 'grades'));
    }

    /**
     * The result of the check.
     *
     * @return result
     */
    #[\Override]
    public function get_result(): result {
        if (core_conflict::exists()) {
            return new result(
                result::WARNING,
                get_string('penaltyconflict', 'local_unifiedgrader'),
                core_conflict::explanation(),
            );
        }
        return new result(result::OK, get_string('check_latepenalties_ok', 'local_unifiedgrader'));
    }
}
