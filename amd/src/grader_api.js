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
 * Public browser API of the Unified Grader, for plugins that add a grader panel.
 *
 * Stable contract:
 *  - canInsertFeedback(): is the feedback editor available for the current student.
 *  - API_VERSION: goes up when something is added. 2 added heading and expect.
 *  - insertFeedback(text, {mode, heading, expect}): put plain text into the feedback editor, unsaved.
 *  - getCurrentStudent(): {cmid, userid, attemptid} of the student on screen.
 *
 * Nothing here saves. A teacher saves with the grader's own Save button.
 *
 * @module     local_unifiedgrader/grader_api
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {get_string as getString} from 'core/str';
import {getInstanceForElementId} from 'editor_tiny/editor';
import * as DirtyTracker from 'local_unifiedgrader/dirty_tracker';
import * as OfflineCache from 'local_unifiedgrader/offline_cache';

const FEEDBACK_INPUT = '[data-action="feedback-input"]';
const FEEDBACK_COLLAPSE = '[data-region="feedback-collapse"]';
const FEEDBACK_EDITOR_WRAPPER = '[data-region="feedback-editor-wrapper"]';
const EDIT_FEEDBACK_BTN = '[data-action="edit-feedback"]';

/** @type {number} The version of this API. */
export const API_VERSION = 2;

/** @type {object|null} The grader's reactive instance, set by registerGrader(). */
let reactive = null;

/**
 * Register the grader's reactive instance. Called once by the grader itself; plugins must not call it.
 *
 * @param {object} instance The grader's reactive instance.
 * @private
 */
export const registerGrader = (instance) => {
    reactive = instance;
};

/**
 * Find the feedback textarea of the grader on this page.
 *
 * @return {HTMLTextAreaElement|null}
 */
const getTextarea = () => document.querySelector('.local-unifiedgrader-container ' + FEEDBACK_INPUT);

/**
 * Get the student on screen.
 *
 * attemptid is the quiz attempt id when the activity is a quiz and its data has loaded, otherwise 0.
 *
 * @return {{cmid: number, userid: number, attemptid: number}}
 */
export const getCurrentStudent = () => {
    const state = reactive?.state;
    const userid = state?.currentUser?.id || 0;
    // The attempt only belongs to the student once that student's data has arrived.
    const loaded = userid && state?.submission?.userid === userid;
    return {
        cmid: state?.activity?.cmid || 0,
        userid: userid,
        attemptid: loaded ? (state.submission.attemptid || 0) : 0,
    };
};

/**
 * Whether the feedback editor exists for the current student and can be edited.
 *
 * @return {boolean}
 */
export const canInsertFeedback = () => {
    if (!reactive || !getCurrentStudent().userid) {
        return false;
    }
    const textarea = getTextarea();
    if (!textarea || textarea.disabled || textarea.readOnly) {
        return false;
    }
    const editor = getInstanceForElementId(textarea.id);
    if (editor && editor.mode && typeof editor.mode.get === 'function' && editor.mode.get() === 'readonly') {
        return false;
    }
    return true;
};

/**
 * Whether the student on screen is the one a plugin drew its panel for.
 *
 * @param {{cmid: number, userid: number, attemptid: number}} [expect] The student expected; none means any.
 * @return {boolean}
 */
const isExpected = (expect) => {
    if (!expect) {
        return true;
    }
    const current = getCurrentStudent();
    return ['cmid', 'userid', 'attemptid'].every((key) => expect[key] === undefined || Number(expect[key]) === current[key]);
};

/**
 * Whether an element is a heading line: a heading element, or a paragraph that is only bold text.
 *
 * @param {Element} element The element.
 * @return {boolean}
 */
const isHeading = (element) => /^H[1-6]$/.test(element.tagName) || (element.tagName === 'P'
    && element.children.length === 1 && element.firstElementChild.tagName === 'STRONG'
    && element.textContent.trim() === element.firstElementChild.textContent.trim());

/**
 * Add HTML to editor content under a heading: after what the heading already has, or with a new heading at the end.
 *
 * @param {string} existing The editor content.
 * @param {string} html The HTML to add.
 * @param {string} heading The heading, plain text on one line; empty for none.
 * @return {string}
 */
const addUnderHeading = (existing, html, heading) => {
    const base = isEmptyHtml(existing) ? '' : existing;
    if (heading === '') {
        return base + html;
    }
    // DOMParser builds an inert document: nothing loads and no handler runs.
    const body = new DOMParser().parseFromString(base, 'text/html').body;
    const match = Array.from(body.children).find((el) => isHeading(el) && el.textContent.trim() === heading);
    if (!match) {
        return base + textToHtml(heading).replace('<p>', '<p><strong>').replace('</p>', '</strong></p>') + html;
    }
    let last = match;
    while (last.nextElementSibling && !isHeading(last.nextElementSibling)) {
        last = last.nextElementSibling;
    }
    last.insertAdjacentHTML('afterend', html);
    return body.innerHTML;
};

