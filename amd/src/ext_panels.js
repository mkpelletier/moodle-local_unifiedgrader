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
 * student, the quiz attempt or the assignment attempt changes. ctx is {cmid, userid,
 * attemptid, attemptnumber, activitytype}; attemptnumber is the submission's attempt, from 0.
 * A panel that fails to load or throws shows a short message in its own card only.
 *
 * @module     local_unifiedgrader/ext_panels
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import {registerGrader, registerComponent, getCurrentStudent, getLayout} from 'local_unifiedgrader/grader_api';

/** @type {string[]} Modes a panel can ask for. */
const MODES = ['normal', 'side', 'fill'];

/**
 * Move an element in the page. Where the browser can, it keeps its state: moved the old way, a rich text editor in it
 * loads again, empty.
 *
 * @param {HTMLElement} element The element.
 * @param {HTMLElement} parent Where it goes.
 * @param {Node|null} [before] What it goes before; at the end when null.
 */
const move = (element, parent, before = null) => {
    if (typeof parent.moveBefore === 'function') {
        try {
            parent.moveBefore(element, before);
            return;
        } catch (e) {
            // Not possible here, such as for an element not in the page yet: move it the old way.
        }
    }
    parent.insertBefore(element, before);
};

/**
 * Let panels sit beside the marking side (grading-only layout) or fill it.
 *
 * A panel in 'side' mode moves to a column left of the marking side when the
 * grading-only layout is on, and stays in its place otherwise. A panel in 'fill'
 * mode takes the marking side's place in any layout that shows it. One panel at a
 * time can do either; asking for it puts any other panel back to 'normal'. The
 * section gets a local_unifiedgrader:panelmodechanged event, detail {mode, effective},
 * whenever where it is shown changes.
 *
 * @param {HTMLElement} container The grader's main container.
 */
const setupModes = (container) => {
    const wrapper = container.querySelector('[data-region="marking-panel-wrapper"]');
    const sections = Array.from(container.querySelectorAll('[data-region="ug-extpanel"]'));
    if (!wrapper || !sections.length) {
        registerComponent('panels', null);
        return;
    }
    const dock = document.createElement('div');
    dock.className = 'local-unifiedgrader-extpanel-dock';
    dock.dataset.region = 'ug-extpanel-dock';
    wrapper.appendChild(dock);

    const panels = new Map();
    sections.forEach((section) => {
        const home = document.createElement('span');
        home.hidden = true;
        section.before(home);
        panels.set(section.dataset.panelid, {section, home, mode: 'normal', effective: 'normal'});
    });

    /**
     * Where a panel should be shown in the current layout.
     *
     * @param {object} panel Panel record.
     * @return {string} 'normal', 'side' or 'fill'.
     */
    const effectiveFor = (panel) => {
        const layout = getLayout();
        if (panel.mode === 'fill' && layout !== 'preview') {
            return 'fill';
        }
        if (panel.mode === 'side' && layout === 'grade') {
            return 'side';
        }
        return 'normal';
    };

    const apply = () => {
        let docked = 'normal';
        panels.forEach((panel) => {
            const effective = effectiveFor(panel);
            const focused = panel.section.contains(document.activeElement) ? document.activeElement : null;
            if (effective !== 'normal' && panel.section.parentElement !== dock) {
                move(panel.section, dock);
            } else if (effective === 'normal' && panel.section.parentElement === dock) {
                move(panel.section, panel.home.parentElement, panel.home.nextSibling);
            }
            if (focused && !panel.section.contains(document.activeElement)) {
                focused.focus({preventScroll: true});
            }
            if (effective !== 'normal') {
                docked = effective;
                // A docked panel is always open.
                panel.section.querySelector('.collapse')?.classList.add('show');
            }
            if (effective !== panel.effective) {
                panel.effective = effective;
                panel.section.dispatchEvent(new CustomEvent('local_unifiedgrader:panelmodechanged', {
                    bubbles: true,
                    detail: {mode: panel.mode, effective},
                }));
            }
        });
        wrapper.classList.toggle('local-unifiedgrader-dock-side', docked === 'side');
        wrapper.classList.toggle('local-unifiedgrader-dock-fill', docked === 'fill');
    };

    container.addEventListener('local_unifiedgrader:layoutchanged', apply);

    registerComponent('panels', {
        setMode: (id, mode) => {
            const panel = panels.get(id);
            if (!panel || !MODES.includes(mode)) {
                return null;
            }
            if (mode !== 'normal') {
                panels.forEach((other) => {
                    other.mode = 'normal';
                });
            }
            panel.mode = mode;
            apply();
            return {mode: panel.mode, effective: panel.effective};
        },
        getMode: (id) => {
            const panel = panels.get(id);
            return panel ? {mode: panel.mode, effective: panel.effective} : null;
        },
    });
};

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
    setupModes(container);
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
            attemptnumber: student.attemptnumber,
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
        const key = ctx.userid + ':' + ctx.attemptid + ':' + ctx.attemptnumber;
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
