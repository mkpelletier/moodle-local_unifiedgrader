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
 * Comment library suggestions in the grader's rich text editors.
 *
 * Typing a backslash and a few words in any TinyMCE editor on the grading page
 * (overall feedback, marking guide remarks, quiz comments, a panel's editor)
 * opens a list of matching library comments at the cursor; choosing one puts it
 * in place of the backslash and the words.
 *
 * TinyMCE reads an editor's suggestion lists once, at the first keystroke, so the
 * list is registered as each editor is added, before it starts, and on editors
 * that already exist when this runs.
 *
 * @module     local_unifiedgrader/lib/library_trigger
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getTinyMCE} from 'editor_tiny/loader';
import {MIN_TYPEAHEAD, TYPEAHEAD_LIMIT, searchComments, truncate} from 'local_unifiedgrader/lib/library_search';

/** The character that opens the list. */
export const TRIGGER = '\\';

/** Name of the suggestion list in each editor's registry. */
const NAME = 'local_unifiedgrader_library';

/** @type {boolean} Whether the editor manager is already watched. */
let watching = false;

/** @type {?Function} Returns a promise of the library comments. */
let source = null;

/**
 * Plain text as editor HTML: escaped, line breaks kept.
 *
 * @param {string} text The comment's text.
 * @return {string}
 */
const toEditorHtml = (text) => text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');

/**
 * Give one editor the suggestion list, once.
 *
 * @param {object} editor A TinyMCE editor.
 */
const addTo = (editor) => {
    const registry = editor?.ui?.registry;
    if (!registry?.addAutocompleter || registry.getAll().popups?.[NAME]) {
        return;
    }
    registry.addAutocompleter(NAME, {
        trigger: TRIGGER,
        minChars: MIN_TYPEAHEAD,
        columns: 1,
        fetch: async(pattern) => {
            const comments = source ? await source() : [];
            return searchComments(comments || [], pattern, TYPEAHEAD_LIMIT).map((c) => ({
                type: 'autocompleteitem',
                value: c.content,
                text: truncate(c.content.replace(/\s+/g, ' '), 90),
            }));
        },
        onAction: (api, range, value) => {
            editor.selection.setRng(range);
            editor.insertContent(toEditorHtml(value));
            api.hide();
        },
    });
};

/**
 * Turn the suggestions on for every editor on the page, now and to come.
 *
 * @param {Function} getComments Returns a promise of the library comments.
 * @return {Promise<void>}
 */
export const enableLibraryTrigger = async(getComments) => {
    source = getComments;
    if (watching) {
        return;
    }
    watching = true;
    try {
        const tinymce = await getTinyMCE();
        tinymce.on('AddEditor', (e) => addTo(e.editor));
        (tinymce.get() || []).forEach(addTo);
    } catch (e) {
        // No TinyMCE on this site: the plain boxes keep their own suggestions.
        watching = false;
    }
};
