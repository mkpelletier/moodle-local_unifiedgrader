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
 *  - API_VERSION: goes up when something is added. 2 added heading and expect. 3 added
 *    the layout, panel modes, showInPreview and the criteria functions below. 4 added
 *    getCriterionValues, the criterionchanged event, fillCriterion's edited option and the bar under a
 *    panel in 'fill' mode. 5 added createRichTextEditor's feedback option, canRecordFeedback and recordFeedback.
 *    6 added getPenalties, applyPenalty and the penaltieschanged event.
 *  - insertFeedback(text, {mode, heading, expect}): put plain text into the feedback editor, unsaved.
 *  - getCurrentStudent(): {cmid, userid, attemptid, attemptnumber} of the student on screen (attemptnumber: version 3).
 *  - getLayout(), setLayout(layout), onLayoutChange(callback): 'both', 'preview' or 'grade'.
 *  - setPanelMode(panelid, mode), getPanelMode(panelid): 'normal', 'side' or 'fill'.
 *  - showInPreview(target, options), clearPreviewMark(): go to a passage of the submission.
 *  - getCriteria(), fillCriterion(criterionid, values, options): the rubric or marking guide, filled unsaved.
 *  - getCriterionValues(criterionid): one criterion as it stands, saved or not (version 4).
 *  - getFeedback(), setFeedback(html, {expect}): the overall feedback, read and written as the teacher's
 *    own edit, unsaved (version 4).
 *  - createRichTextEditor(textarea): a rich text editor, set up as the grader's are, for a panel's own
 *    field (version 4); for the overall feedback, with its files (version 5).
 *  - canRecordFeedback(), recordFeedback({script, expect}): open the site's audio recorder for the overall
 *    feedback, with the words to read beside it (version 5).
 *  - getPenalties(): the penalties of the student on screen (version 6).
 *  - applyPenalty({category, percentage, label, expect}): give the student a penalty, saved at once (version 6).
 *  - hasUnreviewedSuggestions(): whether a criterion filled with a note is still unchanged and unsaved.
 *    Before moving to another student or attempt, the grader asks the teacher while one is.
 *
 * Nothing here saves, but for applyPenalty(). A teacher saves with the grader's own Save button, and the
 * grader's own rules for saving (when focus leaves the marking guide, or before
 * moving to another student) apply to what a plugin filled as to what was typed,
 * except that moving on with unreviewed suggestions asks first.
 *
 * @module     local_unifiedgrader/grader_api
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {get_string as getString} from 'core/str';
import {getInstanceForElementId, setupForTarget} from 'editor_tiny/editor';
import * as DirtyTracker from 'local_unifiedgrader/dirty_tracker';
import * as OfflineCache from 'local_unifiedgrader/offline_cache';

const FEEDBACK_INPUT = '[data-action="feedback-input"]';
const FEEDBACK_COLLAPSE = '[data-region="feedback-collapse"]';
const FEEDBACK_EDITOR_WRAPPER = '[data-region="feedback-editor-wrapper"]';
const EDIT_FEEDBACK_BTN = '[data-action="edit-feedback"]';

/** @type {number} The version of this API. */
export const API_VERSION = 6;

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

/** @type {Object<string, object|null>} Parts of the grader that serve this API, set by registerComponent(). */
const components = {};

/**
 * Register a part of the grader that serves this API. Called by the grader itself; plugins must not call it.
 *
 * @param {string} name 'layout', 'panels', 'preview' or 'marking'.
 * @param {object|null} instance The part.
 * @private
 */
