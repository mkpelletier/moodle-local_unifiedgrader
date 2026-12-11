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
 * Who owns the marks a teacher puts on a submission.
 *
 * On an assignment with team submissions the team submits one piece of work, so
 * the marks on it belong to the team: every member sees them, in the grader and
 * on their feedback, whichever member the teacher had open.
 *
 * - Drawn marks (local_unifiedgrader_annot) and the flattened annotated PDF are
 *   stored once, under student 0, against the file. A submitted file, and the
 *   PDF made from online text, each belong to exactly one submission, so the
 *   file identifies the team.
 * - Text-anchored marks (local_unifiedgrader_segcomment) keep the member who was
 *   on screen, and are read by the team's submission.
 *
 * mod_assign does not let team submissions be switched on or off once there are
 * submissions, so an activity's marks never change owner afterwards.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class team_marks {
    /** @var int The student id that team-owned drawn marks are stored under. */
    public const TEAM_OWNER = 0;

    /** @var array<int, bool> Whether each course module is a team assignment. */
    private static array $isteam = [];

    /**
     * Whether a course module is an assignment with team submissions.
     *
     * @param int $cmid Course module ID.
     * @return bool
     */
    public static function is_team(int $cmid): bool {
        global $DB;

        if (!array_key_exists($cmid, self::$isteam)) {
            $sql = "SELECT a.teamsubmission
                      FROM {course_modules} cm
                      JOIN {modules} m ON m.id = cm.module AND m.name = 'assign'
                      JOIN {assign} a ON a.id = cm.instance
                     WHERE cm.id = :cmid";
            self::$isteam[$cmid] = !empty($DB->get_field_sql($sql, ['cmid' => $cmid]));
        }
        return self::$isteam[$cmid];
    }

    /**
     * Forget what is_team() has looked up, for tests that change the setting.
     */
    public static function reset_cache(): void {
        self::$isteam = [];
    }

    /**
     * The student id a student's drawn marks are stored under.
     *
     * @param int $cmid Course module ID.
     * @param int $userid The student.
     * @return int The student, or TEAM_OWNER on a team assignment.
     */
    public static function annotation_owner(int $cmid, int $userid): int {
        return self::is_team($cmid) ? self::TEAM_OWNER : $userid;
    }

    /**
     * The submission a student's work is in: the team's on a team assignment.
     *
     * @param \assign $assign The assignment.
     * @param int $userid The student.
     * @param int $attempt Attempt number, or -1 for the latest.
     * @return \stdClass|false The submission, or false when there is none.
     */
    public static function submission(\assign $assign, int $userid, int $attempt = -1) {
        if (!empty($assign->get_instance()->teamsubmission)) {
            return $assign->get_group_submission($userid, 0, false, $attempt);
        }
        return $assign->get_user_submission($userid, false, $attempt);
    }

    /**
     * The SQL that selects a student's text-anchored marks.
     *
     * @param int $cmid Course module ID.
     * @param int $userid The student.
     * @param int $attempt Attempt number, or -1 for every attempt.
     * @param string $alias Table alias, with its dot ('sc.'), or ''.
     * @return array [string $where, array $params]. The WHERE matches nothing when
     *         a team has no submission.
     */
    public static function segment_where(int $cmid, int $userid, int $attempt = -1, string $alias = ''): array {
        global $DB;

        if (!self::is_team($cmid)) {
            $where = "{$alias}cmid = :segcmid AND {$alias}userid = :seguserid";
            $params = ['segcmid' => $cmid, 'seguserid' => $userid];
            if ($attempt >= 0) {
                $where .= " AND {$alias}attemptnumber = :segattempt";
                $params['segattempt'] = $attempt;
            }
            return [$where, $params];
        }

        $submissionids = self::team_submission_ids($cmid, $userid, $attempt);
        if (!$submissionids) {
            return ['1 = 0', []];
        }
        [$insql, $inparams] = $DB->get_in_or_equal($submissionids, SQL_PARAMS_NAMED, 'segsub');
        return [
            "{$alias}cmid = :segcmid AND {$alias}submissionid {$insql}",
            array_merge(['segcmid' => $cmid], $inparams),
        ];
    }

    /**
     * The SQL that selects all of a student's drawn marks, on every file.
     *
     * Student 0 holds the marks of every team in the activity, so on a team
     * assignment the files decide: those the student's team submitted, as files
     * or as online text made into a PDF.
     *
     * @param int $cmid Course module ID.
     * @param int $userid The student.
     * @param string $alias Table alias, with its dot ('a.'), or ''.
     * @return array [string $where, array $params]
     */
    public static function annotation_where(int $cmid, int $userid, string $alias = ''): array {
        global $DB;

        if (!self::is_team($cmid)) {
            return [
                "{$alias}cmid = :annotcmid AND {$alias}userid = :annotuserid",
                ['annotcmid' => $cmid, 'annotuserid' => $userid],
            ];
        }

        $submissionids = self::team_submission_ids($cmid, $userid, -1);
        if (!$submissionids) {
            return ['1 = 0', []];
        }
        [$insql, $inparams] = $DB->get_in_or_equal($submissionids, SQL_PARAMS_NAMED, 'annotsub');
        $where = "{$alias}cmid = :annotcmid AND {$alias}userid = :annotowner
                  AND {$alias}fileid IN (
                      SELECT f.id
                        FROM {files} f
                       WHERE f.contextid = :annotctx
                         AND f.itemid {$insql}
                         AND ((f.component = 'assignsubmission_file' AND f.filearea = 'submission_files')
                              OR (f.component = 'local_unifiedgrader' AND f.filearea = 'onlinetextpdf')))";
        return [$where, array_merge([
            'annotcmid' => $cmid,
            'annotowner' => self::TEAM_OWNER,
            'annotctx' => \context_module::instance($cmid)->id,
        ], $inparams)];
    }

    /**
     * The ids of a student's team submission, one attempt or all of them.
     *
     * @param int $cmid Course module ID of a team assignment.
     * @param int $userid A member of the team.
     * @param int $attempt Attempt number, or -1 for every attempt.
     * @return int[]
     */
    public static function team_submission_ids(int $cmid, int $userid, int $attempt): array {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/assign/locallib.php');

        [$course, $cm] = get_course_and_cm_from_cmid($cmid, 'assign');
        $assign = new \assign(\context_module::instance($cmid), $cm, $course);
        $group = $assign->get_submission_group($userid);
        $conditions = [
            'assignment' => $assign->get_instance()->id,
            'groupid' => $group ? (int) $group->id : 0,
            'userid' => 0,
        ];
        if ($attempt >= 0) {
            $conditions['attemptnumber'] = $attempt;
        }
        return array_map('intval', array_keys($DB->get_records('assign_submission', $conditions, '', 'id')));
    }
}
