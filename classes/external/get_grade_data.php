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
 * External function: get grade data.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_unifiedgrader\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use local_unifiedgrader\adapter\adapter_factory;

/**
 * Returns current grade and feedback for a student.
 */
class get_grade_data extends external_api {
    /**
     * Parameter definition.
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'userid' => new external_value(PARAM_INT, 'User ID'),
            'attemptnumber' => new external_value(
                PARAM_INT,
                'Attempt number (0-based), -1 for latest',
                VALUE_DEFAULT,
                -1,
            ),
        ]);
    }

    /**
     * Execute the function.
     *
     * @param int $cmid
     * @param int $userid
     * @param int $attemptnumber
     * @return array
     */
    public static function execute(int $cmid, int $userid, int $attemptnumber = -1): array {
        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'userid' => $userid,
            'attemptnumber' => $attemptnumber,
        ]);

        $context = \context_module::instance($params['cmid']);
        self::validate_context($context);
        require_capability('local/unifiedgrader:grade', $context);
        \local_unifiedgrader\access::require_student_access($context, (int) $params['userid']);

        // Release the PHP session lock so concurrent AJAX from the same
        // teacher does not serialize behind this request. This handler
        // does not write to $SESSION.
        \core\session\manager::write_close();

        $adapter = adapter_factory::create($params['cmid']);

        if ($params['attemptnumber'] >= 0) {
            $data = $adapter->get_grade_data_for_attempt($params['userid'], $params['attemptnumber']);
        } else {
            $data = $adapter->get_grade_data($params['userid']);
        }

        $data['gradername'] = self::grader_name((int) ($data['grader'] ?? 0), $context);

        // On a team assignment, what the panel's apply-to-team switch needs.
        if ($adapter instanceof \local_unifiedgrader\adapter\assign_adapter) {
            $team = $adapter->get_team_summary($params['userid'], $params['attemptnumber']);
            if ($team !== null) {
                $data['team'] = $team;
            }
        }
        return $data;
    }

    /**
     * The name of the marker who last saved the grade, shown with the time on the overall feedback.
     *
     * Always returned, empty when no marker was recorded: the grader merges this response into what it
     * holds, so a field left out would keep the previous student's marker.
     *
     * @param int $graderid The marker's user ID; 0 or less when none was recorded.
     * @param \context $context The activity's context.
     * @return string
     */
    private static function grader_name(int $graderid, \context $context): string {
        if ($graderid <= 0) {
            return '';
        }
        $grader = \core_user::get_user($graderid);
        if (!$grader) {
            return '';
        }
        return fullname($grader, has_capability('moodle/site:viewfullnames', $context));
    }

    /**
     * Return definition.
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'grade' => new external_value(PARAM_FLOAT, 'Current grade', VALUE_OPTIONAL),
            'feedback' => new external_value(PARAM_RAW, 'Feedback HTML'),
            'feedbackformat' => new external_value(PARAM_INT, 'Feedback format'),
            'rubricdata' => new external_value(PARAM_RAW, 'Rubric fill data (JSON)', VALUE_OPTIONAL),
            'gradingdefinition' => new external_value(PARAM_RAW, 'Grading definition (JSON)', VALUE_OPTIONAL),
            'timegraded' => new external_value(PARAM_INT, 'Time graded'),
            'grader' => new external_value(PARAM_INT, 'Grader user ID'),
            'gradername' => new external_value(PARAM_TEXT, 'Name of the marker who last saved; empty when unknown'),
            'latepenaltypct' => new external_value(PARAM_INT, 'Quiz late penalty percentage from duedate plugin', VALUE_OPTIONAL),
            'grademethod' => new external_value(
                PARAM_INT,
                'Quiz: how attempts make the grade (1 highest, 2 average, 3 first, 4 last)',
                VALUE_OPTIONAL,
            ),
            'attemptgrades' => new external_multiple_structure(new external_single_structure([
                'attemptnumber' => new external_value(PARAM_INT, 'Attempt number'),
                'grade' => new external_value(
                    PARAM_FLOAT,
                    'The attempt\'s mark on the quiz grade; null until fully marked',
                    VALUE_DEFAULT,
                    null,
                    NULL_ALLOWED,
                ),
            ]), 'Quiz: each finished attempt\'s mark', VALUE_OPTIONAL),
            'team' => new external_single_structure([
                'state' => new external_value(PARAM_ALPHA, 'team, or nogroup when the student is not in exactly one group'),
                'name' => new external_value(PARAM_TEXT, 'Team name; empty under blind marking'),
                'members' => new external_multiple_structure(new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Member user ID'),
                    'fullname' => new external_value(PARAM_TEXT, 'Member name'),
                ]), 'Members, the student on screen included; empty under blind marking'),
                'membercount' => new external_value(PARAM_INT, 'Number of members'),
                'othersdiffer' => new external_value(PARAM_INT, 'Other members with a different grade or feedback'),
            ], 'On a team assignment: the student\'s team', VALUE_OPTIONAL),
        ]);
    }
}
