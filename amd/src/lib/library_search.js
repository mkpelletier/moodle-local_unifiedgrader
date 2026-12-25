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
 * Comment library search, shared by every place that looks comments up.
 *
 * A query matches a comment when every word of the query appears in it, in any
 * order, ignoring case and accents: "thesis weak" finds "Your thesis is weak".
 *
 * @module     local_unifiedgrader/lib/library_search
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Fewest characters typed before a type-ahead list opens. */
export const MIN_TYPEAHEAD = 2;

/** Most suggestions a type-ahead list shows. */
export const TYPEAHEAD_LIMIT = 6;

/**
 * Fold text for comparison: lower case, accents removed.
 *
 * @param {string} text The text.
 * @return {string}
 */
const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Fold text and keep, for every folded character, the index of the character
 * it came from, so a match in the folded text maps back onto the original.
 *
 * @param {string} text The original text.
 * @return {{folded: string, origin: number[]}}
 */
const foldWithMap = (text) => {
    let folded = '';
    const origin = [];
    for (let i = 0; i < text.length; i++) {
        const part = fold(text[i]);
        for (let j = 0; j < part.length; j++) {
            folded += part[j];
            origin.push(i);
        }
    }
    return {folded, origin};
};

/**
 * Split a query into its folded words.
 *
 * @param {string} query What was typed.
 * @return {string[]}
 */
export const queryWords = (query) => fold(query || '').split(/\s+/).filter(Boolean);

/**
 * Whether a comment holds every word.
 *
 * @param {string} content The comment's text.
 * @param {string[]} words Folded query words.
 * @return {boolean}
 */
export const matchesWords = (content, words) => {
    const folded = fold(content || '');
    return words.every((w) => folded.includes(w));
};

/**
 * The comments that match a query, in library order.
 *
 * @param {Array<{content: string}>} comments The library comments.
 * @param {string} query What was typed.
 * @param {number} [limit] Most results; all when left out.
 * @return {Array<{content: string}>}
 */
export const searchComments = (comments, query, limit = 0) => {
    const words = queryWords(query);
    if (!words.length) {
        return limit ? comments.slice(0, limit) : comments.slice();
    }
    const found = [];
    for (const comment of comments) {
        if (matchesWords(comment.content, words)) {
            found.push(comment);
            if (limit && found.length >= limit) {
                break;
            }
        }
    }
    return found;
};

/**
 * Fill an element with text, the query's words in bold.
 *
 * Builds text nodes and <strong> elements only, so comment text is never parsed
 * as HTML.
 *
 * @param {HTMLElement} el The element to fill; its content is replaced.
 * @param {string} text The text to show.
 * @param {string} query What was typed.
 */
export const renderHighlighted = (el, text, query) => {
    el.textContent = '';
    const words = queryWords(query);
    if (!words.length) {
        el.textContent = text;
        return;
    }
    const {folded, origin} = foldWithMap(text);
    // Mark every original character covered by a match of any word.
    const marked = new Array(text.length).fill(false);
    words.forEach((w) => {
        let from = folded.indexOf(w);
        while (from !== -1) {
            for (let k = from; k < from + w.length; k++) {
                marked[origin[k]] = true;
            }
            from = folded.indexOf(w, from + w.length);
        }
    });
    let i = 0;
    while (i < text.length) {
        const bold = marked[i];
        let j = i;
        while (j < text.length && marked[j] === bold) {
            j++;
        }
        const run = text.substring(i, j);
        if (bold) {
            const strong = document.createElement('strong');
            strong.textContent = run;
            el.appendChild(strong);
        } else {
            el.appendChild(document.createTextNode(run));
        }
        i = j;
    }
};

/**
 * Shorten a comment for a list, with an ellipsis.
 *
 * @param {string} text The comment's text.
 * @param {number} max Most characters kept.
 * @return {string}
 */
export const truncate = (text, max) => (text.length > max ? text.substring(0, max) + '...' : text);

/**
 * The line of a plain text box being typed: from the last line break before
 * the cursor up to the cursor. Type-ahead looks up only this, so a box that
 * already holds comments still gets suggestions for the next one.
 *
 * @param {HTMLTextAreaElement|HTMLInputElement} field The text box.
 * @return {{start: number, end: number, text: string}}
 */
export const currentLine = (field) => {
    const end = field.selectionEnd ?? field.value.length;
    const start = field.value.lastIndexOf('\n', end - 1) + 1;
    return {start, end, text: field.value.substring(start, end)};
};

/**
 * Put a comment in place of the line being typed, cursor after it, and tell
 * listeners the box changed.
 *
 * @param {HTMLTextAreaElement|HTMLInputElement} field The text box.
 * @param {string} content The comment's text.
 */
export const replaceCurrentLine = (field, content) => {
    const {start, end} = currentLine(field);
    field.value = field.value.substring(0, start) + content + field.value.substring(end);
    field.selectionStart = field.selectionEnd = start + content.length;
    field.dispatchEvent(new Event('input', {bubbles: true}));
};
