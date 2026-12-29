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
 * Marking panel component - handles grading, feedback, comments, and notes.
 *
 * @module     local_unifiedgrader/components/marking_panel
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BaseComponent} from 'core/reactive';
import Templates from 'core/templates';
import Notification from 'core/notification';
import ModalEvents from 'core/modal_events';
import ModalSaveCancel from 'core/modal_save_cancel';
import Pending from 'core/pending';
import UserDate from 'core/user_date';
import {get_string as getString, get_strings as getStrings} from 'core/str';
import {getInstanceForElementId, setupForTarget} from 'editor_tiny/editor';
import CommentLibraryPopout from 'local_unifiedgrader/components/comment_library_popout';
import {enableLibraryTrigger} from 'local_unifiedgrader/lib/library_trigger';
import PenaltyPopout from 'local_unifiedgrader/components/penalty_popout';
import * as DirtyTracker from 'local_unifiedgrader/dirty_tracker';
import * as OfflineCache from 'local_unifiedgrader/offline_cache';
import {confirmLeavingSuggestions, createRichTextEditor, htmlToText, textToHtml} from 'local_unifiedgrader/grader_api';
import {
    MIN_TYPEAHEAD, TYPEAHEAD_LIMIT, currentLine, renderHighlighted, replaceCurrentLine, searchComments, truncate,
} from 'local_unifiedgrader/lib/library_search';

export default class extends BaseComponent {

    /**
     * Component creation hook.
     */
    create() {
        this.name = 'marking_panel';
        this.selectors = {
            GRADE_SECTION: '[data-region="grade-section"]',
            GRADE_INPUT: '[data-action="grade-input"]',
            GRADE_ERROR: '[data-region="grade-error"]',
            GRADE_OVERRIDE_INDICATOR: '[data-region="grade-override-indicator"]',
            GRADE_RUBRIC_VALUE: '[data-region="grade-rubric-value"]',
            QUIZ_ATTEMPT_GRADES: '[data-region="quiz-attempt-grades"]',
            QUIZ_ATTEMPT_THIS: '[data-region="quiz-attempt-this"]',
            QUIZ_ATTEMPT_COUNTED: '[data-region="quiz-attempt-counted"]',
            GRADE_RESET_RUBRIC_BTN: '[data-action="grade-reset-rubric"]',
            MAX_GRADE: '[data-region="max-grade"]',
            SIMPLE_GRADE: '[data-region="simple-grade"]',
            SCALE_GRADE: '[data-region="scale-grade"]',
            SCALE_INPUT: '[data-action="scale-input"]',
            ADVANCED_GRADING: '[data-region="advanced-grading"]',
            FEEDBACK_INPUT: '[data-action="feedback-input"]',
            SAVE_GRADE_BTN: '[data-action="save-grade"]',
            TEAM_APPLY: '[data-region="team-apply"]',
            TEAM_APPLY_SWITCH: '[data-action="apply-to-team"]',
            TEAM_APPLY_LABEL: '[data-region="team-apply-label"]',
            TEAM_APPLY_NOTE: '[data-region="team-apply-note"]',
            NOTES_LIST: '[data-region="notes-list"]',
            NO_NOTES: '[data-region="no-notes"]',
            NOTE_EDITOR: '[data-region="note-editor"]',
            NOTE_INPUT: '[data-action="note-input"]',
            ADD_NOTE_BTN: '[data-action="add-note"]',
            SAVE_NOTE_BTN: '[data-action="save-note"]',
            CANCEL_NOTE_BTN: '[data-action="cancel-note"]',
            RUBRIC_SECTION: '[data-region="rubric-section"]',
            RUBRIC_TITLE: '[data-region="rubric-title"]',
            RUBRIC_TOTAL: '[data-region="rubric-total"]',
            RUBRIC_BODY: '[data-region="rubric-body"]',
            PLAGIARISM_SECTION: '[data-region="plagiarism-section"]',
            PLAGIARISM_BODY: '[data-region="plagiarism-body"]',
            PLAGIARISM_ACTIONS: '[data-region="plagiarism-actions"]',
            FEEDBACK_DISPLAY: '[data-region="feedback-display"]',
            FEEDBACK_DISPLAY_CONTENT: '[data-region="feedback-display-content"]',
            FEEDBACK_LAST_SAVED: '[data-region="feedback-lastsaved"]',
            FEEDBACK_EDITOR_WRAPPER: '[data-region="feedback-editor-wrapper"]',
            EDIT_FEEDBACK_BTN: '[data-action="edit-feedback"]',
            DELETE_FEEDBACK_BTN: '[data-action="delete-feedback"]',
            SAVE_FEEDBACK_FILES_BTN: '[data-action="save-feedback-files"]',
            LATE_INDICATOR: '[data-region="late-indicator"]',
            LATE_TEXT: '[data-region="late-text"]',
            GRADE_PERCENTAGE: '[data-region="grade-percentage"]',
            OVERALL_FEEDBACK_SECTION: '[data-region="overall-feedback-section"]',
            FEEDBACK_COLLAPSE: '[data-region="feedback-collapse"]',
            TOGGLE_PENALTIES: '[data-action="toggle-penalties"]',
            PENALTY_BADGES: '[data-region="penalty-badges"]',
            REFERRAL_SECTION: '[data-region="referral-section"]',
            REFERRAL_FORM: '[data-region="referral-form"]',
            REFERRAL_STATUS: '[data-region="referral-status"]',
            REFER_BTN: '[data-action="refer-integrity"]',
            REFER_LABEL: '[data-region="refer-label"]',
            REFERRAL_NOTE: '[data-action="referral-note"]',
            REFERRAL_CONFIRM: '[data-action="referral-confirm"]',
            REFERRAL_CANCEL: '[data-action="referral-cancel"]',
            REFERRAL_RESOLVE: '[data-action="referral-resolve"]',
            FINAL_GRADE_DISPLAY: '[data-region="final-grade-display"]',
            FINAL_GRADE_VALUE: '[data-region="final-grade-value"]',
            FINAL_GRADE_MAX: '[data-region="final-grade-max"]',
            FINAL_GRADE_PERCENTAGE: '[data-region="final-grade-percentage"]',
            ATTEMPT_SELECTOR: '[data-region="attempt-selector"]',
            ATTEMPT_SELECT: '[data-action="attempt-select"]',
            MARK_GRADED_SECTION: '[data-region="mark-graded-section"]',
            MARK_GRADED_TOGGLE: '[data-action="mark-graded-toggle"]',
            POST_RATINGS_SECTION: '[data-region="post-ratings-section"]',
            POST_RATINGS_LIST: '[data-region="post-ratings-list"]',
            POST_RATINGS_TOTAL: '[data-region="post-ratings-total"]',
            POST_RATINGS_PROGRESS: '[data-region="post-ratings-progress"]',
            POST_RATINGS_EMPTY: '[data-region="post-ratings-empty"]',
            POST_RATINGS_ERROR: '[data-region="post-ratings-error"]',
        };
        this._editingFeedback = false;
        // One-shot: set when a save is dispatched while the teacher is
        // re-editing existing feedback, so the post-save render collapses the
        // editor back to the read-only "saved" card (see _handleSaveGrade /
        // _renderFeedbackAndSnapshot).
        this._collapseFeedbackAfterSave = false;
        // One-shot: the teacher pressed Delete, so the empty feedback is meant.
        this._feedbackDeleted = false;
        this._penaltyPopout = null;
        this._gradingDefinition = null;
        this._rubricSelections = {};
        this._rangedControls = {};
        this._guideScores = {};
        this._guideRemarks = {};
        // Quiz question comment editors (TinyMCE) and their draft areas, keyed
        // by slot. Empty when the comments are plain textareas.
        this._guideCommentEditors = {};
        this._guideCommentDrafts = {};
        // The teacher owns the editable form. The server is authoritative for
        // *derived* display (penalty badges, percentage, late indicators) but
        // it must never reach into editable inputs after a save success — that
        // is the race the user kept hitting. Form-input overwrites are gated
        // on `_lastRenderedUserid`: we apply server values only on the
        // navigation boundaries (initial render, student switch). Every other
        // re-render keeps the DOM as the teacher last edited it.
        this._lastRenderedUserid = undefined;
        // Switching attempts is also a navigation boundary — same student,
        // but a different attempt's grade / feedback / rubric needs to
        // replace what's currently in the form. Track this alongside
        // _lastRenderedUserid so the override-lock gating treats attempt
        // changes as "fresh" too. Without this, after the user picks a
        // different attempt the WS returns new data and Object.assigns it
        // into state.grade, but _renderGrade sees the same userid as before
        // and skips the form-input write — so the panel stays on the old
        // attempt's values until the teacher navigates to a different
        // student and back.
        this._lastRenderedAttempt = undefined;
        // Set to true the moment the teacher types into the top-level grade
        // input. While this is true, _updateGuideTotal will not overwrite
        // gradeInput.value with the rubric-computed total — manual overrides
        // survive subsequent rubric edits. Cleared on student switch (fresh
        // render) so the next student starts in auto-sync mode.
        this._gradeManuallyOverridden = false;
        // Cache of the most recent rubric-implied grade so _updateOverrideIndicator
        // can be called after the displayed value has been restored (returning
        // teacher) without re-deriving from _guideScores.
        this._lastRubricGrade = null;
        this._guideBaseTotal = 0;
        this._quizBaseGrade = undefined;
        /** @type {object|null} A quiz student's attempt marks, when there is more than one. */
        this._quizAttempts = null;
        this._lastFocusedField = null;
        this._clibPopout = null;
        this._autoSaveTimer = null;
        this._suppressAutoSave = false;
        this._saveInFlight = false;
        /** @type {?object} The save under way: the student, what was on screen as it was sent, and its outcome. */
        this._save = null;
        /** @type {boolean} Whether a save was asked for while another was under way. */
        this._saveAgain = false;
        /** @type {Function[]} Called once the save under way is over (see the requestsave listener). */
        this._afterSave = [];
        /** @type {?number} The student whose team the teacher agreed to overwrite. */
        this._teamConfirmedFor = null;
        /** @type {?Promise<boolean>} The open apply-to-team question, if any. */
        this._teamPrompt = null;
        this._reportButtonLabel = 'Report academic impropriety';
        // Default label for the standalone grade-pane referral button; captured
        // from the rendered span on init, with this English fallback for safety.
        this._referLabel = 'Refer for integrity review';
        // Confirm prompt for the combined plagiarism-pane button. Pre-fetched so
        // the click handler can stay fully synchronous — window.open() for the
        // report form must run inside the user gesture or the pop-up is blocked.
        this._referConfirmMsg = 'Flag this submission for an academic-integrity review and open the report form?';
        // Where the referral control currently lives: 'grade' (its template
        // home) or 'plagiarism' (relocated into the plagiarism card).
        this._referralHosted = 'grade';
        this._referralHomeParent = null;
        getString('report_impropriety', 'local_unifiedgrader').then(str => {
            this._reportButtonLabel = str;
        }).catch(() => {});
        getString('refer_report_confirm', 'local_unifiedgrader').then(str => {
            this._referConfirmMsg = str;
        }).catch(() => {});
    }

    /**
     * Register state watchers.
     *
     * @return {Array}
     */
    getWatchers() {
        return [
            {watch: 'submission:updated', handler: this._renderAttemptSelector},
            {watch: 'submission:updated', handler: this._renderLateIndicator},
            {watch: 'submission:updated', handler: this._renderPlagiarism},
            {watch: 'grade:updated', handler: this._renderGrade},
            {watch: 'grade:updated', handler: this._renderTeamApply},
            {watch: 'ui.applyToTeam:updated', handler: this._renderTeamApply},
            {watch: 'state.notes:updated', handler: this._renderNotes},
            {watch: 'state.penalties:updated', handler: this._renderPenalties},
            {watch: 'state.referrals:updated', handler: this._renderReferral},
            {watch: 'postratings:updated', handler: this._renderPostRatings},
            // Focus changes come through forumcontext, which the preview pager
            // also writes — that shared field is what keeps the two in step.
            {watch: 'forumcontext:updated', handler: this._highlightCurrentRatingRow},
            {watch: 'ui:updated', handler: this._updateUI},
        ];
    }

    /**
     * Called when state is first ready.
     *
     * @param {object} state Current state.
     */
    stateReady(state) {
        this._setupEventListeners();
        this._setupFillBar();
        this._updateMaxGrade(state);

        // Listen for save requests from other components (e.g. student navigator before switch).
        // It sets detail.wait when the changes cannot be sent yet: until then the
        // sender must not load another student over them.
        document.addEventListener('unifiedgrader:requestsave', (e) => {
            if (!DirtyTracker.isDirty('grade') && !DirtyTracker.isDirty('feedback')) {
                return;
            }
            this._handleSaveGrade();
            if (!e.detail) {
                return;
            }
            if (this._saveAgain) {
                e.detail.wait = new Promise((resolve) => this._afterSave.push(resolve));
            } else if (this._teamPrompt) {
                e.detail.wait = this._teamPrompt;
            }
        });

        // Listen for grade input changes to update percentage and final grade in real time.
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput) {
            gradeInput.addEventListener('input', () => {
                // Canonicalise comma → period so a teacher in a comma-decimal
                // locale can enter "3,5" and it round-trips correctly.
                if (gradeInput.value && gradeInput.value.indexOf(',') !== -1) {
                    gradeInput.value = gradeInput.value.replace(',', '.');
                }
                // Lock the grade input against future rubric-driven rewrites.
                // The flag stays set until the student changes (fresh render).
                this._gradeManuallyOverridden = true;
                this._validateGrade();
                this._updatePercentage();
                this._updateFinalGradeDisplay();
                // Refresh the override badge on every keystroke. _updateGuideTotal
                // is the simplest way to do this: it recomputes the rubric grade
                // and drives the indicator. The gradeInput write inside is a
                // no-op while the override flag is set.
                this._updateGuideTotal();
                if (DirtyTracker.hasChanged('grade', gradeInput.value)) {
                    DirtyTracker.markDirty('grade');
                    this._cacheGradeValue();
                }
            });

            // Autosave when the teacher tabs/clicks away from the grade
            // input. The rubric body uses a debounced (1.5s) save because
            // the teacher might be moving between rubric inputs and we
            // don't want to save mid-edit. The grade input is a single
            // value though — once the teacher leaves it they're done with
            // the grade — so we fire the save immediately. The debounce
            // would otherwise let a fast refresh / F5 cancel the save
            // before it actually goes out, which is exactly what users
            // were hitting when overriding the rubric-computed total.
            gradeInput.addEventListener('focusout', () => {
                if (DirtyTracker.isDirty('grade') && this._validateGrade()) {
                    this._handleSaveGrade();
                }
            });
        }

