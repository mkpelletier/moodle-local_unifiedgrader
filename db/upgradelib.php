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
 * Upgrade helpers for Unified Grader.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Give each team assignment's drawn marks to the team (issue #26).
 *
 * Until now a teacher's drawn marks on a team's file were stored under the
 * member who was open at the time, so the other members never saw them. They
 * now belong to the team (student 0). Where several members hold marks on the
 * same page of the same file, by the same teacher, the marks are combined, so
 * nothing is lost; an object saved identically under two members is kept once.
 *
 * The flattened annotated PDF of each file moves to the team as well. Only one
 * can be kept per file: the most recent. A file whose marks were combined from
 * several members gets a complete one the next time a teacher saves its marks.
 *
 * Written against the tables, not the plugin's classes, so it keeps working
 * whatever those become.
 */
function local_unifiedgrader_combine_team_annotations(): void {
    global $DB;

    $teamcms = $DB->get_records_sql(
        "SELECT cm.id, ctx.id AS contextid
           FROM {course_modules} cm
           JOIN {modules} m ON m.id = cm.module AND m.name = 'assign'
           JOIN {assign} a ON a.id = cm.instance AND a.teamsubmission = 1
           JOIN {context} ctx ON ctx.instanceid = cm.id AND ctx.contextlevel = :level",
        ['level' => CONTEXT_MODULE],
    );

    foreach ($teamcms as $cm) {
        local_unifiedgrader_combine_team_annotation_rows((int) $cm->id);
        local_unifiedgrader_move_team_annotated_pdfs((int) $cm->contextid);
    }
}

/**
 * Combine one team assignment's per-member drawn marks into the team's rows.
 *
 * @param int $cmid Course module ID of a team assignment.
 */
function local_unifiedgrader_combine_team_annotation_rows(int $cmid): void {
    global $DB;

    $rows = $DB->get_records_select(
        'local_unifiedgrader_annot',
        'cmid = :cmid',
        ['cmid' => $cmid],
        'timemodified DESC, id DESC',
    );
    if (!$rows) {
        return;
    }

    // One page of one file by one teacher; the team's own row first if there is one.
    $pages = [];
    foreach ($rows as $row) {
        $key = $row->authorid . '/' . $row->fileid . '/' . $row->pagenum;
        $pages[$key] = $pages[$key] ?? [];
        if ((int) $row->userid === 0) {
            array_unshift($pages[$key], $row);
        } else {
            $pages[$key][] = $row;
        }
    }

    $transaction = $DB->start_delegated_transaction();
    foreach ($pages as $group) {
        $memberrows = array_filter($group, fn($row) => (int) $row->userid !== 0);
        if (!$memberrows) {
            continue;
        }

        // The newest page as the base, with every distinct object from all of them.
        $base = null;
        $objects = [];
        $seen = [];
        foreach ($group as $row) {
            $page = json_decode((string) $row->annotationdata, true);
            if (!is_array($page)) {
                continue;
            }
            $base = $base ?? $page;
            foreach ($page['objects'] ?? [] as $object) {
                $fingerprint = json_encode($object);
                if (!isset($seen[$fingerprint])) {
                    $seen[$fingerprint] = true;
                    $objects[] = $object;
                }
            }
        }

        $first = reset($group);
        $team = (int) $first->userid === 0 ? $first : null;
        foreach ($memberrows as $row) {
            $DB->delete_records('local_unifiedgrader_annot', ['id' => $row->id]);
        }
        if ($base === null || !$objects) {
            continue;
        }
        $base['objects'] = $objects;
        $data = json_encode($base);
        $newest = max(array_map(fn($row) => (int) $row->timemodified, $group));

        if ($team) {
            $team->annotationdata = $data;
            $team->timemodified = $newest;
            $DB->update_record('local_unifiedgrader_annot', $team);
        } else {
            $DB->insert_record('local_unifiedgrader_annot', (object) [
                'cmid' => $cmid,
                'userid' => 0,
                'authorid' => (int) $first->authorid,
                'fileid' => (int) $first->fileid,
                'pagenum' => (int) $first->pagenum,
                'annotationdata' => $data,
                'timecreated' => min(array_map(fn($row) => (int) $row->timecreated, $group)),
                'timemodified' => $newest,
            ]);
        }
    }
    $transaction->allow_commit();
}

/**
 * Move one team assignment's flattened annotated PDFs to the team's path.
 *
 * @param int $contextid The assignment's module context.
 */
function local_unifiedgrader_move_team_annotated_pdfs(int $contextid): void {
    $fs = get_file_storage();
    $files = $fs->get_area_files($contextid, 'local_unifiedgrader', 'annotatedpdf', false, 'timemodified DESC', false);

    $kept = [];
    foreach ($files as $file) {
        $key = $file->get_itemid() . '/' . $file->get_filename();
        if ($file->get_filepath() === '/0/') {
            $kept[$key] = true;
        }
    }
    foreach ($files as $file) {
        if ($file->get_filepath() === '/0/') {
            continue;
        }
        $key = $file->get_itemid() . '/' . $file->get_filename();
        if (empty($kept[$key])) {
            $fs->create_file_from_storedfile(['filepath' => '/0/'], $file);
            $kept[$key] = true;
        }
        $file->delete();
    }
}

