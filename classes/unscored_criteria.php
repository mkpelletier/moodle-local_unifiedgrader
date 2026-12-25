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
 * Marking guide criteria the teacher has not scored yet.
 *
 * Core stores a guide score in a column that cannot be empty, because its own form is only saved complete. Unified
 * Grader saves part-way through marking, so an empty score was stored, and came back, as 0: a mark the teacher never
 * gave. This class remembers which of the stored zeros are really empty.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class unscored_criteria {
    /** @var string The table: one row for each criterion of a grading instance saved without a score. */
    private const TABLE = 'local_unifiedgrader_unscored';

    /**
     * Whether any criterion in the data has a score.
     *
     * @param array $data Advanced grading data: criteria => id => score and remark.
     * @return bool
     */
    public static function has_score(array $data): bool {
        foreach ($data['criteria'] ?? [] as $criterion) {
            if (!self::is_blank($criterion['score'] ?? '')) {
                return true;
            }
        }
        return false;
    }

    /**
     * Remember which criteria were just saved without a score. Does nothing for a rubric.
     *
     * @param \gradingform_controller $controller The activity's grading form.
     * @param int $itemid The graded item, as the grading form knows it.
     * @param array $data The advanced grading data that was saved.
     */
    public static function record(\gradingform_controller $controller, int $itemid, array $data): void {
        global $DB;

        if (!$controller instanceof \gradingform_guide_controller) {
            return;
        }
        // Each save can make a new instance, so what earlier ones held no longer matters.
        $definitionid = (int) $controller->get_definition()->id;
        $DB->delete_records_select(
            self::TABLE,
            'instanceid IN (SELECT id FROM {grading_instances} WHERE definitionid = :definitionid AND itemid = :itemid)',
            ['definitionid' => $definitionid, 'itemid' => $itemid],
        );
        $instances = $controller->get_active_instances($itemid);
        if (!$instances) {
            return;
        }
        $instance = end($instances);
        $saved = $instance->get_guide_filling(true)['criteria'];
        $rows = [];
        foreach ($data['criteria'] ?? [] as $criterionid => $criterion) {
            if (self::is_blank($criterion['score'] ?? '') && isset($saved[$criterionid])) {
                $rows[] = (object) ['instanceid' => (int) $instance->get_id(), 'criterionid' => (int) $criterionid];
            }
        }
        $DB->insert_records(self::TABLE, $rows);
    }

    /**
     * A marking guide as it was filled, with an empty score where the teacher gave none.
     *
     * @param \gradingform_guide_instance $instance The filled guide.
     * @return array As get_guide_filling(): criteria => id => score, remark and so on.
     */
    public static function filling(\gradingform_guide_instance $instance): array {
        global $DB;

        $filling = $instance->get_guide_filling();
        $ids = $DB->get_fieldset_select(self::TABLE, 'criterionid', 'instanceid = ?', [(int) $instance->get_id()]);
        foreach ($ids as $id) {
            // A score other than 0 was given since, so it stands.
            if (isset($filling['criteria'][$id]) && (float) $filling['criteria'][$id]['score'] === 0.0) {
                $filling['criteria'][$id]['score'] = '';
            }
        }
        return $filling;
    }

    /**
     * Save a filled grading form for work that has no grade, so that remarks written before the first score are kept,
     * and marks the teacher took back do not return. The grade itself is left alone.
     *
     * @param \gradingform_controller|null $controller The activity's grading form, if it has one.
     * @param int $itemid The graded item, as the grading form knows it.
     * @param array $data The advanced grading data.
     */
    public static function save_without_grade(?\gradingform_controller $controller, int $itemid, array $data): void {
        global $USER;

        if (!$controller || !isset($data['criteria'])) {
            return;
        }
        $filled = array_filter($data['criteria'], fn(array $criterion): bool => !empty($criterion['levelid'])
            || !self::is_blank($criterion['score'] ?? '') || !self::is_blank($criterion['remark'] ?? ''));
        if (!$filled && !$controller->get_active_instances($itemid)) {
            return;
        }
        if (!$filled) {
            // The form clears only the criteria it is told about, and a rubric's client names the chosen ones only.
            $definition = $controller->get_definition();
            foreach (array_keys($definition->guide_criteria ?? $definition->rubric_criteria ?? []) as $id) {
                $data['criteria'][$id] = ['score' => '', 'levelid' => null, 'remark' => ''];
            }
        }
        $controller->get_or_create_instance(0, (int) $USER->id, $itemid)->submit_and_get_grade($data, $itemid);
        self::record($controller, $itemid, $data);
    }

    /**
     * Whether a score is empty. Zero is a score.
     *
     * @param mixed $score The score.
     * @return bool
     */
    private static function is_blank($score): bool {
        return $score === null || trim((string) $score) === '';
    }
}
