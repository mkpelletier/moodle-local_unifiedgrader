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

use local_unifiedgrader\comment_library_manager;

/**
 * Tests for the read-only comment library API.
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers \local_unifiedgrader\api\comment_library_reader
 * @covers \local_unifiedgrader\api\library_comment
 * @covers \local_unifiedgrader\access::user_can_use_library
 */
final class comment_library_reader_test extends \advanced_testcase {
    /** @var \stdClass The course, short name BIB101. */
    private \stdClass $course;

    /** @var \stdClass The teacher. */
    private \stdClass $teacher;

    /** @var \stdClass Another teacher of the course. */
    private \stdClass $colleague;

    #[\Override]
    protected function setUp(): void {
        parent::setUp();
        $this->resetAfterTest();
        set_config('coursecode_regex', '', 'local_unifiedgrader');
        $this->course = $this->getDataGenerator()->create_course(['shortname' => 'BIB101']);
        $this->teacher = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
        $this->colleague = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
    }

    /**
     * Add a comment.
     *
     * @param int $userid The owner.
     * @param string $content The text.
     * @param string $code The course code.
     * @param int $shared Whether it is shared.
     * @return int The id.
     */
    private function add(int $userid, string $content, string $code = 'BIB101', int $shared = 0): int {
        return (int) $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader')->create_library_comment(
            ['userid' => $userid, 'content' => $content, 'coursecode' => $code, 'shared' => $shared],
        )->id;
    }

    /**
     * The contents a teacher is offered, sorted.
     *
     * @param bool $shared Whether to include shared comments.
     * @return string[]
     */
    private function contents(bool $shared = false): array {
        $comments = comment_library_reader::get_visible((int) $this->teacher->id, (int) $this->course->id, $shared);
        $contents = array_map(fn(library_comment $comment): string => $comment->content, $comments);
        sort($contents);
        return $contents;
    }

    /**
     * Own comments for the code, universal ones and system defaults; nobody else's, and no other course's.
     */
    public function test_own_universal_and_system(): void {
        $this->add((int) $this->teacher->id, 'a own');
        $this->add((int) $this->teacher->id, 'b universal', '');
        $this->add(0, 'c system', '');
        $this->add((int) $this->teacher->id, 'other course', 'BIB999');
        $this->add((int) $this->colleague->id, 'private to colleague');
        $this->add((int) $this->colleague->id, 'shared by colleague', 'BIB101', 1);

        $this->assertSame(['a own', 'b universal', 'c system'], $this->contents());
        $types = [];
        foreach (comment_library_reader::get_visible((int) $this->teacher->id, (int) $this->course->id) as $comment) {
            $types[$comment->content] = $comment->ownertype;
        }
        $this->assertSame('own', $types['a own']);
        $this->assertSame('system', $types['c system']);
    }

    /**
     * Shared comments come only on request, for the same code or universal, and only with the capability.
     */
    public function test_shared(): void {
        global $DB;
        $this->add((int) $this->colleague->id, 'a shared here', 'BIB101', 1);
        $this->add((int) $this->colleague->id, 'b shared everywhere', '', 1);
        $this->add((int) $this->colleague->id, 'shared elsewhere', 'BIB999', 1);
        $this->add((int) $this->colleague->id, 'not shared');

        $this->assertSame([], $this->contents(true), 'The capability is checked at site level.');
        $roleid = $this->getDataGenerator()->create_role();
        assign_capability('local/unifiedgrader:sharecomments', CAP_ALLOW, $roleid, \context_system::instance());
        role_assign($roleid, $this->teacher->id, \context_system::instance());
        $this->assertSame(['a shared here', 'b shared everywhere'], $this->contents(true));
        $this->assertSame([], $this->contents(false));
    }

    /**
     * The course code pattern decides which comments belong to the course.
     */
    public function test_course_code_pattern(): void {
        set_config('coursecode_regex', '/[A-Z]{3}\d{3}/', 'local_unifiedgrader');
        $this->course = $this->getDataGenerator()->create_course(['shortname' => 'BIB101 2026 Term 4']);
        $this->add((int) $this->teacher->id, 'by code');
        $this->assertSame(['by code'], $this->contents());
        $this->assertSame('BIB101', comment_library_reader::get_coursecode((int) $this->course->id));
    }

    /**
     * A student, a guest and nobody get nothing, whoever is logged in.
     */
    public function test_only_people_who_grade(): void {
        $this->add(0, 'system', '');
        $student = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $this->setUser($this->teacher);
        foreach ([(int) $student->id, (int) guest_user()->id, 0] as $userid) {
            $this->assertFalse(comment_library_reader::can_use($userid));
            $this->assertSame([], comment_library_reader::get_visible($userid, (int) $this->course->id));
            $this->assertSame([], comment_library_reader::get_tags($userid, (int) $this->course->id));
        }
        $this->setUser($student);
        $this->assertTrue(comment_library_reader::can_use((int) $this->teacher->id));
        $this->assertSame(['system'], $this->contents());
    }

    /**
     * Tags come by name, and only those the user can see.
     */
    public function test_tags(): void {
        $generator = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $id = $this->add((int) $this->teacher->id, 'tagged');
        $own = $generator->create_library_tag(['userid' => $this->teacher->id, 'name' => 'Grammar']);
        $foreign = $generator->create_library_tag(['userid' => $this->colleague->id, 'name' => 'Private']);
        foreach ([$own, $foreign] as $tag) {
            $generator->create_tag_mapping(['commentid' => $id, 'tagid' => $tag->id]);
        }
        $comments = comment_library_reader::get_visible((int) $this->teacher->id, (int) $this->course->id);
        $this->assertSame(['Grammar'], $comments[0]->tags);
        $names = array_column(comment_library_reader::get_tags((int) $this->teacher->id, (int) $this->course->id), 'name');
        $this->assertContains('Grammar', $names);
        $this->assertNotContains('Private', $names);
    }

    /**
     * Comments that are gone are left out.
     */
    public function test_existing_ids(): void {
        $id = $this->add((int) $this->teacher->id, 'here');
        $this->assertSame([$id], comment_library_reader::existing_ids([$id, $id + 1000]));
        $this->assertSame([], comment_library_reader::existing_ids([]));
    }

    /**
     * Saving a comment keeps only the owner's own tags and the system's.
     */
    public function test_saving_drops_foreign_tags(): void {
        global $DB;
        $generator = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $own = $generator->create_library_tag(['userid' => $this->teacher->id, 'name' => 'Own']);
        $system = $generator->create_library_tag(['userid' => 0, 'name' => 'System']);
        $foreign = $generator->create_library_tag(['userid' => $this->colleague->id, 'name' => 'Foreign']);
        $id = comment_library_manager::save_comment(
            (int) $this->teacher->id,
            'BIB101',
            'Text',
            [$own->id, $system->id, $foreign->id, 99999999],
        );
        $tags = $DB->get_fieldset_select('local_unifiedgrader_clmap', 'tagid', 'commentid = ?', [$id]);
        $this->assertEqualsCanonicalizing([$own->id, $system->id], $tags);
    }
}