/**
 * Turn plain text into escaped paragraphs. A blank line starts a new paragraph, a single line break stays a line break.
 *
 * @param {string} text Plain text.
 * @return {string} HTML.
 */
const textToHtml = (text) => {
    const escape = (s) => s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    return String(text)
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter((p) => p !== '')
        .map((p) => '<p>' + escape(p).replace(/\n/g, '<br>') + '</p>')
        .join('');
};

/**
 * Whether editor HTML has no visible text.
 *
 * @param {string} html Editor content.
 * @return {boolean}
 */
const isEmptyHtml = (html) => {
    if (!html) {
        return true;
    }
    // DOMParser builds an inert document: nothing loads and no handler runs.
    const tmp = new DOMParser().parseFromString(html, 'text/html').body;
    return tmp.textContent.trim() === '' && !tmp.querySelector('img, video, audio, iframe, object');
};

/**
 * Make the feedback editor visible and ready: expand its card and leave the saved-feedback view.
 */
const openFeedbackEditor = () => {
    const container = document.querySelector('.local-unifiedgrader-container');
    const wrapper = container?.querySelector(FEEDBACK_EDITOR_WRAPPER);
    if (wrapper && wrapper.classList.contains('d-none')) {
        // Feedback is already saved, so the grader shows it read-only. Its own Edit
        // button expands the card, fills the editor and starts editing.
        container.querySelector(EDIT_FEEDBACK_BTN)?.click();
        return;
    }
    const collapse = container?.querySelector(FEEDBACK_COLLAPSE);
    if (collapse && !collapse.classList.contains('show')) {
        collapse.classList.add('show');
        const header = collapse.parentElement?.querySelector('[data-bs-toggle="collapse"]');
        header?.classList.remove('collapsed');
        header?.setAttribute('aria-expanded', 'true');
    }
};

/**
 * Put plain text into the current student's feedback editor.
 *
 * The text is escaped, and blank lines become paragraphs. The form is marked as having
 * unsaved feedback, exactly as if the teacher had typed it; nothing is saved. In 'replace'
 * mode the teacher is asked first when the editor already holds text.
 *
 * @param {string} text Plain text to insert.
 * @param {object} [options] Options.
 * @param {string} [options.mode] 'append' (default) or 'replace'.
 * @param {string} [options.heading] Plain text heading to put the text under. It is added once; later text with the same
 *     heading goes below what it already holds.
 * @param {object} [options.expect] The student the text is for, as getCurrentStudent() gives it. Nothing is inserted when
 *     another student is on screen.
 * @return {Promise<boolean>} True when the text was inserted; false when it could not be or the teacher declined.
 */
export const insertFeedback = async(text, options = {mode: 'append'}) => {
    const mode = options?.mode === 'replace' ? 'replace' : 'append';
    const html = textToHtml(text ?? '');
    const heading = String(options?.heading ?? '').replace(/\s+/g, ' ').trim();
    if (html === '' || !canInsertFeedback() || !isExpected(options?.expect)) {
        return false;
    }

    openFeedbackEditor();
    // The Edit button above changes the editor's content, so look it up afterwards.
    const textarea = getTextarea();
    if (!textarea) {
        return false;
    }
    const editor = getInstanceForElementId(textarea.id);
    const current = editor ? editor.getContent() : textarea.value;

    if (mode === 'replace' && !isEmptyHtml(current)) {
        try {
            const [title, question, label] = await Promise.all([
                getString('extpanel_replace_title', 'local_unifiedgrader'),
                getString('extpanel_replace_confirm', 'local_unifiedgrader'),
                getString('extpanel_replace_button', 'local_unifiedgrader'),
            ]);
            await Notification.saveCancelPromise(title, question, label);
        } catch (e) {
            // The teacher chose Cancel.
            return false;
        }
        // The student may have changed while the question was open.
        if (!canInsertFeedback() || !isExpected(options?.expect)) {
            return false;
        }
    }

    // Read again: the teacher may have typed while the question was open.
    const currentNow = editor ? editor.getContent() : textarea.value;
    const existing = mode === 'append' ? currentNow : '';
    const newContent = addUnderHeading(existing, html, heading);
    if (editor) {
        editor.setContent(newContent);
        // Fire the editor's own change event so the grader's listener marks the form dirty and caches the value.
        if (typeof editor.dispatch === 'function') {
            editor.dispatch('change');
        } else if (typeof editor.fire === 'function') {
            editor.fire('change');
        }
    } else {
        textarea.value = newContent;
        textarea.dispatchEvent(new Event('input', {bubbles: true}));
    }

    // The grader's listener may not be attached yet (it starts a moment after the editor).
    // Mark the feedback dirty and keep an offline copy, as typing does.
    DirtyTracker.markDirty('feedback');
    const student = getCurrentStudent();
    if (student.cmid && student.userid) {
        OfflineCache.save(student.cmid, student.userid, 'feedback', {html: newContent});
    }
    return true;
};