        // Reset-to-rubric button: clears the manual override flag and
        // re-syncs the grade input with the rubric / guide computed total.
        const resetBtn = this.getElement(this.selectors.GRADE_RESET_RUBRIC_BTN);
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                this._gradeManuallyOverridden = false;
                this._updateGuideTotal();
                // _updateGuideTotal wrote the rubric value back into the
                // grade input; mark dirty so the autosave persists the
                // reset, then trigger validation + autosave.
                if (gradeInput) {
                    DirtyTracker.markDirty('grade');
                    this._cacheGradeValue();
                    this._validateGrade();
                    this._debouncedAutoSave();
                }
            });
        }

        // Listen for scale dropdown changes to track dirty state.
        const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
        if (scaleInput) {
            scaleInput.addEventListener('change', () => {
                if (DirtyTracker.hasChanged('grade', scaleInput.value)) {
                    DirtyTracker.markDirty('grade');
                    this._cacheGradeValue();
                }
            });
        }

        // "Mark as graded" toggle — save immediately on change.
        const markGradedToggle = this.getElement(this.selectors.MARK_GRADED_TOGGLE);
        if (markGradedToggle) {
            markGradedToggle.addEventListener('change', () => {
                DirtyTracker.markDirty('grade');
                this._handleSaveGrade();
            });
        }

        if (state.grade) {
            this._renderGrade({state});
        }

        // postratings:updated only fires on change, so the first paint needs
        // an explicit call.
        this._renderPostRatings({state});

        // Attempt selector change handler.
        const attemptSelect = this.getElement(this.selectors.ATTEMPT_SELECT);
        if (attemptSelect) {
            attemptSelect.addEventListener('change', async(e) => {
                const attemptnumber = parseInt(e.target.value, 10);
                const currentState = this.reactive.state;
                if (attemptnumber !== currentState.submission.attemptnumber) {
                    // Criteria filled from another plugin's suggestions and not yet reviewed: ask first.
                    if (!await confirmLeavingSuggestions()) {
                        e.target.value = String(currentState.submission.attemptnumber);
                        return;
                    }
                    this.reactive.dispatch(
                        'loadAttempt',
                        currentState.activity.cmid,
                        currentState.currentUser.id,
                        attemptnumber,
                    );
                }
            });
        }

        // Initialise comment library popout.
        const coursecode = state.activity?.coursecode || '';
        this._clibPopout = new CommentLibraryPopout(coursecode, () => this._lastFocusedField);
        // Backslash suggestions from the same library in every rich text editor.
        enableLibraryTrigger(() => this._clibPopout.getComments());

        // Attach toggle handlers to all comment library icon buttons.
        this.element.querySelectorAll('[data-action="toggle-comment-library"]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                this._clibPopout.toggle(btn);
            });
        });

        // Initialise penalty popout.
        this._penaltyPopout = new PenaltyPopout(
            (category, label, percentage) => {
                const cmid = state.activity.cmid;
                const userid = state.currentUser.id;
                this.reactive.dispatch('savePenalty', cmid, userid, category, label, percentage);
            },
            (penaltyId) => {
                const cmid = state.activity.cmid;
                const userid = state.currentUser.id;
                this.reactive.dispatch('deletePenalty', cmid, userid, penaltyId);
            },
        );

        const penaltyBtn = this.getElement(this.selectors.TOGGLE_PENALTIES);
        if (penaltyBtn) {
            penaltyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                const penalties = this._getPenaltiesArray();
                this._penaltyPopout.toggle(penaltyBtn, penalties);
            });
        }

        // Wire the academic-integrity referral controls (present only when the
        // teacher has the refer capability — the section is omitted otherwise).
        this._initReferralControls();

        // Track the last-focused remark textarea or score input inside the rubric/guide.
        const rubricBody = this.getElement(this.selectors.RUBRIC_BODY);
        if (rubricBody) {
            rubricBody.addEventListener('focusin', (e) => {
                if (e.target.matches('textarea, input[type="text"][data-criterionid], input[type="number"]')) {
                    this._lastFocusedField = e.target;
                }
            });

            // Mark grade dirty when rubric/guide fields are edited.
            rubricBody.addEventListener('input', (e) => {
                if (e.target.matches('textarea, input[type="text"][data-criterionid], input[type="number"]')) {
                    DirtyTracker.markDirty('grade');
                    this._cacheGradeValue();
                }
                // The teacher changed a criterion another plugin filled (grader_api.fillCriterion).
                if (e.isTrusted) {
                    this._teacherEditedCriterion(e.target.closest('[data-criterionrow]'));
                }
                this._criterionChanged(e.target.closest('[data-criterionrow]'));
            });
            rubricBody.addEventListener('click', (e) => {
                if (!e.target.closest('button[data-levelid]')) {
                    return;
                }
                if (e.isTrusted) {
                    this._teacherEditedCriterion(e.target.closest('[data-criterionrow]'));
                }
                this._criterionChanged(e.target.closest('[data-criterionrow]'));
            });

            // Auto-save when focus leaves the rubric/guide entirely.
            // Skip if focus moves to another rubric field or the comment library popout.
            rubricBody.addEventListener('focusout', (e) => {
                const next = e.relatedTarget;
                // Stay quiet if focus stays inside the rubric body.
                if (next && rubricBody.contains(next)) {
                    return;
                }
                // Stay quiet if focus moves to the comment library popout.
                if (next && next.closest('.local-unifiedgrader-clib-popout')) {
                    return;
                }
                // Stay quiet if focus moves to a comment library toggle button.
                if (next && next.closest('[data-action="toggle-comment-library"]')) {
                    return;
                }
                // Defer the decision: clicking a non-focusable element (e.g. our
                // comment-library button in Safari/WebKit, or a popout list item)
                // arrives here with relatedTarget=null even though the user has
                // not actually left the rubric — focus simply has nowhere to land.
                // Wait for focus to settle, then re-check before firing autosave;
                // this prevents the popout-open from triggering a save that races
                // with in-progress edits and visually resets the values.
                if (next === null) {
                    setTimeout(() => {
                        const active = document.activeElement;
                        if (active && rubricBody.contains(active)) {
                            return;
                        }
                        if (active && active.closest && (
                            active.closest('.local-unifiedgrader-clib-popout')
                            || active.closest('[data-action="toggle-comment-library"]')
                        )) {
                            return;
                        }
                        this._debouncedAutoSave();
                    }, 0);
                    return;
                }
                this._debouncedAutoSave();
            });
        }

        // Track TinyMCE (overall feedback) focus so the comment library can insert there.
        const feedbackTextarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (feedbackTextarea) {
            this._setupTinyMCEFocusTracking(feedbackTextarea);
        }
    }

    /**
     * Register a focus handler on the TinyMCE editor for the given textarea.
     * Polls until the editor is ready since TinyMCE initialises asynchronously.
     *
     * @param {HTMLElement} textarea The underlying textarea element.
     */
    _setupTinyMCEFocusTracking(textarea) {
        const tryRegister = () => {
            const editor = getInstanceForElementId(textarea.id);
            if (editor) {
                editor.on('focus', () => {
                    this._lastFocusedField = textarea;
                });
                // Track feedback dirty state via TinyMCE content changes.
                const track = () => {
                    if (DirtyTracker.hasChanged('feedback', editor.getContent())) {
                        DirtyTracker.markDirty('feedback');
                        this._cacheFeedbackValue(editor.getContent());
                    }
                    this._feedbackChanged();
                };
                editor.on('input change keyup Paste ExecCommand Undo Redo', track);
                // The teacher may have written something already.
                if (editor.initialized && editor.isDirty()) {
                    track();
                }
            } else {
                setTimeout(tryRegister, 200);
            }
        };
        tryRegister();
    }

    /**
     * Set up DOM event listeners.
     */
    _setupEventListeners() {
        // Save grade button.
        const saveBtn = this.getElement(this.selectors.SAVE_GRADE_BTN);
        if (saveBtn) {
            saveBtn.addEventListener('click', () => this._handleSaveGrade());
        }

        // Apply to the whole team (team assignments only).
        const teamSwitch = this.getElement(this.selectors.TEAM_APPLY_SWITCH);
        if (teamSwitch) {
            teamSwitch.addEventListener('change', () => {
                this.reactive.dispatch('setApplyToTeam', this.reactive.state.activity.cmid, teamSwitch.checked);
            });
        }

        // Edit feedback button.
        const editFeedbackBtn = this.getElement(this.selectors.EDIT_FEEDBACK_BTN);
        if (editFeedbackBtn) {
            editFeedbackBtn.addEventListener('click', () => this._handleEditFeedback());
        }

        // Delete feedback button.
        const deleteFeedbackBtn = this.getElement(this.selectors.DELETE_FEEDBACK_BTN);
        if (deleteFeedbackBtn) {
            deleteFeedbackBtn.addEventListener('click', () => this._handleDeleteFeedback());
        }

        // Save feedback files button.
        const saveFeedbackFilesBtn = this.getElement(this.selectors.SAVE_FEEDBACK_FILES_BTN);
        if (saveFeedbackFilesBtn) {
            saveFeedbackFilesBtn.addEventListener('click', () => this._handleSaveFeedbackFiles());
        }

        // Add note button.
        const addNoteBtn = this.getElement(this.selectors.ADD_NOTE_BTN);
        if (addNoteBtn) {
            addNoteBtn.addEventListener('click', () => this._toggleNoteEditor(true));
        }

        // Save note button.
        const saveNoteBtn = this.getElement(this.selectors.SAVE_NOTE_BTN);
        if (saveNoteBtn) {
            saveNoteBtn.addEventListener('click', () => this._handleSaveNote());
        }

        // Cancel note button.
        const cancelNoteBtn = this.getElement(this.selectors.CANCEL_NOTE_BTN);
        if (cancelNoteBtn) {
            cancelNoteBtn.addEventListener('click', () => this._toggleNoteEditor(false));
        }
    }

    /**
     * Get the current feedback content from TinyMCE or the textarea fallback.
     *
     * @return {string} The feedback HTML content.
     */
    _getEditorContent() {
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (!textarea) {
            return '';
        }
        const editor = getInstanceForElementId(textarea.id);
        // Until it has started, an editor says it is empty whatever its textarea holds.
        if (editor && editor.initialized) {
            return editor.getContent();
        }
        return textarea.value;
    }

    /**
     * The overall feedback to save.
     *
     * The editor is only the source of the feedback while the teacher is editing it. An editor that is hidden behind
     * the saved card, has not started, or lost its text without the teacher touching it (a browser can load an
     * editor's frame again) must never empty the feedback already saved. Feedback the teacher clears is saved as
     * empty: clearing it marks it as changed, and so does the Delete button.
     *
     * @return {string} The feedback HTML.
     */
    _feedbackToSave() {
        const content = this._getEditorContent();
        if (this._feedbackDeleted) {
            return content;
        }
        const grade = this.reactive.state.grade;
        const saved = grade?.feedbackdraft || grade?.feedback || '';
        const wrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);
        const cardShown = Boolean(wrapper && wrapper.classList.contains('d-none'));
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        const edited = DirtyTracker.isDirty('feedback')
            || Boolean(textarea && getInstanceForElementId(textarea.id)?.isDirty?.());
        const lost = !edited && !this._hasMeaningfulFeedback(content);
        return this._hasMeaningfulFeedback(saved) && (cardShown || lost) ? saved : content;
    }

    /**
     * Set the feedback content in TinyMCE or the textarea fallback.
     *
     * Callers from the navigation path (initial render / student switch) and
     * explicit user actions (toggle-to-edit, delete-feedback) pass force=true
     * so the editor body is replaced. The auto-save / state-refresh path
     * never calls this without force, by design: the teacher owns the editor
     * after the first paint.
     *
     * @param {string} html The HTML content to set.
     * @param {boolean} force Apply the content even if the editor currently has focus.
     */
    _updateFeedbackContent(html, force = false) {
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (!textarea) {
            return;
        }
        if (!force) {
            // Belt-and-braces: refuse to overwrite when the editor has focus,
            // even if a future code path forgets to gate on isFreshRender.
            const editorForCheck = getInstanceForElementId(textarea.id);
            const editorFocused = editorForCheck
                && typeof editorForCheck.hasFocus === 'function'
                && editorForCheck.hasFocus();
            if (editorFocused || textarea === document.activeElement) {
                return;
            }
        }
        const editor = getInstanceForElementId(textarea.id);
        if (editor && editor.initialized) {
            editor.setContent(html || '');
            editor.setDirty(false);
        } else {
            textarea.value = html || '';
            // An editor that is starting may have read its textarea already.
            editor?.once('init', () => editor.setContent(textarea.value));
        }
        this._feedbackChanged();
    }

    /**
     * Cache the current grade value to IndexedDB.
     */
    _cacheGradeValue() {
        const state = this.reactive.state;
        const cmid = state.activity?.cmid;
        const userid = state.currentUser?.id;
        if (!cmid || !userid) {
            return;
        }
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
        const value = gradeInput ? gradeInput.value : (scaleInput ? scaleInput.value : '');
        const advancedGradingData = this._collectAdvancedGradingData();
        OfflineCache.save(cmid, userid, 'grade', {value, advancedGradingData});
    }

    /**
     * Cache feedback HTML to IndexedDB.
     *
     * @param {string} html The feedback HTML content.
     */
    _cacheFeedbackValue(html) {
        const state = this.reactive.state;
        const cmid = state.activity?.cmid;
        const userid = state.currentUser?.id;
        if (!cmid || !userid) {
            return;
        }
        OfflineCache.save(cmid, userid, 'feedback', {html});
    }

    /**
     * Render the per-post rating rows for a rating-graded forum.
     *
     * Each row shows two different numbers on purpose: the aggregate blends
     * every marker who rated that post, while the select holds only this
     * grader's own rating. A colleague's mark moves the aggregate without
     * touching what this teacher chose.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderPostRatings({state}) {
        const section = this.getElement(this.selectors.POST_RATINGS_SECTION);
        if (!section) {
            return;
        }

        if (state.activity?.gradingmode !== 'rating') {
            section.classList.add('d-none');
            return;
        }
        section.classList.remove('d-none');

        const list = this.getElement(this.selectors.POST_RATINGS_LIST);
        const empty = this.getElement(this.selectors.POST_RATINGS_EMPTY);
        const errorEl = this.getElement(this.selectors.POST_RATINGS_ERROR);
        const posts = state.postratings?.posts || [];

        if (errorEl) {
            const message = state.postratings?.error || '';
            errorEl.textContent = message;
            errorEl.classList.toggle('d-none', message === '');
        }

        if (empty) {
            empty.classList.toggle('d-none', posts.length > 0);
        }
        if (!list) {
            return;
        }

        list.innerHTML = '';
        posts.forEach((post) => {
            list.appendChild(this._buildRatingRow(post, state));
        });

        this._renderRatingTotals(state, posts);
        this._highlightCurrentRatingRow({state});
    }

    /**
     * Build one rating row.
     *
     * @param {object} post Entry from state.postratings.posts.
     * @param {object} state Current state.
     * @return {HTMLElement}
     */
    _buildRatingRow(post, state) {
        const row = document.createElement('div');
        row.className = 'd-flex align-items-center gap-2 p-1 rounded'
            + ' local-unifiedgrader-rating-row';
        row.dataset.region = 'post-rating-row';
        row.dataset.postid = String(post.postid);

        // Clicking the row pages the preview to this post. It writes the shared
        // state field rather than reaching into the preview component.
        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'btn btn-link btn-sm text-start p-0 flex-grow-1 text-decoration-none';
        label.dataset.action = 'focus-post';
        label.innerHTML = '';
        const subject = document.createElement('span');
        subject.className = 'd-block text-truncate small fw-semibold';
        subject.textContent = post.subject;
        const meta = document.createElement('span');
        meta.className = 'd-block text-muted';
        meta.style.fontSize = '0.75rem';
        meta.textContent = post.createddisplay;
        label.appendChild(subject);
        label.appendChild(meta);
        label.addEventListener('click', () => {
            this.reactive.dispatch('setCurrentForumPost', post.postid);
        });

        const aggregate = document.createElement('span');
        aggregate.className = 'small text-nowrap text-muted';
        aggregate.dataset.region = 'post-rating-aggregate';
        aggregate.textContent = '';
        if (post.count > 0) {
            getString(
                post.count === 1 ? 'rating_aggregate_one' : 'rating_aggregate_of',
                'local_unifiedgrader',
                {value: post.aggregatelabel, count: post.count},
            ).then((str) => {
                aggregate.textContent = str;
                return str;
            }).catch(() => {
                aggregate.textContent = post.aggregatelabel;
            });
        } else {
            getString('rating_unrated', 'local_unifiedgrader').then((str) => {
                aggregate.textContent = str;
                return str;
            }).catch(() => {});
        }

        const select = document.createElement('select');
        select.className = 'form-select form-select-sm w-auto';
        select.dataset.action = 'post-rating-input';
        select.dataset.postid = String(post.postid);

        // -999 is RATING_UNSET_RATING: core reads it as "remove my rating",
        // which is not the same as rating zero.
        const unset = document.createElement('option');
        unset.value = '-999';
        unset.textContent = '...';
        getString('rating_choose', 'local_unifiedgrader').then((str) => {
            unset.textContent = str;
            return str;
        }).catch(() => {});
        select.appendChild(unset);

        (state.activity?.scaleitems || []).forEach((item) => {
            const option = document.createElement('option');
            option.value = String(item.value);
            option.textContent = item.label;
            select.appendChild(option);
        });
        select.value = post.own === null || post.own === undefined ? '-999' : String(post.own);

        if (!post.canrate) {
            select.disabled = true;
            select.title = post.noratereason || '';
            row.classList.add('opacity-75');
        } else {
            select.addEventListener('change', (e) => {
                this.reactive.dispatch(
                    'savePostRating',
                    state.activity.cmid,
                    post.postid,
                    parseInt(e.target.value, 10),
                );
            });
        }

        row.appendChild(label);
        row.appendChild(aggregate);
        row.appendChild(select);
        return row;
    }

    /**
     * Render the "how this adds up" line and the rated-so-far counter.
     *
     * @param {object} state Current state.
     * @param {Array} posts Rating rows.
     */
    _renderRatingTotals(state, posts) {
        const total = this.getElement(this.selectors.POST_RATINGS_TOTAL);
        const progress = this.getElement(this.selectors.POST_RATINGS_PROGRESS);
        const label = state.postratings?.aggregatelabel
            || state.activity?.ratingaggregatelabel
            || '';

        if (total) {
            const display = state.postratings?.gradebookdisplay || '';
            const key = display === '' ? 'rating_gradebook_none' : 'rating_gradebook_note';
            const args = display === '' ? label : {label: label, value: display};
            getString(key, 'local_unifiedgrader', args).then((str) => {
                total.textContent = str;
                return str;
            }).catch(() => {
                total.textContent = display ? `${label}: ${display}` : label;
            });
        }

        if (progress) {
            const rated = posts.filter((p) => p.count > 0).length;
            getString('rating_progress', 'local_unifiedgrader', {
                rated: rated,
                posts: posts.length,
            }).then((str) => {
                progress.textContent = str;
                return str;
            }).catch(() => {
                progress.textContent = `${rated}/${posts.length}`;
            });
        }
    }

    /**
     * Mark the row whose post the preview is currently showing.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _highlightCurrentRatingRow({state}) {
        const list = this.getElement(this.selectors.POST_RATINGS_LIST);
        if (!list) {
            return;
        }
        const current = state.forumcontext?.currentpostid || 0;
        list.querySelectorAll('[data-region="post-rating-row"]').forEach((row) => {
            const isCurrent = parseInt(row.dataset.postid, 10) === current;
            row.classList.toggle('local-unifiedgrader-rating-row-current', isCurrent);
        });
    }

    /**
     * Render grade data into the form.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderGrade({state}) {
        // Navigation-boundary gate: form-input values may only be overwritten
        // from server state on the initial render or when the active student
        // changes. Every other invocation of this watcher (after a save, after
        // a penalty/extension mutation, etc.) skips the form-input writes and
        // lets the DOM reflect what the teacher is actually typing. Derived
        // displays (penalty badges, percentage, late indicator) update freely.
        const renderedUserid = this._lastRenderedUserid;
        const currentUserid = state.currentUser?.id;
        const currentAttempt = state.submission?.attemptnumber ?? null;
        const renderedAttempt = this._lastRenderedAttempt;
        const isFreshRender = renderedUserid === undefined
            || renderedUserid !== currentUserid
            || renderedAttempt !== currentAttempt;
        this._lastRenderedUserid = currentUserid;
        this._lastRenderedAttempt = currentAttempt;
        // New student OR different attempt of the same student → grade input
        // is no longer "manually overridden"; the saved grade/rubric for
        // this attempt should drive the display, and rubric edits should
        // resume auto-syncing the displayed total.
        if (isFreshRender) {
            this._gradeManuallyOverridden = false;
        }

        // When grading is disabled (forum grade type "None"), hide the entire
        // grade section and the rubric/marking guide — they are a non-sequitur.
        // Overall feedback is still shown and functional.
        const gradingDisabled = state.activity?.gradingdisabled || false;
        const gradeSection = this.getElement(this.selectors.GRADE_SECTION);
        const rubricSection = this.getElement(this.selectors.RUBRIC_SECTION);
        const markGradedSection = this.getElement(this.selectors.MARK_GRADED_SECTION);
        if (gradingDisabled) {
            if (gradeSection) {
                gradeSection.classList.add('d-none');
            }
            if (rubricSection) {
                rubricSection.classList.add('d-none');
            }
            // Show the "Mark as graded" toggle for feedback-only activities.
            if (markGradedSection) {
                markGradedSection.classList.remove('d-none');
                const toggle = this.getElement(this.selectors.MARK_GRADED_TOGGLE);
                if (toggle) {
                    toggle.checked = state.grade?.grade !== null
                        && state.grade?.grade !== undefined
                        && state.grade.grade >= 0;
                }
            }
            // Still render feedback content and expand the section.
            this._renderFeedbackAndSnapshot(state, true, isFreshRender);
            return;
        }
        // Hide the toggle when grading is enabled.
        if (markGradedSection) {
            markGradedSection.classList.add('d-none');
        }

        // Rating-graded forum: the grade is derived from the per-post ratings,
        // so there is no box to type into and no rubric to fill. The ratings
        // section below is the grading control; feedback stays as it is.
        if (state.activity?.gradingmode === 'rating') {
            if (rubricSection) {
                rubricSection.classList.add('d-none');
            }
            // Penalties are shown only where the server says the forum takes
            // them: ratings that are points, combined by average or sum. Only
            // the penalty controls then stay in the grade card, without the
            // grade box. For any other rated forum the whole card is hidden:
            // a deduction would have no clear meaning on the grade.
            const penalised = state.activity?.ratingpenaltieseligible === true;
            if (gradeSection) {
                gradeSection.classList.toggle('d-none', !penalised);
            }
            [this.selectors.SIMPLE_GRADE, this.selectors.SCALE_GRADE].forEach((selector) => {
                this.getElement(selector)?.classList.add('d-none');
            });
            const penaltyBtn = this.getElement(this.selectors.TOGGLE_PENALTIES);
            const badgesEl = this.getElement(this.selectors.PENALTY_BADGES);
            const finalGradeEl = this.getElement(this.selectors.FINAL_GRADE_DISPLAY);
            penaltyBtn?.classList.toggle('d-none', !penalised);
            badgesEl?.classList.toggle('d-none', !penalised);
            if (penalised) {
                this._updateFinalGradeDisplay();
            } else {
                finalGradeEl?.classList.add('d-none');
            }
            this._renderFeedbackAndSnapshot(state, true, isFreshRender);
            return;
        }

        if (gradeSection) {
            gradeSection.classList.remove('d-none');
        }

        // Render advanced grading first — _renderRubric/_renderGuide call
        // _updateRubricTotal/_updateGuideTotal which sync a computed total
        // into the grade input. We then overwrite with the server-authoritative
        // grade value so manual overrides are not lost.
        //
        // For quiz manual grading the guide shows only the manually-marked
        // questions, so _updateGuideTotal computes the grade as a delta on the
        // full quiz grade held in _quizBaseGrade. That base must reflect the
        // CURRENT student here — before _renderAdvancedGrading computes the guide
        // total and the override indicator below — otherwise both are derived
        // from the previous student's grade, producing the spurious "Overridden"
        // badge and stale "Rubric total" teachers reported on quizzes.
        //
        // The quiz adapter reports the engine's own total, which is already the
        // un-penalised figure — the deduction is applied on the way to the
        // gradebook, not to this value. Adding it back here inflated the base by
        // the penalty and, with it, every guide total derived from it.
        if (state.activity?.type === 'quiz' && state.grade) {
            this._quizBaseGrade = state.grade.grade === null
                ? 0
                : parseFloat(state.grade.grade);
        }
        this._quizAttempts = this._readQuizAttempts(state);
        this._renderAdvancedGrading(state, isFreshRender);

        const usescale = state.activity?.usescale || false;
        // Hide penalty UI for scale-based grading only.
        // Quizzes now show both the penalty button (for manual penalties) and the badge
        // container (for the quiz late penalty badge from the duedate plugin).
        const penaltyBtn = this.getElement(this.selectors.TOGGLE_PENALTIES);
        const badgesEl = this.getElement(this.selectors.PENALTY_BADGES);
        if (usescale) {
            if (penaltyBtn) {
                penaltyBtn.classList.add('d-none');
            }
            if (badgesEl) {
                badgesEl.classList.add('d-none');
            }
        } else {
            if (penaltyBtn) {
                penaltyBtn.classList.remove('d-none');
            }
            if (badgesEl) {
                badgesEl.classList.remove('d-none');
            }
        }

        if (usescale) {
            // Scale: set the dropdown value only on a fresh render (student
            // switch / initial load). Post-save refreshes leave the teacher's
            // selection alone.
            const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
            if (scaleInput && state.grade) {
                // Same "fill a blank, untouched field from the server" recovery
                // as the numeric input below — covers the first-student-blank
                // case for scale-graded activities too.
                const fillBlank = !isFreshRender
                    && scaleInput.value === ''
                    && !DirtyTracker.isDirty('grade')
                    && state.grade.grade !== null;
                if (isFreshRender || fillBlank) {
                    scaleInput.value = state.grade.grade !== null ? String(Math.round(state.grade.grade)) : '';
                }
            }
        } else {
            // Points: set the numeric input value on a fresh render only.
            // Activities that store the raw (teacher-given) grade show it as-is.
            // Other activities store the post-penalty grade, so the typed mark is
            // reconstructed by adding the deduction back.
            //
            // That reconstruction is only sound while the stored grade was saved
            // under the SAME penalties it is being un-deducted against. Assignments
            // were moved to raw storage precisely because that does not hold: a
            // penalty applied after grading inflated the field (6 became 18 under a
            // 100% penalty), and a penalty big enough to clamp the stored grade to
            // zero destroyed the mark outright.
            //
            // Quizzes and BigBlueButton belong on this list for the same reason:
            // both adapters return the un-penalised mark (the engine total and
            // grade_grades.rawgrade respectively) and apply the deduction only on
            // the way to the gradebook. Adding it back here showed a quiz marked
            // 80 with a 15-point penalty as 95 — the gradebook was right, the
            // number under the teacher's cursor was not.
            const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
            if (gradeInput && state.grade) {
                const isQuiz = state.activity?.type === 'quiz';
                let displayGrade = state.grade.grade;
                // The quiz engine stores the grade unrounded (83.62574): show it
                // at the gradebook's precision, as the computed totals are.
                if (isQuiz && displayGrade !== null) {
                    displayGrade = this._roundToGradePrecision(parseFloat(displayGrade));
                }
                const storesRawGrade = ['forum', 'assign', 'quiz', 'bigbluebuttonbn']
                    .includes(state.activity?.type);
                if (displayGrade !== null && !storesRawGrade) {
                    const totalDeduction = this._getTotalPenaltyDeduction(state);
                    if (totalDeduction > 0) {
                        displayGrade = parseFloat(displayGrade) + totalDeduction;
                        // Round to avoid floating point artifacts.
                        displayGrade = Math.round(displayGrade * 100) / 100;
                    }
                }
                // Write the saved grade on a fresh render (student / attempt
                // switch). Also fill it when the input is blank and the teacher
                // hasn't touched it: this recovers the "first student shows blank
                // on open until you navigate away and back" case, where the
                // initial server load lands but the navigation-boundary gate has
                // already been consumed for this student, so this render counts
                // as non-fresh and the value write is skipped. Safe because it
                // only ever fills an EMPTY, CLEAN input — a value the teacher has
                // typed (dirty) or any existing value is never overwritten here,
                // so it cannot reintroduce the edit-clobbering the gate prevents.
                const fillBlankFromServer = !isFreshRender
                    && gradeInput.value === ''
                    && !DirtyTracker.isDirty('grade')
                    && displayGrade !== null;

                // A quiz total is computed by the question engine, not typed: the
                // grade field is a readout, and quiz_adapter::save_grade ignores
                // any value sent for it. So after marking the manual questions the
                // server's figure is authoritative and must replace what is on
                // screen, even though this is not a fresh render — otherwise the
                // teacher saves, sees the old total, and only gets the new one by
                // navigating to another student and back.
                //
                // Guarded so it can only ever replace a value the teacher did not
                // put there: not while the field is dirty, and not when they have
                // deliberately overridden the computed mark.
                const refreshComputedGrade = !isFreshRender
                    && state.activity?.type === 'quiz'
                    && !DirtyTracker.isDirty('grade')
                    && !this._gradeManuallyOverridden
                    && displayGrade !== null;

                if (isFreshRender || fillBlankFromServer || refreshComputedGrade) {
                    gradeInput.value = displayGrade !== null ? String(displayGrade) : '';
                }
                if (isFreshRender) {
                    // If the saved grade differs from what the rubric/guide
                    // would compute, this is a returning teacher's prior
                    // override — restore the locked state and surface the
                    // indicator badge so the discrepancy is visible.
                    // A quiz grade cannot be overridden here: it comes from the
                    // question marks, combined over attempts by the quiz.
                    if (this._gradingDefinition && this._lastRubricGrade !== null
                            && !isQuiz
                            && displayGrade !== null
                            && Math.abs(parseFloat(displayGrade) - this._lastRubricGrade) > 0.005) {
                        this._gradeManuallyOverridden = true;
                    }
                    this._updateOverrideIndicator(this._lastRubricGrade);
                }

                // When advanced grading is active and manual override is not allowed,
                // make the grade input readonly so teachers must use the rubric/guide.
                const hasAdvancedGrading = this._gradingDefinition !== null;
                const allowOverride = state.ui?.allowmanualgradeoverride !== false;
                // A quiz grade is a readout: quiz_adapter::save_grade ignores a
                // typed value, so the field must not take one.
                gradeInput.readOnly = (hasAdvancedGrading && !allowOverride) || isQuiz;
                this._setQuizGradeTitle(gradeInput, isQuiz);
                if (isQuiz) {
                    this._renderQuizAttemptGrades();
                }
            }
        }

        // Update the percentage display and final grade after penalties.
        this._updatePercentage();
        this._updateFinalGradeDisplay();

        // Render feedback, expand/collapse, late penalty badge, and dirty-tracking snapshot.
        // When there is no rubric/marking guide, always expand feedback by default.
        const hasAdvancedGradingSection = this._gradingDefinition !== null;
        this._renderFeedbackAndSnapshot(state, !hasAdvancedGradingSection, isFreshRender);
    }

    /**
     * Render feedback content, expand/collapse the section, show the late
     * penalty badge, and snapshot clean values for dirty tracking.
     *
     * Extracted so that both the normal grading path and the grading-disabled
     * early-return path can reuse the same logic.
     *
     * @param {object} state Current state.
     * @param {boolean} forceExpand Always expand the feedback section (e.g. when no rubric/guide).
     * @param {boolean} isFreshRender Whether this is a navigation-boundary render — only then is
     *                                it safe to overwrite the TinyMCE editor body. Post-save and
     *                                penalty/extension refreshes leave the editor alone.
     */
    _renderFeedbackAndSnapshot(state, forceExpand = false, isFreshRender = false) {
        // Use draft-ready content (with rewritten file URLs) when available.
        // Only push content into the editor on a fresh render — otherwise an
        // in-progress edit would be replaced with whatever the server last
        // saw, which is the bug class teachers were repeatedly hitting.
        if (isFreshRender) {
            if (state.grade && state.grade.feedbackdraft !== undefined) {
                this._updateFeedbackContent(state.grade.feedbackdraft, true);
            } else if (state.grade) {
                this._updateFeedbackContent(state.grade.feedback || '', true);
            }
        }

        // Toggle feedback display/edit mode.
        // Reset editing flag — _renderGrade fires on student switch and after save.
        if (isFreshRender) {
            this._editingFeedback = false;
            this._feedbackDeleted = false;
        } else if (this._isWritingFeedback()) {
            // A save (often an automatic one, for a score) landed while the teacher
            // writes: the editor must not turn into the saved card under their hands.
            this._editingFeedback = true;
        } else if (this._collapseFeedbackAfterSave) {
            // A save the teacher started while re-editing existing feedback has
            // landed (state now holds the freshly-saved feedback) and they are
            // no longer typing — collapse the editor back to the read-only
            // "saved" card so a re-edit gets the same confirmation a first-time
            // save does. Without this the editor stayed open and the save looked
            // like it had failed.
            this._editingFeedback = false;
        }
        // One-shot — consumed by the first render after the save dispatch.
        this._collapseFeedbackAfterSave = false;
        this._toggleFeedbackMode(state);

        // Auto-expand the overall feedback section:
        // - Always expanded when no rubric/marking guide is present (forceExpand).
        // - Otherwise expanded only if feedback content already exists.
        // A save or another refresh never folds a section the teacher opened.
        const feedbackHtml = state.grade?.feedbackdraft || state.grade?.feedback || '';
        const expand = forceExpand || this._hasMeaningfulFeedback(feedbackHtml);
        if (expand || isFreshRender) {
            this._setFeedbackSectionExpanded(expand);
        }

        // Show late penalty badge extracted from external module feedback (e.g. quizaccess_duedate).
        this._renderLatePenaltyBadge(state);

        // Snapshot the "clean" values for dirty tracking after server data is loaded.
        // On any other render what the teacher typed since stays unsaved: only the end
        // of a save says what was saved (see _saveFinished).
        if (isFreshRender) {
            this._save = null;
        }
        if (isFreshRender || (!this._save && !DirtyTracker.isDirty('grade'))) {
            DirtyTracker.setSnapshot('grade', this._gradeFieldValue());
            DirtyTracker.markClean('grade');
        }
        if (isFreshRender || (!this._save && !DirtyTracker.isDirty('feedback'))) {
            DirtyTracker.setSnapshot('feedback', this._getEditorContent());
            DirtyTracker.markClean('feedback');
        }
    }

    /**
     * What the grade field holds: the grade box, or the scale's menu when there is no box.
     *
     * @return {string}
     */
    _gradeFieldValue() {
        const input = this.getElement(this.selectors.GRADE_INPUT) || this.getElement(this.selectors.SCALE_INPUT);
        return input ? input.value : '';
    }

    /**
     * Everything a save takes from the screen, to tell afterwards what has changed since it was sent.
     *
     * @return {{grade: string, scale: string, advanced: string, feedback: string}}
     */
    _valuesOnScreen() {
        return {
            grade: this._gradeFieldValue(),
            scale: this.getElement(this.selectors.SCALE_INPUT)?.value ?? '',
            advanced: this._collectAdvancedGradingData(),
            feedback: this._getEditorContent(),
        };
    }

    /**
     * A save is over. What it took in is saved; what the teacher changed while it ran is not, and is saved next. When
     * it failed, nothing is: the changes stay marked as unsaved, with their offline copy.
     *
     * @param {object} state Current state.
     */
    _saveFinished(state) {
        const save = this._save;
        const again = this._saveAgain;
        this._save = null;
        this._saveAgain = false;
        this._saveInFlight = false;

        if (save?.outcome.saved) {
            this._settleSave(save, state);
            const changed = DirtyTracker.isDirty('grade') || DirtyTracker.isDirty('feedback');
            if (save.userid === state.currentUser?.id && changed) {
                if (again) {
                    this._handleSaveGrade();
                } else {
                    this._debouncedAutoSave();
                }
            }
        }
        this._afterSave.splice(0).forEach((resolve) => resolve());
    }

    /**
     * Work got through to the server: mark what it held as saved, and leave what changed since as unsaved.
     *
     * @param {object} save The save, from _handleSaveGrade().
     * @param {object} state Current state.
     */
    _settleSave(save, state) {
        const cmid = state.activity?.cmid;
        if (save.userid !== state.currentUser?.id) {
            // The teacher has gone on to another student, whose own values are clean once they are drawn.
            OfflineCache.removeAll(cmid, save.userid);
            return;
        }
        const now = this._valuesOnScreen();
        const settle = (type, unchanged) => {
            DirtyTracker.setSnapshot(type, save.values[type]);
            if (unchanged) {
                DirtyTracker.markClean(type);
                OfflineCache.remove(cmid, save.userid, type);
            } else {
                DirtyTracker.markDirty(type);
            }
        };
        settle('grade', now.grade === save.values.grade && now.scale === save.values.scale
            && now.advanced === save.values.advanced);
        settle('feedback', now.feedback === save.values.feedback);
    }

    /**
     * Toggle between feedback display (read-only banner) and editor mode.
     *
     * @param {object} state Current state.
     */
    _toggleFeedbackMode(state) {
        const display = this.getElement(this.selectors.FEEDBACK_DISPLAY);
        const editorWrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);
        const displayContent = this.getElement(this.selectors.FEEDBACK_DISPLAY_CONTENT);

        if (!display || !editorWrapper) {
            return;
        }

        const feedbackHtml = state.grade?.feedbackdraft || state.grade?.feedback || '';
        const hasFeedback = this._hasMeaningfulFeedback(feedbackHtml);

        if (hasFeedback && !this._editingFeedback) {
            // Display mode: show banner with saved feedback, hide editor.
            display.classList.remove('d-none');
            editorWrapper.classList.add('d-none');
            if (displayContent) {
                // Trust boundary: feedbackHtml is TinyMCE editor output processed through
                // format_text() server-side. innerHTML is intentional to preserve rich formatting.
                displayContent.innerHTML = feedbackHtml;
                // Force browsers to initialise media elements created via innerHTML.
                displayContent.querySelectorAll('audio, video').forEach(el => el.load());
            }
            this._renderLastSaved(state);
        } else {
            // Edit mode: hide banner, show editor.
            display.classList.add('d-none');
            editorWrapper.classList.remove('d-none');
        }
        this._feedbackChanged();
    }

    /**
     * Show when, and by whom, the grade and feedback were last saved, under the saved feedback.
     *
     * @param {object} state Current state.
     */
    async _renderLastSaved(state) {
        const el = this.getElement(this.selectors.FEEDBACK_LAST_SAVED);
        if (!el) {
            return;
        }
        const time = parseInt(state.grade?.timegraded, 10) || 0;
        const name = state.grade?.gradername || '';
        const token = time + '|' + name;
        el.dataset.token = token;
        if (!time) {
            el.classList.add('d-none');
            el.textContent = '';
            return;
        }
        const pending = new Pending('local_unifiedgrader/marking_panel:lastsaved');
        try {
            const [when] = await UserDate.get([{
                timestamp: time,
                format: await getString('strftimedatetimeshort', 'core_langconfig'),
            }]);
            const text = name
                ? await getString('feedback_lastsaved_by', 'local_unifiedgrader', {time: when, name})
                : await getString('feedback_lastsaved', 'local_unifiedgrader', when);
            // A newer student or save may have rendered while the strings loaded.
            if (el.dataset.token === token) {
                el.textContent = text;
                el.classList.remove('d-none');
            }
        } catch {
            el.classList.add('d-none');
        } finally {
            pending.resolve();
        }
    }

    /**
     * Check whether feedback HTML contains meaningful content.
     *
     * @param {string} html The feedback HTML.
     * @return {boolean} True if there is non-empty text or multimedia content.
     */
    _hasMeaningfulFeedback(html) {
        if (!html) {
            return false;
        }
        // Multimedia elements (audio/video recordings, images, embeds) count as meaningful.
        if (/<(audio|video|img|object|embed|iframe)\b/i.test(html)) {
            return true;
        }
        // Strip HTML tags and check for non-whitespace content.
        const text = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
        return text.length > 0;
    }

    /**
     * Whether the TinyMCE overall-feedback editor currently has focus. Used to
     * avoid collapsing the editor to the saved card while the teacher is still
     * typing (e.g. a background rubric save lands mid-edit).
     *
     * @return {boolean} True when the feedback editor is focused.
     */
    _isFeedbackEditorFocused() {
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (!textarea) {
            return false;
        }
        const editor = getInstanceForElementId(textarea.id);
        return !!(editor && editor.hasFocus());
    }

    /**
     * Whether the teacher is in the middle of writing the overall feedback: the editor is open, and has the keyboard
     * or holds changes made since the save under way was sent.
     *
     * @return {boolean}
     */
    _isWritingFeedback() {
        const wrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);
        if (!wrapper || wrapper.classList.contains('d-none')) {
            return false;
        }
        return this._isFeedbackEditorFocused()
            || Boolean(this._save && this._getEditorContent() !== this._save.values.feedback);
    }

    /**
     * Handle "Edit" button click on the feedback display banner.
     */
    _handleEditFeedback() {
        this._editingFeedback = true;
        this._feedbackDeleted = false;

        // Ensure the feedback section is expanded.
        this._setFeedbackSectionExpanded(true);

        const display = this.getElement(this.selectors.FEEDBACK_DISPLAY);
        const editorWrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);

        if (display) {
            display.classList.add('d-none');
        }
        if (editorWrapper) {
            editorWrapper.classList.remove('d-none');
        }

        // Re-populate the editor from state — TinyMCE may lose content set while hidden.
        // Force the update: this is an explicit user action (Edit button), not
        // a passive state refresh; we WANT the editor populated.
        const state = this.reactive.state;
        const feedbackHtml = state.grade?.feedbackdraft || state.grade?.feedback || '';
        this._updateFeedbackContent(feedbackHtml, true);

        // Focus the TinyMCE editor after a brief delay (needed after unhiding).
        // Not if a save has started in the meantime: the focus would land after
        // the save, and the post-save collapse to the saved card skips a focused
        // editor, so the editor stayed open as if the save had failed. Pending
        // makes Behat wait for the delay too, which is how it raced the save on
        // a loaded CI runner.
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (textarea) {
            const editor = getInstanceForElementId(textarea.id);
            if (editor) {
                const pending = new Pending('local_unifiedgrader/marking_panel:focusfeedback');
                setTimeout(() => {
                    if (this._editingFeedback && !this._saveInFlight) {
                        editor.focus();
                    }
                    pending.resolve();
                }, 100);
            }
        }
    }

    /**
     * Handle "Delete" button click on the feedback display banner.
     */
    async _handleDeleteFeedback() {
        const confirmMsg = await getString('confirm_delete_feedback', 'local_unifiedgrader');
        if (!window.confirm(confirmMsg)) {
            return;
        }

        // Clear the editor content and save with empty feedback. Force the
        // update: an explicit Delete action should always wipe the editor.
        this._updateFeedbackContent('', true);
        this._feedbackDeleted = true;
        DirtyTracker.markDirty('feedback');
        this._handleSaveGrade();
    }

    /**
     * Render the notes list.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    async _renderNotes({state}) {
        const notesList = this.getElement(this.selectors.NOTES_LIST);
        const noNotes = this.getElement(this.selectors.NO_NOTES);
        if (!notesList) {
            return;
        }

        // State lists are StateMaps (extend Map), not arrays. Convert to array.
        const notes = [...state.notes.values()];

        if (notes.length === 0) {
            // Clear any existing note elements but keep the no-notes message.
            notesList.querySelectorAll('.note-item').forEach(el => el.remove());
            if (noNotes) {
                noNotes.classList.remove('d-none');
            }
            return;
        }

        if (noNotes) {
            noNotes.classList.add('d-none');
        }

        // Clear existing notes.
        notesList.querySelectorAll('.note-item').forEach(el => el.remove());

        // Render each note using the template.
        for (const note of notes) {
            const date = new Date(note.timecreated * 1000);
            const context = {
                id: note.id,
                authorname: note.authorname,
                content: note.content,
                timecreated: date.toLocaleString(),
                canmanagenotes: state.ui.canmanagenotes,
            };

            try {
                const {html} = await Templates.renderForPromise('local_unifiedgrader/note_item', context);
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = html;
                const noteEl = tempDiv.firstElementChild;

                // Attach delete handler.
                const deleteBtn = noteEl.querySelector('[data-action="delete-note"]');
                if (deleteBtn) {
                    deleteBtn.addEventListener('click', () => {
                        this._handleDeleteNote(parseInt(deleteBtn.dataset.noteid, 10));
                    });
                }

                notesList.appendChild(noteEl);
            } catch (error) {
                Notification.exception(error);
            }
        }
    }

    /**
     * Update UI elements based on state changes.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    async _updateUI({state}) {
        const saveBtn = this.getElement(this.selectors.SAVE_GRADE_BTN);
        const wasSaving = this._wasSaving;
        this._wasSaving = Boolean(state.ui.saving);
        if (wasSaving && !state.ui.saving) {
            // A save took in what other plugins filled: their badges no longer apply.
            this._clearCriterionNotes(true);
            this._saveFinished(state);
        }
        this._refreshFillBar(Boolean(state.ui.saving), Boolean(wasSaving));
        if (saveBtn) {
            if (state.ui.saving) {
                saveBtn.disabled = true;
                saveBtn.textContent = await getString('saving', 'local_unifiedgrader');
            } else {
                saveBtn.disabled = false;
                saveBtn.textContent = await getString('savefeedback', 'local_unifiedgrader');
            }
        }
    }

    /**
     * Set the max grade display.
     *
     * @param {object} state Current state.
     */
    _updateMaxGrade(state) {
        const simpleGrade = this.getElement(this.selectors.SIMPLE_GRADE);
        const scaleGrade = this.getElement(this.selectors.SCALE_GRADE);
        const usescale = state.activity?.usescale || false;

        if (usescale && scaleGrade) {
            // Scale-based grading: show dropdown, hide numeric input.
            if (simpleGrade) {
                simpleGrade.classList.add('d-none');
            }
            scaleGrade.classList.remove('d-none');

            // Populate the scale dropdown if not already done.
            const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
            if (scaleInput && scaleInput.options.length <= 1) {
                scaleInput.innerHTML = '';
                const emptyOpt = document.createElement('option');
                emptyOpt.value = '';
                emptyOpt.textContent = '---';
                scaleInput.appendChild(emptyOpt);
                const items = state.activity.scaleitems || [];
                for (const item of items) {
                    const opt = document.createElement('option');
                    opt.value = item.value;
                    opt.textContent = item.label;
                    scaleInput.appendChild(opt);
                }
                scaleInput.addEventListener('change', () => this._debouncedAutoSave());
            }
        } else {
            // Point-based grading: show numeric input, hide dropdown.
            if (scaleGrade) {
                scaleGrade.classList.add('d-none');
            }
            if (simpleGrade) {
                simpleGrade.classList.remove('d-none');
            }
            const maxGradeEl = this.getElement(this.selectors.MAX_GRADE);
            if (maxGradeEl) {
                const maxgrade = state.ui.maxgrade || state.activity?.maxgrade || 100;
                maxGradeEl.textContent = '/ ' + maxgrade;
            }
            const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
            if (gradeInput) {
                gradeInput.max = state.ui.maxgrade || state.activity?.maxgrade || 100;
            }
        }
    }

    /**
     * Update the percentage display next to the grade input.
     */
    _updatePercentage() {
        const percentEl = this.getElement(this.selectors.GRADE_PERCENTAGE);
        if (!percentEl) {
            return;
        }

        // Percentages don't apply to scale-based grading.
        if (this.reactive.state.activity?.usescale) {
            percentEl.textContent = '';
            this._refreshFillBar();
            return;
        }

        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        const rawGrade = gradeInput ? parseFloat(gradeInput.value) : NaN;
        const maxgrade = parseFloat(gradeInput?.max) || 100;

        if (isNaN(rawGrade) || rawGrade < 0) {
            percentEl.textContent = '';
            this._refreshFillBar();
            return;
        }

        // Show the raw grade percentage (before penalties).
        const pct = Math.round((rawGrade / maxgrade) * 100);
        percentEl.textContent = '(' + pct + '%)';
        this._refreshFillBar();
    }

    /**
     * Validate the manual grade input against the activity's maxgrade. Shows
     * an inline error and marks the input invalid when the entered value
     * exceeds the cap; clears the error state otherwise. Skipped for
     * scale-based grading (the dropdown can't produce an out-of-range value)
     * and when there is no numeric maxgrade.
     *
     * Returns true when the current value is acceptable, false when it
     * exceeds the cap. Callers use the return value to refuse save attempts.
     *
     * @return {boolean} Whether the grade is within the allowed range.
     */
    _validateGrade() {
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        const errorEl = this.getElement(this.selectors.GRADE_ERROR);
        if (!gradeInput) {
            return true;
        }
        // Scale-based grading uses the dropdown — nothing to validate here.
        if (this.reactive.state.activity?.usescale) {
            return true;
        }
        const maxgrade = parseFloat(gradeInput.max);
        if (!maxgrade || isNaN(maxgrade)) {
            return true;
        }
        const raw = parseFloat(gradeInput.value);
        // Empty input is fine — it means "no grade entered yet".
        if (isNaN(raw)) {
            gradeInput.classList.remove('is-invalid');
            if (errorEl) {
                errorEl.classList.add('d-none');
                errorEl.textContent = '';
            }
            return true;
        }
        if (raw > maxgrade) {
            gradeInput.classList.add('is-invalid');
            if (errorEl) {
                errorEl.classList.remove('d-none');
                // Re-fetch the localised string each call so a future change
                // to maxgrade picks up the new number — the string includes
                // {$a} for the cap.
                getString('error_grade_exceeds_max', 'local_unifiedgrader', maxgrade)
                    .then((s) => {
                        errorEl.textContent = s;
                        return s;
                    })
                    .catch(() => {
                        errorEl.textContent = 'Cannot exceed ' + maxgrade;
                    });
            }
            return false;
        }
        gradeInput.classList.remove('is-invalid');
        if (errorEl) {
            errorEl.classList.add('d-none');
            errorEl.textContent = '';
        }
        return true;
    }

    /**
     * Update the "Final grade after penalties" display below the penalty badges.
     * Visible only when penalties exist and a grade has been entered.
     */
    _updateFinalGradeDisplay() {
        const displayEl = this.getElement(this.selectors.FINAL_GRADE_DISPLAY);
        if (!displayEl) {
            return;
        }

        // Not applicable for scale-based grading.
        if (this.reactive.state.activity?.usescale) {
            displayEl.classList.add('d-none');
            return;
        }

        this._updateInsideNotes();
        const penalties = this._getPenaltiesArray();
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        let rawGrade = gradeInput ? parseFloat(gradeInput.value) : NaN;
        let maxgrade = parseFloat(gradeInput?.max) || 100;
        if (this.reactive.state.activity?.gradingmode === 'rating') {
            // A rated forum has no grade box: the mark is the ratings aggregate.
            rawGrade = parseFloat(this.reactive.state.grade?.grade);
            maxgrade = parseFloat(this.reactive.state.activity.maxgrade) || 100;
        }

        // Include the external late penalty (quiz duedate plugin / assign penalty framework).
        const latePct = this._getLatePenaltyPct();

        // Calculate total deduction from our penalty table + external late penalty.
        const totalDeduction = this._getTotalPenaltyDeduction(this.reactive.state)
            + (latePct / 100) * maxgrade;

        // Hide if no penalties or no grade entered.
        if ((!penalties.length && !latePct) || isNaN(rawGrade) || rawGrade < 0) {
            displayEl.classList.add('d-none');
            return;
        }

        const finalGrade = Math.max(0, Math.round((rawGrade - totalDeduction) * 100) / 100);
        const finalPct = Math.round((finalGrade / maxgrade) * 100);

        const valueEl = this.getElement(this.selectors.FINAL_GRADE_VALUE);
        const maxEl = this.getElement(this.selectors.FINAL_GRADE_MAX);
        const pctEl = this.getElement(this.selectors.FINAL_GRADE_PERCENTAGE);

        if (valueEl) {
            valueEl.textContent = finalGrade;
        }
        if (maxEl) {
            maxEl.textContent = maxgrade;
        }
        if (pctEl) {
            pctEl.textContent = '(' + finalPct + '%)';
        }

        displayEl.classList.remove('d-none');
    }

    /**
     * Get penalties as a plain array from the reactive state (StateMap → Array).
     *
     * @return {Array} Array of penalty objects.
     */
    _getPenaltiesArray() {
        const penaltiesState = this.reactive.state.penalties;
        if (!penaltiesState) {
            return [];
        }
        // StateMap: convert to array via values().
        if (typeof penaltiesState.values === 'function') {
            return [...penaltiesState.values()];
        }
        // Fallback: already an array.
        if (Array.isArray(penaltiesState)) {
            return penaltiesState;
        }
        return [];
    }

    /**
     * Calculate total penalty deduction in marks.
     *
     * @param {object} state Current reactive state.
     * @return {number} Total marks to deduct.
     */
    _getTotalPenaltyDeduction(state) {
        const penalties = this._getPenaltiesArray();
        if (!penalties.length) {
            return 0;
        }
        const maxgrade = parseFloat(state.ui?.maxgrade || state.activity?.maxgrade) || 100;
        let totalPct = 0;
        penalties.forEach((p) => {
            totalPct += (parseInt(p.percentage, 10) || 0) - this._getInsidePct(p);
        });
        return (totalPct / 100) * maxgrade;
    }

    /**
     * How much of a penalty is already off the mark in the grade field.
     *
     * Marks saved before 2.8.1 were stored with the marker's own penalties taken
     * off. That holds only while the field still has that mark: once it changes,
     * the penalty comes off as usual. The server does the same sum in
     * penalty_manager::inside_percentage().
     *
     * @param {object} p A penalty.
     * @return {number} Percentage of the maximum grade.
     */
    _getInsidePct(p) {
        if (p.insidegrade === null || p.insidegrade === undefined) {
            return 0;
        }
        const mark = parseFloat(this.getElement(this.selectors.GRADE_INPUT)?.value);
        return Math.abs(mark - parseFloat(p.insidegrade)) < 0.005 ? (parseInt(p.insidepercent, 10) || 0) : 0;
    }

    /**
     * Say on a penalty's badge when it is already off the mark in the grade field.
     */
    _updateInsideNotes() {
        const badgesEl = this.getElement(this.selectors.PENALTY_BADGES);
        this._getPenaltiesArray().forEach((p) => {
            const note = badgesEl?.querySelector(`[data-penaltynote="${p.id}"]`);
            if (!note) {
                return;
            }
            const inside = this._getInsidePct(p);
            note.classList.toggle('d-none', !inside);
            if (inside) {
                getString('penalty_inside_mark', 'local_unifiedgrader', inside).then((s) => {
                    note.textContent = s;
                    return s;
                }).catch(() => {
                    note.classList.add('d-none');
                });
            }
        });
    }

    /**
     * Render penalty badges below the grade input and update the popout.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderPenalties() {
        // Tell other plugins, whoever changed them (grader API version 6).
        this.element.closest('.local-unifiedgrader-container')?.dispatchEvent(
            new CustomEvent('local_unifiedgrader:penaltieschanged'),
        );
        const badgesEl = this.getElement(this.selectors.PENALTY_BADGES);
        if (!badgesEl) {
            return;
        }

        // Penalties are not applicable for scale-based grading.
        if (this.reactive.state.activity?.usescale) {
            return;
        }

        const penalties = this._getPenaltiesArray();
        badgesEl.innerHTML = '';

        penalties.forEach((p) => {
            const badge = document.createElement('span');
            if (p.category === 'late') {
                // Late penalties get a red badge — they are auto-managed and not editable.
                badge.className = 'badge bg-danger local-unifiedgrader-penalty-badge';
                badge.textContent = '-' + p.percentage + '% ' + (p.label || 'Late');
                getString('penalty_late_label', 'local_unifiedgrader').then((s) => {
                    badge.textContent = '-' + p.percentage + '% ' + (p.label || s);
                });
            } else {
                badge.className = 'badge bg-warning text-dark local-unifiedgrader-penalty-badge';
                if (p.category === 'wordcount') {
                    badge.textContent = '-' + p.percentage + '% …';
                    getString('penalty_wordcount', 'local_unifiedgrader').then((s) => {
                        badge.textContent = '-' + p.percentage + '% ' + s;
                    });
                } else {
                    badge.textContent = '-' + p.percentage + '% ' + (p.label || 'Other');
                    if (!p.label) {
                        getString('penalty_other', 'local_unifiedgrader').then((s) => {
                            badge.textContent = '-' + p.percentage + '% ' + s;
                        });
                    }
                }
            }
            badgesEl.appendChild(badge);
            if (p.insidegrade !== null && p.insidegrade !== undefined) {
                const note = document.createElement('span');
                note.className = 'small text-muted d-none';
                note.dataset.penaltynote = p.id;
                badgesEl.appendChild(note);
            }
        });

        // Re-append the late penalty badge from external modules (e.g. quizaccess_duedate)
        // since innerHTML cleared it. This is separate from the 'late' category above.
        this._renderLatePenaltyBadge(this.reactive.state);

        // Update the popout if it's open.
        if (this._penaltyPopout) {
            this._penaltyPopout.updatePenalties(penalties);
        }

        // Recalculate percentage and final grade displays with updated penalties.
        this._updatePercentage();
        this._updateFinalGradeDisplay();

        // Update the penalties button to indicate active penalties.
        const penaltyBtn = this.getElement(this.selectors.TOGGLE_PENALTIES);
        if (penaltyBtn) {
            if (penalties.length > 0) {
                penaltyBtn.classList.remove('btn-outline-secondary');
                penaltyBtn.classList.add('btn-warning', 'text-dark');
            } else {
                penaltyBtn.classList.remove('btn-warning', 'text-dark');
                penaltyBtn.classList.add('btn-outline-secondary');
            }
        }
    }

    /**
     * Wire up the academic-integrity referral controls.
     *
     * The whole section is server-gated on the refer capability, so all
     * elements are optional — bail quietly when the section is absent.
     */
    _initReferralControls() {
        const section = this.getElement(this.selectors.REFERRAL_SECTION);
        if (!section) {
            return;
        }

        const referBtn = this.getElement(this.selectors.REFER_BTN);
        const form = this.getElement(this.selectors.REFERRAL_FORM);
        const noteInput = this.getElement(this.selectors.REFERRAL_NOTE);
        const confirmBtn = this.getElement(this.selectors.REFERRAL_CONFIRM);
        const cancelBtn = this.getElement(this.selectors.REFERRAL_CANCEL);
        const resolveBtn = this.getElement(this.selectors.REFERRAL_RESOLVE);

        // Remember the grade-pane home so the control can be moved back when a
        // student has no plagiarism links (or the report form is disabled), and
        // capture the standalone button label for the same case. Guard the
        // capture so it records the true home even if _renderPlagiarism has
        // already relocated the node into the plagiarism actions host.
        const actions = this.getElement(this.selectors.PLAGIARISM_ACTIONS);
        if (!this._referralHomeParent && (!actions || section.parentNode !== actions)) {
            this._referralHomeParent = section.parentNode;
        }
        const labelEl = this.getElement(this.selectors.REFER_LABEL);
        if (labelEl) {
            this._referLabel = labelEl.textContent;
        }

        if (referBtn && form) {
            referBtn.addEventListener('click', (e) => {
                e.preventDefault();
                // In the plagiarism pane, when a report form is configured, this
                // is the single combined button: one click flags the submission
                // AND opens the report form, guarded by a confirm so an
                // accidental click can be cancelled. Without a report form (or in
                // its grade-pane home) it keeps the inline note → confirm flow so
                // a reason can still be recorded.
                const st = this.reactive.state;
                const formEnabled = !!(st.ui.enableReportForm && st.ui.reportFormUrl);
                if (this._referralHosted === 'plagiarism' && formEnabled) {
                    this._handleCombinedReferral();
                    return;
                }
                form.classList.remove('d-none');
                referBtn.classList.add('d-none');
                if (noteInput) {
                    noteInput.value = '';
                    noteInput.focus();
                }
            });
        }

        if (cancelBtn && form && referBtn) {
            cancelBtn.addEventListener('click', (e) => {
                e.preventDefault();
                form.classList.add('d-none');
                referBtn.classList.remove('d-none');
            });
        }

        if (confirmBtn) {
            confirmBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const state = this.reactive.state;
                const note = noteInput ? noteInput.value.trim() : '';
                // Set the review flag (pauses the grading-turnaround clock).
                this.reactive.dispatch('refer', state.activity.cmid, state.currentUser.id, note);
                // The referral does not replace the academic-impropriety report
                // form: when that form is enabled, also send the teacher to it with
                // the case details prefilled. Opened synchronously within the click
                // gesture (and before the async dispatch resolves) so it is not
                // treated as a blocked pop-up.
                if (state.ui.enableReportForm && state.ui.reportFormUrl) {
                    window.open(this._buildReportUrl(state), '_blank', 'noopener');
                }
            });
        }

        if (resolveBtn) {
            resolveBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const open = this._getOpenReferral();
                if (!open) {
                    return;
                }
                const state = this.reactive.state;
                this.reactive.dispatch(
                    'resolveReferral',
                    state.activity.cmid,
                    state.currentUser.id,
                    open.id,
                    'cleared',
                );
            });
        }
    }

    /**
     * Render the integrity-referral control based on current referral state.
     *
     * Shows the "Mark resolved" status when an open referral exists, otherwise
     * the "Refer for integrity review" button.
     */
    _renderReferral() {
        const section = this.getElement(this.selectors.REFERRAL_SECTION);
        if (!section) {
            return;
        }

        const referBtn = this.getElement(this.selectors.REFER_BTN);
        const form = this.getElement(this.selectors.REFERRAL_FORM);
        const status = this.getElement(this.selectors.REFERRAL_STATUS);
        const open = this._getOpenReferral();

        // Collapse the inline note form on every state change.
        if (form) {
            form.classList.add('d-none');
        }

        if (open) {
            if (referBtn) {
                referBtn.classList.add('d-none');
            }
            if (status) {
                status.classList.remove('d-none');
            }
        } else {
            if (referBtn) {
                referBtn.classList.remove('d-none');
            }
            if (status) {
                status.classList.add('d-none');
            }
        }
    }

    /**
     * Combined academic-integrity action, used when the referral control is
     * hosted in the plagiarism pane: a single click flags the submission for
     * review (pausing the turnaround clock) AND opens the prefilled report
     * form. A confirm() guards against an accidental click so the teacher can
     * cancel before anything happens.
     *
     * Kept fully synchronous (the confirm string is pre-fetched in create())
     * so the window.open() for the report form runs inside the click gesture
     * and is not treated as a blocked pop-up.
     */
    _handleCombinedReferral() {
        if (!window.confirm(this._referConfirmMsg)) {
            return;
        }
        const state = this.reactive.state;
        // Flag for review. No inline note here — the report form captures the
        // case details, and the open-referral status still offers "Mark
        // resolved" as a follow-up undo.
        this.reactive.dispatch('refer', state.activity.cmid, state.currentUser.id, '');
        if (state.ui.enableReportForm && state.ui.reportFormUrl) {
            window.open(this._buildReportUrl(state), '_blank', 'noopener');
        }
    }

    /**
     * Move the academic-integrity referral control between its grade-pane home
     * and the plagiarism pane.
     *
     * When a submission has plagiarism links and the report form is enabled, a
     * single combined button is surfaced inside the plagiarism card so the
     * teacher sees one button (not a separate "report" link plus a "refer"
     * button). Otherwise the control lives in the grade pane with its
     * inline-note flow.
     *
     * The same DOM node is relocated (not re-created), so its wired listeners
     * and open/resolve lifecycle keep working in either location.
     *
     * @param {string} host Either 'plagiarism' or 'grade'.
     */
    _setReferralHost(host) {
        const section = this.getElement(this.selectors.REFERRAL_SECTION);
        if (!section) {
            // No refer capability — there is no control to relocate.
            return;
        }
        const actions = this.getElement(this.selectors.PLAGIARISM_ACTIONS);
        // Capture the original grade-pane parent the first time, before any move.
        if (!this._referralHomeParent && (!actions || section.parentNode !== actions)) {
            this._referralHomeParent = section.parentNode;
        }
        const labelEl = this.getElement(this.selectors.REFER_LABEL);
        const referBtn = this.getElement(this.selectors.REFER_BTN);

        if (host === 'plagiarism' && actions) {
            if (section.parentNode !== actions) {
                actions.appendChild(section);
            }
            this._referralHosted = 'plagiarism';
            // "Report academic impropriety" when a report form will open on
            // click; plain "Refer for integrity review" when there is no form
            // (the button only flags, via the inline-note flow).
            if (labelEl) {
                const st = this.reactive.state;
                const formEnabled = !!(st.ui.enableReportForm && st.ui.reportFormUrl);
                labelEl.textContent = formEnabled ? this._reportButtonLabel : this._referLabel;
            }
            // Full width to match the plagiarism card's report-button styling.
            if (referBtn) {
                referBtn.classList.add('w-100');
            }
        } else {
            if (this._referralHomeParent && section.parentNode !== this._referralHomeParent) {
                this._referralHomeParent.appendChild(section);
            }
            this._referralHosted = 'grade';
            if (labelEl) {
                labelEl.textContent = this._referLabel;
            }
            if (referBtn) {
                referBtn.classList.remove('w-100');
            }
        }
    }

    /**
     * Build the plain "report academic impropriety" link shown in the
     * plagiarism pane for teachers who can open the report form but lack the
     * refer capability (so they still get the form, just not the flag).
     *
     * @param {object} state Current reactive state.
     * @return {string} HTML for the report link.
     */
    _buildReportLinkHtml(state) {
        const reportUrl = this._buildReportUrl(state);
        return '<div class="mt-2 pt-2 border-top">'
            + '<a href="' + this._escapeHtml(reportUrl) + '" target="_blank" rel="noopener"'
            + ' class="btn btn-sm btn-outline-danger w-100">'
            + '<i class="fa fa-flag me-1"></i>'
            + this._escapeHtml(this._reportButtonLabel)
            + '</a></div>';
    }

    /**
     * Get referrals as a plain array from the reactive state (StateMap → Array).
     *
     * @return {Array} Array of referral objects.
     */
    _getReferralsArray() {
        const referralsState = this.reactive.state.referrals;
        if (!referralsState) {
            return [];
        }
        if (typeof referralsState.values === 'function') {
            return [...referralsState.values()];
        }
        if (Array.isArray(referralsState)) {
            return referralsState;
        }
        return [];
    }

    /**
     * Get the open referral for the current student, if any.
     *
     * @return {object|null}
     */
    _getOpenReferral() {
        return this._getReferralsArray().find((r) => r.status === 'open') || null;
    }

    /**
     * Show a read-only badge for late penalties applied externally.
     *
     * For quizzes: penalty from the quizaccess_duedate plugin.
     * For assignments: penalty from Moodle core's penalty framework (assign_grades.penalty).
     *
     * Uses the backend-provided latepenaltypct as the primary source.
     * Falls back to parsing the feedback text for the penalty format.
     *
     * @param {object} state Current state.
     */
    _renderLatePenaltyBadge(state) {
        const badgesEl = this.getElement(this.selectors.PENALTY_BADGES);
        if (!badgesEl) {
            return;
        }

        // Remove any existing late penalty badge before re-rendering.
        badgesEl.querySelectorAll('[data-penalty="late"]').forEach((el) => el.remove());

        // Not applicable for scale-based grading.
        if (state.activity?.usescale) {
            return;
        }

        const penaltyPct = this._getLatePenaltyPct();
        if (!penaltyPct) {
            return;
        }

        const badge = document.createElement('span');
        badge.className = 'badge bg-danger local-unifiedgrader-penalty-badge';
        badge.dataset.penalty = 'late';
        badge.textContent = '-' + penaltyPct + '% Late';
        badge.title = '';
        getString('penalty_late_label', 'local_unifiedgrader').then((s) => {
            badge.textContent = '-' + penaltyPct + '% ' + s;
        });
        getString('penalty_late_applied', 'local_unifiedgrader', penaltyPct).then((s) => {
            badge.title = s;
        });
        badgesEl.appendChild(badge);
    }

    /**
     * Get the late penalty percentage from the backend.
     *
     * For quizzes: calculated from the quizaccess_duedate plugin.
     * For assignments: read from Moodle core's penalty framework (assign_grades.penalty).
     *
     * Checks latepenaltypct from the backend first, then falls back to
     * parsing the gradebook feedback text for the penalty format.
     *
     * @return {number} Penalty percentage (0 if none).
     */
    _getLatePenaltyPct() {
        const state = this.reactive.state;

        // From Moodle 5.3 the late penalty is one of the plugin's own penalty
        // rows, already listed and counted with the others. Reading an external
        // figure too (or old "Late penalty of N% applied" feedback text) would
        // count it twice. Not set for an assignment Moodle itself still penalises:
        // there is no row then, and Moodle's figure is the one to show.
        if (state.activity?.latepenaltyisrow) {
            return 0;
        }

        // If the submission is no longer late (e.g. extension granted after submission),
        // suppress the penalty badge even if assign_grades.penalty is still set.
        // Use the canonical submittedat so this matches what the late
        // indicator badge above and the server-side islate flag agree on.
        const duedate = state.submission?.effectiveduedate || state.activity?.duedate || 0;
        const submitted = state.submission?.submittedat
            || state.submission?.timemodified
            || state.submission?.timecreated
            || 0;
        if (duedate && submitted && submitted <= duedate) {
            return 0;
        }

        let pct = parseInt(state.grade?.latepenaltypct, 10) || 0;
        if (!pct) {
            const feedback = state.grade?.feedback || '';
            if (feedback) {
                const match = feedback.match(/Late penalty of (\d+)% applied/i);
                if (match) {
                    pct = parseInt(match[1], 10);
                }
            }
        }
        return pct;
    }

    /**
     * Expand or collapse the overall feedback section.
     *
     * @param {boolean} expand True to expand, false to collapse.
     */
    _setFeedbackSectionExpanded(expand) {
        const section = this.getElement(this.selectors.OVERALL_FEEDBACK_SECTION);
        if (!section) {
            return;
        }
        const header = section.querySelector('[data-bs-toggle="collapse"]');
        const collapseEl = this.getElement(this.selectors.FEEDBACK_COLLAPSE);
        if (!header || !collapseEl) {
            return;
        }

        if (expand) {
            collapseEl.classList.add('show');
            header.classList.remove('collapsed');
            header.setAttribute('aria-expanded', 'true');
        } else {
            collapseEl.classList.remove('show');
            header.classList.add('collapsed');
            header.setAttribute('aria-expanded', 'false');
        }
    }

    /**
     * Render the rubric or marking guide section.
     *
     * @param {object} state Current state.
     * @param {boolean} isFreshRender Whether the active student just changed (or this is the
     *                                initial render). Only then do we apply server-side fill
     *                                values to existing inputs; otherwise the rubric/guide DOM
     *                                is left untouched so in-progress edits survive saves.
     */
    _renderAdvancedGrading(state, isFreshRender = false) {
        const section = this.getElement(this.selectors.RUBRIC_SECTION);
        if (!section) {
            return;
        }

        // Badges another plugin put on criteria belong to the student they were filled for.
        if (isFreshRender) {
            this._clearCriterionNotes(false);
        }

        // Suppress focusout auto-save during re-rendering. Without this,
        // destroying a focused textarea via innerHTML triggers focusout →
        // auto-save → re-render → focusout loop.
        this._suppressAutoSave = true;
        // Edits still waiting to be saved for the student on screen stay waiting.
        if (isFreshRender && this._autoSaveTimer) {
            clearTimeout(this._autoSaveTimer);
            this._autoSaveTimer = null;
        }

        // Parse the grading definition.
        let definition = null;
        if (state.grade?.gradingdefinition) {
            try {
                definition = JSON.parse(state.grade.gradingdefinition);
            } catch {
                // Ignore parse errors.
            }
        }

        if (!definition || !definition.criteria || definition.criteria.length === 0) {
            section.classList.add('d-none');
            this._gradingDefinition = null;
            this._suppressAutoSave = false;
            return;
        }

        this._gradingDefinition = definition;

        // Parse existing fill data.
        let fillData = null;
        if (state.grade?.rubricdata) {
            try {
                fillData = JSON.parse(state.grade.rubricdata);
            } catch {
                // Ignore parse errors.
            }
        }

        // Set title. Quizzes don't use a rubric/marking guide as such — the
        // pane just lists the manually-marked questions — so label it plainly
        // for quizmanual rather than the misleading "Marking guide".
        const titleEl = this.getElement(this.selectors.RUBRIC_TITLE);
        if (titleEl) {
            let titlekey = 'markingguide';
            let titlefallback = 'Marking guide';
            if (definition.method === 'rubric_ranges') {
                titlekey = 'rangedrubric';
                titlefallback = 'Ranged rubric';
            } else if (definition.method === 'rubric') {
                titlekey = 'rubric';
                titlefallback = 'Rubric';
            } else if (definition.method === 'quizmanual') {
                titlekey = 'manuallymarkedquestions';
                titlefallback = 'Manually marked questions';
            }
            getString(titlekey, 'local_unifiedgrader')
                .then((s) => {
                    titleEl.textContent = s;
                    return s;
                })
                .catch(() => {
                    titleEl.textContent = titlefallback;
                });
        }

        // Render based on method.
        if (definition.method === 'rubric' || definition.method === 'rubric_ranges') {
            this._renderRubric(definition, fillData, isFreshRender);
        } else if (definition.method === 'guide' || definition.method === 'quizmanual') {
            this._renderGuide(definition, fillData, isFreshRender, this._getQuestionCommentDrafts(state, definition));
        }

        section.classList.remove('d-none');
        this._suppressAutoSave = false;

        // Nobody to grade: the definition came with the page so a course
        // builder can check it. Show it, but nothing in it can be used.
        if (!state.currentUser?.id) {
            this._showGradingPreview();
        } else {
            this._clearGradingPreview();
        }
    }

    /**
     * Make the rubric or marking guide a read-only preview, for a page with no
     * student to grade. Disables its controls, the grade box and the save
     * button, and says why above the criteria.
     */
    _showGradingPreview() {
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        if (!body || body.querySelector('[data-region="grading-preview-note"]')) {
            return;
        }
        body.querySelectorAll('button, input, select, textarea').forEach((el) => {
            el.disabled = true;
        });
        const note = document.createElement('div');
        note.className = 'alert alert-info small m-2';
        note.dataset.region = 'grading-preview-note';
        getString('gradingpreview', 'local_unifiedgrader').then((s) => {
            note.textContent = s;
            return s;
        }).catch(() => {});
        body.prepend(note);

        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput) {
            gradeInput.disabled = true;
        }
        const saveBtn = this.getElement(this.selectors.SAVE_GRADE_BTN);
        if (saveBtn) {
            saveBtn.disabled = true;
        }
    }

    /**
     * Undo the read-only preview once a student is open, e.g. after switching
     * from an empty group. The rubric may be reused as it is, so its controls
     * would otherwise stay disabled.
     */
    _clearGradingPreview() {
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        const note = body?.querySelector('[data-region="grading-preview-note"]');
        if (!note) {
            return;
        }
        note.remove();
        body.querySelectorAll('button, input, select, textarea').forEach((el) => {
            el.disabled = false;
        });
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput) {
            gradeInput.disabled = false;
        }
        const saveBtn = this.getElement(this.selectors.SAVE_GRADE_BTN);
        if (saveBtn) {
            saveBtn.disabled = false;
        }
    }

    /**
     * Render a rubric with selectable levels.
     *
     * @param {object} definition Grading definition.
     * @param {object} fillData Current fill data.
     * @param {boolean} isFreshRender Initial render or student switch — only then are server-side
     *                                selections applied to the DOM. Other render triggers leave
     *                                already-rendered selection buttons alone.
     */
    _renderRubric(definition, fillData, isFreshRender = false) {
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        if (!body) {
            return;
        }

        // Build a map of current selections from fill data.
        const currentFill = {};
        if (fillData?.criteria) {
            for (const [critId, critData] of Object.entries(fillData.criteria)) {
                if (critData.levelid) {
                    currentFill[critId] = {
                        levelid: parseInt(critData.levelid, 10),
                        // Ranged criteria store the marker's awarded score
                        // separately from the level they picked.
                        grade: (critData.grade !== undefined && critData.grade !== null
                                && critData.grade !== '')
                            ? parseFloat(critData.grade)
                            : null,
                    };
                }
            }
        }

        // If the criterion set already matches the DOM, do nothing on non-fresh
        // renders. The teacher's selection lives in _rubricSelections and in
        // the DOM; the server view will catch up on the next autosave.
        const existingButtons = body.querySelectorAll('button[data-criterionid][data-levelid]');
        if (existingButtons.length > 0) {
            const existingCriterionIds = new Set(
                Array.from(existingButtons).map((el) => String(el.dataset.criterionid)),
            );
            const newCriterionIds = new Set(definition.criteria.map((c) => String(c.id)));
            const sameStructure = existingCriterionIds.size === newCriterionIds.size
                && [...existingCriterionIds].every((id) => newCriterionIds.has(id));
            if (sameStructure) {
                if (isFreshRender) {
                    this._updateRubricSelections(body, definition, currentFill);
                }
                return;
            }
        }

        // Full rebuild path.
        body.innerHTML = '';
        this._rubricSelections = {};
        this._rangedControls = {};

        definition.criteria.forEach((criterion) => {
            const row = document.createElement('div');
            row.className = 'border-bottom p-3';
            row.dataset.criterionrow = criterion.id;

            // Criterion description.
            const desc = document.createElement('div');
            desc.className = 'fw-bold small mb-2';
            desc.textContent = criterion.description;
            row.appendChild(desc);

            // Levels as selectable buttons.
            const levelContainer = document.createElement('div');
            levelContainer.className = 'd-flex flex-wrap gap-1';

            // A ranged criterion is marked against a band: the teacher picks a
            // level and then enters the actual score inside that band. That
            // entered score -- not the level's own score -- is what
            // gradingform_rubric_ranges_instance::get_grade() sums.
            const isRanged = Boolean(criterion.isranged);
            const fill = currentFill[criterion.id] || null;

            criterion.levels.forEach((level) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.dataset.criterionid = criterion.id;
                btn.dataset.levelid = level.id;
                btn.dataset.score = level.score;

                const isSelected = fill && fill.levelid === level.id;
                btn.className = 'btn btn-sm text-start p-2 border '
                    + (isSelected ? 'btn-primary' : 'btn-outline-secondary');

                if (isSelected) {
                    this._rubricSelections[criterion.id] = {
                        levelid: level.id,
                        score: isRanged ? (fill.grade ?? 0) : level.score,
                        grade: isRanged ? fill.grade : null,
                    };
                }

                const scoreSpan = document.createElement('div');
                scoreSpan.className = 'fw-bold small';
                scoreSpan.textContent = (isRanged && level.rangelabel)
                    ? level.rangelabel
                    : level.score + ' pts';

                const defSpan = document.createElement('div');
                defSpan.className = 'small';
                defSpan.style.fontSize = '0.75rem';
                defSpan.textContent = level.definition;

                btn.appendChild(scoreSpan);
                btn.appendChild(defSpan);

                btn.addEventListener('click', () => {
                    this._selectRubricLevel(criterion.id, level.id, level.score, levelContainer, isRanged);
                });

                levelContainer.appendChild(btn);
            });

            // Ranged criteria are marked on a continuous 0..points scale. The
            // slider and the number box are two views of the same value, and
            // the value alone decides which level (band) is selected -- so an
            // "out of band" score cannot occur.
            if (isRanged) {
                this._renderRangedControls(criterion, row, levelContainer, fill);
            }

            // Comment library icon for this criterion.
            const clibBtn = document.createElement('button');
            clibBtn.type = 'button';
            clibBtn.className = 'btn btn-link btn-sm p-0 text-muted mt-1';
            clibBtn.dataset.action = 'toggle-comment-library';
            clibBtn.title = 'Comment Library';
            getString('clib_title', 'local_unifiedgrader').then((s) => {
                clibBtn.title = s;
                return s;
            }).catch(() => {});
            clibBtn.innerHTML = '<i class="fa fa-commenting" aria-hidden="true"></i>';
            clibBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                this._clibPopout.toggle(clibBtn);
            });

            if (!isRanged) {
                row.appendChild(levelContainer);
            }
            row.appendChild(clibBtn);
            body.appendChild(row);
        });

        this._updateRubricTotal();
    }

    /**
     * Derive the score bands of a ranged criterion.
     *
     * Levels arrive sorted ascending. Band n runs from one point above the
     * previous level's score up to this level's score; the first band opens at
     * zero. This mirrors gradingform_rubric_ranges_renderer::display_range_score().
     *
     * @param {object} criterion Criterion from the grading definition.
     * @return {Array<object>} Bands as {levelid, start, end, definition}.
     */
    _bandsForCriterion(criterion) {
        const levels = criterion.levels || [];
        return levels.map((level, index) => ({
            levelid: level.id,
            start: index === 0 ? 0 : (parseFloat(levels[index - 1].score) || 0) + 1,
            end: parseFloat(level.score) || 0,
            definition: level.definition,
        }));
    }

    /**
     * Find the band a score falls in.
     *
     * Values above the top band clamp to it, which is what makes the slider and
     * the level buttons impossible to disagree.
     *
     * @param {Array<object>} bands Bands from _bandsForCriterion.
     * @param {number} value Score.
     * @return {object|null} The matching band.
     */
    _bandForValue(bands, value) {
        if (!bands.length) {
            return null;
        }
        for (const band of bands) {
            if (value >= band.start && value <= band.end) {
                return band;
            }
        }
        return value > bands[bands.length - 1].end ? bands[bands.length - 1] : bands[0];
    }

    /**
     * Build the slider + number box for a ranged criterion.
     *
     * @param {object} criterion Criterion from the grading definition.
     * @param {HTMLElement} row The criterion row.
     * @param {HTMLElement} levelContainer The level-button container.
     * @param {object|null} fill Existing fill for this criterion.
     */
    _renderRangedControls(criterion, row, levelContainer, fill) {
        const bands = this._bandsForCriterion(criterion);
        const maxPoints = Math.max(0, Math.round(parseFloat(criterion.points) || 0));

        const wrap = document.createElement('div');
        wrap.className = 'ug-ranged mt-2';

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'form-range ug-ranged-slider';
        slider.min = '0';
        slider.max = String(maxPoints);
        slider.step = '1';
        slider.id = 'ug-ranged-slider-' + criterion.id;
        slider.dataset.criterionid = criterion.id;
        slider.dataset.region = 'ranged-slider';
        // Colour the track by band so the rubric's structure is visible at a
        // glance. Colour is decorative: the band name is always shown as text.
        // Bootstrap paints .form-range's track itself, so the gradient travels
        // as a custom property that styles.css applies to the track pseudo-elements.
        slider.style.setProperty('--ug-band-gradient', this._bandGradient(bands, maxPoints));

        const number = document.createElement('input');
        number.type = 'number';
        number.className = 'form-control form-control-sm ug-ranged-number';
        number.min = '0';
        number.max = String(maxPoints);
        number.step = '1';
        number.id = 'ug-ranged-number-' + criterion.id;
        number.dataset.criterionid = criterion.id;
        number.dataset.region = 'ranged-grade';
        number.setAttribute('aria-label', 'Score');

        const maxLabel = document.createElement('span');
        maxLabel.className = 'small text-muted text-nowrap';
        maxLabel.textContent = '/ ' + maxPoints;

        const bandLabel = document.createElement('span');
        bandLabel.className = 'small text-muted ug-ranged-band';
        bandLabel.dataset.region = 'ranged-band';

        const numberWrap = document.createElement('div');
        numberWrap.className = 'd-flex align-items-center gap-1 ug-ranged-number-wrap';
        numberWrap.appendChild(number);
        numberWrap.appendChild(maxLabel);

        const controls = document.createElement('div');
        controls.className = 'd-flex align-items-center gap-2 mt-1';
        controls.appendChild(slider);
        controls.appendChild(numberWrap);

        wrap.appendChild(controls);
        wrap.appendChild(bandLabel);

        row.appendChild(levelContainer);
        row.appendChild(wrap);

        this._rangedControls[criterion.id] = {
            slider,
            number,
            bandLabel,
            bands,
            maxPoints,
            levelContainer,
        };

        // Drag the slider: live feedback, save on release.
        slider.addEventListener('input', () => {
            this._applyRangedValue(criterion.id, slider.value, {save: false});
        });
        slider.addEventListener('change', () => {
            this._applyRangedValue(criterion.id, slider.value, {save: true});
        });
        number.addEventListener('input', () => {
            this._applyRangedValue(criterion.id, number.value, {save: false, skipNumber: true});
        });
        number.addEventListener('change', () => {
            this._applyRangedValue(criterion.id, number.value, {save: true});
        });

        const initial = (fill && fill.grade !== null && fill.grade !== undefined) ? fill.grade : null;
        this._syncRangedControls(criterion.id, initial);
    }

    /**
     * The colour of a band on the slider track.
     *
     * A sequential alpha ramp over one hue: weakest band lightest, strongest
     * darkest. Bands are ordinal, so a single-hue ramp is the honest encoding
     * and stays colour-blind safe.
     *
     * @param {number} index Band index, ascending.
     * @param {number} count Total bands.
     * @return {string} An rgba() colour.
     */
    _bandColour(index, count) {
        const alpha = 0.18 + (0.62 * (count <= 1 ? 1 : index / (count - 1)));
        return 'rgba(var(--bs-primary-rgb, 13, 110, 253), ' + alpha.toFixed(2) + ')';
    }

    /**
     * Build the CSS gradient that colours a slider track by band.
     *
     * Boundaries sit half a point past each band's top so a single-value band
     * (for example "0 to 0") still shows as a visible sliver.
     *
     * @param {Array<object>} bands Bands from _bandsForCriterion.
     * @param {number} maxPoints Criterion maximum.
     * @return {string} A linear-gradient value.
     */
    _bandGradient(bands, maxPoints) {
        if (!bands.length || maxPoints <= 0) {
            return '';
        }
        const stops = [];
        let prev = 0;
        bands.forEach((band, index) => {
            const colour = this._bandColour(index, bands.length);
            const upper = index === bands.length - 1
                ? 100
                : Math.min(100, ((band.end + 0.5) / maxPoints) * 100);
            stops.push(colour + ' ' + prev.toFixed(2) + '%', colour + ' ' + upper.toFixed(2) + '%');
            prev = upper;
        });
        return 'linear-gradient(to right, ' + stops.join(', ') + ')';
    }

    /**
     * Apply a score to a ranged criterion: sync slider, box, band label and the
     * selected level button, then record the selection.
     *
     * @param {number} criterionId Criterion ID.
     * @param {string|number} rawValue The new score ('' clears it).
     * @param {object} opts Options: save (autosave), skipNumber (leave the box alone while typing).
     */
    _applyRangedValue(criterionId, rawValue, opts = {}) {
        const ctrl = this._rangedControls[criterionId];
        if (!ctrl) {
            return;
        }

        let value = rawValue === '' || rawValue === null ? null : parseFloat(rawValue);
        if (value !== null && (isNaN(value) || value < 0)) {
            value = 0;
        }
        if (value !== null && value > ctrl.maxPoints) {
            value = ctrl.maxPoints;
        }

        this._syncRangedControls(criterionId, value, opts.skipNumber);

        const band = value === null ? null : this._bandForValue(ctrl.bands, value);
        if (band) {
            this._rubricSelections[criterionId] = {
                levelid: band.levelid,
                score: value,
                grade: value,
            };
        } else {
            delete this._rubricSelections[criterionId];
        }

        this._updateRubricTotal();
        DirtyTracker.markDirty('grade');
        if (opts.save !== false) {
            this._debouncedAutoSave();
        }
    }

    /**
     * Push a score into a ranged criterion's controls without recording it.
     *
     * @param {number} criterionId Criterion ID.
     * @param {number|null} value The score, or null when unset.
     * @param {boolean} skipNumber Leave the number box alone (it is being typed in).
     */
    _syncRangedControls(criterionId, value, skipNumber = false) {
        const ctrl = this._rangedControls[criterionId];
        if (!ctrl) {
            return;
        }

        const hasValue = value !== null && value !== undefined && !isNaN(value);
        ctrl.slider.value = String(hasValue ? value : 0);
        if (!skipNumber) {
            ctrl.number.value = hasValue ? String(value) : '';
        }

        const band = hasValue ? this._bandForValue(ctrl.bands, value) : null;
        ctrl.bandLabel.textContent = band ? band.definition : '';
        ctrl.slider.setAttribute(
            'aria-valuetext',
            hasValue ? value + ' — ' + (band ? band.definition : '') : 'Not marked',
        );

        // Keep the level buttons in step with the score.
        ctrl.levelContainer.querySelectorAll('button[data-levelid]').forEach((btn) => {
            const isActive = band && parseInt(btn.dataset.levelid, 10) === band.levelid;
            btn.className = 'btn btn-sm text-start p-2 border '
                + (isActive ? 'btn-primary' : 'btn-outline-secondary');
        });
    }

    /**
     * Handle clicking a rubric level.
     *
     * @param {number} criterionId Criterion ID.
     * @param {number} levelId Level ID.
     * @param {number} score Level score.
     * @param {HTMLElement} container The level button container.
     */
    _selectRubricLevel(criterionId, levelId, score, container, isRanged = false, save = true) {
        if (isRanged) {
            // Picking a band awards its top score; the teacher then adjusts
            // down with the slider or the number box. Keep an existing score if
            // it already sits inside the band they clicked.
            const ctrl = this._rangedControls[criterionId];
            const band = ctrl ? ctrl.bands.find((b) => b.levelid === levelId) : null;
            if (band) {
                const existing = this._rubricSelections[criterionId];
                const current = existing ? existing.grade : null;
                const inBand = current !== null && current !== undefined
                    && current >= band.start && current <= band.end;
                this._applyRangedValue(criterionId, inBand ? current : band.end, {save});
                return;
            }
        }
        this._rubricSelections[criterionId] = {levelid: levelId, score, grade: null};

        // Update button styles in this criterion.
        container.querySelectorAll('button').forEach((btn) => {
            const isActive = parseInt(btn.dataset.levelid, 10) === levelId;
            btn.className = 'btn btn-sm text-start p-2 border '
                + (isActive ? 'btn-primary' : 'btn-outline-secondary');
        });

        this._updateRubricTotal();
        DirtyTracker.markDirty('grade');
        if (save) {
            this._debouncedAutoSave();
        }
    }

    /**
     * Reconcile rubric level selections after a state refresh, without
     * rebuilding the level-button DOM. For each criterion the server-returned
     * selection is applied unless the in-memory selection differs from what
     * we last sent — in which case the teacher has clicked since the save
     * fired and we keep their selection. Mirrors _updateGuideValues.
     *
     * @param {HTMLElement} body The rubric body container.
     * @param {object} definition Grading definition.
     * @param {object} currentFill Map of criterionid → server-selected levelid.
     */
    _updateRubricSelections(body, definition, currentFill) {
        // Only called on a fresh render (student switch / initial load), so
        // it's safe to overwrite the DOM with the server-side selections.
        definition.criteria.forEach((criterion) => {
            const id = criterion.id;
            const idstr = String(id);
            const serverFill = currentFill[id] ?? null;
            const isRanged = Boolean(criterion.isranged);
            let selection = null;
            if (serverFill !== null) {
                const lvl = criterion.levels.find((l) => l.id === serverFill.levelid);
                if (lvl) {
                    selection = isRanged
                        ? {levelid: lvl.id, score: serverFill.grade ?? 0, grade: serverFill.grade}
                        : {levelid: lvl.id, score: lvl.score, grade: null};
                }
            }
            if (selection) {
                this._rubricSelections[id] = selection;
            } else {
                delete this._rubricSelections[id];
            }
            if (isRanged) {
                this._syncRangedControls(
                    id,
                    (selection && selection.grade !== null && selection.grade !== undefined)
                        ? selection.grade
                        : null,
                );
            }
            const buttons = body.querySelectorAll(
                'button[data-criterionid="' + idstr + '"][data-levelid]',
            );
            buttons.forEach((btn) => {
                const isSelected = selection
                    && parseInt(btn.dataset.levelid, 10) === selection.levelid;
                btn.className = 'btn btn-sm text-start p-2 border '
                    + (isSelected ? 'btn-primary' : 'btn-outline-secondary');
            });
        });
        this._updateRubricTotal();
    }

    /**
     * Update the rubric total score display.
     */
    _updateRubricTotal() {
        const totalEl = this.getElement(this.selectors.RUBRIC_TOTAL);

        let total = 0;
        let allSelected = true;
        const criteriaCount = this._gradingDefinition?.criteria?.length || 0;

        for (const sel of Object.values(this._rubricSelections)) {
            total += sel.score;
        }

        // A ranged criterion needs both a level and an entered score before it
        // counts as marked.
        const complete = (this._gradingDefinition?.criteria || []).filter((c) => {
            const sel = this._rubricSelections[c.id];
            if (!sel || sel.levelid === undefined || sel.levelid === null) {
                return false;
            }
            return c.isranged ? (sel.grade !== null && sel.grade !== undefined) : true;
        }).length;

        if (complete < criteriaCount) {
            allSelected = false;
        }

        if (totalEl) {
            totalEl.textContent = allSelected
                ? total + ' pts'
                : total + ' pts (incomplete)';
        }

        // The rubric's raw maximum is the sum of each criterion's highest level
        // score. Moodle scales that raw score onto the gradebook item's max
        // (a rubric out of 4 on an activity out of 100 → 4/4 maps to 100), so we
        // must scale here too. Without it a fully-selected rubric wrote its raw
        // total (e.g. 4) straight into the /100 grade field, reading as 4%
        // instead of 100%.
        const maxTotal = (this._gradingDefinition?.criteria || []).reduce((sum, c) => {
            // A ranged criterion's ceiling is its points value, not its top level.
            if (c.isranged) {
                return sum + (parseFloat(c.points) || 0);
            }
            const scores = (c.levels || []).map(l => parseFloat(l.score) || 0);
            return sum + (scores.length ? Math.max(...scores) : 0);
        }, 0);

        // Sync the scaled total into the simple grade input and update the
        // percentage — unless the teacher has manually overridden the grade, in
        // which case the rubric becomes a reference total only. Mirrors the
        // marking-guide path in _updateGuideTotal (including the override badge).
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput) {
            const rubricGrade = this._computeRubricGrade(total, maxTotal, gradeInput);
            this._lastRubricGrade = rubricGrade;
            if (!this._gradeManuallyOverridden) {
                // No level chosen yet is no grade, not a grade of 0.
                gradeInput.value = complete || total ? String(this._quizGradeFrom(rubricGrade)) : '';
            }
            this._updateOverrideIndicator(rubricGrade);
        }
        this._updatePercentage();
    }

    /**
     * Render a marking guide with score inputs and remarks.
     *
     * @param {object} definition Grading definition.
     * @param {object} fillData Current fill data.
     * @param {boolean} isFreshRender Initial render or student switch — only then are server-side
     *                                fill values applied to the DOM. Other render triggers
     *                                (post-save, penalty save, extension grant) leave the
     *                                already-rendered inputs alone so in-progress edits survive.
     * @param {object|null} commentDrafts Quizzes only: {slot: {draftitemid, html}} for the questions
     *                                    whose comment gets a rich-text editor, or null for textareas.
     */
    _renderGuide(definition, fillData, isFreshRender = false, commentDrafts = null) {
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        if (!body) {
            return;
        }

        // Build fill map.
        const currentFill = {};
        if (fillData?.criteria) {
            for (const [critId, critData] of Object.entries(fillData.criteria)) {
                currentFill[critId] = {
                    score: critData.score ?? '',
                    remark: critData.remark ?? '',
                };
            }
        }

        // If the criterion set already matches the DOM, do nothing on non-fresh
        // renders. The teacher's in-flight edits live in the DOM (and in
        // _guideScores/_guideRemarks); the server view will catch up on the
        // next autosave. On a fresh render we apply the server-side fill.
        // Score inputs are type="text" (with inputmode="decimal") so we can
        // accept locale-mismatched decimal separators — see _renderGuide.
        const existingInputs = body.querySelectorAll('input[data-criterionid]:not([data-levelid])');
        if (existingInputs.length > 0) {
            const existingIds = new Set(
                Array.from(existingInputs).map((el) => String(el.dataset.criterionid)),
            );
            const newIds = new Set(definition.criteria.map((c) => String(c.id)));
            const sameStructure = existingIds.size === newIds.size
                && [...existingIds].every((id) => newIds.has(id));
            // A new student or attempt comes with new draft areas, which the
            // comment editors cannot switch to, so rebuild those rows instead.
            // Editors still showing the previous student's comments are always
            // rebuilt too, so they can never be saved to this student.
            const hasCommentEditors = commentDrafts !== null
                || Object.keys(this._guideCommentEditors).length > 0;
            if (sameStructure && !(isFreshRender && hasCommentEditors)) {
                if (isFreshRender) {
                    this._updateGuideValues(body, definition, currentFill);
                }
                return;
            }
        }

        // Full rebuild path (first render, or definition changed).
        this._removeQuestionCommentEditors();
        body.innerHTML = '';
        this._guideScores = {};
        this._guideRemarks = {};
        this._guideCommentDrafts = {};
        // Comment editors to set up once their rows are in the page.
        const pendingEditors = [];
        // A forum's remarks reach students only on this plugin's feedback page, which shows them as HTML, so they
        // get a rich text editor (without files) when the site's editor is TinyMCE. An assignment's stay plain:
        // Moodle's own assignment page shows marking guide remarks as plain text.
        const richRemarks = definition.method === 'guide' && this.reactive.state.activity?.type === 'forum'
            && Boolean(this.element.closest('.local-unifiedgrader-container')?.dataset.paneleditor);

        definition.criteria.forEach((criterion) => {
            const row = document.createElement('div');
            row.className = 'border-bottom p-3';
            row.dataset.criterionrow = criterion.id;

            // Criterion header: shortname + max score.
            const header = document.createElement('div');
            header.className = 'd-flex justify-content-between align-items-start mb-1';

            const nameEl = document.createElement('div');
            nameEl.className = 'fw-bold small';
            nameEl.textContent = criterion.shortname;

            const maxEl = document.createElement('span');
            maxEl.className = 'badge bg-secondary';
            maxEl.textContent = 'Max: ' + criterion.maxscore;
            getString('maxgrade_prefix', 'local_unifiedgrader').then((s) => {
                maxEl.textContent = s + criterion.maxscore;
                return s;
            }).catch(() => {});

            header.appendChild(nameEl);
            header.appendChild(maxEl);
            row.appendChild(header);

            // Trust boundary: descriptionmarkers is sanitized server-side via format_text()
            // in the adapter. innerHTML is intentional to preserve rich formatting.
            if (criterion.descriptionmarkers) {
                const markerBox = document.createElement('div');
                markerBox.className = 'small mb-2 p-2 rounded';
                markerBox.style.backgroundColor = 'var(--bs-info-bg-subtle, #cff4fc)';
                markerBox.style.border = '1px solid var(--bs-info-border-subtle, #9eeaf9)';

                const markerLabel = document.createElement('div');
                markerLabel.className = 'fw-bold mb-1';
                const markerIcon = document.createElement('i');
                markerIcon.className = 'fa fa-info-circle me-1';
                markerIcon.setAttribute('aria-hidden', 'true');
                markerLabel.appendChild(markerIcon);
                getString('informationforgraders', 'local_unifiedgrader').then((s) => {
                    markerLabel.appendChild(document.createTextNode(s));
                    return s;
                }).catch(() => {
                    markerLabel.appendChild(document.createTextNode('Information for graders'));
                });
                markerBox.appendChild(markerLabel);

                const markerContent = document.createElement('div');
                markerContent.innerHTML = criterion.descriptionmarkers;
                markerBox.appendChild(markerContent);

                row.appendChild(markerBox);
            }

            // Score input + remark row.
            const controls = document.createElement('div');
            controls.className = 'd-flex gap-2 align-items-start';

            // Use type="text" + inputmode="decimal" rather than type="number"
            // because the latter rejects locale-mismatched decimal separators:
            // a teacher in a comma-locale (de/fr/es/…) typing "3.5" sees the
            // characters appear but `input.value` returns "" because the browser
            // refuses to accept a period as the decimal mark. That empty string
            // then gets persisted to the gradingform_guide_fillings.score column
            // as 0 (the column is NOT NULL number). The user-visible symptom is
            // "I typed 3.5, refresh, mark is 0." Capturing the raw text instead
            // and normalising comma → period on the way to the server avoids
            // the whole locale dance.
            const scoreInput = document.createElement('input');
            scoreInput.type = 'text';
            scoreInput.inputMode = 'decimal';
            scoreInput.autocomplete = 'off';
            scoreInput.className = 'form-control form-control-sm text-end';
            scoreInput.style.width = '80px';
            scoreInput.dataset.min = '0';
            scoreInput.dataset.max = String(criterion.maxscore);
            scoreInput.placeholder = 'Score';
            getString('score', 'local_unifiedgrader').then((s) => {
                scoreInput.placeholder = s;
                return s;
            }).catch(() => {});
            scoreInput.value = currentFill[criterion.id]?.score ?? '';
            scoreInput.dataset.criterionid = criterion.id;

            // Disable score input for zero-mark questions (e.g. information-only
            // essay items) — grading would cause a division by zero in the
            // question engine. Comments can still be entered.
            if (criterion.maxscore === 0) {
                scoreInput.disabled = true;
                scoreInput.value = '0';
                scoreInput.title = 'No marks available for this question';
                scoreInput.style.opacity = '0.5';
            }

            this._guideScores[criterion.id] = scoreInput.value;

            // Per-criterion validation message element. Hidden until the
            // teacher enters a score that's out of range (negative or above
            // the criterion's allocated maximum). Placed below the controls
            // row so it doesn't disturb the score+remark layout.
            const scoreError = document.createElement('div');
            scoreError.className = 'small text-danger mt-1 d-none';
            scoreError.dataset.scoreError = String(criterion.id);
            scoreError.setAttribute('role', 'alert');

            scoreInput.addEventListener('input', () => {
                // Canonicalise the decimal separator: accept either "3.5" or
                // "3,5" regardless of browser locale, store the period form.
                const canonical = (scoreInput.value || '').replace(',', '.');
                this._guideScores[criterion.id] = canonical;
                this._validateGuideScore(criterion, scoreInput, scoreError);
                this._updateGuideTotal();
            });

            const remarkInput = document.createElement('textarea');
            remarkInput.rows = 3;
            remarkInput.className = 'form-control form-control-sm flex-grow-1';
            remarkInput.placeholder = 'Remark';
            getString('remark', 'local_unifiedgrader').then((s) => {
                remarkInput.placeholder = s;
                return s;
            }).catch(() => {});
            remarkInput.textContent = currentFill[criterion.id]?.remark ?? '';
            remarkInput.dataset.criterionid = criterion.id;

            // A quiz question comment gets the rich-text editor Moodle's own
            // manual grading page gives it, working on the comment's draft area.
            const commentDraft = commentDrafts?.[String(criterion.id)] ?? null;
            if (commentDraft) {
                remarkInput.id = 'local-unifiedgrader-qcomment-' + criterion.id + '-' + commentDraft.draftitemid;
                remarkInput.value = commentDraft.html;
                this._guideCommentDrafts[criterion.id] = commentDraft.draftitemid;
            }
            const richRemark = !commentDraft && richRemarks;
            if (richRemark) {
                remarkInput.id = 'local-unifiedgrader-remark-' + criterion.id + '-' + Math.random().toString(36).slice(2, 10);
                // A remark saved before it had an editor is plain text: keep its paragraphs.
                const saved = remarkInput.value;
                remarkInput.value = /<[a-z][^>]*>/i.test(saved) ? saved : textToHtml(saved);
            }

            this._guideRemarks[criterion.id] = remarkInput.value;

            remarkInput.addEventListener('input', () => {
                this._guideRemarks[criterion.id] = remarkInput.value;
            });

            // Comment library icon for this criterion.
            const clibBtn = document.createElement('button');
            clibBtn.type = 'button';
            clibBtn.className = 'btn btn-link btn-sm p-0 text-muted align-self-start mt-1';
            clibBtn.dataset.action = 'toggle-comment-library';
            clibBtn.title = 'Comment Library';
            getString('clib_title', 'local_unifiedgrader').then((s) => {
                clibBtn.title = s;
                return s;
            }).catch(() => {});
            clibBtn.innerHTML = '<i class="fa fa-commenting" aria-hidden="true"></i>';
            clibBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                // Set last focused field to this criterion's remark textarea.
                this._lastFocusedField = remarkInput;
                this._clibPopout.toggle(clibBtn);
            });

            controls.appendChild(scoreInput);
            if (commentDraft || richRemark) {
                // The editor replaces the textarea with its own container, which
                // must be free to shrink in the flex row, or it overflows the panel.
                const editorWrapper = document.createElement('div');
                editorWrapper.className = 'flex-grow-1';
                editorWrapper.style.minWidth = '0';
                remarkInput.classList.remove('flex-grow-1');
                editorWrapper.appendChild(remarkInput);
                controls.appendChild(editorWrapper);
            } else {
                controls.appendChild(remarkInput);
            }
            controls.appendChild(clibBtn);
            row.appendChild(controls);
            row.appendChild(scoreError);

            // Validate any pre-filled value loaded from the server — flags
            // anomalies introduced by older grading paths that didn't cap.
            this._validateGuideScore(criterion, scoreInput, scoreError);

            if (commentDraft || richRemark) {
                pendingEditors.push({textarea: remarkInput, id: criterion.id, draftitemid: commentDraft?.draftitemid ?? 0});
            } else {
                // Attach autocomplete from comment library to the remark textarea.
                this._attachAutocomplete(remarkInput);
            }

            body.appendChild(row);
        });

        pendingEditors.forEach(({textarea, id, draftitemid}) => {
            this._setupCommentEditor(textarea, id, draftitemid);
        });

        // Capture the quizmanual base total BEFORE _updateGuideTotal so its
        // delta (current total − base) is zero at render — see the helper.
        this._recomputeGuideBaseTotal();
        this._updateGuideTotal();
    }

    /**
     * Get the draft-backed comment of each manually marked quiz question.
     *
     * @param {object} state Current state.
     * @param {object} definition Grading definition.
     * @return {object|null} {slot: {draftitemid, html}}, or null when the comments
     *                       stay plain textareas (not a quiz, or no TinyMCE).
     */
    _getQuestionCommentDrafts(state, definition) {
        if (definition.method !== 'quizmanual' || !state.ui?.questionCommentEditor) {
            return null;
        }
        let list = [];
        try {
            list = JSON.parse(state.grade?.questioncomments || '[]');
        } catch {
            return null;
        }
        const drafts = {};
        list.forEach((item) => {
            if (item.draftitemid) {
                drafts[String(item.slot)] = {draftitemid: item.draftitemid, html: item.html || ''};
            }
        });
        return Object.keys(drafts).length ? drafts : null;
    }

    /**
     * Set up TinyMCE on a criterion's comment textarea: a quiz question's comment, or a forum's remark.
     *
     * A quiz question's comment works on its draft area, with the configuration the page ships for these editors,
     * its file picker (images, media, recorded audio) pointed at that area. A forum's remark has no files, and
     * uses the configuration of the editors in panels.
     *
     * @param {HTMLTextAreaElement} textarea The comment textarea, already in the page.
     * @param {number} criterionId The question slot, or the criterion.
     * @param {number} draftitemid The comment's draft area item ID; 0 for a remark without files.
     */
    async _setupCommentEditor(textarea, criterionId, draftitemid) {
        let editor;
        if (!draftitemid) {
            editor = await createRichTextEditor(textarea);
            if (!editor) {
                if (textarea.isConnected) {
                    // Stays a plain box, which must hold text, not the HTML given to the editor.
                    textarea.value = htmlToText(textarea.value);
                    this._guideRemarks[criterionId] = textarea.value;
                    this._attachAutocomplete(textarea);
                }
                return;
            }
        } else {
            let options;
            try {
                options = JSON.parse(this.reactive.state.ui.questionCommentEditor);
            } catch {
                this._attachAutocomplete(textarea);
                return;
            }
            options.draftitemid = draftitemid;
            Object.values(options.filepicker || {}).forEach((fp) => {
                fp.itemid = draftitemid;
                // The file picker reuses the instance (and so the draft area) of a
                // client_id it has seen, so each editor needs its own.
                fp.client_id = (fp.client_id || 'ug') + '_' + draftitemid;
            });
            try {
                editor = await setupForTarget(textarea, options);
            } catch (error) {
                Notification.exception(error);
                return;
            }
        }
        // The rows were rebuilt (another student) while the editor loaded.
        if (!textarea.isConnected) {
            editor.remove();
            return;
        }
        this._guideCommentEditors[criterionId] = editor;
        // The editor may normalise the loaded HTML; compare edits against that.
        this._guideRemarks[criterionId] = editor.getContent();

        editor.on('focus', () => {
            this._lastFocusedField = textarea;
        });
        editor.on('input change keyup paste SetContent', () => {
            const html = editor.getContent();
            if (html !== this._guideRemarks[criterionId]) {
                this._guideRemarks[criterionId] = html;
                DirtyTracker.markDirty('grade');
                this._cacheGradeValue();
                this._criterionChanged(textarea.closest('[data-criterionrow]'));
            }
        });
        // The editor lives in an iframe, so leaving it never reaches the
        // rubric body's focusout handler. Same rule as there: save once focus
        // has left the marking guide, but not for the comment library.
        editor.on('blur', () => {
            setTimeout(() => {
                const active = document.activeElement;
                const rubricBody = this.getElement(this.selectors.RUBRIC_BODY);
                if (active && rubricBody && rubricBody.contains(active)) {
                    return;
                }
                if (active && active.closest && (
                    active.closest('.local-unifiedgrader-clib-popout')
                    || active.closest('[data-action="toggle-comment-library"]')
                )) {
                    return;
                }
                this._debouncedAutoSave();
            }, 0);
        });
    }

    /**
     * Remove the quiz question comment editors before their rows are rebuilt.
     */
    _removeQuestionCommentEditors() {
        Object.values(this._guideCommentEditors).forEach((editor) => {
            editor.remove();
        });
        this._guideCommentEditors = {};
    }

    /**
     * Apply server-side fill values to existing marking-guide inputs without
     * rebuilding the DOM. Only ever called on a fresh render (student switch
     * or initial load); other render triggers skip the update entirely so
     * in-progress edits survive.
     *
     * @param {HTMLElement} body The rubric body container.
     * @param {object} definition Grading definition (criteria list).
     * @param {object} currentFill Fill map keyed by criterion id.
     */
    _updateGuideValues(body, definition, currentFill) {
        definition.criteria.forEach((criterion) => {
            const id = String(criterion.id);
            const scoreInput = body.querySelector(
                'input[data-criterionid="' + id + '"]:not([data-levelid])',
            );
            const remarkInput = body.querySelector(
                'textarea[data-criterionid="' + id + '"]',
            );
            const newScore = String(currentFill[id]?.score ?? '');
            const newRemark = String(currentFill[id]?.remark ?? '');

            if (scoreInput) {
                scoreInput.value = newScore;
                this._guideScores[id] = newScore;
                const errorEl = body.querySelector('[data-score-error="' + id + '"]');
                this._validateGuideScore(criterion, scoreInput, errorEl);
            }
            if (remarkInput) {
                remarkInput.value = newRemark;
                this._guideRemarks[id] = newRemark;
            }
        });
        // Recompute the quizmanual base total on this fill-only fast path too,
        // so navigating between students of the same quiz recalculates the grade
        // without a hard refresh (the full-rebuild path in _renderGuide does the
        // same before its _updateGuideTotal).
        this._recomputeGuideBaseTotal();
        this._updateGuideTotal();
    }

    /**
     * Recompute the quizmanual base total — the sum of the manually-marked
     * question scores as loaded — so _updateGuideTotal's delta (current total −
     * base total) is zero at render. Must run on every fresh render, via both
     * _renderGuide (full rebuild) and _updateGuideValues (the same-structure
     * fast path used when navigating between students of one quiz). No-op for
     * non-quizmanual grading methods.
     */
    _recomputeGuideBaseTotal() {
        if (this._gradingDefinition?.method !== 'quizmanual') {
            return;
        }
        let baseTotal = 0;
        for (const val of Object.values(this._guideScores)) {
            const num = parseFloat(val);
            if (!isNaN(num)) {
                baseTotal += num;
            }
        }
        this._guideBaseTotal = baseTotal;
    }

    /**
     * Update the marking guide total score display.
     */
    _updateGuideTotal() {
        const totalEl = this.getElement(this.selectors.RUBRIC_TOTAL);

        let total = 0;
        // No score yet is no grade, not a grade of 0. A quiz's grade is more than the marks given here.
        let scored = this._gradingDefinition?.method === 'quizmanual';
        for (const val of Object.values(this._guideScores)) {
            const num = parseFloat(val);
            if (!isNaN(num)) {
                total += num;
                scored = true;
            }
        }
        // Snap to the gradebook's display precision (floored at 2dp) so the
        // marking-guide total never surfaces classic JS floating-point
        // summing artifacts (e.g. 4 + 3.8 + 4.1 + 2 → 13.899999999999999).
        // The floor at 2dp ensures fractional rubric scores don't get
        // silently swallowed even when the gradebook itself is set to
        // 0 decimal places.
        total = this._roundToGradePrecision(total);

        const maxTotal = this._gradingDefinition?.criteria?.reduce(
            (sum, c) => sum + (c.maxscore || 0), 0
        ) || 0;

        if (totalEl) {
            totalEl.textContent = total + ' / ' + maxTotal;
        }

        // Sync total into the simple grade input and update percentage —
        // unless the teacher has manually edited the grade input. Once
        // they have, the rubric becomes a reference total only; their
        // override survives further rubric tweaks. Cleared on student switch.
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput) {
            const rubricGrade = this._computeRubricGrade(total, maxTotal, gradeInput);
            this._lastRubricGrade = rubricGrade;
            if (!this._gradeManuallyOverridden) {
                gradeInput.value = scored ? String(this._quizGradeFrom(rubricGrade)) : '';
            }
            this._updateOverrideIndicator(rubricGrade);
        }
        this._updatePercentage();
    }

    /**
     * Validate a single marking-guide criterion score against its allocated
     * maximum and flag the input + error message inline. Used by both the
     * per-keystroke listener and the initial render to surface anomalies on
     * server-supplied fills.
     *
     * Returns true when the score is acceptable (empty, or a number in the
     * inclusive range [0, criterion.maxscore]); false otherwise.
     *
     * @param {object} criterion The criterion descriptor (id, maxscore, shortname).
     * @param {HTMLInputElement} scoreInput The score input element.
     * @param {HTMLElement} errorEl The hidden error message container for this row.
     * @return {boolean} Whether the score is within range.
     */
    _validateGuideScore(criterion, scoreInput, errorEl) {
        const maxscore = parseFloat(criterion.maxscore);
        // Information-only items (maxscore 0) are non-editable; nothing to validate.
        if (!isFinite(maxscore) || maxscore <= 0) {
            scoreInput.classList.remove('is-invalid');
            if (errorEl) {
                errorEl.classList.add('d-none');
                errorEl.textContent = '';
            }
            return true;
        }
        const raw = (scoreInput.value || '').replace(',', '.').trim();
        if (raw === '') {
            scoreInput.classList.remove('is-invalid');
            if (errorEl) {
                errorEl.classList.add('d-none');
                errorEl.textContent = '';
            }
            return true;
        }
        // Number() (not parseFloat) so a partly-numeric value like "5abc" is
        // rejected rather than leniently parsed to 5 — otherwise the raw string
        // round-trips to the server and hits a numeric DB column.
        const num = Number(raw);
        if (isNaN(num) || num < 0 || num > maxscore) {
            scoreInput.classList.add('is-invalid');
            if (errorEl) {
                errorEl.classList.remove('d-none');
                const params = {
                    max: maxscore,
                    criterion: criterion.shortname || '',
                };
                getString('error_guide_score_out_of_range', 'local_unifiedgrader', params)
                    .then((s) => {
                        errorEl.textContent = s;
                        return s;
                    })
                    .catch(() => {
                        errorEl.textContent = 'Score must be between 0 and ' + maxscore + '.';
                    });
            }
            return false;
        }
        scoreInput.classList.remove('is-invalid');
        if (errorEl) {
            errorEl.classList.add('d-none');
            errorEl.textContent = '';
        }
        return true;
    }

    /**
     * Validate every marking-guide criterion score currently rendered.
     * Returns false if any score is out of range so the save path can
     * short-circuit. Visible errors are left in place for the teacher to fix.
     *
     * @return {boolean} Whether all guide scores are within range.
     */
    _validateAllGuideScores() {
        if (!this._gradingDefinition || !Array.isArray(this._gradingDefinition.criteria)) {
            return true;
        }
        const method = this._gradingDefinition.method;
        if (method !== 'guide' && method !== 'quizmanual') {
            return true;
        }
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        if (!body) {
            return true;
        }
        let allOk = true;
        for (const criterion of this._gradingDefinition.criteria) {
            const scoreInput = body.querySelector(
                'input[data-criterionid="' + criterion.id + '"]:not([data-levelid])',
            );
            const errorEl = body.querySelector('[data-score-error="' + criterion.id + '"]');
            if (!scoreInput) {
                continue;
            }
            if (!this._validateGuideScore(criterion, scoreInput, errorEl)) {
                allOk = false;
            }
        }
        return allOk;
    }

    /**
     * Compute what the grade input should display from the rubric / marking
     * guide totals — i.e. the value that auto-sync would push. Pulled out
     * of _updateGuideTotal so the override indicator can compare without
     * re-deriving the math.
     *
     * @param {number} total Sum of criterion scores from _guideScores.
     * @param {number} maxTotal Sum of criterion maxscores.
     * @param {HTMLInputElement} gradeInput The grade input element (for its max attr).
     * @return {number} The rubric-implied grade on the activity's scale.
     */
    _computeRubricGrade(total, maxTotal, gradeInput) {
        if (this._gradingDefinition?.method === 'quizmanual') {
            // For quiz manual grading the guide only shows the manually-graded
            // questions, so the whole-quiz grade is (marks already earned on the
            // other questions + the manual marks entered here), scaled from raw
            // marks onto the quiz's maximum grade.
            //
            // This cannot be a delta on the stored quiz grade: an attempt with
            // any question still awaiting marking has no stored grade at all
            // (sumgrades is NULL until every question is graded), so the base was
            // 0 for exactly the students being marked and the pane showed the
            // manual marks alone until the teacher navigated away and back. The
            // delta was also unscaled, so on a quiz whose raw total differs from
            // its maximum grade each edit moved the grade by the wrong amount.
            const auto = parseFloat(this._gradingDefinition.quizautomarks);
            const sumMax = parseFloat(this._gradingDefinition.quizsummax);
            const maxGrade = parseFloat(this._gradingDefinition.quizmaxgrade);
            if (isFinite(auto) && sumMax > 0 && maxGrade > 0) {
                const scaled = ((auto + total) / sumMax) * maxGrade;
                return Math.min(
                    maxGrade,
                    Math.max(0, this._roundToGradePrecision(scaled)),
                );
            }
            // Scale-graded quiz (or missing scaling data): fall back to adjusting
            // the stored grade by the change in manual marks.
            if (this._quizBaseGrade !== undefined) {
                const delta = total - (this._guideBaseTotal ?? 0);
                return Math.max(0, this._roundToGradePrecision(this._quizBaseGrade + delta));
            }
        }
        // Normalize the guide total to the assignment's grade scale.
        // A marking guide may have a different max total than the activity
        // max grade (e.g. guide criteria sum to 13 but assignment is out of 10).
        const activityMax = parseFloat(gradeInput.max) || 0;
        if (maxTotal > 0 && activityMax > 0 && maxTotal !== activityMax) {
            return this._roundToGradePrecision((total / maxTotal) * activityMax);
        }
        return total;
    }

    /**
     * Round a number to the gradebook's display precision for this activity,
     * floored at 2 decimal places. The floor exists because fractional
     * rubric scores (e.g. 3.8, 4.1) would be silently swallowed if the
     * gradebook were configured at 0dp — the marking-guide UI is an
     * interim calculation surface and should always preserve enough
     * precision to be useful.
     *
     * @param {number} value
     * @return {number}
     */
    _roundToGradePrecision(value) {
        const decimals = Math.max(2, parseInt(this._gradingDefinition?.decimalpoints ?? 2, 10));
        const factor = Math.pow(10, decimals);
        return Math.round(value * factor) / factor;
    }

    /**
     * Show or hide the "Override" badge depending on whether the displayed
     * grade matches what the rubric / marking guide would compute. Also
     * exposes the rubric value to the indicator so a returning teacher
     * can see at a glance both what they assigned and what the rubric says.
     *
     * Tolerates floating-point noise: a 0.005 difference counts as equal.
     *
     * @param {number} rubricGrade The auto-computed rubric grade.
     */
    _updateOverrideIndicator(rubricGrade) {
        const indicator = this.getElement(this.selectors.GRADE_OVERRIDE_INDICATOR);
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (!indicator || !gradeInput) {
            return;
        }
        // No rubric / guide active → no override concept; always hidden.
        // A quiz grade is never overridden here; with several attempts the
        // panel shows this attempt's mark and the quiz grade's source instead.
        if (!this._gradingDefinition || this.reactive.state.activity?.type === 'quiz') {
            indicator.classList.add('d-none');
            indicator.classList.remove('d-flex');
            if (this.reactive.state.activity?.type === 'quiz') {
                this._renderQuizAttemptGrades(rubricGrade);
            }
            return;
        }
        const current = parseFloat(gradeInput.value);
        if (isNaN(current) || gradeInput.value === '') {
            indicator.classList.add('d-none');
            return;
        }
        const isOverridden = Math.abs(current - rubricGrade) > 0.005;
        if (isOverridden) {
            indicator.classList.remove('d-none');
            indicator.classList.add('d-flex');
            const rubricEl = this.getElement(this.selectors.GRADE_RUBRIC_VALUE);
            if (rubricEl) {
                rubricEl.textContent = String(rubricGrade);
            }
        } else {
            indicator.classList.add('d-none');
            indicator.classList.remove('d-flex');
        }
    }

    /**
     * Read a quiz student's attempt marks from the grade data.
     *
     * @param {object} state Current state.
     * @return {object|null} {method, current, grades: [{attemptnumber, grade}]}, or null
     *                       unless this is a quiz with more than one finished attempt.
     */
    _readQuizAttempts(state) {
        if (state.activity?.type !== 'quiz' || !state.grade?.attemptgrades) {
            return null;
        }
        const raw = state.grade.attemptgrades;
        const list = typeof raw.values === 'function' ? [...raw.values()] : [...raw];
        const grades = list.map((a) => ({
            attemptnumber: parseInt(a.attemptnumber, 10),
            grade: a.grade === null || a.grade === undefined ? null : parseFloat(a.grade),
        })).sort((a, b) => a.attemptnumber - b.attemptnumber);
        if (grades.length < 2) {
            return null;
        }
        return {
            method: parseInt(state.grade.grademethod, 10) || 1,
            current: parseInt(state.submission?.attemptnumber, 10),
            grades,
        };
    }

    /**
     * Combine the attempt marks the way the quiz does, with the attempt on
     * screen at the given mark (mod_quiz grade_calculator rules).
     *
     * @param {number|null} thisGrade The attempt on screen's mark.
     * @return {{grade: number|null, attemptnumber: number|null, count: number}}
     */
    _combineQuizAttempts(thisGrade) {
        const info = this._quizAttempts;
        const marks = info.grades.map((a) => ({
            attemptnumber: a.attemptnumber,
            grade: a.attemptnumber === info.current ? thisGrade : a.grade,
        }));
        const graded = marks.filter((m) => m.grade !== null && isFinite(m.grade));
        switch (info.method) {
            case 2: { // Average of the marked attempts.
                if (!graded.length) {
                    return {grade: null, attemptnumber: null, count: 0};
                }
                const sum = graded.reduce((t, m) => t + m.grade, 0);
                return {grade: sum / graded.length, attemptnumber: null, count: graded.length};
            }
            case 3: // First attempt.
                return {...marks[0], count: 1};
            case 4: // Last attempt.
                return {...marks[marks.length - 1], count: 1};
            default: { // Highest; the earliest attempt wins a tie, as in mod_quiz.
                let best = null;
                graded.forEach((m) => {
                    if (best === null || m.grade > best.grade) {
                        best = m;
                    }
                });
                return best ? {...best, count: 1} : {grade: null, attemptnumber: null, count: 0};
            }
        }
    }

    /**
     * The grade box's value for a computed mark: the mark itself, except on a
     * quiz with several attempts, where it is the quiz grade they make.
     *
     * @param {number} attemptGrade The attempt on screen's computed mark.
     * @return {number|string}
     */
    _quizGradeFrom(attemptGrade) {
        if (!this._quizAttempts) {
            return attemptGrade;
        }
        const combined = this._combineQuizAttempts(attemptGrade);
        return combined.grade === null ? '' : this._roundToGradePrecision(combined.grade);
    }

    /**
     * Show the attempt on screen's mark and where the quiz grade comes from.
     * Hidden unless the student has more than one finished attempt.
     *
     * @param {number} [thisGrade] The attempt's live mark; defaults to the
     *                             marking guide's last total, else the saved mark.
     */
    async _renderQuizAttemptGrades(thisGrade) {
        const region = this.getElement(this.selectors.QUIZ_ATTEMPT_GRADES);
        if (!region) {
            return;
        }
        const info = this._quizAttempts;
        if (!info) {
            region.classList.add('d-none');
            return;
        }
        if (thisGrade === undefined) {
            const saved = info.grades.find((a) => a.attemptnumber === info.current);
            thisGrade = this._gradingDefinition && this._lastRubricGrade !== null
                && this._lastRubricGrade !== undefined
                ? this._lastRubricGrade
                : (saved ? saved.grade : null);
        }
        const fmt = (g) => (g === null || !isFinite(g) ? '—' : String(this._roundToGradePrecision(g)));
        const combined = this._combineQuizAttempts(thisGrade);
        const keys = {1: 'quiz_attempt_highest', 2: 'quiz_attempt_average', 3: 'quiz_attempt_first', 4: 'quiz_attempt_last'};
        const token = (this._quizAttemptToken = (this._quizAttemptToken || 0) + 1);
        const [thisText, countedText] = await getStrings([
            {key: 'quiz_attempt_this', component: 'local_unifiedgrader', param: fmt(thisGrade)},
            {
                key: keys[info.method] || keys[1],
                component: 'local_unifiedgrader',
                param: {
                    grade: fmt(combined.grade),
                    attempt: combined.attemptnumber ?? '—',
                    count: combined.count,
                },
            },
        ]);
        if (token !== this._quizAttemptToken) {
            return; // A newer render has started.
        }
        this.getElement(this.selectors.QUIZ_ATTEMPT_THIS).textContent = thisText;
        this.getElement(this.selectors.QUIZ_ATTEMPT_COUNTED).textContent = countedText;
        region.classList.remove('d-none');
    }

    /**
     * Tell the teacher, on a quiz's read-only grade, how it is changed.
     *
     * @param {HTMLInputElement} gradeInput The grade input.
     * @param {boolean} isQuiz Whether the activity is a quiz.
     */
    _setQuizGradeTitle(gradeInput, isQuiz) {
        if (!isQuiz) {
            gradeInput.removeAttribute('title');
            return;
        }
        getString('quiz_grade_readonly', 'local_unifiedgrader').then((s) => {
            gradeInput.title = s;
            return s;
        }).catch(() => null);
    }

    /**
     * Attach autocomplete from the comment library to a plain textarea.
     *
     * Shows a dropdown of library comments matching the line being typed (min 2
     * chars), so a box that already holds comments still gets suggestions for the
     * next line. A choice replaces only that line. Supports keyboard navigation
     * (ArrowUp/Down, Enter, Escape) and mouse selection.
     *
     * @param {HTMLTextAreaElement} textarea The textarea element.
     */
    _attachAutocomplete(textarea) {
        const wrapper = document.createElement('div');
        wrapper.style.position = 'relative';
        // Transfer flex-grow from textarea to wrapper so it fills the available space.
        if (textarea.classList.contains('flex-grow-1')) {
            textarea.classList.remove('flex-grow-1');
            wrapper.classList.add('flex-grow-1');
        }
        textarea.parentNode.insertBefore(wrapper, textarea);
        wrapper.appendChild(textarea);

        const dropdown = document.createElement('div');
        dropdown.className = 'ug-autocomplete-dropdown';
        wrapper.appendChild(dropdown);

        let acIndex = -1;
        let acVisible = false;
        let currentMatches = [];

        const close = () => {
            dropdown.innerHTML = '';
            dropdown.style.display = 'none';
            acIndex = -1;
            acVisible = false;
            currentMatches = [];
        };

        const show = async(query) => {
            if (!query || query.trim().length < MIN_TYPEAHEAD) {
                close();
                return;
            }
            const comments = await this._clibPopout.getComments();
            const matches = searchComments(comments, query, TYPEAHEAD_LIMIT);

            if (matches.length === 0) {
                close();
                return;
            }

            currentMatches = matches;
            dropdown.innerHTML = '';
            acIndex = -1;
            acVisible = true;
            dropdown.style.display = 'block';

            matches.forEach((comment, idx) => {
                const item = document.createElement('div');
                item.className = 'ug-ac-item';
                item.dataset.index = idx;

                renderHighlighted(item, truncate(comment.content, 100), query);

                item.addEventListener('mousedown', (ev) => {
                    ev.preventDefault();
                    choose(comment.content);
                    textarea.focus();
                });
                item.addEventListener('mouseenter', () => {
                    acIndex = idx;
                    dropdown.querySelectorAll('.ug-ac-item').forEach((el, i) => {
                        el.classList.toggle('active', i === idx);
                    });
                });
                dropdown.appendChild(item);
            });
        };

        // A choice fires 'input' itself; this stops that input reopening the list
        // on the comment just chosen.
        let choosing = false;
        const choose = (content) => {
            choosing = true;
            replaceCurrentLine(textarea, content);
            choosing = false;
            close();
        };

        textarea.addEventListener('input', () => {
            if (!choosing) {
                show(currentLine(textarea).text);
            }
        });

        textarea.addEventListener('blur', () => {
            setTimeout(close, 150);
        });

        textarea.addEventListener('keydown', (e) => {
            if (!acVisible) {
                return;
            }
            const items = dropdown.querySelectorAll('.ug-ac-item');
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                acIndex = Math.min(acIndex + 1, items.length - 1);
                items.forEach((el, i) => el.classList.toggle('active', i === acIndex));
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                acIndex = Math.max(acIndex - 1, 0);
                items.forEach((el, i) => el.classList.toggle('active', i === acIndex));
                return;
            }
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && acIndex >= 0) {
                e.preventDefault();
                e.stopPropagation();
                if (currentMatches[acIndex]) {
                    choose(currentMatches[acIndex].content);
                } else {
                    close();
                }
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
            }
        });
    }

    /**
     * Collect advanced grading data for saving.
     *
     * @return {string} JSON string of advanced grading data, or empty string.
     */
    _collectAdvancedGradingData() {
        if (!this._gradingDefinition) {
            return '';
        }

        const method = this._gradingDefinition.method;

        if (method === 'rubric' || method === 'rubric_ranges') {
            // Build the criteria data in the format Moodle expects.
            const criteria = {};
            for (const [critId, sel] of Object.entries(this._rubricSelections)) {
                // A ranged criterion can hold a score before a level is picked.
                // Moodle's update() dereferences levelid unconditionally, so
                // send nothing until there is one.
                if (sel.levelid === undefined || sel.levelid === null) {
                    continue;
                }
                criteria[critId] = {
                    levelid: sel.levelid,
                    remark: '',
                };
                // gradingform_rubric_ranges reads this per-criterion score for
                // ranged criteria; without it the total is computed as zero.
                if (sel.grade !== null && sel.grade !== undefined) {
                    criteria[critId].grade = sel.grade;
                }
            }
            return JSON.stringify({criteria});
        }

        if (method === 'guide') {
            const criteria = {};
            for (const criterion of this._gradingDefinition.criteria) {
                const id = criterion.id;
                criteria[id] = {
                    score: this._guideScores[id] || '',
                    remark: this._guideRemarks[id] || '',
                };
            }
            return JSON.stringify({criteria});
        }

        if (method === 'quizmanual') {
            const questions = {};
            for (const criterion of this._gradingDefinition.criteria) {
                const id = criterion.id;
                const editor = this._guideCommentEditors[id];
                questions[id] = {
                    mark: this._guideScores[id] || '',
                    comment: editor ? editor.getContent() : (this._guideRemarks[id] || ''),
                    // The comment editor's draft area, whose files are saved
                    // with the comment. 0 for a plain textarea.
                    draftitemid: this._guideCommentDrafts[id] || 0,
                };
            }
            return JSON.stringify({method: 'quizmanual', questions});
        }

        return '';
    }

    // --- Public API (through grader_api) ----------------------------------------

    /**
     * The rubric or marking guide on screen, for grader_api.getCriteria().
     *
     * @return {object|null} {method, criteria: [{id, name, maxscore, levels}]}, or null when there is none.
     */
    apiGetCriteria() {
        const definition = this._gradingDefinition;
        if (!definition || !Array.isArray(definition.criteria) || !definition.criteria.length) {
            return null;
        }
        const ranged = definition.method === 'rubric_ranges';
        return {
            method: definition.method,
            criteria: definition.criteria.map((criterion) => ({
                id: Number(criterion.id),
                name: String(criterion.shortname || criterion.description || ''),
                maxscore: criterion.maxscore !== undefined ? Number(criterion.maxscore) : null,
                ranged: ranged && Boolean(criterion.isranged),
                levels: (criterion.levels || []).map((level) => ({
                    id: Number(level.id),
                    score: Number(level.score),
                    definition: String(level.definition || ''),
                })),
            })),
        };
    }

    /**
     * Fill one criterion as if the teacher had typed or clicked, without saving.
     *
     * @param {number} criterionId Criterion id.
     * @param {object} values {score, remark} for a marking guide or quiz question, remark being plain text (or
     *     remarkhtml, HTML, as a rich text comment editor gives it back); {levelid, score} for a rubric.
     * @param {string|null} note Plain text badge to show on the criterion until the teacher edits it; null for none.
     * @param {boolean} [edited] Whether this is the teacher's own edit, made in another plugin's panel: no badge, and
     *     a badge already there goes as if they had typed here.
     * @return {object|null} The values before, in the same shape, or null when the criterion could not be filled.
     */
    apiFillCriterion(criterionId, values, note, edited = false) {
        const definition = this._gradingDefinition;
        const body = this.getElement(this.selectors.RUBRIC_BODY);
        const id = Number(criterionId);
        const criterion = definition?.criteria?.find((c) => Number(c.id) === id);
        const row = body?.querySelector('[data-criterionrow="' + id + '"]');
        // The teacher's own typing is taken during a save too, as typing here is; it is saved next.
        if (!criterion || !row || (this.reactive.state.ui?.saving && !edited)) {
            return null;
        }

        let previous = null;
        if (definition.method === 'rubric' || definition.method === 'rubric_ranges') {
            const sel = this._rubricSelections[id];
            previous = {levelid: sel ? sel.levelid : null, score: sel ? sel.score : null};
            const levelid = values.levelid === null ? null : Number(values.levelid);
            const level = (criterion.levels || []).find((l) => Number(l.id) === levelid);
            const ranged = definition.method === 'rubric_ranges' && criterion.isranged;
            if (levelid === null) {
                if (ranged) {
                    this._applyRangedValue(id, null, {save: false});
                } else {
                    delete this._rubricSelections[id];
                    row.querySelectorAll('button[data-levelid]').forEach((btn) => {
                        btn.className = 'btn btn-sm text-start p-2 border btn-outline-secondary';
                    });
                    this._updateRubricTotal();
                    DirtyTracker.markDirty('grade');
                }
            } else if (!level) {
                return null;
            } else if (ranged && values.score !== undefined && values.score !== null) {
                this._applyRangedValue(id, values.score, {save: false});
            } else {
                const container = row.querySelector('button[data-levelid]')?.parentElement;
                if (!container) {
                    return null;
                }
                this._selectRubricLevel(id, level.id, level.score, container, ranged, false);
            }
            this._cacheGradeValue();
        } else {
            const scoreInput = row.querySelector('input[data-criterionid]:not([data-levelid])');
            const remarkInput = row.querySelector('textarea[data-criterionid]');
            const editor = this._guideCommentEditors[id] || null;
            // A rich text editor gives back HTML, which goes back in as it is; a plain box gives back its text.
            previous = editor
                ? {score: scoreInput ? scoreInput.value : null, remarkhtml: editor.getContent()}
                : {score: scoreInput ? scoreInput.value : null, remark: remarkInput ? remarkInput.value : null};
            if (values.score !== undefined && values.score !== null && scoreInput && !scoreInput.disabled) {
                scoreInput.value = String(values.score);
                scoreInput.dispatchEvent(new Event('input', {bubbles: true}));
            }
            const hasHtml = values.remarkhtml !== undefined && values.remarkhtml !== null;
            const hasText = values.remark !== undefined && values.remark !== null;
            if (editor && (hasHtml || hasText)) {
                editor.setContent(hasHtml ? String(values.remarkhtml) : textToHtml(values.remark));
                editor.dispatch('change');
            } else if (remarkInput && (hasText || hasHtml)) {
                const div = document.createElement('div');
                div.innerHTML = hasHtml ? String(values.remarkhtml) : '';
                remarkInput.value = hasText ? String(values.remark) : div.textContent;
                remarkInput.dispatchEvent(new Event('input', {bubbles: true}));
            }
        }

        if (edited) {
            this._teacherEditedCriterion(row);
        } else {
            this._setCriterionNote(row, note);
        }
        this._criterionChanged(row);
        return previous;
    }

    /**
     * The values of one criterion as they stand on screen, for grader_api.getCriterionValues().
     *
     * @param {number} criterionId Criterion id.
     * @return {object|null} {levelid, score} for a rubric; {score, remark} for a marking guide or quiz question, with
     *     remarkhtml too when the comment is a rich text editor; null when the criterion is not on screen.
     */
    apiGetCriterionValues(criterionId) {
        const definition = this._gradingDefinition;
        const id = Number(criterionId);
        const criterion = definition?.criteria?.find((c) => Number(c.id) === id);
        const row = this.getElement(this.selectors.RUBRIC_BODY)?.querySelector('[data-criterionrow="' + id + '"]');
        if (!criterion || !row) {
            return null;
        }
        if (definition.method === 'rubric' || definition.method === 'rubric_ranges') {
            const sel = this._rubricSelections[id];
            return {levelid: sel ? sel.levelid : null, score: sel ? sel.score : null};
        }
        const scoreInput = row.querySelector('input[data-criterionid]:not([data-levelid])');
        const remarkInput = row.querySelector('textarea[data-criterionid]');
        const editor = this._guideCommentEditors[id] || null;
        const score = scoreInput ? scoreInput.value : null;
        if (editor) {
            const html = editor.getContent();
            return {score, remark: htmlToText(html), remarkhtml: html};
        }
        return {score, remark: remarkInput ? remarkInput.value : null};
    }

    /**
     * The overall feedback as it stands, saved or not, for grader_api.getFeedback().
     *
     * @return {{html: string}|null} Null when there is no feedback editor (feedback comments are off).
     */
    apiGetFeedback() {
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (!textarea) {
            return null;
        }
        const wrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);
        if (wrapper && wrapper.classList.contains('d-none')) {
            // Saved feedback shown read-only: the editor may not hold it yet.
            const state = this.reactive.state;
            return {html: state.grade?.feedbackdraft || state.grade?.feedback || ''};
        }
        const editor = getInstanceForElementId(textarea.id);
        return {html: editor ? editor.getContent() : textarea.value};
    }

    /**
     * Put HTML in the overall feedback as the teacher's own edit, unsaved, for grader_api.setFeedback(). Saved
     * feedback shown read-only is opened for editing first, without moving focus: the teacher is typing elsewhere.
     *
     * @param {string} html The feedback.
     * @return {boolean} Whether it was put in.
     */
    apiSetFeedback(html) {
        const textarea = this.getElement(this.selectors.FEEDBACK_INPUT);
        if (!textarea) {
            return false;
        }
        this._feedbackDeleted = false;
        const wrapper = this.getElement(this.selectors.FEEDBACK_EDITOR_WRAPPER);
        if (wrapper && wrapper.classList.contains('d-none')) {
            this._editingFeedback = true;
            this._setFeedbackSectionExpanded(true);
            this.getElement(this.selectors.FEEDBACK_DISPLAY)?.classList.add('d-none');
            wrapper.classList.remove('d-none');
        }
        const editor = getInstanceForElementId(textarea.id);
        if (editor) {
            editor.setContent(html);
        } else {
            textarea.value = html;
        }
        DirtyTracker.markDirty('feedback');
        this._cacheFeedbackValue(html);
        this._feedbackChanged();
        return true;
    }

    /**
     * Tell other plugins that the overall feedback changed, whoever changed it:
     * local_unifiedgrader:feedbackchanged on the grader's container, once for all the changes made together.
     */
    _feedbackChanged() {
        if (this._feedbackChangePending) {
            return;
        }
        this._feedbackChangePending = true;
        queueMicrotask(() => {
            this._feedbackChangePending = false;
            this.element.closest('.local-unifiedgrader-container')?.dispatchEvent(
                new CustomEvent('local_unifiedgrader:feedbackchanged'),
            );
        });
    }

    /**
     * Tell other plugins that a criterion changed, whoever changed it: local_unifiedgrader:criterionchanged, detail
     * {criterionid}, on the grader's container, once for all the changes made together.
     *
     * @param {HTMLElement|null} row The criterion row.
     */
    _criterionChanged(row) {
        const id = row ? Number(row.dataset.criterionrow) : 0;
        if (!id) {
            return;
        }
        this._fillBarNote = null;
        this._changedCriteria = this._changedCriteria || new Set();
        if (this._changedCriteria.has(id)) {
            return;
        }
        this._changedCriteria.add(id);
        queueMicrotask(() => {
            this._changedCriteria.delete(id);
            this.element.closest('.local-unifiedgrader-container')?.dispatchEvent(
                new CustomEvent('local_unifiedgrader:criterionchanged', {detail: {criterionid: id}}),
            );
            this._refreshFillBar();
        });
    }

    /**
     * Add the bar shown under a panel that fills the marking side (see ext_panels): the grade, whether it is saved,
     * and Save. It is the grader's: Save goes through the usual save, with the usual checks.
     */
    async _setupFillBar() {
        const wrapper = this.element.closest('[data-region="marking-panel-wrapper"]');
        if (!wrapper || wrapper.querySelector('[data-region="ug-fillbar"]')) {
            return;
        }
        const keys = ['fillbar_grade', 'fillbar_unsaved', 'fillbar_saved', 'fillbar_invalid', 'saving'];
        let html;
        let strings;
        try {
            [{html}, strings] = await Promise.all([
                Templates.renderForPromise('local_unifiedgrader/fill_bar', {}),
                getStrings(keys.map((key) => ({key, component: 'local_unifiedgrader'}))),
            ]);
        } catch (e) {
            return;
        }
        if (wrapper.querySelector('[data-region="ug-fillbar"]')) {
            return;
        }
        wrapper.insertAdjacentHTML('beforeend', html);
        this._fillBar = wrapper.querySelector('[data-region="ug-fillbar"]');
        this._fillBarStrings = Object.fromEntries(keys.map((key, i) => [key, strings[i]]));
        this._fillBar.querySelector('[data-action="ug-fillbar-save"]').addEventListener('click', () => {
            // The checks the save makes, run first so that the reason can be shown here: the marking side is hidden.
            if (!this._validateGrade() || !this._validateAllGuideScores()) {
                this._fillBarNote = 'invalid';
                this._refreshFillBar();
                return;
            }
            this._fillBarNote = null;
            this._handleSaveGrade();
        });
        DirtyTracker.onDirtyChange(() => this._refreshFillBar());
        this._refreshFillBar();
    }

    /**
     * Bring the fill bar up to date.
     *
     * @param {boolean|null} [saving] Whether a save is under way; null to read it from the state.
     * @param {boolean} [wasSaving] Whether one was, just before.
     */
    _refreshFillBar(saving = null, wasSaving = false) {
        const bar = this._fillBar;
        const strings = this._fillBarStrings;
        if (!bar || !strings) {
            return;
        }
        const state = this.reactive.state;
        const isSaving = saving === null ? Boolean(state.ui?.saving) : saving;
        const dirty = DirtyTracker.isDirty('grade') || DirtyTracker.isDirty('feedback');
        if (wasSaving && !isSaving) {
            this._fillBarSaved = true;
        }
        if (dirty || !state.currentUser?.id) {
            this._fillBarSaved = false;
        }

        const totalEl = bar.querySelector('[data-region="ug-fillbar-total"]');
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
        let total = '';
        if (state.activity?.usescale && scaleInput) {
            const option = scaleInput.selectedOptions[0];
            total = option && option.value !== '' ? option.textContent : '–';
        } else if (gradeInput) {
            const max = gradeInput.max ? ' / ' + gradeInput.max : '';
            total = (gradeInput.value.trim() || '–') + max;
        }
        totalEl.replaceChildren();
        if (total && state.currentUser?.id) {
            const value = document.createElement('strong');
            value.textContent = total;
            totalEl.append(strings.fillbar_grade + ' ', value);
        }

        const stateEl = bar.querySelector('[data-region="ug-fillbar-state"]');
        let text = '';
        let kind = '';
        if (isSaving) {
            text = strings.saving;
        } else if (this._fillBarNote === 'invalid') {
            text = strings.fillbar_invalid;
            kind = 'invalid';
        } else if (dirty) {
            text = strings.fillbar_unsaved;
            kind = 'unsaved';
        } else if (this._fillBarSaved) {
            text = strings.fillbar_saved;
            kind = 'saved';
        }
        stateEl.textContent = text;
        stateEl.dataset.kind = kind;
        bar.querySelector('[data-action="ug-fillbar-save"]').disabled = isSaving || !state.currentUser?.id;
    }

    /**
     * Show, replace or remove the badge another plugin put on a criterion.
     *
     * @param {HTMLElement} row The criterion row.
     * @param {string|null} note Plain text, or null to remove it.
     */
    _setCriterionNote(row, note) {
        row.querySelector('[data-region="ug-api-note"]')?.remove();
        row.classList.toggle('local-unifiedgrader-api-filled', Boolean(note));
        if (!note) {
            return;
        }
        const badge = document.createElement('span');
        badge.className = 'badge local-unifiedgrader-api-note ms-1';
        badge.dataset.region = 'ug-api-note';
        badge.textContent = String(note);
        const header = row.firstElementChild;
        (header || row).appendChild(badge);
    }

    /**
     * Remove every badge other plugins put on criteria.
     *
     * @param {boolean} saved Whether a save took the filled values in; if so, say so.
     */
    _clearCriterionNotes(saved) {
        const rows = this.getElement(this.selectors.RUBRIC_BODY)?.querySelectorAll('.local-unifiedgrader-api-filled');
        if (!rows || !rows.length) {
            return;
        }
        const ids = Array.from(rows, (row) => Number(row.dataset.criterionrow));
        rows.forEach((row) => this._setCriterionNote(row, null));
        if (saved) {
            this.element.closest('.local-unifiedgrader-container')?.dispatchEvent(
                new CustomEvent('local_unifiedgrader:criteriasaved', {detail: {criterionids: ids}}),
            );
        }
    }

    /**
     * The teacher changed a criterion: drop its badge, and say so if another plugin had filled it.
     *
     * @param {HTMLElement|null} row The criterion row.
     */
    _teacherEditedCriterion(row) {
        if (!row || !row.classList.contains('local-unifiedgrader-api-filled')) {
            return;
        }
        this._setCriterionNote(row, null);
        this.element.closest('.local-unifiedgrader-container')?.dispatchEvent(
            new CustomEvent('local_unifiedgrader:criterionedited', {
                detail: {criterionid: Number(row.dataset.criterionrow)},
            }),
        );
    }

    /**
     * Debounced auto-save — waits briefly so rapid field switches don't fire multiple saves.
     * Skips if a save is already in progress to prevent re-render → focusout → save loops.
     */
    _debouncedAutoSave() {
        if (this._suppressAutoSave || this._saveInFlight || this.reactive.state.ui.saving) {
            return;
        }
        if (this._autoSaveTimer) {
            clearTimeout(this._autoSaveTimer);
        }
        this._autoSaveTimer = setTimeout(() => {
            this._autoSaveTimer = null;
            // Only auto-save if something actually changed and no save is in progress.
            // This prevents the save loop where a post-save state refresh triggers
            // another empty save that clears existing marking guide fillings.
            if (!this._suppressAutoSave && !this._saveInFlight
                && !this.reactive.state.ui.saving
                && (DirtyTracker.isDirty('grade') || DirtyTracker.isDirty('feedback'))) {
                this._handleSaveGrade();
            }
        }, 1500);
    }

    /**
     * Show the apply-to-team switch for a student on a team assignment.
     *
     * Hidden elsewhere. Greyed out, with a note, for a student who is not in
     * exactly one group: they have no team, so only they are graded.
     */
    async _renderTeamApply() {
        const region = this.getElement(this.selectors.TEAM_APPLY);
        if (!region) {
            return;
        }
        const team = this.reactive.state.grade?.team;
        if (!team || !team.state) {
            region.classList.add('d-none');
            return;
        }
        const toggle = this.getElement(this.selectors.TEAM_APPLY_SWITCH);
        const label = this.getElement(this.selectors.TEAM_APPLY_LABEL);
        const note = this.getElement(this.selectors.TEAM_APPLY_NOTE);
        const on = !!this.reactive.state.ui.applyToTeam;

        let labeltext;
        let notetext = '';
        let notewarning = false;
        if (team.state === 'team') {
            labeltext = team.name
                ? await getString('applytoteam', 'local_unifiedgrader', {count: team.membercount, name: team.name})
                : await getString('applytoteam_blind', 'local_unifiedgrader', team.membercount);
            if (on && team.othersdiffer > 0) {
                notetext = await getString(
                    team.othersdiffer === 1 ? 'applytoteam_differ_one' : 'applytoteam_differ',
                    'local_unifiedgrader',
                    team.othersdiffer,
                );
                notewarning = true;
            }
        } else {
            labeltext = await getString('applytoteam_generic', 'local_unifiedgrader');
            notetext = await getString('applytoteam_nogroup', 'local_unifiedgrader');
        }

        toggle.disabled = team.state !== 'team';
        toggle.checked = team.state === 'team' && on;
        label.textContent = labeltext;
        // The members, on hover: none under blind marking.
        const names = (team.members || []).map((member) => member.fullname);
        region.title = names.length
            ? await getString('applytoteam_members', 'local_unifiedgrader', names.join(', '))
            : '';
        note.textContent = notetext;
        note.classList.toggle('d-none', notetext === '');
        note.classList.toggle('text-warning-emphasis', notewarning);
        note.classList.toggle('text-muted', !notewarning);
        region.classList.remove('d-none');
    }

    /**
     * Whether this save would replace other team members' own grade or feedback
     * without the teacher having said so for this student yet.
     *
     * @returns {boolean}
     */
    _needsTeamConfirmation() {
        const state = this.reactive.state;
        const team = state.grade?.team;
        if (!team || team.state !== 'team' || !state.ui.applyToTeam || !(team.othersdiffer > 0)) {
            return false;
        }
        // "--" is a reset of this student alone.
        const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
        if (gradeInput && gradeInput.value === '--') {
            return false;
        }
        return this._teamConfirmedFor !== state.currentUser.id;
    }

    /**
     * Ask whether to replace the other members' grades, or save for this student only.
     *
     * One question at a time: a save started while it is open waits for the
     * same answer.
     *
     * @returns {Promise<boolean>} Whether to go ahead with the save.
     */
    _confirmTeamSave() {
        if (this._teamPrompt) {
            return this._teamPrompt.then(() => false);
        }
        const state = this.reactive.state;
        const userid = state.currentUser.id;
        const count = state.grade.team.othersdiffer;
        this._teamPrompt = (async() => {
            const [title, body, replace, single] = await Promise.all([
                getString('applytoteam_confirm_title', 'local_unifiedgrader'),
                getString(count === 1 ? 'applytoteam_confirm_one' : 'applytoteam_confirm', 'local_unifiedgrader', count),
                getString('applytoteam_confirm_replace', 'local_unifiedgrader'),
                getString('applytoteam_confirm_single', 'local_unifiedgrader'),
            ]);
            const modal = await ModalSaveCancel.create({
                title,
                body,
                buttons: {save: replace, cancel: single},
                removeOnClose: true,
                show: true,
            });
            return new Promise((resolve) => {
                let answered = false;
                modal.getRoot().on(ModalEvents.save, () => {
                    answered = true;
                    this._teamConfirmedFor = userid;
                    resolve(true);
                });
                modal.getRoot().on(ModalEvents.cancel, () => {
                    answered = true;
                    // Only this student, and from now on: the switch shows it.
                    // Switched off before the save goes, or it would still go to the team.
                    this.reactive.dispatch('setApplyToTeam', state.activity.cmid, false)
                        .then(() => resolve(true))
                        .catch(() => resolve(false));
                });
                // Closed without an answer: nothing is saved yet.
                modal.getRoot().on(ModalEvents.hidden, () => {
                    if (!answered) {
                        resolve(false);
                    }
                });
            });
        })().finally(() => {
            this._teamPrompt = null;
        });
        return this._teamPrompt;
    }

    /**
     * Handle save grade action.
     */
    _handleSaveGrade() {
        // Cancel any pending auto-save to prevent double saves.
        if (this._autoSaveTimer) {
            clearTimeout(this._autoSaveTimer);
            this._autoSaveTimer = null;
        }

        // A read-only preview with no student open has nobody to save for.
        if (!this.reactive.state.currentUser?.id) {
            return;
        }

        // Refuse to save when the manual grade exceeds the activity max.
        // We don't support extra-credit yet; the inline error on the input
        // tells the teacher what's wrong, so silently skipping the save
        // is the right thing — they'll see the red border + message.
        if (!this._validateGrade()) {
            return;
        }
        // Same guard for marking-guide criterion scores: a score above the
        // criterion's allocated max would silently round-trip to the server
        // and break the gradebook total. Block the save and leave the
        // per-criterion red flag in place so the teacher can fix it.
        if (!this._validateAllGuideScores()) {
            return;
        }

        // The first save of a student whose team mates have a grade or feedback
        // of their own replaces theirs: ask before doing it. Once answered, the
        // save goes ahead as the teacher chose.
        if (this._needsTeamConfirmation()) {
            const userid = this.reactive.state.currentUser.id;
            this._confirmTeamSave().then((go) => {
                if (go && this.reactive.state.currentUser?.id === userid) {
                    this._handleSaveGrade();
                }
                return go;
            }).catch(Notification.exception);
            return;
        }

        // Prevent overlapping saves — if a save is already in flight,
        // skip this one entirely to avoid stale data overwriting fresh data.
        if (this._saveInFlight) {
            this._saveAgain = true;
            return;
        }
        this._saveInFlight = true;

        const state = this.reactive.state;

        // Read grade from the appropriate input (scale dropdown or numeric input).
        let grade = '';
        const gradingDisabled = state.activity?.gradingdisabled || false;
        if (gradingDisabled) {
            // For feedback-only activities, the "Mark as graded" toggle determines
            // whether we save grade=0 (graded) or grade='' (becomes -1 = not graded).
            const toggle = this.getElement(this.selectors.MARK_GRADED_TOGGLE);
            grade = (toggle && toggle.checked) ? '0' : '';
        } else if (state.activity?.usescale) {
            const scaleInput = this.getElement(this.selectors.SCALE_INPUT);
            grade = scaleInput ? scaleInput.value : '';
        } else {
            const gradeInput = this.getElement(this.selectors.GRADE_INPUT);
            grade = gradeInput ? gradeInput.value : '';
            // Two reset escape hatches, matching the Moodle gradebook's
            // convention of accepting "-" to clear a cell:
            //   "--" → deliberate reset. Clears the grade AND removes any
            //          orphan submission row (status != 'submitted') created
            //          by accidental teacher interaction. Real submissions
            //          stay intact; only the grade goes.
            //   "-"  → light reset. Clears the grade only, leaving the
            //          submission row exactly as it was.
            // Any other non-numeric value is normalised to the light reset
            // so a stray character doesn't surface as a PARAM_FLOAT error.
            if (gradeInput && grade === '--') {
                this._fullResetRequested = true;
                grade = '';
                gradeInput.value = '';
                this._gradeManuallyOverridden = false;
                this._updatePercentage();
                this._updateFinalGradeDisplay();
                this._updateOverrideIndicator(this._lastRubricGrade);
            } else if (gradeInput && grade !== '' && !isFinite(parseFloat(grade))) {
                grade = '';
                gradeInput.value = '';
                this._gradeManuallyOverridden = false;
                this._updatePercentage();
                this._updateFinalGradeDisplay();
                this._updateOverrideIndicator(this._lastRubricGrade);
            }
        }
        const feedback = this._feedbackToSave();
        this._feedbackDeleted = false;
        const advancedGradingData = this._collectAdvancedGradingData();
        const save = {userid: state.currentUser.id, values: this._valuesOnScreen(), outcome: {saved: false}};
        save.outcome.retried = () => this._settleSave(save, this.reactive.state);
        this._save = save;

        // _fullResetRequested is one-shot — consumed by this dispatch and
        // cleared so the next save reverts to normal behaviour.
        const reset = !!this._fullResetRequested;
        this._fullResetRequested = false;

        // If this save was started while re-editing existing feedback, arm the
        // post-save render to collapse the editor back to the saved card (see
        // _renderFeedbackAndSnapshot). Captured here, past every early return,
        // so only a genuinely dispatched save arms it.
        this._collapseFeedbackAfterSave = this._editingFeedback;

        this.reactive.dispatch(
            'saveGrade',
            state.activity.cmid,
            state.currentUser.id,
            grade,
            feedback,
            state.ui.draftitemid,
            advancedGradingData,
            state.ui.feedbackfilesdraftid,
            reset,
            save.outcome,
        );
    }

    /**
     * Handle save feedback files action.
     */
    _handleSaveFeedbackFiles() {
        const state = this.reactive.state;
        const feedbackfilesdraftid = state.ui.feedbackfilesdraftid;
        if (!feedbackfilesdraftid) {
            return;
        }

        this.reactive.dispatch(
            'saveFeedbackFiles',
            state.activity.cmid,
            state.currentUser.id,
            feedbackfilesdraftid,
        );
    }

    /**
     * Toggle the note editor visibility.
     *
     * @param {boolean} show Whether to show.
     */
    _toggleNoteEditor(show) {
        const editor = this.getElement(this.selectors.NOTE_EDITOR);
        const input = this.getElement(this.selectors.NOTE_INPUT);
        if (editor) {
            editor.classList.toggle('d-none', !show);
        }
        if (input && show) {
            input.value = '';
            input.focus();
        }
    }

    /**
     * Handle save note action.
     */
    _handleSaveNote() {
        const state = this.reactive.state;
        const input = this.getElement(this.selectors.NOTE_INPUT);
        if (!input || !input.value.trim()) {
            return;
        }

        this.reactive.dispatch('saveNote', state.activity.cmid, state.currentUser.id, input.value.trim(), 0);
        this._toggleNoteEditor(false);
    }

    /**
     * Handle delete note action.
     *
     * @param {number} noteid Note ID to delete.
     */
    async _handleDeleteNote(noteid) {
        const confirmMsg = await getString('confirmdelete_note', 'local_unifiedgrader');
        if (!window.confirm(confirmMsg)) {
            return;
        }

        const state = this.reactive.state;
        this.reactive.dispatch('deleteNote', state.activity.cmid, state.currentUser.id, noteid);
    }

    /**
     * Render the attempt selector dropdown.
     *
     * Shows the dropdown only when the assignment supports multiple attempts
     * and the student has more than one attempt.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderAttemptSelector({state}) {
        const wrapper = this.getElement(this.selectors.ATTEMPT_SELECTOR);
        const select = this.getElement(this.selectors.ATTEMPT_SELECT);
        if (!wrapper || !select) {
            return;
        }

        // Get attempts list — may be a StateMap (has .values()) or an array.
        let attemptList = [];
        const attempts = state.submission?.attempts;
        if (attempts) {
            if (typeof attempts.values === 'function') {
                attemptList = [...attempts.values()];
            } else if (Array.isArray(attempts)) {
                attemptList = attempts;
            }
        }

        // Hide unless more than one attempt actually exists. Do NOT gate this
        // on activity.maxattempts — that setting only limits how many attempts
        // a *student* can trigger automatically. A teacher can still manually
        // reopen a submission (attemptreopenmethod: manual) regardless of the
        // configured cap, which produces a real second attempt even when
        // maxattempts is 1. The attempt count actually returned by the server
        // is the only reliable signal.
        if (attemptList.length <= 1) {
            wrapper.classList.add('d-none');
            return;
        }

        wrapper.classList.remove('d-none');

        // Populate the dropdown options.
        // Assignment attempts are 0-based (display as +1), quiz attempts are 1-based (display as-is).
        const isZeroBased = state.activity?.type === 'assign';
        const currentAttempt = state.submission.attemptnumber;
        select.innerHTML = '';

        attemptList.forEach((attempt) => {
            const option = document.createElement('option');
            option.value = attempt.attemptnumber;
            const num = isZeroBased ? attempt.attemptnumber + 1 : attempt.attemptnumber;
            const statusLabel = attempt.graded ? 'graded' : attempt.status;
            option.textContent = `Attempt ${num} (${statusLabel})`;
            option.selected = attempt.attemptnumber === currentAttempt;
            select.appendChild(option);
        });
    }

    /**
     * Render the late submission indicator.
     *
     * Uses the per-user effective due date (accounts for overrides and
     * extensions) to determine whether the submission was late.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderLateIndicator({state}) {
        const indicator = this.getElement(this.selectors.LATE_INDICATOR);
        if (!indicator) {
            return;
        }

        // Use the per-user effective due date, falling back to the global activity due date.
        const duedate = state.submission.effectiveduedate || state.activity.duedate || 0;
        // Use the canonical submittedat the adapter chose for this activity
        // type — assign = final submit, forum = first post, quiz = attempt
        // finish, bbb = n/a. The fallbacks preserve behaviour for older
        // server builds that don't surface the field yet, but on a current
        // server submittedat is always present.
        const submitted = state.submission.submittedat
            || state.submission.timemodified
            || state.submission.timecreated
            || 0;

        if (!duedate || !submitted || submitted <= duedate) {
            indicator.classList.add('d-none');
            return;
        }

        // Calculate the late duration against the effective due date.
        const diffSeconds = submitted - duedate;
        const days = Math.floor(diffSeconds / 86400);
        const hours = Math.floor((diffSeconds % 86400) / 3600);
        const minutes = Math.floor((diffSeconds % 3600) / 60);

        // Build duration string from translated parts.
        const textEl = this.getElement(this.selectors.LATE_TEXT);
        if (!textEl) {
            indicator.classList.remove('d-none');
            return;
        }

        const stringPromises = [];
        if (days > 0) {
            const key = days === 1 ? 'late_day' : 'late_days';
            stringPromises.push(getString(key, 'local_unifiedgrader', days));
        }
        if (hours > 0) {
            const key = hours === 1 ? 'late_hour' : 'late_hours';
            stringPromises.push(getString(key, 'local_unifiedgrader', hours));
        }
        // Show minutes only when less than 1 day late.
        if (days === 0 && minutes > 0) {
            const key = minutes === 1 ? 'late_min' : 'late_mins';
            stringPromises.push(getString(key, 'local_unifiedgrader', minutes));
        }

        if (stringPromises.length === 0) {
            getString('late_lessthanmin', 'local_unifiedgrader').then((lessThan) => {
                getString('status_late', 'local_unifiedgrader', lessThan).then((s) => {
                    textEl.textContent = s;
                });
            });
        } else {
            Promise.all(stringPromises).then((parts) => {
                const durationText = parts.join(' ');
                getString('status_late', 'local_unifiedgrader', durationText).then((s) => {
                    textEl.textContent = s;
                });
            });
        }
        indicator.classList.remove('d-none');
    }

    /**
     * Render plagiarism links into the plagiarism section.
     *
     * @param {object} args Watcher args.
     * @param {object} args.state Current state.
     */
    _renderPlagiarism({state}) {
        const section = this.getElement(this.selectors.PLAGIARISM_SECTION);
        const body = this.getElement(this.selectors.PLAGIARISM_BODY);
        if (!section || !body) {
            return;
        }
        const actions = this.getElement(this.selectors.PLAGIARISM_ACTIONS);

        // Post-body plagiarism shields for forums are rendered inline in
        // the preview panel, but per-attachment shields aren't — so the
        // forum adapter returns attachment-only links here (post bodies
        // are excluded server-side). Render them the same way assignment
        // file shields are rendered.
        const links = state.submission.plagiarismlinks || [];

        if (links.length === 0) {
            // No plagiarism pane for this submission — re-home the referral
            // control in the grade pane before clearing the actions host (so the
            // referenced section node is not briefly orphaned).
            section.classList.add('d-none');
            body.innerHTML = '';
            this._setReferralHost('grade');
            if (actions) {
                actions.innerHTML = '';
            }
            return;
        }

        let html = '<div class="list-group list-group-flush">';
        for (const link of links) {
            html += '<div class="list-group-item px-0 py-2 border-0">';
            html += '<div class="small fw-bold text-truncate mb-1">' + this._escapeHtml(link.label) + '</div>';
            if (link.notapplicable) {
                // A recording/image/archive was never scannable. Show a neutral,
                // muted note — relaying the vendor's red "scan failed" here reads
                // as a broken scan and invites a retry that can never succeed.
                html += '<div class="small text-muted d-flex align-items-start gap-1">'
                    + '<i class="fa fa-info-circle mt-1" aria-hidden="true"></i>'
                    + '<span data-region="plagiarism-na"></span>'
                    + '</div>';
            } else {
                html += '<div class="small">' + link.html + '</div>';
            }
            html += '</div>';
        }
        html += '</div>';
        body.innerHTML = html;

        // Fill the not-applicable notes (the string resolves asynchronously).
        const nanotes = body.querySelectorAll('[data-region="plagiarism-na"]');
        if (nanotes.length) {
            getString('plagiarism_notapplicable', 'local_unifiedgrader').then((s) => {
                nanotes.forEach((n) => {
                    n.textContent = s;
                });
                return s;
            }).catch(() => {
                // Leave the note empty rather than showing a raw string key.
            });
        }

        // Academic-integrity action below the file shields. The action belongs
        // with the plagiarism report, so whenever this card is shown it hosts the
        // control (it only falls back to the grade card when there is no
        // plagiarism card — the links.length === 0 path above):
        //  - Can refer → relocate the referral control here (same node, so the
        //    grade card no longer shows it). With a report form configured it is
        //    the single combined button (one click flags AND opens the form);
        //    without one it flags via the inline-note flow.
        //  - Cannot refer but report form enabled → plain report link (form only),
        //    preserving the prior behaviour for non-referrers.
        //  - Cannot refer and no report form → nothing to show here.
        const formEnabled = !!(state.ui.enableReportForm && state.ui.reportFormUrl);
        const canRefer = !!state.ui.canrefer;
        if (actions) {
            if (canRefer) {
                this._setReferralHost('plagiarism');
            } else if (formEnabled) {
                this._setReferralHost('grade');
                actions.innerHTML = this._buildReportLinkHtml(state);
            } else {
                this._setReferralHost('grade');
                actions.innerHTML = '';
            }
        }

        section.classList.remove('d-none');
    }

    /**
     * Build the academic impropriety report URL with placeholders replaced.
     *
     * @param {object} state Current reactive state.
     * @returns {string} The fully resolved URL.
     */
    _buildReportUrl(state) {
        const participants = [...state.participants.values()];
        const student = participants.find(p => p.id === state.submission.userid);
        const studentName = student ? student.fullname : '';
        const graderUrl = M.cfg.wwwroot + '/local/unifiedgrader/grade.php?cmid='
            + state.activity.cmid + '&userid=' + state.submission.userid;

        let url = state.ui.reportFormUrl;
        // Decode URL-encoded braces so placeholder patterns match (browsers/MS Forms encode { } as %7B %7D).
        url = url.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
        url = url.replace(/\{studentname\}/gi, encodeURIComponent(studentName));
        url = url.replace(/\{coursecode\}/gi, encodeURIComponent(state.activity.coursecode || ''));
        url = url.replace(/\{coursename\}/gi, encodeURIComponent(state.ui.coursefullname || ''));
        url = url.replace(/\{activityname\}/gi, encodeURIComponent(state.activity.name || ''));
        url = url.replace(/\{activitytype\}/gi, encodeURIComponent(state.activity.type || ''));
        url = url.replace(/\{studentid\}/gi, encodeURIComponent(String(state.submission.userid || '')));
        url = url.replace(/\{gradername\}/gi, encodeURIComponent(state.ui.graderFullname || ''));
        url = url.replace(/\{graderurl\}/gi, encodeURIComponent(graderUrl));
        return url;
    }

    /**
     * Escape HTML special characters in a string.
     *
     * @param {string} text The text to escape.
     * @return {string} Escaped text.
     */
    _escapeHtml(text) {
        const div = document.createElement('div');
        div.appendChild(document.createTextNode(text));
        return div.innerHTML;
    }
}
