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
 * Find a quoted passage in text that may be laid out differently: case, spacing,
 * line breaks, curly quotes and dash styles are ignored. Used by grader_api's
 * showInPreview() to mark a passage on a PDF page or in online text.
 *
 * @module     local_unifiedgrader/lib/text_locate
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @type {string} Class of the marks this module adds. */
export const MARK_CLASS = 'local-unifiedgrader-api-mark';

/** @type {number} Characters (spacing ignored) of a long quote tried on its own when the whole is not found. */
const PREFIX_LENGTH = 40;

/**
 * Fold one character: lower case, straight quotes, plain hyphen; null for spacing and soft hyphens.
 *
 * @param {string} ch One character.
 * @return {string|null}
 */
const fold = (ch) => {
    if (/\s/.test(ch) || ch === '­') {
        return null;
    }
    if (/[‘’‚‛′]/.test(ch)) {
        return "'";
    }
    if (/[“”„‟″]/.test(ch)) {
        return '"';
    }
    if (/[‐-―−]/.test(ch)) {
        return '-';
    }
    return ch.toLowerCase();
};

/**
 * Fold a string, keeping where each folded character came from.
 *
 * @param {string} text Text.
 * @return {{text: string, map: number[]}}
 */
export const normalise = (text) => {
    let out = '';
    const map = [];
    const source = String(text ?? '');
    for (let i = 0; i < source.length; i++) {
        const ch = fold(source[i]);
        if (ch !== null) {
            out += ch;
            map.push(i);
        }
    }
    return {text: out, map};
};

/**
 * Find the nth occurrence of a passage.
 *
 * When a long passage is not found whole (it runs over a page, say), its opening words are tried.
 *
 * @param {string} haystack Text to search.
 * @param {string} needle Passage.
 * @param {number} [occurrence] Which occurrence, from 1; one past the last gives the last.
 * @return {{start: number, end: number, partial: boolean}|null} Offsets in haystack, end exclusive.
 */
export const findRange = (haystack, needle, occurrence = 1) => {
    const hay = normalise(haystack);
    const want = normalise(needle).text;
    if (want === '' || hay.text === '') {
        return null;
    }
    const attempt = (query, partial) => {
        let pos = -1;
        let found = -1;
        for (let n = 0; n < Math.max(1, occurrence); n++) {
            pos = hay.text.indexOf(query, pos + 1);
            if (pos === -1) {
                break;
            }
            found = pos;
        }
        if (found === -1) {
            return null;
        }
        return {
            start: hay.map[found],
            end: hay.map[found + query.length - 1] + 1,
            partial,
        };
    };
    return attempt(want, false)
        || (want.length > PREFIX_LENGTH * 1.5 ? attempt(want.slice(0, PREFIX_LENGTH), true) : null);
};

/**
 * Mark a passage inside an element by wrapping its text in <mark> elements.
 *
 * @param {Element} root Element to search.
 * @param {string} needle Passage.
 * @param {number} [occurrence] Which occurrence, from 1.
 * @return {{first: HTMLElement, partial: boolean}|null} The first mark, or null when not found.
 */
export const markInElement = (root, needle, occurrence = 1) => {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = '';
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest('script, style')) {
            continue;
        }
        nodes.push({node, start: text.length});
        text += node.nodeValue;
    }
    const range = findRange(text, needle, occurrence);
    if (!range) {
        return null;
    }
    let first = null;
    nodes.forEach(({node, start}) => {
        const end = start + node.nodeValue.length;
        if (end <= range.start || start >= range.end) {
            return;
        }
        let target = node;
        const from = Math.max(range.start - start, 0);
        const to = Math.min(range.end - start, node.nodeValue.length);
        if (to < target.nodeValue.length) {
            target.splitText(to);
        }
        if (from > 0) {
            target = target.splitText(from);
        }
        if (target.nodeValue.trim() === '') {
            return;
        }
        const mark = doc.createElement('mark');
        mark.className = MARK_CLASS;
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
        first = first || mark;
    });
    return first ? {first, partial: range.partial} : null;
};

/**
 * Mark a passage across a PDF text layer, whose spans are positioned on their own.
 *
 * @param {Element} layer The page's text layer.
 * @param {string} needle Passage.
 * @param {number} [occurrence] Which occurrence, from 1.
 * @return {{first: HTMLElement, partial: boolean}|null} The first span marked, or null when not found.
 */
export const markInTextLayer = (layer, needle, occurrence = 1) => {
    const spans = Array.from(layer.querySelectorAll('span')).filter((span) => !span.querySelector('span'));
    let text = '';
    const ranges = spans.map((span) => {
        const start = text.length;
        text += span.textContent;
        return {span, start, end: text.length};
    });
    const range = findRange(text, needle, occurrence);
    if (!range) {
        return null;
    }
    let first = null;
    ranges.forEach(({span, start, end}) => {
        if (end > range.start && start < range.end) {
            span.classList.add(MARK_CLASS);
            first = first || span;
        }
    });
    return first ? {first, partial: range.partial} : null;
};

/**
 * Remove the marks this module added inside an element.
 *
 * @param {Element|Document} root Where to look.
 */
export const clearMarks = (root) => {
    root.querySelectorAll('.' + MARK_CLASS).forEach((el) => {
        if (el.tagName === 'MARK') {
            const parent = el.parentNode;
            while (el.firstChild) {
                parent.insertBefore(el.firstChild, el);
            }
            parent.removeChild(el);
            parent.normalize();
        } else {
            el.classList.remove(MARK_CLASS);
        }
    });
};
