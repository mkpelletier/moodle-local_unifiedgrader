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

use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\writer;
use local_unifiedgrader\external\delete_annotated_pdf;
use local_unifiedgrader\external\get_annotations;
use local_unifiedgrader\external\get_segment_comments;
use local_unifiedgrader\external\get_student_annotations;
use local_unifiedgrader\external\save_annotated_pdf;
use local_unifiedgrader\external\save_annotations;
use local_unifiedgrader\external\save_grade;
use local_unifiedgrader\external\save_text_comment;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/assign/locallib.php');
require_once($CFG->dirroot . '/local/unifiedgrader/db/upgradelib.php');
require_once($CFG->dirroot . '/local/unifiedgrader/lib.php');

/**
 * A teacher's marks on a team's work belong to the whole team (issue #26).
 *
 * @package    local_unifiedgrader
 * @category   test
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_unifiedgrader\team_marks
 * @covers     \local_unifiedgrader\annotation_manager
 * @covers     \local_unifiedgrader\segment_comment_manager
 * @covers     \local_unifiedgrader\privacy\provider
 */
final class team_marks_test extends \core_privacy\tests\provider_testcase {
    /** @var string One drawn rectangle, as the canvas saves a page. */
    private const RECT = '{"version":"5.3.0","objects":[{"type":"rect","left":10,"top":20,"width":30,"height":40}]}';

    /** @var string One drawn circle. */
    private const CIRCLE = '{"version":"5.3.0","objects":[{"type":"circle","left":50,"top":60,"radius":5}]}';

    protected function setUp(): void {
        parent::setUp();
        team_marks::reset_cache();
    }

    /**
     * A team assignment: students 0-2 are Team Blue, student 3 is Team Red.
     * Each team has submitted a PDF.
     *
     * @param array $modparams Extra assignment settings.
     * @return \stdClass The scenario, with assign, blue, red, bluefile and redfile.
     */
    private function team_scenario(array $modparams = []): \stdClass {
        $plugingen = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $s = $plugingen->create_grading_scenario('assign', [
            'studentcount' => 4,
            'modparams' => array_merge([
                'teamsubmission' => 1, 'grade' => 100,
                'assignsubmission_file_enabled' => 1, 'assignsubmission_file_maxfiles' => 1,
                'assignsubmission_file_maxsizebytes' => 1048576,
            ], $modparams),
        ]);
        $gen = $this->getDataGenerator();
        $s->blue = $gen->create_group(['courseid' => $s->course->id, 'name' => 'Team Blue']);
        $s->red = $gen->create_group(['courseid' => $s->course->id, 'name' => 'Team Red']);
        foreach ([0, 1, 2] as $i) {
            $gen->create_group_member(['groupid' => $s->blue->id, 'userid' => $s->students[$i]->id]);
        }
        $gen->create_group_member(['groupid' => $s->red->id, 'userid' => $s->students[3]->id]);

        $s->assign = new \assign($s->context, $s->cm, $s->course);
        $s->bluefile = $this->submit_pdf($s, 0);
        $s->redfile = $this->submit_pdf($s, 3);
        $this->setUser($s->teacher);
        return $s;
    }

    /**
     * Submit a PDF for a student's team, or for the student on an individual assignment.
     *
     * @param \stdClass $s The scenario.
     * @param int $i The student's index.
     * @return int The file's id.
     */
    private function submit_pdf(\stdClass $s, int $i): int {
        global $DB;
        $userid = (int) $s->students[$i]->id;
        $submission = !empty($s->assign->get_instance()->teamsubmission)
            ? $s->assign->get_group_submission($userid, 0, true)
            : $s->assign->get_user_submission($userid, true);
        $submission->status = ASSIGN_SUBMISSION_STATUS_SUBMITTED;
        $DB->update_record('assign_submission', $submission);
        $file = get_file_storage()->create_file_from_string([
            'contextid' => $s->context->id, 'component' => 'assignsubmission_file',
            'filearea' => 'submission_files', 'itemid' => (int) $submission->id,
            'filepath' => '/', 'filename' => "work{$i}.pdf",
        ], '%PDF-1.4 the work');
        return (int) $file->get_id();
    }

