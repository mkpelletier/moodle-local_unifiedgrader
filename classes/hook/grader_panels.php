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

namespace local_unifiedgrader\hook;

/**
 * Hook that lets other plugins add a panel to the Unified Grader.
 *
 * A panel is a titled card in the marking side of the grader. Its body is built
 * in the browser by an AMD module the plugin names; see the README for an example.
 *
 * @package    local_unifiedgrader
 * @copyright  2026 South African Theological Seminary (mathieu@sats.ac.za)
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\core\attribute\label('Allows plugins to add a panel to the marking side of the Unified Grader.')]
#[\core\attribute\tags('grading')]
final class grader_panels {
    /** @var array[] Panels added so far, keyed by id, in the order they were added. */
    private array $panels = [];

    /**
     * Create the hook.
     *
     * @param \context_module $context The activity's module context.
     * @param \cm_info $cm The activity.
     * @param string $activitytype The adapter type the grader uses (assign, forum, quiz, bbb).
     * @param int $viewerid The user opening the grader.
     */
    public function __construct(
        /** @var \context_module The activity's module context. */
        private readonly \context_module $context,
        /** @var \cm_info The activity. */
        private readonly \cm_info $cm,
        /** @var string The adapter type the grader uses. */
        private readonly string $activitytype,
        /** @var int The user opening the grader. */
        private readonly int $viewerid,
    ) {
    }

    /**
     * The activity's module context.
     *
     * @return \context_module
     */
    public function get_context(): \context_module {
        return $this->context;
    }

    /**
     * The activity.
     *
     * @return \cm_info
     */
    public function get_cm(): \cm_info {
        return $this->cm;
    }

    /**
     * The adapter type the grader uses for this activity (assign, forum, quiz, bbb).
     *
     * @return string
     */
    public function get_activitytype(): string {
        return $this->activitytype;
    }

    /**
     * The user who is opening the grader.
     *
     * @return int
     */
    public function get_viewerid(): int {
        return $this->viewerid;
    }

    /**
     * Add a panel.
     *
     * The grader loads the AMD module in the browser, calls its init(container, {cmid, args})
     * once, and its setStudent(container, ctx) each time the student changes.
     *
     * @param string $id Unique id: lower case letters, digits and underscores, starting with a letter.
     * @param string $title Plain text title (it is escaped when shown).
     * @param string $amdmodule AMD module name, such as local_example/grader_panel.
     * @param array $args Arguments for the module; scalars and arrays that can be JSON encoded.
     * @throws \coding_exception When the id or module name is invalid, the id is taken, or args cannot be encoded.
     */
    public function add_panel(string $id, string $title, string $amdmodule, array $args = []): void {
        if (!preg_match('/^[a-z][a-z0-9_]*$/', $id)) {
            throw new \coding_exception('Invalid grader panel id: ' . $id);
        }
        if (isset($this->panels[$id])) {
            throw new \coding_exception('Duplicate grader panel id: ' . $id);
        }
        if (!preg_match('/^[a-z][a-z0-9_]*\/[a-z][a-z0-9_\/]*$/', $amdmodule)) {
            throw new \coding_exception('Invalid grader panel AMD module: ' . $amdmodule);
        }
        if (json_encode($args) === false) {
            throw new \coding_exception('Grader panel args must be JSON serialisable.');
        }
        $this->panels[$id] = [
            'id' => $id,
            'title' => $title,
            'amdmodule' => $amdmodule,
            'args' => $args,
        ];
    }

    /**
     * The panels added so far, in the order they were added.
     *
     * @return array[] Each with keys id, title, amdmodule and args.
     */
    public function get_panels(): array {
        return array_values($this->panels);
    }
}
