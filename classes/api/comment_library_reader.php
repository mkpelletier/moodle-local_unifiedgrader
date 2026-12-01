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

namespace local_unifiedgrader\api;

use local_unifiedgrader\access;
use local_unifiedgrader\comment_library_manager;
use local_unifiedgrader\course_code_helper;

/**
 * Stable, read-only access to the comment library for other plugins.
 *
 * It answers with what the user already sees in the library and reuses the library's own queries. It never writes.
 * The pre-v2 table local_unifiedgrader_comments is not read: its rows are not part of anyone's library until the
 * library audit imports them.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class comment_library_reader {
    /** @var int Goes up when a method or a field is added. */
    public const API_VERSION = 1;

    /**
     * Whether a user may use the comment library.
     *
     * @param int $userid The user.
     * @return bool
     */
    public static function can_use(int $userid): bool {
        return access::user_can_use_library($userid);
    }

    /**
     * The comments a user is offered when they grade in a course: their own for the course code, their universal
     * ones and the system defaults.
     *
     * With $shared, also the comments other teachers share for the same course code or for every course, if the
     * user may copy shared comments into their own library.
     *
     * @param int $userid The user.
     * @param int $courseid The course.
     * @param bool $shared Whether to include comments shared by other teachers.
     * @return library_comment[] A list; empty when the user may not use the library.
     */
    public static function get_visible(int $userid, int $courseid, bool $shared = false): array {
        if (!self::can_use($userid)) {
            return [];
        }
        $code = course_code_helper::extract_code_from_courseid($courseid);
        if ($code === '') {
            return [];
        }
        $rows = comment_library_manager::get_comments($userid, $code);
        if ($shared && has_capability('local/unifiedgrader:sharecomments', \context_system::instance(), $userid)) {
            foreach (comment_library_manager::get_shared_comments($userid) as $row) {
                if ($row['coursecode'] === $code || (string) $row['coursecode'] === '') {
                    $rows[] = $row;
                }
            }
        }

        $tagnames = array_column(comment_library_manager::get_tags($userid), 'name', 'id');
        $comments = [];
        foreach ($rows as $row) {
            $ownerid = (int) $row['userid'];
            $ownertype = match ($ownerid) {
                0 => library_comment::OWNER_SYSTEM,
                $userid => library_comment::OWNER_OWN,
                default => library_comment::OWNER_COLLEAGUE,
            };
            $comments[$row['id']] = new library_comment(
                (int) $row['id'],
                (string) $row['content'],
                array_values(array_intersect_key($tagnames, array_flip($row['tagids']))),
                (string) $row['coursecode'],
                (bool) $row['shared'],
                $ownerid,
                $ownertype,
                (int) $row['timemodified'],
            );
        }
        return array_values($comments);
    }

    /**
     * The tags a user may put on a comment of their own in a course: theirs that are in use there, and the system's.
     *
     * @param int $userid The user.
     * @param int $courseid The course.
     * @return array[] Each with id and name.
     */
    public static function get_tags(int $userid, int $courseid): array {
        if (!self::can_use($userid)) {
            return [];
        }
        $tags = comment_library_manager::get_tags($userid, course_code_helper::extract_code_from_courseid($courseid));
        return array_map(fn(array $tag): array => ['id' => $tag['id'], 'name' => $tag['name']], $tags);
    }

    /**
     * The course code the library files a course's comments under.
     *
     * @param int $courseid The course.
     * @return string
     */
    public static function get_coursecode(int $courseid): string {
        return course_code_helper::extract_code_from_courseid($courseid);
    }

    /**
     * Which of these comments still exist, so a plugin can drop what it keeps about the others.
     *
     * @param int[] $ids Comment ids.
     * @return int[]
     */
    public static function existing_ids(array $ids): array {
        global $DB;

        $existing = [];
        foreach (array_chunk(array_unique(array_map('intval', $ids)), 1000) as $chunk) {
            [$insql, $params] = $DB->get_in_or_equal($chunk);
            $found = $DB->get_fieldset_select('local_unifiedgrader_clib', 'id', "id $insql", $params);
            array_push($existing, ...array_map('intval', $found));
        }
        return $existing;
    }
}
