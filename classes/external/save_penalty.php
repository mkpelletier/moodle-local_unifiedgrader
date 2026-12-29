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
 * External function: save penalty.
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
use local_unifiedgrader\penalty_manager;

/**
 * Saves a grade penalty.
 */
class save_penalty extends external_api {
    /**
     * Parameter definition.
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module ID'),
            'userid' => new external_value(PARAM_INT, 'Student user ID'),
            'category' => new external_value(PARAM_ALPHANUMEXT, 'Penalty category: wordcount or other'),
            'label' => new external_value(PARAM_TEXT, 'Custom label for other penalties', VALUE_DEFAULT, ''),
            'percentage' => new external_value(PARAM_INT, 'Penalty percentage (1-100)'),
            'penaltyid' => new external_value(PARAM_INT, 'Existing penalty ID (0 for new)', VALUE_DEFAULT, 0),
            'applytogroup' => new external_value(
                PARAM_BOOL,
                'Give a word count penalty to the whole team of a team assignment',
                VALUE_DEFAULT,
                false
            ),
        ]);
    }

    /**
     * Execute the function.
     *
     * @param int $cmid
     * @param int $userid
     * @param string $category
     * @param string $label
     * @param int $percentage
     * @param int $penaltyid
     * @param bool $applytogroup
     * @return array
     */
    public static function execute(
        int $cmid,
        int $userid,
        string $category,
        string $label,
        int $percentage,
        int $penaltyid = 0,
        bool $applytogroup = false,
    ): array {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'userid' => $userid,
            'category' => $category,
            'label' => $label,
            'percentage' => $percentage,
            'penaltyid' => $penaltyid,
            'applytogroup' => $applytogroup,
        ]);

        $context = \context_module::instance($params['cmid']);
        self::validate_context($context);
        require_capability('local/unifiedgrader:grade', $context);
        \local_unifiedgrader\access::require_student_access($context, (int) $params['userid']);

        // Release the PHP session lock so concurrent AJAX from the same
        // teacher does not serialize behind this request. This handler
        // does not write to $SESSION.
        \core\session\manager::write_close();

        // Validate category.
        if (!in_array($params['category'], ['wordcount', 'other'])) {
            throw new \invalid_parameter_exception('Invalid penalty category: ' . $params['category']);
        }

        // Validate percentage.
        if ($params['percentage'] < 1 || $params['percentage'] > 100) {
            throw new \invalid_parameter_exception('Percentage must be between 1 and 100');
        }

        // For 'other', label is required.
        if ($params['category'] === 'other' && trim($params['label']) === '') {
            throw new \invalid_parameter_exception('Label is required for other penalties');
        }

        // An existing penalty must be this student's, in this activity, and not the automatic late one.
        if ($params['penaltyid'] > 0) {
            global $DB;
            $existing = $DB->get_record(
                'local_unifiedgrader_penalty',
                ['id' => $params['penaltyid']],
                'id, cmid, userid, category',
            );
            if (
                !$existing
                || (int) $existing->cmid !== (int) $params['cmid']
                || (int) $existing->userid !== (int) $params['userid']
            ) {
                throw new \invalid_parameter_exception('Penalty does not belong to the given activity and student');
            }
            if ($existing->category === 'late') {
                throw new \moodle_exception('cannotdeleteautopenalty', 'local_unifiedgrader');
            }
        }

        $id = penalty_manager::save_penalty(
            $params['cmid'],
            $params['userid'],
            $USER->id,
            $params['category'],
            $params['label'],
            $params['percentage'],
            $params['penaltyid'],
        );

        // Push the recalculated grade to the gradebook.
        //
        // Without this the penalty was recorded and shown in the grader, but the
        // gradebook kept the un-penalised mark until somebody happened to re-save
        // the grade. A penalty added during marking was saved moments later and
        // looked fine; a penalty added weeks afterwards — an academic integrity
        // outcome, typically — never reached the gradebook at all.
        //
        // The sync is idempotent: it reads the raw mark from the activity and the
        // current penalty rows on every call, so running it here as well as from
        // save_grade cannot deduct twice. Errors are deliberately not swallowed —
        // a silent failure here is precisely the bug being fixed.
        $adapter = adapter_factory::create($params['cmid']);
        $adapter->sync_gradebook_penalty($params['userid']);

        // A team hands in one paper, so its length is the same for every member. Other penalties can be about one person.
        if ($params['applytogroup'] && $params['category'] === 'wordcount') {
            foreach (self::other_members($adapter, $context, $params['userid']) as $memberid) {
                penalty_manager::save_penalty(
                    $params['cmid'],
                    $memberid,
                    $USER->id,
                    $params['category'],
                    $params['label'],
                    $params['percentage'],
                );
                $adapter->sync_gradebook_penalty($memberid);
            }
        }

        // Return the saved ID and the full updated list.
        return [
            'penaltyid' => $id,
            'penalties' => penalty_manager::get_penalties($params['cmid'], $params['userid']),
        ];
    }

    /**
     * The other members of a student's team that the current user may grade.
     *
     * @param \local_unifiedgrader\adapter\base_adapter $adapter The activity's adapter.
     * @param \context_module $context The activity's context.
     * @param int $userid The student.
     * @return int[] Empty when the student has no team.
     */
    public static function other_members(
        \local_unifiedgrader\adapter\base_adapter $adapter,
        \context_module $context,
        int $userid,
    ): array {
        $team = $adapter->get_grading_team($userid);
        return array_values(array_filter(
            $team['userids'] ?? [],
            fn(int $memberid): bool => $memberid !== $userid
                && \local_unifiedgrader\access::can_access_student($context, $memberid),
        ));
    }

    /**
     * Return definition.
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'penaltyid' => new external_value(PARAM_INT, 'The saved penalty ID'),
            'penalties' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_INT, 'Penalty ID'),
                    'cmid' => new external_value(PARAM_INT, 'Course module ID'),
                    'userid' => new external_value(PARAM_INT, 'Student user ID'),
                    'authorid' => new external_value(PARAM_INT, 'Author user ID'),
                    'category' => new external_value(PARAM_ALPHANUMEXT, 'Penalty category'),
                    'label' => new external_value(PARAM_TEXT, 'Custom label'),
                    'percentage' => new external_value(PARAM_INT, 'Penalty percentage'),
                    'insidegrade' => new external_value(
                        PARAM_FLOAT,
                        'The mark this penalty is already off, or null',
                        VALUE_REQUIRED,
                        null,
                        NULL_ALLOWED,
                    ),
                    'insidepercent' => new external_value(PARAM_INT, 'How much of the percentage is already off that mark'),
                    'timecreated' => new external_value(PARAM_INT, 'Time created'),
                    'timemodified' => new external_value(PARAM_INT, 'Time modified'),
                ]),
            ),
        ]);
    }
}