export const registerComponent = (name, instance) => {
    components[name] = instance;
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
 * attemptnumber (API version 3) is the submission's attempt number, from 0, once its data has loaded;
 * -1 until then. For an assignment it changes when the teacher picks another attempt.
 *
 * @return {{cmid: number, userid: number, attemptid: number, attemptnumber: number}}
 */
export const getCurrentStudent = () => {
    const state = reactive?.state;
    const userid = state?.currentUser?.id || 0;
    // The attempt only belongs to the student once that student's data has arrived.
    const loaded = userid && state?.submission?.userid === userid;
    const attemptnumber = loaded ? Number(state.submission.attemptnumber) : NaN;
    return {
        cmid: state?.activity?.cmid || 0,
        userid: userid,
        attemptid: loaded ? (state.submission.attemptid || 0) : 0,
        attemptnumber: Number.isInteger(attemptnumber) ? attemptnumber : -1,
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
 * @param {{cmid: number, userid: number, attemptid: number, attemptnumber: number}} [expect] The student expected;
 *     none means any. A key left out is not checked.
 * @return {boolean}
 */
const isExpected = (expect) => {
    if (!expect) {
        return true;
    }
    const current = getCurrentStudent();
    return ['cmid', 'userid', 'attemptid', 'attemptnumber']
        .every((key) => expect[key] === undefined || Number(expect[key]) === current[key]);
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
export const textToHtml = (text) => {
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
 * Editor HTML as plain text: paragraphs become blank lines and line breaks new lines, as textToHtml() reads them.
 *
 * @param {string} html Editor content.
 * @return {string}
 */
export const htmlToText = (html) => {
    // DOMParser builds an inert document: nothing loads and no handler runs.
    const body = new DOMParser().parseFromString(String(html ?? ''), 'text/html').body;
    body.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    body.querySelectorAll('p, div, li, blockquote, h1, h2, h3, h4, h5, h6, pre').forEach((block) => block.append('\n\n'));
    return body.textContent.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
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

/**
 * The layout on screen.
 *
 * @return {string} 'both' (submission and marking side by side), 'preview' (submission only) or 'grade' (marking only).
 */
export const getLayout = () => components.layout?.get() || 'both';

/**
 * Switch the layout, as the teacher's layout buttons do.
 *
 * @param {string} layout 'both', 'preview' or 'grade'.
 */
export const setLayout = (layout) => {
    if (['both', 'preview', 'grade'].includes(layout)) {
        components.layout?.set(layout);
    }
};

/**
 * Be told when the layout changes.
 *
 * @param {function(string, string)} callback Called with the new layout and the one before.
 * @return {function()} Call it to stop being told.
 */
export const onLayoutChange = (callback) => {
    const container = document.querySelector('.local-unifiedgrader-container');
    if (!container) {
        return () => undefined;
    }
    const listener = (e) => callback(e.detail.layout, e.detail.previous);
    container.addEventListener('local_unifiedgrader:layoutchanged', listener);
    return () => container.removeEventListener('local_unifiedgrader:layoutchanged', listener);
};

/**
 * Ask for a panel to be shown beside the marking side or in its place.
 *
 * 'side' puts the panel in a column left of the marking side while the grading-only layout is on; in
 * other layouts it stays in its place. 'fill' gives the panel the whole marking side in any layout
 * that shows it. Only one panel can do either; asking puts any other back to 'normal'. The panel's
 * section gets a local_unifiedgrader:panelmodechanged event, detail {mode, effective}, when it moves.
 * From version 4, under a panel in 'fill' mode the grader shows its own bar: the grade as it stands,
 * whether it is saved, and its Save button, so that the teacher can save without leaving the panel.
 *
 * @param {string} panelid The id the panel was added with.
 * @param {string} mode 'normal', 'side' or 'fill'.
 * @return {{mode: string, effective: string}|null} The mode, and where it is shown now; null when unknown.
 */
export const setPanelMode = (panelid, mode) => components.panels?.setMode(panelid, mode) ?? null;

/**
 * Where a panel asked to be, and where it is shown now.
 *
 * @param {string} panelid The id the panel was added with.
 * @return {{mode: string, effective: string}|null}
 */
export const getPanelMode = (panelid) => components.panels?.getMode(panelid) ?? null;

/**
 * Go to a passage of the student's submission and mark it.
 *
 * Opens the file (or, with neither fileid nor filename, the online text) and looks for the words,
 * starting on the page given. When the words are not found but the page is, the page is shown and
 * outlined. With the grading-only layout on, the layout switches to show the submission, unless
 * options.reveal is false. The marked place takes focus unless options.focus is false.
 *
 * @param {object} target What to show.
 * @param {number} [target.fileid] The submission file's id.
 * @param {string} [target.filename] The file's name, when its id is not known.
 * @param {number} [target.page] Page, from 1.
 * @param {string} [target.text] The words, as quoted; spacing, case, quote marks and dashes are ignored.
 * @param {number} [target.occurrence] Which occurrence on that page, from 1.
 * @param {object} [options] Options.
 * @param {object} [options.expect] The student it is for, as getCurrentStudent() gives it.
 * @param {boolean} [options.reveal] Show the submission when the grading-only layout hides it (default true).
 * @param {boolean} [options.focus] Move focus to the marked place (default true).
 * @return {Promise<{found: (string|boolean), page: number, partial: boolean}>} found is 'text', 'page' or false;
 *     partial is true when only the opening words were found.
 */
export const showInPreview = async(target, options = {}) => {
    const none = {found: false, page: 0, partial: false};
    if (!components.preview || !target || !isExpected(options?.expect)) {
        return none;
    }
    if (getLayout() === 'grade') {
        if (options?.reveal === false) {
            return none;
        }
        setLayout('both');
    }
    const result = await components.preview.apiShowInPreview(target);
    // The student may have changed while the file loaded.
    if (!isExpected(options?.expect)) {
        components.preview.apiClearMark();
        return none;
    }
    if (result.element && options?.focus !== false) {
        if (!result.element.hasAttribute('tabindex')) {
            result.element.setAttribute('tabindex', '-1');
        }
        result.element.focus({preventScroll: true});
    }
    return {found: result.found, page: result.page, partial: result.partial};
};

/**
 * Remove the mark showInPreview() made.
 */
export const clearPreviewMark = () => {
    components.preview?.apiClearMark();
};

/**
 * The rubric or marking guide on screen.
 *
 * For a quiz, the criteria are the manually marked questions.
 *
 * @return {{method: string, criteria: Array<{id: number, name: string, maxscore: ?number, ranged: boolean,
 *     levels: Array<{id: number, score: number, definition: string}>}>}|null} null when there is none.
 */
export const getCriteria = () => components.marking?.apiGetCriteria() ?? null;

/**
 * Fill one criterion of the rubric or marking guide, as the teacher typing or clicking would, without saving.
 *
 * For a marking guide or quiz question give score and/or remark, as plain text: a rich text comment editor
 * gets it as escaped paragraphs. The values returned for undo may carry remarkhtml instead, the editor's HTML,
 * which goes back in unchanged. For a rubric give levelid (null to clear), and score for a ranged criterion. The field is
 * marked unsaved, like typing. With options.note, a badge with that text is shown on the criterion
 * until the teacher changes it, which also fires local_unifiedgrader:criterionedited, detail {criterionid},
 * on the grader's container. To undo, fill again with the values returned.
 *
 * @param {number} criterionid Criterion id, from getCriteria().
 * @param {object} values {score, remark} or {levelid, score}.
 * @param {object} [options] Options.
 * @param {object} [options.expect] The student it is for; nothing is filled when another is on screen.
 * @param {string} [options.note] Plain text for the badge, such as "Suggested, not saved".
 * @param {boolean} [options.edited] Version 4: the teacher typed or chose this in the plugin's own panel, so it is
 *     their edit, not a suggestion: no badge is shown, and a badge already there goes (firing criterionedited), as if
 *     they had changed the grader's field. options.note is then ignored.
 * @return {Promise<object|null>} The values before, in the same shape; null when nothing was filled.
 */
export const fillCriterion = async(criterionid, values, options = {}) => {
    if (!components.marking || !values || !isExpected(options?.expect) || !getCurrentStudent().userid) {
        return null;
    }
    const edited = Boolean(options?.edited);
    const note = options?.note && !edited ? String(options.note).replace(/\s+/g, ' ').trim() : null;
    return components.marking.apiFillCriterion(criterionid, values, note, edited) ?? null;
};

/**
 * The values of one criterion of the rubric, marking guide or quiz question as they stand now, saved or not
 * (version 4).
 *
 * Whenever a criterion changes, whoever changed it (the teacher in the grader, fillCriterion() or a save), the
 * grader's container gets a local_unifiedgrader:criterionchanged event, detail {criterionid}, so that a plugin
 * showing the values can keep them up to date.
 *
 * @param {number} criterionid Criterion id, from getCriteria().
 * @return {object|null} {levelid, score} for a rubric (levelid null when no level is chosen); {score, remark} for a
 *     marking guide or quiz question, remark as plain text, plus remarkhtml, the editor's HTML, when the comment is
 *     a rich text editor; null when there is no such criterion on screen.
 */
export const getCriterionValues = (criterionid) => components.marking?.apiGetCriterionValues(criterionid) ?? null;

/**
 * The overall feedback as it stands, saved or not (version 4).
 *
 * Whenever it changes, whoever changed it, the grader's container gets a local_unifiedgrader:feedbackchanged event.
 *
 * @return {{html: string}|null} Null when there is no feedback editor for this activity.
 */
export const getFeedback = () => components.marking?.apiGetFeedback() ?? null;

/**
 * Put HTML in the overall feedback in place of what it holds, as the teacher typing would: the teacher's own edit,
 * unsaved (version 4). For what the teacher writes in a panel's own field; insertFeedback() is for adding text.
 *
 * @param {string} html The feedback, as a rich text editor gives it.
 * @param {object} [options] Options.
 * @param {object} [options.expect] The student it is for; nothing is put in when another is on screen.
 * @return {boolean} Whether it was put in.
 */
export const setFeedback = (html, options = {}) => {
    if (!components.marking || !isExpected(options?.expect) || !getCurrentStudent().userid || !canInsertFeedback()) {
        return false;
    }
    return components.marking.apiSetFeedback(String(html ?? ''));
};

/**
 * Make a textarea in a panel a rich text editor, set up as the grader's own are but with no files: what it holds is
 * meant to be copied into the grader's editors (version 4). The panel removes the editor (editor.remove()) before it
 * takes the textarea out of the page.
 *
 * With options.feedback (version 5) the field is the panel's copy of the overall feedback, written back with
 * setFeedback(). It can then hold files, which go where the overall feedback keeps its own, so the recorder and the
 * image button work in it.
 *
 * @param {HTMLTextAreaElement} textarea The textarea, in the page, with an id.
 * @param {object} [options] Options.
 * @param {boolean} [options.feedback] Whether the field is for the overall feedback.
 * @return {Promise<object|null>} The editor, or null when the site's editor is not TinyMCE: the textarea stays plain.
 */
export const createRichTextEditor = async(textarea, options = {}) => {
    const data = document.querySelector('.local-unifiedgrader-container')?.dataset;
    const config = (options?.feedback && data?.panelfeedbackeditor) || data?.paneleditor;
    if (!textarea?.id || !textarea.isConnected || !config) {
        return null;
    }
    try {
        return await setupForTarget(textarea, JSON.parse(config));
    } catch (e) {
        return null;
    }
};

/**
 * The penalties of the student on screen (version 6).
 *
 * Whenever they change, whoever changed them, the grader's container gets a local_unifiedgrader:penaltieschanged event.
 *
 * @return {Array<{id: number, category: string, label: string, percentage: number}>} category is 'late', 'wordcount' or
 *     'other'; percentage is of the maximum mark.
 */
export const getPenalties = () => [...(reactive?.state?.penalties?.values() ?? [])].map(
    ({id, category, label, percentage}) => ({id, category, label, percentage})
);

/**
 * Give the student on screen a penalty, as the Penalties button does (version 6). Unlike the rest of this API it saves,
 * at once, so call it only when the teacher clicks a button that says so.
 *
 * A word count penalty takes the place of the one there is, and goes to the whole team while marking applies to the team.
 *
 * @param {object} options Options.
 * @param {string} options.category 'wordcount' or 'other'.
 * @param {number} options.percentage A whole number from 1 to 100, of the maximum mark.
 * @param {string} [options.label] What an 'other' penalty is for, at most 15 characters.
 * @param {object} [options.expect] The student it is for; nothing is saved when another is on screen.
 * @return {Promise<boolean>} Whether it was saved.
 */
export const applyPenalty = async({category, percentage, label = '', expect} = {}) => {
    const {cmid, userid} = getCurrentStudent();
    const isValid = ['wordcount', 'other'].includes(category) && Number.isInteger(percentage)
        && percentage >= 1 && percentage <= 100;
    if (!isValid || !userid || !isExpected(expect) || reactive.state.activity?.usescale) {
        return false;
    }
    const outcome = {saved: false};
    await reactive.dispatch('savePenalty', cmid, userid, category, label, percentage, outcome);
    return outcome.saved;
};

/** @type {string[]} The audio buttons of the recorders an editor may have, the preferred one first. */
const AUDIO_BUTTONS = ['tiny_satsrecorder_audio', 'tiny_recordrtc_audio'];

/** @type {number} How long to wait for the recorder to open, in milliseconds. */
const RECORDER_WAIT = 10000;

/** @type {number} How long after the recorder closes its recording may still arrive in the editor, in milliseconds. */
const RECORDING_WAIT = 5000;

/**
 * The feedback editor's button for recording audio. A recorder adds it only when the site, the browser and the
 * teacher's capabilities allow recording.
 *
 * @return {object|null} The editor and the button, or null when audio cannot be recorded.
 */
const findRecorder = () => {
    const editor = getInstanceForElementId(getTextarea()?.id);
    const buttons = editor?.ui?.registry?.getAll?.().buttons ?? {};
    const name = AUDIO_BUTTONS.find((key) => typeof buttons[key]?.onAction === 'function');
    return name ? {editor, button: buttons[name]} : null;
};

/**
 * Whether the teacher can record audio into the overall feedback of the student on screen (version 5).
 *
 * @return {boolean}
 */
export const canRecordFeedback = () => canInsertFeedback() && findRecorder() !== null;

/**
 * Wait for something to be true of the page.
 *
 * @param {function(): *} check Returns a truthy value once it is.
 * @param {number} [limit] How long to wait, in milliseconds; none to wait as long as it takes.
 * @return {Promise<*>} What check returned, or null when the time ran out.
 */
const waitFor = (check, limit = 0) => new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
        const value = check();
        if (value || (limit && Date.now() - started > limit)) {
            clearInterval(timer);
            resolve(value || null);
        }
    }, 100);
});

/**
 * Show the words to read above the recorder's buttons.
 *
 * @param {HTMLElement} modal The recorder's dialogue.
 * @param {string} script The words, plain text.
 */
const showScript = async(modal, script) => {
    const body = modal.querySelector('.modal-body');
    if (!body || script === '') {
        return;
    }
    const box = document.createElement('div');
    box.className = 'local-unifiedgrader-recorder-script';
    // It scrolls when it is long, so the keyboard must reach it.
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.textContent = script;
    body.prepend(box);
    box.setAttribute('aria-label', await getString('recorder_script', 'local_unifiedgrader'));
};

/**
 * Open the site's audio recorder for the overall feedback (version 5). The teacher records and attaches the recording
 * in the recorder itself; it goes at the end of the overall feedback, unsaved.
 *
 * @param {object} [options] Options.
 * @param {string} [options.script] Words for the teacher to read, plain text, shown in the recorder. They are not kept.
 * @param {object} [options.expect] The student it is for; the recorder does not open when another is on screen.
 * @return {Promise<boolean>} Whether the recorder opened.
 */
export const recordFeedback = async(options = {}) => {
    if (!isExpected(options?.expect) || !canRecordFeedback()) {
        return false;
    }
    openFeedbackEditor();
    const {editor, button} = findRecorder();
    const find = () => [...document.querySelectorAll('.modal.show')]
        .find((modal) => modal.querySelector('[data-action="startstop"]'));

    // The recorder inserts at the cursor, which may be in the middle of a sentence: put the recording on its own line at
    // the end instead.
    const place = (event) => {
        if (/^\s*<audio\b/i.test(event.content ?? '')) {
            editor.selection.select(editor.getBody(), true);
            editor.selection.collapse(false);
            event.content = `<p>${event.content}</p>`;
        }
    };
    editor.on('BeforeSetContent', place);
    button.onAction();
    const modal = await waitFor(find, RECORDER_WAIT);
    if (!modal) {
        editor.off('BeforeSetContent', place);
        return false;
    }
    showScript(modal, String(options?.script ?? '').trim());
    waitFor(() => !modal.isConnected || !modal.classList.contains('show')).then(() => {
        setTimeout(() => editor.off('BeforeSetContent', place), RECORDING_WAIT);
        return true;
    }).catch(() => undefined);
    return true;
};

/** @type {string} Selector of a criterion filled by fillCriterion() that the teacher has not changed or saved. */
const SUGGESTED_ROW = '.local-unifiedgrader-container .local-unifiedgrader-api-filled';

/**
 * Whether a criterion filled by fillCriterion() with a note is still unchanged and unsaved.
 *
 * @return {boolean}
 */
export const hasUnreviewedSuggestions = () => document.querySelector(SUGGESTED_ROW) !== null;

/**
 * Before the grader leaves this student or attempt, ask the teacher when filled suggestions are unreviewed.
 * Called by the grader itself; plugins must not call it.
 *
 * @return {Promise<boolean>} True to go on (the grader then saves as usual), false to stay.
 * @private
 */
export const confirmLeavingSuggestions = async() => {
    if (!hasUnreviewedSuggestions()) {
        return true;
    }
    try {
        const [title, question, label] = await Promise.all([
            getString('suggestions_leave_title', 'local_unifiedgrader'),
            getString('suggestions_leave_confirm', 'local_unifiedgrader'),
            getString('suggestions_leave_button', 'local_unifiedgrader'),
        ]);
        await Notification.saveCancelPromise(title, question, label);
        return true;
    } catch (e) {
        // The teacher chose to stay: take them to the first suggestion.
        const row = document.querySelector(SUGGESTED_ROW);
        row?.scrollIntoView({behavior: 'smooth', block: 'center'});
        row?.querySelector('input:not([disabled]), textarea, button')?.focus({preventScroll: true});
        return false;
    }
};
