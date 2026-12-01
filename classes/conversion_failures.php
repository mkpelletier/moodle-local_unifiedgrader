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
 * Remembers for a few minutes that turning online text into a PDF failed, so that markers do not wait for it to fail again.
 *
 * A failure is remembered for the version of the submission it happened to. A slow failure says more: the conversion
 * server is most likely out of reach, and every submission would wait as long. Then no online text is converted until the
 * time is up. The grader shows the text itself meanwhile, as it does on a site without a converter.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class conversion_failures {
    /** @var float A failure that took this long, in seconds, is taken to be about the server. */
    public const SLOW = 3.0;

    /** @var string Cache key for the conversion server being out of reach. */
    private const SERVER = 'server';

    /**
     * Whether converting the online text of a submission is not worth trying now.
     *
     * @param \stdClass $submission The submission record.
     * @return bool
     */
    public static function is_failing(\stdClass $submission): bool {
        $found = self::cache()->get_many([self::SERVER, self::key($submission)]);
        return (bool) array_filter($found);
    }

    /**
     * Remember that converting the online text of a submission failed.
     *
     * @param \stdClass $submission The submission record.
     * @param float $seconds How long it took to fail.
     */
    public static function remember(\stdClass $submission, float $seconds): void {
        $cache = self::cache();
        $cache->set(self::key($submission), 1);
        if ($seconds >= self::SLOW) {
            $cache->set(self::SERVER, 1);
        }
    }

    /**
     * Forget every failure, so that the next student is converted again.
     */
    public static function forget(): void {
        self::cache()->purge();
    }

    /**
     * The key of one version of a submission: an edited submission is tried again.
     *
     * @param \stdClass $submission The submission record.
     * @return string
     */
    private static function key(\stdClass $submission): string {
        return 'sub_' . (int) $submission->id . '_' . (int) $submission->timemodified;
    }

    /**
     * The cache.
     *
     * @return \cache
     */
    private static function cache(): \cache {
        return \cache::make('local_unifiedgrader', 'conversionfailures');
    }
}
