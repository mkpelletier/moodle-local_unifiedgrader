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
 * Host for the panels other plugins add to the grader (see the grader_panels hook).
 *
 * Loads each panel's AMD module, calls init(container, {cmid, args}) once, then
 * setStudent(container, ctx) when the first student has loaded and whenever the
 * student, or the quiz attempt, changes. ctx is {cmid, userid, attemptid, activitytype}.
 * A panel that fails to load or throws shows a short message in its own card only.
 *
 * @module     local_unifiedgrader/ext_panels
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import {registerGrader, getCurrentStudent} from 'local_unifiedgrader/grader_api';

/**
 * Load an AMD module by a name known only at run time.
 *
 * @param {string} name Module name, such as local_example/panel.
 * @return {Promise<object>}
 */
const loadModule = (name) => new Promise((resolve, reject) => {
    window.require([name], resolve, reject);
});

/**
 * Show the failure message in a panel's own container.
 *
 * @param {HTMLElement} body Panel container.
 */
const showFailure = async(body) => {
    let message = 'This panel could not load.';
    try {
        message = await getString('extpanel_failed', 'local_unifiedgrader');
    } catch (e) {
        // Keep the English fallback.
    }
    body.textContent = '';
    const note = document.createElement('p');
    note.className = 'text-muted small mb-0';
    note.dataset.region = 'ug-extpanel-error';
    note.textContent = message;
    body.appendChild(note);
};

/**
 * Start the panels of one grader.
 *
 * @param {HTMLElement} container The grader's main container.
 * @param {object} reactive The grader's reactive instance.
 */
export const init = (container, reactive) => {
    registerGrader(reactive);

    const bodies = Array.from(container.querySelectorAll('[data-region="ug-extpanel-body"]'));
    if (!bodies.length) {
        return;
    }

    const activitytype = reactive.state?.activity?.type || '';
    const panels = bodies.map((body) => ({body, module: null, failed: false, key: ''}));

    /**
     * Work out the student to report, or null until that student's own data has arrived
     * (so a quiz attempt id is never left over from the previous student).
     *
     * @return {object|null} The ctx for setStudent.
     */
    const currentContext = () => {
        const student = getCurrentStudent();
        if (!student.userid || reactive.state?.submission?.userid !== student.userid) {
            return null;
        }
        return {
            cmid: student.cmid,
            userid: student.userid,
            attemptid: student.attemptid,
            activitytype: activitytype,
        };
    };

    /**
     * Tell one panel about the current student, if it is ready and has not been told about this one.
     *
     * @param {object} panel Panel record.
     */
    const tell = (panel) => {
        const ctx = currentContext();
        if (!ctx || !panel.module || panel.failed) {
            return;
        }
        const key = ctx.userid + ':' + ctx.attemptid;
        if (panel.key === key) {
            return;
        }
        panel.key = key;
        try {
            const result = panel.module.setStudent(panel.body, ctx);
            if (result && typeof result.catch === 'function') {
                result.catch(() => {
                    panel.failed = true;
                    showFailure(panel.body);
                });
            }
        } catch (e) {
            window.console.warn('[ext_panels] setStudent failed for ' + panel.body.dataset.panelid, e);
            panel.failed = true;
            showFailure(panel.body);
        }
    };

    // Load and init every panel on its own; a failure stays inside that panel.
    const cmid = reactive.state?.activity?.cmid || 0;
    panels.forEach(async(panel) => {
        try {
            let args = {};
            try {
                args = JSON.parse(panel.body.dataset.args || '{}');
            } catch (e) {
                args = {};
            }
            const mod = await loadModule(panel.body.dataset.module);
            const api = typeof mod.init === 'function' ? mod : mod.default;
            if (!api || typeof api.init !== 'function' || typeof api.setStudent !== 'function') {
                throw new Error('Grader panel module needs init() and setStudent().');
            }
            await api.init(panel.body, {cmid, args});
            panel.module = api;
            // The student may have loaded while this module was loading.
            tell(panel);
        } catch (e) {
            window.console.warn('[ext_panels] could not start ' + panel.body.dataset.panelid, e);
            panel.failed = true;
            await showFailure(panel.body);
        }
    });

    // A student change is a change to the current user or to the loaded submission (the quiz attempt).
    container.addEventListener('local_unifiedgrader:statechanged', (e) => {
        const action = e.detail?.action;
        if (action === 'submission:updated' || action === 'currentUser:updated') {
            panels.forEach(tell);
        }
    });
};
