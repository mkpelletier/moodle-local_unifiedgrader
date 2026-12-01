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

/**
 * One comment of the comment library, as another plugin may see it. Read-only.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class library_comment {
    /** @var string The comment belongs to the user it was read for. */
    public const OWNER_OWN = 'own';

    /** @var string A comment shared by another teacher. */
    public const OWNER_COLLEAGUE = 'colleague';

    /** @var string A system default. */
    public const OWNER_SYSTEM = 'system';

    /**
     * Create the value.
     *
     * @param int $id The comment id.
     * @param string $content The text of the comment, plain text.
     * @param string[] $tags The names of its tags that the user can see.
     * @param string $coursecode The course code, '' for a comment offered in every course.
     * @param bool $shared Whether its owner shares it.
     * @param int $ownerid The owner, 0 for a system default.
     * @param string $ownertype One of the OWNER_* constants.
     * @param int $timemodified When it was last changed.
     */
    public function __construct(
        /** @var int The comment id. */
        public readonly int $id,
        /** @var string The text of the comment, plain text. */
        public readonly string $content,
        /** @var string[] The names of its tags that the user can see. */
        public readonly array $tags,
        /** @var string The course code, '' for a comment offered in every course. */
        public readonly string $coursecode,
        /** @var bool Whether its owner shares it. */
        public readonly bool $shared,
        /** @var int The owner, 0 for a system default. */
        public readonly int $ownerid,
        /** @var string One of the OWNER_* constants. */
        public readonly string $ownertype,
        /** @var int When it was last changed. */
        public readonly int $timemodified,
    ) {
    }
}
