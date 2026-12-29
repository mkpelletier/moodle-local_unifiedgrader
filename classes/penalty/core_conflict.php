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
 * Tells administrators that Moodle still penalises late assignments itself.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_unifiedgrader\penalty;

use local_unifiedgrader\adapter\adapter_factory;

/**
 * Finds and reports late penalties switched on in both Moodle and Unified Grader.
 *
 * A site that used Moodle's own grade penalties for assignments before 5.3 keeps
 * them on when it upgrades, and from then on Unified Grader has its own. No mark
 * is reduced twice, because Unified Grader leaves such an assignment to Moodle,
 * but the administrator has to choose one. The settings are never changed here.
 */
class core_conflict {
    /** @var string Config flag: when the administrators were told. */
    public const TOLD_FLAG = 'penaltyconflict_told';

    /**
     * Whether Moodle's own penalties are on for assignments that Unified Grader grades.
     *
     * @return bool
     */
    public static function exists(): bool {
        return compat::unified()
            && adapter_factory::is_supported('assign')
            && \core_grades\penalty_manager::is_penalty_enabled_for_module('assign');
    }

    /**
     * The settings page where Moodle's own penalties are switched off.
     *
     * @return \moodle_url
     */
    public static function settings_url(): \moodle_url {
        return new \moodle_url('/admin/settings.php', ['section' => 'supportedplugins']);
    }

    /**
     * What is wrong and what to do about it.
     *
     * @param string|null $lang Language to use, or null for the current one.
     * @return string HTML
     */
    public static function explanation(?string $lang = null): string {
        $strings = get_string_manager();
        return $strings->get_string(
            'setting_core_assign_penalty_warning',
            'local_unifiedgrader',
            self::settings_url()->out(false),
            $lang,
        ) . ' ' . $strings->get_string('penaltyconflict_marks', 'local_unifiedgrader', null, $lang);
    }

    /**
     * Send the site administrators one message about it.
     *
     * They are told again only if it is put right and comes back.
     */
    public static function tell_admins(): void {
        $told = get_config('local_unifiedgrader', self::TOLD_FLAG);
        if (!self::exists()) {
            if ($told) {
                unset_config(self::TOLD_FLAG, 'local_unifiedgrader');
            }
            return;
        }
        if ($told) {
            return;
        }

        set_config(self::TOLD_FLAG, time(), 'local_unifiedgrader');
        foreach (get_admins() as $admin) {
            $subject = get_string_manager()->get_string('penaltyconflict', 'local_unifiedgrader', null, $admin->lang);
            $html = self::explanation($admin->lang);

            $message = new \core\message\message();
            $message->component = 'local_unifiedgrader';
            $message->name = 'penaltyconflict';
            $message->userfrom = \core_user::get_noreply_user();
            $message->userto = $admin;
            $message->subject = $subject;
            $message->fullmessage = html_to_text($html);
            $message->fullmessageformat = FORMAT_HTML;
            $message->fullmessagehtml = \html_writer::tag('p', $html);
            $message->smallmessage = $subject;
            $message->notification = 1;
            $message->contexturl = self::settings_url()->out(false);
            $message->contexturlname = get_string_manager()->get_string(
                'check_latepenalties',
                'local_unifiedgrader',
                null,
                $admin->lang,
            );
            message_send($message);
        }
    }
}