    /**
     * Grade and release a student's team, so its members can see their feedback.
     *
     * @param \stdClass $s The scenario.
     * @param int $i The student's index.
     */
    private function release(\stdClass $s, int $i): void {
        $this->setUser($s->teacher);
        save_grade::execute(
            (int) $s->cm->id,
            (int) $s->students[$i]->id,
            70.0,
            '<p>Done.</p>',
            FORMAT_HTML,
            '',
            0,
            0,
            -1,
            false,
            true
        );
    }

    /**
     * Marks drawn with one member open are there with any other member open,
     * and on every member's feedback.
     */
    public function test_drawn_marks_are_shared_by_the_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        save_annotations::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile, [
            ['pagenum' => 1, 'annotationdata' => self::RECT],
        ]);

        foreach ([0, 1, 2] as $i) {
            $marks = get_annotations::execute((int) $s->cm->id, (int) $s->students[$i]->id, $s->bluefile);
            $this->assertCount(1, $marks, "Grader, student {$i}");
            $this->assertSame(self::RECT, $marks[0]['annotationdata']);
        }

        // Edited with another member open: still one set, now changed for all.
        save_annotations::execute((int) $s->cm->id, (int) $s->students[2]->id, $s->bluefile, [
            ['pagenum' => 1, 'annotationdata' => self::CIRCLE],
        ]);
        $this->assertSame(
            self::CIRCLE,
            get_annotations::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile)[0]['annotationdata'],
        );

        $this->release($s, 0);
        foreach ([0, 1, 2] as $i) {
            $this->setUser($s->students[$i]);
            $marks = get_student_annotations::execute((int) $s->cm->id, $s->bluefile);
            $this->assertCount(1, $marks, "Feedback, student {$i}");
        }
    }

    /**
     * Another team's student sees none of it, even asking for the file by id.
     */
    public function test_other_team_cannot_see_the_marks(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        save_annotations::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile, [
            ['pagenum' => 1, 'annotationdata' => self::RECT],
        ]);
        save_annotations::execute((int) $s->cm->id, (int) $s->students[3]->id, $s->redfile, [
            ['pagenum' => 1, 'annotationdata' => self::CIRCLE],
        ]);
        $this->release($s, 0);
        $this->release($s, 3);

        $this->setUser($s->students[3]);
        $this->assertSame([], get_student_annotations::execute((int) $s->cm->id, $s->bluefile));
        $own = get_student_annotations::execute((int) $s->cm->id, $s->redfile);
        $this->assertSame(self::CIRCLE, $own[0]['annotationdata']);
    }

    /**
     * On an individual assignment each student's marks stay their own.
     */
    public function test_individual_assignment_keeps_marks_per_student(): void {
        global $DB;
        $this->resetAfterTest();
        $plugingen = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $s = $plugingen->create_grading_scenario('assign', ['studentcount' => 2]);
        $s->assign = new \assign($s->context, $s->cm, $s->course);
        $fileid = $this->submit_pdf($s, 0);
        $this->setUser($s->teacher);

        save_annotations::execute((int) $s->cm->id, (int) $s->students[0]->id, $fileid, [
            ['pagenum' => 1, 'annotationdata' => self::RECT],
        ]);

        $this->assertTrue($DB->record_exists('local_unifiedgrader_annot', ['userid' => $s->students[0]->id]));
        $this->assertSame([], get_annotations::execute((int) $s->cm->id, (int) $s->students[1]->id, $fileid));
        $this->assertSame('/' . $s->students[0]->id . '/', annotation_manager::annotated_pdf_path(
            (int) $s->cm->id,
            (int) $s->students[0]->id,
        ));
    }

    /**
     * The flattened annotated PDF is stored once for the team, and any member
     * open in the grader replaces or removes it.
     */
    public function test_annotated_pdf_belongs_to_the_team(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $pdf = base64_encode('%PDF-1.4 annotated');

        save_annotated_pdf::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile, $pdf, 'annotated.pdf');

        $fs = get_file_storage();
        $this->assertTrue($fs->file_exists(
            $s->context->id,
            'local_unifiedgrader',
            'annotatedpdf',
            $s->bluefile,
            '/0/',
            'annotated.pdf',
        ));
        $this->assertFalse($fs->file_exists(
            $s->context->id,
            'local_unifiedgrader',
            'annotatedpdf',
            $s->bluefile,
            '/' . $s->students[0]->id . '/',
            'annotated.pdf',
        ));

        delete_annotated_pdf::execute((int) $s->cm->id, (int) $s->students[1]->id, $s->bluefile);
        $this->assertFalse($fs->file_exists(
            $s->context->id,
            'local_unifiedgrader',
            'annotatedpdf',
            $s->bluefile,
            '/0/',
            'annotated.pdf',
        ));
    }

    /**
     * A text-anchored mark on a team's PDF is accepted, and every member sees it.
     *
     * It was refused before: the mark was checked against the member's own
     * submission, which on a team assignment does not exist.
     */
    public function test_text_marks_on_a_team_file_are_saved_and_shared(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();

        $result = save_text_comment::execute(
            (int) $s->cm->id,
            (int) $s->students[1]->id,
            -1,
            'file',
            $s->bluefile,
            0,
            12,
            'Grace alone.',
            1,
            '<p>Source?</p>',
        );
        $this->assertGreaterThan(0, $result['id']);

        foreach ([0, 1, 2] as $i) {
            $marks = get_segment_comments::execute((int) $s->cm->id, (int) $s->students[$i]->id, -1);
            $this->assertCount(1, $marks['comments'], "Student {$i}");
            $this->assertSame('Grace alone.', $marks['comments'][0]['anchortext']);
        }
        $this->assertSame([], get_segment_comments::execute((int) $s->cm->id, (int) $s->students[3]->id, -1)['comments']);
        $this->assertSame(1, segment_comment_manager::count_for((int) $s->cm->id, (int) $s->students[2]->id));

        // Another team's file is still refused.
        $this->expectException(\moodle_exception::class);
        save_text_comment::execute(
            (int) $s->cm->id,
            (int) $s->students[1]->id,
            -1,
            'file',
            $s->redfile,
            0,
            5,
            'Other',
            1,
            '<p>Not theirs.</p>',
        );
    }

    /**
     * The online text rendered as a PDF takes text marks too; another
     * submission's rendering, or a temporary file beside it, does not.
     */
    public function test_text_marks_on_the_online_text_pdf(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $pdf = function (int $i, string $path = '/') use ($s): int {
            $userid = (int) $s->students[$i]->id;
            $submission = $s->assign->get_group_submission($userid, 0, true);
            return (int) get_file_storage()->create_file_from_string([
                'contextid' => $s->context->id, 'component' => 'local_unifiedgrader',
                'filearea' => 'onlinetextpdf', 'itemid' => (int) $submission->id,
                'filepath' => $path, 'filename' => 'onlinetext.pdf',
            ], '%PDF-1.4 the online text')->get_id();
        };
        $mark = fn (int $fileid) => save_text_comment::execute(
            (int) $s->cm->id,
            (int) $s->students[1]->id,
            -1,
            'file',
            $fileid,
            0,
            12,
            'Grace alone.',
            1,
            '',
            1,
            'tick',
        );

        $this->assertGreaterThan(0, $mark($pdf(0))['id']);

        foreach ([$pdf(3), $pdf(0, '/tmp/')] as $fileid) {
            try {
                $mark($fileid);
                $this->fail('A mark on a file outside the submission was saved.');
            } catch (\moodle_exception $e) {
                $this->assertSame('segcomment_badsource', $e->errorcode);
            }
        }
    }

    /**
     * Every member's export holds the team's marks; one member's deletion
     * request leaves them for the others.
     */
    public function test_privacy_export_and_delete_keep_team_marks(): void {
        global $DB;
        $this->resetAfterTest();
        $s = $this->team_scenario();
        save_annotations::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile, [
            ['pagenum' => 1, 'annotationdata' => self::RECT],
        ]);
        save_text_comment::execute(
            (int) $s->cm->id,
            (int) $s->students[0]->id,
            -1,
            'file',
            $s->bluefile,
            0,
            12,
            'Grace alone.',
            1,
            '<p>Source?</p>',
        );

        $member = $s->students[2];
        $contexts = privacy\provider::get_contexts_for_userid((int) $member->id)->get_contextids();
        $this->assertContains((int) $s->context->id, array_map('intval', $contexts));

        $userlist = new \core_privacy\local\request\userlist($s->context, 'local_unifiedgrader');
        privacy\provider::get_users_in_context($userlist);
        foreach ([0, 1, 2] as $i) {
            $this->assertContains((int) $s->students[$i]->id, array_map('intval', $userlist->get_userids()));
        }

        privacy\provider::export_user_data(
            new approved_contextlist($member, 'local_unifiedgrader', [$s->context->id]),
        );
        $writer = writer::with_context($s->context);
        $this->assertCount(1, $writer->get_data([get_string('annotations', 'local_unifiedgrader')])->annotations);
        $this->assertCount(
            1,
            $writer->get_data([get_string('privacy_segment_comments', 'local_unifiedgrader')])->segment_comments,
        );

        // The member who was open when the marks were made asks for deletion.
        privacy\provider::delete_data_for_user(
            new approved_contextlist($s->students[0], 'local_unifiedgrader', [$s->context->id]),
        );
        $this->assertSame(1, $DB->count_records('local_unifiedgrader_annot', ['cmid' => $s->cm->id]));
        $this->assertSame(1, $DB->count_records('local_unifiedgrader_segcomment', ['cmid' => $s->cm->id]));

        // So do all three, through the userlist.
        privacy\provider::delete_data_for_users(new \core_privacy\local\request\approved_userlist(
            $s->context,
            'local_unifiedgrader',
            [(int) $s->students[0]->id, (int) $s->students[1]->id],
        ));
        $this->assertSame(1, $DB->count_records('local_unifiedgrader_segcomment', ['cmid' => $s->cm->id]));
    }

    /**
     * The upgrade gives the team every member's marks, combining a page two
     * members both had marks on, and keeps the latest annotated PDF.
     */
    public function test_upgrade_combines_members_marks(): void {
        global $DB;
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $teacherid = (int) $s->teacher->id;
        $now = time();
        $row = fn(int $i, int $page, string $data, int $time) => (object) [
            'cmid' => $s->cm->id, 'userid' => $s->students[$i]->id, 'authorid' => $teacherid,
            'fileid' => $s->bluefile, 'pagenum' => $page, 'annotationdata' => $data,
            'timecreated' => $time, 'timemodified' => $time,
        ];
        // Page 1: a rectangle under student 0, the same rectangle and a circle under student 1.
        $both = json_encode(['version' => '5.3.0', 'objects' => array_merge(
            json_decode(self::RECT, true)['objects'],
            json_decode(self::CIRCLE, true)['objects'],
        )]);
        $DB->insert_record('local_unifiedgrader_annot', $row(0, 1, self::RECT, $now - 100));
        $DB->insert_record('local_unifiedgrader_annot', $row(1, 1, $both, $now - 50));
        // Page 2: only student 2.
        $DB->insert_record('local_unifiedgrader_annot', $row(2, 2, self::CIRCLE, $now - 10));
        // Red's own page stays Red's, moved to the team owner too.
        $DB->insert_record('local_unifiedgrader_annot', (object) array_merge((array) $row(3, 1, self::RECT, $now), [
            'fileid' => $s->redfile,
        ]));

        $fs = get_file_storage();
        foreach ([[0, 'older', $now - 100], [1, 'newer', $now - 50]] as [$i, $content, $time]) {
            $fs->create_file_from_string([
                'contextid' => $s->context->id, 'component' => 'local_unifiedgrader', 'filearea' => 'annotatedpdf',
                'itemid' => $s->bluefile, 'filepath' => '/' . $s->students[$i]->id . '/', 'filename' => 'annotated.pdf',
                'timemodified' => $time,
            ], $content);
        }

        local_unifiedgrader_combine_team_annotations();

        $this->assertSame(0, $DB->count_records_select('local_unifiedgrader_annot', 'userid <> 0'));
        $page1 = json_decode($DB->get_field('local_unifiedgrader_annot', 'annotationdata', [
            'userid' => 0, 'fileid' => $s->bluefile, 'pagenum' => 1,
        ]), true);
        $this->assertEqualsCanonicalizing(['rect', 'circle'], array_column($page1['objects'], 'type'));
        $this->assertTrue($DB->record_exists('local_unifiedgrader_annot', [
            'userid' => 0, 'fileid' => $s->bluefile, 'pagenum' => 2,
        ]));
        $this->assertTrue($DB->record_exists('local_unifiedgrader_annot', ['userid' => 0, 'fileid' => $s->redfile]));

        $files = $fs->get_area_files($s->context->id, 'local_unifiedgrader', 'annotatedpdf', $s->bluefile, 'id', false);
        $this->assertCount(1, $files);
        $file = reset($files);
        $this->assertSame('/0/', $file->get_filepath());
        $this->assertSame('newer', $file->get_content());

        // Running it again changes nothing.
        local_unifiedgrader_combine_team_annotations();
        $this->assertSame(3, $DB->count_records('local_unifiedgrader_annot', ['cmid' => $s->cm->id]));

        // Every member now sees all of it.
        $this->assertCount(2, get_annotations::execute((int) $s->cm->id, (int) $s->students[1]->id, $s->bluefile));
    }

    /**
     * Only a file the student's team submitted counts as theirs.
     *
     * This is what keeps the feedback download and the annotated PDF to a
     * student's own documents.
     */
    public function test_only_the_teams_own_file_is_theirs(): void {
        $this->resetAfterTest();
        $s = $this->team_scenario();
        $adapter = adapter\adapter_factory::create((int) $s->cm->id);
        $other = get_file_storage()->create_file_from_string([
            'contextid' => $s->context->id, 'component' => 'local_unifiedgrader',
            'filearea' => 'onlinetextpdf', 'itemid' => 999999,
            'filepath' => '/', 'filename' => 'elsewhere.pdf',
        ], '%PDF-1.4 not submitted');

        foreach ([0, 2] as $i) {
            $userid = (int) $s->students[$i]->id;
            $this->assertTrue(annotation_manager::is_submitted_file($adapter, $userid, $s->bluefile), "Student {$i}");
            $this->assertTrue(annotation_manager::is_submitted_file($adapter, $userid, $s->bluefile, 0), "Student {$i}");
            $this->assertFalse(annotation_manager::is_submitted_file($adapter, $userid, $s->redfile), "Student {$i}");
        }
        $red = (int) $s->students[3]->id;
        $this->assertTrue(annotation_manager::is_submitted_file($adapter, $red, $s->redfile));
        $this->assertFalse(annotation_manager::is_submitted_file($adapter, $red, $s->bluefile, 0));
        $this->assertFalse(annotation_manager::is_submitted_file($adapter, $red, (int) $other->get_id()));
        $this->assertFalse(annotation_manager::is_submitted_file($adapter, $red, 0));
    }

    /**
     * The check works on a quiz, whose adapter keeps its per-attempt file list private.
     */
    public function test_submitted_file_check_on_a_quiz(): void {
        $this->resetAfterTest();
        $plugingen = $this->getDataGenerator()->get_plugin_generator('local_unifiedgrader');
        $s = $plugingen->create_grading_scenario('quiz', ['studentcount' => 1]);
        $this->setUser($s->teacher);
        $adapter = adapter\adapter_factory::create((int) $s->cm->id);

        $this->assertFalse(annotation_manager::is_submitted_file($adapter, (int) $s->students[0]->id, 12345, 0));
        $this->assertFalse(annotation_manager::is_submitted_file($adapter, (int) $s->students[0]->id, 12345));
    }

    /**
     * Another team's student cannot fetch the team's annotated PDF, by the team
     * path or by a member's.
     */
    public function test_other_team_cannot_fetch_the_annotated_pdf(): void {
        global $PAGE;
        $this->resetAfterTest();
        set_config('enable_assign', 1, 'local_unifiedgrader');
        $s = $this->team_scenario();
        $pdf = base64_encode('%PDF-1.4 annotated');
        save_annotated_pdf::execute((int) $s->cm->id, (int) $s->students[0]->id, $s->bluefile, $pdf, 'annotated.pdf');
        save_annotated_pdf::execute((int) $s->cm->id, (int) $s->students[3]->id, $s->redfile, $pdf, 'annotated.pdf');
        $this->release($s, 0);
        $this->release($s, 3);
        // Released, so a refusal below is the file check's, not the release check's.
        $adapter = adapter\adapter_factory::create((int) $s->cm->id);
        $this->assertTrue($adapter->is_grade_released((int) $s->students[3]->id));

        $this->setUser($s->students[3]);
        $PAGE = new \moodle_page();
        // A plain record: the scenario's cm_info was built for nobody, so the student could not see it.
        $cm = get_coursemodule_from_id('assign', (int) $s->cm->id, 0, false, MUST_EXIST);
        $asks = [
            [$s->bluefile, team_marks::TEAM_OWNER, 'annotated.pdf'],
            [$s->bluefile, (int) $s->students[0]->id, 'annotated.pdf'],
            [$s->redfile, (int) $s->students[3]->id, 'annotated.pdf'],
        ];
        foreach ($asks as $args) {
            $this->assertFalse(
                \local_unifiedgrader_pluginfile($s->course, $cm, $s->context, 'annotatedpdf', $args, false),
                'Asked for ' . implode('/', $args),
            );
        }
    }
}
