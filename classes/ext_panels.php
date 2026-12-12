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

/**
 * Collects the panels other plugins add to the grader.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class ext_panels {
    /**
     * Dispatch the grader_panels hook and return the panels as template data.
     *
     * A callback that fails must not break the grader, so any throwable is caught,
     * reported through debugging(), and the grader carries on with no extra panels.
     *
     * @param \context_module $context The activity's module context.
     * @param \cm_info $cm The activity.
     * @param string $activitytype The adapter type the grader uses (assign, forum, quiz, bbb).
     * @param int $viewerid The user opening the grader.
     * @return array[] Template rows with keys id, title, amdmodule, argsjson and placement; empty when there are none.
     */
    public static function collect(
        \context_module $context,
        \cm_info $cm,
        string $activitytype,
        int $viewerid
    ): array {
        try {
            $hook = new \local_unifiedgrader\hook\grader_panels($context, $cm, $activitytype, $viewerid);
            \core\di::get(\core\hook\manager::class)->dispatch($hook);
            $panels = $hook->get_panels();
        } catch (\Throwable $e) {
            debugging('A grader_panels hook callback failed: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return [];
        }

        $rows = [];
        foreach ($panels as $panel) {
            $rows[] = [
                'id' => $panel['id'],
                'title' => $panel['title'],
                'amdmodule' => $panel['amdmodule'],
                'argsjson' => json_encode($panel['args']),
                'placement' => $panel['placement'],
            ];
        }
        return $rows;
    }

    /**
     * Template data for the panels: the full list, and the list for each placement.
     *
     * @param array[] $rows Rows from collect().
     * @return array Keys extpanels, hasextpanels, extpanelsend and extpanelsbeforenotes.
     */
    public static function template_data(array $rows): array {
        $at = fn(string $placement): array => array_values(
            array_filter($rows, fn(array $row): bool => $row['placement'] === $placement)
        );
        return [
            'extpanels' => $rows,
            'hasextpanels' => !empty($rows),
            'extpanelsend' => $at(\local_unifiedgrader\hook\grader_panels::PLACEMENT_END),
            'extpanelsbeforenotes' => $at(\local_unifiedgrader\hook\grader_panels::PLACEMENT_BEFORE_NOTES),
        ];
    }
}
