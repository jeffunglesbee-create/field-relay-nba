// src/drama-arc.js: the one shape `drama_arc` is stored in, the list of scores.
//
// Two writers posted two shapes: the runner the list, the app an object whose `samples` hold the same scores ({s, p}).
// The pages that draw the arc read a list, so an app-written row showed "ARC MALFORMED" (2026-12-26, three soccer rows).
// An object is stored as its list. An object that holds no scores is refused, so the row stays empty for a writer that
// has them. Anything that is not an object is stored as it arrived.
export function storedArc(arc) {
    let value = arc;
    if (typeof value === 'string') {
        if (!value.trimStart().startsWith('{')) return { text: value };
        try { value = JSON.parse(value); } catch (_) { return { refused: 'drama_arc is not JSON' }; }
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return { text: JSON.stringify(value) };
    const scores = Array.isArray(value.samples) ? value.samples.map((p) => p?.s) : [];
    if (!scores.length || !scores.every(Number.isInteger)) return { refused: 'drama_arc holds no whole-number samples' };
    return { text: JSON.stringify(scores) };
}
