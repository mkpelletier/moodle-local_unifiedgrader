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
 * Mouse cursors that show the annotation tool in use.
 *
 * Each cursor is a small SVG with a white outline, so it reads on a white page,
 * a scanned page and in dark mode, and falls back to a plain system cursor where
 * a browser will not draw it. Tools that draw or point (pen, highlighter,
 * comment) put the hotspot at their tip; tools that place something (stamps,
 * shapes) use a small crosshair, with the tool beside it.
 *
 * @module     local_unifiedgrader/lib/tool_cursors
 * @copyright  2026 South African Theological Seminary
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Cursor size in CSS pixels; 32 is the largest every platform draws. */
const SIZE = 28;

/** Default colours, matching the marks themselves. */
const GREEN = '#2E7D32';
const RED = '#D0342C';
const BLUE = '#5D779E';
const YELLOW = '#F2C200';
const INK = '#333333';

/** White halo drawn under every shape (paint-order puts the stroke first). */
const HALO = 'stroke="#fff" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke"';

/**
 * Wrap SVG content as a CSS cursor value.
 *
 * @param {string} body SVG elements on a 24 × 24 grid.
 * @param {number} x Hotspot x on the 24 grid.
 * @param {number} y Hotspot y on the 24 grid.
 * @param {string} fallback System cursor where the image is not drawn.
 * @return {string}
 */
const toCursor = (body, x, y, fallback) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24">${body}</svg>`;
    const scale = SIZE / 24;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(x * scale)} ${Math.round(y * scale)}, ${fallback}`;
};

/** A small crosshair at the top left, hotspot (5, 5). */
const CROSSHAIR = `<path d="M5 0.5V9.5M0.5 5H9.5" ${HALO} fill="none"/>`
    + `<path d="M5 0.5V9.5M0.5 5H9.5" stroke="${INK}" stroke-width="1.3" fill="none"/>`;

/**
 * A crosshair with a round badge holding a glyph, for placing a mark.
 *
 * @param {string} inner The badge's glyph, drawn white on the colour.
 * @param {string} color Badge colour.
 * @return {string}
 */
const badge = (inner, color) => toCursor(
    `${CROSSHAIR}<circle cx="16" cy="16" r="7" fill="${color}" ${HALO}/>${inner}`,
    5, 5, 'crosshair',
);

/** Glyphs drawn inside a badge (white, centred on 16, 16). */
const GLYPH = {
    tick: '<path d="M12.5 16.2l2.4 2.4 4.6-5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>',
    cross: '<path d="M13.2 13.2l5.6 5.6M18.8 13.2l-5.6 5.6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    query: '<path d="M13.8 14.3a2.3 2.3 0 1 1 3.3 2c-.7.4-1.1.8-1.1 1.6" stroke="#fff" stroke-width="1.8" fill="none"'
        + ' stroke-linecap="round"/><circle cx="16" cy="20.4" r="1" fill="#fff"/>',
};

/**
 * A crosshair with a shape outline beside it, for drawing that shape.
 *
 * @param {string} shape rect, circle, line or arrow.
 * @param {string} color The drawing colour.
 * @return {string}
 */
const shapeCursor = (shape, color) => {
    const stroke = `stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round"`;
    const outline = {
        rect: '<rect x="10" y="11" width="12" height="10" rx="1"',
        circle: '<ellipse cx="16" cy="16" rx="6.5" ry="5.5"',
        line: '<path d="M10 21L22 11"',
        arrow: '<path d="M10 21L21 12M15.5 11.5H21.5V17.5"',
    }[shape] || '<rect x="10" y="11" width="12" height="10" rx="1"';
    return toCursor(`${CROSSHAIR}${outline} ${HALO} fill="none"/>${outline} ${stroke}/>`, 5, 5, 'crosshair');
};

/**
 * A pencil, tip at the bottom left, its point in the drawing colour.
 *
 * @param {string} color The drawing colour.
 * @return {string}
 */
const penCursor = (color) => toCursor(
    `<path d="M3 21l1.5-5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8 19.5z" fill="#fff" stroke="${INK}"`
    + ' stroke-width="1.4" stroke-linejoin="round"/>'
    + `<path d="M3 21l1.5-5 3.5 3.5z" fill="${color}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`,
    3, 21, 'crosshair',
);

/**
 * A highlighter, chisel tip at the bottom left, in the highlight colour.
 *
 * @param {string} color The highlight colour.
 * @return {string}
 */
const highlighterCursor = (color) => toCursor(
    `<path d="M2.5 21.5l2-4.5 3 3z" fill="${color}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`
    + `<path d="M4.5 17l2-2 4 4-2 2z" fill="#fff" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<path d="M6.5 15L16 5.5a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L10.5 19z" fill="${color}" stroke="${INK}"`
    + ' stroke-width="1.4" stroke-linejoin="round"/>',
    3, 21, 'text',
);

/** A speech bubble, tail at the bottom left. */
const commentCursor = () => toCursor(
    `<path d="M3 21.5l2.2-5.2A8 7 0 1 1 9 19z" fill="${BLUE}" ${HALO}/>`
    + '<path d="M9 9.5h8M9 13h5.5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>',
    3, 21, 'pointer',
);

/** A text I-beam struck through in red. */
const strikeCursor = () => toCursor(
    `<path d="M9 3h6M9 21h6M12 3v18" ${HALO} fill="none"/><path d="M9 3h6M9 21h6M12 3v18" stroke="${INK}"`
    + ' stroke-width="1.5" fill="none"/>'
    + `<path d="M5 12h14" ${HALO}/><path d="M5 12h14" stroke="${RED}" stroke-width="2.2" stroke-linecap="round"/>`,
    12, 12, 'text',
);

/**
 * The cursor for an annotation tool.
 *
 * @param {string} tool The tool: comment, highlight, texthighlight, strikethrough, tick,
 *     cross, query, pen, shape, stamp, select, annotmove, textselect.
 * @param {object} [options] Options.
 * @param {string} [options.color] The drawing colour (pen, shapes, highlighter).
 * @param {string} [options.shape] The shape (rect, circle, line, arrow).
 * @param {string} [options.stamp] The stamp (CHECK, CROSS, QUESTION).
 * @return {string} A CSS cursor value.
 */
export const cursorFor = (tool, {color = '', shape = 'rect', stamp = 'CHECK'} = {}) => {
    switch (tool) {
        case 'comment':
            return commentCursor();
        case 'highlight':
        case 'texthighlight':
            return highlighterCursor(color || YELLOW);
        case 'strikethrough':
            return strikeCursor();
        case 'tick':
            return badge(GLYPH.tick, GREEN);
        case 'cross':
            return badge(GLYPH.cross, RED);
        case 'query':
            return badge(GLYPH.query, BLUE);
        case 'stamp': {
            const kind = {CHECK: ['tick', GREEN], CROSS: ['cross', RED], QUESTION: ['query', BLUE]}[stamp]
                || ['tick', GREEN];
            return badge(GLYPH[kind[0]], kind[1]);
        }
        case 'pen':
            return penCursor(color || INK);
        case 'shape':
            return shapeCursor(shape, color || RED);
        case 'annotmove':
            return 'move';
        default:
            return 'text';
    }
};