/**
 * Note the penalties that were taken off an assignment mark before it was stored.
 *
 * Before 2.8.1 the grader saved an assignment mark with the marker's own
 * penalties already off. Later versions take them off on the way to the
 * gradebook, so such a mark would lose them a second time. No mark is changed
 * here: each penalty gets the mark it is inside, and penalty_manager leaves it
 * out for as long as that is still the student's mark.
 *
 * A penalty counts as inside when the mark was last saved before 2.8.1 was
 * installed, and the penalty was there by then. A mark equal to its marking guide
 * or rubric total never had it taken off, so it is left out.
 *
 * Written against the tables, not the plugin's classes, so it keeps working
 * whatever those become.
 *
 * @param int $oldversion The version being upgraded from.
 * @return int Number of penalties noted.
 */
function local_unifiedgrader_note_penalties_inside_marks(int $oldversion): int {
    global $DB;

    // When 2.8.1 or later was installed here. A site that comes from an older
    // version is only now getting it, so all its marks are of the old kind.
    $rawmarks = 2026080600;
    $cutoff = time() + 1;
    if ($oldversion >= $rawmarks) {
        $cutoff = null;
        $log = $DB->get_records('upgrade_log', ['plugin' => 'local_unifiedgrader'], '', 'id, targetversion, timemodified');
        foreach ($log as $entry) {
            if ((int) $entry->targetversion >= $rawmarks) {
                $cutoff = min($cutoff ?? PHP_INT_MAX, (int) $entry->timemodified);
            }
        }
        if ($cutoff === null) {
            return 0;
        }
    }

    $penalties = $DB->get_records_sql(
        "SELECT p.id, p.percentage, ag.id AS gradeid, ag.grade, a.grade AS maxgrade
           FROM {local_unifiedgrader_penalty} p
           JOIN {course_modules} cm ON cm.id = p.cmid
           JOIN {modules} m ON m.id = cm.module AND m.name = 'assign'
           JOIN {assign} a ON a.id = cm.instance
           JOIN {assign_grades} ag ON ag.assignment = a.id AND ag.userid = p.userid
          WHERE p.category <> 'late' AND p.insidegrade IS NULL
                AND a.grade > 0 AND ag.grade >= 0
                AND ag.timemodified < :cutoff AND p.timecreated <= ag.timemodified
                AND ag.attemptnumber = (SELECT MAX(ag2.attemptnumber)
                                          FROM {assign_grades} ag2
                                         WHERE ag2.assignment = ag.assignment AND ag2.userid = ag.userid)",
        ['cutoff' => $cutoff],
    );

    $count = 0;
    foreach ($penalties as $penalty) {
        $totals = local_unifiedgrader_advanced_grading_totals((int) $penalty->gradeid, (float) $penalty->maxgrade);
        foreach ($totals as $total) {
            // The larger of two zeros proves nothing: a penalty can take all of a mark.
            if ($total > 0 && abs($total - (float) $penalty->grade) < 0.01) {
                continue 2;
            }
        }
        $DB->update_record('local_unifiedgrader_penalty', (object) [
            'id' => $penalty->id,
            'insidegrade' => $penalty->grade,
            'insidepercent' => $penalty->percentage,
        ]);
        $count++;
    }
    return $count;
}

/**
 * What the marking guide or rubric behind an assignment mark comes to.
 *
 * A rubric can be scaled from zero or from its lowest score, depending on its
 * options, so both answers are given.
 *
 * @param int $gradeid The assign_grades ID.
 * @param float $maxgrade The assignment's maximum grade.
 * @return float[] Possible totals; empty when neither was used.
 */
function local_unifiedgrader_advanced_grading_totals(int $gradeid, float $maxgrade): array {
    global $DB;

    // Status 1 is the active instance (gradingform_instance::INSTANCE_STATUS_ACTIVE).
    $instances = $DB->get_records_sql(
        "SELECT gi.id, gi.definitionid, gd.method
           FROM {grading_instances} gi
           JOIN {grading_definitions} gd ON gd.id = gi.definitionid
           JOIN {grading_areas} ga ON ga.id = gd.areaid
          WHERE gi.itemid = :itemid AND gi.status = 1
                AND ga.component = 'mod_assign' AND ga.areaname = 'submissions'",
        ['itemid' => $gradeid],
    );

    $totals = [];
    foreach ($instances as $instance) {
        if ($instance->method === 'guide') {
            $sum = (float) $DB->get_field('gradingform_guide_fillings', 'SUM(score)', ['instanceid' => $instance->id]);
            $definition = ['definitionid' => $instance->definitionid];
            $max = (float) $DB->get_field('gradingform_guide_criteria', 'SUM(maxscore)', $definition);
            $min = 0.0;
        } else if ($instance->method === 'rubric') {
            $sum = (float) $DB->get_field_sql(
                "SELECT SUM(l.score)
                   FROM {gradingform_rubric_fillings} f
                   JOIN {gradingform_rubric_levels} l ON l.id = f.levelid
                  WHERE f.instanceid = :instanceid",
                ['instanceid' => $instance->id],
            );
            $criteria = $DB->get_records_sql(
                "SELECT c.id, MAX(l.score) AS maxscore, MIN(l.score) AS minscore
                   FROM {gradingform_rubric_criteria} c
                   JOIN {gradingform_rubric_levels} l ON l.criterionid = c.id
                  WHERE c.definitionid = :definitionid
               GROUP BY c.id",
                ['definitionid' => $instance->definitionid],
            );
            $max = (float) array_sum(array_column($criteria, 'maxscore'));
            $min = (float) array_sum(array_column($criteria, 'minscore'));
        } else {
            continue;
        }
        if ($max > 0) {
            $totals[] = $sum / $max * $maxgrade;
        }
        if ($min != 0 && $max > $min) {
            $totals[] = ($sum - $min) / ($max - $min) * $maxgrade;
        }
    }
    return $totals;
}
